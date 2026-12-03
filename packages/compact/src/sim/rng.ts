// Zero-float xmur3 hasher and integer mulberry32 PRNG.

export function xmur3HashString(str: string): number {
  let h = 1779033703 ^ str.length;
  for (let i = 0; i < str.length; i++) {
    h = Math.imul(h ^ str.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  h = Math.imul(h ^ (h >>> 16), 2246822507);
  h = Math.imul(h ^ (h >>> 13), 3266489909);
  return (h ^= h >>> 16) >>> 0;
}

export function xmur3Mix(h: number, word: number): number {
  let x = (h ^ (word | 0)) | 0;
  x = Math.imul(x ^ (x >>> 16), 2246822507);
  x = Math.imul(x ^ (x >>> 13), 3266489909);
  return (x ^ (x >>> 16)) >>> 0;
}

export function nextUint32(rngHolder: { rngState: number }): number {
  const next = (rngHolder.rngState + 0x6d2b79f5) | 0;
  rngHolder.rngState = next >>> 0;
  let t = Math.imul(next ^ (next >>> 15), 1 | next);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return (t ^ (t >>> 14)) >>> 0;
}

/**
 * Unbiased integer draw in [0, bound) using bitmask rejection sampling via
 * Math.clz32 — zero division, zero floating-point operations.
 */
export function nextInt(rngHolder: { rngState: number }, bound: number): number {
  if (bound <= 1) return 0;
  const mask = 0xffffffff >>> Math.clz32(bound - 1);
  for (;;) {
    const r = nextUint32(rngHolder) & mask;
    if (r < bound) return r;
  }
}

export function shuffleInPlace<T>(arr: T[], rngHolder: { rngState: number }): T[] {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = nextInt(rngHolder, i + 1);
    const tmp = arr[i]!;
    arr[i] = arr[j]!;
    arr[j] = tmp;
  }
  return arr;
}
