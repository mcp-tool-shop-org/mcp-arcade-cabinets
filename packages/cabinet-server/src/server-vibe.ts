// The typing cabinet's stdio server. A headless endless run plays inside
// it under a typist bot, and the four tools are the levers a client pulls on
// that run. stdout is the transport; nothing else is written there. Tools
// list at once: the sim is built before the transport connects.
//
// This is a second entry beside `server.ts` rather than a flag on it. The
// two cabinets' servers change on different clocks (DECOMPOSE_BY_SECRETS),
// and a flag would bundle the shooter's sim, its tape menu and its voice
// probe into the typing cabinet's package for nothing. What that costs is
// the two small copies below — the tapes directory and the zod shape — and
// a test that keeps the version in step with the one the release gate reads
// out of `server.ts`.

import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';

import {
  createRun,
  nextSeed,
  stepRun,
  type RunState,
  type Snippet,
  type Tier,
} from '@mcp-arcade-cabinets/vibe-typer';
import { botFor, integrationFrom, parseBot } from '@mcp-arcade-cabinets/vibe-typer/src/play';

import { assertCatalogTools, parseCatalogListing, VIBE_CONTRACT, type ToolDef } from './contract';
import {
  BOT_NOTE,
  leverRows,
  SEED_NOTE,
  setEnv,
  STOP_NOTE,
  tierNote,
  trimmedEnv,
  VARIABLE_ROWS,
  wholeEnv,
} from './env';
import { createStepFaults, guardStep, isStuck } from './step-guard';
import { createVibeCabinet, type VibeCabinet } from './vibe-cabinet';
import { vibeHostFor, type VibeLive } from './vibe-host';

export const VIBE_SERVER_NAME = 'vibe-typer';

/**
 * Every line this server writes to stderr, under its own name - the same
 * shape `server.ts` and `voice/worker.py` use. Both cabinets ship in one
 * image under one entrypoint, so an unsigned note about a variable was
 * ambiguous between them by construction.
 */
export function vibeTagged(line: string): string {
  return `${VIBE_SERVER_NAME}: ${line}`;
}

/** The default sink: the tag, then whatever the caller wrote. */
function warnLine(line: string): void {
  process.stderr.write(vibeTagged(line));
}
/**
 * Kept in step with `SERVER_VERSION` in `server.ts` by a test, rather than
 * imported from it. The release gate greps that constant out of that file
 * and the constant may not move; importing it here would drag the shooter's
 * whole graph into this bundle, because the bottom of `server.ts` is a
 * top-level side effect a bundler must keep. The test is the andon.
 */
export const VIBE_SERVER_VERSION = '0.14.0';

const here = path.dirname(fileURLToPath(import.meta.url));
/** `packages/cabinet-server/{src,dist}` → the repo's fixtures, as the shooter resolves it. */
export const VIBE_TAPES_DIR = path.resolve(here, '..', '..', '..', 'fixtures', 'tapes');

/**
 * A human pace, on purpose. The sim steps in wall-clock time, so a perfect
 * typist would race through a level faster than a client at cloud latency
 * can fill the next one, and every level would fall back to the corpus.
 * Measured on this rig; the number is in docs/vibe-typer.slice4.md.
 */
export const VIBE_BOT = 'typist:45';

/** The reader both cabinets share; re-exported here because this is where it was. */
export { wholeEnv };

/** Catalog listing must match the contract. Missing file (the package) is not a mismatch. */
function checkVibeCatalogListing(): void {
  const catalog = path.resolve(here, '..', '..', '..', 'catalog', 'tools.vibe.json');
  let raw: string;
  try {
    raw = readFileSync(catalog, 'utf8');
  } catch {
    return;
  }
  assertCatalogTools(
    parseCatalogListing(raw, 'catalog/tools.vibe.json'),
    VIBE_CONTRACT,
    'catalog/tools.vibe.json',
  );
}

/**
 * The same mapping `server.ts` uses: enums and bounded strings, nothing else,
 * and a property the contract leaves out of `required` is optional here too.
 * `react.about` is the first one, and a required tag would be a tag no
 * client could leave off.
 */
