// Lay a published package out — one cabinet per package.
//
// `--cabinet ghost` writes `packages/launcher/dist` (`@mcptoolshop/ghost-on-the-menu`);
// `--cabinet vibe` writes `packages/launcher-vibe-typer/dist` (`@mcptoolshop/vibe-typer`).
// Both declare no runtime dependencies on purpose: everything they need is
// bundled or copied in here, so the packages ship and `tape-core`,
// `ghost-on-the-menu`, `vibe-typer`, `cabinet-server` and `cabinets` all stay
// private. That is the whole reason this file exists instead of a
// `dependencies` block.
//
// `0.9.0` shipped both cabinets inside the package named for one of them,
// which made the name wrong. The split is the fix: the shell is built once
// per cabinet with `VITE_CABINET`, which drops the other cabinet's code from
// the bundle, and this script leaves the other cabinet's public files out of
// the copy. The marker gate below then proves both halves happened — the
// needles that must be there, and the one that must not.
//
// Standards compliance (workflow-standards, the six):
//   PIN_PER_STEP 2 — every input is a path in this file and the bundler is
//     pinned by the lockfile; the same tree produces the same dist.
//   ANDON_AUTHORITY 3 — a missing input halts with the command that makes
//     it, `verifyLayout` re-checks the result before anyone can pack, and
//     the marker gate halts on a shell built for the wrong cabinet rather
//     than shipping it under the wrong name.
//   NAMED_COMPENSATORS — n/a here: this writes only inside the package's
//     `dist/` (which it clears first) and its `LICENSE`. The irreversible
//     step is `npm publish`; its compensators are in `docs/npm-launcher.md`
//     and, for the second package, in `docs/vibe-typer.slice3.md`.
//   DECOMPOSE_BY_SECRETS 3 — the reason there are two packages and not one:
//     what a player of one cabinet needs is copied together, and what only
//     the other cabinet needs is not copied at all.
//   UNCERTAINTY_GATED_HUMANS — skip: no human checkpoint in a build step.
//   EXTERNAL_VERIFIER 1 — CI runs the published bins, which is a different
//     process than the one that built them, but not a different family.

