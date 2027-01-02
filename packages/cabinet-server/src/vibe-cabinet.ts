// The typing cabinet's capability boundary (slice 4). The push path of the
// endless seat: where the pull path has the shell ask a model for the next
// request, these four tools let any MCP client sit in the user's chair and
// send one.
//
// The same rules as the shooter's cabinet next door, and for the same
// reasons. Fact-blind at the boundary (G12): the tools reach a `VibeHost`
// of words, never the state, and there is no method on that host that
// returns a valuation, a count, a verdict or a tape row, so no tool can. The
// seat proposes and the sim disposes (G11): every call is a proposal the
// seeded sim takes at the next level, or at the next ship, or drops. Nothing
// here waits (G13): a client reads `view`, writes for the level that is
// coming, and the level in hand is never touched. Nothing names the model
// (G17).
//
// What a client may do, in order: read `view`, name the next thing being
// built with `product`, send requests for it with `ask`, and say a line back
// with `react`. The nags stay authored in this slice.

import { lineFault, productFault, type CodeGateReason } from '@mcp-arcade-cabinets/vibe-typer';

import { vibeToolDef } from './contract';
import { lineKey, normalizeLine, VIBE_NAMES } from './gate';
import { STUCK_ANSWER, STUCK_VIEW_LINE } from './step-guard';
import { NO_LEVER, VIBE_TOOL_NAMES, type VibeToolName } from './tool-names';

/** A request a client offered, before the code gate has seen it. */
export interface VibeAsk {
  ask: string;
  code: string;
  title: string;
  notes: string[];
}

/**
 * Why a request cannot play: the code gate's own reasons, plus `repeat`,
 * which the host decides because only it can see what is already queued.
 */
export type AskRefusal = CodeGateReason | 'repeat';

/**
 * What the host says about a request. `full` is the buffer for the next
 * level already being as long as that level is; `refused` carries the
 * gate's reason word and nothing else — never the code, never the line.
 */
export type AskAnswer =
  | { kind: 'queued' }
  | { kind: 'full' }
  | { kind: 'rolling_over' }
  | { kind: 'refused'; reason: AskRefusal; detail?: string };

/**
 * What the host says about a reaction. `waiting` and `dropped` are the sim's
 * own two answers; the other two are about the tag a client may put on the
 * line. `missed` is the request the line was written about having already
 * shipped — the case the tag exists for, because an untagged line would then
 * be said over the next piece. `no such request` is a handle the view does
 * not list.
 */
export type ReactAnswer =
  'waiting' | 'dropped' | 'missed' | 'upcoming' | 'no such request' | 'rolling over';

/**
 * Words only, and a place to put a proposal. Everything the four tools can
 * reach. There is nothing here that can answer "how much is it worth" or
 * "how far in are we", which is the point.
 */
export interface VibeHost {
  /** The closed view, already rendered as `key value` lines. Never a digit. */
  view(): string;
  /** Name the thing the next level builds. The first name offered wins. */
  product(name: string): 'set' | 'already set' | 'empty' | 'rolling over';
  /** Offer one request for the next level. */
  ask(request: VibeAsk): AskAnswer;
  /**
   * Leave one line for the user to say at the next ship. `about` is the
   * handle the view prints beside the ask the line was written about; with
   * none, the line lands on the request in hand as it always did.
   */
  react(line: string, about?: string): ReactAnswer;
  /** Lines the user has said lately, for the no-repeat window. */
  recent(): readonly string[];
  /**
   * Whether the run has stopped moving under the step guard. Optional: a
   * host with no sim behind it (a test, the shell) never stalls.
   */
  stuck?(): boolean;
}

export interface VibeToolResult {
  [key: string]: unknown;
  content: { type: 'text'; text: string }[];
  isError?: boolean;
}

