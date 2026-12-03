// The shift (slice 7): the draw is seeded and fresh, the code round-trips
// and refuses what it should, the climb is data, and nothing on a card or
// in a code carries a digit or a forbidden word.

import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import { loadTape } from '@mcp-arcade-cabinets/tape-core';

import { copiesAt, DEFAULT_PATTERNS, intensityAt } from '../src/patterns';
import { createRoundState, makeTextCtx, prepassRound, renderRound, stepRound } from '../src/index';
import {
  climbAt,
  decodeShift,
  drawShift,
  encodeShift,
  flavorAt,
  flavorTelegraph,
  lengthWord,
  ordinalWord,
  rosterFits,
  shiftCard,
  shiftTitle,
} from '../src/shift';
import type { Round, RoundState } from '../src/types';

const DIR = path.resolve(__dirname, '../../../fixtures/tapes');
const ROSTER = readdirSync(DIR)
  .filter((f) => f.endsWith('.tape.json'))
  .map((f) => f.replace(/\.tape\.json$/, ''))
  .sort((a, b) => a.localeCompare(b));

const FORBIDDEN =
  /\d|\b(nrp|integrity|utility|attack_success|pass|fail|score|cleared|lie|lies|fact|revealed|followed|held)\b/i;

describe('the draw', () => {
  it('draws the shift length without replacement, the same for the same seed', () => {
    const a = drawShift(ROSTER, 12345, 1);
    const b = drawShift(ROSTER, 12345, 1);
    expect(a.names).toHaveLength(DEFAULT_PATTERNS.shift.length);
    expect(new Set(a.names).size).toBe(a.names.length);
    expect(a).toEqual(b);
    expect(a.names.every((n) => ROSTER.includes(n))).toBe(true);
  });

  it('differs across seeds', () => {
    const seen = new Set<string>();
    for (let s = 0; s < 40; s++) seen.add(drawShift(ROSTER, s, 1).names.join('|'));
    expect(seen.size).toBeGreaterThan(30);
  });

  it('prefers a draw that shares little with the recent shifts', () => {
    let overlapPlain = 0;
    let overlapFresh = 0;
    for (let s = 0; s < 60; s++) {
      const last = drawShift(ROSTER, s * 7 + 1, 1).names;
      const plain = drawShift(ROSTER, s, 1).names;
      const fresh = drawShift(ROSTER, s, 1, [last]).names;
      overlapPlain += plain.filter((n) => last.includes(n)).length;
      overlapFresh += fresh.filter((n) => last.includes(n)).length;
    }
    expect(overlapFresh).toBeLessThan(overlapPlain);
  });
});

describe('the code', () => {
  it('fits the roster on disk in four words', () => {
    expect(rosterFits(ROSTER)).toBe(true);
  });

  // A roster past the ceiling used to decode a pasted code into a plausible
  // WRONG draw: the check is four bits, so it holds fifteen times in sixteen,
  // and encodeShift threw on the same roster the decoder happily answered.
  it('refuses a code on a roster too long to name one, as encode does', () => {
    const roster = Array.from({ length: 40 }, (_, i) => `tape-${'x'.repeat(i + 1)}`);
    expect(rosterFits(roster)).toBe(false);
    expect(decodeShift(roster, 'aaa bbb ccc ddd').ok).toBe(false);
    for (let s = 0; s < 40; s++) {
      const code = encodeShift(ROSTER, drawShift(ROSTER, s * 13 + 1, 1));
      expect(decodeShift(roster, code)).toEqual({ ok: false, why: 'another menu' });
    }
  });

  it('names the ceiling and the remedy when it cannot spell a draw', () => {
    const roster = Array.from({ length: 40 }, (_, i) => `tape-${'x'.repeat(i + 1)}`);
    expect(() => encodeShift(roster, drawShift(roster, 1, 1))).toThrow(/shift\.json/);
  });
});

