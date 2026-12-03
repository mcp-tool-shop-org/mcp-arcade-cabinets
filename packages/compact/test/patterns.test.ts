import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import {
  DEFAULT_PATTERNS,
  FORM_FORBIDDEN,
  MODEL_FORBIDDEN,
  VOICE_FORBIDDEN,
  loadPatterns,
  textFault,
  tierMetaOf,
} from '../src/patterns';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, '../../..');

describe('VOICE_FORBIDDEN and text gates', () => {
  it('matches Ghost on the Menu VOICE_FORBIDDEN character for character', () => {
    const ghostSrc = readFileSync(
      path.join(REPO_ROOT, 'packages/ghost-on-the-menu/src/patterns.ts'),
      'utf8',
    );
    const m = /const VOICE_FORBIDDEN =\s*\/((?:[^\\/\n]|\\.)+)\/([a-z]*);/.exec(ghostSrc);
    expect(m, 'Ghost VOICE_FORBIDDEN regex literal must exist').not.toBeNull();
    expect(VOICE_FORBIDDEN.source).toBe(m![1]);
    expect(VOICE_FORBIDDEN.flags).toBe(m![2]);
  });

  it('validates all 1,024 words in words.json against digits, forbidden words, and duplicates', () => {
    expect(DEFAULT_PATTERNS.words).toHaveLength(1024);
    const unique = new Set(DEFAULT_PATTERNS.words);
    expect(unique.size).toBe(1024);
    for (const word of DEFAULT_PATTERNS.words) {
      expect(word).toMatch(/^[a-z]{3,14}$/);
      expect(VOICE_FORBIDDEN.test(word)).toBe(false);
      expect(MODEL_FORBIDDEN.test(word)).toBe(false);
      expect(FORM_FORBIDDEN.test(word)).toBe(false);
      expect(textFault(word)).toBeNull();
    }
    expect(unique.has('phosphor')).toBe(true);
    expect(unique.has('vector')).toBe(true);
    expect(unique.has('latch')).toBe(true);
    expect(unique.has('petal')).toBe(true);
    expect(unique.has('cosmos')).toBe(true);
    expect(unique.has('ketch')).toBe(true);
    expect(unique.has('petalpollen')).toBe(false);
    expect(unique.has('cosmosnova')).toBe(false);
    expect(unique.has('cutteretch')).toBe(false);
  });

  it('rejects digits, padded text, non-ASCII, and forbidden tokens in textFault', () => {
    expect(textFault('')).toBe('empty');
    expect(textFault(' padded ')).toBe('padded');
    expect(textFault('café')).toBe('non-ascii');
    expect(textFault('epoch 2')).toBe('voice-forbidden');
    expect(textFault('high score')).toBe('voice-forbidden');
    expect(textFault('cleared line')).toBe('voice-forbidden');
    expect(textFault('passing grade')).toBeNull();
    expect(textFault('passes gate')).toBe('form-forbidden');
    expect(textFault('powered by claude')).toBe('model-forbidden');
    expect(textFault('COMPACT!')).toBeNull();
  });
});

