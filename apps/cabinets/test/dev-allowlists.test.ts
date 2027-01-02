// The dev server's proxy allowlist, read by something at last.
//
// `vite.config.ts` carries a comment saying to keep its table in step with
// `packages/launcher/src/allow.ts`, and the launcher's copy has a test behind
// every rule while this one had nothing reading it at all — so the half that
// stops a browser POSTing /ollama/api/pull or /api/delete through the dev
// proxy could drift out of step and nothing would fail. Two things are
// asserted here: the table itself, so a rule cannot be loosened quietly, and
// that the two copies agree path for path, so a path added to one and not the
// other is a red test rather than a route that works in dev and 404s for a
// player.

import { EventEmitter } from 'node:events';
import type { IncomingMessage, ServerResponse } from 'node:http';

import { afterEach, describe, expect, it, vi } from 'vitest';

import { allowed, upstreamFor } from '../../../packages/launcher/src/allow';
import viteConfig, {
  DEV_PREFIXES,
  createCabinetEndlessMiddleware,
  createCabinetSayMiddleware,
  createDevAllowlistsMiddleware,
  devAllowed,
  devUpstreamFor,
  isAllowedDevRequest,
  isUnsafeProxyPath,
  parseEndlessView,
  parseSeatView,
  pathOnly,
  restAfter,
} from '../vite.config';

/** Every method and path either copy is asked about, in one place. */
const METHODS = ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'HEAD'];
const PATHS = [
  '/api/tags',
  '/api/chat',
  '/api/generate',
  '/api/pull',
  '/api/push',
  '/api/create',
  '/api/delete',
  '/api/copy',
  '/api/embeddings',
  '/api/blobs/sha256:00',
  '/health',
  '/stats',
  '/speak',
  '/speak/now',
  '/audio/0123abcd.wav',
  '/audio/0123ABCD9876FEDC.wav',
  '/audio/0123abc.wav',
  '/audio/report.wav',
  '/audio/0123abcd.mp3',
  '/audio/../../etc/passwd',
  '/audio/',
  '/',
];

describe('the dev server routes only the two proxied prefixes', () => {
  it('names the same prefixes the launcher does', () => {
    expect(DEV_PREFIXES).toEqual({ ollama: '/ollama', voice: '/voice' });
    expect(devUpstreamFor('/ollama/api/tags')).toBe('ollama');
    expect(devUpstreamFor('/voice/health')).toBe('voice');
    expect(devUpstreamFor('/sprites/answer.png')).toBeNull();
    // A prefix is a path segment, not a string prefix.
    expect(devUpstreamFor('/ollamafoo')).toBeNull();
    expect(devUpstreamFor('/voiced/thing')).toBeNull();
  });

  it('strips the query before routing and the prefix before proxying', () => {
    expect(pathOnly('/ollama/api/tags?x=1')).toBe('/ollama/api/tags');
    expect(restAfter('/ollama', '/ollama/api/chat?stream=false')).toBe('/api/chat');
    expect(restAfter('/ollama', '/ollama')).toBe('/');
    expect(restAfter('/voice', '/voice/audio/abc12345.wav')).toBe('/audio/abc12345.wav');
  });
});

describe('the dev server lets through exactly what the shell calls', () => {
  it('opens the three the daemon is asked for and nothing else', () => {
    expect(devAllowed('ollama', 'GET', '/api/tags')).toBe(true);
    expect(devAllowed('ollama', 'POST', '/api/chat')).toBe(true);
    expect(devAllowed('ollama', 'POST', '/api/generate')).toBe(true);
    // The methods are not interchangeable.
    expect(devAllowed('ollama', 'POST', '/api/tags')).toBe(false);
    expect(devAllowed('ollama', 'GET', '/api/chat')).toBe(false);
  });

  it('refuses every way to make the daemon do work', () => {
    for (const rest of [
      '/api/pull',
      '/api/push',
      '/api/create',
      '/api/delete',
      '/api/copy',
      '/api/embeddings',
      '/api/blobs/sha256:00',
      '/',
    ]) {
      for (const method of METHODS) {
        expect(devAllowed('ollama', method, rest), `${method} ${rest}`).toBe(false);
      }
    }
  });

  it('opens the worker only for its health, its stats, a take and a hash-named wav', () => {
    expect(devAllowed('voice', 'GET', '/health')).toBe(true);
    expect(devAllowed('voice', 'GET', '/stats')).toBe(true);
    expect(devAllowed('voice', 'POST', '/speak')).toBe(true);
    expect(devAllowed('voice', 'GET', '/audio/0123abcd.wav')).toBe(true);
    for (const rest of [
      '/audio/../../etc/passwd',
      '/audio/report.wav',
      '/audio/0123abc.wav',
      '/audio/0123abcd.mp3',
      '/audio/',
      '/speak/now',
    ]) {
      expect(devAllowed('voice', 'GET', rest), rest).toBe(false);
    }
    expect(devAllowed('voice', 'DELETE', '/audio/0123abcd.wav')).toBe(false);
  });
});

