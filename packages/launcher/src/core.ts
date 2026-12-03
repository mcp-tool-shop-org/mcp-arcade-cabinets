// Shared launcher utilities, factored from the two cabinet CLIs so a third
// cabinet costs less and the two that exist do not drift.

import { spawn } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, realpathSync } from 'node:fs';
import type { Server } from 'node:http';
import { constants as osConstants } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { checkMcp } from './check';
import { checkSeatUrl, listenFrom, listenLines, seatHaltLines } from './serve';

// ---------------------------------------------------------------------------
// Version
// ---------------------------------------------------------------------------

/** The stand-in when a package.json cannot be read. */
export const NO_VERSION = '0.0.0-unknown';

/** The version in the package.json one directory above `dir`. */
export function versionIn(dir: string): string {
  try {
    const raw = readFileSync(path.resolve(dir, '..', 'package.json'), 'utf8');
    const parsed = JSON.parse(raw) as { version?: unknown };
    return typeof parsed.version === 'string' ? parsed.version : NO_VERSION;
  } catch {
    return NO_VERSION;
  }
}

/** What `--version` leaves with. Undefined for a version; 1 for the stand-in. */
export function versionExit(said: string): number | undefined {
  return said === NO_VERSION ? 1 : undefined;
}

// ---------------------------------------------------------------------------
// Node floor
// ---------------------------------------------------------------------------

/** The Node major this package's own `engines` field asks for, or null. */
export function floorIn(dir: string): number | null {
  try {
    const raw = readFileSync(path.resolve(dir, '..', 'package.json'), 'utf8');
    const parsed = JSON.parse(raw) as { engines?: { node?: unknown } };
    const said = parsed.engines?.node;
    const found = typeof said === 'string' ? /(\d+)/.exec(said) : null;
    return found?.[1] ? Number(found[1]) : null;
  } catch {
    return null;
  }
}

/** The major of a Node version string, or null when it is not one. */
export function nodeMajor(said: string): number | null {
  const found = /^v?(\d+)\./.exec(said);
  return found?.[1] ? Number(found[1]) : null;
}

/** The floor read from the package this file is bundled in. */
export const NODE_FLOOR = floorIn(path.dirname(fileURLToPath(import.meta.url))) ?? 22;

export const DEFAULT_PKG = '@mcptoolshop/ghost-on-the-menu';

/**
 * The halt for a Node older than the floor, or null when the one running is
 * new enough.
 */
export function nodeFloorHalt(
  said: string,
  floor: number,
  pkg = DEFAULT_PKG,
): string[] | null {
  const major = nodeMajor(said);
  if (major === null || major >= floor) return null;
  return [
    'this cabinet needs a newer Node than the one running it',
    `- expected: Node ${floor} or newer, and this is Node ${said}`,
    '',
    `next: install Node ${floor} or newer (https://nodejs.org), then run`,
    `      npx ${pkg} again`,
  ];
}

/** What one mistyped argument is told. */
export function badArgLines(bad: string, pkg = DEFAULT_PKG): string[] {
  return [bad, '', `next: npx ${pkg} --help`];
}

/** What to say when a piece of the package is not in the package. */
export function missingLines(
  what: string,
  expected: string,
  bugs: string | null,
  pkg = DEFAULT_PKG,
): string[] {
  return [
    what,
    `- expected: ${expected}`,
    '',
    `next: npx --yes ${pkg}@latest, or clear the npx`,
    '      cache (npx clear-npx-cache)',
    ...(bugs ? [`      if it happens again: ${bugs}`] : []),
  ];
}

// ---------------------------------------------------------------------------
// Browser
// ---------------------------------------------------------------------------

const UNSAFE_BROWSER_CHARS = /[\s&|<>^%"'`;$\\()!]/;

function hasUnsafeBrowserChar(value: string): boolean {
  if (UNSAFE_BROWSER_CHARS.test(value)) return true;
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code <= 0x20 || code === 0x7f) return true;
  }
  return false;
}

