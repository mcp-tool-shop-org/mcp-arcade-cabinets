// The typing cabinet's stdio server, driven the way a client drives it: a
// client over stdio lists the four tools within two seconds, calls each,
// sends a shape the contract does not admit, and asks for a name that was
// never on the menu. The endless run underneath is the real sim.

import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { build } from 'esbuild';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import {
  corpusOf,
  endlessPeek,
  inBand,
  leversOf,
  planOf,
  suppliedCount,
} from '@mcp-arcade-cabinets/vibe-typer';

import { VIBE_CONTRACT } from '../src/contract';
import { BOT_NOTE, SEED_NOTE, tierNote } from '../src/env';
import { FORBIDDEN } from '../src/gate';
import { SERVER_VERSION } from '../src/server';
import {
  vibeEnv,
  vibeHeadlessRound,
  VIBE_BOT,
  VIBE_SERVER_VERSION,
  wholeEnv,
} from '../src/server-vibe';

const PKG = path.resolve(__dirname, '..');
const BAKED_TAPES = path.resolve(__dirname, '../../../fixtures/tapes');

describe('the version the handshake reports', () => {
  it('is the one the release gate reads, and the one the package carries', () => {
    // The gate greps this exact shape out of server.ts and the constant may
    // not move, so the typing cabinet declares its own and this is the
    // andon that keeps the two in step.
    const src = readFileSync(path.join(PKG, 'src', 'server.ts'), 'utf8');
    const grepped = /SERVER_VERSION[^0-9]+([0-9][0-9.]*)/.exec(src)?.[1];
    expect(grepped).toBe(SERVER_VERSION);
    expect(VIBE_SERVER_VERSION).toBe(SERVER_VERSION);
    const pkg = JSON.parse(readFileSync(path.join(PKG, 'package.json'), 'utf8')) as {
      version: string;
    };
    expect(VIBE_SERVER_VERSION).toBe(pkg.version);
  });
});

