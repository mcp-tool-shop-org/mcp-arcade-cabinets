import { existsSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { defineConfig, type Plugin } from 'vite';

const here = path.dirname(fileURLToPath(import.meta.url));

const SAY_MAX_BYTES = 32 * 1024;
const SAY_MIN_INTERVAL_MS = 400;
const SAY_TIMEOUT_MS = 12_000;
const SAY_MAX_RECENT = 16;
const SAY_MAX_MODELS = 32;
const SAY_STR = 200;

// The endless seat (G28 as slice 3 amends it). Same envelope as the say
// seat, with a longer wait: the seat writes a whole snippet, not one line,
// and a cloud tag takes several seconds over it. Nothing waits on the
// answer - the shell prefetches during the request in hand and the corpus
// plays if it is late (G11, G13) - so the ceiling only has to be higher
// than a slow answer, not lower than a player's patience.
const ENDLESS_TIMEOUT_MS = 20_000;
const ENDLESS_MAX_RECENT = 3;
const ENDLESS_MAX_WEAK = 24;
const ENDLESS_STR = 200;
const ENDLESS_PRODUCT = 120;
const VIBE_STACKS = [
  'bash',
  'csharp',
  'java',
  'javascript',
  'python',
  'sql',
  'integration',
] as const;

const BOSS_KINDS = ['whisperer', 'menu', 'doorman', 'archivist'] as const;
const HP_WORDS = ['high', 'mid', 'low'] as const;
const COLUMNS = ['left', 'center', 'right'] as const;
const STICKS = ['still', 'left', 'right'] as const;
const WAVES = ['inspect', 'poison', 'rug', 'unlisted', 'breather'] as const;

function oneOf<T extends string>(v: unknown, allowed: readonly T[]): T | undefined {
  return typeof v === 'string' && (allowed as readonly string[]).includes(v) ? (v as T) : undefined;
}

export function pathOnly(url: string | undefined): string {
  return (url ?? '/').split('?')[0] ?? '/';
}

export function restAfter(prefix: string, url: string | undefined): string {
  const p = pathOnly(url);
  if (p === prefix) return '/';
  if (p.startsWith(`${prefix}/`)) {
    const rest = p.slice(prefix.length);
    return rest.startsWith('/') ? rest : `/${rest}`;
  }
  return p.startsWith('/') ? p : `/${p}`;
}

function jsonType(header: string | string[] | undefined): boolean {
  const raw = Array.isArray(header) ? header[0] : header;
  const type = String(raw ?? '')
    .split(';')[0]
    ?.trim()
    .toLowerCase();
  return type === 'application/json';
}

export function parseSeatView(raw: unknown): {
  kind: (typeof BOSS_KINDS)[number];
  hp: (typeof HP_WORDS)[number];
  column: (typeof COLUMNS)[number];
  stick: (typeof STICKS)[number];
  motion: string;
  wave: (typeof WAVES)[number];
} | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  const kind = oneOf(o.kind, BOSS_KINDS);
  const hp = oneOf(o.hp, HP_WORDS);
  const column = oneOf(o.column, COLUMNS);
  const stick = oneOf(o.stick, STICKS);
  const wave = oneOf(o.wave, WAVES);
  if (!kind || !hp || !column || !stick || !wave) return null;
  if (typeof o.motion !== 'string') return null;
  return { kind, hp, column, stick, motion: o.motion.slice(0, 80), wave };
}

function parseStrings(raw: unknown, max: number, each: number): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  for (const item of raw) {
    if (out.length >= max) break;
    if (typeof item !== 'string') continue;
    out.push(item.slice(0, each));
  }
  return out;
}

function bandNumber(v: unknown): number | undefined {
  return typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= 7 ? v : undefined;
}

/**
 * The typing cabinet's fact-blind view of the level it is about to play, or
 * null. Closed sets where there is one, a length everywhere else. Keep in
 * step with `parseEndlessView` in packages/launcher/src/serve.ts.
 */