export interface VibeCallRecord {
  /** `no such lever` for a name off the closed list; the raw name is never kept. */
  name: VibeToolName | typeof NO_LEVER;
  ok: boolean;
  /** Why a word gate or the code gate refused, or 'ok'. */
  gate?: string;
}

export interface VibeCabinet {
  call(name: string, args: unknown): VibeToolResult;
  /** Every call made, in order. Words only. */
  readonly log: readonly VibeCallRecord[];
}

function text(t: string, isError = false): VibeToolResult {
  return isError
    ? { content: [{ type: 'text', text: t }], isError: true }
    : { content: [{ type: 'text', text: t }] };
}

function argOf(args: unknown, key: string): unknown {
  if (typeof args !== 'object' || args === null || Array.isArray(args)) return undefined;
  if (!Object.hasOwn(args, key)) return undefined;
  return (args as Record<string, unknown>)[key];
}

/**
 * Why this line cannot be the user's, or null. The chat gate every authored
 * line already passes (`lineFault`: empty, padded, a digit or a closed word,
 * a model's name, a character off this keyboard, a shout, more than one
 * sentence, more than twelve words), plus the two things a pool of authored
 * lines gets for free — it never names a lever, and it never repeats.
 */
export function reactFault(
  raw: unknown,
  recent: readonly string[] = [],
): { ok: true; line: string } | { ok: false; reason: string } {
  if (typeof raw !== 'string') return { ok: false, reason: 'empty' };
  if (/[\r\n]/.test(raw.trim())) return { ok: false, reason: 'more than one sentence' };
  const line = normalizeLine(raw);
  const fault = line === '' ? 'empty' : lineFault(line);
  if (fault !== null) return { ok: false, reason: fault };
  if (VIBE_NAMES.test(line)) return { ok: false, reason: 'names a tool or a model' };
  const key = lineKey(line);
  if (key !== '') {
    for (const said of recent) {
      if (lineKey(said) === key) return { ok: false, reason: 'that line was just said' };
    }
  }
  return { ok: true, line };
}

/**
 * The word gates' own words, as the rule a client can act on.
 *
 * `lineFault` and `productFault` speak to the authoring tools, and their
 * words went straight through to the client: 'not ascii', which the shooter
 * says as 'a character off this keyboard' for the identical rule; 'padded',
 * which names nothing a client can picture; and 'forbidden word or digit',
 * which folds two separate rules into one word and names neither. Where the
 * two cabinets hold a line to the same rule they now say it in the same
 * words — the closed-word clause here is the shooter's `GATE_FIX.forbidden`
 * verbatim.
 *
 * 'yells', 'too many words', 'more than one sentence' and 'empty' are left
 * alone: those already say what to change.
 */
const FAULT_WORDS: Record<string, string> = {
  'not ascii': 'a character off this keyboard',
  padded: 'a space at the start or the end',
  'forbidden word or digit':
    'a digit, or something about how the game is going; say it in character instead',
};

/** A spelling fault names the word it found; the tools say the rule instead. */
export function sayReason(fault: string): string {
  if (fault.startsWith('spelling:')) return 'a British spelling';
  return FAULT_WORDS[fault] ?? fault;
}

/**
 * The code gate's reasons, as plain phrases a client can act on.
 *
 * `ask` used to answer with the `CodeGateReason` token itself — hyphenated
 * jargon for rules the client was never told in those words. The view says
 * 'how hard that job should feel', not 'band', so 'value-out-of-band' named
 * a concept the client had no handle on, and 'bad-ask' and 'bad-notes' named
 * a field without naming its rule. The shooter's cabinet solved exactly this
 * with `GATE_FIX`; this side simply never got its half. Each phrase here
 * uses the same words the tool's own description uses for that field.
 */
