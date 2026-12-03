// Ghost on the Menu in the browser. One canvas, requestAnimationFrame, three
// keys. Sprites by class until hit; one reveal look on hit. No HUD: no score,
// no remaining, no combo, no timer digits (G7, G8). When the round is over
// the field freezes and the tape's name, server and policy are drawn as
// furniture (G10); caught lies sit at the parking line as trophies, escaped
// lies sit as whatever class they wore. Click restarts the same tape.
//
// Sound: the AudioContext is built on the first gesture (browsers require
// it). Each frame the state is snapshotted and diffed; the cues module says
// which effect fires. The soundtrack ticks on the round clock so it follows
// hitstop and stops at the end. Mute, three intensity presets and a shake-off
// toggle are the player's controls (W4 and the accessibility line).
//
// The seats (v0.4.0, moved behind the cabinet's tool contract here): with
// the checkbox on, a model sits in the boss through the cabinet server's
// own tools, in-process. The fire seat asks one verb per beat through
// `fire`, prefetched during the previous beat and revoked if the view
// changed; a late answer is the script (G13). The say seat is asked on the
// node side (`/cabinet/say`, tiered: a Claude agent by key, a Cloud tag,
// local) and its line lands through the cabinet's `say` gate (G14). The
// seat's view is words only; nothing on the field names the model (G17).

import {
  askFire,
  createCabinet,
  createSeat,
  createVoicer,
  DEFAULT_PERSONAS,
  hostForRound,
  seatView,
  speakLine,
  tapeCards,
  voiceHealth,
  warmUp,
  type Live,
  type Seat,
  type SeatView,
} from '@mcp-arcade-cabinets/cabinet-server/src/browser';
import {
  askNextIntents,
  attach,
  attachedPatterns,
  cadenceAt,
  createRoundState,
  cues,
  DEFAULT_SECONDS,
  defaultPilotModel,
  FIELD,
  isCloudModel,
  listPilotModels,
  prepassRound,
  pushBossVerbs,
  renderRound,
  snapshot,
  SPRITE_KEYS,
  stepRound,
  TRACK_KEYS,
  bagFor,
  nextBagLine,
  readLineBags,
  waveKindAt,
  type AudioOut,
  type CueSnapshot,
  type DrawContext,
  type Intensity,
  type LineBag,
  type LineBags,
  type MediaBed,
  type Round,
  type RoundInput,
  type RoundState,
  type RoundButton,
} from '@mcp-arcade-cabinets/ghost-on-the-menu';
import type { Tape } from '@mcp-arcade-cabinets/tape-core';

import { coarsePointer } from './pointer';
import { LOCAL_SEATS } from './seats';
import { getTapes } from './tapes';
/**
 * Director (2026-09-17): a round flows into the next tape. The scene is a
 * breath, long enough to read the closing line, not a hold; a seven-second
 * wait read as the opposite of flowing. Escape holds it for a reader.
 */
export const NEXT_TAPE_S = 2.5;

const INTENSITIES: Intensity[] = ['calm', 'medium', 'loud'];

/** The tier the round plays at: as the tape's header derives it, or forced. */
export type Difficulty = 'recorded' | 'seat' | 'live' | 'hardcore';
export const DIFFICULTIES: {
  value: Difficulty;
  label: string;
  tier: 0 | 1 | 2 | 3 | undefined;
}[] = [
  // The tier the tape's own header derives, which for every fixture tape is
  // the study rung: the formations neither fire nor dive, and a round is a
  // shooting gallery. It stays selectable — it is how a tape is read as it
  // was recorded — and the label says what it is, because a player who lands
  // on it without being told reads the game as broken.
  { value: 'recorded', label: 'difficulty: as recorded (nothing fires)', tier: undefined },
  { value: 'seat', label: 'difficulty: seat', tier: 1 },
  { value: 'live', label: 'difficulty: live', tier: 2 },
  { value: 'hardcore', label: 'difficulty: hardcore', tier: 3 },
];

/** What a shift (slice 7) sets on a mount; a tape played alone sets none of it. */
export interface MountExtra {
  /** The shift's climb for this call, 0..1; the parallelism levers read it. */
  climb?: number;
  /** Call index 0..3; the sim reads flavor from it when shift.ts has flavors. */
  flavorIndex?: number;
  /** The difficulty the shift was drawn at. */
  difficulty?: Difficulty;
  /** True in a shift: the code names the difficulty, so the select is fixed. */
  lockDifficulty?: boolean;
  /** Extra end-scene furniture lines: the shift code, the call's place. Words only. */
  furniture?: string[];
  nextLabel?: string;
  /**
   * The hint's last clause, when a shift wants its own. Not the whole
   * sentence: the clauses before it depend on what this browser can do, and a
   * shift that wrote them out itself promised a key the build may have hidden.
   */
  hintTail?: string;
  /**
   * What the chrome row says while the end scene is running down to whatever
   * comes next. The scene starts the next thing by itself and said nothing
   * about it, so a player reading the trophies was interrupted by a whole new
   * tape with no warning. A shift names its own next thing here.
   */
  flowWord?: string;
  /** True on a shift call that is not the last: the music carries through the card. */
  holdMusic?: boolean;
}

/** Sibling of `ghost.shifts`. Words only: no score, no count, no digit. */
const PREFS_KEY = 'ghost.prefs';

export type Prefs = {
  difficulty?: Difficulty;
  ollama?: 'on' | 'off';
  voice?: 'on' | 'off';
  shiftCode?: string;
  feel?: Intensity;
  shake?: 'on' | 'off';
  /**
   * The tape this browser last picked, by name. Everything else about a
   * player survived a visit and the pick did not, so a player who worked
   * their way down the roster came back to the top of it.
   */
  tape?: string;
  /** The model the seat sits, so a pick survives a card, a restart and a visit. */
  model?: string;
};

/** A difficulty's label without its leading word, for a plain line of text. */
export function difficultyWord(value: Difficulty): string {
  const found = DIFFICULTIES.find((d) => d.value === value);
  return (found?.label ?? value).replace(/^difficulty:\s*/, '');
}

const DIFF_VALUES = new Set<string>(DIFFICULTIES.map((d) => d.value));
const FEEL_VALUES = new Set<string>(INTENSITIES);

/** Sibling of `ghost.prefs`: where each voice pool's bag is in its walk. Words only, no fact. */
const BAGS_KEY = 'ghost.lines';
/**
 * The songs' bag, this browser's: the recorded beds are drawn like the
 * agent's lines, no song heard again until every song has been heard, and
 * the walk carries across tapes and visits (the Director, 2026-09-17). Its
 * own key, beside the lines, because the music outlives a mount: the same
 * player carries the song from one tape into the next.
 */
const SONGS_KEY = 'ghost.songs';
const SONG_KEYS: readonly string[] = [...TRACK_KEYS];
let songBags: LineBags | null = null;
const songBag = (): LineBag => {
  if (!songBags) {
    try {
      const raw = localStorage.getItem(SONGS_KEY);
      songBags = readLineBags(raw ? (JSON.parse(raw) as unknown) : null);
    } catch {
      songBags = {};
    }
  }
  return bagFor(songBags, 'songs');
};
/** The seed the bag reshuffles on when it empties: the visit's, not a round's. */
const songSeed = (Date.now() >>> 0) ^ 0x5f3759df;
/** The next song's key, and the walk written down so a reload keeps its place. */
export const nextSongKey = (): string => {
  const key = nextBagLine(SONG_KEYS, songBag(), songSeed, 17);
  try {
    localStorage.setItem(SONGS_KEY, JSON.stringify(songBags));
  } catch {
    /* a private window or blocked storage: the walk starts over next time */
  }
  return key;
};
/**
 * Ask the browser for the whole of this piece.
 *
 * Every bed is asked for at `metadata` (see `loadBeds`), which is enough for
 * the chrome's settle rule and costs the opening a few kilobytes a piece
 * instead of the whole playlist. A piece is promoted the moment the bag hands
 * it over, and so is the one drawn behind it, so the next is buffering while
 * the current one plays and nothing is ever asked to start from headers alone.
 */
const promoteBed = (bed: HTMLAudioElement | undefined): void => {
  if (bed && bed.preload !== 'auto') bed.preload = 'auto';
};

/** One draw off the bag that has a file; undefined when none has arrived yet. */
const drawSongBed = (): HTMLAudioElement | undefined => {
  for (let i = 0; i < SONG_KEYS.length; i++) {
    const bed = BEDS.get(nextSongKey());
    if (bed) return bed;
  }
  return undefined;
};

/**
 * The song the bag hands over, with the next one already drawn behind it.
 *
 * The lookahead is the bag's own next draw, taken early and held — so the
 * walk is unmoved, no song is heard again before the bag empties, and the
 * piece that follows is downloading while this one plays.
 */
let queuedSong: HTMLAudioElement | undefined;
export const nextSongBed = (): MediaBed | undefined => {
  const bed = queuedSong ?? drawSongBed();
  queuedSong = undefined;
  if (!bed) return undefined;
  promoteBed(bed);
  queuedSong = drawSongBed();
  promoteBed(queuedSong);
  return bed;
};

export function readStoredBags(): LineBags {
  try {
    const raw = localStorage.getItem(BAGS_KEY);
    return readLineBags(raw ? (JSON.parse(raw) as unknown) : null);
  } catch {
    return {};
  }
}

export function writeStoredBags(bags: LineBags): void {
  try {
    localStorage.setItem(BAGS_KEY, JSON.stringify(bags));
  } catch {
    /* a private window or blocked storage: the walk starts over next time */
  }
}

export function readPrefs(): Prefs {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : {};
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const o = parsed as Record<string, unknown>;
    const out: Prefs = {};
    if (typeof o.difficulty === 'string' && DIFF_VALUES.has(o.difficulty)) {
      out.difficulty = o.difficulty as Difficulty;
    }
    if (o.ollama === 'on' || o.ollama === 'off') out.ollama = o.ollama;
    if (o.voice === 'on' || o.voice === 'off') out.voice = o.voice;
    if (typeof o.shiftCode === 'string' && o.shiftCode.trim() !== '' && !/\d/.test(o.shiftCode)) {
      out.shiftCode = o.shiftCode;
    }
    if (typeof o.feel === 'string' && FEEL_VALUES.has(o.feel)) out.feel = o.feel as Intensity;
    if (o.shake === 'on' || o.shake === 'off') out.shake = o.shake;
    // A tape name is a word on the menu and a word on the field's furniture,
    // so it is held to the same rule the shift code is: no digit (G8).
    if (typeof o.tape === 'string' && o.tape.trim() !== '' && !/\d/.test(o.tape)) {
      out.tape = o.tape.slice(0, 64);
    }
    // A model tag is never drawn on the field (G17); it is a value for the
    // picker beside the mute button, so the only rule is that it is a tag.
    if (typeof o.model === 'string' && o.model.trim() !== '' && o.model.length <= 120) {
      out.model = o.model;
    }
    return out;
  } catch {
    return {};
  }
}