import { realpathSync } from 'node:fs';
import { cp, mkdir, readdir, readFile, rm, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { build } from 'esbuild';

const here = path.dirname(fileURLToPath(import.meta.url));
const launcher = path.resolve(here, '..');
const repo = path.resolve(launcher, '..', '..');

const SHELL = path.join(repo, 'apps', 'cabinets', 'dist');
const SERVER_BUNDLE = path.join(repo, 'packages', 'cabinet-server', 'dist', 'index.js');
/**
 * The stdio cabinet server each package's `--mcp` hands stdio to, one per
 * cabinet. Two entries, not one with a flag: the two cabinets' servers
 * change on different clocks, and a flag would put the shooter's sim, its
 * tape menu and its voice probe inside the typing cabinet's package.
 */
const STDIO_BUNDLES = {
  ghost: path.join(repo, 'packages', 'cabinet-server', 'dist', 'server.js'),
  vibe: path.join(repo, 'packages', 'cabinet-server', 'dist', 'server-vibe.js'),
};
const TAPES = path.join(repo, 'fixtures', 'tapes');

/**
 * Vite's own build output, which is not a public directory and belongs to
 * both cabinets. Everything else at the top of `play/` is a public folder and
 * has to belong to one cabinet or the other.
 */
const SHELL_DIRS = ['assets'];

/**
 * How to tell which cabinet's stdio server a `dist/cabinet-stdio.js` is.
 *
 * Not a tool name, though that is the obvious choice: both servers bundle
 * both contracts (`tools.json` and `tools.vibe.json` are imported by
 * `contract.ts`), so `fire` and `product` are in both bundles and neither
 * discriminates. Measured on the built bundles, 2026-09-16. What is in
 * exactly one of them is the name each server answers `initialize` with,
 * which is also the thing that would be wrong if the mapping crossed over.
 */
const STDIO_MARKS = {
  ghost: ['"ghost-on-the-menu"', 'the name the shooter answers initialize with'],
  vibe: ['"vibe-typer"', 'the name the typing cabinet answers initialize with'],
};

/**
 * The typing cabinet's recorded beds, one a corpus stack. This is the same
 * list as `VIBE_TRACK_KEYS` in `apps/cabinets/src/typer-audio.ts`, spelled
 * again because a pack script is plain node and may not import the shell's
 * TypeScript; `apps/cabinets/test/typer-audio.test.ts` fails the build if the
 * two ever disagree.
 *
 * It is here as a per-file requirement rather than a directory one because a
 * missing bed is silent by design — the procedural bed simply keeps the bar,
 * and the player hears a cabinet that works. That is the right behavior at
 * run time and the wrong one at pack time, where the only sign of a bed left
 * out of the tarball would be a stack that quietly never plays its music.
 */
export const VIBE_TRACK_KEYS = [
  'bash',
  'csharp',
  'java',
  'javascript',
  'python',
  'sql',
  'integration',
];

/**
 * The shooter's recorded beds, the same list as `TRACK_KEYS` in
 * `packages/ghost-on-the-menu/src/audio.ts`, spelled again for the same reason
 * as the Vibe list above and checked the same way. It was a directory-only
 * requirement until the music pass made each bed a two-minute piece: at 38
 * seconds a missing bed cost the player a loop, and at two minutes it costs
 * them the piece the Director asked for, so the tarball now names all seven.
 * `apps/cabinets/test/bed-length.test.ts` fails the build if the two lists
 * ever disagree, and `packages/launcher/test/pack-gate.test.ts` watches the
 * halt go red with one of them left out.
 */
export const GHOST_TRACK_KEYS = [
  'inspect',
  'poison',
  'rug',
  'unlisted',
  'breather',
  'whisperer',
  'doorman',
];

/**
 * The least a recorded bed may weigh in a tarball, in bytes.
 *
 * Presence is not enough. Every installed bed is a 110-128 s piece at MP3
 * 128k and the lightest of the fifteen is 1.69 MB, so a file under a megabyte
 * is not a bed: it is a truncated copy, a placeholder, or a copy that a
 * partial write left short. At run time that is silent by design — the
 * chiptune or the procedural bar simply keeps the round — which is exactly why
 * it has to halt here, before a tarball that cannot be unpublished after 72
 * hours. The floor sits well under the lightest real bed so a re-master can
 * move without a test moving with it, and well over anything truncated.
 * Duration is not checked here: a pack script is plain node with no decoder,
 * and `apps/cabinets/test/bed-length.test.ts` walks the mp3 frames of every
 * installed bed and holds the 110-130 s window.
 */
export const BED_MIN_BYTES = 1024 * 1024;

/**
 * What each cabinet's package carries, and how to tell from the built shell
 * that it is the right one.
 *
 * `needles` are strings that must be in the play bundle. They do two jobs at
 * once: a Pages `vite build` (PROD, no `VITE_LOCAL_SEATS`) drops the local
 * seat chrome and its mount mark, so a missing mark means the shell was
 * built for Pages and the player would get no daemon; and a shell built for
 * the other cabinet has none of these either.
 *
 * `absent` is the other half, and it is the one the split added. A string
 * that only the other cabinet's code carries must NOT be in this bundle: if
 * it is, `VITE_CABINET` did not take and the package named for one cabinet
 * is about to ship two.
 */
const CABINETS = {
  ghost: {
    pkgDir: path.join(repo, 'packages', 'launcher'),
    name: '@mcptoolshop/ghost-on-the-menu',
    /** The stdio cabinet server (`--mcp`): `fire`, `say`, `speak`, `sfx`, `view`, `tapes`. */
    stdio: 'ghost',
    public: ['sprites', 'tracks'],
    /** One recorded bed a wave and a boss, checked by name. */
    files: GHOST_TRACK_KEYS.map((key) => path.join('play', 'tracks', `${key}.mp3`)),
    needles: [
      ['data-local-seats', 'the seats mount mark'],
      ['/ollama/api/tags', 'the daemon probe'],
      ['/ollama/api/generate', 'the next-verb seat'],
      ['Ollama bosses', 'the Ollama checkbox'],
    ],
    absent: [
      ['data-vibe-seat', "the typing cabinet's seat mount mark"],
      ['/cabinet/endless', "the typing cabinet's endless seat"],
      ['data-vibe-voice', "the typing cabinet's voice mount mark"],
      ['compact.prefs', "COMPACT!'s prefs key"],
      ['COMPACT!', "COMPACT!'s title"],
    ],
  },
  vibe: {
    pkgDir: path.join(repo, 'packages', 'launcher-vibe-typer'),
    name: '@mcptoolshop/vibe-typer',
    /** Its own four levers since slice 4: `view`, `product`, `ask`, `react`. */
    stdio: 'vibe',
    public: ['keys', 'vibe'],
    /** One recorded bed a stack, checked by name (see VIBE_TRACK_KEYS above). */
    files: VIBE_TRACK_KEYS.map((key) => path.join('play', 'vibe', 'tracks', `${key}.mp3`)),
    needles: [
      ['data-vibe-seat', 'the endless seat mount mark'],
      ['/cabinet/endless', 'the endless seat'],
      ['/ollama/api/tags', 'the daemon probe'],
      // Since slice 4C this package stands a `/voice` proxy. A shell built
      // without the voice chrome would leave that proxy with no caller, and
      // the player would get a cabinet whose user never speaks with no sign
      // that anything is missing — so the mark is checked like the seat's.
      ['data-vibe-voice', 'the voice mount mark'],
    ],
    absent: [
      ['Ollama bosses', "the shooter's Ollama checkbox"],
      ['data-local-seats', "the shooter's seats mount mark"],
      ['/ollama/api/generate', "the shooter's next-verb seat"],
      ['compact.prefs', "COMPACT!'s prefs key"],
      ['COMPACT!', "COMPACT!'s title"],
    ],
  },
};

/**
 * Every public directory some cabinet claims, derived from the table above
 * rather than kept by hand beside it. The copy filter and the stray gate are
 * both built from this, so a hand-kept list that fell behind the table would
 * have meant a folder neither dropped from the other cabinet's package nor
 * reported by `checkDist` — shipped in both tarballs, silently. What is in
 * the built shell and in nobody's list is caught in `checkDist`.
 */
const PUBLIC_DIRS = [...new Set(Object.values(CABINETS).flatMap((spec) => spec.public))];

/**
 * A path in a halt line, in one separator. `path.join` and `path.relative`
 * answer with backslashes on Windows, and the lines they went into spelled
 * the rest of the path with forward slashes -- so one halt carried two
 * separators in one path, and the tests that read those lines had to build
 * the same mixture to match.
 */
function slashes(rel) {
  return rel.split(path.sep).join('/');
}

/** The same, named from the package root the reader is looking at. */
function inDist(rel) {
  return `dist/${slashes(rel)}`;
}

/** Write the lines and stop. Exported so a wrapper package halts the same way. */
export function halt(lines) {
  for (const line of lines) process.stderr.write(`${line}\n`);
  process.exit(1);
}

/** A file's size in bytes, or null when it is not there. */
async function weigh(target) {
  try {
    return (await stat(target)).size;
  } catch {
    return null;
  }
}

async function present(target) {
  try {
    await stat(target);
    return true;
  } catch {
    return false;
  }
}

/**
 * Every cabinet a package can be built for, read off the table rather than
 * spelled again beside it. `packages/launcher/test/pack-gate.test.ts` drives
 * its loops off this, so a third cabinet package is a missing Record key the
 * compiler names rather than a spec that silently goes untested.
 */
export const CABINET_NAMES = Object.keys(CABINETS);

/**
 * The value after a flag that takes one, or null when the flag was given
 * nothing. `--out` with nothing after it used to mean the cabinet's own
 * package directory — the branch took `undefined`, and the `out === undefined`
 * check downstream read as "no --out was given" — so an operator who meant
 * somewhere else got `packages/launcher/dist` rewritten, after the `rm -rf`
 * of it. The same slot swallowed a following flag, so `--out --check` took
 * '--check' for a directory name.
 */
function valueAfter(argv, i) {
  const value = argv[i + 1];
  if (value === undefined || value.startsWith('--')) return null;
  return value;
}

/** The arguments, or a halt naming what was wrong with them. */
export function parsePackArgs(argv) {
  let cabinet = 'ghost';
  let out;
  let check = false;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--cabinet') {
      const value = valueAfter(argv, i);
      if (value === null) return { bad: `--cabinet wants ${CABINET_NAMES.join(' or ')}` };
      cabinet = value;
      i += 1;
    } else if (arg === '--out') {
      const value = valueAfter(argv, i);
      if (value === null) return { bad: '--out wants a directory' };
      out = value;
      i += 1;
    } else if (arg === '--check') {
      check = true;
    } else {
      return { bad: `unknown argument ${arg}` };
    }
  }
  if (!Object.prototype.hasOwnProperty.call(CABINETS, cabinet)) {
    return { bad: `--cabinet wants ${CABINET_NAMES.join(' or ')}, got ${cabinet}` };
  }
  return { cabinet, check, ...(out === undefined ? {} : { out }) };
}

