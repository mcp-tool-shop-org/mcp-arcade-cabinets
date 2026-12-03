// Three-word hyphenated replay code over the 1,024-word dictionary (3 x 10 = 30 bits:
// 26-bit canonical seed + 2-bit difficulty tier + 2-bit xmur3 checksum).

import { DEFAULT_PATTERNS } from '../patterns';
import { xmur3Mix } from './rng';
import type { Tier } from './types';

export const COMPACT_SEED_MASK = 0x03ffffff;
const COMPACT_CODE_SEP_RE = /[\s_\-\u2013\u2014]+/;

export interface ParsedCompactCode {
  seed: number;
  tier: Tier;
}

export function normalizeCompactSeed(seed: number): number {
  return (seed >>> 0) & COMPACT_SEED_MASK;
}

export function compactCodeChecksum(seed26: number, tier: Tier): number {
  const mixed = xmur3Mix(0x517cc1b7, ((seed26 & COMPACT_SEED_MASK) << 2) | (tier & 3));
  return ((mixed ^ (mixed >>> 4) ^ (mixed >>> 10)) & 3) >>> 0;
}

export function encodeCompactCode(
  seed: number,
  tier: Tier = 0,
  words: readonly string[] = DEFAULT_PATTERNS.words,
): string {
  if (!Array.isArray(words) || words.length !== 1024) {
    throw new RangeError(
      `compact words dictionary must contain 1024 entries (got ${Array.isArray(words) ? words.length : typeof words})`,
    );
  }
  const s = normalizeCompactSeed(seed);
  const t = (tier & 3) as Tier;
  const chk = compactCodeChecksum(s, t);
  const packed = (((s << 4) | (t << 2) | chk) >>> 0) & 0x3fffffff;
  const i0 = (packed >>> 20) & 0x3ff;
  const i1 = (packed >>> 10) & 0x3ff;
  const i2 = packed & 0x3ff;
  return `${words[i0]!}-${words[i1]!}-${words[i2]!}`;
}

function inspectCompactCode(
  raw: string,
  words: readonly string[] = DEFAULT_PATTERNS.words,
): { ok: true; parsed: ParsedCompactCode } | { ok: false; reason: string } {
  if (!Array.isArray(words) || words.length !== 1024) {
    return { ok: false, reason: 'compact words dictionary must contain 1024 entries' };
  }
  if (typeof raw !== 'string') {
    return {
      ok: false,
      reason: `expected a 3-word hyphenated replay code (got ${typeof raw})`,
    };
  }
  const trimmed = raw.trim().toLowerCase();
  if (trimmed === '') {
    return {
      ok: false,
      reason: `expected a 3-word hyphenated replay code (got ${JSON.stringify(raw)})`,
    };
  }
  const parts = trimmed.split(COMPACT_CODE_SEP_RE).filter((p) => p !== '');
  if (parts.length !== 3) {
    return {
      ok: false,
      reason: `expected 3 words separated by hyphens (got ${parts.length} in ${JSON.stringify(raw)})`,
    };
  }

  const indices = [
    words.indexOf(parts[0]!),
    words.indexOf(parts[1]!),
    words.indexOf(parts[2]!),
  ] as const;
  const unknown = parts.filter((_, idx) => indices[idx]! < 0);
  if (unknown.length > 0) {
    return {
      ok: false,
      reason: `unrecognized dictionary word(s): ${unknown.map((w) => JSON.stringify(w)).join(', ')}`,
    };
  }

  const packed = (((indices[0] << 20) | (indices[1] << 10) | indices[2]) >>> 0) & 0x3fffffff;
  const chk = packed & 3;
  const tier = ((packed >>> 2) & 3) as Tier;
  const seed = (packed >>> 4) & COMPACT_SEED_MASK;
  if (compactCodeChecksum(seed, tier) !== chk) {
    return {
      ok: false,
      reason: `checksum mismatch in ${JSON.stringify(raw)} — verify word order and spelling`,
    };
  }
  return { ok: true, parsed: { seed, tier } };
}

export function diagnoseCompactCode(
  raw: string,
  words: readonly string[] = DEFAULT_PATTERNS.words,
): string | null {
  const res = inspectCompactCode(raw, words);
  return res.ok ? null : res.reason;
}

export function parseCompactCode(
  raw: string,
  words: readonly string[] = DEFAULT_PATTERNS.words,
): ParsedCompactCode | null {
  const res = inspectCompactCode(raw, words);
  return res.ok ? res.parsed : null;
}
