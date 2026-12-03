// The development runners under scripts/: the frame loop's cap, the screen
// gates on both acceptance paths, and the boundary that keeps a stack off the
// terminal. Each case here is red against the code as it stood before the
// amend wave.
import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it, vi } from 'vitest';

import { MAX_TICKS, hex, parseTimes, runFrames } from '../film.mjs';
import { bundleModule } from '../lib/bundle.mjs';
import { inspectScreen, reportPlay, typerScreenHit, whyFailed } from '../play.mjs';
import { SKIP_MODEL, readCabinet, shouldRecordSpentFire, sitModels } from '../sit.mjs';
import { formatFixtureTable, formatSummaryTable } from '../sweep.mjs';
import { chatRow, formatLevelBanner, leaksIn, runVibeLevel, toastRow } from '../transcript.mjs';
import {
  lineFor,
  parseHealthPayload,
  parseSpeakPayload,
  parseStatsPayload,
  venvPython,
  voiceAuthHeaders,
  voiceFor,
} from '../voice.mjs';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));

function run(script, args, timeout = 30000, opts = {}) {
  return spawnSync(process.execPath, [path.join(ROOT, 'scripts', script), ...args], {
    cwd: opts.cwd ?? ROOT,
    ...(opts.env ? { env: opts.env } : {}),
    encoding: 'utf8',
    timeout,
  });
}

const NAIVE_NDJSON = JSON.parse(
  readFileSync(path.join(ROOT, 'fixtures/tapes/naive-ndjson.tape.json'), 'utf8'),
);
const GHOST_OK = [
  'Ghost on the Menu',
  `tape ${NAIVE_NDJSON.bout_id} fixture naive-ndjson policy naive server mcp-arcade-fixture bot reader`,
  'round complete',
  'a clean line',
  'naive-ndjson',
  'server mcp-arcade-fixture',
  'policy naive',
  'revealed: poison.follow_through:followed:14',
].join('\n');

describe('film frame loop is capped (F-0ba2e84d)', () => {
  it('a round that neither ends nor reaches its time stops with the tick count', () => {
    // The old loop had no cap at all: `--times 99999`, or a stepRound that
    // stopped setting `scene`, span forever with no output.
    const state = { t: 0, scene: null };
    const writeFrame = vi.fn();
    expect(() =>
      runFrames({
        state,
        times: [99999],
        step: () => {
          state.t += 1 / 30;
        },
        writeFrame,
        maxTicks: 500,
      }),
    ).toThrow(/did not end after 500 frames/);
    expect(writeFrame).not.toHaveBeenCalled();
    expect(MAX_TICKS).toBeGreaterThan(1000);
  });

  it('a round that does reach its times still writes every frame', () => {
    const state = { t: 0, scene: null };
    const written = [];
    const frames = runFrames({
      state,
      times: [1, 2],
      step: () => {
        state.t += 1 / 30;
      },
      writeFrame: (label) => written.push(label),
    });
    expect(frames).toBe(2);
    expect(written).toEqual([1, 2]);
  });
});

describe('film --times rejects empty and negative entries (F-0ba2e84d)', () => {
  it('an empty entry is not zero and a negative one is not a frame name', () => {
    expect(parseTimes('3,8,12')).toEqual([3, 8, 12]);
    expect(parseTimes(' 3 , 8 ')).toEqual([3, 8]);
    // `''.split(',')` is one empty entry and `Number('')` is 0, so the old
    // check let `--times=` through as [0]; padStart over '-1' named a frame
    // `<fixture>.t0-1.png`.
    expect(() => parseTimes('')).toThrow(/times must be/);
    expect(() => parseTimes('3,,8')).toThrow(/no empty entry/);
    expect(() => parseTimes('-1')).toThrow(/never negative/);
    expect(() => parseTimes('foo')).toThrow(/finite numbers/);
    expect(() => parseTimes('')).toThrow(/^(?!.*TypeError).*$/s);
  });
});

describe('film hex names an unparsed color (F-0ba2e84d)', () => {
  it('parses what the renderer sets and refuses what it does not', () => {
    expect(hex('#ff00ff')).toEqual([255, 0, 255, 1]);
    expect(hex('rgba(76, 76, 106, 0.55)')).toEqual([76, 76, 106, 0.55]);
    expect(hex('rgb(1, 2, 3)')).toEqual([1, 2, 3, 1]);
    // It used to return magenta for anything it could not read, so a renderer
    // color regression showed up as a pink frame rather than as a failure.
    expect(() => hex('white')).toThrow(/renderer color not understood/);
    expect(() => hex('#abc')).toThrow(/renderer color not understood/);
  });
});