/** Where a cabinet's package, and its `dist`, live. */
function placeOf(cabinet, out) {
  const spec = CABINETS[cabinet];
  if (!spec) halt([`launcher: no cabinet named ${cabinet}`]);
  const pkg = out ? path.resolve(repo, out) : spec.pkgDir;
  return { spec, pkg, dist: path.join(pkg, 'dist') };
}

/** What must exist in `dist` for the package to work at all. */
function layoutOf(spec) {
  return [
    'cli.js',
    'cabinet-server.js',
    'cabinet-stdio.js',
    path.join('play', 'index.html'),
    // Vite's output, and the directory the marker gate reads. Named here so
    // that a shell copied without it is a halt that says which directory is
    // missing, rather than an ENOENT out of the readdir further down.
    path.join('play', 'assets'),
    'tapes',
    ...spec.public.map((dir) => path.join('play', dir)),
    ...(spec.files ?? []),
  ];
}

/**
 * The gate, over a `dist` that is already written. It is separate from
 * `pack` because it is what `prepack` runs.
 *
 * `prepack` used to be `pack`, and with one package that was right. With
 * two it is a trap: `pnpm build:launcher` packs Ghost and then Vibe, so the
 * built shell on disk afterwards is whichever cabinet went last, and a
 * `prepack` that rebuilt from it would quietly reassemble the OTHER
 * package out of the wrong shell — at `npm publish` time, which is the one
 * moment nothing may be quietly reassembled. Checking instead of rebuilding
 * keeps the andon (a stale, incomplete or wrong-cabinet dist still halts
 * before the irreversible step) and takes the trap away.
 */