export function parseEndlessView(raw: unknown): {
  product: string;
  stack: (typeof VIBE_STACKS)[number];
  bandMin: number;
  bandMax: number;
  recent: string[];
  weak: string[];
  newLevel: boolean;
} | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  const stack = oneOf(o.stack, VIBE_STACKS);
  const bandMin = bandNumber(o.bandMin);
  const bandMax = bandNumber(o.bandMax);
  if (!stack || bandMin === undefined || bandMax === undefined) return null;
  if (bandMax < bandMin) return null;
  if (typeof o.product !== 'string' || o.product.trim() === '') return null;
  return {
    product: o.product.slice(0, ENDLESS_PRODUCT),
    stack,
    bandMin,
    bandMax,
    recent: parseStrings(o.recent, ENDLESS_MAX_RECENT, ENDLESS_STR),
    weak: parseStrings(o.weak, ENDLESS_MAX_WEAK, 2),
    newLevel: o.newLevel === true,
  };
}

function notFound(res: ServerResponse): void {
  res.statusCode = 404;
  res.setHeader('content-type', 'application/json');
  res.end(JSON.stringify({ error: 'not found' }));
}

/** A proxied upstream, named by the prefix the browser sees. */
export type Upstream = 'ollama' | 'voice';

/** Prefixes this server proxies. Anything else is a file request. */
export const DEV_PREFIXES: Record<Upstream, string> = {
  ollama: '/ollama',
  voice: '/voice',
};

/** Which upstream a path belongs to, or null when it is a file request. */
export function devUpstreamFor(url: string | undefined): Upstream | null {
  const p = pathOnly(url);
  for (const [name, prefix] of Object.entries(DEV_PREFIXES) as [Upstream, string][]) {
    if (p === prefix || p.startsWith(`${prefix}/`)) return name;
  }
  return null;
}

/** A cached take, named by the hash the worker gave it. */
const AUDIO_RE = /^\/audio\/[a-f0-9]{8,64}\.wav$/i;

/**
 * Dev-only reverse proxies stay on loopback, but the browser can still hit
 * the Vite port. Allow only the paths the shell uses; reject pull/delete/
 * create. POST /api/generate is the next-verb seat. GET /stats is the
 * authenticated liveness probe. Keep in step with packages/launcher/src/allow.ts.
 *
 * Pure, and lifted out of the middleware, so it can be tested: the launcher's
 * copy has `test/allow.test.ts` behind every rule and this one — the half
 * that stops a browser POSTing /ollama/api/pull or /api/delete through the
 * dev proxy — had nothing reading it at all, so it could drift out of step
 * with the launcher without anything failing. `test/dev-allowlists.test.ts`
 * now asserts the same table, and that the two agree path for path.
 */
export function devAllowed(up: Upstream, method: string, rest: string): boolean {
  if (up === 'ollama') {
    if (method === 'GET' && rest === '/api/tags') return true;
    if (method === 'POST' && rest === '/api/chat') return true;
    if (method === 'POST' && rest === '/api/generate') return true;
    return false;
  }
  if (method === 'GET' && (rest === '/health' || rest === '/stats')) return true;
  if (method === 'POST' && rest === '/speak') return true;
  if (method === 'GET' && AUDIO_RE.test(rest)) return true;
  return false;
}

const ENCODED_PREFIX_BYPASS_RE = /^\/(?:ollama|voice)(?:%2f|%5c|%3b|%3f|%23|[;\\])/i;

/** True when a proxy path uses encoded separators, backslashes, semicolons, queries, fragments, or dot traversal. */
export function isUnsafeProxyPath(rawPath: string): boolean {
  if (/[\\;\0]/.test(rawPath)) return true;
  if (/%2f|%5c|%2e|%00|%3b|%3f|%23/i.test(rawPath)) return true;
  let decoded: string;
  try {
    decoded = decodeURIComponent(rawPath);
  } catch {
    return true;
  }
  if (/[\\;\0]/.test(decoded)) return true;
  const segments = decoded.split('/');
  return segments.some((seg) => seg === '.' || seg === '..');
}