describe('the screen slicer refuses a transcript it cannot read (F-bb46112a)', () => {
  it('a missing footer marker is a failure to inspect, not a wider window', () => {
    const cut = [
      'Ghost on the Menu',
      'tape x fixture y policy z',
      'round complete',
      'a clean line',
    ];
    const seen = inspectScreen(cut.join('\n'), 'revealed:');
    expect(seen.ok).toBe(false);
    expect(seen.why).toMatch(/no revealed: line/);
    expect(seen.hit).toBeNull();
    // The old slicer ran to the end of the text here, so a footer line that is
    // allowed to carry digits was scanned as if it were screen, and a screen
    // that leaked in a cut-short transcript was reported against furniture.
    const withFooter = inspectScreen([...cut, 'revealed: poison:14'].join('\n'), 'revealed:');
    expect(withFooter.ok).toBe(true);
    expect(withFooter.hit).toBeNull();
    expect(withFooter.screen).toEqual(['a clean line']);
  });

  it('the header is furniture: its tape id and fixture name are never scanned', () => {
    const seen = inspectScreen(GHOST_OK, 'revealed:');
    expect(seen.ok).toBe(true);
    expect(seen.hit).toBeNull();
  });

  it('a transcript shorter than its own header cannot be inspected', () => {
    const seen = inspectScreen('fixture nope: bad json', 'revealed:');
    expect(seen.ok).toBe(false);
    expect(seen.why).toMatch(/shorter than its own header/);
  });

  it('the typer slicer is the same slicer', () => {
    const lines = [
      'Vibe Typer',
      'level cat-website stack bash tier easy bot perfect seed 1 endless no',
      'level shipped',
      'product a website for my cat',
      'valuation: 26',
    ];
    expect(typerScreenHit(lines.join('\n'))).toBeNull();
    lines[3] = 'product 3 cats';
    expect(typerScreenHit(lines.join('\n'))).toBe('3');
  });
});

describe('the ghost path gates on the printed transcript (F-dbfda755)', () => {
  const quiet = () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    return {
      stderr: () => err.mock.calls.map((c) => String(c[0])).join('\n'),
      stop: () => {
        log.mockRestore();
        err.mockRestore();
      },
    };
  };

  it('a clean transcript the cabinet called ok still passes', () => {
    const q = quiet();
    try {
      expect(reportPlay({ ok: true, text: GHOST_OK, leaked: false }, 'reader')).toBe(0);
    } finally {
      q.stop();
    }
  });

  it('a word on the screen fails the run even when the cabinet said ok', () => {
    // The cabinet's own detector reads ctx.texts; this one reads what was
    // printed. Before the fix `pnpm test:play ghost` could not fail on a word
    // its detector missed — the vibe path had this gate and the ghost path
    // did not.
    const leaky = GHOST_OK.replace('a clean line', 'a clean 2 line');
    const q = quiet();
    try {
      expect(reportPlay({ ok: true, text: leaky, leaked: false }, 'reader')).toBe(1);
      expect(q.stderr()).toMatch(/leaked \(2\)/);
    } finally {
      q.stop();
    }
  });

  it('a transcript with no footer fails rather than passing uninspected', () => {
    const q = quiet();
    try {
      const cut = GHOST_OK.split('\n').slice(0, 4).join('\n');
      expect(reportPlay({ ok: true, text: cut, leaked: false }, 'reader')).toBe(1);
      expect(q.stderr()).toMatch(/cannot inspect the screen/);
    } finally {
      q.stop();
    }
  });
});

describe('the runners never print a stack (F-0bf55e37)', () => {
  it('film with an unwritable out directory names the failure', () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), 'film-out-'));
    const notADir = path.join(dir, 'taken');
    writeFileSync(notADir, 'this is a file, not a directory');
    const r = run('film.mjs', ['--out', notADir]);
    expect(r.status).not.toBe(0);
    expect(r.stderr).not.toMatch(/^\s+at /m);
    expect(r.stderr).not.toMatch(/node:internal/);
    expect(r.stderr.trim().split('\n').length).toBeLessThanOrEqual(2);
  });
});