function zodShape(def: ToolDef) {
  const shape: Record<string, z.ZodTypeAny> = {};
  const needed = new Set(def.inputSchema.required);
  for (const [k, p] of Object.entries(def.inputSchema.properties)) {
    const typed =
      'enum' in p ? z.enum(p.enum as [string, ...string[]]) : z.string().max(p.maxLength);
    // The contract's own words for this box, into the emitted JSON Schema.
    // Without this the argument's rule reached a client only inside the
    // tool's paragraph, and an approval form drew an unlabeled box.
    const base = p.description === undefined ? typed : typed.describe(p.description);
    shape[k] = needed.has(k) ? base : base.optional();
  }
  return z.strictObject(shape);
}

export interface VibeHeadlessOpts {
  /** Where the tapes are; they season the integration stack and never schedule it (G30). */
  tapesDir?: string;
  seed?: number;
  tier?: Tier;
  /** The typist at the keyboard. A faster one leaves a client less time. */
  bot?: string;
  /** Maximum call/accepted records retained. Set 0 to disable retention. */
  maxHistory?: number;
}

/**
 * A headless endless run the tools act on. Stepped by `step(dt)`; the next
 * run starts on the next seed when the bar empties, so a client that stays
 * connected keeps playing.
 */
export function vibeHeadlessRound(opts: VibeHeadlessOpts = {}) {
  const dir = opts.tapesDir ?? VIBE_TAPES_DIR;
  const integration: readonly Snippet[] = integrationFrom(dir);
  if (integration.length === 0) {
    // Menu-shaped miss, said once: a cabinet with no tapes has no
    // integration stack and plays every other stack exactly as it always
    // did. Never a machine path, never a crash.
    //
    // It used to say the directory did not load, which is a different fault
    // and usually not the one that happened: an existing, readable directory
    // that simply holds no tapes reaches here too, and an operator told the
    // load failed goes looking at permissions instead of at what is in the
    // directory. It says what was found now, not what it guesses went wrong.
    warnLine('no tapes were found; the cabinet plays without the wires stack\n');
  }
  const spec = parseBot(opts.bot ?? VIBE_BOT) ?? parseBot(VIBE_BOT)!;
  const tier = opts.tier ?? 0;
  const faults = createStepFaults();
  const live: VibeLive = { state: null as unknown as RunState, seed: opts.seed ?? 1, runs: 0 };
  const make = (): RunState =>
    createRun({
      seed: live.seed,
      tier,
      endless: true,
      ...(integration.length > 0 ? { integration } : {}),
    });
  live.state = make();
  let bot = botFor(spec, live.seed);
  const host = vibeHostFor(() => live, {
    stuck: () => isStuck(faults),
    ...(opts.maxHistory === undefined ? {} : { maxAccepted: opts.maxHistory }),
  });
  const cabinet: VibeCabinet = createVibeCabinet(
    host,
    opts.maxHistory === undefined ? undefined : { maxLog: opts.maxHistory },
  );
  const step = (dt: number) => {
    if (live.state.over) {
      // A rollover is a whole new run: a new seed, a new state, a new bot.
      // The supplied-request buffer, the named product and the reaction slot
      // all live on the old state and go with it, so everything a client
      // queued and was told was queued is gone. The counter is what lets the
      // view say so; without it the next `view` reads exactly like an
      // ordinary level turn and a client with no clock cannot tell the
      // difference between waiting and having been thrown away.
      const runs = (live.runs ?? 0) + 1;
      live.runs = runs;
      live.seed = nextSeed(live.seed, runs);
      live.state = make();
      bot = botFor(spec, live.seed);
    }
    stepRun(live.state, bot(live.state), dt);
  };
  return { cabinet, host, live, step, bot: spec.name, tapes: integration.length, faults };
}

export function buildVibeServer(cabinet: VibeCabinet): McpServer {
  const server = new McpServer({ name: VIBE_SERVER_NAME, version: VIBE_SERVER_VERSION });
  for (const def of VIBE_CONTRACT) {
    server.registerTool(
      def.name,
      {
        ...(def.title === undefined ? {} : { title: def.title }),
        description: def.description,
        inputSchema: zodShape(def),
        annotations: def.annotations,
      },
      async (args: Record<string, unknown>) => cabinet.call(def.name, args),
    );
  }
  return server;
}