describe('the dev server and the launcher say the same thing', () => {
  it('agrees on every method and path either one is asked about', () => {
    for (const up of ['ollama', 'voice'] as const) {
      for (const method of METHODS) {
        for (const rest of PATHS) {
          expect(devAllowed(up, method, rest), `${up} ${method} ${rest}`).toBe(
            allowed(up, method, rest),
          );
        }
      }
    }
  });

  it('routes the same prefixes and leaves the node-side seats alone', () => {
    for (const url of [
      '/ollama',
      '/ollama/api/tags',
      '/voice',
      '/voice/health',
      '/cabinet/say',
      '/cabinet/endless',
      '/sprites/answer.png',
      '/',
    ]) {
      expect(devUpstreamFor(url), url).toBe(upstreamFor(url));
    }
  });
});

describe('the two request parsers the browser posts through', () => {
  it('takes a fact-blind boss view and refuses anything outside the closed sets', () => {
    const view = {
      kind: 'menu',
      hp: 'mid',
      column: 'left',
      stick: 'still',
      motion: 'drifting',
      wave: 'inspect',
    };
    expect(parseSeatView(view)).toEqual(view);
    expect(parseSeatView({ ...view, kind: 'archivist' })).not.toBeNull();
    expect(parseSeatView({ ...view, kind: 'nobody' })).toBeNull();
    expect(parseSeatView({ ...view, hp: 'half' })).toBeNull();
    expect(parseSeatView({ ...view, wave: 'lies' })).toBeNull();
    expect(parseSeatView(null)).toBeNull();
    // Free text is cut, never trusted whole.
    expect(parseSeatView({ ...view, motion: 'x'.repeat(200) })?.motion).toHaveLength(80);
  });

  it('takes a level view, holds the band to the levers and cuts every length', () => {
    const view = {
      product: 'a ledger',
      stack: 'sql',
      bandMin: 2,
      bandMax: 4,
      recent: ['one', 'two', 'three', 'four', 'five'],
      weak: ['th', 'qu'],
      newLevel: true,
    };
    const read = parseEndlessView(view);
    expect(read?.stack).toBe('sql');
    // Three asks at most reach the seat, however many the browser posts.
    expect(read?.recent).toHaveLength(3);
    expect(parseEndlessView({ ...view, stack: 'rust' })).toBeNull();
    expect(parseEndlessView({ ...view, bandMin: 4, bandMax: 2 })).toBeNull();
    expect(parseEndlessView({ ...view, bandMin: 0 })).toBeNull();
    expect(parseEndlessView({ ...view, product: '  ' })).toBeNull();
    expect(parseEndlessView(null)).toBeNull();
  });
});

class MockReq extends EventEmitter {
  method: string;
  url: string;
  headers: Record<string, string>;
  complete = false;
  constructor(method = 'POST', url = '/cabinet/say', headers: Record<string, string> = {}) {
    super();
    this.method = method;
    this.url = url;
    this.headers = headers;
  }
  resume(): void {
    /* noop */
  }
  destroy(): void {
    /* noop */
  }
}

class MockRes extends EventEmitter {
  statusCode = 200;
  headers: Record<string, string> = {};
  writableEnded = false;
  writableFinished = false;
  destroyed = false;
  chunks: string[] = [];
  endCalls = 0;
  setHeader(name: string, value: string): void {
    this.headers[name.toLowerCase()] = value;
  }
  end(chunk?: string): void {
    this.endCalls += 1;
    if (chunk !== undefined) this.chunks.push(String(chunk));
    this.writableEnded = true;
    this.writableFinished = true;
  }
}

