import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { build } from 'esbuild';
import { beforeAll, describe, expect, it } from 'vitest';

import {
  createBot,
  createSim,
  encodeCompactCode,
  runBotEpisode,
  stepSim,
  type BotName,
  type BotRunSummary,
  type SimState,
  type Tier,
} from '../src/index';
import { SCREEN_FORBIDDEN, play } from '../src/play';

const HERE = path.dirname(fileURLToPath(import.meta.url));

interface BundledPlayMod {
  createSim: (opts: { seed?: number; tier?: Tier }) => SimState;
  runBotEpisode: (bot: BotName, seed: number, state: SimState) => BotRunSummary;
}

let fastMod: BundledPlayMod;

beforeAll(async () => {
  const res = await build({
    entryPoints: [path.resolve(HERE, '../src/play.ts')],
    bundle: true,
    platform: 'node',
    format: 'esm',
    write: false,
    logLevel: 'silent',
  });
  const b64 = Buffer.from(res.outputFiles[0]!.text, 'utf8').toString('base64');
  fastMod = (await import(`data:text/javascript;base64,${b64}`)) as BundledPlayMod;
});

function median(nums: number[]): number {
  const s = [...nums].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 === 1 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
}

describe('COMPACT! fast deterministic bot band & CLI transcript gate', () => {
  it('holds all 4 archetypes inside their quantitative fairness bands (< 5s; full 2,000 seeds in sweep-band.mjs)', () => {
    const idleRun = runBotEpisode('idle', 1, createSim({ seed: 1, tier: 0 }));
    expect(idleRun.overrun).toBe(false);
    expect(idleRun.piecesLocked).toBeLessThan(30);

    const SEEDS = 10;
    const naivePieces: number[] = [];
    const greedyPieces: number[] = [];
    const tacticalPieces: number[] = [];
    let naiveEpoch5 = 0;
    let greedyDrift = 0;
    let tacticalDrift = 0;
    let totalTacPieces = 0;
    let totalTacCompactions = 0;

    for (let seed = 1; seed <= SEEDS; seed++) {
      const n = fastMod.runBotEpisode('naive', seed, fastMod.createSim({ seed, tier: 0 }));
      naivePieces.push(n.piecesLocked);
      if (n.epochReached >= 5) naiveEpoch5 += 1;

      const g = fastMod.runBotEpisode('greedy', seed, fastMod.createSim({ seed, tier: 0 }));
      greedyPieces.push(g.piecesLocked);
      if (g.topOutCause === 'drift') greedyDrift += 1;

      const t = fastMod.runBotEpisode('tactical', seed, fastMod.createSim({ seed, tier: 0 }));
      tacticalPieces.push(t.piecesLocked);
      totalTacPieces += t.piecesLocked;
      totalTacCompactions += t.compactions;
      if (t.topOutCause === 'drift') tacticalDrift += 1;
    }

    const medNaive = median(naivePieces);
    const medGreedy = median(greedyPieces);
    const medTactical = median(tacticalPieces);
    const pPerCompact = totalTacPieces / Math.max(1, totalTacCompactions);

    expect(medNaive).toBeGreaterThanOrEqual(90);
    expect(medNaive).toBeLessThanOrEqual(140);
    expect(naiveEpoch5).toBe(0);

    expect(1 - medGreedy / medTactical).toBeGreaterThanOrEqual(0.35);
    expect(greedyDrift / SEEDS).toBeGreaterThan(0.25);

    expect(medTactical).toBeGreaterThanOrEqual(380);
    expect(medTactical).toBeLessThanOrEqual(550);
    expect(medTactical / medNaive).toBeGreaterThanOrEqual(3.5);
    expect(pPerCompact).toBeGreaterThanOrEqual(14);
    expect(pPerCompact).toBeLessThanOrEqual(20);
    expect(tacticalDrift / SEEDS).toBeLessThanOrEqual(0.1);

    const o = fastMod.runBotEpisode('oracle', 1, fastMod.createSim({ seed: 1, tier: 0 }));
    expect(o.overrun).toBe(false);
    expect(o.piecesLocked).toBeGreaterThanOrEqual(250);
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
});
