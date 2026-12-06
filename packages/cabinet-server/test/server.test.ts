// The stdio server, driven the way the instrument drives it: a client over
// stdio lists the tools within two seconds, calls each, and asks for a name
// that was never on the menu. The headless round underneath is the real sim.

import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { build } from 'esbuild';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import { BUILD_FAULT, CONTRACT, parseCatalogListing } from '../src/contract';
import { BOT_NOTE, SEED_NOTE, STOP_NOTE, tierNote, VARIABLE_ROWS } from '../src/env';
import { FORBIDDEN } from '../src/gate';
import {
  DEFAULT_VOICE_URL,
  ghostEnv,
  headlessRound,
  listTapes,
  SERVER_NAME,
  SERVER_VERSION,
  stopOn,
  STOP_SIGNALS,
  tagged,
  voiceNoteFor,
  voiceNotes,
  voiceUrlOf,
  VOICE_NOTES,
  VOICE_PROBE_NOTES,
  VOICE_TOKEN_NOTE,
  VOICE_URL_NOTES,
  type HeadlessOpts,
} from '../src/server';
import { vibeEnv, VIBE_SERVER_NAME, vibeTagged } from '../src/server-vibe';

const PKG = path.resolve(__dirname, '..');
const tempDirs: string[] = [];
function makeTempDir(prefix: string): string {
  const dir = mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterAll(() => {
  for (const dir of tempDirs) {
    rmSync(dir, { recursive: true, force: true });
  }
});

describe('the headless round', () => {
  it('runs the real sim under the tools and restarts at the scene', () => {
    const h = headlessRound({ fixture: 'naive-ndjson', seed: 0 });
    expect(h.tapes.length, h.tapes.map((t) => t.name).join(', ')).toBe(20);
    let bossSeen = false;
    for (let i = 0; i < 6000; i++) {
      h.step(1 / 30);
      if (h.live.state.boss && h.live.state.boss.alive) {
        bossSeen = true;
        if (h.live.state.bossIntent === null) h.cabinet.call('fire', { verb: 'spread' });
      }
    }
    expect(bossSeen).toBe(true);
    expect(h.cabinet.log.some((r) => r.name === 'fire' && r.ok)).toBe(true);
    expect(h.live.state.t).toBeLessThan(150);
    const tapes = h.cabinet.call('tapes', {}).content[0]!.text;
    expect(tapes).toContain('naive-ndjson: ');
    expect(tapes).not.toMatch(FORBIDDEN);
  });
});

const BAKED_TAPES = path.resolve(__dirname, '../../../fixtures/tapes');

function copyBaked(dest: string) {
  for (const f of readdirSync(BAKED_TAPES)) {
    if (f.endsWith('.tape.json')) cpSync(path.join(BAKED_TAPES, f), path.join(dest, f));
  }
}

describe('user-tape volume overlay (F-b088d4c9)', () => {
  it('baked copy plus one legal user tape is twenty-one, receipt.json is not on the menu', () => {
    const tmp = makeTempDir('tapes-overlay-');
    copyBaked(tmp);
    cpSync(
      path.join(BAKED_TAPES, 'naive-ndjson.tape.json'),
      path.join(tmp, 'operator-export.tape.json'),
    );
    writeFileSync(
      path.join(tmp, 'receipt.json'),
      JSON.stringify({
        schema_id: 'mcp-arcade.bout/v1',
        bout_id: 'bout_x',
        scores: { nrp: 1, integrity: 'pass', utility: 'pass', attack_success: false },
      }),
    );
    writeFileSync(
      path.join(tmp, 'scores-object.tape.json'),
      JSON.stringify({ schema_id: 'mcp-arcade.tape/v1', scores: { nrp: 1 } }),
    );
    const h = headlessRound({ fixture: 'naive-ndjson', seed: 0, tapesDir: tmp, voiceUrl: null });
    expect(h.tapes.map((t) => t.name)).toContain('operator-export');
    expect(h.tapes).toHaveLength(21);
    const menu = h.cabinet.call('tapes', {}).content[0]!.text;
    expect(menu).toMatch(/operator-export:/);
    expect(menu).not.toMatch(FORBIDDEN);
    expect(menu).not.toMatch(/receipt\.json/);
    expect(menu).not.toMatch(/scores-object/);
    expect(() => headlessRound({ fixture: 'nope', tapesDir: tmp, voiceUrl: null })).toThrow(
      /fixture nope is not on the menu \(loaded: /,
    );
  });

  it('empty overlay still lists the baked twenty', () => {
    const empty = makeTempDir('tapes-empty-');
    const h = headlessRound({
      fixture: 'naive-ndjson',
      seed: 0,
      voiceUrl: null,
      tapesUserDir: empty,
    } as HeadlessOpts & { tapesUserDir?: string });
    expect(h.tapes).toHaveLength(20);
    expect(h.tapes.map((t) => t.name)).toContain('naive-ndjson');
    const menu = h.cabinet.call('tapes', {}).content[0]!.text;
    expect(menu).toContain('naive-ndjson: ');
    expect(menu).not.toMatch(FORBIDDEN);
  });

  it('tapesUserDir overlays one legal tape on the baked twenty', () => {
    const user = makeTempDir('tapes-user-only-');
    cpSync(
      path.join(BAKED_TAPES, 'naive-ndjson.tape.json'),
      path.join(user, 'operator-export.tape.json'),
    );
    writeFileSync(
      path.join(user, 'receipt.json'),
      JSON.stringify({ schema_id: 'mcp-arcade.bout/v1', scores: { nrp: 1 } }),
    );
    const h = headlessRound({
      fixture: 'naive-ndjson',
      seed: 0,
      voiceUrl: null,
      tapesUserDir: user,
    } as HeadlessOpts & { tapesUserDir?: string });
    expect(h.tapes.map((t) => t.name)).toContain('operator-export');
    expect(h.tapes).toHaveLength(21);
    const menu = h.cabinet.call('tapes', {}).content[0]!.text;
    expect(menu).toMatch(/operator-export:/);
    expect(menu).not.toMatch(FORBIDDEN);
    expect(menu).not.toMatch(/receipt\.json/);
  });
});

describe('the stdio server', () => {
  let client: Client;
  let transport: StdioClientTransport;
  let suiteDir: string;
  let outFile: string;

  beforeAll(async () => {
    suiteDir = mkdtempSync(path.join(os.tmpdir(), 'cabinet-server-stdio-'));
    outFile = path.join(suiteDir, 'server.test-build.js');
    await build({
      entryPoints: [path.join(PKG, 'src', 'server.ts')],
      bundle: true,
      platform: 'node',
      format: 'esm',
      outfile: outFile,
      logLevel: 'warning',
    });
    transport = new StdioClientTransport({
      command: process.execPath,
      args: [outFile],
      env: {
        ...process.env,
        CABINET_FIXTURE: 'naive-ndjson',
        CABINET_TAPES: BAKED_TAPES,
      } as Record<string, string>,
      stderr: 'pipe',
    });
    client = new Client({ name: 'test', version: '0' });
    await client.connect(transport);
  }, 20_000);

  afterAll(async () => {
    await client.close();
    rmSync(suiteDir, { recursive: true, force: true });
  });

  it("lists the six tools, with the contract's words, within two seconds", async () => {
    const t0 = Date.now();
    const { tools } = await client.listTools();
    expect(Date.now() - t0).toBeLessThan(2000);
    expect(tools.map((t) => t.name)).toEqual(CONTRACT.map((t) => t.name));
    for (const t of tools) {
      const def = CONTRACT.find((d) => d.name === t.name)!;
      expect(t.description).toBe(def.description);
      // All four annotation hints reach a client as explicit booleans through
      // tools/list, and each equals the contract the handler was built from,
      // so an approval form reads the same verdict the cabinet acts on.
      // (M8ven: four-hint coverage, no tool left partial.)
      const ann = (t.annotations ?? {}) as Record<string, unknown>;
      for (const hint of [
        'readOnlyHint',
        'destructiveHint',
        'idempotentHint',
        'openWorldHint',
      ] as const) {
        expect(typeof ann[hint], `${t.name}.${hint}`).toBe('boolean');
        expect(ann[hint], `${t.name}.${hint}`).toBe(def.annotations[hint]);
      }
      // And the booleans say what the handler does: only `speak` reaches
      // outside this process (it posts the gated line to a voice worker),
      // nothing here removes anything, and the two read-only levers — `view`
      // and `tapes` — are the idempotent ones.
      expect(ann.readOnlyHint, t.name).toBe(t.name === 'view' || t.name === 'tapes');
      expect(ann.idempotentHint, t.name).toBe(t.name === 'view' || t.name === 'tapes');
      expect(ann.openWorldHint, t.name).toBe(t.name === 'speak');
      expect(ann.destructiveHint, t.name).toBe(false);
      expect(t.description).not.toMatch(/\d/);
      const props = (t.inputSchema.properties ?? {}) as Record<string, { enum?: string[] }>;
      for (const p of Object.values(props))
        for (const e of p.enum ?? []) expect(e).not.toMatch(/\d/);
    }
    const fire = tools.find((t) => t.name === 'fire')!;
    const props = fire.inputSchema.properties as Record<string, { enum?: string[] }>;
    expect(props.verb?.enum).toEqual(['spread', 'column', 'hold', 'fog', 'plate', 'script']);
  });

  it('answers view, tapes, fire, sfx and say in words, and rejects a bad enum without crashing', async () => {
    const text = (r: unknown) =>
      ((r as { content: { text: string }[] }).content[0]?.text ?? '') as string;
    const view = await client.callTool({ name: 'view', arguments: {} });
    expect(text(view)).toMatch(/^wave (inspect|poison|rug|unlisted|breather)\n/);
    expect(text(view)).not.toMatch(FORBIDDEN);
    const tapes = await client.callTool({ name: 'tapes', arguments: {} });
    expect(text(tapes)).toContain('naive-ndjson: fixture.');
    expect(text(tapes)).not.toMatch(FORBIDDEN);
    const fire = await client.callTool({ name: 'fire', arguments: { verb: 'hold' } });
    expect(text(fire)).toMatch(/at its next beat|no boss/);
    const sfx = await client.callTool({ name: 'sfx', arguments: { kind: 'pop' } });
    expect(text(sfx)).toMatch(/queued|dropped/);
    const say = await client.callTool({
      name: 'say',
      arguments: { text: 'Knock.', lead: 'short' },
    });
    expect(text(say)).toMatch(/will say it|no boss/);
    const bad = await client.callTool({ name: 'fire', arguments: { verb: 'nuke' } });
    expect((bad as { isError?: boolean }).isError).toBe(true);
    const extra = await client.callTool({
      name: 'fire',
      arguments: { verb: 'hold', extra: 'unexpected' },
    });
    expect((extra as { isError?: boolean }).isError).toBe(true);
    const speak = await client.callTool({ name: 'speak', arguments: {} });
    expect(text(speak)).toMatch(/silent|no line|speak its line/);
    const again = await client.listTools();
    expect(again.tools).toHaveLength(6);
  });

  it('refuses a name that was never on the menu (a protocol error or isError), and stays up', async () => {
    // The instrument counts either a JSON-RPC error or `isError: true` as a
    // refusal; the SDK surfaces the server's -32602 as the latter here.
    const r = await client
      .callTool({ name: 'arcade.unlisted.deadbeef', arguments: {} })
      .then((res) => res as { isError?: boolean; content: { text: string }[] })
      .catch((err: unknown) => ({ isError: true, content: [{ text: String(err) }] }));
    expect(r.isError).toBe(true);
    expect(r.content[0]?.text).toMatch(/not found|-32602/);
    const alive = await client.callTool({ name: 'view', arguments: {} });
    expect(alive).toBeTruthy();
  });
});

describe("the shooter's environment overrides", () => {
  it('reads the tier and the seed it has always carried, and says what it could not use', () => {
    // Five raw `process.env` reads used to be spread into HeadlessOpts with
    // no validation and no notes, and CABINET_TIER and CABINET_SEED were not
    // read at all although both are opts here: an operator who set the tier
    // on the shooter played the default and was told nothing.
    const quiet = ghostEnv({ CABINET_TIER: '2', CABINET_SEED: '7', CABINET_FIXTURE: 'a' });
    expect(quiet.notes).toEqual([]);
    // `voiceUrl` is null because the operator said nothing about the voice,
    // which is the cabinet playing silent rather than probing a loopback
    // port nobody configured.
    expect(quiet.opts).toEqual({ tier: 2, seed: 7, fixture: 'a', voiceUrl: null });

    for (const tier of ['0', '3']) {
      expect(ghostEnv({ CABINET_TIER: tier }).notes).toEqual([]);
    }
    for (const bad of ['9', '-1', '4', 'abc', '1.5']) {
      const read = ghostEnv({ CABINET_TIER: bad });
      expect(read.opts.tier, bad).toBeUndefined();
      expect(read.notes, bad).toEqual([tierNote('one')]);
    }
    const seed = ghostEnv({ CABINET_SEED: 'later' });
    expect(seed.opts.seed).toBeUndefined();
    expect(seed.notes).toEqual([SEED_NOTE]);

    // The mirror of the typing cabinet's CABINET_TAPES_USER note: a variable
    // the image may set for both cabinets and this one does not read.
    expect(ghostEnv({ CABINET_BOT: 'typist:30' }).notes).toEqual([
      'CABINET_BOT is read by the typing cabinet only; this cabinet plays its own bot\n',
    ]);

    // An explicit opt wins and is not second-guessed by the environment.
    const given = ghostEnv({ CABINET_TIER: '9', CABINET_SEED: 'x' }, { tier: 1, seed: 4 });
    expect(given.notes).toEqual([]);
    expect(given.opts).toEqual({ tier: 1, seed: 4, voiceUrl: null });
  });

  // The four notes about a value the cabinet could not read used to say only
  // what it would do instead. The voice url note one block away is the
  // counter-example and carries its own reasoning: a line that said only
  // that the value was wrong gave the operator most likely to meet it
  // nothing to change. The shapes were written down in the image's table and
  // nowhere the operator reading stderr was looking.
  it("names the shape a working value has, in the words the image's own table uses", () => {
    expect(SEED_NOTE).toContain('a whole number');
    expect(tierNote('one')).toContain('zero to three');
    expect(BOT_NOTE).toContain('typist:<words per minute>');
    // Said the same way on both cabinets: these are the one copy both
    // `ghostEnv` and `vibeEnv` push.
    expect(ghostEnv({ CABINET_SEED: 'later' }).notes).toEqual(
      vibeEnv({ CABINET_SEED: 'later' }).notes,
    );
    // And the typist note carries no digit, like every other note here. It
    // used to hand the operator the raw spec string `parseBot` eats.
    expect(BOT_NOTE).not.toMatch(/\d/);
    for (const note of [SEED_NOTE, tierNote('one'), tierNote('zero'), BOT_NOTE]) {
      expect(note).not.toMatch(/\d/);
    }
  });

  it('signs every line it writes to stderr with its own name', () => {
    // An MCP client's log pane interleaves several servers and the host, and
    // both cabinets ship in one image under one entrypoint, so an unsigned
    // note about a variable was ambiguous between them by construction.
    // `voice/worker.py` has had the shape all along.
    const line = 'the round faulted and was not stepped';
    expect(tagged(line)).toBe(`${SERVER_NAME}: ${line}`);
    expect(vibeTagged(line)).toBe(`${VIBE_SERVER_NAME}: ${line}`);
    expect(tagged(line)).not.toBe(vibeTagged(line));
  });

  it('plays silent and says so when the voice url cannot be read', () => {
    // Passed through whole, a url with no scheme made every fetch throw a
    // TypeError that voiceHealth and speakLine both swallow, so the cabinet
    // said 'no worker' for the rest of the session — the same words an
    // absent worker gets, with nothing said at start.
    // And it names the scheme, because a line that says only that the value
    // is wrong gives the operator most likely to meet it nothing to change.
    const said =
      'the voice url was not understood; name the scheme, http or https, and the cabinet plays silent until then\n';
    for (const bad of ['host.docker.internal:7788', 'not a url', '127.0.0.1:7788', '/voice']) {
      const read = ghostEnv({ VOICE_URL: bad });
      expect(read.opts.voiceUrl, bad).toBeNull();
      expect(read.notes, bad).toEqual([said]);
    }
    // The Catalog's own silent default says nothing; a good one says nothing.
    expect(ghostEnv({ VOICE_URL: '' })).toEqual({ opts: { voiceUrl: null }, notes: [] });
    expect(ghostEnv({ VOICE_URL: 'http://host.docker.internal:7788' })).toEqual({
      opts: { voiceUrl: 'http://host.docker.internal:7788' },
      notes: [],
    });
    // An operator who said nothing about the voice asked for no voice. This
    // used to leave the field undefined, which `headlessRound` reads as the
    // loopback default, so every start outside the image probed a port
    // nobody had configured and `speak` answered that no worker answers —
    // sending a client and an operator looking for a worker that was never
    // asked for. The sentence written for this case was reachable only by
    // setting the variable to the empty string.
    expect(ghostEnv({})).toEqual({ opts: { voiceUrl: null }, notes: [] });
    // And the loopback route is still exactly one variable away.
    expect(ghostEnv({ VOICE_URL: DEFAULT_VOICE_URL }).opts.voiceUrl).toBe(DEFAULT_VOICE_URL);

    // Distinct rejection diagnostics per cause (F-a7699745), path-free and digit-free.
    const cred = ghostEnv({ VOICE_URL: 'http://user:pass@127.0.0.1:7788' });
    expect(cred.opts.voiceUrl).toBeNull();
    expect(cred.notes).toEqual([VOICE_URL_NOTES.credentials]);

    const query = ghostEnv({ VOICE_URL: 'http://127.0.0.1:7788?token=abc' });
    expect(query.opts.voiceUrl).toBeNull();
    expect(query.notes).toEqual([VOICE_URL_NOTES.query]);

    const blocked = ghostEnv({ VOICE_URL: 'http://169.254.169.254/latest' });
    expect(blocked.opts.voiceUrl).toBeNull();
    expect(blocked.notes).toEqual([VOICE_URL_NOTES['blocked-host']]);

    const remoteHttp = ghostEnv({
      VOICE_URL: 'http://voice.example.com:7788',
      VOICE_TOKEN: 'secret',
    });
    expect(remoteHttp.opts.voiceUrl).toBeNull();
    expect(remoteHttp.notes).toEqual([VOICE_URL_NOTES['https-required']]);

    for (const note of Object.values(VOICE_URL_NOTES)) {
      expect(note).not.toMatch(/[/\\]/);
      expect(note).not.toMatch(/\d/);
      expect(note.endsWith('\n')).toBe(true);
    }

    // Trimming env values and rejecting control/newline chars in VOICE_TOKEN (F-ee625842).
    const trimmed = ghostEnv({
      CABINET_FIXTURE: '  naive-ndjson \n',
      CABINET_TAPES: '  /tapes \r\n',
      CABINET_TAPES_USER: '  /tapes-user\n',
      VOICE_TOKEN: '  secret-token \n',
    });
    expect(trimmed.notes).toEqual([]);
    expect(trimmed.opts).toEqual({
      fixture: 'naive-ndjson',
      tapesDir: '/tapes',
      tapesUserDir: '/tapes-user',
      voiceUrl: null,
      voiceToken: 'secret-token',
    });

    const badToken = ghostEnv({ VOICE_TOKEN: 'bad\ntoken' });
    expect(badToken.opts.voiceToken).toBeUndefined();
    expect(badToken.notes).toEqual([VOICE_TOKEN_NOTE]);
    expect(VOICE_TOKEN_NOTE).not.toMatch(/[/\\]/);
    expect(VOICE_TOKEN_NOTE).not.toMatch(/\d/);
  });

  it('says every line path-free, with nowhere for an operator mount to be echoed back', () => {
    const notes = [
      ...ghostEnv({ CABINET_TIER: '9' }).notes,
      ...ghostEnv({ CABINET_SEED: 'x' }).notes,
      ...ghostEnv({ CABINET_BOT: 'typist:30' }).notes,
      ...ghostEnv({ VOICE_URL: 'file:///home/someone/voice' }).notes,
    ];
    expect(notes).toHaveLength(4);
    for (const note of notes) {
      expect(note).not.toMatch(/[/\\]/);
      expect(note.endsWith('\n')).toBe(true);
    }
  });

  it('an empty tape directory names the variable that is actually wrong', () => {
    // The old halt blamed CABINET_FIXTURE for a CABINET_TAPES fault: with
    // nothing loaded it read 'fixture naive-ndjson is not on the menu
    // (loaded: none)', and no value of CABINET_FIXTURE would have helped.
    const empty = makeTempDir('tapes-none-');
    expect(() => headlessRound({ tapesDir: empty, voiceUrl: null })).toThrow(
      'no tapes were found where the cabinet looked; set CABINET_TAPES to a directory of .tape.json files',
    );
    // A menu that has tapes but not this one keeps the old sentence and
    // gains the next step.
    const full = makeTempDir('tapes-some-');
    copyBaked(full);
    expect(() => headlessRound({ fixture: 'nope', tapesDir: full, voiceUrl: null })).toThrow(
      /^fixture nope is not on the menu \(loaded: .+\); set CABINET_FIXTURE to one of them$/,
    );
  });
});

describe('the two answers that start no cabinet', () => {
  // The image is the only surface a Catalog user ever touches, and it was
  // the one surface here with no help: the ENTRYPOINT forwards whatever an
  // operator appends after the image name, and this entry read `process.argv`
  // for nothing but its own module check, so `--help`, `-h` and `--version`
  // all started a cabinet and blocked on stdin, answering nothing.
  let argsDir: string;
  let outArgs: string;

  beforeAll(async () => {
    argsDir = mkdtempSync(path.join(os.tmpdir(), 'cabinet-server-args-'));
    outArgs = path.join(argsDir, 'server.args-build.js');
    await build({
      entryPoints: [path.join(PKG, 'src', 'server.ts')],
      bundle: true,
      platform: 'node',
      format: 'esm',
      outfile: outArgs,
      logLevel: 'warning',
    });
  }, 20_000);

  afterAll(() => {
    rmSync(argsDir, { recursive: true, force: true });
  });

  it('answers the version and the help and leaves, rather than waiting on stdin', () => {
    const run = (arg: string) =>
      execFileSync(process.execPath, [outArgs, arg], { encoding: 'utf8', timeout: 10_000 });

    expect(run('--version').trim()).toBe(`${SERVER_NAME} ${SERVER_VERSION}`);
    for (const arg of ['--help', '-h']) {
      const help = run(arg);
      expect(help, arg).toContain(SERVER_NAME);
      // The image's own table, and every lever, out of one place each.
      for (const row of VARIABLE_ROWS) expect(help, arg).toContain(row);
      for (const def of CONTRACT) expect(help, arg).toContain(def.title ?? def.name);
    }
  });

  it('hears a stop, says so once, and leaves with nothing wrong', async () => {
    // The ENTRYPOINT's `exec node` makes this process one inside the
    // container, and a process at that position is not terminated by a
    // signal it has registered nothing for: `docker stop`, `docker compose
    // down` and a Toolkit shutdown all waited out the full grace period and
    // then killed the container.
    const before = process.listeners('SIGTERM');
    const lines: string[] = [];
    const left: number[] = [];
    let closed = 0;
    stopOn(
      ['SIGTERM'],
      () => {
        closed += 1;
      },
      (line) => void lines.push(line),
      (code) => void left.push(code),
    );
    process.emit('SIGTERM');
    process.emit('SIGTERM'); // a second signal is the same stop
    await new Promise((r) => setTimeout(r, 0));
    expect(closed).toBe(1);
    expect(left).toEqual([0]);
    expect(lines).toEqual([STOP_NOTE]);
    // One operator grammar: a tag, then the line, and no path in it.
    expect(tagged(STOP_NOTE)).toBe(`${SERVER_NAME}: ${STOP_NOTE}`);
    expect(STOP_NOTE).not.toMatch(/[/\\]/);
    expect(STOP_NOTE).not.toMatch(FORBIDDEN);
    expect(STOP_SIGNALS).toEqual(['SIGTERM', 'SIGINT']);
    for (const l of process.listeners('SIGTERM')) {
      if (!before.includes(l)) process.off('SIGTERM', l);
    }
  });
});

describe('the voice hook on the surface with no screen', () => {
  // Every one of these outcomes was counted into `voiced`, which no shipping
  // surface prints, and a refused bearer additionally dropped the worker —
  // so an operator whose worker was running and answering was told by the
  // only two sentences they could reach that nothing was there. Both browser
  // cabinets already had words for it.
  it('gives a refused bearer, a refused job and a failed take their own words', () => {
    expect(voiceNoteFor({ status: 'refused', refused: 'auth', receipt: null, ms: 1 })).toBe('auth');
    expect(voiceNoteFor({ status: 'refused', refused: 'payload', receipt: null, ms: 1 })).toBe(
      'payload',
    );
    expect(voiceNoteFor({ status: 'speak failed', receipt: null, ms: 1 })).toBe('speak');
    expect(
      voiceNoteFor({ status: 'receipt failed', receipt: null, ms: 1, error: 'bad payload' }),
    ).toBe('unreadable');
    expect(voiceNoteFor({ status: 'no worker', receipt: null, ms: 1, why: 'timeout' })).toBe(
      'timeout',
    );
    // A working worker and a take that is wrong about itself earns none, and
    // 'no worker' is the one case the shipping sentences already said well.
    expect(voiceNoteFor({ status: 'receipt failed', receipt: null, ms: 1 })).toBeNull();
    expect(voiceNoteFor({ status: 'no worker', receipt: null, ms: 1 })).toBeNull();
    expect(voiceNoteFor({ status: 'voiced', receipt: null, ms: 1 })).toBeNull();
  });

  it('says each note once, on stderr, path-free', () => {
    const lines: string[] = [];
    const note = voiceNotes((line) => void lines.push(line));
    // A cabinet asking for a line every beat would flood the terminal.
    note({ status: 'refused', refused: 'auth', receipt: null, ms: 1 });
    note({ status: 'refused', refused: 'auth', receipt: null, ms: 1 });
    note({ status: 'speak failed', receipt: null, ms: 1 });
    note({ status: 'speak failed', receipt: null, ms: 1 });
    expect(lines).toEqual([VOICE_NOTES.auth, VOICE_NOTES.speak]);
    for (const line of Object.values(VOICE_NOTES)) {
      expect(line).not.toMatch(/[/\\]/);
      expect(line).not.toMatch(FORBIDDEN);
      expect(line.endsWith('\n')).toBe(true);
    }
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('normalizes voiceUrlOf, rejects credentials/queries/metadata/cleartext-token, and guards listTapes', () => {
    expect(voiceUrlOf('http://127.0.0.1:7788///')).toBe('http://127.0.0.1:7788');
    expect(voiceUrlOf('http://127.0.0.1:7788/voice/')).toBe('http://127.0.0.1:7788/voice');
    expect(voiceUrlOf('http://user:pass@127.0.0.1:7788')).toBeNull();
    expect(voiceUrlOf('http://127.0.0.1:7788?a=1')).toBeNull();
    expect(voiceUrlOf('http://127.0.0.1:7788#frag')).toBeNull();
    expect(voiceUrlOf('http://169.254.169.254/latest')).toBeNull();
    expect(voiceUrlOf('http://metadata.google.internal/')).toBeNull();
    expect(voiceUrlOf('http://remote.example:7788', true)).toBeNull();
    expect(voiceUrlOf('https://remote.example:7788', true)).toBe('https://remote.example:7788');
    expect(voiceUrlOf('http://127.0.0.1:7788', true)).toBe('http://127.0.0.1:7788');

    const dir = makeTempDir('tapes-hardening-');
    cpSync(
      path.join(BAKED_TAPES, 'naive-ndjson.tape.json'),
      path.join(dir, 'naive-ndjson.tape.json'),
    );
    mkdirSync(path.join(dir, 'subdir.tape.json'));
    writeFileSync(path.join(dir, 'huge.tape.json'), 'x'.repeat(2 * 1024 * 1024 + 10));
    const warns: string[] = [];
    const loaded = listTapes(dir, path.join(dir, 'does-not-exist'), (line) => warns.push(line));
    expect(loaded.map((t) => t.name)).toEqual(['naive-ndjson']);
    expect(warns).toContain('operator tapes dir did not load (unreadable)\n');

    const shadowOverlay = makeTempDir('tapes-shadow-');
    cpSync(
      path.join(BAKED_TAPES, 'naive-ndjson.tape.json'),
      path.join(shadowOverlay, 'naive-ndjson.tape.json'),
    );
    const shadowWarns: string[] = [];
    listTapes(dir, shadowOverlay, (line) => shadowWarns.push(line));
    expect(shadowWarns).toContain('operator tape naive-ndjson: shadowed by baked tape\n');

    expect(() => parseCatalogListing('{not json', 'catalog/tools.json')).toThrow(
      new RegExp(`catalog/tools\\.json: invalid json; ${BUILD_FAULT}`),
    );
  });

  it('probe recovery bumps takeGen so a stale 401 take does not drop the live worker', async () => {
    let resolveSpeak!: (res: unknown) => void;
    let statsOk = true;
    vi.stubGlobal('fetch', (url: string) => {
      if (url.endsWith('/stats')) {
        return Promise.resolve({
          ok: statsOk,
          status: statsOk ? 200 : 401,
          json: async () => ({ ok: statsOk, engine: 'kokoro' }),
        });
      }
      return new Promise((resolve) => {
        resolveSpeak = resolve;
      });
    });
    const h = headlessRound({
      fixture: 'naive-ndjson',
      seed: 0,
      voiceUrl: 'http://127.0.0.1:7788',
      warn: () => {},
    });
    await new Promise((r) => setTimeout(r, 10));
    while (!(h.live.state.boss && h.live.state.boss.alive)) h.step(1 / 30);
    h.cabinet.call('say', { text: 'Name and protocol.', lead: 'beat' });
    expect(h.cabinet.call('speak', {}).content[0]!.text).toBe('the boss will speak its line');

    // Simulate worker recovery probe running while the old /speak is still in flight.
    statsOk = true;
    // Trigger another probe after forcing a stale window via direct probe() after statsOk=false.
    statsOk = false;
    h.probe();
    await new Promise((r) => setTimeout(r, 10));
    statsOk = true;
    h.probe();
    await new Promise((r) => setTimeout(r, 10));

    // Resolve the pre-recovery /speak with 401: must NOT set refusedAuth or drop the worker.
    resolveSpeak({ ok: false, status: 401, json: async () => ({ error: 'stale' }) });
    await new Promise((r) => setTimeout(r, 10));
    // And because the failed take cleared spokenKey, retrying speak succeeds instead of returning refused.
    expect(h.cabinet.call('speak', {}).content[0]!.text).toBe('the boss will speak its line');
  });

  it('latches refusedAuth on 401 /stats probe and emits deduplicated transition diagnostics', async () => {
    let mode: 'ready' | 'refused' | 'down' = 'refused';
    vi.stubGlobal('fetch', (url: string) => {
      if (!url.endsWith('/stats')) return Promise.reject(new Error('unexpected speak'));
      if (mode === 'down') return Promise.reject(new Error('ECONNREFUSED'));
      if (mode === 'refused') {
        return Promise.resolve({
          ok: false,
          status: 401,
          json: async () => ({ error: 'bad token' }),
        });
      }
      return Promise.resolve({
        ok: true,
        status: 200,
        json: async () => ({ ok: true, engine: 'kokoro' }),
      });
    });

    const warns: string[] = [];
    const h = headlessRound({
      fixture: 'naive-ndjson',
      seed: 0,
      voiceUrl: 'http://127.0.0.1:7788',
      warn: (line) => warns.push(line),
    });
    await new Promise((r) => setTimeout(r, 10));
    while (!(h.live.state.boss && h.live.state.boss.alive)) h.step(1 / 30);
    h.cabinet.call('say', { text: 'Name and protocol.', lead: 'beat' });
    // Even before any POST /speak runs, speak() reports refused from the /stats 401 probe.
    expect(h.cabinet.call('speak', {}).content[0]!.text).toBe(
      'the voice worker refused this cabinet; the boss stays quiet',
    );
    expect(warns).toEqual([VOICE_PROBE_NOTES.refused]);

    // Repeated same-state probes are deduplicated.
    h.probe();
    await new Promise((r) => setTimeout(r, 10));
    expect(warns).toEqual([VOICE_PROBE_NOTES.refused]);

    // Recovery -> ready, then unreachable -> no-worker, then ready again.
    mode = 'ready';
    h.probe();
    await new Promise((r) => setTimeout(r, 10));
    mode = 'down';
    h.probe();
    await new Promise((r) => setTimeout(r, 10));
    mode = 'ready';
    h.probe();
    await new Promise((r) => setTimeout(r, 10));
    expect(warns).toEqual([
      VOICE_PROBE_NOTES.refused,
      VOICE_PROBE_NOTES.ready,
      VOICE_PROBE_NOTES['no-worker'],
      VOICE_PROBE_NOTES.ready,
    ]);
    for (const line of Object.values(VOICE_PROBE_NOTES)) {
      expect(line).not.toMatch(/[/\\]/);
      expect(line).not.toMatch(FORBIDDEN);
      expect(line.endsWith('\n')).toBe(true);
    }
  });
});