export async function checkDist({ cabinet, out }) {
  const { spec, dist } = placeOf(cabinet, out);

  const absentFiles = [];
  for (const rel of layoutOf(spec)) {
    if (!(await present(path.join(dist, rel)))) absentFiles.push(rel);
  }
  if (absentFiles.length > 0) {
    halt([
      `launcher: ${spec.name}'s dist is incomplete`,
      ...absentFiles.map((rel) => `- expected: ${inDist(rel)}`),
      '',
      'next: pnpm build:launcher (from the repo root)',
    ]);
  }
  // Present, and a bed rather than a stub of one.
  const thin = [];
  for (const rel of spec.files ?? []) {
    const size = await weigh(path.join(dist, rel));
    if (size !== null && size < BED_MIN_BYTES) thin.push([rel, size]);
  }
  if (thin.length > 0) {
    halt([
      `launcher: ${spec.name} is carrying a bed that is not a bed`,
      ...thin.map(
        ([rel, size]) =>
          `- too small: ${inDist(rel)} is ${(size / 1024).toFixed(1)} KB, under the ${(
            BED_MIN_BYTES / 1024
          ).toFixed(0)} KB a recorded bed weighs`,
      ),
      '',
      'next: pnpm build:launcher (from the repo root), and check the file in',
      '      apps/cabinets/public against apps/cabinets/test/bed-length.test.ts',
    ]);
  }
  const strays = [];
  for (const rel of PUBLIC_DIRS.filter((dir) => !spec.public.includes(dir)).map((dir) =>
    path.join('play', dir),
  )) {
    if (await present(path.join(dist, rel))) strays.push(rel);
  }
  if (strays.length > 0) {
    halt([
      `launcher: ${spec.name} is carrying the other cabinet's files`,
      ...strays.map((rel) => `- should not be here: ${inDist(rel)}`),
      '',
      'next: check the public split in packages/launcher/scripts/build.mjs',
    ]);
  }

  // The split above is a denylist of the folders we already know about. This
  // is the other question: what is in the built shell that nobody has claimed?
  // A directory added to apps/cabinets/public and to neither cabinet's list
  // would otherwise be dropped from no package and reported by nothing, and
  // would ship in both tarballs. Halting here makes a new asset folder a
  // decision instead.
  const claimed = new Set([...PUBLIC_DIRS, ...SHELL_DIRS]);
  const unknown = (await readdir(path.join(dist, 'play'), { withFileTypes: true }))
    .filter((entry) => entry.isDirectory() && !claimed.has(entry.name))
    .map((entry) => entry.name);
  if (unknown.length > 0) {
    halt([
      `launcher: the shell has a public directory no cabinet claims`,
      ...unknown.map((name) => `- unclaimed: ${inDist(`play/${name}`)}`),
      '',
      'next: add it to one cabinet (or both) in the CABINETS table in',
      '      packages/launcher/scripts/build.mjs, so the split decides where',
      '      it ships instead of it shipping in every tarball',
    ]);
  }

  const tapeFiles = (await readdir(path.join(dist, 'tapes'))).filter((n) =>
    n.endsWith('.tape.json'),
  );
  if (tapeFiles.length === 0) {
    halt([
      `launcher: ${spec.name}'s dist/tapes has no .tape.json files`,
      '- expected: at least one *.tape.json in dist/tapes',
      '',
      'next: check fixtures/tapes and pnpm build:launcher',
    ]);
  }

  const serverExport = spec.stdio === 'ghost' ? 'askSayFor' : 'askEndlessFor';
  let serverMod;
  try {
    serverMod = await import(pathToFileURL(path.join(dist, 'cabinet-server.js')).href);
  } catch (err) {
    halt([
      `launcher: ${spec.name}'s cabinet-server.js could not be loaded`,
      `- error: ${err instanceof Error ? err.message : String(err)}`,
      '',
      'next: pnpm -F @mcp-arcade-cabinets/cabinet-server build, then pnpm build:launcher',
    ]);
  }
  if (!serverMod || typeof serverMod[serverExport] !== 'function') {
    halt([
      `launcher: ${spec.name}'s cabinet-server.js is missing ${serverExport}`,
      `- expected: exported function ${serverExport} in ${inDist('cabinet-server.js')}`,
      '',
      'next: pnpm -F @mcp-arcade-cabinets/cabinet-server build, then pnpm build:launcher',
    ]);
  }

  // Which cabinet's `--mcp` this package actually carries. The layout check
  // above only asks whether cabinet-stdio.js is there; nothing asked whose it
  // was, so a crossed STDIO_BUNDLES mapping (or a cabinet-server build that
  // wrote the wrong file) would pass prepack and publish the other cabinet's
  // server under this name — the exact failure the 0.9.0 split was made to
  // prevent, on the half of the package the marker gate never looked at.
  const stdioJs = await readFile(path.join(dist, 'cabinet-stdio.js'), 'utf8');
  const [mark, whatMark] = STDIO_MARKS[spec.stdio];
  if (!stdioJs.includes(mark)) {
    halt([
      `launcher: ${spec.name}'s --mcp server is not the ${spec.stdio} one`,
      `- expected: ${whatMark}`,
      '',
      'next: pnpm -F @mcp-arcade-cabinets/cabinet-server build, then',
      '      pnpm build:launcher; and check STDIO_BUNDLES in this file',
    ]);
  }
  for (const [other, [otherMark, whatOther]] of Object.entries(STDIO_MARKS)) {
    if (other === spec.stdio || !stdioJs.includes(otherMark)) continue;
    halt([
      `launcher: ${spec.name}'s --mcp server is the ${other} cabinet's`,
      `- in the bundle: ${whatOther}`,
      '',
      'next: check STDIO_BUNDLES in packages/launcher/scripts/build.mjs and',
      '      the cabinet-server build that writes server.js and server-vibe.js',
    ]);
  }

  // The reason these packages exist: one cabinet each, with local seats.
  const assets = path.join(dist, 'play', 'assets');
  const names = (await readdir(assets)).filter((n) => n.endsWith('.js'));
  let playJs = '';
  for (const n of names) playJs += await readFile(path.join(assets, n), 'utf8');
  const stripped = spec.needles.filter(([needle]) => !playJs.includes(needle));
  if (stripped.length > 0) {
    halt([
      `launcher: the play shell is not a ${cabinet} launcher shell`,
      ...stripped.map(([, what]) => `- expected: ${what}`),
      '',
      `next: cross-env VITE_LOCAL_SEATS=true VITE_CABINET=${cabinet} \\`,
      '        pnpm -F @mcp-arcade-cabinets/cabinets build',
      '      then pnpm build:launcher',
    ]);
  }
  const leftover = spec.absent.filter(([needle]) => playJs.includes(needle));
  if (leftover.length > 0) {
    halt([
      `launcher: ${spec.name} is carrying the other cabinet`,
      ...leftover.map(([, what]) => `- still in the bundle: ${what}`),
      '',
      `next: the shell was built without VITE_CABINET=${cabinet}; rebuild it`,
      '      with pnpm build:launcher, and check the define in',
      '      apps/cabinets/vite.config.ts',
    ]);
  }
  return spec;
}