describe('the environment overrides', () => {
  it('takes a whole number and treats anything else as absent, never as the default', () => {
    expect(wholeEnv('5')).toBe(5);
    expect(wholeEnv('0')).toBe(0);
    expect(wholeEnv(' 12 ')).toBe(12);
    // The sim folds a seed through `>>> 0`, so a negative one is ordinary.
    expect(wholeEnv('-7')).toBe(-7);
    // Not a whole number is absent. Coercing these through NaN to a fallback
    // would read afterwards as though the operator asked for the default.
    for (const bad of ['abc', '1.5', '', ' ', '1e3', '0x10', '+4', '12abc', '9'.repeat(30)]) {
      expect(wholeEnv(bad), bad).toBeNull();
    }
    expect(wholeEnv(undefined)).toBeNull();
  });

  it('says out loud every read that did not take, and which default stands', () => {
    // The reads around wholeEnv did the very thing it exists to prevent: a
    // value that reaches a default through a failed parse reads afterwards
    // as though the operator had asked for the default.
    const quiet = vibeEnv({ CABINET_SEED: '7', CABINET_TIER: '2', CABINET_BOT: 'typist:30' });
    expect(quiet.notes).toEqual([]);
    expect(quiet.opts).toEqual({ seed: 7, tier: 2, bot: 'typist:30' });

    const trimmed = vibeEnv({
      CABINET_TAPES: '  /tapes \r\n',
      CABINET_BOT: '  typist:30 \n',
    });
    expect(trimmed.notes).toEqual([]);
    expect(trimmed.opts).toEqual({ tapesDir: '/tapes', bot: 'typist:30' });

    // In range, parsed, and silent at the edges of the band.
    for (const tier of ['0', '3']) {
      expect(vibeEnv({ CABINET_TIER: tier }).notes).toEqual([]);
    }

    for (const bad of ['9', '-1', '4', 'abc', '1.5']) {
      const read = vibeEnv({ CABINET_TIER: bad });
      expect(read.opts.tier, bad).toBeUndefined();
      expect(read.notes, bad).toEqual([tierNote('zero')]);
    }

    const bot = vibeEnv({ CABINET_BOT: 'nonsense' });
    expect(bot.opts.bot).toBeUndefined();
    // It used to print the spec string `parseBot` eats - the one operator
    // note in either server carrying a digit, and a second unexplained value
    // handed to someone who has just been told their own was not understood.
    expect(bot.notes).toEqual([BOT_NOTE]);
    expect(bot.notes[0]).not.toContain(VIBE_BOT);
    expect(bot.notes[0]).not.toMatch(/\d/);
    expect(bot.notes[0]).toContain('typist:<words per minute>');

    // The overlay is the shooter's menu: the image sets CABINET_TAPES_USER
    // for both cabinets and the Catalog mounts an operator directory at it,
    // and this cabinet has no menu to merge it into. Silence read like a
    // mount that had not worked.
    const overlay = vibeEnv({ CABINET_TAPES_USER: '/tapes-user' });
    expect(overlay.notes).toEqual([
      'CABINET_TAPES_USER is read by the shooter cabinet only; this cabinet plays the baked tapes\n',
    ]);
    expect(overlay.opts).toEqual({});
    expect(vibeEnv({ CABINET_TAPES_USER: '' }).notes).toEqual([]);

    // The same class, and the other half of the image's asymmetry: a
    // CABINET_FIXTURE the operator really set, on a cabinet with no tape
    // menu to pick a fixture from. The image no longer bakes one (it is set
    // on the shooter branch of the ENTRYPOINT), so this note now fires only
    // when an operator set it themselves - it used to be the first line of
    // this cabinet's log on every single container start, which is how a
    // note stops being read at all.
    const fixture = vibeEnv({ CABINET_FIXTURE: 'naive-ndjson' });
    expect(fixture.notes).toEqual([
      'CABINET_FIXTURE is read by the shooter cabinet only; this cabinet has no tape menu\n',
    ]);
    expect(fixture.opts).toEqual({});
    expect(vibeEnv({ CABINET_FIXTURE: '' }).notes).toEqual([]);

    // The image's table says CABINET_SEED is a whole number on BOTH
    // cabinets and anything else is a note. The shooter kept that promise
    // and this cabinet dropped the value in silence, so the same wrong value
    // got a line next door and nothing here. Same words, because same rule.
    const seed = vibeEnv({ CABINET_SEED: 'later' });
    expect(seed.opts.seed).toBeUndefined();
    expect(seed.notes).toEqual([SEED_NOTE]);
    expect(vibeEnv({ CABINET_SEED: '' }).notes).toEqual([]);

    // The host compose file offers CABINET, VOICE_URL and VOICE_TOKEN in one
    // commented block to uncomment together, so an operator who takes that
    // invitation runs the typing cabinet with two voice variables set and
    // used to hear nothing at all about either. One line covers the pair.
    const voicePair =
      'VOICE_URL and VOICE_TOKEN are read by the shooter cabinet only; this cabinet has no voice\n';
    expect(vibeEnv({ VOICE_URL: 'http://host.docker.internal:7788' }).notes).toEqual([voicePair]);
    expect(vibeEnv({ VOICE_TOKEN: 'a-secret' }).notes).toEqual([voicePair]);
    expect(
      vibeEnv({ VOICE_URL: 'http://host.docker.internal:7788', VOICE_TOKEN: 'a-secret' }).notes,
    ).toEqual([voicePair]);
    // The image's own silent default is the operator saying nothing.
    expect(vibeEnv({ VOICE_URL: '', VOICE_TOKEN: '' }).notes).toEqual([]);
    // And the pair's line never echoes the url back.
    expect(voicePair).not.toMatch(/[/\\]/);

    // Every line is path-free and menu-shaped: an operator's mount point is
    // never echoed back at them.
    for (const note of [...overlay.notes, ...bot.notes, ...vibeEnv({ CABINET_TIER: '9' }).notes]) {
      expect(note).not.toMatch(/[/\\]/);
      expect(note.endsWith('\n')).toBe(true);
    }

    // An explicit opt wins, and is not second-guessed by the environment.
    const given = vibeEnv(
      { CABINET_TIER: '9', CABINET_BOT: 'nonsense' },
      { tier: 1, bot: 'typist:20' },
    );
    expect(given.notes).toEqual([]);
    expect(given.opts).toEqual({ tier: 1, bot: 'typist:20' });
  });
});