describe('dev proxy regex tightening and cabinet seat disconnect handling', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('uses exact segment-anchored regex proxy keys and rejects encoded separator/traversal bypasses', () => {
    const proxyKeys = Object.keys(viteConfig.server?.proxy ?? {});
    expect(proxyKeys).toEqual(['^/ollama(?:/|$)', '^/voice(?:/|$)']);

    const ollamaProxyRe = new RegExp(proxyKeys[0]!);
    const voiceProxyRe = new RegExp(proxyKeys[1]!);
    expect(ollamaProxyRe.test('/ollama/api/tags')).toBe(true);
    expect(ollamaProxyRe.test('/ollama%2fapi%2fpull')).toBe(false);
    expect(ollamaProxyRe.test('/ollama;matrix/api/delete')).toBe(false);
    expect(voiceProxyRe.test('/voice/health')).toBe(true);
    expect(voiceProxyRe.test('/voice-leak')).toBe(false);

    expect(isUnsafeProxyPath('/ollama%2fapi%2fpull')).toBe(true);
    expect(isUnsafeProxyPath('/voice/audio/%2e%2e/secret')).toBe(true);
    expect(isUnsafeProxyPath('/ollama/api/../api/pull')).toBe(true);

    const mw = createDevAllowlistsMiddleware();
    const runMw = (method: string, url: string) => {
      const req = new MockReq(method, url) as unknown as IncomingMessage;
      const res = new MockRes();
      let calledNext = false;
      mw(req, res as unknown as ServerResponse, () => {
        calledNext = true;
      });
      return { res, calledNext };
    };

    expect(runMw('GET', '/ollama%2fapi%2fpull').res.statusCode).toBe(404);
    expect(runMw('POST', '/ollama;matrix/api/delete').res.statusCode).toBe(404);
    expect(runMw('POST', '/ollama%3bmatrix/api/delete').res.statusCode).toBe(404);
    expect(runMw('GET', '/ollama%3fprobe=1').res.statusCode).toBe(404);
    expect(runMw('GET', '/voice%23frag').res.statusCode).toBe(404);
    expect(runMw('GET', '/ollama\\api/tags').res.statusCode).toBe(404);
    expect(runMw('POST', '/ollama/api/../api/pull').res.statusCode).toBe(404);
    expect(runMw('GET', '/voice/audio/%2e%2e/secret').res.statusCode).toBe(404);
    expect(runMw('GET', '/ollama/api/tags').calledNext).toBe(true);
    expect(runMw('GET', '/voice/health').calledNext).toBe(true);
    expect(runMw('GET', '/voice-leak').calledNext).toBe(true);
  });

  it('releases busy locks and aborts backend work when req or res closes prematurely', async () => {
    let resolveWork!: (v: unknown) => void;
    let capturedSignal: AbortSignal | undefined;
    const origFetch = globalThis.fetch;
    globalThis.fetch = vi.fn((_input: string, init?: RequestInit) => {
      capturedSignal = init?.signal ?? undefined;
      return new Promise(() => undefined);
    }) as never;

    try {
      const sayMw = createCabinetSayMiddleware({
        minIntervalMs: 0,
        loadServer: async () => ({
          askSayFor: (_view, _recent, _says, opts) => {
            void opts.fetchImpl?.('http://127.0.0.1:11434/api/chat', {});
            return new Promise((resolve) => {
              resolveWork = resolve;
            });
          },
          askEndlessFor: async () => ({}),
        }),
      });

      const validBody = JSON.stringify({
        view: {
          kind: 'menu',
          hp: 'mid',
          column: 'left',
          stick: 'still',
          motion: 'drifting',
          wave: 'inspect',
        },
      });

      // Method, content-type, and content-length checks
      const badMethod = new MockRes();
      sayMw(
        new MockReq('GET', '/cabinet/say') as unknown as IncomingMessage,
        badMethod as unknown as ServerResponse,
      );
      expect(badMethod.statusCode).toBe(405);

      const badType = new MockRes();
      sayMw(
        new MockReq('POST', '/cabinet/say', {
          'content-type': 'text/plain',
        }) as unknown as IncomingMessage,
        badType as unknown as ServerResponse,
      );
      expect(badType.statusCode).toBe(415);

      const tooLarge = new MockRes();
      sayMw(
        new MockReq('POST', '/cabinet/say', {
          'content-type': 'application/json',
          'content-length': '999999',
        }) as unknown as IncomingMessage,
        tooLarge as unknown as ServerResponse,
      );
      expect(tooLarge.statusCode).toBe(413);

      // Premature req 'close' before req.complete releases busy lock immediately
      const earlyReq = new MockReq('POST', '/cabinet/say', { 'content-type': 'application/json' });
      const earlyRes = new MockRes();
      sayMw(earlyReq as unknown as IncomingMessage, earlyRes as unknown as ServerResponse);
      earlyReq.emit('close');

      // Now a second request proceeds (not locked into 429), holds work open while another gets 429,
      // and premature res 'close' frees the lock and aborts the fetch signal.
      const req1 = new MockReq('POST', '/cabinet/say', { 'content-type': 'application/json' });
      const res1 = new MockRes();
      sayMw(req1 as unknown as IncomingMessage, res1 as unknown as ServerResponse);
      req1.emit('data', Buffer.from(validBody));
      req1.complete = true;
      req1.emit('end');
      await new Promise((r) => setTimeout(r, 0));
      expect(capturedSignal).toBeDefined();
      expect(capturedSignal!.aborted).toBe(false);

      const resWhileBusy = new MockRes();
      sayMw(
        new MockReq('POST', '/cabinet/say', {
          'content-type': 'application/json',
        }) as unknown as IncomingMessage,
        resWhileBusy as unknown as ServerResponse,
      );
      expect(resWhileBusy.statusCode).toBe(429);

      // Client disconnects before response finishes
      res1.emit('close');
      await new Promise((r) => setTimeout(r, 0));
      expect(capturedSignal!.aborted).toBe(true);

      // Subsequent request succeeds cleanly instead of staying 429
      resolveWork({ said: 'first', model: 'm' });
      await new Promise((r) => setTimeout(r, 0));
      expect(res1.endCalls).toBe(0);

      const req3 = new MockReq('POST', '/cabinet/say', { 'content-type': 'application/json' });
      const res3 = new MockRes();
      sayMw(req3 as unknown as IncomingMessage, res3 as unknown as ServerResponse);
      req3.emit('data', Buffer.from(validBody));
      req3.complete = true;
      req3.emit('end');
      await new Promise((r) => setTimeout(r, 0));
      expect(res3.statusCode).toBe(200);

      // Also verify createCabinetEndlessMiddleware releases lock on premature req 'close'
      const endlessMw = createCabinetEndlessMiddleware({
        minIntervalMs: 0,
        loadServer: async () => ({
          askSayFor: async () => ({}),
          askEndlessFor: async () => ({ request: { title: 't', code: 'x' } }),
        }),
      });
      const eReq1 = new MockReq('POST', '/cabinet/endless', { 'content-type': 'application/json' });
      endlessMw(eReq1 as unknown as IncomingMessage, new MockRes() as unknown as ServerResponse);
      eReq1.emit('close');

      const eReq2 = new MockReq('POST', '/cabinet/endless', { 'content-type': 'application/json' });
      const eRes2 = new MockRes();
      endlessMw(eReq2 as unknown as IncomingMessage, eRes2 as unknown as ServerResponse);
      eReq2.emit(
        'data',
        Buffer.from(
          JSON.stringify({
            view: {
              product: 'p',
              stack: 'sql',
              bandMin: 1,
              bandMax: 2,
              recent: [],
              weak: [],
              newLevel: true,
            },
          }),
        ),
      );
      eReq2.complete = true;
      eReq2.emit('end');
      await new Promise((r) => setTimeout(r, 0));
      expect(eRes2.statusCode).toBe(200);
    } finally {
      globalThis.fetch = origFetch;
    }
  });

  it('releases stalled pre-end POST bodies with 408 and returns explicit 502/504 status codes on loadServer() or upstream timeouts', async () => {
    vi.useFakeTimers();
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      // 1. Stalled pre-end POST body triggers 408 and releases busy lock cleanly
      const stallMw = createCabinetSayMiddleware({
        minIntervalMs: 0,
        bodyTimeoutMs: 25,
        loadServer: async () => ({
          askSayFor: async () => ({ call: { text: 'ok', lead: 'x' } }),
          askEndlessFor: async () => ({}),
        }),
      });

      const stallReq = new MockReq('POST', '/cabinet/say', { 'content-type': 'application/json' });
      const stallRes = new MockRes();
      stallMw(stallReq as unknown as IncomingMessage, stallRes as unknown as ServerResponse);
      await vi.advanceTimersByTimeAsync(30);
      expect(stallRes.statusCode).toBe(408);

      // Next request proceeds instead of staying locked in 429
      const okReq = new MockReq('POST', '/cabinet/say', { 'content-type': 'application/json' });
      const okRes = new MockRes();
      stallMw(okReq as unknown as IncomingMessage, okRes as unknown as ServerResponse);
      okReq.emit(
        'data',
        Buffer.from(
          JSON.stringify({
            view: {
              kind: 'menu',
              hp: 'mid',
              column: 'left',
              stick: 'still',
              motion: 'drifting',
              wave: 'inspect',
            },
          }),
        ),
      );
      okReq.complete = true;
      okReq.emit('end');
      await vi.advanceTimersByTimeAsync(0);
      expect(okRes.statusCode).toBe(200);

      // 2. loadServer() rejection sets 502 + logs error
      const failLoadMw = createCabinetSayMiddleware({
        minIntervalMs: 0,
        loadServer: () => Promise.reject(new Error('module missing')),
      });
      const failReq = new MockReq('POST', '/cabinet/say', { 'content-type': 'application/json' });
      const failRes = new MockRes();
      failLoadMw(failReq as unknown as IncomingMessage, failRes as unknown as ServerResponse);
      failReq.emit(
        'data',
        Buffer.from(
          JSON.stringify({
            view: {
              kind: 'menu',
              hp: 'mid',
              column: 'left',
              stick: 'still',
              motion: 'drifting',
              wave: 'inspect',
            },
          }),
        ),
      );
      failReq.complete = true;
      failReq.emit('end');
      await vi.advanceTimersByTimeAsync(0);
      expect(failRes.statusCode).toBe(502);
      expect(errSpy).toHaveBeenCalled();

      // 3. Backend timeout sets 504
      const hangMw = createCabinetSayMiddleware({
        minIntervalMs: 0,
        timeoutMs: 25,
        loadServer: async () => ({
          askSayFor: () => new Promise(() => undefined),
          askEndlessFor: async () => ({}),
        }),
      });
      const hangReq = new MockReq('POST', '/cabinet/say', { 'content-type': 'application/json' });
      const hangRes = new MockRes();
      hangMw(hangReq as unknown as IncomingMessage, hangRes as unknown as ServerResponse);
      hangReq.emit(
        'data',
        Buffer.from(
          JSON.stringify({
            view: {
              kind: 'menu',
              hp: 'mid',
              column: 'left',
              stick: 'still',
              motion: 'drifting',
              wave: 'inspect',
            },
          }),
        ),
      );
      hangReq.complete = true;
      hangReq.emit('end');
      await vi.advanceTimersByTimeAsync(30);
      expect(hangRes.statusCode).toBe(504);
    } finally {
      errSpy.mockRestore();
      vi.useRealTimers();
    }
  });

  it('blocks cross-site Origin, Sec-Fetch-Site, and non-loopback Host on dev proxy and cabinet seats (af1f2fd1)', () => {
    expect(
      isAllowedDevRequest(
        new MockReq('POST', '/voice/speak', {
          host: '127.0.0.1:5173',
          origin: 'http://127.0.0.1:5173',
          'sec-fetch-site': 'same-origin',
        }) as unknown as IncomingMessage,
      ),
    ).toBe(true);

    const blockedHeaders: Array<Record<string, string>> = [
      { host: '127.0.0.1:5173', 'sec-fetch-site': 'cross-site' },
      { host: '127.0.0.1:5173', origin: 'https://evil.example' },
      { host: '127.0.0.1:5173', origin: 'http://localhost:9999' },
      { host: 'rebound.evil.example:5173' },
    ];

    const allowMw = createDevAllowlistsMiddleware();
    const sayMw = createCabinetSayMiddleware({ minIntervalMs: 0 });
    const endlessMw = createCabinetEndlessMiddleware({ minIntervalMs: 0 });

    for (const headers of blockedHeaders) {
      expect(
        isAllowedDevRequest(
          new MockReq('POST', '/voice/speak', headers) as unknown as IncomingMessage,
        ),
      ).toBe(false);

      const proxyRes = new MockRes();
      let proxyNext = false;
      allowMw(
        new MockReq('POST', '/voice/speak', headers) as unknown as IncomingMessage,
        proxyRes as unknown as ServerResponse,
        () => {
          proxyNext = true;
        },
      );
      expect(proxyNext).toBe(false);
      expect(proxyRes.statusCode).toBe(403);

      const sayRes = new MockRes();
      sayMw(
        new MockReq('POST', '/cabinet/say', {
          'content-type': 'application/json',
          ...headers,
        }) as unknown as IncomingMessage,
        sayRes as unknown as ServerResponse,
      );
      expect(sayRes.statusCode).toBe(403);

      const endlessRes = new MockRes();
      endlessMw(
        new MockReq('POST', '/cabinet/endless', {
          'content-type': 'application/json',
          ...headers,
        }) as unknown as IncomingMessage,
        endlessRes as unknown as ServerResponse,
      );
      expect(endlessRes.statusCode).toBe(403);
    }
  });
});