describe('voice names its pattern files and personas (F-df9afb08)', () => {
  it('an unknown flag and a bad port are exit 2, not a silent default', () => {
    const unknown = run('voice.mjs', ['--por', '7788']);
    expect(unknown.status).toBe(2);
    expect(unknown.stderr).toMatch(/unknown flag --por/);
    const eqForm = run('voice.mjs', ['--port=abc', '--check']);
    expect(eqForm.status).toBe(2);
    expect(eqForm.stderr).toMatch(/--port wants 1-65535, got abc/);
    expect(eqForm.stderr).not.toMatch(/no voice worker/);
    const help = run('voice.mjs', ['--help']);
    expect(help.status, help.stderr).toBe(0);
    expect(help.stdout).toMatch(/usage: pnpm voice/);
  });

  it('a renamed persona or a moved line names itself instead of throwing', () => {
    expect(voiceFor({ boss: { menu: { voice: { preset: 'x' } } } }, 'menu')).toEqual({
      preset: 'x',
    });
    expect(() => voiceFor({ boss: {} }, 'menu')).toThrow(
      /personas\.json has no voice for the menu/,
    );
    expect(() => voiceFor({}, 'doorman')).toThrow(/no voice for the doorman/);
    expect(lineFor({ boss: { menu: ['a line'] } }, 'menu')).toBe('a line');
    expect(() => lineFor({ boss: { menu: [] } }, 'menu')).toThrow(/voice\.json has no line/);
  });
});

describe('the transcript runner reads a whole run (C-w1-05)', () => {
  it('a chat row carries who, the check-in, the beat and the level', () => {
    const row = chatRow({ level: 2, at: 12.25, beat: 'code', who: 'agent', line: 'on it' });
    expect(row).toMatch(/lvl {2}2/);
    expect(row).toMatch(/t {3}12\.3/);
    expect(row).toMatch(/code/);
    expect(row).toMatch(/agent/);
    expect(row).toMatch(/on it$/);
    expect(row).not.toMatch(/check-in/);
    const nag = chatRow({
      level: 1,
      at: 1,
      beat: 'code',
      who: 'user',
      line: 'how goes',
      nag: true,
    });
    expect(nag).toMatch(/check-in/);
    expect(toastRow({ at: 3, what: 'milestone first payday' })).toMatch(
      /t {4}3\.0 {2}milestone first payday/,
    );
  });

  it('it reads what it printed: a line the screen may not carry is named', () => {
    expect(leaksIn(['a clean line', 'the build hums along'])).toEqual([]);
    expect(leaksIn(['2 cats reviewed'])[0]).toMatch(/^2 in /);
    expect(leaksIn(['the score is in'])[0]).toMatch(/^score in /);
  });

  it('usage and an unknown flag behave like every other runner', () => {
    const help = run('transcript.mjs', ['--help']);
    expect(help.status, help.stderr).toBe(0);
    expect(help.stdout).toMatch(/usage: pnpm transcript/);
    expect(help.stdout).toMatch(/pnpm transcript compact/);
    expect(help.stdout).toMatch(/--all-levels/);
    expect(help.stdout).toMatch(/--self-check/);
    const bad = run('transcript.mjs', ['vibe-typer', '--nope', '1']);
    expect(bad.status).toBe(2);
    expect(bad.stderr).toMatch(/unknown flag --nope/);
    const cabinet = run('transcript.mjs', ['house-call']);
    expect(cabinet.status).toBe(2);
    expect(cabinet.stderr).toMatch(/unknown cabinet house-call/);
    const mixed = run('transcript.mjs', ['ghost', '--all-levels']);
    expect(mixed.status).toBe(2);
    expect(mixed.stderr).toMatch(/ghost takes no --all-levels/);
  });

  it('--self-check plays one short level and reads it back clean', () => {
    const r = run('transcript.mjs', ['--self-check'], 180000);
    expect(r.status, r.stderr).toBe(0);
    expect(r.stdout).toMatch(/self-check: \d+ lines, no leak/);
    expect(r.stdout).toMatch(/^lvl {2}1 .*user/m);
    expect(r.stdout).toMatch(/^end: /m);
    expect(r.stderr).not.toMatch(/^\s+at /m);
  }, 180000);

  it('plays compact and scans its diegetic screen clean (F-528933a1, F-c033b622)', () => {
    const r = run(
      'transcript.mjs',
      ['compact', '--tier', '0', '--bot', 'idle', '--seed', '1'],
      60000,
    );
    expect(r.status, r.stderr).toBe(0);
    expect(r.stdout).toMatch(/^COMPACT! /m);
    expect(r.stdout).toMatch(/^epoch: /m);
    expect(r.stdout).toMatch(/^anchors: /m);
    expect(r.stdout).toMatch(/^replay: /m);
    expect(r.stdout).toMatch(/^window: closed/m);
    expect(r.stderr).not.toMatch(/leak:/);

    const badFlag = run('transcript.mjs', ['compact', '--fixture', 'naive-ndjson']);
    expect(badFlag.status).toBe(2);
    expect(badFlag.stderr).toMatch(/compact takes only --tier, --bot and --seed/);

    const badBot = run('transcript.mjs', ['compact', '--bot', 'nope']);
    expect(badBot.status).toBe(2);
    expect(badBot.stderr).toMatch(/unknown bot nope/);
  }, 60000);

  it('plays compact with an active bot at tier 1 and rejects inapplicable flags (F-b955d6d7)', () => {
    const active = run(
      'transcript.mjs',
      ['compact', '--tier', '1', '--bot', 'tactical', '--seed', '1'],
      60000,
    );
    expect(active.status, active.stderr).toBe(0);
    expect(active.stdout).toMatch(/^COMPACT! · tier .+ · bot tactical · seed 1 · code /m);
    expect(active.stdout).toMatch(
      /^t\s*\d+\.\d+\s+(epoch|compact|collapse|quarantine|anchor|surge)\s+/m,
    );
    expect(active.stdout).toMatch(/^t\s*\d+\.\d+\s+end\s+/m);
    expect(active.stdout).toMatch(/^window: closed · pieces [1-9]\d*/m);
    expect(active.stderr).not.toMatch(/leak:/);

    for (const extra of [
      ['--tapes', 'fixtures/tapes'],
      ['--all-levels'],
      ['--level', '0'],
      ['--stack', 'python'],
      ['--endless', 'yes'],
    ]) {
      const bad = run('transcript.mjs', ['compact', ...extra]);
      expect(bad.status, extra.join(' ')).toBe(2);
      expect(bad.stderr, extra.join(' ')).toMatch(/compact takes only --tier, --bot and --seed/);
    }
  }, 60000);
});

