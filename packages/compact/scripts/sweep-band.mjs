#!/usr/bin/env node
// Multi-threaded 2,000-seed fairness band verifier for COMPACT! (`node packages/compact/scripts/sweep-band.mjs --seeds 2000`).
// Verifies all four Seed 72 bot archetypes (`naive`, `greedy`, `tactical`, `oracle`) against
// their locked quantitative survival, compaction cadence, and failure-attribution bands.

import { existsSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { build } from 'esbuild';

const here = path.dirname(fileURLToPath(import.meta.url));
const pkgRoot = path.resolve(here, '..');
const distPlay = path.join(pkgRoot, 'dist', 'play.js');

const BOTS = ['naive', 'greedy', 'tactical', 'oracle'];
const TIER_NAMES = ['calm', 'steady', 'hot', 'master'];

async function ensureBundle() {
  await build({
    entryPoints: [path.join(pkgRoot, 'src', 'play.ts')],
    bundle: true,
    platform: 'node',
    format: 'esm',
    outfile: distPlay,
    logLevel: 'warning',
  });
}

const USAGE = 'usage: node sweep-band.mjs [--seeds <n>] [--tier <0..3>] [--help|-h]';
const HELP_TEXT = `${USAGE}

Verify all 4 COMPACT! archetypes (naive, greedy, tactical, oracle) across seeded runs.

Options:
  --seeds <n>, --seeds=<n>   Number of deterministic seeds to run (default: 2000)
  --tier <t>,  --tier=<t>    Difficulty tier: 0=calm (default), 1=steady, 2=hot, 3=master
  -h, --help                 Show this help message and exit

Exit codes:
  0  All 4 bot quantitative bands passed
  1  Band check failed or worker errored
  2  Invalid CLI usage or flag value
  3  Missing built bundle (packages/compact/dist/play.js)`;

function readFlagValue(argv, i, flagName, missingHint) {
  const a = argv[i];
  const eqPrefix = `${flagName}=`;
  if (a.startsWith(eqPrefix)) {
    return { raw: a.slice(eqPrefix.length), nextIndex: i };
  }
  if (i + 1 >= argv.length) {
    console.error(`${flagName} requires ${missingHint}`);
    process.exit(2);
  }
  return { raw: argv[i + 1], nextIndex: i + 1 };
}

function parseSeedsFlag(argv) {
  let seeds = 2000;
  let tier = 0;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--help' || a === '-h') {
      console.log(HELP_TEXT);
      process.exit(0);
    } else if (a === '--seeds' || a.startsWith('--seeds=')) {
      const { raw, nextIndex } = readFlagValue(argv, i, '--seeds', 'a positive integer');
      i = nextIndex;
      const n = /^\d+$/.test(raw) ? Number(raw) : NaN;
      if (!Number.isInteger(n) || n < 1) {
        console.error(`--seeds wants a positive integer (got ${JSON.stringify(raw)})`);
        process.exit(2);
      }
      seeds = n;
    } else if (a === '--tier' || a.startsWith('--tier=')) {
      const { raw, nextIndex } = readFlagValue(
        argv,
        i,
        '--tier',
        '0..3 (0=calm, 1=steady, 2=hot, 3=master)',
      );
      i = nextIndex;
      const t = /^\d+$/.test(raw) ? Number(raw) : NaN;
      if (!Number.isInteger(t) || t < 0 || t > 3) {
        console.error(
          `--tier wants 0..3 (0=calm, 1=steady, 2=hot, 3=master; got ${JSON.stringify(raw)})`,
        );
        process.exit(2);
      }
      tier = t;
    } else {
      console.error(`unknown argument ${JSON.stringify(a)}; ${USAGE}`);
      process.exit(2);
    }
  }
  return { seeds, tier };
}

function percentile(sorted, p) {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.floor((sorted.length - 1) * p)));
  return sorted[idx];
}