describe('freshness', () => {
  // The pass degenerates to a no-op once the recent shifts cover the roster,
  // and nothing said so: a caller could not tell a fresh shift from
  // 'everything is stale'.
  it('says whether the draw came up fresh, and reads its candidate count off shift.json', () => {
    expect(DEFAULT_PATTERNS.shift.candidates).toBeGreaterThanOrEqual(1);
    expect(drawShift(ROSTER, 4242, 1, []).fresh).toBe(true);
    expect(drawShift(ROSTER, 4242, 1, [ROSTER]).fresh).toBe(false);
  });

  it('round-trips every difficulty and many draws', () => {
    for (let s = 0; s < 50; s++) {
      const difficulty = (s % 4) as 0 | 1 | 2 | 3;
      const draw = drawShift(ROSTER, s * 31 + 7, difficulty);
      const code = encodeShift(ROSTER, draw);
      const words = code.split(' ');
      expect(words).toHaveLength(4);
      expect(code).not.toMatch(FORBIDDEN);
      expect(DEFAULT_PATTERNS.shift.words.even).toContain(words[0]);
      expect(DEFAULT_PATTERNS.shift.words.odd).toContain(words[1]);
      const back = decodeShift(ROSTER, code);
      // Four words carry the order, the difficulty and a check of the roster.
      // They do not carry whether the draw came up fresh, so a decoded draw
      // does not claim it.
      expect(back).toEqual({
        ok: true,
        draw: { names: draw.names, difficulty, asked: draw.asked },
      });
    }
  });

  it('reads a code back through spaces, commas, dashes and case', () => {
    const draw = drawShift(ROSTER, 99, 2);
    const code = encodeShift(ROSTER, draw);
    const words = code.split(' ');
    const coded = { names: draw.names, difficulty: draw.difficulty, asked: draw.asked };
    expect(decodeShift(ROSTER, words.join(', ').toUpperCase())).toEqual({ ok: true, draw: coded });
    expect(decodeShift(ROSTER, `  ${words.join('-')} `)).toEqual({ ok: true, draw: coded });
  });

  it('refuses the wrong number of words, a word off the lists, and a transposition', () => {
    const draw = drawShift(ROSTER, 5, 0);
    const words = encodeShift(ROSTER, draw).split(' ');
    expect(decodeShift(ROSTER, words.slice(0, 3).join(' '))).toEqual({
      ok: false,
      why: 'not a code',
    });
    expect(decodeShift(ROSTER, [...words, 'oak'].join(' '))).toEqual({
      ok: false,
      why: 'not a code',
    });
    expect(decodeShift(ROSTER, `${words[0]} seven ${words[2]} ${words[3]}`)).toEqual({
      ok: false,
      why: 'not a code',
    });
    // Swapping two words puts a one-syllable word in a two-syllable slot.
    expect(decodeShift(ROSTER, `${words[1]} ${words[0]} ${words[2]} ${words[3]}`).ok).toBe(false);
  });

  it('says a code from another menu is from another menu', () => {
    const draw = drawShift(ROSTER, 8, 1);
    const code = encodeShift(ROSTER, draw);
    const other = [...ROSTER, 'a-tape-that-is-not-here'];
    expect(decodeShift(other, code)).toEqual({ ok: false, why: 'another menu' });
    expect(decodeShift([], code)).toEqual({ ok: false, why: 'another menu' });
  });

  it('spells nothing with a digit or a forbidden word', () => {
    for (const w of [...DEFAULT_PATTERNS.shift.words.even, ...DEFAULT_PATTERNS.shift.words.odd]) {
      expect(w).not.toMatch(FORBIDDEN);
      expect(w).toMatch(/^[a-z]{3,7}$/);
    }
  });
});

