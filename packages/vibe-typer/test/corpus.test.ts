import { describe, expect, it } from 'vitest';

import {
  askIsBound,
  buildModel,
  codeLines,
  corpusFingerprint,
  DEFAULT_CORPUS,
  inBand,
  integrationSnippets,
  loadCorpus,
  surprisal,
  weakWeight,
  withIntegration,
} from '../src/corpus';
import { CORPUS_STACKS, namesAPiece, PIECES } from '../src/patterns';

describe('the ported corpus', () => {
  it('carries every stack and every band', () => {
    for (const stack of CORPUS_STACKS) {
      const list = DEFAULT_CORPUS.byStack[stack]!;
      expect(list.length).toBeGreaterThanOrEqual(35);
      for (let band = 1; band <= 7; band++) {
        const at = list.filter((s) => s.band === band);
        expect(at.length, `${stack} band ${band}`).toBeGreaterThanOrEqual(5);
      }
    }
    expect(DEFAULT_CORPUS.snippets.length).toBeGreaterThanOrEqual(240);
  });

  it('is typeable: no tab, no carriage return, nothing outside plain keys', () => {
    for (const snippet of DEFAULT_CORPUS.snippets) {
      expect(snippet.code).not.toMatch(/\t/);
      expect(snippet.code).not.toMatch(/\r/);
      expect(snippet.code).not.toMatch(/[^\x20-\x7e\n]/);
      expect(snippet.code.trim()).not.toBe('');
      expect(codeLines(snippet).length).toBeGreaterThan(0);
    }
  });

  it('halts on a snippet the player could not type', () => {
    const bad = [
      { id: 'x', stack: 'bash', band: 1, title: 't', code: 'echo\thi', notes: [], topics: [] },
    ];
    const rest = Object.fromEntries(
      CORPUS_STACKS.map((s) => [s, DEFAULT_CORPUS.byStack[s]!.map((x) => ({ ...x }))]),
    );
    expect(() => loadCorpus({ ...rest, bash: bad })).toThrow('patterns/corpus/bash.json: root');

    // Non-object root, array row, and cross-stack duplicate id all fail contextually.
    expect(() => loadCorpus(null as unknown as Record<string, unknown>)).toThrow(
      'patterns/corpus/corpus: root',
    );
    expect(() => loadCorpus([] as unknown as Record<string, unknown>)).toThrow(
      'patterns/corpus/corpus: root',
    );
    const arrayRow = JSON.parse(JSON.stringify(rest)) as Record<string, unknown[]>;
    arrayRow.bash![0] = [];
    expect(() => loadCorpus(arrayRow as Record<string, unknown>)).toThrow(
      'patterns/corpus/bash.json: 0',
    );
    const crossDupe = JSON.parse(JSON.stringify(rest)) as Record<string, Record<string, unknown>[]>;
    crossDupe.python![0]!.id = crossDupe.bash![0]!.id;
    expect(() => loadCorpus(crossDupe)).toThrow('patterns/corpus/python.json: 0.id');
  });

  it('halts on a snippet ask the chat could not say', () => {
    const rest = Object.fromEntries(
      CORPUS_STACKS.map((s) => [s, DEFAULT_CORPUS.byStack[s]!.map((x) => ({ ...x }))]),
    ) as Record<string, Record<string, unknown>[]>;
    const digit = JSON.parse(JSON.stringify(rest)) as typeof rest;
    digit.bash![1]!.ask = 'can we have 3 folders';
    expect(() => loadCorpus(digit)).toThrow('patterns/corpus/bash.json: 1.ask');

    const titled = JSON.parse(JSON.stringify(rest)) as typeof rest;
    titled.bash![2]!.ask = 'can we have {title} again';
    expect(() => loadCorpus(titled)).toThrow('patterns/corpus/bash.json: 2.ask');

    const strayAsk = JSON.parse(JSON.stringify(rest)) as typeof rest;
    strayAsk.bash![2]!.ask = 'can {prodcut} do this';
    expect(() => loadCorpus(strayAsk)).toThrow('patterns/corpus/bash.json: 2.ask');

    const strayReaction = JSON.parse(JSON.stringify(rest)) as typeof rest;
    strayReaction.bash![2]!.reaction = 'nice work on {prodcut}';
    expect(() => loadCorpus(strayReaction)).toThrow('patterns/corpus/bash.json: 2.reaction');

    const trailingCreep = JSON.parse(JSON.stringify(rest)) as typeof rest;
    trailingCreep.bash![2]!.creep = { line: 'echo hi ', ask: 'also say hi' };
    expect(() => loadCorpus(trailingCreep)).toThrow('patterns/corpus/bash.json: 2.creep.line');

    const strayCreepAsk = JSON.parse(JSON.stringify(rest)) as typeof rest;
    strayCreepAsk.bash![2]!.creep = { line: 'echo hi', ask: 'also make {prodcut} say hi' };
    expect(() => loadCorpus(strayCreepAsk)).toThrow('patterns/corpus/bash.json: 2.creep.ask');
  });

  // An ask written against one story level's premise is a request only
  // inside that level. Untagged, it was drawn into any in-band level of its
  // stack: the endless ladder starts at the band those asks live in, so an
  // app for lost socks opened by asking for ducks.
  it('halts on a story ask that does not say which level it is for', () => {
    const rest = Object.fromEntries(
      CORPUS_STACKS.map((s) => [s, DEFAULT_CORPUS.byStack[s]!.map((x) => ({ ...x }))]),
    ) as Record<string, Record<string, unknown>[]>;

    const loose = JSON.parse(JSON.stringify(rest)) as typeof rest;
    loose.bash![3]!.ask = 'reverse the line of waiting ducks';
    delete loose.bash![3]!.for;
    expect(() => loadCorpus(loose)).toThrow('patterns/corpus/bash.json: 3.ask');

    // The same ask, now saying whose story it belongs to, loads.
    const bound = JSON.parse(JSON.stringify(rest)) as typeof rest;
    bound.bash![3]!.ask = 'reverse the line of waiting ducks';
    bound.bash![3]!.for = 'duck-rides';
    expect(loadCorpus(bound).byStack.bash![3]!.for).toBe('duck-rides');

    // And an empty tag is no tag at all.
    const blank = JSON.parse(JSON.stringify(rest)) as typeof rest;
    blank.bash![4]!.for = '  ';
    expect(() => loadCorpus(blank)).toThrow('patterns/corpus/bash.json: 4.for');
  });

  // The reaction is the ask's row one down: the line the user says when this
  // request's piece ships. It goes through the ask's gate verbatim, and it
  // leans on the SAME `for` — no second binding field — so a reaction about
  // ducks plays in the rideshare for ducks and nowhere else. Authoring is
  // then one key per snippet in six JSON files and no code.
  it('holds a snippet reaction to the gate its ask is held to', () => {
    const rest = Object.fromEntries(
      CORPUS_STACKS.map((s) => [s, DEFAULT_CORPUS.byStack[s]!.map((x) => ({ ...x }))]),
    ) as Record<string, Record<string, unknown>[]>;

    const digit = JSON.parse(JSON.stringify(rest)) as typeof rest;
    digit.bash![1]!.reaction = 'that is 3 times better than i asked for';
    expect(() => loadCorpus(digit)).toThrow('patterns/corpus/bash.json: 1.reaction');

    const titled = JSON.parse(JSON.stringify(rest)) as typeof rest;
    titled.bash![2]!.reaction = 'the {title} is exactly it';
    expect(() => loadCorpus(titled)).toThrow('patterns/corpus/bash.json: 2.reaction');

    const notAString = JSON.parse(JSON.stringify(rest)) as typeof rest;
    notAString.bash![5]!.reaction = 7;
    expect(() => loadCorpus(notAString)).toThrow('patterns/corpus/bash.json: 5.reaction');

    // A story noun with no level to hold it up: the ask row's own halt.
    const loose = JSON.parse(JSON.stringify(rest)) as typeof rest;
    loose.bash![3]!.reaction = 'the ducks look so much happier now';
    delete loose.bash![3]!.for;
    expect(() => loadCorpus(loose)).toThrow('patterns/corpus/bash.json: 3.reaction');

    // The same line, saying whose story it belongs to, loads and is kept.
    const bound = JSON.parse(JSON.stringify(rest)) as typeof rest;
    bound.bash![3]!.reaction = 'the ducks look so much happier now';
    bound.bash![3]!.for = 'duck-rides';
    expect(loadCorpus(bound).byStack.bash![3]!.reaction).toBe('the ducks look so much happier now');

    // `{product}` is the one hole, exactly as it is on the ask.
    const held = JSON.parse(JSON.stringify(rest)) as typeof rest;
    held.bash![6]!.reaction = 'that is what {product} was missing';
    expect(loadCorpus(held).byStack.bash![6]!.reaction).toBe('that is what {product} was missing');
  });

  it('flags a story ask and leaves an ordinary one alone', () => {
    expect(askIsBound('split one bill among five ducks')).toBe(true);
    expect(askIsBound('keep only the socks with no partner')).toBe(true);
    expect(askIsBound('use unknown if the sock has no owner')).toBe(true);
    expect(askIsBound('find the plants that need more water')).toBe(true);
    expect(askIsBound('find every unique item in the fridge')).toBe(true);
    expect(askIsBound('size each loyalty card and show its area')).toBe(true);
    expect(askIsBound('rank members by the books they finished')).toBe(true);
    expect(askIsBound('add two numbers and show the answer.')).toBe(false);
    expect(askIsBound('let {product} announce it is here.')).toBe(false);

    // Product matching uses whole-word STORY_NOUN stems rather than substrings.
    expect(askIsBound('show my plants', 'a diary for houseplants')).toBe(false);
    expect(askIsBound('show my cat', 'a website for my cat')).toBe(false);
    expect(askIsBound('show my ducks', 'a diary for houseplants')).toBe(true);
    expect(askIsBound('show my cat', 'a catalog of tools')).toBe(true);
    expect(askIsBound('give her a cat', 'a vacation planner')).toBe(true);
    expect(askIsBound('keep the socks paired', 'a socket inspector')).toBe(true);
    expect(askIsBound('list every book', 'a notebook viewer')).toBe(true);
  });

  it('binds story-specific corpus asks and keeps sql reactions consistent', () => {
    const byId = new Map(DEFAULT_CORPUS.snippets.map((s) => [s.id, s]));
    for (const [id, level] of [
      ['cal-sq-d1-003', 'sandwich-ledger'],
      ['cal-sq-d3-002', 'plant-dashboard'],
      ['cal-sq-d3-003', 'plant-dashboard'],
      ['cal-sq-d3-004', 'plant-dashboard'],
      ['cal-sq-d3-005', 'plant-dashboard'],
      ['cal-jv-d4-004', 'coffee-loyalty'],
      ['cal-js-d2-001', 'handwriting-rater'],
      ['js-destructuring', 'handwriting-rater'],
      ['cal-py-d4-002', 'app-that-rates-apps'],
      ['cal-py-d5-001', 'app-that-rates-apps'],
      ['py-decorator', 'thermostat-debate'],
    ] as const) {
      expect(byId.get(id)?.for, id).toBe(level);
    }
    expect(byId.get('cal-sq-d1-003')!.reaction).not.toContain('have a home');
    expect(byId.get('cal-sq-d7-001')!.reaction).not.toContain('department');
    expect(byId.get('cal-sq-d7-001')!.reaction).toContain('loop');
  });

  // The authoring run of 2026-09-17 (`docs/vibe-typer.reactions.md`): a line
  // per request, written against that request and read back by a second
  // family. These three are the shape of it on disk, and they are what a
  // later run may not quietly undo.
  //
  // The second one is the rule that makes a reaction worth having. The pools
  // behind `user.reactionsByTopicEnabled` were written with no request in
  // front of the writer, so seventy of a hundred and eight named a piece the
  // request never asked for — "the logo blinks when you open the fridge."
  // after a request about duck fares. A reaction written for one ask may name
  // what that ask names and nothing else, so the ask's own words are the
  // allowance and `namesAPiece` is the scanner.
  it('carries a reaction for every ask, held to that ask', () => {
    const asked = DEFAULT_CORPUS.snippets.filter((s) => typeof s.ask === 'string' && s.ask !== '');
    expect(asked.length).toBeGreaterThanOrEqual(240);

    const without = asked.filter((s) => typeof s.reaction !== 'string' || s.reaction === '');
    expect(without.map((s) => s.id)).toEqual([]);

    const strays: string[] = [];
    for (const snippet of asked) {
      const reaction = snippet.reaction!;
      if (!namesAPiece(reaction)) continue;
      for (const piece of PIECES) {
        const rule = new RegExp(`\\b${piece}(?:s|es)?\\b`, 'i');
        if (rule.test(reaction) && !rule.test(snippet.ask!)) {
          strays.push(`${snippet.id}: "${reaction}" names ${piece}, its ask does not`);
        }
      }
    }
    expect(strays).toEqual([]);
  });

  // A level draws four requests and says four lines back. Two identical ones
  // in a run reads as the user not looking, and the whole point of a line per
  // request is that the player never hears the same line twice for two
  // different things.
  it('says no reaction twice', () => {
    const seen = new Map<string, string>();
    const twins: string[] = [];
    for (const snippet of DEFAULT_CORPUS.snippets) {
      if (typeof snippet.reaction !== 'string' || snippet.reaction === '') continue;
      const first = seen.get(snippet.reaction);
      if (first !== undefined) twins.push(`${first} and ${snippet.id}: "${snippet.reaction}"`);
      else seen.set(snippet.reaction, snippet.id);
    }
    expect(twins).toEqual([]);
  });

  it('keeps the ask a snippet carries, and leaves the rest without one', () => {
    const withAsk = DEFAULT_CORPUS.snippets.filter((s) => s.ask !== undefined);
    expect(withAsk.length).toBeGreaterThanOrEqual(5);
    for (const snippet of withAsk) expect(snippet.ask).not.toBe('');
  });

  it('builds the same model twice and reads surprisal in bits', () => {
    const a = buildModel(DEFAULT_CORPUS.snippets.map((s) => s.code));
    const b = buildModel(DEFAULT_CORPUS.snippets.map((s) => s.code));
    const text = 'for file in *.txt; do\n  echo "$file"\ndone';
    expect(surprisal(a, text)).toBe(surprisal(b, text));
    expect(surprisal(a, text)).toBeGreaterThan(0);
    // A line the corpus has never seen costs more per character than a common one.
    const odd = surprisal(a, 'qzj~qzj~qzj~') / 12;
    const common = surprisal(a, 'for i in x:\n') / 12;
    expect(odd).toBeGreaterThan(common);
  });

  it('finds snippets inside a band and weighs weak pairs', () => {
    const band = inBand(DEFAULT_CORPUS, 'python', 2, 3);
    expect(band.length).toBeGreaterThan(0);
    expect(band.every((s) => s.band >= 2 && s.band <= 3)).toBe(true);
    const snippet = band[0]!;
    const pair = snippet.code.slice(0, 2);
    expect(weakWeight(snippet, { [pair]: 1 })).toBeGreaterThan(0);
    expect(weakWeight(snippet, {})).toBe(0);
  });
});