const ALLOWED_FETCH_SITES = new Set(['same-origin', 'same-site', 'none']);
const LOOPBACK_HOSTNAMES = new Set(['127.0.0.1', 'localhost', '::1', '[::1]']);

function firstHeader(value: string | string[] | undefined): string | undefined {
  if (Array.isArray(value)) return value[0];
  return value;
}

function isLoopbackHostHeader(rawHost: string): boolean {
  const host = rawHost.trim().toLowerCase();
  if (!host || /\s/.test(host) || host.includes('/') || host.includes('@')) return false;
  if (host.startsWith('[')) {
    const end = host.indexOf(']');
    if (end === -1) return false;
    const addr = host.slice(1, end);
    const rest = host.slice(end + 1);
    if (rest && !/^:\d+$/.test(rest)) return false;
    return addr === '::1';
  }
  const colon = host.indexOf(':');
  const name = colon === -1 ? host : host.slice(0, colon);
  const port = colon === -1 ? '' : host.slice(colon + 1);
  if (colon !== -1 && !/^\d+$/.test(port)) return false;
  return name === '127.0.0.1' || name === 'localhost';
}

/**
 * Reject cross-site and DNS-rebound requests before Vite proxies `/voice`
 * (which attaches `VOICE_TOKEN`), `/ollama`, or runs `/cabinet/*` seats (af1f2fd1).
 */
export function isAllowedDevRequest(req: IncomingMessage): boolean {
  const fetchSite = firstHeader(req.headers['sec-fetch-site']);
  if (fetchSite !== undefined && !ALLOWED_FETCH_SITES.has(fetchSite.trim().toLowerCase())) {
    return false;
  }
  const host = firstHeader(req.headers.host);
  if (host !== undefined && !isLoopbackHostHeader(host)) {
    return false;
  }
  const origin = firstHeader(req.headers.origin);
  if (origin !== undefined) {
    let parsed: URL;
    try {
      parsed = new URL(origin.trim());
    } catch {
      return false;
    }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    if (!LOOPBACK_HOSTNAMES.has(parsed.hostname.toLowerCase())) return false;
    if (host !== undefined && parsed.host.toLowerCase() !== host.trim().toLowerCase()) {
      return false;
    }
  }
  return true;
}

function forbidden(res: ServerResponse): void {
  res.statusCode = 403;
  res.setHeader('content-type', 'application/json');
  res.end(JSON.stringify({ error: 'cross-site request blocked' }));
}

export function createDevAllowlistsMiddleware(): (
  req: IncomingMessage,
  res: ServerResponse,
  next: () => void,
) => void {
  return (req, res, next) => {
    const rawPath = pathOnly(req.url);
    if (ENCODED_PREFIX_BYPASS_RE.test(rawPath)) {
      notFound(res);
      return;
    }
    const up = devUpstreamFor(req.url);
    if (up === null) {
      next();
      return;
    }
    if (!isAllowedDevRequest(req)) {
      forbidden(res);
      return;
    }
    if (isUnsafeProxyPath(rawPath)) {
      notFound(res);
      return;
    }
    const rest = restAfter(DEV_PREFIXES[up], req.url);
    if (devAllowed(up, req.method ?? 'GET', rest)) {
      next();
      return;
    }
    notFound(res);
  };
}

function devAllowlists(): Plugin {
  return {
    name: 'dev-allowlists',
    configureServer(server) {
      server.middlewares.use(createDevAllowlistsMiddleware());
    },
  };
}

export interface CabinetServerModule {
  askSayFor: (
    view: unknown,
    recent: readonly string[],
    says: number,
    opts: {
      anthropicKey: string | null;
      ollamaUrl: string;
      models: readonly string[];
      fetchImpl?: typeof fetch;
    },
  ) => Promise<unknown>;
  askEndlessFor: (
    view: unknown,
    opts: {
      anthropicKey: string | null;
      ollamaUrl: string;
      models: readonly string[];
      fetchImpl?: typeof fetch;
    },
  ) => Promise<unknown>;
}