/**
 * Validate and normalize a URL before passing it to a desktop browser opener.
 * Accepts only http:// and https:// URLs free of control and shell metacharacters.
 */
export function safeBrowserUrl(raw: string): string | null {
  if (typeof raw !== 'string' || raw === '' || hasUnsafeBrowserChar(raw)) return null;
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
  if (parsed.hostname === '' || parsed.username !== '' || parsed.password !== '') return null;
  const href = parsed.href;
  if (hasUnsafeBrowserChar(href)) return null;
  return href;
}

/** Build the platform command and argv for opening a validated browser URL. */
export function browserCommand(
  url: string,
  platform: NodeJS.Platform = process.platform,
): [string, string[]] | null {
  const safe = safeBrowserUrl(url);
  if (!safe) return null;
  if (platform === 'win32') {
    return ['rundll32.exe', ['url.dll,FileProtocolHandler', safe]];
  }
  return [platform === 'darwin' ? 'open' : 'xdg-open', [safe]];
}

/** Open a URL in the player's default browser, best-effort. */
export function openBrowser(url: string): void {
  const spec = browserCommand(url);
  if (!spec) return;
  const [cmd, args] = spec;
  try {
    const child = spawn(cmd, args, { stdio: 'ignore', detached: true });
    child.on('error', () => {
      /* No desktop, or no opener. The url is already printed. */
    });
    child.unref();
  } catch {
    /* Same. */
  }
}

// ---------------------------------------------------------------------------
// Signals
// ---------------------------------------------------------------------------

export interface SignalHost {
  on: (signal: NodeJS.Signals, handler: () => void) => unknown;
  off: (signal: NodeJS.Signals, handler: () => void) => unknown;
}

export interface SignalChild {
  killed?: boolean;
  exitCode?: number | null;
  signalCode?: NodeJS.Signals | null;
  kill: (signal: NodeJS.Signals) => void;
}

/**
 * Pass SIGINT and SIGTERM on to the child, and hand back the way to stop.
 * Forwards follow-up escalation signals (e.g. SIGTERM after SIGINT) as long
 * as the child has not exited, swallowing ESRCH if it exited concurrently.
 */
export function forwardSignals(child: SignalChild, host: SignalHost = process): () => void {
  const installed = (['SIGINT', 'SIGTERM'] as const).map((signal) => {
    const handler = () => {
      if (child.exitCode != null || child.signalCode != null) return;
      try {
        child.kill(signal);
      } catch {
        /* Child already exited (ESRCH). */
      }
    };
    host.on(signal, handler);
    return [signal, handler] as const;
  });
  return () => {
    for (const [signal, handler] of installed) host.off(signal, handler);
  };
}

/** What the launcher leaves with when the child is done. */
export function exitAfter(code: number | null, signal: NodeJS.Signals | null): number {
  if (!signal) return code ?? 0;
  return 128 + (osConstants.signals[signal] ?? 0);
}

// ---------------------------------------------------------------------------
// Shared CLI helpers
// ---------------------------------------------------------------------------

/** What the arguments asked for. */
export interface CliArgs {
  mode: 'play' | 'mcp' | 'check' | 'help' | 'version';
  port: number;
  open: boolean;
  /** The argument that made no sense, when the mode is `help` because of it. */
  bad?: string;
}

function realOrResolved(target: string): string {
  try {
    return realpathSync(target);
  } catch {
    return path.resolve(target);
  }
}

/**
 * True when this module is the script invoked directly via Node (handling
 * symlinked bin entries such as `npx`, `npm link`, or `pnpm exec`).
 */
export function isDirectRun(metaUrl: string, argv1 = process.argv[1]): boolean {
  if (!argv1) return false;
  return realOrResolved(argv1) === realOrResolved(fileURLToPath(metaUrl));
}

/** Trouble, in the cabinet's own words, on stderr. */
export function sayTrouble(line: string): void {
  process.stderr.write(`${line}\n`);
}