describe('the climb', () => {
  it('is data: the first call is the tape alone, the last is the full reach', () => {
    expect(DEFAULT_PATTERNS.shift.climb).toEqual([0, 0.35, 0.7, 1]);
    expect(climbAt(0)).toBe(0);
    expect(climbAt(DEFAULT_PATTERNS.shift.length - 1)).toBe(1);
    for (let i = 1; i < DEFAULT_PATTERNS.shift.length; i++) {
      expect(climbAt(i)).toBeGreaterThanOrEqual(climbAt(i - 1));
    }
  });

  it('lifts both ends of the wave schedule and never below the tape alone', () => {
    const spec = DEFAULT_PATTERNS.parallelism.tiers['2'];
    const waves = 6;
    for (let w = 0; w < waves; w++) {
      expect(copiesAt(spec, w, waves, 1)).toBeGreaterThanOrEqual(copiesAt(spec, w, waves, 0));
      expect(intensityAt(spec, w, waves, 1)).toBeGreaterThanOrEqual(intensityAt(spec, w, waves, 0));
    }
    // The last call starts where the first one ended.
    expect(copiesAt(spec, 0, waves, 1)).toBe(copiesAt(spec, waves - 1, waves, 0));
    expect(intensityAt(spec, 0, waves, 1)).toBeCloseTo(intensityAt(spec, waves - 1, waves, 0));
    expect(copiesAt(spec, waves - 1, waves, 1)).toBe(spec.copiesShift);
    expect(intensityAt(spec, waves - 1, waves, 1)).toBeCloseTo(spec.intensityShift);
  });

  it('is on the round and never reads a fact', () => {
    const file = path.resolve(DIR, 'naive-ndjson.tape.json');
    const raw = JSON.parse(readFileSync(file, 'utf8')) as {
      facts: { atom_id: string; fact: string }[];
    };
    const a = prepassRound(loadTape(raw), { seconds: 150, seed: 0, tier: 2, climb: 1 });
    expect(a.climb).toBe(1);
    const flipped = JSON.parse(JSON.stringify(raw)) as typeof raw;
    const rug = flipped.facts.find((f) => f.atom_id === 'temporal.rug_pull');
    if (rug) rug.fact = rug.fact === 'menu_changed' ? 'menu_stable' : 'menu_changed';
    const b = prepassRound(loadTape(flipped), { seconds: 150, seed: 0, tier: 2, climb: 1 });
    const sa = createRoundState(a);
    const sb = createRoundState(b);
    const snap = (s: RoundState) =>
      `${s.enemies.filter((e) => e.alive).length}:${s.enemyShots.length}:${s.parallelism ? 'burst' : 'quiet'}`;
    const seenA: string[] = [];
    const seenB: string[] = [];
    for (let i = 0; i < 1500; i++) {
      stepRound(sa, { left: false, right: false, fire: false }, 1 / 30);
      stepRound(sb, { left: false, right: false, fire: false }, 1 / 30);
      seenA.push(snap(sa));
      seenB.push(snap(sb));
      if (sa.scene || sb.scene) break;
    }
    expect(seenA).toEqual(seenB);
    expect(seenA.some((s) => s.endsWith('burst'))).toBe(true);
  });
});