/**
 * The operator's environment, read once and said out loud.
 *
 * `wholeEnv` exists because a fallback reached through `NaN` reads
 * afterwards as though the operator had asked for the default, which they
 * did not — and the reads around it did exactly that. `CABINET_TIER=9`
 * parses as a whole number, fails the range and silently became tier zero;
 * `CABINET_BOT=nonsense` failed `parseBot` and silently became the house
 * typist. Both now get one path-free line naming the default in force.
 *
 * `CABINET_TAPES_USER` is the third: the image sets it for both cabinets and
 * the Catalog mounts an operator directory at it, but the overlay is the
 * shooter's — `listTapes` merges it into the menu over there, and this
 * cabinet has no menu to merge into, only tapes that season the wires stack
 * (G30). Silence made that read like a mount that had not worked.
 *
 * Pure, and the environment never wins over an explicit `opts`, so the lines
 * can be read in a test instead of out of a spawned process.
 */
export function vibeEnv(
  env: Record<string, string | undefined>,
  opts: VibeHeadlessOpts = {},
): { opts: VibeHeadlessOpts; notes: string[] } {
  const notes: string[] = [];
  const out: VibeHeadlessOpts = {};
  const set = setEnv;

  const tapesDir = trimmedEnv(env.CABINET_TAPES);
  if (opts.tapesDir === undefined && tapesDir !== null) out.tapesDir = tapesDir;
  if (set(env.CABINET_TAPES_USER)) {
    notes.push(
      'CABINET_TAPES_USER is read by the shooter cabinet only; this cabinet plays the baked tapes\n',
    );
  }
  // The image sets CABINET_FIXTURE for both cabinets and this one has no
  // tape menu to pick a fixture from, so one of the four cabinet variables
  // baked into the image was inert here and said nothing about it.
  if (set(env.CABINET_FIXTURE)) {
    notes.push(
      'CABINET_FIXTURE is read by the shooter cabinet only; this cabinet has no tape menu\n',
    );
  }

  const seed = wholeEnv(env.CABINET_SEED);
  if (opts.seed === undefined) {
    if (seed !== null) out.seed = seed;
    // The image's own table says CABINET_SEED is a whole number on both
    // cabinets and that anything else is a note. The shooter kept that
    // promise and this cabinet dropped the value in silence, so the same
    // wrong value got a line next door and nothing here. Same words as
    // `ghostEnv`, because it is the same rule.
    else if (set(env.CABINET_SEED)) {
      notes.push(SEED_NOTE);
    }
  }

  // The host compose file offers CABINET, VOICE_URL and VOICE_TOKEN in one
  // commented block for an operator to uncomment together, and an operator
  // who takes that invitation runs the typing cabinet with two voice
  // variables set. This cabinet has no voice hook at all, so both were inert
  // and neither said so. One line covers the pair: they are one setting.
  if (set(env.VOICE_URL) || set(env.VOICE_TOKEN)) {
    notes.push(
      'VOICE_URL and VOICE_TOKEN are read by the shooter cabinet only; this cabinet has no voice\n',
    );
  }

  const tier = wholeEnv(env.CABINET_TIER);
  if (opts.tier === undefined) {
    if (tier !== null && tier >= 0 && tier <= 3) out.tier = tier as Tier;
    else if (set(env.CABINET_TIER)) {
      notes.push(tierNote('zero'));
    }
  }

  const bot = trimmedEnv(env.CABINET_BOT);
  if (opts.bot === undefined && bot !== null) {
    if (parseBot(bot) !== null) out.bot = bot;
    else notes.push(BOT_NOTE);
  }

  return { opts: { ...out, ...opts }, notes };
}

/** What `--version` answers: this server's own name and version, one line. */
export function vibeVersionLine(): string {
  return `${VIBE_SERVER_NAME} ${VIBE_SERVER_VERSION}\n`;
}