/** Say a whole message, a line at a time, in the cabinet's one voice. */
export function sayAll(lines: readonly string[]): void {
  for (const line of lines) sayTrouble(line);
}

/** Read CLI arguments with a cabinet's default port. */
export function parseCliArgs(argv: readonly string[], defaultPort: number): CliArgs {
  const out: CliArgs = { mode: 'play', port: defaultPort, open: true };
  let sawMcp = false;
  let sawCheck = false;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--mcp') {
      sawMcp = true;
      out.mode = 'mcp';
    } else if (arg === '--check') {
      sawCheck = true;
      out.mode = 'check';
    } else if (arg === '-h' || arg === '--help') {
      return { ...out, mode: 'help' };
    } else if (arg === '-v' || arg === '--version') {
      return { ...out, mode: 'version' };
    } else if (arg === '--no-open') {
      out.open = false;
    } else if (arg === '--port' || arg?.startsWith('--port=')) {
      const raw = arg === '--port' ? argv[++i] : arg.slice('--port='.length);
      const port = /^\d+$/.test(raw ?? '') ? Number(raw) : NaN;
      if (!Number.isInteger(port) || port < 1 || port > 65_535) {
        return {
          ...out,
          mode: 'help',
          bad: `--port wants 1-65535, got ${raw === undefined || raw === '' ? '(nothing)' : raw}`,
        };
      }
      out.port = port;
    } else if (arg !== undefined) {
      return { ...out, mode: 'help', bad: `unknown argument ${arg}` };
    }
  }
  if (sawMcp && sawCheck) {
    return { ...out, mode: 'help', bad: '--mcp and --check cannot be used together' };
  }
  return out;
}

/** Validate OLLAMA_URL and VOICE_URL from env with defaults. */
export function checkSeatUrls(
  env: NodeJS.ProcessEnv,
  defaultOllama: string,
  defaultVoice: string,
): string | null {
  return (
    checkSeatUrl('OLLAMA_URL', env.OLLAMA_URL ?? defaultOllama) ??
    checkSeatUrl('VOICE_URL', env.VOICE_URL ?? defaultVoice)
  );
}

/** Where to report a broken launcher, read off package.json one directory up. */
export function bugsIn(dir: string): string | null {
  try {
    const raw = readFileSync(path.resolve(dir, '..', 'package.json'), 'utf8');
    const parsed = JSON.parse(raw) as { bugs?: { url?: unknown } };
    return typeof parsed.bugs?.url === 'string' ? parsed.bugs.url : null;
  } catch {
    return null;
  }
}

/** Count bundled `.tape.json` files in `tapesDir`, or null if unavailable/empty. */
export function bundledTapesIn(tapesDir: string): number | null {
  try {
    const names = readdirSync(tapesDir).filter((name) => name.endsWith('.tape.json'));
    return names.length > 0 ? names.length : null;
  } catch {
    return null;
  }
}

/** What to say when the port walk moved, or null when it took the requested port. */
export function movedPortLine(asked: number, got: number): string | null {
  return asked === got ? null : `port ${asked} was busy, so this one is on ${got}`;
}

/** Play-mode flags `--mcp` or `--check` ignore, reported to stderr. */
export function mcpIgnored(argv: readonly string[], mode: 'mcp' | 'check' = 'mcp'): string[] {
  const flag = `--${mode}`;
  const lines: string[] = [];
  if (argv.includes('--port') || argv.some((a) => a.startsWith('--port='))) {
    lines.push(`--port has no meaning with ${flag}; nothing is listening`);
  }
  if (argv.includes('--no-open')) {
    lines.push(`--no-open has no meaning with ${flag}; no browser is opened`);
  }
  return lines;
}

