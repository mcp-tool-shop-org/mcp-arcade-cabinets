import { describe, expect, it } from 'vitest';

import {
  COMPACT_SEED_MASK,
  ReplayRecorder,
  computeStateHash,
  createBot,
  createSim,
  decodeReplayPacket,
  diagnoseCompactCode,
  encodeCompactCode,
  encodeReplayPacket,
  parseCompactCode,
  runReplay,
  stepSim,
  type Tier,
} from '../src/index';

describe('3-word replay codes & bit-exact determinism', () => {
  it('round-trips 3-word hyphenated codes across all tiers and accepts uppercase/spaces', () => {
    for (const tier of [0, 1, 2, 3] as Tier[]) {
      for (const seed of [0, 1, 42, 2000, 987654, COMPACT_SEED_MASK]) {
        const code = encodeCompactCode(seed, tier);
        expect(code.split('-')).toHaveLength(3);
        expect(/\d/.test(code)).toBe(false);

        const parsedLower = parseCompactCode(code);
        expect(parsedLower).toEqual({ seed, tier });

        const parsedUpper = parseCompactCode(code.toUpperCase().replace(/-/g, '  '));
        expect(parsedUpper).toEqual({ seed, tier });

        expect(parseCompactCode(code.replace(/-/g, '_'))).toEqual({ seed, tier });
        expect(parseCompactCode(code.replace(/-/g, '\u2013'))).toEqual({ seed, tier });
        expect(parseCompactCode(code.replace(/-/g, '\u2014'))).toEqual({ seed, tier });
      }
    }

    // Rejects unknown words, wrong word counts, and corrupted checksums with specific diagnostics
    expect(parseCompactCode('')).toBeNull();
    expect(parseCompactCode('phosphor-vector')).toBeNull();
    expect(parseCompactCode('notaword-vector-latch')).toBeNull();
    expect(diagnoseCompactCode('phosphor-vector')).toContain('expected 3 words');
    expect(diagnoseCompactCode('notaword-vector-latch')).toContain('"notaword"');

    const valid = encodeCompactCode(12345, 2);
    const parts = valid.split('-');
    let rejectedCount = 0;
    let sawChecksumReason = false;
    for (const candidate of ['phosphor', 'vector', 'latch', 'amber']) {
      if (candidate === parts[2]) continue;
      const mutated = `${parts[0]}-${parts[1]}-${candidate}`;
      if (parseCompactCode(mutated) === null) {
        rejectedCount += 1;
        if (diagnoseCompactCode(mutated)?.includes('checksum mismatch')) {
          sawChecksumReason = true;
        }
      }
    }
    expect(rejectedCount).toBeGreaterThan(0);
    expect(sawChecksumReason).toBe(true);

    // Rejects non-1024-word dictionaries cleanly
    expect(() => encodeCompactCode(1, 0, ['alpha', 'beta'])).toThrow(RangeError);
    expect(parseCompactCode('alpha-beta-gamma', ['alpha', 'beta', 'gamma'])).toBeNull();
  });

  it('produces bit-identical grid, rngState, and 60-tick stateHash across repeated runs and code-initialized runs', () => {
    const a = createSim({ seed: 777, tier: 1 });
    const b = createSim({ code: a.code });
    const botA = createBot('tactical');
    const botB = createBot('tactical');

    for (let t = 0; t < 1200; t++) {
      stepSim(a, botA(a));
      stepSim(b, botB(b));
      if (t % 60 === 0) {
        expect(a.stateHash).toBe(b.stateHash);
        expect(a.rngState).toBe(b.rngState);
      }
      if (a.phase === 'over' || b.phase === 'over') break;
    }

    expect(computeStateHash(a)).toBe(computeStateHash(b));
    expect(Array.from(a.grid)).toEqual(Array.from(b.grid));
  });
});

describe('RLE Uint8 replay codec', () => {
  it('encodes, decodes, and replays a multi-hundred-tick tactical run with exact stateHash verification', () => {
    const sim = createSim({ seed: 31415, tier: 2, dasOverride: 7, arrOverride: 1 });
    const recorder = new ReplayRecorder(sim);
    const bot = createBot('tactical');

    for (let t = 0; t < 900 && sim.phase !== 'over'; t++) {
      const mask = bot(sim);
      recorder.recordTick(mask);
      stepSim(sim, mask);
    }

    const replayData = recorder.finish(sim);
    expect(replayData.frames.length).toBeLessThan(replayData.totalTicks);

    const packet = encodeReplayPacket(replayData);
    const decoded = decodeReplayPacket(packet);
    expect(decoded).not.toBeNull();
    expect(decoded!.totalTicks).toBe(replayData.totalTicks);

    const verified = runReplay(decoded!);
    expect(verified.hashMatches).toBe(true);
    expect(verified.state.piecesLocked).toBe(sim.piecesLocked);
    expect(Array.from(verified.state.grid)).toEqual(Array.from(sim.grid));

    // Rejects malformed packets
    expect(decodeReplayPacket('bad-packet')).toBeNull();
    expect(decodeReplayPacket(`${sim.code}:-:-:10:deadbeef|5.0`)).toBeNull();
  });
});