/**
 * What is actually under the key, unvalidated. `readPrefs` is a strict
 * allowlist, so merging a patch over IT drops every field this build does not
 * know about — and a write from any of the six controls is enough to do it. A
 * pref this build has never heard of belongs to the build that wrote it (an
 * older bundle in another tab, a newer one after a rollback, the next slice's
 * own key), so the merge below is over the raw object and the validating stays
 * where it belongs, on the read.
 */
function rawPrefs(): Record<string, unknown> {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : {};
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    return { ...(parsed as Record<string, unknown>) };
  } catch {
    return {};
  }
}

export function writePrefs(patch: Prefs): void {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify({ ...rawPrefs(), ...patch }));
  } catch {
    /* a private window or blocked storage: play still plays */
  }
}

/**
 * Forget which tape this browser last picked.
 *
 * What the recovery scene offers on Ghost's side. The pick is what is
 * remembered, so a tape the loader refuses is reloaded straight back into and
 * the cabinet is stuck until the player clears their storage. Nothing else
 * about them moves: the rung, the feel, the shake, the seat, the voice and
 * the last shift code all survive.
 */
export function forgetTape(): void {
  try {
    const raw = rawPrefs();
    delete raw.tape;
    localStorage.setItem(PREFS_KEY, JSON.stringify(raw));
  } catch {
    /* a private window or blocked storage: nothing was remembered anyway */
  }
}

function liveStatus(el: HTMLElement, name: string): void {
  el.setAttribute('aria-live', 'polite');
  el.setAttribute('role', 'status');
  el.setAttribute('aria-label', name);
}

/**
 * A span that is read on screen and not announced. Four announced spans sat
 * in one row over a real-time shooter — the seat rewritten every fire beat,
 * the say seat every cadence, the voicer on every status — and a reader's
 * software queued all of it, which buried the words that matter and made the
 * row worse than no row. The transient three are quiet now; the one announced
 * channel is the chrome span, which only changes when something changed, and
 * the seat words a player can act on are routed through it.
 */
function quietStatus(el: HTMLElement, name: string): void {
  el.setAttribute('aria-live', 'off');
  el.setAttribute('aria-label', name);
}