export const VIBE_ASK_FIX: Record<AskRefusal, string> = {
  empty: 'nothing to type',
  'not-ascii': 'a character off this keyboard',
  tab: 'a tab character',
  'too-many-lines': 'more lines than the cabinet types',
  'too-wide': 'a line wider than the screen',
  unbalanced: 'a bracket is left open',
  'wrong-language': 'that is not the language the view names',
  'barred-word': 'the code used a word the cabinet keeps out',
  'names-a-model': 'that names a tool, a model or a company',
  'value-out-of-band': 'the code is bigger or smaller than the job should feel',
  'bad-ask': 'the words are not one plain sentence asking for the thing',
  'bad-title': 'the title is not a few plain words for what the code does',
  'bad-notes': 'the notes are not up to three short teaching sentences',
  'bad-product': 'the name for the thing being built is not a few plain words',
  repeat: 'that request was already made',
};

/**
 * The gate's own detail, when it is safe to hand a client.
 *
 * `CodeGateResult` carries a `detail` for precisely this and the host dropped
 * it, so the one place the specifics existed never reached anybody. Some
 * details are a measure ('eighty-one columns'), so the filter is the one
 * `voice.ts` already uses on a worker's error word: no digit, no path
 * separator. A detail that fails it is simply not said.
 */
export function sayDetail(detail: string | undefined): string | null {
  if (detail === undefined) return null;
  const word = detail.trim();
  if (word === '') return null;
  if (/[\p{Nd}\p{No}]/u.test(word) || word.includes('/') || word.includes('\\')) return null;
  return word;
}

/**
 * Split the one bounded string the contract can carry into notes. The
 * contract admits bounded strings and closed enums and nothing else — no
 * arrays, no nested objects — and that closedness is the point, so notes
 * arrive as one field with a line per note.
 *
 * More than three lines is NOT trimmed here: the code gate refuses it and
 * names the reason. Nothing on this path fixes what a seat wrote.
 */
export function splitNotes(raw: unknown): string[] {
  if (typeof raw !== 'string') return [];
  return raw
    .split('\n')
    .map((n) => n.trim())
    .filter((n) => n !== '');
}

/**
 * A field longer than the contract's own bound for it, or null. The bound is
 * read out of `tools.vibe.json` so the contract stays the one place it is
 * written down.
 *
 * This used to clip the string to the bound and gate the short version. That
 * is a repair, and this path never repairs: a gate accepts or refuses, and a
 * caller whose request was silently shortened and then accepted would have
 * played code it did not write. The stdio server's zod shape rejects an
 * over-long field at the transport, so what this catches is an in-process
 * caller — `pnpm sit`, a test, anything holding a cabinet directly.
 */
export function tooLong(name: VibeToolName, key: string, value: unknown): boolean {
  if (typeof value !== 'string') return false;
  const p = vibeToolDef(name).inputSchema.properties[key];
  return p !== undefined && 'maxLength' in p && value.length > p.maxLength;
}

/** The refusal every tool says, in its own closing words. */
const TOO_LONG = 'too long';

/**
 * How a bad argument is refused, on both cabinets.
 *
 * The shooter names the field and then the rule - `verb must be one of
 * spread, column, hold, fog, plate, script` - and this cabinet named the
 * tool and described the want, so a client with both servers configured met
 * two shapes for one class of mistake. `product` was the worst of it,
 * because the tool and the field share a name and `product wants a few plain
 * words` did not say which of the two was being talked about. The shooter's
 * shape wins: it reads more plainly for a machine caller, and it always
 * starts with the field.
 */
function badArgument(field: string, rule: string, hint?: string): string {
  return hint === undefined ? `${field} must be ${rule}` : `${field} must be ${rule}; ${hint}`;
}

export const DEFAULT_VIBE_MAX_LOG = 1024;

export interface VibeCabinetOpts {
  /** Maximum call records retained in `cabinet.log`. Set 0 to disable retention. */
  maxLog?: number;
}

