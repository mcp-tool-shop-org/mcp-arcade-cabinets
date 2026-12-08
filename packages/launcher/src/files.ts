// Resolving a browser path to a file in the shipped shell.
//
// The launcher serves a directory inside its own npm package, so the only
// way out of it is a crafted path. `resolveUnder` is the one place that
// turn happens, and it answers null rather than a path whenever the NAME
// would leave the root — through `..`, an absolute path, a backslash on
// Windows, or a percent-encoded form of any of those.
//
// The check is lexical and stops there: the served tree is assumed to be
// link-free. A symlink inside the shell that points outside the package
// resolves to a name under the root, so this function keeps it and the file
// is served. That is a decision, not an oversight — the served tree is
// written by `scripts/build.mjs` out of the repo's own build outputs, and
// npm tarballs do not carry symlinks — but it is why the comment says
// "name" and not "file".

import path from 'node:path';

/** Content types for what the shell actually ships. */
const TYPES = new Map<string, string>([
  ['.html', 'text/html; charset=utf-8'],
  ['.js', 'text/javascript; charset=utf-8'],
  ['.mjs', 'text/javascript; charset=utf-8'],
  ['.css', 'text/css; charset=utf-8'],
  ['.json', 'application/json; charset=utf-8'],
  ['.png', 'image/png'],
  ['.jpg', 'image/jpeg'],
  ['.jpeg', 'image/jpeg'],
  ['.gif', 'image/gif'],
  ['.svg', 'image/svg+xml'],
  ['.webp', 'image/webp'],
  ['.ico', 'image/x-icon'],
  ['.mp3', 'audio/mpeg'],
  ['.ogg', 'audio/ogg'],
  ['.wav', 'audio/wav'],
  ['.woff', 'font/woff'],
  ['.woff2', 'font/woff2'],
  ['.txt', 'text/plain; charset=utf-8'],
  ['.map', 'application/json; charset=utf-8'],
]);

/** The type for a file, or an octet-stream when we do not ship that kind. */
export function typeFor(file: string): string {
  return TYPES.get(path.extname(file).toLowerCase()) ?? 'application/octet-stream';
}

/**
 * The absolute path a request names inside `root`, or null when it names
 * anything else. `/` and any directory resolve to `index.html` under it.
 *
 * Decoding happens first, so `%2e%2e%2f` is judged as `../`. A path that
 * will not decode is refused rather than passed through raw.
 *
 * Lexical only: links are not resolved, so a link inside the tree that
 * points outside it is answered. See the note at the top of this file.
 */
export function resolveUnder(root: string, urlPath: string): string | null {
  let decoded: string;
  try {
    decoded = decodeURIComponent(urlPath);
  } catch {
    return null;
  }
  // A NUL truncates the name at the syscall; never let one reach it.
  if (decoded.includes('\0')) return null;
  // Vite writes forward slashes; a backslash here is only ever an attempt
  // to escape the root on Windows, where path.resolve treats it as one.
  if (decoded.includes('\\')) return null;
  const rel = decoded.replace(/^\/+/, '');
  // Reject Windows drive-letter prefixes (e.g. /C:/foo or /E:bar) before resolve.
  if (/^[A-Za-z]:/.test(rel)) return null;
  const base = path.resolve(root);
  const baseWithSep = base.endsWith(path.sep) ? base : `${base}${path.sep}`;
  const target = path.resolve(base, rel === '' ? 'index.html' : rel);
  const relFromBase = path.relative(base, target);
  const escapes =
    relFromBase === '..' || relFromBase.startsWith(`..${path.sep}`) || path.isAbsolute(relFromBase);
  const inside = !escapes && (target === base || target.startsWith(baseWithSep));
  if (!inside) return null;
  return target;
}