/**
 * What `--help` answers. The shooter's twin, and for the same reason: the
 * image forwards whatever an operator appends after the image name, and both
 * entries read `process.argv` for nothing but their own module check, so
 * `--help` started a cabinet and blocked on stdin.
 *
 * Derived, not written a second time: the levers come from this cabinet's
 * contract and the variables from the image's own canonical table, which
 * `surfaces.test.ts` compares line for line.
 */
export function vibeHelpText(): string {
  return (
    [
      `${VIBE_SERVER_NAME} ${VIBE_SERVER_VERSION} — a typing arcade you sit in the user of, over MCP`,
      '',
      'Usage',
      '  (no arguments)     speak MCP on stdin and stdout',
      '  --help, -h         this',
      '  --version          the name and the version',
      '',
      'Levers',
      ...leverRows(VIBE_CONTRACT),
      '',
      'Environment',
      ...VARIABLE_ROWS,
      '',
      'Every note this cabinet writes goes to stderr under its own name. It needs',
      'no network to list or to play.',
    ].join('\n') + '\n'
  );
}

/**
 * Close on the signals a container runtime sends first, and say so. The
 * shooter's twin; see the note there for why it lives in the server rather
 * than in an init shim in the image.
 */
export function vibeStopOn(
  signals: readonly NodeJS.Signals[],
  close: () => Promise<void> | void,
  write: (line: string) => void = warnLine,
  leave: (code: number) => void = (code) => process.exit(code),
): void {
  let stopping = false;
  for (const signal of signals) {
    process.on(signal, () => {
      // A second signal while the first is still closing is the same stop.
      if (stopping) return;
      stopping = true;
      write(STOP_NOTE);
      void Promise.resolve()
        .then(close)
        .catch(() => undefined)
        .finally(() => leave(0));
    });
  }
}

/** The two a container runtime and a terminal send; both are the same stop here. */
export const VIBE_STOP_SIGNALS: readonly NodeJS.Signals[] = ['SIGTERM', 'SIGINT'];

export async function startVibeStdio(
  opts: VibeHeadlessOpts = {},
  onShutdown?: (close: () => Promise<void>) => void,
): Promise<StdioServerTransport> {
  checkVibeCatalogListing();
  const read = vibeEnv(process.env, opts);
  for (const note of read.notes) warnLine(note);
  const h = vibeHeadlessRound({ maxHistory: 0, ...read.opts });
  const server = buildVibeServer(h.cabinet);
  let last = Date.now();
  // A throw from the sim is a quiet run, never a dead server (see step-guard).
  const step = guardStep(h.step, h.faults, warnLine);
  const timer = setInterval(() => {
    const now = Date.now();
    const dt = Math.max(0, Math.min(0.05, (now - last) / 1000));
    last = now;
    step(dt);
  }, 33);
  timer.unref();
  const clearTimers = () => {
    clearInterval(timer);
  };
  const transport = new StdioServerTransport();
  onShutdown?.(async () => {
    clearTimers();
    await transport.close();
  });
  await server.connect(transport);
  const prevOnClose = transport.onclose;
  transport.onclose = () => {
    try {
      clearTimers();
    } finally {
      prevOnClose?.();
    }
  };
  process.stderr.write(
    vibeTagged(`${VIBE_SERVER_VERSION}: endless under ${h.bot}, tools listed\n`),
  );
  return transport;
}

const invoked = process.argv[1] ? path.resolve(process.argv[1]) : '';
if (invoked === fileURLToPath(import.meta.url)) {
  // The first argument, and only the first: anything this does not know
  // stays what it was, so no existing `docker run` of the image changes
  // meaning. Both answers go to stdout and start nothing, because stdout is
  // the transport only once there is one.
  const asked = process.argv[2];
  if (asked === '--version') {
    process.stdout.write(vibeVersionLine());
  } else if (asked === '--help' || asked === '-h') {
    process.stdout.write(vibeHelpText());
  } else {
    let closeNow: (() => Promise<void>) | null = null;
    vibeStopOn(VIBE_STOP_SIGNALS, () => closeNow?.());
    startVibeStdio({}, (shutdown) => {
      closeNow = shutdown;
    }).catch((err: unknown) => {
      process.stderr.write(vibeTagged(`${err instanceof Error ? err.message : String(err)}\n`));
      process.exit(1);
    });
  }
}
