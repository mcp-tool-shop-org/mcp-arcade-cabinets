import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { build } from 'esbuild';
import { beforeAll, describe, expect, it } from 'vitest';

import {
  COLS,
  CellKind,
  DEFAULT_PATTERNS,
  FLOOR_ROW,
  INPUT_COMPACT,
  createBot,
  createSim,
  encodeCompactCode,
  packCell,
  refreshPrimedState,
  runBotEpisode,
  stepSim,
} from '../src/index';
import { SCREEN_FORBIDDEN, play } from '../src/play';

const HERE = path.dirname(fileURLToPath(import.meta.url));

let bundledSource = '';

beforeAll(async () => {
  const res = await build({
    entryPoints: [path.resolve(HERE, '../src/play.ts')],
    bundle: true,
    platform: 'node',
    format: 'esm',
    write: false,
    logLevel: 'silent',
  });
  bundledSource = res.outputFiles[0]!.text;
});

function median(nums: number[]): number {
  const s = [...nums].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 === 1 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
}

interface ChildBandPayload {
  naivePieces: number[];
  greedyPieces: number[];
  tacticalPieces: number[];
  naiveEpoch5: number;
  greedyDrift: number;
  tacticalDrift: number;
  totalTacPieces: number;
  totalTacCompactions: number;
  oracleOverrun: boolean;
  oraclePieces: number;
}