function median(values) {
  if (values.length === 0) return 0;
  const s = [...values].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 === 1 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

if (!isMainThread) {
  const { startSeed, endSeed, tier, bundleHref } = workerData;
  const mod = await import(bundleHref);
  const results = [];
  for (let seed = startSeed; seed < endSeed; seed++) {
    for (const bot of BOTS) {
      const state = mod.createSim({ seed, tier });
      const summary = mod.runBotEpisode(bot, seed, state);
      results.push(summary);
    }
  }
  parentPort.postMessage(results);
} else {
  const { seeds, tier } = parseSeedsFlag(process.argv.slice(2));
  await ensureBundle();
  if (!existsSync(distPlay)) {
    console.error('missing packages/compact/dist/play.js');
    process.exit(3);
  }
  const bundleHref = `${pathToFileURL(distPlay).href}?t=${Date.now()}`;
  const threads = Math.max(1, Math.min(seeds, Math.min(16, os.availableParallelism() - 2)));
  const chunk = Math.ceil(seeds / threads);

  const startedAt = performance.now();
  const promises = [];
  const workers = new Set();
  let settled = false;
  const terminateAll = () => Promise.all([...workers].map((w) => w.terminate().catch(() => {})));
  for (let w = 0; w < threads; w++) {
    const startSeed = w * chunk + 1;
    const endSeed = Math.min(seeds + 1, startSeed + chunk);
    if (startSeed >= endSeed) continue;
    promises.push(
      new Promise((resolve, reject) => {
        const worker = new Worker(fileURLToPath(import.meta.url), {
          workerData: { startSeed, endSeed, tier, bundleHref },
        });
        workers.add(worker);
        worker.on('message', (res) => {
          workers.delete(worker);
          resolve(res);
        });
        worker.on('error', (err) => {
          workers.delete(worker);
          reject(err);
        });
        worker.on('exit', (code) => {
          workers.delete(worker);
          if (code !== 0 && !settled) reject(new Error(`worker exited with code ${code}`));
        });
      }),
    );
  }

  let batches;
  try {
    batches = await Promise.all(promises);
    settled = true;
  } catch (err) {
    settled = true;
    await terminateAll();
    console.error(err instanceof Error ? err.message : String(err));
    process.exit(1);
  }
  const all = batches.flat();
  const elapsedSec = ((performance.now() - startedAt) / 1000).toFixed(2);

  const byBot = new Map();
  for (const b of BOTS) byBot.set(b, []);
  for (const r of all) byBot.get(r.bot).push(r);

  const tierLabel = TIER_NAMES[tier] ?? 'unknown';
  console.log(
    `COMPACT! 4-Bot Fairness Sweep — ${seeds} seeds (tier ${tier}=${tierLabel}) in ${elapsedSec}s`,
  );

  const stats = {};
  const rows = [];
  for (const b of BOTS) {
    const runs = byBot.get(b).sort((x, y) => x.seed - y.seed);
    const pieces = runs.map((r) => r.piecesLocked).sort((x, y) => x - y);
    const medPieces = median(pieces);
    const p10 = percentile(pieces, 0.1);
    const p90 = percentile(pieces, 0.9);
    const p99 = percentile(pieces, 0.99);
    const epoch5Rate = (runs.filter((r) => r.epochReached >= 5).length / runs.length) * 100;
    const deadBefore250Runs = runs.filter((r) => r.piecesLocked < 250);
    const deadBefore250Rate = (deadBefore250Runs.length / runs.length) * 100;
    const deadBefore250Seeds = deadBefore250Runs.slice(0, 10).map((r) => r.seed);
    const overrunRuns = runs.filter((r) => r.overrun);
    const overrunCount = overrunRuns.length;
    const overrunSeeds = overrunRuns.slice(0, 10).map((r) => r.seed);
    const totalPieces = runs.reduce((acc, r) => acc + r.piecesLocked, 0);
    const totalCompactions = runs.reduce((acc, r) => acc + r.compactions, 0);
    const piecesPerCompact = totalCompactions > 0 ? totalPieces / totalCompactions : Infinity;

    const overflowPct =
      (runs.filter((r) => r.topOutCause === 'overflow').length / runs.length) * 100;
    const anchorPct =
      (runs.filter((r) => r.topOutCause === 'anchor_loss').length / runs.length) * 100;
    const driftPct = (runs.filter((r) => r.topOutCause === 'drift').length / runs.length) * 100;

    stats[b] = {
      medPieces,
      p10,
      p90,
      p99,
      epoch5Rate,
      deadBefore250Rate,
      deadBefore250Seeds,
      overrunCount,
      overrunSeeds,
      piecesPerCompact,
      overflowPct,
      anchorPct,
      driftPct,
    };

    const ppcStr = Number.isFinite(piecesPerCompact) ? piecesPerCompact.toFixed(1) : 'never';
    const ep5Str = `${epoch5Rate.toFixed(1)}%`.padStart(6);
    const ovfStr = `${overflowPct.toFixed(1)}%`.padStart(6);
    const ancStr = `${anchorPct.toFixed(1)}%`.padStart(6);
    const drfStr = `${driftPct.toFixed(1)}%`.padStart(6);
    rows.push(
      `${b.padEnd(9)} | median=${medPieces.toFixed(1).padStart(6)} (p10=${String(p10).padStart(4)}, p90=${String(p90).padStart(5)}, p99=${String(p99).padStart(5)}) | ` +
        `ep5+=${ep5Str} | p/compact=${ppcStr.padStart(5)} | ` +
        `causes: ovf=${ovfStr} anc=${ancStr} drf=${drfStr} | overruns=${String(overrunCount).padStart(3)}`,
    );
  }
  const divider = '-'.repeat(rows.reduce((max, r) => Math.max(max, r.length), 80));
  console.log(divider);
  for (const row of rows) console.log(row);
  console.log(divider);

  const failures = [];
  // 1. naive: median survival 90-140 pieces, 0% survival into Epoch 5
  if (stats.naive.medPieces < 90 || stats.naive.medPieces > 140) {
    failures.push(`naive median survival ${stats.naive.medPieces.toFixed(1)} outside [90, 140]`);
  }
  if (stats.naive.epoch5Rate > 0) {
    failures.push(`naive Epoch 5+ survival ${stats.naive.epoch5Rate.toFixed(2)}% > 0%`);
  }

  // 2. greedy: median survival >= 35% lower than tactical, > 25% of top-outs caused by SLAG drift
  const greedyDropPct =
    stats.tactical.medPieces > 0
      ? (1 - stats.greedy.medPieces / stats.tactical.medPieces) * 100
      : 0;
  if (stats.tactical.medPieces <= 0 || greedyDropPct < 35) {
    failures.push(
      `greedy median (${stats.greedy.medPieces.toFixed(1)}) is only ${greedyDropPct.toFixed(1)}% lower than tactical (${stats.tactical.medPieces.toFixed(1)}); need >= 35%`,
    );
  }
  if (stats.greedy.driftPct <= 25) {
    failures.push(`greedy drift top-out share ${stats.greedy.driftPct.toFixed(1)}% <= 25%`);
  }

  // 3. tactical: median survival 380-550 pieces (>= 3.5x naive), Compact every 14-20 pieces,
  //    top-out mix dominated by Overflow + Anchor Loss with <= 10% Drift
  if (stats.tactical.medPieces < 380 || stats.tactical.medPieces > 550) {
    failures.push(
      `tactical median survival ${stats.tactical.medPieces.toFixed(1)} outside [380, 550]`,
    );
  }
  const tacVsNaive =
    stats.naive.medPieces > 0 ? stats.tactical.medPieces / stats.naive.medPieces : Infinity;
  if (stats.naive.medPieces <= 0 || tacVsNaive < 3.5) {
    failures.push(`tactical/naive median ratio ${tacVsNaive.toFixed(2)}x < 3.5x`);
  }
  if (stats.tactical.piecesPerCompact < 14 || stats.tactical.piecesPerCompact > 20) {
    failures.push(
      `tactical pieces-per-Compact ${stats.tactical.piecesPerCompact.toFixed(2)} outside [14, 20]`,
    );
  }
  if (stats.tactical.driftPct > 10) {
    failures.push(`tactical drift top-out share ${stats.tactical.driftPct.toFixed(1)}% > 10%`);
  }
  if (stats.tactical.overflowPct + stats.tactical.anchorPct < 90) {
    failures.push(
      `tactical Overflow+Anchor share ${(stats.tactical.overflowPct + stats.tactical.anchorPct).toFixed(1)}% < 90%`,
    );
  }

  // 4. oracle: 0.0% dead-board rate before Piece 250, and 99th-percentile runs still terminate cleanly
  if (stats.oracle.deadBefore250Rate > 0) {
    failures.push(
      `oracle dead-board rate before Piece 250 is ${stats.oracle.deadBefore250Rate.toFixed(2)}% > 0.0% (seeds: ${stats.oracle.deadBefore250Seeds.join(', ')})`,
    );
  }
  if (stats.oracle.overrunCount > 0) {
    failures.push(
      `oracle had ${stats.oracle.overrunCount} overrun(s); p99=${stats.oracle.p99} (seeds: ${stats.oracle.overrunSeeds.join(', ')})`,
    );
  }

  if (failures.length > 0) {
    console.error('BAND FAILED:');
    for (const f of failures) console.error(`  - ${f}`);
    if (tier !== 0) {
      console.error(
        `note: ran at tier ${tier}; quantitative fairness bands are calibrated for Tier 0 (calm) baselines.`,
      );
    }
    process.exit(1);
  }
  console.log(
    `ALL 4 BOT BANDS VERIFIED (${seeds} seeds): tactical/naive=${tacVsNaive.toFixed(2)}x, greedy drop=${greedyDropPct.toFixed(1)}%, oracle p99=${stats.oracle.p99} pieces.`,
  );
}