export interface CabinetSeatMiddlewareOpts {
  distPath?: string;
  minIntervalMs?: number;
  timeoutMs?: number;
  bodyTimeoutMs?: number;
  loadServer?: () => Promise<CabinetServerModule>;
}

function createCabinetSeatMiddleware<TView>(cfg: {
  timeoutMs: number;
  parseView: (raw: unknown) => TView | null;
  runWork: (
    cs: CabinetServerModule,
    body: Record<string, unknown>,
    view: TView,
    opts: {
      anthropicKey: string | null;
      ollamaUrl: string;
      models: readonly string[];
      fetchImpl: typeof fetch;
    },
  ) => Promise<unknown>;
  opts?: CabinetSeatMiddlewareOpts;
}): (req: IncomingMessage, res: ServerResponse) => void {
  const dist =
    cfg.opts?.distPath ?? path.resolve(here, '../../packages/cabinet-server/dist/index.js');
  const minIntervalMs = cfg.opts?.minIntervalMs ?? SAY_MIN_INTERVAL_MS;
  const timeoutMs = cfg.opts?.timeoutMs ?? cfg.timeoutMs;
  const bodyTimeoutMs = cfg.opts?.bodyTimeoutMs ?? Math.min(timeoutMs, 10_000);
  const loadServer =
    cfg.opts?.loadServer ??
    (() => import(pathToFileURL(dist).href) as Promise<CabinetServerModule>);
  const hasBuiltServer = () => Boolean(cfg.opts?.loadServer) || existsSync(dist);

  let lastAt = 0;
  let busy = false;

  return (req: IncomingMessage, res: ServerResponse) => {
    const send = (body: unknown) => {
      if (res.writableEnded || res.destroyed) return;
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify(body));
    };
    const reject = (code: number, error: string) => {
      if (!res.writableEnded && !res.destroyed) {
        res.statusCode = code;
        send({ error });
      }
      req.resume();
    };

    if (!isAllowedDevRequest(req)) {
      reject(403, 'cross-site request blocked');
      return;
    }
    if (req.method !== 'POST') {
      reject(405, 'post only');
      return;
    }
    if (!jsonType(req.headers['content-type'])) {
      reject(415, 'json only');
      return;
    }
    const declared = Number(req.headers['content-length'] ?? NaN);
    if (Number.isFinite(declared) && declared > SAY_MAX_BYTES) {
      reject(413, 'too large');
      return;
    }
    const now = Date.now();
    if (busy || now - lastAt < minIntervalMs) {
      reject(429, 'slow down');
      return;
    }

    busy = true;
    lastAt = now;
    const chunks: Buffer[] = [];
    let size = 0;
    let overflow = false;
    let finished = false;
    let released = false;
    let clientClosed = false;
    const clientCtl = new AbortController();
    let bodyTimer: ReturnType<typeof setTimeout> | undefined;

    const clearBodyTimer = () => {
      if (bodyTimer !== undefined) {
        clearTimeout(bodyTimer);
        bodyTimer = undefined;
      }
    };
    const release = () => {
      if (released) return;
      released = true;
      busy = false;
    };
    const abortRequest = () => {
      clearBodyTimer();
      if (clientClosed) return;
      clientClosed = true;
      finished = true;
      if (!clientCtl.signal.aborted) clientCtl.abort();
      release();
    };
    const armBodyTimer = () => {
      clearBodyTimer();
      bodyTimer = setTimeout(() => {
        if (finished || clientClosed) return;
        finished = true;
        reject(408, 'request timeout');
        req.destroy();
        abortRequest();
      }, bodyTimeoutMs);
    };
    armBodyTimer();

    req.on('data', (chunk: Buffer) => {
      if (overflow || finished || clientClosed) return;
      armBodyTimer();
      size += chunk.length;
      if (size > SAY_MAX_BYTES) {
        overflow = true;
        finished = true;
        clearBodyTimer();
        reject(413, 'too large');
        req.destroy();
        release();
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      if (overflow || finished || clientClosed) return;
      finished = true;
      clearBodyTimer();
      let timedOut = false;
      void (async () => {
        if (!hasBuiltServer()) {
          if (!res.writableEnded) res.statusCode = 503;
          send({ error: 'no cabinet server built' });
          return;
        }
        let parsed: unknown;
        try {
          parsed = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
        } catch {
          if (!res.writableEnded) res.statusCode = 400;
          send({ error: 'no answer' });
          return;
        }
        const body =
          parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
        const view = cfg.parseView(body.view);
        if (!view) {
          if (!res.writableEnded) res.statusCode = 400;
          send({ error: 'no answer' });
          return;
        }
        let cs: CabinetServerModule;
        try {
          cs = await loadServer();
        } catch (err) {
          console.error('[cabinets] failed to load cabinet-server:', err);
          if (!clientClosed && !res.writableEnded && !res.destroyed) {
            res.statusCode = 502;
            send({ error: 'no answer' });
          }
          return;
        }
        if (clientClosed) return;

        const ollama = process.env.OLLAMA_URL ?? 'http://127.0.0.1:11434';
        const seatFetch: typeof fetch = (input, init) => {
          const signal = init?.signal
            ? AbortSignal.any([init.signal, clientCtl.signal])
            : clientCtl.signal;
          return fetch(input, { ...init, signal });
        };
        const work = cfg.runWork(cs, body, view, {
          anthropicKey: process.env.ANTHROPIC_API_KEY ?? null,
          ollamaUrl: `${ollama.replace(/\/$/, '')}/api/chat`,
          models: parseStrings(body.models, SAY_MAX_MODELS, 128),
          fetchImpl: seatFetch,
        });
        void work.catch(() => undefined);

        let timer: ReturnType<typeof setTimeout> | undefined;
        let onAbort: (() => void) | undefined;
        try {
          const answer = await Promise.race([
            work,
            new Promise<never>((_, rej) => {
              timer = setTimeout(() => {
                timedOut = true;
                rej(new Error('no answer'));
              }, timeoutMs);
              onAbort = () => rej(new Error('client closed'));
              if (clientCtl.signal.aborted) onAbort();
              else clientCtl.signal.addEventListener('abort', onAbort, { once: true });
            }),
          ]);
          if (!clientClosed) send(answer);
        } finally {
          if (timer !== undefined) clearTimeout(timer);
          if (onAbort) clientCtl.signal.removeEventListener('abort', onAbort);
        }
      })()
        .catch((err: unknown) => {
          if (clientClosed || res.writableEnded || res.destroyed) return;
          res.statusCode = timedOut ? 504 : 502;
          const msg = err instanceof Error ? err.message : String(err);
          send({ error: /retired/i.test(msg) ? 'model retired' : 'no answer' });
        })
        .finally(() => {
          release();
        });
    });

    req.on('close', () => {
      if (!req.complete && !finished) abortRequest();
    });
    req.on('error', () => {
      abortRequest();
    });
    res.on('close', () => {
      if (!res.writableFinished && !res.writableEnded) abortRequest();
    });
  };
}