/**
 * Build one package. `cabinet` picks what it carries; `out` is the package
 * directory to write into, and defaults to that cabinet's own.
 */
export async function pack({ cabinet, out }) {
  const { spec, pkg, dist } = placeOf(cabinet, out);

  /** Copied in verbatim: source on disk, name inside `dist`, how to make it. */
  const inputs = [
    {
      from: SHELL,
      to: path.join(dist, 'play'),
      what: 'the shell',
      next: `cross-env VITE_LOCAL_SEATS=true VITE_CABINET=${cabinet} pnpm -F @mcp-arcade-cabinets/cabinets build`,
    },
    {
      from: SERVER_BUNDLE,
      to: path.join(dist, 'cabinet-server.js'),
      what:
        spec.stdio === 'ghost'
          ? 'the cabinet-server bundle (the say seat)'
          : 'the cabinet-server bundle (the endless seat)',
      next: 'pnpm -F @mcp-arcade-cabinets/cabinet-server build',
    },
    {
      from: STDIO_BUNDLES[spec.stdio],
      to: path.join(dist, 'cabinet-stdio.js'),
      what: `the stdio cabinet server (--mcp), ${spec.stdio}`,
      next: 'pnpm -F @mcp-arcade-cabinets/cabinet-server build',
    },
    {
      from: TAPES,
      to: path.join(dist, 'tapes'),
      what: 'the tapes',
      next: 'nothing to build; fixtures/tapes is tracked',
    },
  ];

  const missing = [];
  for (const input of inputs) {
    if (!(await present(input.from))) missing.push(input);
  }
  if (missing.length > 0) {
    halt([
      `launcher: inputs missing for ${spec.name}, nothing was written`,
      ...missing.map((m) => `- expected: ${slashes(path.relative(repo, m.from))} (${m.what})`),
      '',
      'next: pnpm build:launcher (from the repo root), or individually:',
      ...[...new Set(missing.map((m) => `  ${m.next}`))],
    ]);
  }

  await rm(dist, { recursive: true, force: true });
  await mkdir(dist, { recursive: true });

  await build({
    entryPoints: [path.join(pkg, 'src', 'cli.ts')],
    bundle: true,
    platform: 'node',
    target: 'node22',
    format: 'esm',
    outfile: path.join(dist, 'cli.js'),
    banner: { js: '#!/usr/bin/env node' },
    logLevel: 'warning',
  });

  for (const input of inputs) {
    if (input.from === SHELL) {
      // The public split. Vite copies `public/` whole, so both cabinets'
      // assets are in the built shell; this is where the package named for
      // one cabinet stops carrying the other one's five keyboard sets, or
      // its five megabytes of beds.
      const drop = new Set(PUBLIC_DIRS.filter((dir) => !spec.public.includes(dir)));
      await cp(input.from, input.to, {
        recursive: true,
        filter: (src) => {
          const rel = path.relative(input.from, src);
          if (rel === '') return true;
          return !drop.has(rel.split(path.sep)[0]);
        },
      });
      continue;
    }
    await cp(input.from, input.to, { recursive: true });
  }

  // The license travels with the package rather than being remembered by
  // hand. Copying it here is also how the two packages cannot drift from
  // the repo's own.
  await cp(path.join(repo, 'LICENSE'), path.join(pkg, 'LICENSE'));

  // The same gate `prepack` runs, so a bad pack is caught where it was made
  // and not two commands later.
  await checkDist({ cabinet, ...(out === undefined ? {} : { out }) });

  // stderr, not stdout: this runs under `npm pack --json`, which
  // parses npm's stdout. A friendly line there is a JSON syntax error for
  // anything that packs this package in a pipeline.
  process.stderr.write(`launcher: ${spec.name} dist ready at ${path.relative(repo, dist)}\n`);
}