/** Install a re-entrant SIGINT/SIGTERM graceful shutdown handler for an HTTP server. */
export function installShutdown(
  server: Server & { closeIdleConnections?: () => void },
  exit: (code: number) => void = (code) => process.exit(code),
  host: SignalHost = process,
): () => void {
  let closing = false;
  const close = () => {
    if (closing) return;
    closing = true;
    server.closeIdleConnections?.();
    server.close(() => exit(0));
    setTimeout(() => exit(0), 500).unref();
  };
  host.on('SIGINT', close);
  host.on('SIGTERM', close);
  return close;
}

/** Spawn the stdio MCP server and forward signals/exit status. */
export function runMcpServer(opts: {
  mcpServer: string;
  tapesDir: string;
  argv: readonly string[];
  startLines: readonly string[];
  missing: readonly string[];
}): void {
  if (!existsSync(opts.mcpServer)) {
    sayAll(opts.missing);
    process.exitCode = 1;
    return;
  }
  const env = { ...process.env };
  if (!env.CABINET_TAPES && existsSync(opts.tapesDir)) env.CABINET_TAPES = opts.tapesDir;
  sayAll(mcpIgnored(opts.argv));
  sayAll(opts.startLines);
  const child = spawn(process.execPath, [opts.mcpServer], { stdio: 'inherit', env });
  const stopForwarding = forwardSignals(child);
  child.on('error', (err: Error) => {
    stopForwarding();
    process.stderr.write(`cabinet server did not start: ${err.message}\n`);
    process.exitCode = 1;
  });
  child.on('exit', (code, signal) => {
    stopForwarding();
    process.exitCode = exitAfter(code, signal);
    if (signal && process.platform !== 'win32') process.kill(process.pid, signal);
  });
}

/** Verify the MCP server lists the expected tools and exit. */
export async function runMcpCheck(opts: {
  mcpServer: string;
  tools: readonly string[];
  missing: readonly string[];
  argv?: readonly string[];
  nextHint?: string;
}): Promise<void> {
  if (opts.argv) sayAll(mcpIgnored(opts.argv, 'check'));
  if (!existsSync(opts.mcpServer)) {
    sayAll(opts.missing);
    process.exitCode = 1;
    return;
  }
  const result = await checkMcp(opts.mcpServer, opts.tools);
  if (result.ok) {
    process.stdout.write(`tools/list: ${result.found.join(',')}\n`);
    process.stdout.write('check passed\n');
  } else {
    process.stderr.write(`check failed: ${result.error ?? 'unexpected tools'}\n`);
    process.stderr.write(`found: ${result.found.join(',') || '(none)'}\n`);
    process.stderr.write(
      `\nnext: ${opts.nextHint ?? 'verify the package install or rebuild dist/cabinet-stdio.js'}\n`,
    );
    process.exitCode = 1;
  }
}

/** Listen on `args.port` (walking past busy ports), print banner/seat info, and wire shutdown. */
export async function startPlayServer(opts: {
  title: string;
  playDir: string;
  badSeats: string | null;
  missingShell: readonly string[];
  createServer: () => Server;
  port: number;
  open: boolean;
  seatLines: readonly string[];
  host: string;
}): Promise<void> {
  if (opts.badSeats) {
    sayAll(seatHaltLines(opts.badSeats));
    process.exitCode = 1;
    return;
  }
  if (!existsSync(opts.playDir)) {
    sayAll(opts.missingShell);
    process.exitCode = 1;
    return;
  }
  const server = opts.createServer();
  let port: number;
  try {
    port = await listenFrom(server, opts.port);
  } catch (err: unknown) {
    sayAll(listenLines(err, opts.port));
    process.exitCode = 1;
    return;
  }
  const moved = movedPortLine(opts.port, port);
  if (moved) sayTrouble(moved);
  const url = `http://${opts.host}:${port}/`;
  process.stdout.write(`${opts.title} is at ${url}\n`);
  process.stdout.write('Ctrl-C closes the cabinet.\n');
  for (const line of opts.seatLines) sayTrouble(line);
  if (opts.open) openBrowser(url);
  installShutdown(server);
}
