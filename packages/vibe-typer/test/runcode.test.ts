import { describe, expect, it } from 'vitest';

import {
  britishHit,
  explainRunCode,
  mintRunCode,
  parseRunCode,
  type RunCodeFailureReason,
} from '../src/index';

const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

function forgeCheck(prefix16: string): string {
  for (const ch of ALPHABET) {
    const res = explainRunCode(prefix16 + ch);
    if (res.ok || res.reason === 'unsupported-version' || res.reason === 'bad-stack') {
      return prefix16 + ch;
    }
  }
  throw new Error(`could not find valid checksum for ${prefix16}`);
}

describe('explainRunCode diagnostics', () => {
  it('returns ok with decoded fields for valid v2 codes and forgiven typing', () => {
    const minted = mintRunCode({
      seed: 42,
      tier: 1,
      endless: false,
      stack: 'python',
      levelIndex: 5,
      weak: 123,
      corpus: 456,
    });
    const exact = explainRunCode(minted);
    expect(exact).toEqual({
      ok: true,
      code: {
        seed: 42,
        tier: 1,
        endless: false,
        stack: 'python',
        levelIndex: 5,
        weak: 123,
        corpus: 456,
      },
    });
    expect(parseRunCode(minted)).toEqual(exact.ok ? exact.code : null);

    const loose = minted
      .toLowerCase()
      .replaceAll('-', ' ')
      .replaceAll('0', 'o')
      .replaceAll('1', 'i');
    expect(explainRunCode(loose)).toEqual(exact);
  });

  it('reports empty on blank, hyphen-only, or non-string inputs', () => {
    for (const input of ['', '   ', '----', null as unknown as string]) {
      const res = explainRunCode(input);
      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.reason).toBe('empty');
        expect(res.detail).not.toMatch(/\d/);
        expect(britishHit(res.detail)).toBeNull();
      }
      expect(parseRunCode(input)).toBeNull();
    }
  });

  it('reports length when the cleaned code is shorter than 16 or longer than 17 chars', () => {
    const minted = mintRunCode({ seed: 7, tier: 0, endless: true, weak: 0, corpus: 0 }).replaceAll(
      '-',
      '',
    );
    const shortRes = explainRunCode(minted.slice(0, 15));
    expect(shortRes.ok).toBe(false);
    if (!shortRes.ok) {
      expect(shortRes.reason).toBe('length');
      expect(shortRes.detail).toContain('too short');
      expect(shortRes.detail).not.toMatch(/\d/);
      expect(britishHit(shortRes.detail)).toBeNull();
    }

    const longRes = explainRunCode(`${minted}A`);
    expect(longRes.ok).toBe(false);
    if (!longRes.ok) {
      expect(longRes.reason).toBe('length');
      expect(longRes.detail).toContain('too long');
      expect(longRes.detail).not.toMatch(/\d/);
      expect(britishHit(longRes.detail)).toBeNull();
    }
  });

  it('reports bad-char on characters outside the Crockford alphabet and lookalikes', () => {
    const minted = mintRunCode({ seed: 9, tier: 2, endless: false, weak: 0, corpus: 0 });
    for (const bad of [`${minted.slice(0, -1)}!`, 'BAD@CODE', 'ABCD_EFGH_JKLM_NPQR']) {
      const res = explainRunCode(bad);
      expect(res.ok, bad).toBe(false);
      if (!res.ok) {
        expect(res.reason, bad).toBe('bad-char');
        expect(res.detail, bad).not.toMatch(/\d/);
        expect(britishHit(res.detail), bad).toBeNull();
      }
      expect(parseRunCode(bad), bad).toBeNull();
    }
  });

  it('reports checksum on a valid-length, valid-character code with a typo', () => {
    const minted = mintRunCode({
      seed: 99,
      tier: 1,
      endless: false,
      weak: 5,
      corpus: 6,
    }).replaceAll('-', '');
    const toggled = `${minted.slice(0, 5)}${minted[5] === 'Z' ? 'Y' : 'Z'}${minted.slice(6)}`;
    const res = explainRunCode(toggled);
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.reason).toBe('checksum');
      expect(res.detail).not.toMatch(/\d/);
      expect(britishHit(res.detail)).toBeNull();
    }
    expect(parseRunCode(toggled)).toBeNull();
  });

  it('reports unsupported-version when checksum passes but version nibble is unsupported', () => {
    const minted = mintRunCode({ seed: 1, tier: 0, endless: false, weak: 0, corpus: 0 }).replaceAll(
      '-',
      '',
    );
    // First 5-bit char holds [version (4 bits), endless (1 bit)]: flipping version 2 -> 3 changes '4' -> '6'.
    const v3Prefix = `6${minted.slice(1, 16)}`;
    const forgedV3 = forgeCheck(v3Prefix);
    const res = explainRunCode(forgedV3);
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.reason).toBe('unsupported-version');
      expect(res.detail).not.toMatch(/\d/);
      expect(britishHit(res.detail)).toBeNull();
    }
    expect(parseRunCode(forgedV3)).toBeNull();
  });

  it('exposes American English digit-free diagnostics across every failure reason', () => {
    const reasons: RunCodeFailureReason[] = [
      'empty',
      'length',
      'bad-char',
      'checksum',
      'unsupported-version',
    ];
    const samples: Record<string, string> = {
      empty: '',
      length: '0000-0000-0000-000',
      'bad-char': '0000-0000-0000-0000!',
      checksum: 'ZZZZ-ZZZZ-ZZZZ-ZZZZ',
      'unsupported-version': forgeCheck(
        `6${mintRunCode({ seed: 1, tier: 0, endless: false, weak: 0, corpus: 0 }).replaceAll('-', '').slice(1, 16)}`,
      ),
    };
    for (const reason of reasons) {
      const res = explainRunCode(samples[reason]!);
      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.reason).toBe(reason);
        expect(res.detail).not.toMatch(/\d/);
        expect(britishHit(res.detail)).toBeNull();
      }
    }
  });
});