describe('COMPACT! fast deterministic bot band & CLI transcript gate', () => {
  it('holds all 4 archetypes inside their quantitative fairness bands (< 5s; full 2,000 seeds in sweep-band.mjs)', () => {
    const idleRun = runBotEpisode('idle', 1, createSim({ seed: 1, tier: 0 }));
    expect(idleRun.overrun).toBe(false);
    expect(idleRun.piecesLocked).toBeLessThan(30);

    const SEEDS = 10;
    const b64 = Buffer.from(bundledSource, 'utf8').toString('base64');
    const runnerScript = `
      const mod = await import('data:text/javascript;base64,${b64}');
      const SEEDS = ${SEEDS};
      const naivePieces = [];
      const greedyPieces = [];
      const tacticalPieces = [];
      let naiveEpoch5 = 0;
      let greedyDrift = 0;
      let tacticalDrift = 0;
      let totalTacPieces = 0;
      let totalTacCompactions = 0;
      for (let seed = 1; seed <= SEEDS; seed++) {
        const n = mod.runBotEpisode('naive', seed, mod.createSim({ seed, tier: 0 }));
        naivePieces.push(n.piecesLocked);
        if (n.epochReached >= 5) naiveEpoch5 += 1;
        const g = mod.runBotEpisode('greedy', seed, mod.createSim({ seed, tier: 0 }));
        greedyPieces.push(g.piecesLocked);
        if (g.topOutCause === 'drift') greedyDrift += 1;
        const t = mod.runBotEpisode('tactical', seed, mod.createSim({ seed, tier: 0 }));
        tacticalPieces.push(t.piecesLocked);
        totalTacPieces += t.piecesLocked;
        totalTacCompactions += t.compactions;
        if (t.topOutCause === 'drift') tacticalDrift += 1;
      }
      const o = mod.runBotEpisode('oracle', 1, mod.createSim({ seed: 1, tier: 0 }));
      process.stdout.write(JSON.stringify({
        naivePieces,
        greedyPieces,
        tacticalPieces,
        naiveEpoch5,
        greedyDrift,
        tacticalDrift,
        totalTacPieces,
        totalTacCompactions,
        oracleOverrun: o.overrun,
        oraclePieces: o.piecesLocked,
      }));
    `;

    // Clear NODE_V8_COVERAGE for the heavy multi-seed JIT sweep so V8 precise
    // block-coverage instrumentation in CI doesn't apply a 25x slowdown; source
    // coverage of bots.ts and play.ts is exercised in-process by the test below.
    const rawOut = execFileSync(process.execPath, ['--input-type=module', '-'], {
      input: runnerScript,
      encoding: 'utf8',
      env: { ...process.env, NODE_V8_COVERAGE: '' },
      maxBuffer: 16 * 1024 * 1024,
    });
    const data = JSON.parse(rawOut) as ChildBandPayload;

    const medNaive = median(data.naivePieces);
    const medGreedy = median(data.greedyPieces);
    const medTactical = median(data.tacticalPieces);
    const pPerCompact = data.totalTacPieces / Math.max(1, data.totalTacCompactions);

    expect(medNaive).toBeGreaterThanOrEqual(90);
    expect(medNaive).toBeLessThanOrEqual(140);
    expect(data.naiveEpoch5).toBe(0);

    expect(1 - medGreedy / medTactical).toBeGreaterThanOrEqual(0.35);
    expect(data.greedyDrift / SEEDS).toBeGreaterThan(0.25);

    expect(medTactical).toBeGreaterThanOrEqual(380);
    expect(medTactical).toBeLessThanOrEqual(550);
    expect(medTactical / medNaive).toBeGreaterThanOrEqual(3.5);
    expect(pPerCompact).toBeGreaterThanOrEqual(14);
    expect(pPerCompact).toBeLessThanOrEqual(20);
    expect(data.tacticalDrift / SEEDS).toBeLessThanOrEqual(0.1);

    expect(data.oracleOverrun).toBe(false);
    expect(data.oraclePieces).toBeGreaterThanOrEqual(250);
  }, 60_000);

  it('drives unbundled source bots and produces zero-SCREEN_FORBIDDEN CLI transcripts', () => {
    const sNaive = createSim({ seed: 2, tier: 0 });
    const bNaive = createBot('naive');
    for (let i = 0; i < 80 && sNaive.phase !== 'over'; i++) stepSim(sNaive, bNaive(sNaive));

    const sGreedy = createSim({ seed: 2, tier: 1 });
    const bGreedy = createBot('greedy');
    for (let i = 0; i < 120 && sGreedy.phase !== 'over'; i++) stepSim(sGreedy, bGreedy(sGreedy));

    const sOracle = createSim({ seed: 2, tier: 3 });
    const bOracle = createBot('oracle');
    for (let i = 0; i < 90 && sOracle.phase !== 'over'; i++) stepSim(sOracle, bOracle(sOracle));
    expect(sOracle.tick).toBe(90);

    const okRun = play({ tier: 3, bot: 'tactical', seed: 3 });
    expect(okRun.ok).toBe(true);
    expect(okRun.leaked).toBe(false);
    expect(okRun.overrun).toBe(false);

    const lines = okRun.text.split('\n');
    const footerIdx = lines.findIndex((l) => l.startsWith('window:'));
    expect(footerIdx).toBeGreaterThan(3);
    for (const screenLine of lines.slice(3, footerIdx)) {
      expect(SCREEN_FORBIDDEN.test(screenLine), `leaked line: ${screenLine}`).toBe(false);
    }

    const code = encodeCompactCode(19, 1);
    const codeRun = play({ bot: 'idle', code });
    expect(codeRun.ok).toBe(true);
    expect(codeRun.code).toBe(code);

    expect(play({ bot: 'martian' }).ok).toBe(false);
    expect(play({ code: 'bad-word-code' }).ok).toBe(false);
  }, 15_000);

  it('preserves C5/C6 Anchor lock invariants and triggers tactical crisis Compact override only under high stack pressure', () => {
    expect(DEFAULT_PATTERNS.physics.anchorShieldAirRows).toBe(2);
    expect(DEFAULT_PATTERNS.physics.quarantineLocks).toBe(2);
    expect(DEFAULT_PATTERNS.compaction.repairMinChain).toBe(2);

    const setupUnsafeAnchorBoard = (highStack: boolean) => {
      const s = createSim({ seed: 11, tier: 0 });
      s.grid.fill(0);
      for (const a of s.anchors) {
        s.grid[FLOOR_ROW * COLS + a.col] = packCell(CellKind.ANCHOR, 2);
      }
      // Primed 2x2 chamber at cols 5..6 (rows 17..18, roofed at row 16) + un-sanitized Hazard atop col 1 Anchor
      for (const r of [17, 18]) {
        for (const c of [5, 6]) s.grid[r * COLS + c] = packCell(CellKind.NOISE);
      }
      s.grid[16 * COLS + 5] = packCell(CellKind.SIGNAL);
      s.grid[16 * COLS + 6] = packCell(CellKind.SIGNAL);
      s.grid[18 * COLS + 1] = packCell(CellKind.HAZARD);
      if (highStack) {
        for (let r = 7; r <= 18; r++) {
          s.grid[r * COLS + 9] = packCell(CellKind.SIGNAL);
        }
      }
      s.piecesLocked = 10;
      refreshPrimedState(s, DEFAULT_PATTERNS);
      expect(s.primed.chamberCount).toBe(1);
      return s;
    };

    const lowSim = setupUnsafeAnchorBoard(false);
    const lowMask = createBot('tactical')(lowSim);
    expect(lowMask & INPUT_COMPACT).toBe(0);

    const highSim = setupUnsafeAnchorBoard(true);
    const highMask = createBot('tactical')(highSim);
    expect(highMask & INPUT_COMPACT).toBe(INPUT_COMPACT);
  });
});