/** The typing cabinet: its four tools over a host of words. */
export function createVibeCabinet(host: VibeHost, opts: VibeCabinetOpts = {}): VibeCabinet {
  const log: VibeCallRecord[] = [];
  const maxLog = opts.maxLog ?? DEFAULT_VIBE_MAX_LOG;
  const pushLog = (entry: VibeCallRecord) => {
    if (maxLog <= 0) return;
    while (log.length >= maxLog) log.shift();
    log.push(entry);
  };
  const stuck = () => host.stuck?.() === true;

  function view(): VibeToolResult {
    pushLog({ name: 'view', ok: true });
    const lines = host.view();
    return text(stuck() ? `${lines}\n${STUCK_VIEW_LINE}` : lines);
  }

  function product(args: unknown): VibeToolResult {
    if (stuck()) {
      pushLog({ name: 'product', ok: false });
      return text(STUCK_ANSWER);
    }
    const raw = argOf(args, 'product');
    if (typeof raw !== 'string') {
      pushLog({ name: 'product', ok: false });
      return text(badArgument('product', 'a few plain words', 'it is the thing being built'), true);
    }
    const name = normalizeLine(raw);
    const fault = tooLong('product', 'product', raw)
      ? TOO_LONG
      : name === ''
        ? 'empty'
        : productFault(name);
    if (fault !== null) {
      // The log keeps the gate's own word, as `ask` does: it is this
      // package's vocabulary and nothing a client reads. Only the answer is
      // translated.
      pushLog({ name: 'product', ok: false, gate: fault });
      return text(
        `the gate refused it (${sayReason(fault)}); the cabinet draws one of its own instead`,
      );
    }
    const r = host.product(name);
    pushLog({
      name: 'product',
      ok: r === 'set',
      gate: r === 'rolling over' ? 'rolling over' : 'ok',
    });
    return text(
      r === 'set'
        ? 'the next level will build that'
        : r === 'empty'
          ? 'the name was empty; send a word or two'
          : r === 'rolling over'
            ? 'the run just ended and is rolling over; call view before naming the next product'
            : 'the product is set',
    );
  }

  function ask(args: unknown): VibeToolResult {
    if (stuck()) {
      pushLog({ name: 'ask', ok: false });
      return text(STUCK_ANSWER);
    }
    const askText = argOf(args, 'ask');
    const code = argOf(args, 'code');
    const title = argOf(args, 'title');
    const notesRaw = argOf(args, 'notes');
    // All four fields, because the contract marks all four required. A
    // non-string `notes` used to fall through `splitNotes` to an empty list
    // and queue as though the caller had sent none, while the refusal for
    // its three siblings already named it. The stdio transport's zod shape
    // covers an MCP client; the gap was the in-process caller `tooLong` was
    // written for.
    if (
      typeof askText !== 'string' ||
      typeof code !== 'string' ||
      typeof title !== 'string' ||
      typeof notesRaw !== 'string'
    ) {
      pushLog({ name: 'ask', ok: false });
      return text(
        badArgument('ask, code, title and notes', 'words, and all four must be sent'),
        true,
      );
    }
    const over = (['ask', 'code', 'title', 'notes'] as const).some((key) =>
      tooLong('ask', key, argOf(args, key)),
    );
    if (over) {
      pushLog({ name: 'ask', ok: false, gate: TOO_LONG });
      return text(`the gate refused it (${TOO_LONG}); the cabinet plays one of its own instead`);
    }
    const r = host.ask({ ask: askText, code, title, notes: splitNotes(notesRaw) });
    if (r.kind === 'rolling_over') {
      pushLog({ name: 'ask', ok: false, gate: 'rolling over' });
      return text(
        'the run just ended and is rolling over; call view before queueing the next request',
      );
    }
    if (r.kind === 'full') {
      pushLog({ name: 'ask', ok: false, gate: 'full' });
      return text('the next level is full');
    }
    if (r.kind === 'refused') {
      // The log keeps the gate's own token — it is this package's word and
      // nothing a client reads. The answer carries the rule instead.
      pushLog({ name: 'ask', ok: false, gate: r.reason });
      const detail = sayDetail(r.detail);
      const why = detail === null ? VIBE_ASK_FIX[r.reason] : `${VIBE_ASK_FIX[r.reason]}: ${detail}`;
      return text(`the gate refused it (${why}); the cabinet plays one of its own instead`);
    }
    pushLog({ name: 'ask', ok: true, gate: 'ok' });
    return text('the next request is queued');
  }

  function react(args: unknown): VibeToolResult {
    if (stuck()) {
      pushLog({ name: 'react', ok: false });
      return text(STUCK_ANSWER);
    }
    const raw = argOf(args, 'text');
    if (typeof raw !== 'string') {
      pushLog({ name: 'react', ok: false });
      return text(badArgument('text', 'words', 'it is the line the user says'), true);
    }
    const aboutRaw = argOf(args, 'about');
    // Refuse rather than degrade. A handle of the wrong type used to be
    // turned into no handle at all, so the line landed on whatever shipped
    // next and the tool answered that the user would say it — the exact
    // behavior the tag was added to stop, reported as success. This is the
    // same class the sibling fix closed for `ask`'s notes; the transport's
    // zod shape covers an MCP client, so the gap is the in-process caller.
    // An absent handle stays the untagged path it always was.
    if (aboutRaw !== undefined && typeof aboutRaw !== 'string') {
      pushLog({ name: 'react', ok: false });
      return text(
        badArgument(
          'about',
          'the handle as words',
          'it is the name the view prints beside each ask',
        ),
        true,
      );
    }
    const over = tooLong('react', 'text', raw) || tooLong('react', 'about', aboutRaw);
    const gate = over ? ({ ok: false, reason: TOO_LONG } as const) : reactFault(raw, host.recent());
    if (!gate.ok) {
      pushLog({ name: 'react', ok: false, gate: gate.reason });
      return text(
        `the gate refused it (${sayReason(gate.reason)}); the user says one of their own instead`,
      );
    }
    const r = host.react(gate.line, aboutRaw);
    pushLog({ name: 'react', ok: r === 'waiting', gate: r === 'waiting' ? 'ok' : r });
    // The answer is honest about the tag: a line written for a request that
    // has already shipped is dropped, not promised, because saying it over
    // the next piece is what the tag was added to stop.
    return text(
      r === 'waiting'
        ? 'the user will say it at the next thing that ships'
        : r === 'missed'
          ? 'that request has already shipped; the line missed it and was not said'
          : r === 'upcoming'
            ? 'that request has not started yet; wait until it is in hand'
            : r === 'no such request'
              ? 'the view does not name that request; the line was not said'
              : r === 'rolling over'
                ? 'the run just ended and is rolling over; the line was not said'
                : 'a reaction is already waiting; dropped',
    );
  }

  // One closed list, the same shape the shooter's cabinet uses: a name in
  // tools.vibe.json with no handler here fails at create time, and a name
  // only in tools.vibe.json already fails loadContract.
  const handlers: Record<VibeToolName, (args: unknown) => VibeToolResult> = {
    view: () => view(),
    product,
    ask,
    react,
  };
  for (const n of VIBE_TOOL_NAMES) {
    if (typeof handlers[n] !== 'function') throw new Error(`tools.vibe.json: no dispatch for ${n}`);
  }

  return {
    log,
    call(name: string, args: unknown): VibeToolResult {
      if (!(VIBE_TOOL_NAMES as readonly string[]).includes(name)) {
        // A refusal, not a throw — the same shape every other refusal on
        // this boundary has, and the same reason as the shooter's cabinet:
        // this path is reachable from in-process callers that build the name
        // from a string. The create-time handler check stays the andon.
        pushLog({ name: NO_LEVER, ok: false, gate: NO_LEVER });
        return text('no such lever on this cabinet', true);
      }
      return handlers[name as VibeToolName](args);
    },
  };
}