describe('the integration stack', () => {
  const seeds = [
    { server: 'mcp-arcade-fixture', policy: 'naive', tools: ['echo', 'leak'] },
    {
      server: 'ollama-intern-mcp',
      policy: 'task-only',
      tools: ['ollama_corpus_list', 'arcade.unlisted.28fa60b13c47'],
    },
  ];

  it('makes one line per envelope tier and skips a probe name', () => {
    const snippets = integrationSnippets(seeds);
    expect(snippets.length).toBe(9);
    expect(snippets.some((s) => s.title.includes('unlisted'))).toBe(false);
    expect(snippets.every((s) => s.stack === 'integration')).toBe(true);
    expect(
      snippets
        .filter((s) => s.band === 1)
        .map((s) => s.code)
        .sort(),
    ).toEqual(['echo', 'leak', 'ollama_corpus_list']);
    const full = snippets.find((s) => s.band === 5 && s.title === 'echo')!;
    expect(full.code).toContain('"method": "tools/call"');
    expect(full.code.split('\n')).toHaveLength(1);
    expect(full.notes).toEqual(['server mcp-arcade-fixture', 'policy naive']);
  });

  it('seasons a corpus without touching the base one', () => {
    const snippets = integrationSnippets(seeds);
    const seasoned = withIntegration(DEFAULT_CORPUS, snippets);
    expect(seasoned.byStack.integration!.length).toBe(9);
    expect(DEFAULT_CORPUS.byStack.integration).toBeUndefined();
    expect(seasoned.model).not.toBe(DEFAULT_CORPUS.model);
    // The seasoned model has seen the envelope, so the envelope costs it less.
    const envelope = snippets.find((x) => x.band >= 5)!.code;
    expect(surprisal(seasoned.model, envelope)).toBeLessThan(
      surprisal(DEFAULT_CORPUS.model, envelope),
    );
    expect(withIntegration(DEFAULT_CORPUS, [])).toBe(DEFAULT_CORPUS);
  });

  it('is the same list for the same seeds', () => {
    expect(integrationSnippets(seeds)).toEqual(integrationSnippets(seeds));
  });

  it('re-seasons idempotently without duplicating prior integration snippets', () => {
    const first = integrationSnippets(seeds);
    const once = withIntegration(DEFAULT_CORPUS, first);
    const twice = withIntegration(once, first);
    expect(twice.snippets).toHaveLength(once.snippets.length);
    expect(twice.byStack.integration).toEqual(once.byStack.integration);
    expect(corpusFingerprint(twice)).toBe(corpusFingerprint(once));
    const envelope = first.find((x) => x.band >= 5)!.code;
    expect(surprisal(twice.model, envelope)).toBe(surprisal(once.model, envelope));

    // Replacing with a different integration seed set drops prior integration entries.
    const next = integrationSnippets([{ server: 'other-srv', policy: 'naive', tools: ['ping'] }]);
    const replaced = withIntegration(once, next);
    expect(replaced.byStack.integration).toEqual(next);
    expect(replaced.snippets.filter((s) => s.stack === 'integration')).toEqual(next);
  });
});