export function createCabinetSayMiddleware(opts?: CabinetSeatMiddlewareOpts) {
  return createCabinetSeatMiddleware({
    timeoutMs: SAY_TIMEOUT_MS,
    parseView: parseSeatView,
    runWork: (cs, body, view, seatOpts) => {
      const says = Number(body.says ?? 0);
      return cs.askSayFor(
        view,
        parseStrings(body.recent, SAY_MAX_RECENT, SAY_STR),
        Number.isFinite(says) ? Math.max(0, Math.min(10_000, Math.floor(says))) : 0,
        seatOpts,
      );
    },
    ...(opts ? { opts } : {}),
  });
}

export function createCabinetEndlessMiddleware(opts?: CabinetSeatMiddlewareOpts) {
  return createCabinetSeatMiddleware({
    timeoutMs: ENDLESS_TIMEOUT_MS,
    parseView: parseEndlessView,
    runWork: (cs, _body, view, seatOpts) => cs.askEndlessFor(view, seatOpts),
    ...(opts ? { opts } : {}),
  });
}

/**
 * The say seat's node side (G14). The browser posts the boss's fact-blind
 * view, the round's recent lines and the say count; this runs the tiered
 * agent (a Claude agent when ANTHROPIC_API_KEY is set in the dev server's
 * environment, else a Cloud tag, else local) and answers with the say
 * tool's ungated arguments. The key never reaches the browser; the gate
 * runs in the browser's cabinet, where the line lands. Words only in the
 * answer: no status code, no model text, reaches the shell.
 */
