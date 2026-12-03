// `npx @mcptoolshop/vibe-typer` — the typing cabinet, served on loopback.
//
// The server is not written here. `createCabinetServer` and the two pure
// modules under it (`allow.ts`, `files.ts`) come from `packages/launcher`
// and esbuild bundles them in, so the two packages cannot drift: a path
// added to one cabinet's allowlist is on the other's in the same edit, and
// the traversal refusal is one implementation with one set of tests behind
// it. What is local to this file is what actually differs between the two
// cabinets — the port, the usage, what `--mcp` does, and which seats the
// server is asked to light.
//
// With `--mcp` this is the typing cabinet's stdio server instead of the
// browser, so a client can sit in the user's chair and send the requests
// the agent types. In that mode stdout belongs to the MCP transport and
// nothing else may be written there.

import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// The closed tool list this cabinet's stdio server answers `tools/list` with.
// Reached by path into the leaf both servers already import, the way this
// file reaches the shooter's server module: the package barrel is the whole
// MCP server, and a help text does not need it bundled in to print four
// words.
import { VIBE_TOOL_NAMES } from '../../cabinet-server/src/tool-names';
import {
  bugsIn,
  bundledTapesIn,
  checkSeatUrls,
  type CliArgs,
  exitAfter,
  floorIn,
  forwardSignals,
  installShutdown,
  isDirectRun,
  mcpIgnored,
  movedPortLine,
  NODE_FLOOR,
  nodeMajor,
  NO_VERSION,
  openBrowser,
  parseCliArgs,
  runMcpCheck,
  runMcpServer,
  sayAll,
  sayTrouble,
  startPlayServer,
  versionExit,
  versionIn,
} from '../../launcher/src/core';
import {
  createCabinetServer,
  DARK,
  faultLine,
  HOST,
  type ServeOpts,
} from '../../launcher/src/serve';

const here = path.dirname(fileURLToPath(import.meta.url));

/** Laid down by `scripts/build.mjs`, beside this file, inside the package. */
const PLAY_DIR = path.resolve(here, 'play');
const ENDLESS_MODULE = path.resolve(here, 'cabinet-server.js');
const MCP_SERVER = path.resolve(here, 'cabinet-stdio.js');
const TAPES_DIR = path.resolve(here, 'tapes');

const DEFAULT_PORT = 7778;
const DEFAULT_OLLAMA = 'http://127.0.0.1:11434';
const DEFAULT_VOICE = 'http://127.0.0.1:7788';

/**
 * The levers `--mcp` hands a client, in the contract's own order, written out
 * once here and printed by both the help and the start line.
 *
 * This cabinet's server shipped a slice after the shooter's and was the one
 * an operator got the least help wiring: an MCP client showing no tools left
 * nothing printed anywhere to say whether the right cabinet server had even
 * started. Four names off the same constant the server dispatches on, so a
 * fifth tool is one edit in `tool-names.ts`.
 */
export const MCP_TOOLS = VIBE_TOOL_NAMES.join(', ');

/** What the arguments asked for. */
export type Args = CliArgs;

/**
 * The whole help, for `--help` and for nothing else. The same sections in the
 * same order as the shooter's, one description column the length of the page,
 * no line past eighty columns unless it holds an address, and the six levers
 * in the order `levers.ts` names.
 */
const USAGE = `vibe-typer — a typing arcade game where you are the coding agent

  npx @mcptoolshop/vibe-typer            play it in your browser
  npx @mcptoolshop/vibe-typer --mcp      run it as an MCP server
  npx @mcptoolshop/vibe-typer --check     list tools and exit

Options
  --mcp              speak MCP on stdio instead of opening the game
                     its tools: ${MCP_TOOLS}
  --check            list tools and exit (no browser needed)
  --port <n>         port to listen on (default ${DEFAULT_PORT}; takes the next
                     free one when that is busy)
  --no-open          start the server but do not open a browser
  -h, --help         this
  -v, --version      the version

Environment
  OLLAMA_URL         the daemon the endless user sits at
                     (default ${DEFAULT_OLLAMA})
  VOICE_URL          the voice worker, when you run one
                     (default ${DEFAULT_VOICE})
  VOICE_TOKEN        the worker's bearer; added server-side, never in the page

Environment, --mcp only
  These are the cabinet server's own levers. They do nothing in play mode.
  CABINET_TAPES      a directory of tapes to season the wires stack with,
                     instead of the bundled ones
  CABINET_SEED       a whole number, so a stack repeats
  CABINET_TIER       0-3, how hard the stack is
  CABINET_BOT        which agent types it
  CABINET_TAPES_USER the shooter reads this one; this cabinet plays the tapes
                     it was given
  CABINET_FIXTURE    the shooter reads this one; this cabinet has no tape menu

The server listens on ${HOST} only. The daemon and the voice worker are
reached through a fixed allowlist: the model list, chat and generate, worker
health and stats, speak and its cached takes. Nothing else is proxied.`;

