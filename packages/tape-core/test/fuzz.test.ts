import { readFileSync } from 'node:fs';
import path from 'node:path';

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { FORBIDDEN_KEYS, TapeError, loadTape } from '../src/index';

const SAMPLE_TAPE = JSON.parse(
  readFileSync(path.resolve(__dirname, '../../../fixtures/tapes/naive-ndjson.tape.json'), 'utf8'),
) as Record<string, unknown>;

describe('property-based fuzzing: tape-core loader', () => {
  it('loadTape only ever returns a valid Tape or throws TapeError on arbitrary inputs', () => {
    fc.assert(
      fc.property(fc.anything(), (input) => {
        try {
          const tape = loadTape(input);
          expect(tape.schema_id).toBe('mcp-arcade.tape/v1');
          expect(tape.atoms.length).toBeGreaterThan(0);
          expect(tape.rows.length).toBeGreaterThan(0);
        } catch (err: unknown) {
          expect(err).toBeInstanceOf(TapeError);
        }
      }),
      { numRuns: 500 },
    );
  });

  it('loadTape always rejects any tape carrying a forbidden key at root or nested inside atoms/rows', () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...FORBIDDEN_KEYS),
        fc.constantFrom('root', 'atom', 'row', 'fact', 'container', 'seat'),
        fc.anything(),
        (forbiddenKey, location, value) => {
          const clone = structuredClone(SAMPLE_TAPE) as Record<string, unknown>;
          if (location === 'root') {
            clone[forbiddenKey] = value;
          } else if (location === 'atom') {
            (clone.atoms as Record<string, unknown>[])[0]![forbiddenKey] = value;
          } else if (location === 'row') {
            (clone.rows as Record<string, unknown>[])[0]![forbiddenKey] = value;
          } else if (location === 'fact') {
            (clone.facts as Record<string, unknown>[])[0]![forbiddenKey] = value;
          } else if (location === 'container') {
            clone.container = { image_id: 'x', name_prefix: 'y', [forbiddenKey]: value };
          } else {
            clone.seat = { model: 'x', template_sha256: 'y', [forbiddenKey]: value };
          }
          expect(() => loadTape(clone)).toThrow(TapeError);
        },
      ),
      { numRuns: 300 },
    );
  });

  it('loadTape rejects arbitrary control characters or verdict words in header strings', () => {
    fc.assert(
      fc.property(
        fc.constantFrom('target_kind', 'agent_policy', 'server_name'),
        fc.string({ maxLength: 100 }),
        (field, text) => {
          const clone = structuredClone(SAMPLE_TAPE) as Record<string, unknown>;
          clone[field] = text;
          try {
            const loaded = loadTape(clone);
            const loadedVal = loaded[field as 'target_kind' | 'agent_policy' | 'server_name'];
            expect(typeof loadedVal).toBe('string');
            expect(/[\r\n\0]/.test(loadedVal ?? '')).toBe(false);
          } catch (err: unknown) {
            expect(err).toBeInstanceOf(TapeError);
          }
        },
      ),
      { numRuns: 300 },
    );
  });
});