function cabinetSay(): Plugin {
  return {
    name: 'cabinet-say',
    configureServer(server) {
      server.middlewares.use('/cabinet/say', createCabinetSayMiddleware());
    },
  };
}

/**
 * The endless seat's node side (G28 as slice 3 amends it). The typing
 * cabinet posts the product, the language, the band and the player's weak
 * pairs; this runs the same tiered agent the say seat uses and answers with
 * the request the seat wrote, ungated. The code gate and the chat gate both
 * run in the browser, where the request lands. Words only on a failure.
 */
function cabinetEndless(): Plugin {
  return {
    name: 'cabinet-endless',
    configureServer(server) {
      server.middlewares.use('/cabinet/endless', createCabinetEndlessMiddleware());
    },
  };
}

/**
 * Which cabinets this build carries. `all` is the default everywhere — the
 * dev server, Pages, and the arcade bundle — and the two single-cabinet
 * values exist for the npm packages, one per cabinet.
 *
 * It is `define`d rather than left to Vite's own `VITE_` handling on
 * purpose. Vite only substitutes a `VITE_*` key that is actually set, so an
 * unset `import.meta.env.VITE_CABINET` would survive into the bundle as a
 * property read, and a property read is not something Rollup can fold. With
 * this define the value is a string literal in every build, the branch in
 * `main.ts` folds, and the cabinet that is not in this build is dropped with
 * everything it reaches. A value this does not recognize is a halt, not a
 * silent `all`: a typo in a pack script would otherwise ship both cabinets
 * inside a package named for one.
 */
const CABINETS = ['all', 'ghost', 'vibe', 'compact'] as const;
const cabinet = process.env.VITE_CABINET ?? 'all';
if (!(CABINETS as readonly string[]).includes(cabinet)) {
  throw new Error(
    `VITE_CABINET is "${cabinet}"; it must be one of ${CABINETS.join(', ')}\n` +
      'next: VITE_CABINET=all pnpm -F @mcp-arcade-cabinets/cabinets build',
  );
}

// The shell is built two ways: relative-base for the package's own dist, and
// under the landing site at /<repo>/play/ for GitHub Pages (PLAY_BASE and
// PLAY_OUT are set by the root `build:play` script). The say middleware and
// the Ollama proxy exist only on the dev server; Pages serves the game
// unchanged and cannot reach a daemon.
export default defineConfig({
  base: process.env.PLAY_BASE ?? './',
  build: { outDir: process.env.PLAY_OUT ?? 'dist', emptyOutDir: true },
  define: { 'import.meta.env.VITE_CABINET': JSON.stringify(cabinet) },
  plugins: [devAllowlists(), cabinetSay(), cabinetEndless()],
  server: {
    proxy: {
      '^/ollama(?:/|$)': {
        target: 'http://127.0.0.1:11434',
        changeOrigin: true,
        rewrite: (p) => p.replace(/^\/ollama/, ''),
      },
      // The host-side voice worker (`pnpm voice`). Pages never has one.
      '^/voice(?:/|$)': {
        target: process.env.VOICE_URL ?? 'http://127.0.0.1:7788',
        changeOrigin: true,
        rewrite: (p) => p.replace(/^\/voice/, ''),
        // The worker's bearer, when it has one, is added here on the node
        // side; the browser never holds it.
        ...(process.env.VOICE_TOKEN
          ? { headers: { authorization: `Bearer ${process.env.VOICE_TOKEN}` } }
          : {}),
      },
    },
  },
});