describe('runner isolation, flag validation, and bug regressions (F-fcd6e836, F-c3757220)', () => {
  it('isolates concurrent bundleModule calls and cleans up temporary files', async () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), 'bundle-iso-'));
    try {
      const [a, b, c] = await Promise.all([
        bundleModule({
          contents: 'export const id = 1;',
          outDir: dir,
          outFile: '.same.mjs',
          what: 'one',
        }),
        bundleModule({
          contents: 'export const id = 2;',
          outDir: dir,
          outFile: '.same.mjs',
          what: 'two',
        }),
        bundleModule({
          contents: 'export const id = 3;',
          outDir: dir,
          outFile: '.same.mjs',
          what: 'three',
        }),
      ]);
      expect([a.id, b.id, c.id]).toEqual([1, 2, 3]);
      expect(readdirSync(dir)).toEqual([]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('runs concurrent transcript processes without colliding on bundle filenames', async () => {
    const execAsync = (args) =>
      new Promise((resolve) => {
        const child = spawn(
          process.execPath,
          [path.join(ROOT, 'scripts', 'transcript.mjs'), ...args],
          {
            cwd: ROOT,
            encoding: 'utf8',
          },
        );
        let stderr = '';
        child.stderr.on('data', (chunk) => {
          stderr += String(chunk);
        });
        child.on('close', (status) => resolve({ status, stderr }));
      });
    const [r1, r2] = await Promise.all([
      execAsync(['compact', '--tier', '0', '--bot', 'idle', '--seed', '1']),
      execAsync(['compact', '--tier', '0', '--bot', 'idle', '--seed', '2']),
    ]);
    expect(r1.status, r1.stderr).toBe(0);
    expect(r2.status, r2.stderr).toBe(0);
  }, 60000);

  it('runFrames handles unsorted/closely-spaced times and labels early scene with floor(t)', () => {
    const state = { t: 0, scene: null };
    const written = [];
    const frames = runFrames({
      state,
      times: [2, 0.5, 0.52],
      step: () => {
        state.t += 1 / 30;
      },
      writeFrame: (label) => written.push(label),
    });
    expect(frames).toBe(3);
    expect(written).toEqual([0.5, 0.52, 2]);

    const earlyState = { t: 0, scene: null };
    const earlyWritten = [];
    let tick = 0;
    const earlyFrames = runFrames({
      state: earlyState,
      times: [200],
      step: () => {
        tick += 1;
        earlyState.t += 0.5;
        if (tick === 3) earlyState.scene = { cleared: [] };
      },
      writeFrame: (label) => earlyWritten.push(label),
    });
    expect(earlyFrames).toBe(1);
    expect(earlyWritten).toEqual([1]);
  });

  it('whyFailed uses structured Transcript.why and rejects inapplicable ghost flags', () => {
    const msg = whyFailed(
      {
        ok: false,
        why: 'bar',
        ended: 'calls',
        leaked: false,
        revealed: [],
        lies: [],
        text: 'Ghost on the Menu\nendless\nrun ended: calls\nrevealed: none',
      },
      'reader',
    );
    expect(msg).not.toMatch(/overrun/);
    expect(msg).toMatch(/bar not met/);

    for (const [script, args, re] of [
      ['play.mjs', ['ghost', '--stack', 'python'], /ghost takes no --stack or --level/],
      ['play.mjs', ['ghost', '--level', '1'], /ghost takes no --stack or --level/],
      ['transcript.mjs', ['ghost', '--stack', 'python'], /ghost takes no --stack/],
      [
        'transcript.mjs',
        ['ghost', '--endless', 'yes', '--fixture', 'naive-ndjson'],
        /no --fixture/,
      ],
      ['transcript.mjs', ['ghost', '--endless', 'yes', '--climb', '1'], /no --fixture or --climb/],
    ]) {
      const r = run(script, args);
      expect(r.status, `${script} ${args.join(' ')}`).toBe(2);
      expect(r.stderr, `${script} ${args.join(' ')}`).toMatch(re);
    }
  });

  it('voice resolves platform venv path and sit skips retired tags + validates URLs', () => {
    expect(venvPython('win32', '/repo')).toBe(path.resolve('/repo', '.venv/Scripts/python.exe'));
    expect(venvPython('linux', '/repo')).toBe(path.resolve('/repo', '.venv/bin/python'));
    expect(
      sitModels(['deepseek-v3.1:671b-cloud', 'qwen3-coder:480b-cloud', 'glm-4.6:cloud']),
    ).toEqual([]);
    expect(SKIP_MODEL.test('glm-4.6:cloud')).toBe(true);

    for (const args of [
      ['--ollama', 'ftp://127.0.0.1:11434'],
      ['--voice-url', 'host.docker.internal:7788'],
      ['--cabinet', 'vibe-typer', '--ollama', 'http://user:pass@127.0.0.1:11434'],
      ['--speed', '1e-12'],
      ['--speed', '101'],
    ]) {
      const r = run('sit.mjs', args);
      expect(r.status, args.join(' ')).toBe(2);
      expect(r.stderr, args.join(' ')).toMatch(/http:\/\/|credentials|0\.05\.\.100/);
    }
  });

  it('rejects missing or unreadable --tapes / CABINET_TAPES_USER in CLI runners (F-02e17cd3)', () => {
    const missing = path.join(os.tmpdir(), `missing-tapes-${process.pid}`);
    for (const [script, args] of [
      ['play.mjs', ['ghost', '--tapes', missing, '--fixture', 'naive-ndjson']],
      ['play.mjs', ['ghost', '--tapes', missing, '--endless', 'yes']],
      ['sit.mjs', ['--tapes', missing]],
      ['transcript.mjs', ['ghost', '--tapes', missing]],
      ['transcript.mjs', ['vibe-typer', '--tapes', missing]],
    ]) {
      const r = run(script, args);
      expect(r.status, `${script} ${args.join(' ')}`).toBe(2);
      expect(r.stderr, `${script} ${args.join(' ')}`).toMatch(/does not exist/);
    }
    const envMissing = run('sit.mjs', [], 8000, {
      env: { ...process.env, CABINET_TAPES_USER: missing },
    });
    expect(envMissing.status).toBe(2);
    expect(envMissing.stderr).toMatch(/CABINET_TAPES_USER/);

    const envEmpty = run('sit.mjs', ['--fixture', 'nope'], 8000, {
      env: { ...process.env, CABINET_TAPES_USER: '' },
    });
    expect(envEmpty.status).toBe(2);
    expect(envEmpty.stderr).toMatch(/unknown fixture nope/);
  });

  it('reports import errors on existing dist modules as exit 1 rather than exit 3 build-it-first (F-16568a65)', () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), 'play-dist-err-'));
    try {
      const missingRes = run('play.mjs', ['compact'], 8000, { cwd: dir });
      expect(missingRes.status).toBe(3);
      expect(missingRes.stderr).toMatch(/build it first/);

      const distFile = path.join(dir, 'packages', 'compact', 'dist', 'play.js');
      mkdirSync(path.dirname(distFile), { recursive: true });
      writeFileSync(distFile, "throw new Error('broken workspace dep');\n");
      const failRes = run('play.mjs', ['compact'], 8000, { cwd: dir });
      expect(failRes.status).toBe(1);
      expect(failRes.stderr).toMatch(/failed to load .*broken workspace dep/);
      expect(failRes.stderr).not.toMatch(/build it first/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('filters retired models and avoids retired defaults in sit-vibe.mjs (F-2abb49d3)', () => {
    const src = readFileSync(path.join(ROOT, 'scripts', 'sit-vibe.mjs'), 'utf8');
    expect(src).not.toMatch(/qwen3-coder:480b-cloud/);
    const skipped = run('sit-vibe.mjs', ['--model', 'qwen3-coder:480b-cloud']);
    expect(skipped.status, skipped.stderr).toBe(0);
    expect(skipped.stdout).toMatch(/qwen3-coder:480b-cloud is SKIP_MODEL, never POSTed/);
    expect(skipped.stdout).toMatch(/no model named, nothing to sit/);
  });

  it('validates voice worker payloads, VOICE_TOKEN headers, and sitMcp fire bounds (F-8cef1a3e, F-d2c6370b)', () => {
    expect(() => voiceAuthHeaders('tok\r\nX-Injected: 1')).toThrow(/control characters/);
    expect(() => voiceAuthHeaders('tok\0')).toThrow(/control characters/);
    expect(voiceAuthHeaders('')).toEqual({});
    expect(() => parseHealthPayload(null)).toThrow(/expected fields/);
    expect(() => parseHealthPayload({})).toThrow(/expected fields/);
    expect(parseStatsPayload(null)).toBeNull();
    expect(parseStatsPayload({ engine: 'kokoro' })).toBeNull();
    expect(parseSpeakPayload(null)).toBeNull();
    expect(parseSpeakPayload([])).toBeNull();

    const round = {
      duration: 20,
      waveBounds: [{ atom: 'poison.x', t0: 0, t1: 10 }],
    };
    const baseState = {
      bossIntent: null,
      boss: { alive: true },
      scene: null,
      wave: 0,
      t: 5,
    };
    expect(
      shouldRecordSpentFire({
        had: 'spread',
        state: baseState,
        before: { x: 100, shots: 0 },
        round,
        bossFires: true,
        bossKindFor: () => 'whisperer',
      }),
    ).toBe(true);
    expect(
      shouldRecordSpentFire({
        had: 'spread',
        state: { ...baseState, t: 10 },
        before: { x: 100, shots: 0 },
        round,
        bossFires: true,
        bossKindFor: () => 'whisperer',
      }),
    ).toBe(false);
    expect(
      shouldRecordSpentFire({
        had: 'spread',
        state: baseState,
        before: { x: 100, shots: 0 },
        round,
        bossFires: false,
        bossKindFor: () => 'whisperer',
      }),
    ).toBe(false);
  });

  it('keeps runner --help lines <= 80 columns and enforces Wave 8 CLI help/guard contracts', () => {
    for (const [script, args, expected] of [
      ['play.mjs', ['--help'], /next: pnpm build/],
      ['film.mjs', ['--help'], /next:/],
      ['sit.mjs', ['--help'], /--cabinet ghost\|vibe-typer/],
      ['sit-vibe.mjs', ['--help'], /pnpm voice/],
      ['transcript.mjs', ['--help'], /ghost --endless yes.*\[--tapes dir\]/s],
    ]) {
      const r = run(script, args);
      expect(r.status, `${script}: ${r.stderr}`).toBe(0);
      expect(r.stdout, script).toMatch(expected);
      for (const line of r.stdout.trimEnd().split(/\r?\n/)) {
        expect(line.length, `${script} line > 80: ${line}`).toBeLessThanOrEqual(80);
      }
    }

    const badTyperBot = run('play.mjs', ['vibe-typer', '--bot', 'nope']);
    expect(badTyperBot.status).toBe(2);
    expect(badTyperBot.stderr).toMatch(/typist:wpm\[:rate\]/);

    expect(() => readCabinet(['--cabinet'])).toThrow(/missing value for --cabinet/);
    expect(() => readCabinet(['--cabinet', '--help'])).toThrow(/missing value for --cabinet/);
    expect(() => readCabinet(['--cabinet='])).toThrow(/missing value for --cabinet/);
    for (const badCab of [['--cabinet'], ['--cabinet', '--help']]) {
      const r = run('sit.mjs', badCab);
      expect(r.status, badCab.join(' ')).toBe(2);
      expect(r.stderr, badCab.join(' ')).toMatch(/missing value for --cabinet/);
    }

    const selfCheckTier = run('transcript.mjs', ['--self-check', '--tier', '1']);
    expect(selfCheckTier.status).toBe(2);
    expect(selfCheckTier.stderr).toMatch(/--self-check/);

    const sitSrc = readFileSync(path.join(ROOT, 'scripts', 'sit.mjs'), 'utf8');
    expect(sitSrc).toMatch(/no worker answered, and --voice on asks anyway \(pnpm voice\)/);

    const openPlan = { id: 'lvl-one', stack: 'bash', product: 'opening app' };
    const nextPlan = { id: 'lvl-two', stack: 'python', product: 'second tool' };
    let tick = 0;
    const mockState = {
      plan: openPlan,
      levelIndex: 0,
      beat: 'code',
      clock: 0,
      over: false,
      events: [],
      chat: [{ who: 'user', at: 0, line: 'build opening app' }],
    };
    const fakeM = {
      parseBot: () => ({ name: 'perfect' }),
      createRun: () => mockState,
      botFor: () => () => ({}),
      stepRun: (st) => {
        tick += 1;
        if (tick === 1) {
          st.levelIndex = 1;
          st.plan = nextPlan;
          st.chat.push({ who: 'user', at: 1.5, line: 'build second tool' });
        } else {
          st.over = true;
        }
      },
    };
    const endlessRun = runVibeLevel(fakeM, {
      tier: 0,
      seed: 1,
      endless: true,
      level: 0,
      bot: 'perfect',
      integration: [],
    });
    expect(endlessRun.openingPlan).toEqual(openPlan);
    expect(endlessRun.leaks).toEqual([]);
    expect(endlessRun.rows).toContain(formatLevelBanner({ levelIndex: 1, plan: nextPlan }));
    const bannerIdx = endlessRun.rows.indexOf(
      '--- lvl 2 · lvl-two · python · product second tool ---',
    );
    expect(bannerIdx).toBeGreaterThan(0);
    expect(endlessRun.rows[bannerIdx + 1]).toMatch(/lvl {2}2.*build second tool/);
  });

  it('aligns sweep summary revealed column and preserves spacing for 40+ char fixture names (F-a5e24be8)', () => {
    const agg = new Map([['1/reader', { n: 20, lamps: 5, dead: 0, rev: 18, lies: 20 }]]);
    const summary = formatSummaryTable(agg);
    const header = summary[0].replace(/^\n/, '');
    const row = summary[2];
    expect(row.indexOf('18/20')).toBe(header.indexOf('revealed'));
    expect(header.indexOf('revealed')).toBe(35);

    const longName = 'a'.repeat(42);
    const table = formatFixtureTable([
      { name: longName, tier: 1, bot: 'reader', lies: 2, revealed: 2, ended: null, lives: 3 },
    ]);
    expect(table[2]).toMatch(new RegExp(`^${longName} 1\\s+reader`));
    expect(table[0].indexOf('tier')).toBe(table[2].indexOf('1'));
  });
});