describe('the headless endless round', () => {
  it('plays the real sim under the tools and starts the next run when the bar empties', () => {
    const h = vibeHeadlessRound({ seed: 4, tier: 0 });
    expect(h.tapes).toBeGreaterThan(0);
    const first = h.live.seed;
    let ended = false;
    for (let i = 0; i < 60_000; i++) {
      h.step(1 / 60);
      if (h.live.seed !== first) {
        ended = true;
        break;
      }
    }
    expect(ended, 'the bar emptied and the next run started').toBe(true);
    expect(h.live.state.over).toBe(false);
    const view = h.cabinet.call('view', {}).content[0]!.text;
    // The run line may sit above it when the bar emptied during this run.
    expect(view).toMatch(/^product /m);
    expect(view).not.toMatch(FORBIDDEN);
  }, 30_000);

  it('queues a request, refuses the same one again, and takes a different one', () => {
    const h = vibeHeadlessRound({ seed: 6, tier: 0 });
    const next = endlessPeek({
      set: leversOf(h.live.state),
      seed: h.live.seed,
      tier: planOf(h.live.state).tier,
      levelIndex: h.live.state.levelIndex + 1,
    });
    const pool = inBand(corpusOf(h.live.state), next.stack, next.bandMin, next.bandMax);
    const send = (ask: string, code: string) =>
      h.cabinet.call('ask', { ask, code, title: 'a small thing', notes: 'it does one job' })
        .content[0]!.text;

    expect(send('let {product} count the leaves', pool[0]!.code)).toBe(
      'the next request is queued',
    );
    expect(suppliedCount(h.live.state)).toBe(1);
    // The same words again, and the same words with the hole written out.
    expect(send('let {product} count the leaves', pool[1]!.code)).toBe(
      'the gate refused it (that request was already made); the cabinet plays one of its own instead',
    );
    expect(send(`let ${next.product} count the leaves`, pool[1]!.code)).toBe(
      'the gate refused it (that request was already made); the cabinet plays one of its own instead',
    );
    expect(suppliedCount(h.live.state)).toBe(1);
    // A different request is taken.
    expect(send('let {product} whistle on a tuesday', pool[1]!.code)).toBe(
      'the next request is queued',
    );
    expect(suppliedCount(h.live.state)).toBe(2);
    // The refusal never carries the words that were refused.
    for (const record of h.cabinet.log) expect(record.gate).not.toContain('leaves');
  });
});

