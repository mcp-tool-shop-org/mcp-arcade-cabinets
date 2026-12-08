import { mkdtemp, mkdir, realpath, rm, symlink, writeFile } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import os from 'node:os';
import path from 'node:path';

import fc from 'fast-check';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { allowed, pathOnly, restAfter, upstreamFor } from '../src/allow';
import { nodeMajor, parseCliArgs, safeBrowserUrl } from '../src/core';
import { resolveUnder, typeFor } from '../src/files';
import {
  checkSeatUrl,
  ownFetchSite,
  ownHost,
  ownOrigin,
  parseEndlessView,
  parseSeatView,
  parseStrings,
  serveFile,
} from '../src/serve';

const SEGMENT = fc
  .array(
    fc.constantFrom(
      'a',
      'b',
      '1',
      '.',
      '..',
      '-',
      '_',
      '/',
      '\\',
      ':',
      '\0',
      '%2e',
      '%2f',
      '%5c',
      '%00',
      '%zz',
      'C:',
      'E:',
    ),
    { minLength: 0, maxLength: 6 },
  )
  .map((chars) => chars.join(''));

const PATH_ARBITRARY = fc.oneof(
  fc.string({ maxLength: 80 }),
  fc.array(SEGMENT, { minLength: 0, maxLength: 8 }).map((parts) => `/${parts.join('')}`),
  fc
    .tuple(fc.integer({ min: 1, max: 10 }), fc.constantFrom('secret.txt', 'etc/passwd', '../x'))
    .map(([depth, tail]) => `/${'../'.repeat(depth)}${tail}`),
  fc
    .tuple(
      fc.integer({ min: 1, max: 6 }),
      fc.constantFrom('%2e%2e%2f', '..%2f', '..%5c', '%2e%2e/'),
    )
    .map(([depth, seg]) => `/${seg.repeat(depth)}secret.txt`),
);