describe('loadPatterns halting validation', () => {
  it('loads default levers cleanly and exposes tier metadata', () => {
    expect(DEFAULT_PATTERNS.cabinet.name).toBe('COMPACT!');
    expect(DEFAULT_PATTERNS.physics.cols).toBe(10);
    expect(DEFAULT_PATTERNS.physics.visibleRows).toBe(16);
    expect(DEFAULT_PATTERNS.physics.bufferRows).toBe(4);
    expect(DEFAULT_PATTERNS.physics.rowSub).toBe(65536);
    expect(DEFAULT_PATTERNS.physics.anchorCols).toEqual([1, 4, 8]);
    expect(DEFAULT_PATTERNS.epochs.epochs.length).toBeGreaterThanOrEqual(8);
    expect(tierMetaOf(0).name).toBe('calm');
    expect(tierMetaOf(3).name).toBe('master');
  });

  it('halts with patterns/<file>: <key> on malformed cabinet, physics, epochs, pieces, compaction, and words', () => {
    expect(() =>
      loadPatterns({
        cabinet: { ...DEFAULT_PATTERNS.cabinet, tagline: 'score 100' },
      }),
    ).toThrow('patterns/cabinet.json: tagline (voice-forbidden)');

    expect(() =>
      loadPatterns({
        physics: { ...DEFAULT_PATTERNS.physics, anchorCols: [4, 1, 8] },
      }),
    ).toThrow('patterns/physics.json: anchorCols (columns must be strictly ascending)');

    const badEpoch = structuredClone(DEFAULT_PATTERNS.epochs);
    badEpoch.epochs[0]!.quotas.signal = 11;
    badEpoch.epochs[0]!.quotas.noise2x2 = 2;
    expect(() => loadPatterns({ epochs: badEpoch })).toThrow(
      'patterns/epochs.json: epochs.0.quotas (quotas must sum to 12 (got 13))',
    );

    const badPieces = structuredClone(DEFAULT_PATTERNS.pieces) as unknown as Record<
      string,
      unknown
    >;
    badPieces.signalBag = ['I', 'I', 'T', 'S', 'Z', 'J', 'L'];
    expect(() => loadPatterns({ pieces: badPieces })).toThrow('patterns/pieces.json: signalBag');

    const badCompaction = structuredClone(DEFAULT_PATTERNS.compaction);
    badCompaction.yieldBrackets[0]!.minCells = 3;
    expect(() => loadPatterns({ compaction: badCompaction })).toThrow(
      'patterns/compaction.json: yieldBrackets.0.minCells',
    );

    const badWords = [...DEFAULT_PATTERNS.words];
    badWords[10] = badWords[0]!;
    expect(() => loadPatterns({ words: { words: badWords } })).toThrow(
      'patterns/words.json: words.10',
    );

    // Duplicate cell offsets in piece rotations
    const dupPieces = structuredClone(DEFAULT_PATTERNS.pieces);
    const dupRot0 = [
      [0, 1],
      [0, 1],
      [2, 1],
      [3, 1],
    ];
    expect(() =>
      loadPatterns({
        pieces: {
          ...dupPieces,
          shapes: {
            ...dupPieces.shapes,
            I: {
              ...dupPieces.shapes.I,
              rotations: [
                dupRot0,
                dupPieces.shapes.I.rotations[1],
                dupPieces.shapes.I.rotations[2],
                dupPieces.shapes.I.rotations[3],
              ],
            },
          },
        },
      }),
    ).toThrow('patterns/pieces.json: shapes.I.rotations.0.1');

    // Out-of-bounds spawnX + dx in piece rotations
    const oobPieces = structuredClone(DEFAULT_PATTERNS.pieces);
    oobPieces.shapes.I.spawnX = 8;
    expect(() => loadPatterns({ pieces: oobPieces })).toThrow(
      'patterns/pieces.json: shapes.I.rotations.0.2',
    );

    // Cross-field ordering in physics and compaction
    expect(() =>
      loadPatterns({
        physics: {
          ...DEFAULT_PATTERNS.physics,
          cascadeStepTicks: 4,
          cascadeFastTicks: 5,
        },
      }),
    ).toThrow('patterns/physics.json: cascadeFastTicks');

    expect(() =>
      loadPatterns({
        compaction: {
          ...DEFAULT_PATTERNS.compaction,
          compactHeatThrashThreshold: 35,
          compactHeatMax: 30,
        },
      }),
    ).toThrow('patterns/compaction.json: compactHeatThrashThreshold');

    // Cross-lever invariants and non-object raw input guard
    expect(() => loadPatterns(null as never)).toThrow('patterns/patterns.json: root');

    expect(() =>
      loadPatterns({
        physics: {
          ...DEFAULT_PATTERNS.physics,
          maxGravitySub: 65536,
          softDropSubMin: 131072,
        },
      }),
    ).toThrow('patterns/physics.json: softDropSubMin');

    const badGravityEpoch = structuredClone(DEFAULT_PATTERNS.epochs);
    badGravityEpoch.epochs[0]!.gravitySub = 131072;
    expect(() =>
      loadPatterns({
        physics: {
          ...DEFAULT_PATTERNS.physics,
          maxGravitySub: 65536,
        },
        epochs: badGravityEpoch,
      }),
    ).toThrow('patterns/epochs.json: epochs.0.gravitySub');
  });
});