describe('the stdio server', () => {
  let client: Client;
  let transport: StdioClientTransport;
  let suiteDir: string;
  let outFile: string;

  beforeAll(async () => {
    suiteDir = mkdtempSync(path.join(os.tmpdir(), 'vibe-server-stdio-'));
    outFile = path.join(suiteDir, 'server-vibe.test-build.js');
    await build({
      entryPoints: [path.join(PKG, 'src', 'server-vibe.ts')],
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
        CABINET_SEED: '5',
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

  it("lists the four tools, with the contract's words, within two seconds", async () => {
    const t0 = Date.now();
    const { tools } = await client.listTools();
    expect(Date.now() - t0).toBeLessThan(2000);
    expect(tools.map((t) => t.name)).toEqual(VIBE_CONTRACT.map((t) => t.name));
    expect(tools.map((t) => t.name)).toEqual(['view', 'product', 'ask', 'react']);
    for (const t of tools) {
      const def = VIBE_CONTRACT.find((d) => d.name === t.name)!;
      expect(t.description).toBe(def.description);
      // All four annotation hints reach a client as explicit booleans through
      // tools/list, and each equals the contract the handler was built from.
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
      // And the booleans say what the handler does: `view` is the one
      // read-only, idempotent lever; `product`, `ask` and `react` each leave
      // something on the run; this cabinet has no voice, so nothing reaches
      // outside the process, and nothing removes anything.
      expect(ann.readOnlyHint, t.name).toBe(t.name === 'view');
      expect(ann.idempotentHint, t.name).toBe(t.name === 'view');
      expect(ann.openWorldHint, t.name).toBe(false);
      expect(ann.destructiveHint, t.name).toBe(false);
      expect(t.description).not.toMatch(/\d/);
    }
    // Not the shooter's. Two cabinets, two contracts, two servers.
    expect(tools.map((t) => t.name)).not.toContain('fire');
    expect(tools.map((t) => t.name)).not.toContain('tapes');
  });

  it('answers view, product, ask and react in words, and rejects a bad shape without crashing', async () => {
    const text = (r: unknown) =>
      ((r as { content: { text: string }[] }).content[0]?.text ?? '') as string;

    const view = await client.callTool({ name: 'view', arguments: {} });
    expect(text(view)).toMatch(/^product /);
    expect(text(view)).toMatch(/\nroom the next level (has room|is full)\n/);
    // The third write lever's own line, beside the other two: a client used
    // to learn the reaction slot was taken only by sending a line and
    // reading back that its own was dropped.
    expect(text(view)).toMatch(
      /\nslot (the reaction slot is free|a reaction is already waiting)\n?$/,
    );
    expect(text(view)).not.toMatch(FORBIDDEN);

    const product = await client.callTool({
      name: 'product',
      arguments: { product: 'a diary for houseplants' },
    });
    expect(text(product)).toMatch(/the next level will build that|the product is set/);
    expect(text(product)).not.toMatch(FORBIDDEN);

    const badProduct = await client.callTool({
      name: 'product',
      arguments: { product: 'a bank for buttons that do not exist anywhere at all really' },
    });
    expect(text(badProduct)).toBe(
      'the gate refused it (too many words); the cabinet draws one of its own instead',
    );

    const ask = await client.callTool({
      name: 'ask',
      arguments: {
        ask: 'can you make {product} list the crows',
        code: 'SELECT name FROM crows;',
        title: 'the crow list',
        notes: 'it reads one table',
      },
    });
    expect(text(ask)).toMatch(/queued|refused it \(|the next level is full/);
    expect(text(ask)).not.toMatch(FORBIDDEN);
    // A refusal names the rule and never carries the code back.
    expect(text(ask)).not.toContain('SELECT');

    const react = await client.callTool({
      name: 'react',
      arguments: { text: 'that is exactly the thing i wanted' },
    });
    expect(text(react)).toMatch(/the user will say it|a reaction is already waiting/);
    expect(text(react)).not.toMatch(FORBIDDEN);

    const shouting = await client.callTool({ name: 'react', arguments: { text: 'this is GREAT' } });
    expect(text(shouting)).toBe(
      'the gate refused it (yells); the user says one of their own instead',
    );

    const bad = await client.callTool({ name: 'react', arguments: { text: 42 } });
    expect((bad as { isError?: boolean }).isError).toBe(true);
    const extra = await client.callTool({
      name: 'react',
      arguments: { text: 'that is lovely', extra: 'unexpected' },
    });
    expect((extra as { isError?: boolean }).isError).toBe(true);

    // The tag is optional at the transport: the zod shape used to make every
    // property required whatever the contract's `required` list said, so a
    // tag no client could leave off would be no tag at all.
    const tagged = await client.callTool({
      name: 'react',
      arguments: { text: 'that one came out lovely', about: 'timber-quill' },
    });
    expect((tagged as { isError?: boolean }).isError).toBeFalsy();
    expect(text(tagged)).toMatch(
      /the user will say it|a reaction is already waiting|the view does not name that request|has already shipped/,
    );
    expect(text(tagged)).not.toMatch(FORBIDDEN);
    const overTag = await client.callTool({
      name: 'react',
      arguments: { text: 'that one came out lovely', about: 'a'.repeat(41) },
    });
    expect((overTag as { isError?: boolean }).isError).toBe(true);

    const again = await client.listTools();
    expect(again.tools).toHaveLength(4);
  });

  it('refuses a name that was never on the menu, including the other cabinet’s, and stays up', async () => {
    for (const name of ['fire', 'nag', 'arcade.unlisted.deadbeef']) {
      const r = await client
        .callTool({ name, arguments: {} })
        .then((res) => res as { isError?: boolean; content: { text: string }[] })
        .catch((err: unknown) => ({ isError: true, content: [{ text: String(err) }] }));
      expect(r.isError, name).toBe(true);
      expect(r.content[0]?.text, name).toMatch(/not found|-32602/);
    }
    const alive = await client.callTool({ name: 'view', arguments: {} });
    expect(alive).toBeTruthy();
  });
});