/**
 * What one mistyped argument is told. The whole usage used to go to stderr
 * under the diagnostic, so on a twenty-four-line terminal the one line that
 * says what went wrong had scrolled off before the prompt came back. The
 * shooter's launcher carries the same shape and they change together.
 */
export function badArgLines(bad: string): string[] {
  return [bad, '', 'next: npx @mcptoolshop/vibe-typer --help'];
}

export { sayTrouble };

/** The first thing wrong with the two addresses in the environment, or null. */
export function checkSeats(env: NodeJS.ProcessEnv = process.env): string | null {
  return checkSeatUrls(env, DEFAULT_OLLAMA, DEFAULT_VOICE);
}

/**
 * What the cabinet resolved, said before the first call rather than after it
 * fails. A session pointed at the wrong daemon used to look exactly like one
 * pointed at the right daemon, right up until the user went quiet and the
 * corpus played instead. There is no line about a hosted key here because
 * this cabinet never lights one. These go to stderr so piping stays clean.
 */
export function seatLines(env: NodeJS.ProcessEnv = process.env): string[] {
  const ollama = env.OLLAMA_URL ?? DEFAULT_OLLAMA;
  const voice = env.VOICE_URL ?? DEFAULT_VOICE;
  const mine = (set: string | undefined) => (set ? '' : ' (the default)');
  return [
    `the user sits at ${ollama}${mine(env.OLLAMA_URL)}`,
    `the voice worker is at ${voice}${mine(env.VOICE_URL)}, ${
      env.VOICE_TOKEN ? 'bearer set' : 'no bearer set'
    }`,
  ];
}

/** Read the arguments. Pure, so the table of cases is a test. */
export function parseArgs(argv: readonly string[]): Args {
  return parseCliArgs(argv, DEFAULT_PORT);
}

/**
 * The version in the package.json one directory above `dir`. Taken as an
 * argument rather than read off `here` so both layouts this file runs in are
 * testable: under `src/` in the repo, and as the bundled `dist/cli.js` in the
 * tarball. Both sit one directory under the package root, and a test proves
 * it rather than the packaged path being taken on trust.
 *
 * Nothing crashes over a version string, so every failure still answers a
 * string — but it answers `0.0.0-unknown` rather than `0.0.0`, because
 * `0.0.0` is a plausible version and a bug report filed against it hides the
 * fact that the install is broken instead of carrying it.
 */

/** The published version, for `--version`. */
export function version(): string {
  const said = versionIn(here);
  if (said === NO_VERSION) sayTrouble("could not read this package's version");
  return said;
}

export { bugsIn };

/**
 * What to say when a piece of the package is not in the package. The
 * shooter's launcher carries the same shape and they change together.
 */
export function missingLines(what: string, expected: string, bugs: string | null): string[] {
  return [
    what,
    `- expected: ${expected}`,
    '',
    'next: npx --yes @mcptoolshop/vibe-typer@latest, or clear the npx',
    '      cache (npx clear-npx-cache)',
    ...(bugs ? [`      if it happens again: ${bugs}`] : []),
  ];
}

export { movedPortLine };

/** How many tapes are bundled in this package, or null when there are none. */
function bundledTapes(): number | null {
  return bundledTapesIn(TAPES_DIR);
}

export { mcpIgnored };

/**
 * The halt for a Node older than the floor, or null when the one running is
 * new enough. The shooter's launcher carries the same guard and they change
 * together. Pure, so the table of cases is a test rather than a subprocess on
 * an interpreter this machine does not have.
 */
export function nodeFloorHalt(said: string, floor: number): string[] | null {
  const major = nodeMajor(said);
  if (major === null || major >= floor) return null;
  return [
    'this cabinet needs a newer Node than the one running it',
    `- expected: Node ${floor} or newer, and this is Node ${said}`,
    '',
    `next: install Node ${floor} or newer (https://nodejs.org), then run`,
    '      npx @mcptoolshop/vibe-typer again',
  ];
}

