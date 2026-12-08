import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { hasControlChars, trimmedEnv, wholeEnv } from '../src/env';
import { DIGIT, FORBIDDEN, NAMES, SAY_MAX_WORDS, UNPRINTABLE, gateLine } from '../src/gate';

describe('property-based fuzzing: cabinet-server env and say gate', () => {
  it('env parsers handle arbitrary strings without throwing and enforce invariants', () => {
    fc.assert(
      fc.property(fc.option(fc.string({ maxLength: 80 }), { nil: undefined }), (raw) => {
        const whole = wholeEnv(raw);
        if (whole !== null) {
          expect(Number.isSafeInteger(whole)).toBe(true);
        }

        const trimmed = trimmedEnv(raw);
        if (trimmed !== null) {
          expect(trimmed.length).toBeGreaterThan(0);
          expect(trimmed).toBe(trimmed.trim());
        }

        if (raw !== undefined) {
          const ctrl = hasControlChars(raw);
          expect(typeof ctrl).toBe('boolean');
        }
      }),
      { numRuns: 500 },
    );
  });

  it('gateLine never throws and admitted lines satisfy every safety bound', () => {
    fc.assert(
      fc.property(
        fc.anything(),
        fc.array(fc.string({ maxLength: 60 }), { maxLength: 5 }),
        fc.integer({ min: 1, max: 120 }),
        (raw, recent, maxChars) => {
          const res = gateLine(raw, { recent, maxChars });
          if (res.ok) {
            expect(typeof raw).toBe('string');
            expect((raw as string).length).toBeLessThanOrEqual(maxChars);
            expect(res.line.length).toBeGreaterThan(0);
            expect(UNPRINTABLE.test(res.line)).toBe(false);
            expect(DIGIT.test(res.line)).toBe(false);
            expect(FORBIDDEN.test(res.line)).toBe(false);
            expect(NAMES.test(res.line)).toBe(false);
            expect(res.line.split(' ').filter(Boolean).length).toBeLessThanOrEqual(SAY_MAX_WORDS);
          } else {
            expect([
              'empty',
              'long',
              'overlong',
              'sentences',
              'digit',
              'character',
              'forbidden',
              'name',
              'repeat',
            ]).toContain(res.reason);
          }
        },
      ),
      { numRuns: 1000 },
    );
  });
});