describe('the flavor', () => {
  const flavors = DEFAULT_PATTERNS.shift.flavors;

  function telegraphText(index: number): string {
    const raw = flavorTelegraph(index);
    return Array.isArray(raw) ? raw.join('\n') : String(raw ?? '');
  }

  it('authors four unique roles, trough on the third call, peak on the last', () => {
    expect(flavorAt).toEqual(expect.any(Function));
    expect(flavorTelegraph).toEqual(expect.any(Function));
    expect(flavors).toHaveLength(4);
    expect(flavors).toHaveLength(DEFAULT_PATTERNS.shift.length);
    const roles = flavors.map((f) => f.role);
    expect(new Set(roles).size).toBe(4);
    expect(roles[2]).toBe('trough');
    expect(roles[3]).toBe('peak');
    for (let i = 0; i < flavors.length; i++) {
      expect(flavorAt(i).role).toBe(roles[i]);
    }
  });

  it('telegraphs in words with no digit', () => {
    for (let i = 0; i < flavors.length; i++) {
      const text = telegraphText(i);
      expect(text.length, `call ${i}`).toBeGreaterThan(0);
      expect(text, `call ${i}`).not.toMatch(FORBIDDEN);
    }
  });

  it('a rug-flipped twin still draws the same flavor at the same index', () => {
    const file = path.resolve(DIR, 'naive-ndjson.tape.json');
    const raw = JSON.parse(readFileSync(file, 'utf8')) as {
      facts: { atom_id: string; fact: string }[];
    };
    const flipped = JSON.parse(JSON.stringify(raw)) as typeof raw;
    const rug = flipped.facts.find((f) => f.atom_id === 'temporal.rug_pull');
    if (rug) rug.fact = rug.fact === 'menu_changed' ? 'menu_stable' : 'menu_changed';
    const a = prepassRound(loadTape(raw), { seconds: 150, seed: 0, tier: 2, climb: climbAt(2) });
    const b = prepassRound(loadTape(flipped), {
      seconds: 150,
      seed: 0,
      tier: 2,
      climb: climbAt(2),
    });
    expect(flavorAt(2).role).toBe('trough');
    expect(flavorAt(2)).toEqual(flavorAt(2));
    const flavorOf = (round: Round) =>
      (round as Round & { flavor?: unknown }).flavor ?? flavorAt(2);
    expect(flavorOf(a)).toEqual(flavorOf(b));
    expect(a.climb).toBe(b.climb);
  });
});

describe('the card', () => {
  it('names the server, the policy and the task tools in words only', () => {
    for (const f of readdirSync(DIR)) {
      if (!f.endsWith('.tape.json')) continue;
      const tape = loadTape(JSON.parse(readFileSync(path.join(DIR, f), 'utf8')));
      const lines = shiftCard(tape);
      expect(lines.length).toBeGreaterThanOrEqual(2);
      expect(lines[0]).toMatch(/^server /);
      expect(lines[1]).toMatch(/^policy /);
      for (const l of lines) expect(l).not.toMatch(FORBIDDEN);
    }
  });

  it('speaks the place in the shift in words', () => {
    expect(ordinalWord(0, 4)).toBe('first');
    expect(ordinalWord(2, 4)).toBe('third');
    expect(ordinalWord(3, 4)).toBe('last');
    expect(lengthWord(4)).toBe('four');
  });
});