describe('property-based fuzzing: launcher paths and parsers', () => {
  let tmpRoot: string;
  let playDir: string;
  let outsideSecret: string;
  let symlinkAttempted = false;
  let symlinkCreated = false;

  beforeAll(async () => {
    tmpRoot = await mkdtemp(path.join(os.tmpdir(), 'arcade-fuzz-'));
    playDir = path.join(tmpRoot, 'play');
    outsideSecret = path.join(tmpRoot, 'secret.txt');
    await mkdir(path.join(playDir, 'sprites'), { recursive: true });
    await mkdir(path.join(playDir, 'nested'), { recursive: true });
    await writeFile(path.join(playDir, 'index.html'), '<!doctype html><p>ok</p>', 'utf8');
    await writeFile(
      path.join(playDir, 'nested', 'index.html'),
      '<!doctype html><p>sub</p>',
      'utf8',
    );
    await writeFile(
      path.join(playDir, 'sprites', 'hero.png'),
      Buffer.from([0x89, 0x50, 0x4e, 0x47]),
    );
    await writeFile(outsideSecret, 'TOP_SECRET_OUTSIDE', 'utf8');

    try {
      symlinkAttempted = true;
      await symlink(outsideSecret, path.join(playDir, 'escape.txt'), 'file');
      symlinkCreated = true;
    } catch {
      symlinkCreated = false;
    }
  });

  afterAll(async () => {
    await rm(tmpRoot, { recursive: true, force: true });
  });

  it('resolveUnder never throws and never escapes root for arbitrary paths', () => {
    const base = path.resolve(playDir);
    const baseWithSep = base.endsWith(path.sep) ? base : `${base}${path.sep}`;
    fc.assert(
      fc.property(PATH_ARBITRARY, (urlPath) => {
        const resolved = resolveUnder(playDir, urlPath);
        if (resolved === null) return;
        expect(path.isAbsolute(resolved)).toBe(true);
        expect(resolved.includes('\0')).toBe(false);
        const rel = path.relative(base, resolved);
        expect(rel === '..' || rel.startsWith(`..${path.sep}`) || path.isAbsolute(rel)).toBe(false);
        expect(resolved === base || resolved.startsWith(baseWithSep)).toBe(true);
      }),
      { numRuns: 1000 },
    );
  });

  it('resolveUnder rejects Windows drive prefixes even when root is on the same drive', () => {
    fc.assert(
      fc.property(
        fc.constantFrom('a', 'c', 'C', 'e', 'E', 'z'),
        fc.constantFrom(':', ':/', ':secret', ':/Windows/win.ini'),
        (drive, suffix) => {
          expect(resolveUnder(playDir, `/${drive}${suffix}`)).toBeNull();
          expect(resolveUnder(playDir, `${drive}${suffix}`)).toBeNull();
        },
      ),
      { numRuns: 100 },
    );
  });

  it('serveFile blocks path traversal, null bytes, and outside symlink escapes', async () => {
    const canonicalPlay = await realpath(playDir);
    const canonicalWithSep = canonicalPlay.endsWith(path.sep)
      ? canonicalPlay
      : `${canonicalPlay}${path.sep}`;

    if (symlinkAttempted && symlinkCreated) {
      const headers = new Map<string, string>();
      let statusCode = 200;
      let body = '';
      const res = {
        get statusCode() {
          return statusCode;
        },
        set statusCode(code: number) {
          statusCode = code;
        },
        headersSent: false,
        setHeader(k: string, v: string) {
          headers.set(k.toLowerCase(), v);
        },
        end(chunk?: string) {
          body += String(chunk ?? '');
        },
      } as unknown as ServerResponse;
      await serveFile(
        { method: 'GET', headers: {} } as IncomingMessage,
        res,
        playDir,
        '/escape.txt',
        7777,
      );
      expect(statusCode).toBe(404);
      expect(body).not.toContain('TOP_SECRET_OUTSIDE');
    }

    await fc.assert(
      fc.asyncProperty(PATH_ARBITRARY, async (urlPath) => {
        const openedPaths: string[] = [];
        let statusCode = 200;
        let body = '';
        const res = {
          get statusCode() {
            return statusCode;
          },
          set statusCode(code: number) {
            statusCode = code;
          },
          headersSent: false,
          setHeader() {
            /* noop */
          },
          end(chunk?: string) {
            body += String(chunk ?? '');
          },
        } as unknown as ServerResponse;
        const fakeOpen = ((p: string) => {
          openedPaths.push(p);
          throw new Error('should not stream during mock');
        }) as unknown as typeof import('node:fs').createReadStream;

        await serveFile(
          { method: 'HEAD', headers: {} } as IncomingMessage,
          res,
          playDir,
          urlPath,
          7777,
          fakeOpen,
        );

        expect(openedPaths).toEqual([]);
        expect([200, 304, 404]).toContain(statusCode);
        expect(body).not.toContain('TOP_SECRET_OUTSIDE');
        if (statusCode === 200) {
          const candidate = resolveUnder(canonicalPlay, urlPath);
          expect(candidate).not.toBeNull();
          expect(candidate!.startsWith(canonicalWithSep) || candidate === canonicalPlay).toBe(true);
        }
      }),
      { numRuns: 250 },
    );
  });

  it('typeFor never throws on arbitrary filenames', () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 120 }), (file) => {
        const ct = typeFor(file);
        expect(typeof ct).toBe('string');
        expect(ct.length).toBeGreaterThan(0);
      }),
      { numRuns: 500 },
    );
  });

  it('parseSeatView, parseEndlessView, and parseStrings enforce strict bounds on arbitrary inputs', () => {
    fc.assert(
      fc.property(fc.anything(), (raw) => {
        const seat = parseSeatView(raw);
        if (seat !== null) {
          expect(['whisperer', 'menu', 'doorman', 'archivist']).toContain(seat.kind);
          expect(['high', 'mid', 'low']).toContain(seat.hp);
          expect(['left', 'center', 'right']).toContain(seat.column);
          expect(['still', 'left', 'right']).toContain(seat.stick);
          expect(['inspect', 'poison', 'rug', 'unlisted', 'breather']).toContain(seat.wave);
          expect(seat.motion.length).toBeLessThanOrEqual(80);
        }

        const endless = parseEndlessView(raw);
        if (endless !== null) {
          expect(endless.product.trim().length).toBeGreaterThan(0);
          expect(endless.product.length).toBeLessThanOrEqual(120);
          expect([
            'bash',
            'csharp',
            'java',
            'javascript',
            'python',
            'sql',
            'integration',
          ]).toContain(endless.stack);
          expect(Number.isInteger(endless.bandMin)).toBe(true);
          expect(Number.isInteger(endless.bandMax)).toBe(true);
          expect(endless.bandMin).toBeGreaterThanOrEqual(1);
          expect(endless.bandMax).toBeLessThanOrEqual(7);
          expect(endless.bandMax).toBeGreaterThanOrEqual(endless.bandMin);
          expect(endless.recent.length).toBeLessThanOrEqual(3);
          expect(endless.weak.length).toBeLessThanOrEqual(24);
          for (const w of endless.weak) expect(w.length).toBeLessThanOrEqual(2);
          expect(typeof endless.newLevel).toBe('boolean');
        }

        const strs = parseStrings(raw, 5, 10);
        expect(strs.length).toBeLessThanOrEqual(5);
        for (const s of strs) expect(s.length).toBeLessThanOrEqual(10);
      }),
      { numRuns: 500 },
    );
  });

  it('checkSeatUrl, ownHost, ownOrigin, and ownFetchSite remain safe under arbitrary inputs', () => {
    fc.assert(
      fc.property(
        fc.string({ maxLength: 100 }),
        fc.integer({ min: 1, max: 65_535 }),
        (raw, port) => {
          const err = checkSeatUrl('OLLAMA_URL', raw);
          if (err === null) {
            const parsed = new URL(raw);
            expect(['http:', 'https:']).toContain(parsed.protocol);
            expect(parsed.hostname.length).toBeGreaterThan(0);
            expect(parsed.username).toBe('');
            expect(parsed.password).toBe('');
            expect(parsed.search).toBe('');
            expect(parsed.hash).toBe('');
          }

          if (ownHost(raw, port)) {
            const lower = raw.trim().toLowerCase();
            expect(
              lower === `127.0.0.1:${port}` ||
                lower === `localhost:${port}` ||
                lower === `[::1]:${port}`,
            ).toBe(true);
          }

          if (ownOrigin(raw, port)) {
            expect(raw.trim().toLowerCase().startsWith('http://')).toBe(true);
          }

          if (ownFetchSite(raw)) {
            const normalized = raw.trim().toLowerCase();
            expect(normalized === 'same-origin' || normalized === 'none').toBe(true);
          }
        },
      ),
      { numRuns: 500 },
    );
  });

  it('allowlist routing helpers and CLI/browser parsers never throw and uphold invariants', () => {
    fc.assert(
      fc.property(
        fc.string({ maxLength: 120 }),
        fc.constantFrom('GET', 'POST', 'PUT', 'DELETE', 'HEAD', ''),
        (url, method) => {
          const p = pathOnly(url);
          expect(p.includes('?')).toBe(false);
          const rest = restAfter('/ollama', url);
          expect(rest.startsWith('/')).toBe(true);
          const up = upstreamFor(url);
          if (up !== null) {
            expect(['ollama', 'voice']).toContain(up);
            const ok = allowed(up, method, restAfter(`/${up}`, url));
            if (ok) {
              expect(['GET', 'POST']).toContain(method);
            }
          }
        },
      ),
      { numRuns: 500 },
    );

    fc.assert(
      fc.property(fc.array(fc.string({ maxLength: 32 }), { maxLength: 12 }), (argv) => {
        const parsed = parseCliArgs(argv, 7777);
        expect(['play', 'mcp', 'check', 'help', 'version']).toContain(parsed.mode);
        expect(Number.isInteger(parsed.port)).toBe(true);
        expect(parsed.port).toBeGreaterThanOrEqual(1);
        expect(parsed.port).toBeLessThanOrEqual(65_535);
      }),
      { numRuns: 500 },
    );

    fc.assert(
      fc.property(fc.string({ maxLength: 120 }), (raw) => {
        const safe = safeBrowserUrl(raw);
        if (safe !== null) {
          const parsed = new URL(safe);
          expect(['http:', 'https:']).toContain(parsed.protocol);
          expect(parsed.username).toBe('');
          expect(parsed.password).toBe('');
          expect(/[\s&|<>^%"'`;$\\()!]/.test(safe)).toBe(false);
        }
        const maj = nodeMajor(raw);
        if (maj !== null) {
          expect(Number.isInteger(maj)).toBe(true);
          expect(maj).toBeGreaterThanOrEqual(0);
        }
      }),
      { numRuns: 500 },
    );
  });
});
