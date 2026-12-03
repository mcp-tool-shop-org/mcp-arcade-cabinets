// Three-word hyphenated replay code over the 1,024-word dictionary (3 x 10 = 30 bits:
// 26-bit canonical seed + 2-bit difficulty tier + 2-bit xmur3 checksum).

import { DEFAULT_PATTERNS } from '../patterns';
import { xmur3Mix } from './rng';
import type { Tier } from './types';

export const COMPACT_SEED_MASK = 0x03ffffff;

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

export function parseCompactCode(
  raw: string,
  words: readonly string[] = DEFAULT_PATTERNS.words,
): ParsedCompactCode | null {
  if (typeof raw !== 'string' || !Array.isArray(words) || words.length !== 1024) return null;
  const trimmed = raw.trim().toLowerCase();
  if (trimmed === '') return null;
  const parts = trimmed.split(/[\s-]+/).filter((p) => p !== '');
  if (parts.length !== 3) return null;

  const i0 = words.indexOf(parts[0]!);
  const i1 = words.indexOf(parts[1]!);
  const i2 = words.indexOf(parts[2]!);
  if (i0 < 0 || i1 < 0 || i2 < 0) return null;

  const packed = (((i0 << 20) | (i1 << 10) | i2) >>> 0) & 0x3fffffff;
  const chk = packed & 3;
  const tier = ((packed >>> 2) & 3) as Tier;
  const seed = (packed >>> 4) & COMPACT_SEED_MASK;
  if (compactCodeChecksum(seed, tier) !== chk) return null;
  return { seed, tier };
}