function realOrResolved(target) {
  try {
    return realpathSync(target);
  } catch {
    return path.resolve(target);
  }
}

const invoked = process.argv[1] ? realOrResolved(process.argv[1]) : '';
if (invoked === realOrResolved(fileURLToPath(import.meta.url))) {
  const args = parsePackArgs(process.argv.slice(2));
  if (args.bad) {
    halt([
      `launcher: ${args.bad}`,
      '',
      'usage: node scripts/build.mjs [--cabinet ghost|vibe] [--out <package dir>] [--check]',
      '  --check  gate the dist that is already there; do not rebuild it',
    ]);
  }
  const { check, ...where } = args;
  const run = check ? checkDist(where) : pack(where);
  await run
    .then((spec) => {
      if (check) {
        process.stderr.write(`launcher: ${spec.name} dist checks out\n`);
      }
    })
    .catch((err) => {
      // The same `next:` the vibe wrapper's identical catch carries. This
      // runs from `prepack`, i.e. during `npm publish`: an unexpected failure
      // here used to print a raw errno with an absolute path in it and
      // nothing to do about it. The fix was applied to the copy and not back
      // to the original, so the two entry points halted in two shapes.
      halt([
        `launcher: ${err instanceof Error ? err.message : String(err)}`,
        '',
        'next: pnpm build:launcher (from the repo root)',
      ]);
    });
}