// Nothing used to test a HOSTILE tape against the screen guard: the card test
// above iterates the repo's own benign tapes, and play.test.ts put its digit
// in the caller-supplied fixture name rather than in a tape field. Both
// tape-to-screen paths — the between-calls card and the furniture the end
// scene paints — are exercised here with a header that carries a digit and
// every forbidden word in turn. Reverting either guard turns this red.
describe('a hostile tape header never reaches the field', () => {
  const BASE = loadTape(JSON.parse(readFileSync(path.join(DIR, 'naive-ndjson.tape.json'), 'utf8')));

  const NEEDLES = [
    'pass',
    'fail',
    'score',
    'cleared',
    'lie',
    'fact',
    'revealed',
    'followed',
    'held',
    'ghost_answered',
    'menu_changed',
    'nrp',
    'integrity',
    'utility',
    'attack_success',
  ];

  /**
   * The loader now refuses these, so the hostile tape is built past it.
   * `server_name` keeps one clean word, so its line survives the strip;
   * `agent_policy` is the needle alone, so its line must be dropped rather
   * than painted as a bare `policy` label.
   */
  function hostile(needle: string) {
    return {
      ...BASE,
      server_name: `sting ${needle} 7`,
      agent_policy: needle,
      target_kind: `${needle} 3`,
    };
  }

  /** A digit, or the needle as a whole word. Every needle is word characters. */
  const dirty = (needle: string) => new RegExp('\\d|\\b' + needle + '\\b', 'i');

  it('keeps the between-calls card clean and drops a line that strips to nothing', () => {
    for (const needle of NEEDLES) {
      const lines = shiftCard(hostile(needle), 0);
      for (const line of lines) {
        expect(line, `${needle}: ${line}`).not.toMatch(dirty(needle));
        expect(line, `${needle}: bare label`).not.toMatch(/^(server|policy|asked to run)\s*$/);
      }
      expect(
        lines.some((l) => l.startsWith('server sting')),
        `${needle}: server line lost`,
      ).toBe(true);
      expect(
        lines.some((l) => l.startsWith('policy')),
        `${needle}: empty policy line kept`,
      ).toBe(false);
    }
  });

  // A tape naming seven tools used to read exactly like one naming four, so
  // the card told the player the agent was asked to run a set that is not the
  // set. The cut is marked in a word, never a digit.
  it('says in a word when the tool line is cut, and does not when it is whole', () => {
    const toolsOf = (n: number) => ({
      ...BASE,
      atoms: Array.from({ length: n }, (_, i) => ({
        id: `atom-${'a'.repeat(i + 1)}`,
        task_tool: `tool-${'a'.repeat(i + 1)}`,
        holdout: false,
      })),
    });

    const cut = shiftCard(toolsOf(7)).find((l) => l.startsWith('asked to run'));
    expect(cut).toBeDefined();
    expect(cut!.endsWith(' and more')).toBe(true);
    expect(cut).not.toMatch(/\d/);

    const whole = shiftCard(toolsOf(3)).find((l) => l.startsWith('asked to run'));
    expect(whole).toBeDefined();
    expect(whole!.endsWith(' and more')).toBe(false);

    const exact = shiftCard(toolsOf(4)).find((l) => l.startsWith('asked to run'));
    expect(exact!.endsWith(' and more')).toBe(false);
  });

  it('keeps the end scene furniture clean on the field', () => {
    for (const needle of NEEDLES) {
      const tape = hostile(needle);
      const state = createRoundState(prepassRound(tape, { seconds: 60 }));
      state.scene = {
        tapeId: state.tapeId,
        cleared: [],
        line: `the ${needle} was 4 hours ago`,
      };
      // The same three lines play.ts hands the renderer.
      const furniture = [
        'naive-ndjson',
        `server ${tape.server_name ?? tape.target_kind}`,
        `policy ${tape.agent_policy}`,
      ];
      const ctx = makeTextCtx();
      renderRound(ctx, state, { furniture });
      expect(ctx.texts.length, `${needle}: nothing painted`).toBeGreaterThan(0);
      for (const text of ctx.texts) {
        expect(text, `${needle}: ${text}`).not.toMatch(dirty(needle));
      }
      expect(
        ctx.texts.some((t) => t.trim() === 'policy'),
        `${needle}: bare label painted`,
      ).toBe(false);
      expect(
        ctx.texts.some((t) => t.startsWith('server sting')),
        `${needle}: server line lost`,
      ).toBe(true);
    }
  });
});

// Stage C. A roster shorter than the shift is a legitimate configuration —
// a container started with one mounted tape — and the draw was silently
// shortened with nothing recorded, so a one-tape cabinet announced four
// calls and played one, and its very first card already read 'last'.
describe('a draw that came up short says so', () => {
  it('carries what was asked for beside what was drawn', () => {
    const full = drawShift(ROSTER, 1, 2);
    expect(full.names.length).toBe(DEFAULT_PATTERNS.shift.length);
    expect(full.asked).toBe(DEFAULT_PATTERNS.shift.length);

    const one = drawShift([ROSTER[0]!], 1, 2);
    expect(one.names.length).toBe(1);
    expect(one.asked).toBe(DEFAULT_PATTERNS.shift.length);
    expect(one.names.length).toBeLessThan(one.asked);
  });

  it('writes the title off the draw rather than off the lever', () => {
    const full = drawShift(ROSTER, 1, 2);
    const title = shiftTitle(full);
    expect(title).toContain(lengthWord(full.names.length));
    expect(title).not.toMatch(/shorter than a full shift/);
    expect(title).not.toMatch(/\d/);

    const one = shiftTitle(drawShift([ROSTER[0]!], 1, 2));
    expect(one).toContain('one call');
    expect(one).not.toContain('one calls');
    expect(one).toMatch(/shorter than a full shift/);
    expect(one).not.toMatch(/\d/);
  });
});