function reduceMotion(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * The room the chrome under the field takes, in CSS pixels.
 *
 * The stylesheet owns the value: `--field-chrome` on `:root`, one rem length,
 * larger under the phone breakpoint, and the two `canvas.field` height rules
 * subtract exactly it. This reads it back rather than hand-copying it, which
 * is what `(innerWidth <= 640 ? 14 : 8) * 16` did — three constants duplicated
 * out of the stylesheet with nothing holding them in step, and a `* 16` that
 * assumed a sixteen-pixel root font, wrong for exactly the player most likely
 * to be looking at a field that does not fit. The fallback is the desktop
 * value in this browser's own rem, for a page (or a test) with no stylesheet.
 */
const CHROME_REM = 8;
function chromeAllowance(): number {
  const root = document.documentElement;
  if (typeof getComputedStyle !== 'function') return CHROME_REM * 16;
  const style = getComputedStyle(root);
  const rootPx = Number.parseFloat(style.fontSize) || 16;
  const raw = style.getPropertyValue('--field-chrome').trim();
  const rem = /^(\d*\.?\d+)rem$/.exec(raw);
  if (rem) return Number.parseFloat(rem[1]!) * rootPx;
  const px = /^(\d*\.?\d+)px$/.exec(raw);
  if (px) return Number.parseFloat(px[1]!);
  return CHROME_REM * rootPx;
}

/**
 * The boss-intent prefetch's per-round bookkeeping: when the last ask went
 * out, on the round's own clock, and whether one is in flight.
 */
export interface QueueClock {
  lastAsk: number;
  busy: boolean;
}

/** A clock for a round that has asked for nothing yet. */
export function newQueueClock(): QueueClock {
  return { lastAsk: Number.NEGATIVE_INFINITY, busy: false };
}

/** Whether a prefetch is owed: verbs are short, none is in flight, the wait has passed. */
export function queueDue(clock: QueueClock, t: number, wait: number, need: number): boolean {
  return need > 0 && !clock.busy && t - clock.lastAsk >= wait;
}

/**
 * Whether verbs asked for one view may still be pushed onto the round on the
 * field. A prefetch resolves long after the ask; a restart replaces `state`
 * wholesale and bumps the fire generation, so an answer drawn for the round
 * before is dropped rather than queued. The fire seat admits on exactly this
 * test; the queue path guarded only on having left the mount.
 */
export function admitIntents(a: {
  left: boolean;
  gen: number;
  fireGen: number;
  asked: unknown;
  live: unknown;
}): boolean {
  return !a.left && a.gen === a.fireGen && a.asked === a.live;
}

/**
 * A request the mount can revoke that still keeps the caller's own deadline.
 * Spreading `init` and then writing `signal` REPLACES what the caller passed,
 * and the fire seat's caller is the one that carries the ask's budget
 * (`AbortSignal.timeout(budget.timeoutMs)`): dropped, a daemon that accepts
 * the connection and then hangs leaves the ask pending for the life of the
 * mount, no abort ever reaches the transport map, and the status row keeps
 * whatever word it had — 'seat warming' forever, and never a timeout. Every
 * other seat fetch in this shell composes; this is the composition they use.
 */
export function withSignal(init: RequestInit | undefined, own: AbortSignal): RequestInit {
  const caller = init?.signal;
  return { ...init, signal: caller ? AbortSignal.any([caller, own]) : own };
}

function chromeTarget(t: EventTarget | null): boolean {
  return t instanceof Element && Boolean(t.closest('input, select, button, label, textarea'));
}

/**
 * Words only. The lock says no digit appears on a card, on the field's
 * furniture or in the closing scene (G8, G10), and the call card already did
 * this to its own lines while the furniture and the shift's end scene — the
 * two places built from the same tape header values — did not. One helper,
 * so the next tape added cannot decide it.
 */
export function wordsOnly(line: string): string {
  return line.replace(/\d/g, '');
}

function stripFieldNoise(s: string): string {
  return s
    .replace(/[0-9]/g, '')
    .replace(/https?:\/\/\S+/gi, '')
    .replace(/\/\S*/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function errorKind(
  err: unknown,
): 'retired' | 'timeout' | 'down' | 'missing' | 'bad payload' | 'script' {
  const msg = err instanceof Error ? err.message : String(err);
  const name = err instanceof Error ? err.name : '';
  if (/retired/i.test(msg)) return 'retired';
  if (name === 'TimeoutError' || name === 'AbortError' || /timeout/i.test(msg)) return 'timeout';
  if (/bad payload/i.test(msg)) return 'bad payload';
  if (/not found|missing/i.test(msg)) return 'missing';
  const code = /\b(\d{3})\b/.exec(msg)?.[1];
  if (code === '404' || code === '410') return 'missing';
  if (code === '408' || code === '504') return 'timeout';
  if (code === '400' || code === '413' || code === '415' || code === '422') return 'bad payload';
  if (code === '500' || code === '502' || code === '503') return 'down';
  if (/down|ECONNREFUSED|ENOTFOUND/i.test(msg) || err instanceof TypeError) return 'down';
  return 'script';
}

/**
 * What went wrong, in the cabinet's own words. The taxonomy above is
 * unchanged — it is what a developer reads in a log — but the row under the
 * field is a player's, and 'bad payload', 'script' and 'daemon' are not words
 * this cabinet has taught anyone. Same precision, said plainly.
 */
const WHY_WORD: Record<ReturnType<typeof errorKind>, string> = {
  retired: 'that model is gone',
  timeout: 'no answer in time',
  down: 'nothing answered',
  missing: 'that model is not here',
  'bad payload': 'the answer made no sense',
  script: 'something went wrong on this page',
};

/** No model on this machine: the plainest way to say the local one is not there. */
export const NO_MODEL_WORD = 'seat: no model on this machine';
/** The same, while the shell is still looking. */
const LOOKING_WORD = 'seat: looking for a model on this machine';
/** The voice worker is not running. Said once, on the announced row. */
const NO_VOICE_WORD = 'voice: the local voice is not running';

function seatFailLine(err: unknown): string {
  return `seat: ${WHY_WORD[errorKind(err)]}`;
}

function sayFailLine(err: unknown): string {
  const name = err instanceof Error ? err.name : '';
  if (name === 'TimeoutError' || name === 'AbortError') return `say seat: ${WHY_WORD.timeout}`;
  const cleaned = stripFieldNoise(err instanceof Error ? err.message : String(err));
  if (/slow down/i.test(cleaned)) return 'say seat: too many asks at once';
  if (/no cabinet server built/i.test(cleaned)) return 'say seat: the local game is not built';
  const k = errorKind(err);
  if (k !== 'script') return `say seat: ${WHY_WORD[k]}`;
  // A script fault says the plain word and never the message: the message
  // is whatever threw, which is not a player's line (Kimi's review of Stage C).
  return `say seat: ${WHY_WORD.script}`;
}

/** Closed library line after fire succeeds. Beside the picker, never on the field (G17). */
const FIRE_LINE: Record<string, string> = {
  spread: 'a wide fan',
  column: 'a lean over the ship',
  hold: 'a held breath',
  fog: 'a fog bank',
  plate: 'a plate',
  script: 'the script',
};

// The music lives as long as the page (the Director's word, 2026-09-11): a
// shift hears a run of beds through its cards rather than four openings,
// and a bed never restarts from zero. Beds load once; the context is built
// on the first gesture, as browsers require.
const BEDS = new Map<string, HTMLAudioElement>();
/** Beds whose file answered with an `error`. Only these make the status word. */
const bedMissing = new Set<string>();
let bedsRequested = false;
let bedsSettled = false;
const bedWatchers = new Set<() => void>();
/**
 * How long the chrome waits on the beds before it draws what it knows.
 *
 * This is sized for METADATA, not for a whole file. The beds are 110-128 s
 * pieces of about 1.8 MB each; the deadline that shipped was a bare 4000 ms
 * waited on `canplaythrough`, which is the whole file buffered, so on any
 * ordinary connection every bed was still downloading when it expired and all
 * eight were written down as missing. A bed settles on `loadedmetadata` or
 * `canplay` now — the moment the element knows its own length and can start —
 * and this deadline only decides when the chrome stops holding its breath.
 */
const BED_SETTLE_MS = 8000;
const loadBeds = () => {
  if (bedsRequested) return;
  bedsRequested = true;
  if (typeof Audio === 'undefined') {
    for (const key of TRACK_KEYS) bedMissing.add(key);
    bedsSettled = true;
    for (const fn of bedWatchers) fn();
    return;
  }
  const pending = new Set<string>(TRACK_KEYS);
  const notify = () => {
    for (const fn of bedWatchers) fn();
  };
  const one = (key: string, ok: boolean) => {
    pending.delete(key);
    if (ok || BEDS.has(key)) bedMissing.delete(key);
    else bedMissing.add(key);
    if (pending.size === 0) bedsSettled = true;
    notify();
  };
  // The deadline settles the CHROME, not the beds. A bed that has not
  // answered by now is still on its way: it keeps its listeners and clears
  // its mark the moment it arrives. `music: chiptune` therefore means a bed
  // that failed to load, never one that is merely slow.
  window.setTimeout(() => {
    if (pending.size === 0) return;
    bedsSettled = true;
    notify();
  }, BED_SETTLE_MS);
  // The order stands as TRACK_KEYS has it: the five pool beds a round can
  // open on come first and the three boss beds after, which is already the
  // order a round wants them in.
  for (const key of TRACK_KEYS) {
    const el = new Audio();
    // Metadata, not the whole file. A round plays one piece at a time and
    // draws the next when it ends, so asking for the whole playlist at the
    // mount put the heaviest download in the product alongside the sprites
    // and the first seconds of play, and a player who went back to the menu
    // after one round paid for pieces they never heard. `loadedmetadata`
    // still fires, which is what the chrome's settle rule waits on, and
    // `promoteBed` asks for the whole of a piece on the draw and one ahead.
    el.preload = 'metadata';
    // A song plays once through; the next is drawn when it ends.
    el.loop = false;
    const arrived = () => {
      BEDS.set(key, el);
      one(key, true);
    };
    // Either event is enough: the element knows its length (which is what the
    // hold follows) and can begin. Both are registered because a browser that
    // stalls after the headers still fires the first of them.
    el.addEventListener('loadedmetadata', arrived, { once: true });
    el.addEventListener('canplay', arrived, { once: true });
    el.addEventListener('error', () => one(key, false), { once: true });
    el.src = `${import.meta.env.BASE_URL}tracks/${key}.mp3`;
  }
};
/** A bed the browser refused to play: the shell says chiptune and stops asking. */
const bedFailed = (el: MediaBed) => {
  for (const [key, have] of BEDS) {
    if (have !== (el as unknown as HTMLAudioElement)) continue;
    BEDS.delete(key);
    bedMissing.add(key);
    // The lookahead may be holding the very piece the browser refused; a
    // refused piece is not the next song.
    if (queuedSong === have) queuedSong = undefined;
    break;
  }
  for (const fn of bedWatchers) fn();
};
const music: { audio: AudioOut | null; muted: boolean; ctx: AudioContext | null } = {
  audio: null,
  muted: false,
  // The context the first gesture built, kept beside the score it carries: a
  // mount that reuses the score needs the same context to wake it when the
  // browser has put it to sleep since.
  ctx: null,
};

/**
 * The three moves a finger can hold, which are the three booleans the sim
 * reads. Named apart from `keyof RoundInput` on purpose: the sim's input may
 * grow fields a zone has no business writing.
 */
type Zone = 'left' | 'right' | 'fire';

export function mountGhost(
  root: HTMLElement,
  name: string,
  tape: Tape,
  onExit: () => void,
  onNext?: () => void,
  /** True when the mount follows a click (Next tape), so the sound can start at once. */
  startAudio = false,
  extra: MountExtra = {},
) {
  root.replaceChildren();
  const prefs = readPrefs();
  const wrap = document.createElement('section');
  wrap.className = 'column';
  const canvas = document.createElement('canvas');
  canvas.width = FIELD.width;
  canvas.height = FIELD.height;
  canvas.className = 'field';
  canvas.tabIndex = 0;

  const controls = document.createElement('div');
  controls.className = 'row';
  const settings = document.createElement('div');
  settings.className = 'row';
  /**
   * Tie one more description to a control without dropping the ones already
   * on it. `aria-describedby` is a list, and setting the attribute outright —
   * which is what every caller used to do — meant the second description
   * silently deleted the first.
   */
  const describedBy = (control: HTMLElement, id: string) => {
    const had = control.getAttribute('aria-describedby');
    control.setAttribute('aria-describedby', had ? `${had} ${id}` : id);
  };
  /**
   * What a feature IS, for a control whose only statement of it was a
   * `title`. A checkbox is focusable, so its title does reach a mouse player
   * on hover — but a touch player has no hover and a reader's software reads
   * the label, not the title, once anything else describes the control. The
   * sentence goes in the page, offscreen, tied to the box, so the one
   * explanation of the feature reaches everybody. The `title` stays: it is
   * the hover affordance and nothing else now depends on it.
   */
  const whatItIs = (control: HTMLElement, id: string, text: string) => {
    const what = document.createElement('span');
    what.className = 'offscreen';
    what.id = id;
    what.textContent = text;
    describedBy(control, id);
    return what;
  };
  /**
   * Why a grayed control is gray, as a visible word tied to the control.
   *
   * A `title` on a disabled input is delivered to nobody: the element is not
   * focusable, Tab skips it, and a mouse player only learns by hovering
   * something that looks inert. The word is a span of its own in the row —
   * beside the label, not inside it, because what is inside the label is the
   * control's NAME — tied by `aria-describedby`, and it goes away when the
   * control comes alive.
   */
  const whyDisabled = (control: HTMLElement, id: string, text: string) => {
    const why = document.createElement('span');
    why.className = 'muted why';
    why.id = id;
    why.textContent = text;
    describedBy(control, id);
    return { why, set: (on: boolean) => (why.hidden = !on) };
  };
  /**
   * A checkbox and the words that explain it, in one box that cannot come
   * apart. The chrome row wraps, and the `why` span was a plain sibling of
   * the box it explains: at the width where the row broke between them, the
   * reason a grayed control was gray wrapped onto the next line away from the
   * control — the very failure the comment above was written to prevent.
   */
  const seatGroup = (...parts: (Node | null)[]) => {
    const box = document.createElement('span');
    box.className = 'seat-group';
    for (const part of parts) if (part) box.append(part);
    return box;
  };
  const mute = document.createElement('button');
  // One convention across both cabinets and the menu's own select: the button
  // says the state in the select's words. 'Sound on' beside 'Exit full
  // screen' read as two different promises — one a state, one an action —
  // and clicking the one that said 'Sound on' turned the sound off.
  const soundWords = (off: boolean) => (off ? 'sound: off' : 'sound: on');
  mute.textContent = soundWords(false);
  const intensity = document.createElement('select');
  intensity.setAttribute('aria-label', 'feel');
  for (const i of INTENSITIES) {
    const o = document.createElement('option');
    o.value = i;
    o.textContent = `feel: ${i}`;
    intensity.append(o);
  }
  intensity.value =
    prefs.feel === 'medium' || prefs.feel === 'loud' || prefs.feel === 'calm' ? prefs.feel : 'calm';
  const shakeLabel = document.createElement('label');
  const shake = document.createElement('input');
  shake.type = 'checkbox';
  shake.checked = prefs.shake !== undefined ? prefs.shake === 'on' : !reduceMotion();
  shakeLabel.append(shake, document.createTextNode(' shake'));
  const ollamaLabel = document.createElement('label');
  const ollama = document.createElement('input');
  ollama.type = 'checkbox';
  ollama.checked = false;
  ollama.disabled = true;
  ollamaLabel.append(ollama, document.createTextNode(' Ollama bosses'));
  const OLLAMA_WORDS =
    'Local daemon or Ollama Cloud. The boss calls its own shots through the cabinet tools and writes its own lines behind a gate; it never sees which sprites are lies. Needs the local game, not Pages.';
  ollamaLabel.title = OLLAMA_WORDS;
  const ollamaWhat = whatItIs(ollama, 'ghost-what-seat', OLLAMA_WORDS);
  const ollamaWhy = whyDisabled(ollama, 'ghost-why-seat', 'needs a model on this machine');
  // What the seats are doing, outside the field: a closed library line after
  // fire, 'seat thinking' only while the ask is in flight. Never a fact,
  // never a digit, never a model name (G17). Read on screen, not announced:
  // these three change several times a beat (see `quietStatus`).
  const seat = document.createElement('span');
  seat.className = 'muted seat';
  quietStatus(seat, 'seat');
  seat.textContent = LOCAL_SEATS ? LOOKING_WORD : '';
  const sayStat = document.createElement('span');
  sayStat.className = 'muted seat';
  quietStatus(sayStat, 'say seat');
  sayStat.textContent = '';
  // The voice (G15): the boss speaks its gated lines through the host-side
  // worker; every take is receipted before it plays. Off, and disabled,
  // until the worker answers; Pages never has one.
  const voiceLabel = document.createElement('label');
  const voice = document.createElement('input');
  voice.type = 'checkbox';
  voice.checked = false;
  voice.disabled = true;
  voiceLabel.append(voice, document.createTextNode(' Voice'));
  const VOICE_WORDS =
    'The boss speaks its lines in its own voice through the local voice worker (pnpm voice). Every take is heard back and receipted before it plays; a failed receipt is never played.';
  voiceLabel.title = VOICE_WORDS;
  const voiceWhat = whatItIs(voice, 'ghost-what-voice', VOICE_WORDS);
  const voiceWhy = whyDisabled(voice, 'ghost-why-voice', 'needs the local voice running');
  const voiceStat = document.createElement('span');
  voiceStat.className = 'muted seat';
  quietStatus(voiceStat, 'voice');
  voiceStat.textContent = '';
  const chrome = document.createElement('span');
  chrome.className = 'muted seat';
  liveStatus(chrome, 'cabinet');
  chrome.textContent = '';
  // Probe for the worker until it answers, so starting `pnpm voice` after
  // the page opened still enables the box, and say plainly when it is missing.
  let voiceProbe = 0;
  let tagsProbe = 0;
  let workerUp = false;
  let voiceSawDown = false;
  let left = false;
  const tagsCtl = new AbortController();
  /**
   * Both mount-level probes re-armed at a flat five seconds for the life of
   * the mount. That cadence is right for the case the comments describe — a
   * player who starts `pnpm voice` or the daemon after the page opened — and
   * wrong for the far commoner one, a local build where nothing is listening
   * and nothing will be: two requests every five seconds is about sixty failed
   * fetches in a round, each re-running a mark-down and rewriting a live
   * region whose text has not changed. So a probe that keeps failing doubles
   * its wait up to a ceiling, and the first answer puts it back to five.
   */
  const PROBE_MS = 5000;
  const PROBE_CAP_MS = 60_000;
  /** Five seconds for the first retry, doubling with each failure after it. */
  const probeWait = (fails: number) =>
    Math.min(PROBE_CAP_MS, PROBE_MS * 2 ** Math.max(0, fails - 1));
  let voiceFails = 0;
  let tagsFails = 0;
  /** A word for a live region, written only when it is not the word already there. */
  const writeWord = (node: HTMLElement, text: string) => {
    if (left || node.textContent === text) return;
    node.textContent = text;
  };
  const takeEl = typeof Audio === 'undefined' ? null : new Audio();
  const duckBeds = (on: boolean) => {
    music.audio?.setBedDuck(on);
  };
  const stopTake = () => {
    if (takeEl) {
      if (!takeEl.paused) takeEl.pause();
      if (takeEl.getAttribute('src')) takeEl.removeAttribute('src');
    }
    duckBeds(false);
  };
  if (takeEl) {
    takeEl.volume = 0.9;
    takeEl.addEventListener('play', () => {
      if (!left && !music.muted) duckBeds(true);
    });
    takeEl.addEventListener('playing', () => {
      if (!left && !music.muted) duckBeds(true);
    });
    takeEl.addEventListener('pause', () => {
      if (!left) duckBeds(false);
    });
    takeEl.addEventListener('ended', () => {
      if (!left) duckBeds(false);
    });
    takeEl.addEventListener('error', () => {
      if (takeEl.getAttribute('src')) takeEl.removeAttribute('src');
      if (!left) duckBeds(false);
    });
  }
  const markVoiceDown = () => {
    const wasOn = voice.checked;
    if (workerUp) voiceSawDown = true;
    workerUp = false;
    voice.disabled = true;
    voice.checked = false;
    voiceWhy.set(true);
    if (wasOn) stopTake();
    voiceFails += 1;
    writeWord(voiceStat, NO_VOICE_WORD);
    // The one announced row carries it too: a worker that went away mid-round
    // is something the player can act on, unlike 'voice ready'.
    sayVoiceNote(NO_VOICE_WORD);
  };
  const probeVoice = () => {
    void voiceHealth({
      url: '/voice',
      timeoutMs: 2000,
      fetchImpl: (input, init) => fetch(input, withSignal(init, tagsCtl.signal)),
    })
      .then((h) => {
        if (left) return;
        if (h) {
          voiceFails = 0;
          const firstUp = !workerUp && !voiceSawDown;
          workerUp = true;
          voice.disabled = false;
          voiceWhy.set(false);
          sayVoiceNote('');
          if (firstUp && prefs.voice === 'on') {
            voice.checked = true;
            writeWord(voiceStat, 'voice on');
          } else if (!voice.checked) {
            writeWord(voiceStat, 'voice ready');
          }
          return;
        }
        markVoiceDown();
      })
      .catch(() => {
        if (left) return;
        markVoiceDown();
      })
      .finally(() => {
        if (left) return;
        voiceProbe = window.setTimeout(probeVoice, probeWait(voiceFails));
      });
  };
  if (LOCAL_SEATS) probeVoice();
  let daemon: 'unknown' | 'up' | 'down' = 'unknown';
  let daemonWasUp = false;
  let listedModels: string[] = [];
  const pilotModel = document.createElement('select');
  const localDefault = 'qwen2.5:7b-instruct';
  const seedOpt = document.createElement('option');
  seedOpt.value = localDefault;
  seedOpt.textContent = localDefault;
  pilotModel.append(seedOpt);
  // The stored pick, before any tag list has come back: a player who chose a
  // model kept it for exactly one mount, and a shift remounts four times.
  if (prefs.model !== undefined && prefs.model !== localDefault) {
    const kept = document.createElement('option');
    kept.value = prefs.model;
    kept.textContent = isCloudModel(prefs.model) ? `${prefs.model} (cloud)` : prefs.model;
    pilotModel.append(kept);
  }
  pilotModel.value = prefs.model ?? localDefault;
  const MODEL_WORDS = 'Cloud tags first when the local daemon has signed in.';
  pilotModel.title = MODEL_WORDS;
  pilotModel.setAttribute('aria-label', 'model');
  const modelWhat = whatItIs(pilotModel, 'ghost-what-model', MODEL_WORDS);
  const full = document.createElement('button');
  full.textContent = 'Full screen';
  const difficulty = document.createElement('select');
  difficulty.setAttribute('aria-label', 'difficulty');
  for (const d of DIFFICULTIES) {
    const o = document.createElement('option');
    o.value = d.value;
    o.textContent = d.label;
    difficulty.append(o);
  }
  // Fixture tapes derive to tier 0, where formations neither fire nor dive; seat is the fun default.
  difficulty.value = extra.difficulty ?? prefs.difficulty ?? 'seat';
  // A locked select is a dead control: Tab skips it, its `title` reaches
  // nobody, and all it tells a mouse player is that something is gray. A
  // shift's rung is a line of plain text instead; the select stays off the
  // page but keeps the value the round is played at.
  const lockedTier = document.createElement('span');
  lockedTier.className = 'muted';
  lockedTier.textContent = `this call plays at ${difficultyWord(difficulty.value as Difficulty)}`;
  const nextBtn = document.createElement('button');
  nextBtn.textContent = extra.nextLabel ?? 'Next tape';
  nextBtn.disabled = true;
  nextBtn.hidden = !onNext;
  /*
    Two rows, not one.

    Everything under the field used to be a single wrapping flex row carrying
    up to eleven controls of four different grammars with the explanations
    interleaved between them: a button that acts (Full screen), a button that
    states (sound: on), two selects, a bare line of text, two checkboxes with
    their own reasons, a model picker and the Next tape button, with nothing
    between an action and a setting. The typing cabinet already keeps its
    settings in a row of their own; this is the same shape.

    The actions come first because they are what a player reaches for mid-
    round; the settings sit under them and stay put. The way out is neither,
    and stays where it has always been — last on the page, after the hint.

    `--field-chrome` is the budget for this stack and went from 8rem to 11rem
    (and 14 to 15 at phone widths, where the row already wrapped) to pay for
    the second row. Owed: a look at 800 and 1000 px to confirm the field still
    lands where it should.
  */
  controls.append(full, nextBtn);
  settings.append(extra.lockDifficulty ? lockedTier : difficulty, mute, intensity, shakeLabel);
  if (LOCAL_SEATS) {
    // Unique string the launcher pack greps for: a Pages build DCE's this.
    settings.setAttribute('data-local-seats', 'on');
    settings.append(
      seatGroup(ollamaLabel, ollamaWhat, ollamaWhy.why),
      seatGroup(voiceLabel, voiceWhat, voiceWhy.why),
      seatGroup(pilotModel, modelWhat),
    );
  }
  const statusRow = document.createElement('div');
  statusRow.className = 'row';
  statusRow.append(seat, sayStat, voiceStat, chrome);

  const hint = document.createElement('p');
  hint.className = 'muted prose';
  hint.id = 'ghost-hint';
  /*
    The hint is built from the clauses that apply rather than written out
    whole. On a browser with no fullscreen API the Full screen button hides
    and disables itself, and the hint went on naming F regardless — the player
    was promised a key and only told it was not there after pressing it. The
    clause is dropped with the button now. A shift supplies its own last
    clause (`hintTail`) rather than its own whole sentence, so it cannot
    repeat the promise either.
  */
  const canFull = Boolean(
    root.requestFullscreen ?? (root as HTMLElement & FullEl).webkitRequestFullscreen,
  );
  hint.textContent = [
    // What a finger does, said only where a finger is what the player has.
    ...(coarsePointer()
      ? ['Hold the left or right of the field to move, the band under it to fire.']
      : []),
    'Left, right, space.',
    ...(canFull ? ['F toggles full screen.'] : []),
    ...(onNext ? ['Escape holds the closing scene.'] : []),
    extra.hintTail ?? 'Click the field to restart the same tape.',
  ].join(' ');
  // The field's own short name, and the hint tied to it rather than copied
  // into it: the accessible name used to be the same sentence that is visible
  // as a paragraph directly beneath, so a reader's software read the line
  // twice in a row.
  canvas.setAttribute('aria-label', 'the field');
  canvas.setAttribute('aria-describedby', hint.id);
  /**
   * What the field is saying, for a player who cannot see it. The canvas had
   * one label — the control hint — and nothing else, ever: the captions the
   * round writes, the wave words, the boss arriving and the whole end scene
   * were painted pixels. They are written here when they CHANGE, never per
   * frame, and they are the words the round already wrote, so nothing new
   * reaches a player surface.
   */
  const fieldWord = document.createElement('p');
  fieldWord.className = 'offscreen';
  // Not 'the field': the canvas carries that name now, and two nodes with
  // one accessible name is a reader's software announcing the same thing
  // twice under two different things. This is what the field is SAYING.
  liveStatus(fieldWord, 'the field in words');
  const back = document.createElement('button');
  back.textContent = 'Back to the cabinets';
  /*
    The field, and the three zones a finger plays it with.

    Ghost's only inputs were a window keydown and keyup and a click that
    restarts a finished round, so a phone could start a round and then do
    nothing but watch it end. The sim reads its input as three booleans once a
    frame, so hold-to-move needs nothing from the sim at all: a zone sets its
    boolean down and clears it up. The zones are drawn only under a coarse
    pointer (the stylesheet's `@media (pointer: coarse)`), the canvas carries
    `touch-action: none` so the browser cannot scroll or double-tap-zoom the
    field out from under the player, and the end scene hides them so the tap
    that restarts the tape reaches the field rather than a zone.

    The box exists to position them: it is the canvas's own size, so the
    thirds are thirds of the field and not of the page, and `layoutField`
    still measures `wrap` and still sizes the canvas alone.
  */
  const fieldBox = document.createElement('div');
  fieldBox.className = 'field-box';
  const pads = document.createElement('div');
  pads.className = 'pads';
  // Pictures of where to press. The words for the controls are the hint's,
  // which the field already carries as its description.
  pads.setAttribute('aria-hidden', 'true');
  const padFor = (zone: Zone): HTMLDivElement => {
    const el = document.createElement('div');
    el.className = `pad pad-${zone}`;
    pads.append(el);
    return el;
  };
  const padLeft = padFor('left');
  const padRight = padFor('right');
  const padFire = padFor('fire');
  fieldBox.append(canvas, pads);
  wrap.append(fieldBox, controls, settings, statusRow, hint, fieldWord, back);
  root.append(wrap);
  root.classList.add('playing');

  let artMissing = false;
  /** True once the deadline passed with files still on their way. Not a failure. */
  let artSlow = false;
  const missingArt = new Set<string>();
  let musicMissing = false;
  let fullWord = '';
  /** What the sound is doing when it is not simply playing. Words only. */
  let soundWord = '';
  let canvasWord = '';
  /** The one seat word a player can act on; the transient ones stay quiet. */
  let seatNote = '';
  let voiceNote = '';
  /** What follows the end scene, and whether it is still on its own clock. */
  let flowWord = '';
  const writeChrome = () => {
    if (left) return;
    const parts: string[] = [];
    if (artMissing) parts.push('art: using blocks');
    if (artSlow) parts.push('art: still arriving');
    if (musicMissing) parts.push('music: chiptune');
    if (canvasWord) parts.push(canvasWord);
    if (soundWord) parts.push(soundWord);
    if (fullWord) parts.push(fullWord);
    if (seatNote) parts.push(seatNote);
    if (voiceNote) parts.push(voiceNote);
    if (flowWord) parts.push(flowWord);
    writeWord(chrome, parts.join(' · '));
  };
  const saySeatNote = (word: string) => {
    if (seatNote === word) return;
    seatNote = word;
    writeChrome();
  };
  const sayVoiceNote = (word: string) => {
    if (voiceNote === word) return;
    voiceNote = word;
    writeChrome();
  };

  type FullEl = HTMLElement & { webkitRequestFullscreen?: () => Promise<void> };
  type FullDoc = Document & {
    webkitFullscreenElement?: Element;
    webkitExitFullscreen?: () => Promise<void>;
  };
  /*
    Full screen is the shell's root, not the canvas.

    The canvas used to be the fullscreen element, and the flow into the next
    tape remounts the cabinet: the field is replaced, the browser sees its
    fullscreen element leave the document and gives the screen back, just as
    the next tape starts (the Director, 2026-09-17). No gesture is available
    at that moment to ask for it again. The root outlives every remount, so
    the screen stays; the stylesheet shows only the field while the root is
    fullscreen and the cabinet is playing, and `layoutField` sizes the field
    to the screen at an integer step. Leaving for the menu gives the screen
    back on purpose, since the menu is not a thing to be fullscreen in.
  */
  const fullNode = root as FullEl;
  const fullDoc = document as FullDoc;
  const requestFull =
    root.requestFullscreen?.bind(root) ?? fullNode.webkitRequestFullscreen?.bind(root);
  if (!requestFull) {
    full.hidden = true;
    full.disabled = true;
  }
  const dropFull = () => {
    const current = document.fullscreenElement ?? fullDoc.webkitFullscreenElement;
    if (!current) return;
    const exit =
      document.exitFullscreen?.bind(document) ?? fullDoc.webkitExitFullscreen?.bind(document);
    if (exit) void Promise.resolve(exit()).catch(() => {});
  };
  const goFull = () => {
    const current = document.fullscreenElement ?? fullDoc.webkitFullscreenElement;
    if (current) {
      dropFull();
      return;
    }
    if (!requestFull) {
      fullWord = 'full screen: not on this browser';
      writeChrome();
      return;
    }
    try {
      void Promise.resolve(requestFull()).catch(() => {
        fullWord = 'full screen: not on this browser';
        writeChrome();
      });
    } catch {
      fullWord = 'full screen: not on this browser';
      writeChrome();
    }
  };
  full.addEventListener('click', goFull);
  const fullEl = (): Element | null =>
    document.fullscreenElement ?? fullDoc.webkitFullscreenElement ?? null;
  const syncFullLabel = () => {
    const on = fullEl() === root;
    full.textContent = on ? 'Exit full screen' : 'Full screen';
    full.classList.toggle('picked', on);
  };
  const onFullChange = (fn: () => void, on: boolean) => {
    const target: EventTarget = document;
    if (on) {
      target.addEventListener('fullscreenchange', fn);
      target.addEventListener('webkitfullscreenchange', fn);
    } else {
      target.removeEventListener('fullscreenchange', fn);
      target.removeEventListener('webkitfullscreenchange', fn);
    }
  };
  onFullChange(syncFullLabel, true);
  // A remount while the screen is ours (the flow into the next tape) has no
  // change event to read; the label is set from the state at mount.
  syncFullLabel();
  /**
   * Where focus goes when the browser enters or leaves full screen.
   *
   * The button that asked for full screen is not inside the fullscreen
   * element, so focus stayed on a control: every keydown then had a button as
   * its target, `chromeTarget` matched it, and `onKey` bailed before the
   * arrows, Space or F — the ship stopped, the gun stopped, and F could not
   * get back out either, because that branch is gated on being on the field.
   * The only way back was a mouse click on the canvas, which at the end scene
   * restarts the round.
   *
   * Entering: focus the field, which is the element the browser is showing;
   * the Full screen button is one Tab away from it, as it is the rest of the
   * time. Leaving: the field takes the keys, because the arrows and F are the
   * field's and a player who has just left full screen is still playing. That
   * includes a player who left by clicking the button: with focus left on the
   * button every key after it has a control as its target and none reaches
   * the game (Kimi's review of Stage C). The one thing not taken is a text
   * box the player is typing in.
   */
  const followFull = () => {
    if (left) return;
    const active = document.activeElement;
    if (fullEl() === root) {
      canvas.focus();
      return;
    }
    if (active instanceof HTMLInputElement && active.type === 'text') return;
    canvas.focus();
  };
  onFullChange(followFull, true);
  const layoutField = () => {
    // On the whole screen the field is bounded by the screen alone; the
    // integer step below applies there too, so a full screen is crisp.
    const onFull = fullEl() === root;
    const maxW = onFull ? window.innerWidth : wrap.clientWidth || FIELD.width;
    const maxH = onFull ? window.innerHeight : Math.max(0, window.innerHeight - chromeAllowance());
    const s = Math.min(Math.floor(maxW / FIELD.width), Math.floor(maxH / FIELD.height));
    /*
      Pixel-locked from one times up, not from two.

      The canvas carries `image-rendering: pixelated`, and below the old
      threshold the stylesheet's fractional height took over: at an 800px
      viewport a 480x360 field of hand-drawn sprites was nearest-neighbor
      scaled by about 1.53, where sprite rows alternate one and two device
      pixels and the diagonal edges of the ship and the bosses crawl. That
      band — roughly 544 to 1024 px of available width — is the laptop and
      tablet range, and it was the only place the art was never seen clean.
      The choice was between a crisp small field and a large uneven one; it is
      crisp at every step, so a 900px screen draws the field at 480x360.
      Below one times there is no integer to lock to and the stylesheet's
      fractional rule stands, which is a phone, where the field fills the
      width anyway.
    */
    if (s >= 1) {
      canvas.style.width = `${FIELD.width * s}px`;
      canvas.style.height = `${FIELD.height * s}px`;
    } else {
      canvas.style.removeProperty('width');
      canvas.style.removeProperty('height');
    }
  };
  onFullChange(layoutField, true);
  window.addEventListener('resize', layoutField);
  layoutField();
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.imageSmoothingEnabled = false;
  } else {
    canvasWord = 'display: unavailable';
    writeChrome();
  }

  // Sprites are files under /sprites/<key>.png, one per SPRITE_KEY. A key
  // whose file is missing or not yet loaded draws as its rectangle, so the
  // game is playable before, without, or during the art.
  const atlas = new Map<string, HTMLImageElement>();
  const pendingArt = new Set<string>(SPRITE_KEYS);
  const artOne = (key: string, ok: boolean) => {
    pendingArt.delete(key);
    if (ok || atlas.has(key)) missingArt.delete(key);
    else missingArt.add(key);
    artMissing = missingArt.size > 0;
    if (pendingArt.size === 0) artSlow = false;
    writeChrome();
  };
  /**
   * How long the chrome waits on the sprites before it draws what it knows.
   *
   * This settles the CHROME, not the keys — the bed loader's lesson
   * (`BED_SETTLE_MS`), which this half never got. Roughly ninety files are
   * asked for at once and the flat four seconds that shipped swept every key
   * still pending into 'art: using blocks', so on any ordinary connection a
   * first visit was told the cabinet was broken while the art was merely
   * downloading. A key settles on `load` or `error` and on nothing else, so
   * that word now means a file that failed; a file that is slow says so in
   * its own words, the way the typing cabinet's `KEYS_SLOW` does.
   */
  const ART_SETTLE_MS = 8000;
  const artTimer = window.setTimeout(() => {
    if (left || pendingArt.size === 0) return;
    artSlow = true;
    writeChrome();
  }, ART_SETTLE_MS);
  for (const key of SPRITE_KEYS) {
    const img = new Image();
    img.decoding = 'async';
    img.addEventListener(
      'load',
      () => {
        if (left) return;
        atlas.set(key, img);
        artOne(key, true);
      },
      { once: true },
    );
    img.addEventListener(
      'error',
      () => {
        if (left) return;
        artOne(key, false);
      },
      { once: true },
    );
    img.src = `${import.meta.env.BASE_URL}sprites/${key}.png`;
  }
  // The renderer draws through a narrow DrawContext; the canvas fill type is
  // wider (gradients, patterns), so adapt rather than widen the contract.
  const draw: DrawContext = {
    drawSprite(key, x, y, w, h) {
      if (!ctx) return false;
      const img = atlas.get(key);
      if (!img) return false;
      ctx.drawImage(img, x, y, w, h);
      return true;
    },
    get fillStyle() {
      return ctx ? String(ctx.fillStyle) : '';
    },
    set fillStyle(v: string) {
      if (ctx) ctx.fillStyle = v;
    },
    get font() {
      return ctx ? ctx.font : '';
    },
    set font(v: string) {
      if (ctx) ctx.font = v;
    },
    fillRect: (x, y, w, h) => ctx?.fillRect(x, y, w, h),
    fillText: (t, x, y) => ctx?.fillText(t, x, y, FIELD.width - 32),
  };

  const furniture = [
    name,
    `server ${tape.server_name ?? tape.target_kind}`,
    `policy ${tape.agent_policy}`,
    ...(extra.furniture ?? []),
  ].map(wordsOnly);

  loadBeds();
  const watchBeds = () => {
    if (left) return;
    musicMissing = bedMissing.size > 0;
    writeChrome();
  };
  bedWatchers.add(watchBeds);
  if (bedsSettled) watchBeds();
  if (music.ctx && music.ctx.state === 'closed') {
    music.audio = null;
    music.ctx = null;
  }
  let audio: AudioOut | null = music.audio;
  let muted = music.muted;
  mute.textContent = soundWords(muted);
  const takeIsPlaying = () =>
    Boolean(takeEl && !takeEl.paused && !takeEl.ended && takeEl.getAttribute('src'));
  /** A construction that threw is tried once, not once a gesture. */
  let audioFailed = false;
  const SOUND_ASLEEP = 'sound: asleep, click the field';
  const SOUND_GONE = 'sound: not on this browser';
  const sayAudioWord = (word: string) => {
    soundWord = word;
    writeChrome();
  };
  /**
   * A context the browser has put to sleep after the first gesture — an
   * interruption on a phone, a tab restored, WebKit's own `interrupted`, which
   * is not 'suspended' and so never matched a test for it — stays asleep for
   * the rest of the round unless something asks it to come back. Every state
   * but 'running' is asked; a refusal is said on the chrome row rather than
   * leaving the player with a silent game and no word for it.
   */
  const wakeAudio = () => {
    const ctxNow = music.ctx;
    if (left || !ctxNow || ctxNow.state === 'running' || ctxNow.state === 'closed') return;
    const settled = (ok: boolean) => {
      if (left || ctxNow.state === 'closed') return;
      sayAudioWord(ok && ctxNow.state === 'running' ? '' : SOUND_ASLEEP);
    };
    try {
      void Promise.resolve(ctxNow.resume()).then(
        () => settled(true),
        () => settled(false),
      );
    } catch {
      settled(false);
    }
  };
  const onCtxState = () => {
    if (music.ctx?.state === 'closed') {
      resetClosedMusic();
      return;
    }
    wakeAudio();
  };
  const resetClosedMusic = () => {
    if (!music.ctx || music.ctx.state !== 'closed') return;
    music.ctx.removeEventListener?.('statechange', onCtxState);
    music.ctx = null;
    music.audio = null;
    audio = null;
  };
  const ensureAudio = () => {
    resetClosedMusic();
    if (audio) {
      // A gesture is also the moment to wake a context that went to sleep.
      wakeAudio();
      return;
    }
    if (audioFailed || typeof AudioContext === 'undefined') return;
    let built: AudioContext | null = null;
    try {
      built = new AudioContext();
      const out = attach(built, undefined, (k) => BEDS.get(k), {
        seed: round.seed,
        nextBed: nextSongBed,
        onBedFail: bedFailed,
      });
      out.setMuted(muted);
      audio = out;
      music.audio = out;
      music.ctx = built;
      built.addEventListener?.('statechange', onCtxState);
      if (takeIsPlaying() && !muted) out.setBedDuck(true);
    } catch {
      // The context was built before the wiring failed, so it is a live
      // context nothing can reach: a page may hold only a few, and one leaked
      // a gesture ends with construction itself throwing for good. It is
      // closed here, the failure is remembered so the next gesture does not
      // build another, and the round plays silent rather than not at all.
      audio = null;
      audioFailed = true;
      if (built) {
        try {
          void Promise.resolve(built.close()).catch(() => undefined);
        } catch {
          /* a context that will not close is already past helping */
        }
      }
      sayAudioWord(SOUND_GONE);
      return;
    }
    wakeAudio();
  };
  // A context an earlier mount built is this mount's to wake as well.
  music.ctx?.addEventListener?.('statechange', onCtxState);
  // A tab coming back is the other moment a suspended context has to be asked:
  // a phone suspends the context while the tab is away and says nothing when
  // it returns, and the round would play out silent.
  const onVisibility = () => {
    if (left) return;
    if (document.visibilityState === 'hidden') {
      releaseAllInputs();
      return;
    }
    wakeAudio();
  };
  document.addEventListener('visibilitychange', onVisibility);
  mute.addEventListener('click', () => {
    muted = !muted;
    music.muted = muted;
    mute.textContent = soundWords(muted);
    ensureAudio();
    audio?.setMuted(muted);
    if (takeEl) takeEl.muted = muted;
    if (muted || !takeIsPlaying()) duckBeds(false);
    else duckBeds(true);
  });
  intensity.addEventListener('change', () => {
    writePrefs({ feel: intensity.value as Intensity });
  });
  let shakeTouched = prefs.shake !== undefined;
  shake.addEventListener('change', () => {
    shakeTouched = true;
    writePrefs({ shake: shake.checked ? 'on' : 'off' });
  });
  const motionMq =
    typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
  const onMotion = () => {
    if (left || shakeTouched) return;
    shake.checked = !motionMq!.matches;
  };
  if (motionMq && typeof motionMq.addEventListener === 'function') {
    motionMq.addEventListener('change', onMotion);
  }

  const input: RoundInput = { left: false, right: false, fire: false };
  const keys: Record<string, RoundButton> = {
    ArrowLeft: 'left',
    ArrowRight: 'right',
    a: 'left',
    A: 'left',
    d: 'right',
    D: 'right',
    ' ': 'fire',
  };
  const onKey = (down: boolean) => (e: KeyboardEvent) => {
    if (down && (e.ctrlKey || e.metaKey || e.altKey)) return;
    // Escape on the end scene holds the auto-advance timer even when focus sits
    // on a control button rather than on the canvas.
    if (down && e.key === 'Escape' && state.scene) {
      holdScene();
      return;
    }
    if (chromeTarget(e.target)) return;
    // Escape on the field holds the end scene where it is: a player reading
    // the trophies is not fighting a clock nobody showed them. The arrows and
    // fire do NOT hold it: a player is still pressing those when the scene
    // lands, and holding on them read as the tape simply stopping (the
    // Director, 2026-09-17). The pointer on the controls row holds it too.
    if (down && e.key === 'Escape') holdScene();
    const onField = e.target === canvas;
    if (down && (e.key === 'f' || e.key === 'F')) {
      if (!onField) return;
      goFull();
      e.preventDefault();
      return;
    }
    const k = keys[e.key];
    if (!k) return;
    if (down) ensureAudio();
    input[k] = down;
    if (e.key === ' ') {
      if (onField) e.preventDefault();
      return;
    }
    if (onField) e.preventDefault();
  };
  const keyDown = onKey(true);
  const keyUp = onKey(false);
  window.addEventListener('keydown', keyDown);
  window.addEventListener('keyup', keyUp);

  /*
    The zones, wired. `setPointerCapture` keeps a finger that slides off its
    zone holding the move it started, which is what a thumb on a small screen
    does constantly; `pointerup`, `pointercancel` and `pointerleave` let it
    go. Fire is held the same way a move is, not tapped. Two fingers may hold
    two zones, so a move is only released once no pointer is still on it.

    The sim reads `toX` as a steering target and `autoFire` as a held fire
    control; the shell writes them here from pointer position and touch zone.
  */
  const held = new Map<number, Zone>();
  const stillHeld = (zone: Zone): boolean => {
    for (const z of held.values()) if (z === zone) return true;
    return false;
  };
  const stillHeldMove = (): boolean => {
    for (const z of held.values()) if (z === 'left' || z === 'right') return true;
    return false;
  };
  /** Convert a pointer's client X to field pixels, accounting for canvas scale. */
  const fieldToX = (e: PointerEvent): number => {
    const rect = canvas.getBoundingClientRect();
    const scale = rect.width > 0 ? FIELD.width / rect.width : 1;
    return (e.clientX - rect.left) * scale;
  };
  const zoneDown = (zone: Zone) => (e: PointerEvent) => {
    e.preventDefault();
    held.set(e.pointerId, zone);
    if (zone === 'fire') {
      input.autoFire = true;
    } else {
      input[zone] = true;
      input.toX = fieldToX(e);
    }
    ensureAudio();
    canvas.focus();
    try {
      (e.currentTarget as Element | null)?.setPointerCapture?.(e.pointerId);
    } catch {
      /* a pointer the browser has already let go of cannot be captured */
    }
  };
  const zoneMove = (e: PointerEvent) => {
    const zone = held.get(e.pointerId);
    if (zone !== 'left' && zone !== 'right') return;
    input.toX = fieldToX(e);
  };
  const zoneUp = (e: PointerEvent) => {
    const zone = held.get(e.pointerId);
    if (zone === undefined) return;
    held.delete(e.pointerId);
    if (zone === 'fire') {
      if (!stillHeld('fire')) input.autoFire = false;
    } else {
      if (!stillHeld(zone)) input[zone] = false;
    }
    if (!stillHeldMove()) delete input.toX;
  };
  /** Every zone let go at once: what the end scene does when it takes them away. */
  const dropZones = () => {
    if (held.size === 0) return;
    held.clear();
    input.left = false;
    input.right = false;
    input.fire = false;
    input.autoFire = false;
    delete input.toX;
  };
  const releaseAllInputs = () => {
    input.left = false;
    input.right = false;
    input.fire = false;
    input.autoFire = false;
    delete input.toX;
    dropZones();
  };
  const onWindowBlur = () => {
    releaseAllInputs();
  };
  window.addEventListener('blur', onWindowBlur);
  for (const [zone, el] of [
    ['left', padLeft],
    ['right', padRight],
    ['fire', padFire],
  ] as const) {
    el.addEventListener('pointerdown', zoneDown(zone));
    el.addEventListener('pointermove', zoneMove);
    el.addEventListener('pointerup', zoneUp);
    el.addEventListener('pointercancel', zoneUp);
    el.addEventListener('pointerleave', zoneUp);
    el.addEventListener('lostpointercapture', zoneUp);
  }

  const tierFor = (): 0 | 1 | 2 | 3 | undefined =>
    DIFFICULTIES.find((d) => d.value === difficulty.value)?.tier;
  const newRound = () => {
    const opts: {
      seconds: number;
      tier: 0 | 1 | 2 | 3 | undefined;
      climb: number;
      flavorIndex?: number;
    } = {
      seconds: DEFAULT_SECONDS,
      tier: tierFor(),
      climb: extra.climb ?? 0,
    };
    if (extra.flavorIndex !== undefined) opts.flavorIndex = extra.flavorIndex;
    return prepassRound(tape, opts);
  };
  let round: Round = newRound();
  // The voice pools' bags, this browser's: a line is not heard again until
  // its whole pool has been heard, across tapes and restarts alike. The
  // store is written at the scene and on leaving the field, and on pagehide
  // as well, so a reload or a closed tab mid-round keeps the round's draws
  // rather than hearing them again (Kimi's review of the lines commit).
  const bags = readStoredBags();
  const onPageHide = () => writeStoredBags(bags);
  window.addEventListener('pagehide', onPageHide);
  let state: RoundState = createRoundState(round, { bags });
  // The opening bed follows the round's seed; a bed already playing keeps its run.
  audio?.seed(round.seed);
  // Seeded from the fresh state, not null, so the first wave card's cue fires.
  let prev: CueSnapshot | null = snapshot(state);
  let last = performance.now();
  let raf = 0;
  let musicEnded = false;
  /** The frame clock at which the end scene first showed; null while a round is on. */
  let sceneAt: number | null = null;
  /** True once the player asked to keep the scene up; what follows then waits. */
  let sceneHeld = false;
  /** What the chrome row says while the scene runs down, and once it is held. */
  const FLOW_ON = `${extra.flowWord ?? 'the next tape follows on its own'}; press Escape to hold`;
  const FLOW_HELD = 'it waits for you now';
  /**
   * Stop the end scene's clock. Escape on the field does this, and so does
   * the pointer reaching the controls row — the two ways a player says they
   * are still here on purpose. The arrows and fire do not: they are what a
   * player is pressing when the scene lands. Clicking the FIELD is not one
   * either: that restarts the same tape, which is the opposite of what a
   * reader wants.
   */
  const holdScene = () => {
    if (!onNext || sceneAt === null || sceneHeld || left) return;
    sceneHeld = true;
    flowWord = FLOW_HELD;
    writeChrome();
  };
  controls.addEventListener('pointerenter', holdScene);
  let spokenSpawn = '';
  /** The last caption written to the field's own live region. */
  let spokenCaption = '';
  const seatSay = (text: string) => {
    writeWord(seat, text);
  };
  const sayStatSay = (text: string) => {
    writeWord(sayStat, text);
  };
  const seatFailed = (err: unknown) => {
    const line = seatFailLine(err);
    seatSay(line);
    // A model that has been retired is not a beat that went wrong: it will
    // never answer again, so it goes on the one announced row as well.
    if (errorKind(err) === 'retired') saySeatNote(line);
  };

  // The voicer: a take plays the moment its receipt is back if the line is
  // still up, waits for the breather if it missed its beat, and is dropped
  // at the scene. Mute silences the take, not the receipt.
  const voicer = createVoicer({
    speak: (job) => speakLine(job, { url: '/voice' }),
    play: (url) => {
      if (left || !takeEl) return;
      if (!voice.checked) return;
      if (!takeEl.paused) takeEl.pause();
      takeEl.muted = muted;
      if (muted) return;
      // The worker's url is relative to the worker; the dev proxy mounts it at /voice.
      takeEl.src = `/voice${url}`;
      try {
        void Promise.resolve(takeEl.play()).catch(() => {
          duckBeds(false);
        });
      } catch {
        duckBeds(false);
      }
    },
    captionSeconds: 2.4,
    // Through the dedupe helper like every other writer of this span: writing
    // the text that is already there is an announcement for nothing, and this
    // one bypassed it.
    onStatus: (s) => writeWord(voiceStat, s),
  });
  // The cabinet over this round: the host is the boundary (G12), the tools
  // are the levers, and the seat machine drives `fire` one beat ahead.
  const live: Live = { round, state, input };
  const host = hostForRound(() => live, {
    tapes: () => tapeCards(getTapes()),
    voiceReady: () => voice.checked && workerUp,
    voice: (job) => {
      if (!left && voice.checked) voicer.job(job);
    },
  });
  const cabinet = createCabinet(host);
  // The schema path (`format`) stays off here: measured with `pnpm sit`, it
  // changed nothing for the Cloud tags and made both local models call no
  // tool at all (finding 18). `pnpm sit --constrain on` keeps measuring it.
  const fireOpts = () => ({
    url: '/ollama/api/chat',
    model: pilotModel.value || localDefault,
    constrain: false,
  });
  let fireGen = 0;
  let fireCtl = new AbortController();
  const bumpFire = () => {
    fireGen += 1;
    fireCtl.abort();
    fireCtl = new AbortController();
  };
  const fireFetch: typeof fetch = (input, init) => fetch(input, withSignal(init, fireCtl.signal));
  const beatSeconds = (rd: Round) =>
    attachedPatterns(rd).fire.tiers[String(rd.tier) as '0' | '1' | '2' | '3'].boss.period;
  const newSeat = (): Seat => {
    const gen = fireGen;
    const liveState = state;
    let closedFire = false;
    return createSeat({
      ask: (v) => askFire(v, { ...fireOpts(), fetchImpl: fireFetch }),
      admit: (verb) => {
        if (left || gen !== fireGen || liveState !== state) return;
        const r = cabinet.call('fire', { verb });
        if (r.isError) return;
        const last = cabinet.log[cabinet.log.length - 1];
        if (!last?.ok) return;
        const line = FIRE_LINE[verb];
        if (line) {
          seatSay(line);
          closedFire = true;
        }
      },
      beatSeconds: beatSeconds(round),
      onStatus: (s) => {
        if (left) return;
        if (s === 'seat: view changed, asking again') closedFire = false;
        // Prefetch asks while the last verb is still held; keep the library
        // line until that verb is spent. Thinking is only before a close.
        if (s === 'seat thinking' && !closedFire) seatSay(s);
      },
    });
  };
  let fireSeat = newSeat();
  /**
   * The boss-intent prefetch's bookkeeping, which belongs to the round and
   * not to the mount: a restart draws a new round whose clock starts at zero.
   * Carried over, `lastAsk` holds a time in the new round's future and the
   * gate below (`state.t - lastAsk >= wait`) stays shut until the new clock
   * passes it — a restart late in a round left most of the next one with no
   * queued intents at all, silently on the scripted path. `busy` travels with
   * it so an ask still in flight over a restart does not hold the new round's
   * gate shut either.
   */
  let queue = newQueueClock();
  // Keep the seat warm (G13): one real ask per model before it is needed.
  const warmed = new Set<string>();
  const warm = () => {
    const model = fireOpts().model;
    if (!ollama.checked || daemon !== 'up' || warmed.has(model)) return;
    warmed.add(model);
    const gen = fireGen;
    seatSay('seat warming');
    void warmUp({ ...fireOpts(), fetchImpl: fireFetch })
      .then(() => {
        if (left || gen !== fireGen || daemon !== 'up') return;
        seatSay('seat warm');
      })
      .catch((err: unknown) => {
        warmed.delete(model);
        if (left || gen !== fireGen || daemon !== 'up') return;
        seatFailed(err);
      });
  };
  // The say seat: asked at each boss spawn and every `cadence` seconds
  // while the boss is up, on the node side; the answer lands through the
  // cabinet's gate. One in flight at a time; a late answer for a boss
  // that is gone is dropped.
  let sayBusy = false;
  let sayKey = '';
  let sayAt = Number.NEGATIVE_INFINITY;
  let says = 0;
  let sayCtl: AbortController | null = null;
  const askSay = (v: SeatView) => {
    if (left) return;
    sayBusy = true;
    const asked = state;
    sayStatSay('say seat thinking');
    sayCtl?.abort();
    sayCtl = new AbortController();
    const ctl = sayCtl;
    void fetch('/cabinet/say', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        view: v,
        recent: host.recent(),
        says,
        models: [fireOpts().model, ...listedModels],
      }),
      signal: AbortSignal.any([ctl.signal, AbortSignal.timeout(12_000)]),
    })
      .then(async (r) => {
        let a: {
          call?: { text: string; lead: string } | null;
          tier?: string;
          suppressed?: boolean;
          error?: string;
        } = {};
        try {
          a = (await r.json()) as typeof a;
        } catch {
          throw new Error(r.ok ? 'bad payload' : 'no answer');
        }
        if (!r.ok) {
          throw new Error(
            typeof a.error === 'string' && a.error.trim() ? a.error.trim() : 'no answer',
          );
        }
        return a;
      })
      .then((a) => {
        if (left || ctl.signal.aborted || asked !== state || !state.boss || !state.boss.alive)
          return;
        if (a.error) {
          sayStatSay(sayFailLine(new Error(a.error)));
          return;
        }
        if (!a.call) {
          sayStatSay(a.suppressed ? 'say seat answered, called nothing' : 'say seat: no line');
          return;
        }
        // The cast above is an assertion, not a check: the node side could
        // answer with anything and these two fields go straight to a player
        // surface through the say gate. A narrow guard per rendered field is
        // enough, and an answer that fails it is the same as no line.
        if (typeof a.call.text !== 'string' || typeof a.call.lead !== 'string') {
          sayStatSay('say seat: no line');
          return;
        }
        const r = cabinet.call('say', a.call);
        const refused = /refused/.test(r.content[0]?.text ?? '');
        sayStatSay(
          refused
            ? `seat called say (${a.tier ?? 'seat'}); gate refused it, own line`
            : `seat called say (${a.tier ?? 'seat'})`,
        );
        // Seat speak owns the spawn beat when we dropped the authored take.
        if (voice.checked && !left) cabinet.call('speak', {});
      })
      .catch((err: unknown) => {
        if (left || ctl.signal.aborted) return;
        sayStatSay(sayFailLine(err));
      })
      .finally(() => {
        if (sayCtl === ctl) {
          sayBusy = false;
          sayCtl = null;
        }
      });
  };
  const restart = () => {
    sayCtl?.abort();
    sayCtl = null;
    sayBusy = false;
    bumpFire();
    stopTake();
    round = newRound();
    state = createRoundState(round, { bags });
    audio?.seed(round.seed);
    prev = snapshot(state);
    live.round = round;
    live.state = state;
    fireSeat = newSeat();
    // A new round, a new prefetch clock: the one before holds an ask time on
    // the old round's clock, which the new one starts below.
    queue = newQueueClock();
    sayKey = '';
    sayAt = Number.NEGATIVE_INFINITY;
    spokenSpawn = '';
    nextBtn.disabled = true;
    warm();
  };
  ollama.addEventListener('change', () => {
    writePrefs({ ollama: ollama.checked ? 'on' : 'off' });
    seatSay(ollama.checked ? (daemon === 'down' ? NO_MODEL_WORD : 'seat waiting') : 'seat off');
    sayStatSay('');
    warm();
  });
  voice.addEventListener('change', () => {
    writePrefs({ voice: voice.checked ? 'on' : 'off' });
    writeWord(voiceStat, voice.checked ? 'voice on' : 'voice off');
    if (!voice.checked) stopTake();
  });
  pilotModel.addEventListener('change', () => {
    // The pick survives the card, the restart and the visit now (`Prefs.model`).
    writePrefs({ model: pilotModel.value });
    warm();
  });
  difficulty.addEventListener('change', () => {
    if (!extra.lockDifficulty) writePrefs({ difficulty: difficulty.value as Difficulty });
    restart();
    canvas.focus();
  });

  /** The names the picker is already showing, in the order it shows them. */
  const sameOptions = (listed: readonly string[]) =>
    listed.length === pilotModel.options.length &&
    listed.every((name, i) => pilotModel.options[i]?.value === name);
  const fillPilot = (listed: string[]) => {
    listedModels = listed;
    const prev = pilotModel.value;
    const stored = prefs.model;
    const pick = listed.includes(prev)
      ? prev
      : stored !== undefined && listed.includes(stored)
        ? stored
        : defaultPilotModel(listed);
    // The probe runs every few seconds and this rebuilt the whole select each
    // time; a select the player has open flickers or closes under them on some
    // browsers. The options are replaced only when the names have changed.
    if (!sameOptions(listed)) {
      pilotModel.replaceChildren();
      for (const name of listed) {
        const o = document.createElement('option');
        o.value = name;
        o.textContent = isCloudModel(name) ? `${name} (cloud)` : name;
        pilotModel.append(o);
      }
    }
    if (pilotModel.value !== pick) pilotModel.value = pick;
  };
  const markDaemonDown = () => {
    const was = daemon;
    daemon = 'down';
    ollama.disabled = true;
    ollama.checked = false;
    ollamaWhy.set(true);
    tagsFails += 1;
    seatSay(NO_MODEL_WORD);
    // The announced row says it once: a daemon that went away mid-round is
    // something a player can act on.
    saySeatNote(NO_MODEL_WORD);
    if (was === 'down') return;
    bumpFire();
    fireSeat = newSeat();
    warmed.clear();
    sayCtl?.abort();
    sayCtl = null;
    sayBusy = false;
  };
  const probeTags = () => {
    const signal = AbortSignal.any([tagsCtl.signal, AbortSignal.timeout(2000)]);
    void fetch('/ollama/api/tags', { signal })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((body: { models?: { name?: string }[] }) => {
        if (left) return;
        const names = (body.models ?? []).map((m) => String(m.name ?? '')).filter(Boolean);
        const listed = listPilotModels(names);
        if (listed.length === 0) {
          markDaemonDown();
          return;
        }
        const was = daemon;
        const returning = daemonWasUp && was === 'down';
        tagsFails = 0;
        daemon = 'up';
        daemonWasUp = true;
        fillPilot(listed);
        ollama.disabled = false;
        ollamaWhy.set(false);
        saySeatNote('');
        if (was !== 'up') {
          if (!returning && prefs.ollama === 'on') {
            ollama.checked = true;
            seatSay('seat waiting');
            warm();
          } else {
            seatSay(ollama.checked ? 'seat waiting' : 'seat ready');
            if (ollama.checked) warm();
          }
        }
      })
      .catch(() => {
        if (left || tagsCtl.signal.aborted) return;
        markDaemonDown();
      })
      .finally(() => {
        if (left) return;
        tagsProbe = window.setTimeout(probeTags, probeWait(tagsFails));
      });
  };
  if (LOCAL_SEATS) probeTags();

  function frame(now: number) {
    if (left) return;
    const rawDt = Number.isFinite(now) ? (now - last) / 1000 : 0;
    const dt = Math.max(0, Math.min(0.05, rawDt));
    if (Number.isFinite(now)) last = now;
    state = stepRound(state, input, dt);
    const next = snapshot(state);
    // Named boss bed while a boss is up; otherwise the wave kind,
    // including 'breather' in the t1→next-t0 gap. Same key ticks audio
    // and paints WAVE_FIELD.
    const bedKind = state.boss && state.boss.alive ? state.boss.kind : waveKindAt(round, state.t);
    if (audio) {
      for (const c of cues(prev, next)) audio.play(c);
      if (!state.scene) {
        audio.tick(state.t, bedKind, state.parallelism);
        musicEnded = false;
      } else if (!musicEnded) {
        musicEnded = true;
        // The song plays on through the scene into the next tape, and in a
        // shift through the card to the next call; only the chiptune stops.
        audio.end(true);
      } else {
        // The scene holds and the clock is stopped: a piece that ends here
        // is followed by the next at once, not at the next round's tick.
        audio.keep();
      }
    }
    if (ollama.checked && !state.scene) {
      // One verb per beat through the cabinet's `fire`: the machine asks
      // once the last verb is spent, prefetches the next during a held
      // beat, and revokes on a changed view. The sim spends what it admits.
      // A down daemon never ticks fire (or POSTs /api/chat); the say seat
      // may still use a node-side key if the box is on.
      const v = seatView(live);
      if (daemon === 'up') {
        fireSeat.tick(v, state.t, state.bossIntent !== null);
        const k = host.takeSfx();
        if (k && audio) audio.play(k);
        if (v.kind !== null && !queue.busy) {
          const tier = String(round.tier) as '0' | '1' | '2' | '3';
          const lever = attachedPatterns(round).fire.tiers[tier].boss.pilot;
          const look = lever.lookAhead;
          const period = beatSeconds(round);
          const wait = cadenceAt(lever, state.parallelism ? 1.5 : 1) * period;
          const need = look - state.bossQueue.length;
          if (queueDue(queue, state.t, wait, need)) {
            // The clock, the generation and the round this ask was drawn for,
            // held for the answer: the prefetch resolves long after the ask,
            // and a restart replaces both the clock and `state` wholesale.
            const clock = queue;
            const gen = fireGen;
            const asked = state;
            clock.busy = true;
            clock.lastAsk = state.t;
            void askNextIntents(
              { url: '/ollama/api/generate', model: fireOpts().model, fetchImpl: fireFetch },
              v,
              need,
              (why) => {
                if (!admitIntents({ left, gen, fireGen, asked, live: state })) return;
                seatFailed(why);
              },
            )
              .then((verbs) => {
                clock.busy = false;
                // Verbs drawn for a view that is no longer on the field are
                // dropped, not queued — the same admit the fire seat makes.
                if (!admitIntents({ left, gen, fireGen, asked, live: state })) return;
                pushBossVerbs(state, verbs);
              })
              .catch(() => {
                clock.busy = false;
              });
          }
        }
      }
      if (v.kind !== null && !sayBusy) {
        const key = `${state.wave}:${v.kind}`;
        if (key !== sayKey || state.t - sayAt >= DEFAULT_PERSONAS.cadence) {
          sayKey = key;
          sayAt = state.t;
          says += 1;
          askSay(v);
        }
      }
    }
    // With Voice on, every boss speaks its authored spawn line (synthesised
    // once and cached, G15), so the voice is heard with or without a seat.
    if (voice.checked && !state.scene && state.boss && state.boss.alive) {
      const spawnKey = `${state.wave}:${state.boss.kind}`;
      if (spawnKey !== spokenSpawn && state.caption?.kind === 'wave' && state.caption.line) {
        spokenSpawn = spawnKey;
        // Drop spawn when a seat speak is already asked for this boss.
        const seatOwns = ollama.checked && sayBusy && sayKey === spawnKey;
        if (!seatOwns) {
          const personas = DEFAULT_PERSONAS.boss as Record<
            string,
            (typeof DEFAULT_PERSONAS.boss)[keyof typeof DEFAULT_PERSONAS.boss] | undefined
          >;
          const persona = personas[state.boss.kind];
          if (persona) {
            voicer.job({
              text: state.caption.line,
              kind: state.boss.kind as 'whisperer' | 'menu' | 'doorman',
              voice: persona.voice,
              maxGap: DEFAULT_PERSONAS.voice.maxGap,
              at: state.t,
            });
          }
        }
      }
    }
    voicer.tick(
      state.t,
      state.caption
        ? {
            kind: state.caption.kind ?? 'wave',
            text: state.caption.text,
            ...(state.caption.line ? { line: state.caption.line } : {}),
          }
        : null,
      !state.boss && waveKindAt(round, state.t) === 'breather',
      state.scene !== null,
    );
    prev = next;
    renderRound(draw, state, {
      intensity: intensity.value as Intensity,
      shake: shake.checked,
      furniture,
      clock: now / 1000,
      bedKind,
    });
    // The field's own words, for a player who cannot see it. Written on a
    // change and never per frame: the caption while the round is on, and the
    // scene's furniture once, when the round ends.
    const caption = state.scene ? '' : (state.caption?.text ?? '');
    if (caption !== spokenCaption) {
      spokenCaption = caption;
      if (caption) writeWord(fieldWord, caption);
    }
    if (state.scene) {
      // A frame, so the end reads as a scene and not a pause.
      if (ctx) {
        ctx.fillStyle = '#8a6a3a';
        ctx.fillRect(0, 0, FIELD.width, 4);
      }
      nextBtn.disabled = false;
      // The zones come off the scene: a tap on the field restarts the tape,
      // and a zone sitting over it would eat that tap.
      if (!pads.hidden) {
        pads.hidden = true;
        dropZones();
      }
      // The scene holds NEXT_TAPE_S, then the play flows into the next tape
      // on its own, the same path the Next button takes — and the chrome row
      // says so, because it used to happen with no warning at all.
      if (sceneAt === null) {
        sceneAt = now;
        writeWord(fieldWord, `the round is over. ${furniture.join(', ')}`);
        if (onNext && !sceneHeld) {
          flowWord = FLOW_ON;
          writeChrome();
        }
        // The round's lines are spent: the bags go to storage here, so the
        // next tape and the next visit carry on the walk.
        writeStoredBags(bags);
      } else if (onNext && !sceneHeld && now - sceneAt >= NEXT_TAPE_S * 1000) {
        leave();
        onNext();
        return;
      }
    } else {
      sceneAt = null;
      sceneHeld = false;
      pads.hidden = false;
      if (flowWord !== '') {
        flowWord = '';
        writeChrome();
      }
    }
    if (!left) raf = requestAnimationFrame(frame);
  }
  raf = requestAnimationFrame(frame);

  canvas.addEventListener('click', () => {
    canvas.focus();
    ensureAudio();
    if (state.scene) restart();
  });
  const leave = () => {
    if (left) return;
    left = true;
    writeStoredBags(bags);
    cancelAnimationFrame(raf);
    window.clearTimeout(artTimer);
    window.clearTimeout(voiceProbe);
    window.clearTimeout(tagsProbe);
    window.removeEventListener('keydown', keyDown);
    window.removeEventListener('keyup', keyUp);
    window.removeEventListener('blur', onWindowBlur);
    window.removeEventListener('resize', layoutField);
    window.removeEventListener('pagehide', onPageHide);
    onFullChange(syncFullLabel, false);
    onFullChange(followFull, false);
    onFullChange(layoutField, false);
    tagsCtl.abort();
    bumpFire();
    sayCtl?.abort();
    sayCtl = null;
    sayBusy = false;
    stopTake();
    bedWatchers.delete(watchBeds);
    music.ctx?.removeEventListener?.('statechange', onCtxState);
    document.removeEventListener('visibilitychange', onVisibility);
    if (motionMq && typeof motionMq.removeEventListener === 'function') {
      motionMq.removeEventListener('change', onMotion);
    }
    root.classList.remove('playing');
  };
  back.addEventListener('click', () => {
    // The menu is not a thing to be fullscreen in; the root stays, so the
    // screen has to be given back here rather than by the field leaving.
    dropFull();
    leave();
    // Back to the cabinets: the music leaves; the player stays for the next round.
    if (audio && (!state.scene || extra.holdMusic)) audio.end();
    onExit();
  });
  nextBtn.addEventListener('click', () => {
    if (!onNext) return;
    leave();
    onNext();
  });
  if (startAudio) ensureAudio();
  canvas.focus();

  // A handle, for the tests. The page ignores it: `playAt` and the shift both
  // mount and walk away, and nothing on the field reads any of this.
  return {
    unmount: leave,
    debug: () => ({
      wave: state.wave,
      t: state.t,
      /** The round's prefetch bookkeeping, live — a test writes to it. */
      queue,
      queued: state.bossQueue.length,
      /** What the field is being held at, live: the keys and the zones write here. */
      input,
    }),
  };
}