/**
 * What `--mcp` resolved, said before the first tool call.
 */
export function mcpStartLines(
  env: NodeJS.ProcessEnv = process.env,
  tapes = bundledTapes(),
): string[] {
  const chosen = env.CABINET_TAPES;
  return [
    'the cabinet server is up on stdio',
    `its tools: ${MCP_TOOLS}`,
    ...seatLines(env),
    chosen
      ? `tapes: ${chosen} (from the environment), seasoning the wires stack`
      : tapes === null
        ? 'tapes: none in this package; set CABINET_TAPES to a directory of your own'
        : `tapes: the ${tapes} bundled ones season the wires stack (set CABINET_TAPES for your own)`,
  ];
}

function runMcp(argv: readonly string[]): void {
  runMcpServer({
    mcpServer: MCP_SERVER,
    tapesDir: TAPES_DIR,
    argv,
    startLines: mcpStartLines(process.env),
    missing: missingLines(
      'cabinet server missing from this package',
      'dist/cabinet-stdio.js',
      bugsIn(here),
    ),
  });
}

/** Verify the MCP server lists the expected tools and exit. */
async function runCheck(): Promise<void> {
  await runMcpCheck({
    mcpServer: MCP_SERVER,
    tools: VIBE_TOOL_NAMES,
    missing: missingLines(
      'cabinet server missing from this package',
      'dist/cabinet-stdio.js',
      bugsIn(here),
    ),
  });
}

/**
 * The shape this cabinet stands its shell up in. Exported so which seats it
 * lights is a test rather than a reading of `runPlay`.
 */
export function serveOpts(env: NodeJS.ProcessEnv = process.env): ServeOpts {
  return {
    playDir: PLAY_DIR,
    sayModule: DARK,
    endlessModule: existsSync(ENDLESS_MODULE) ? ENDLESS_MODULE : null,
    ollamaUrl: env.OLLAMA_URL ?? DEFAULT_OLLAMA,
    voiceUrl: env.VOICE_URL ?? DEFAULT_VOICE,
    voiceToken: env.VOICE_TOKEN ?? null,
    anthropicKey: null,
    onTrouble: sayTrouble,
    version: version(),
  };
}

/** Stand the shell up and open it. */
async function runPlay(args: Args): Promise<void> {
  await startPlayServer({
    title: 'Vibe Typer',
    playDir: PLAY_DIR,
    badSeats: checkSeats(),
    missingShell: missingLines(
      'the shell is missing from this package',
      'dist/play/index.html',
      bugsIn(here),
    ),
    createServer: () => createCabinetServer(serveOpts()),
    port: args.port,
    open: args.open,
    seatLines: seatLines(),
    host: HOST,
  });
}

/** The entry. Exported so a test can drive it without a subprocess. */
export async function main(argv: readonly string[]): Promise<void> {
  // Before the arguments, because an interpreter too old to run this file is
  // too old to run `--help` on it either.
  const old = nodeFloorHalt(process.versions.node, NODE_FLOOR);
  if (old) {
    sayAll(old);
    process.exitCode = 1;
    return;
  }
  const args = parseArgs(argv);
  if (args.mode === 'version') {
    const said = version();
    // A caller that does not check the status still gets a string; one that
    // does gets the truth. `npx ... --version` in a script or a CI gate used
    // to record a pass while capturing something that is not a version.
    const leaves = versionExit(said);
    if (leaves !== undefined) process.exitCode = leaves;
    process.stdout.write(`${said}\n`);
    return;
  }
  if (args.mode === 'help') {
    if (args.bad) {
      sayAll(badArgLines(args.bad));
      process.exitCode = 1;
      return;
    }
    process.stdout.write(`${USAGE}\n`);
    return;
  }
  if (args.mode === 'mcp') {
    runMcp(argv);
    return;
  }
  if (args.mode === 'check') {
    await runCheck();
    return;
  }
  await runPlay(args);
}

export {
  exitAfter,
  floorIn,
  forwardSignals,
  installShutdown,
  isDirectRun,
  NODE_FLOOR,
  nodeMajor,
  NO_VERSION,
  openBrowser,
  versionExit,
  versionIn,
};

if (isDirectRun(import.meta.url)) {
  void main(process.argv.slice(2)).catch((err: unknown) => {
    sayTrouble(faultLine(err));
    process.exitCode = 1;
  });
}
