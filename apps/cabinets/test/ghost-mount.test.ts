// @vitest-environment jsdom
//
// Ghost's mount, wired. There was no test file for `src/ghost.ts` at all —
// 1181 lines holding the mount, the teardown, the seats and the restart — and
// both defects fixed in this pass sat in that untested half. jsdom has no
// canvas, no Web Audio and no animation clock, so all three are stubbed: what
// is checked here is the wiring, not the game. The play-through belongs to
// `pnpm test:play ghost`.

import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { TRACK_KEYS } from '@mcp-arcade-cabinets/ghost-on-the-menu';
import { TAPES } from '../src/tapes';
import {
  admitIntents,
  mountGhost,
  NEXT_TAPE_S,
  NO_MODEL_WORD,
  newQueueClock,
  queueDue,
  readPrefs,
  withSignal,
  wordsOnly,
  writePrefs,
} from '../src/ghost';

/** Enough of a 2d context to draw into and read nothing back. */
function canvasStub(): CanvasRenderingContext2D {
  const noop = () => undefined;
  const target: Record<string, unknown> = {
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    globalAlpha: 1,
    font: '',
    imageSmoothingEnabled: true,
    canvas: { width: 0, height: 0 },
  };
  return new Proxy(target, {
    get(obj, prop: string) {
      if (prop in obj) return obj[prop];
      return noop;
    },
    set(obj, prop: string, value) {
      obj[prop] = value;
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
}

type Handler = { type: string; fn: EventListenerOrEventListenerObject };

let root: HTMLElement;
let added: Handler[];
let removed: Handler[];
/** Every abort signal the mount handed to `fetch`, by the URL it asked for. */
let signals: { url: string; signal: AbortSignal | undefined }[];

beforeEach(() => {
  localStorage.clear();
  root = document.createElement('main');
  document.body.replaceChildren(root);
  added = [];
  removed = [];
  signals = [];
  HTMLCanvasElement.prototype.getContext = vi.fn(() =>
    canvasStub(),
  ) as unknown as typeof HTMLCanvasElement.prototype.getContext;
  // jsdom has no media pipeline and says so loudly on every take.
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => undefined);
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(() => Promise.resolve());
  // No animation clock: the frame loop never runs, so nothing here is timing.
  globalThis.requestAnimationFrame = vi.fn(() => 1) as unknown as typeof requestAnimationFrame;
  globalThis.cancelAnimationFrame = vi.fn() as unknown as typeof cancelAnimationFrame;
  globalThis.fetch = vi.fn((url: string, init?: RequestInit) => {
    signals.push({ url: String(url), signal: init?.signal ?? undefined });
    return Promise.reject(new Error('nothing answers in a test'));
  }) as never;
  const addWas = window.addEventListener.bind(window);
  const removeWas = window.removeEventListener.bind(window);
  vi.spyOn(window, 'addEventListener').mockImplementation(((
    type: string,
    fn: EventListenerOrEventListenerObject,
    opts?: unknown,
  ) => {
    added.push({ type, fn });
    addWas(type as keyof WindowEventMap, fn as EventListener, opts as never);
  }) as never);
  vi.spyOn(window, 'removeEventListener').mockImplementation(((
    type: string,
    fn: EventListenerOrEventListenerObject,
    opts?: unknown,
  ) => {
    removed.push({ type, fn });
    removeWas(type as keyof WindowEventMap, fn as EventListener, opts as never);
  }) as never);
});

afterEach(() => {
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

/** The first fixture tape, mounted, with nothing held back. */
function mount() {
  const entry = TAPES[0]!;
  return mountGhost(root, entry.name, entry.tape, () => undefined);
}

describe('the mount, taken down', () => {
  it('gives back every window listener it took', () => {
    const game = mount();
    const took = added.filter((h) => ['keydown', 'keyup', 'resize', 'pagehide'].includes(h.type));
    expect(took.map((h) => h.type).sort()).toEqual(['keydown', 'keyup', 'pagehide', 'resize']);
    game.unmount();
    for (const h of took) {
      expect(
        removed.some((r) => r.type === h.type && r.fn === h.fn),
        `${h.type} was taken and never given back`,
      ).toBe(true);
    }
  });

  // The bags went to storage at the scene and on leaving the field, so a
  // reload mid-round heard that round's lines again (Kimi's review of the
  // lines commit). The page's last event on the way out writes them too.
  it('writes the bags on pagehide, so a reload mid-round keeps the walk', () => {
    const game = mount();
    expect(localStorage.getItem('ghost.lines')).toBeNull();
    window.dispatchEvent(new Event('pagehide'));
    const raw = localStorage.getItem('ghost.lines');
    expect(raw).not.toBeNull();
    expect(typeof JSON.parse(raw!)).toBe('object');
    game.unmount();
  });

  it('aborts what it has in flight', () => {
    const game = mount();
    const tags = signals.filter((s) => s.url.includes('/ollama/api/tags'));
    expect(tags.length).toBeGreaterThan(0);
    for (const s of tags) expect(s.signal?.aborted).toBe(false);
    game.unmount();
    for (const s of tags) expect(s.signal?.aborted).toBe(true);
  });
});

describe('a restart, and what belongs to the round', () => {
  it('hands the new round a prefetch clock of its own', () => {
    const game = mount();
    // A round that asked for boss intents late on its own clock, with one
    // still in flight — which is where a restart actually happens (the end
    // scene's click, or a difficulty change mid-round).
    const before = game.debug().queue;
    before.lastAsk = 140;
    before.busy = true;

    const difficulty = root.querySelector('select[aria-label="difficulty"]') as HTMLSelectElement;
    expect(difficulty).not.toBeNull();
    difficulty.value = 'live';
    difficulty.dispatchEvent(new Event('change'));

    const after = game.debug().queue;
    // A fresh round begins at t = 0. Carried over, `lastAsk` sits in its
    // future and the gate stays shut for most of the new round; `busy` left
    // true shuts it outright until an answer that belongs to the old round
    // comes back.
    expect(after).not.toBe(before);
    expect(after.lastAsk).toBe(Number.NEGATIVE_INFINITY);
    expect(after.busy).toBe(false);
    expect(queueDue(after, 0, 8, 2)).toBe(true);
    // The clock it replaced would have refused the same ask.
    expect(queueDue(before, 0, 8, 2)).toBe(false);
    game.unmount();
  });
});

// The Director played the two-minute beds and heard beds that do not start at
// all. The beds are 110-128 s files of about 1.8 MB each; the shell asked for
// all eight, waited on `canplaythrough` — the WHOLE file buffered — and a bare
// 4000 ms deadline wrote down every bed that had not answered as missing. On
// any ordinary connection that is all eight, so the cabinet said `music:
// chiptune` and played the chiptune over beds that were still downloading.
//
// The module holds its beds at module scope and asks for them once, so each
// case here takes a fresh copy of it.
describe('the beds, while they are still arriving', () => {
  /** Every bed element the module asks for, by the file it asked for. */
  function catchBeds(): Map<string, HTMLAudioElement> {
    const made = new Map<string, HTMLAudioElement>();
    const Real = globalThis.Audio;
    class Watched extends Real {
      constructor() {
        super();
        // jsdom loads no media, which is exactly the state under test: an
        // element that has been asked for and has not answered yet.
        const set = (src: string) => {
          const key = /tracks\/(.+)\.mp3$/.exec(src)?.[1];
          if (key) made.set(key, this as unknown as HTMLAudioElement);
        };
        Object.defineProperty(this, 'src', {
          get: () => '',
          set: (v: string) => set(String(v)),
          configurable: true,
        });
      }
    }
    vi.stubGlobal('Audio', Watched);
    return made;
  }

  /** The cabinet's status word, as a player reads it. */
  function chromeWord(): string {
    return root.querySelector('[aria-label="cabinet"]')?.textContent ?? '';
  }

  /** A fresh copy of the module, mounted, with the beds caught. */
  async function mountFresh(): Promise<{
    beds: Map<string, HTMLAudioElement>;
    game: { unmount: () => void };
    /** The very module instance that owns those beds, for a test that draws one. */
    fresh: typeof import('../src/ghost');
  }> {
    const beds = catchBeds();
    vi.resetModules();
    const fresh = (await import('../src/ghost')) as typeof import('../src/ghost');
    const entry = TAPES[0]!;
    const game = fresh.mountGhost(root, entry.name, entry.tape, () => undefined);
    return { beds, game, fresh };
  }

  it('asks for every bed and says nothing about the music while they load', async () => {
    vi.useFakeTimers();
    try {
      const { beds, game } = await mountFresh();
      expect(beds.size, 'the shell asked for fewer beds than the game has').toBe(TRACK_KEYS.length);
      // Well past any deadline, with not one bed answered: they are still on
      // their way, and a bed on its way is not a missing bed.
      vi.advanceTimersByTime(60_000);
      expect(chromeWord()).not.toContain('music: chiptune');
      // A file that answers with an error IS missing, and that is what the
      // word is for.
      beds.get('poison')!.dispatchEvent(new Event('error'));
      expect(chromeWord()).toContain('music: chiptune');
      game.unmount();
    } finally {
      vi.useRealTimers();
      vi.unstubAllGlobals();
    }
  });

  it('settles a bed on its metadata, not on the whole file being buffered', async () => {
    vi.useFakeTimers();
    try {
      const { beds, game } = await mountFresh();
      // Every bed knows its own length and can begin. None of them has
      // finished downloading, and none of them ever will here.
      for (const el of beds.values()) el.dispatchEvent(new Event('loadedmetadata'));
      vi.advanceTimersByTime(60_000);
      // A late error on a bed the shell already has changes nothing: it is
      // held, so the cabinet keeps its music.
      beds.get('doorman')!.dispatchEvent(new Event('error'));
      expect(chromeWord()).not.toContain('music: chiptune');
      game.unmount();
    } finally {
      vi.useRealTimers();
      vi.unstubAllGlobals();
    }
  });

  it('takes a bed back the moment it arrives, however late that is', async () => {
    vi.useFakeTimers();
    try {
      const { beds, game } = await mountFresh();
      vi.advanceTimersByTime(60_000);
      beds.get('rug')!.dispatchEvent(new Event('error'));
      expect(chromeWord()).toContain('music: chiptune');
      // The deadline settles the chrome and nothing else: the listeners are
      // still on every element, and a bed that answers after it clears its
      // own mark.
      beds.get('rug')!.dispatchEvent(new Event('canplay'));
      expect(chromeWord()).not.toContain('music: chiptune');
      game.unmount();
    } finally {
      vi.useRealTimers();
      vi.unstubAllGlobals();
    }
  });

  // The shooter asked for its whole playlist at full download the moment a
  // round mounted: eight elements at `preload = 'auto'`, about thirteen
  // megabytes, arriving alongside the sprites and the first seconds of play,
  // when a round plays one piece at a time and draws the next when that one
  // ends. A player who went back to the menu after one round paid for pieces
  // they never heard.
  it('asks every bed for its metadata, and promotes the draw and the one behind it', async () => {
    vi.useFakeTimers();
    try {
      const { beds, game, fresh } = await mountFresh();
      // Nothing is asked for at full download at the mount …
      expect([...beds.values()].every((b) => b.preload === 'metadata')).toBe(true);
      // … and the settle rule is unmoved: metadata is still what the chrome
      // waits on, which is the event `preload = 'metadata'` reaches.
      for (const el of beds.values()) el.dispatchEvent(new Event('loadedmetadata'));
      vi.advanceTimersByTime(60_000);
      expect(chromeWord()).not.toContain('music: chiptune');

      // One draw promotes two: the piece the bag handed over and the piece
      // drawn behind it, so the next is buffering while the current plays.
      const drawn = fresh.nextSongBed();
      expect(drawn).toBeDefined();
      const promoted = [...beds.values()].filter((b) => b.preload === 'auto');
      expect(promoted.length).toBe(2);
      expect(promoted).toContain(drawn as unknown as HTMLAudioElement);

      // The second draw is the piece already promoted, and it promotes one
      // more — the walk is unmoved, only the asking is.
      const second = fresh.nextSongBed();
      expect(promoted).toContain(second as unknown as HTMLAudioElement);
      expect(second).not.toBe(drawn);
      expect([...beds.values()].filter((b) => b.preload === 'auto').length).toBe(3);
      game.unmount();
    } finally {
      vi.useRealTimers();
      vi.unstubAllGlobals();
    }
  });
});

// Entering full screen from the button left the game keyboard-dead: focus
// stayed on the button, which is not inside the fullscreen element, so every
// keydown had a control as its target, the key guard bailed before the arrows,
// Space and F, and F could not get back out either. The only recovery was a
// mouse click on the canvas — which at the end scene restarts the round.
describe('full screen, and where the keys are afterwards', () => {
  /** A browser that can go full screen, which jsdom is not. */
  function fullScreenable(): () => void {
    let element: Element | null = null;
    Object.defineProperty(document, 'fullscreenElement', {
      configurable: true,
      get: () => element,
    });
    // Full screen is asked of the root, which outlives a remount: the mock
    // sits on the root itself, so a request made of any other element (the
    // old canvas, say) finds no method and the test reads it as a miss.
    const rootEl = root as unknown as Record<string, unknown>;
    rootEl.requestFullscreen = function (): Promise<void> {
      element = root;
      document.dispatchEvent(new Event('fullscreenchange'));
      return Promise.resolve();
    };
    const docProto = document as unknown as Record<string, unknown>;
    docProto.exitFullscreen = function (): Promise<void> {
      element = null;
      document.dispatchEvent(new Event('fullscreenchange'));
      return Promise.resolve();
    };
    return () => {
      element = null;
      Reflect.deleteProperty(document, 'fullscreenElement');
      Reflect.deleteProperty(document, 'exitFullscreen');
      Reflect.deleteProperty(rootEl, 'requestFullscreen');
    };
  }

  it('asks the root for the screen, so the flow into the next tape keeps it', () => {
    const undo = fullScreenable();
    try {
      const game = mount();
      const full = [...root.querySelectorAll('button')].find(
        (b) => b.textContent === 'Full screen',
      )!;
      full.click();
      expect(document.fullscreenElement, 'the root, not the field').toBe(root);
      // The flow: the mount leaves and the next tape mounts in the same root,
      // the way playAt does. The root never left the document, so the screen
      // is still ours and the new field takes the keys.
      game.unmount();
      const next = mount();
      expect(document.fullscreenElement).toBe(root);
      const label = [...root.querySelectorAll('button')].find((b) =>
        /full screen$/i.test(b.textContent ?? ''),
      )!;
      expect(label.textContent).toBe('Exit full screen');
      expect(document.activeElement).toBe(root.querySelector('canvas'));
      next.unmount();
    } finally {
      undo();
    }
  });

  it('gives the screen back on the way to the menu', () => {
    const undo = fullScreenable();
    try {
      const game = mount();
      const full = [...root.querySelectorAll('button')].find(
        (b) => b.textContent === 'Full screen',
      )!;
      full.click();
      expect(document.fullscreenElement).toBe(root);
      const back = [...root.querySelectorAll('button')].find(
        (b) => b.textContent === 'Back to the cabinets',
      )!;
      back.click();
      expect(document.fullscreenElement, 'the menu is not fullscreen').toBeNull();
      game.unmount();
    } finally {
      undo();
    }
  });

  it('follows the field in, so the arrows and F still reach the game', () => {
    const undo = fullScreenable();
    try {
      const game = mount();
      const canvas = root.querySelector('canvas')!;
      const full = [...root.querySelectorAll('button')].find(
        (b) => b.textContent === 'Full screen',
      )!;
      full.focus();
      expect(document.activeElement).toBe(full);
      full.click();
      expect(document.activeElement, 'the field is what the browser is showing').toBe(canvas);
      expect(full.textContent).toBe('Exit full screen');
      game.unmount();
    } finally {
      undo();
    }
  });

  it('leaves the keys on the field on the way back out', () => {
    const undo = fullScreenable();
    try {
      const game = mount();
      const canvas = root.querySelector('canvas')!;
      const full = [...root.querySelectorAll('button')].find(
        (b) => b.textContent === 'Full screen',
      )!;
      full.click();
      // The browser drops out (Escape, or the F the player pressed on the
      // field): the field keeps the keys, because it is still the game.
      Object.defineProperty(document, 'fullscreenElement', {
        configurable: true,
        get: () => null,
      });
      document.dispatchEvent(new Event('fullscreenchange'));
      expect(document.activeElement).toBe(canvas);
      game.unmount();
    } finally {
      undo();
    }
  });

  it('gives the keys back to the field when the player leaves by the button', () => {
    const undo = fullScreenable();
    try {
      const game = mount();
      const canvas = root.querySelector('canvas')!;
      const full = [...root.querySelectorAll('button')].find(
        (b) => b.textContent === 'Full screen',
      )!;
      full.click();
      expect(document.activeElement).toBe(canvas);
      // The player clicks the button to leave: focus is on the button when
      // the browser drops out, and a key pressed there reaches no game.
      full.focus();
      Object.defineProperty(document, 'fullscreenElement', {
        configurable: true,
        get: () => null,
      });
      document.dispatchEvent(new Event('fullscreenchange'));
      expect(document.activeElement, 'the button kept the keys').toBe(canvas);
      game.unmount();
    } finally {
      undo();
    }
  });
});

// The seat's model pick was field-local, so `fillPilot` fell back to the
// default on every fresh mount: a player who picked a tag lost it at each of a
// shift's four cards and again on every restart-by-remount.
describe('the model the seat sits', () => {
  /** A daemon with these tags and nothing else reachable. */
  function stubTags(names: string[]): void {
    globalThis.fetch = vi.fn((url: string, init?: RequestInit) => {
      signals.push({ url: String(url), signal: init?.signal ?? undefined });
      if (String(url).includes('/ollama/api/tags')) {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ models: names.map((name) => ({ name })) }),
        } as Response);
      }
      return Promise.reject(new Error('nothing else answers in a test'));
    }) as never;
  }

  it('keeps the pick across a mount, and rebuilds the picker only when the tags change', async () => {
    vi.useFakeTimers();
    try {
      const tags = ['qwen2.5:7b-instruct', 'kimi-test:cloud'];
      stubTags(tags);
      const first = mount();
      await vi.advanceTimersByTimeAsync(0);
      const picker = root.querySelector('select[aria-label="model"]') as HTMLSelectElement;
      picker.value = 'qwen2.5:7b-instruct';
      picker.dispatchEvent(new Event('change'));
      expect(readPrefs().model).toBe('qwen2.5:7b-instruct');

      // The probe runs again with the same tags: a select the player may have
      // open is not rebuilt under them.
      const before = [...picker.options];
      await vi.advanceTimersByTimeAsync(5000);
      expect([...picker.options]).toEqual(before);
      first.unmount();

      // A fresh mount — the next card of a shift, or a restart — opens on the
      // pick, before any tag list has come back and after.
      const second = mount();
      const again = root.querySelector('select[aria-label="model"]') as HTMLSelectElement;
      expect(again.value).toBe('qwen2.5:7b-instruct');
      await vi.advanceTimersByTimeAsync(0);
      expect(again.value).toBe('qwen2.5:7b-instruct');
      second.unmount();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('the words the field says out loud', () => {
  it('strips a digit out of the furniture before it is drawn or spoken', () => {
    // callCard has always done this to its own lines; the field's furniture
    // and the shift's closing scene, built from the same tape header values,
    // did not (G8, G10).
    expect(wordsOnly('server gh-api-2')).toBe('server gh-api-');
    expect(wordsOnly('policy allow-3')).toBe('policy allow-');
  });

  it('gives a reader the scene in words once the round is over', () => {
    const frames: FrameRequestCallback[] = [];
    globalThis.requestAnimationFrame = vi.fn((cb: FrameRequestCallback) => {
      frames.push(cb);
      return frames.length;
    }) as unknown as typeof requestAnimationFrame;
    const entry = TAPES[0]!;
    const game = mountGhost(root, entry.name, entry.tape, () => undefined, undefined, false, {
      difficulty: 'recorded',
    });
    const said = root.querySelector('[aria-label="the field in words"]')!;
    expect(said.getAttribute('aria-live')).toBe('polite');
    // The canvas is named for what it is and describes itself with the hint
    // beneath it, rather than carrying the hint's whole sentence as its own
    // name — which made a reader read the same line twice in a row.
    const canvas = root.querySelector('canvas')!;
    expect(canvas.getAttribute('aria-label')).toBe('the field');
    const hint = root.querySelector('#ghost-hint')!;
    expect(canvas.getAttribute('aria-describedby')).toBe('ghost-hint');
    expect(hint.textContent).toContain('Left, right, space.');
    const nextBtn = [...root.querySelectorAll('button')].find(
      (b) => b.textContent === 'Next tape',
    )!;
    let now = 0;
    let guard = 0;
    while (nextBtn.disabled && guard++ < 6000) frames.shift()!((now += 50));
    const text = said.textContent ?? '';
    expect(text).toContain('the round is over');
    expect(text).toContain(entry.name);
    expect(/\d/.test(text), 'no digit reaches the closing words').toBe(false);
    game.unmount();
  });
});

describe('the boss-intent prefetch, on its own', () => {
  it('asks when verbs are short, none is in flight and the wait has passed', () => {
    const clock = newQueueClock();
    expect(queueDue(clock, 0, 8, 2)).toBe(true);
    expect(queueDue(clock, 0, 8, 0), 'nothing is needed').toBe(false);
    clock.lastAsk = 10;
    expect(queueDue(clock, 12, 8, 2), 'the wait has not passed').toBe(false);
    expect(queueDue(clock, 18, 8, 2)).toBe(true);
    clock.busy = true;
    expect(queueDue(clock, 18, 8, 2), 'one is already in flight').toBe(false);
  });

  it('drops verbs drawn for a view that is no longer on the field', () => {
    const roundA = {};
    const roundB = {};
    expect(admitIntents({ left: false, gen: 1, fireGen: 1, asked: roundA, live: roundA })).toBe(
      true,
    );
    // The three ways an answer goes stale. The guard that shipped was `if
    // (left) return` alone, so the last two were queued onto a round the
    // verbs were never drawn for.
    expect(admitIntents({ left: true, gen: 1, fireGen: 1, asked: roundA, live: roundA })).toBe(
      false,
    );
    expect(admitIntents({ left: false, gen: 1, fireGen: 2, asked: roundA, live: roundA })).toBe(
      false,
    );
    expect(admitIntents({ left: false, gen: 1, fireGen: 1, asked: roundA, live: roundB })).toBe(
      false,
    );
  });
});

describe("the fire seat's own fetch", () => {
  it("keeps the caller's deadline and adds the mount's revoke", () => {
    const budget = new AbortController();
    const mountCtl = new AbortController();
    const composed = withSignal({ method: 'POST', signal: budget.signal }, mountCtl.signal);
    // Whatever else the caller passed is still there.
    expect(composed.method).toBe('POST');
    // The caller's signal is the ask's only deadline — `chatOnce` passes
    // `AbortSignal.timeout(budget.timeoutMs)`. Spread first and overwritten,
    // it was discarded, and a daemon that accepted the connection and then
    // hung left the ask pending for the life of the mount with no timeout
    // word anywhere on the status row.
    budget.abort();
    expect(composed.signal?.aborted, "the caller's deadline still fires").toBe(true);

    // And the mount's own revoke still reaches it: a restart or a leave drops
    // an ask that is still in the air.
    const other = new AbortController();
    const revoke = new AbortController();
    const both = withSignal({ signal: other.signal }, revoke.signal);
    expect(both.signal?.aborted).toBe(false);
    revoke.abort();
    expect(both.signal?.aborted).toBe(true);

    // A caller with no signal of its own gets the mount's, untouched.
    const alone = new AbortController();
    expect(withSignal(undefined, alone.signal).signal).toBe(alone.signal);
  });
});

describe('the prefs this browser keeps', () => {
  it('leaves a key it does not know alone while another is written', () => {
    // A field an older or newer bundle wrote, beside one this build owns.
    localStorage.setItem(
      'ghost.prefs',
      JSON.stringify({ difficulty: 'live', best: 'a run of words' }),
    );
    // Any of the six controls is enough: this is the shake checkbox.
    writePrefs({ shake: 'off' });

    const raw = JSON.parse(localStorage.getItem('ghost.prefs')!) as Record<string, unknown>;
    expect(raw.best, 'a pref this build has never heard of is not this build to erase').toBe(
      'a run of words',
    );
    expect(raw.shake).toBe('off');
    expect(raw.difficulty).toBe('live');
    // The read is still the strict allowlist: the unknown key is kept for
    // whoever wrote it and never handed to the game.
    expect((readPrefs() as Record<string, unknown>).best).toBeUndefined();
    expect(readPrefs().shake).toBe('off');
  });
});

// ——— the sound, and the context under it ——————————————————————————————————
// The score lives as long as the page, so each of these takes a fresh
// instance of the module: a context one case built must not be the context
// the next one finds already there.

/** A fresh instance of the module, whose page-lived score is at nothing. */
async function freshGhost(): Promise<typeof import('../src/ghost')> {
  vi.resetModules();
  return import('../src/ghost');
}

/** Swap in a context class for one case, and put back whatever was there. */
function withAudioContext(klass: unknown, body: () => void | Promise<void>): void | Promise<void> {
  const holder = globalThis as { AudioContext?: unknown };
  const was = holder.AudioContext;
  holder.AudioContext = klass;
  const undo = () => {
    if (was === undefined) delete holder.AudioContext;
    else holder.AudioContext = was;
  };
  try {
    const out = body();
    if (out instanceof Promise) return out.finally(undo);
    undo();
    return out;
  } catch (err) {
    undo();
    throw err;
  }
}

function paramStub() {
  return {
    value: 0,
    setValueAtTime: () => undefined,
    exponentialRampToValueAtTime: () => undefined,
    linearRampToValueAtTime: () => undefined,
    cancelScheduledValues: () => undefined,
  };
}

describe('the context the sound is built on', () => {
  it('plays the round silent when the browser will not build one', async () => {
    const ghost = await freshGhost();
    let built = 0;
    class Refuses {
      constructor() {
        built += 1;
        throw new Error('no audio on this browser');
      }
    }
    await withAudioContext(Refuses, () => {
      const entry = TAPES[0]!;
      // `startAudio` is the mount building the context itself, which is where
      // a throw escaped and took the whole mount down with it rather than
      // costing the sound alone.
      const game = ghost.mountGhost(root, entry.name, entry.tape, () => undefined, undefined, true);
      expect(built).toBe(1);
      const canvas = root.querySelector('canvas')!;
      canvas.dispatchEvent(new MouseEvent('click'));
      expect(built, 'a construction that threw is tried once, not once a gesture').toBe(1);
      const chrome = root.querySelector('span[aria-label="cabinet"]')!;
      expect(chrome.textContent, 'and the row says the sound is gone').toContain('sound');
      game.unmount();
    });
  });

  it('asks a context that is not running to come back, and says so when it will not', async () => {
    const ghost = await freshGhost();
    const made: FakeCtx[] = [];
    class FakeCtx {
      // WebKit's own word for a context an interruption took away. It is not
      // 'suspended', so a test for that state alone never matched it.
      state = 'interrupted';
      currentTime = 0;
      destination = {};
      resumes = 0;
      readonly onState: (() => void)[] = [];
      constructor() {
        made.push(this);
      }
      createGain() {
        return { gain: paramStub(), connect: () => undefined, disconnect: () => undefined };
      }
      createOscillator() {
        return {
          type: 'sine',
          frequency: paramStub(),
          connect: () => undefined,
          disconnect: () => undefined,
          start: () => undefined,
          stop: () => undefined,
        };
      }
      resume() {
        this.resumes += 1;
        return Promise.resolve();
      }
      close() {
        return Promise.resolve();
      }
      addEventListener(type: string, fn: () => void) {
        if (type === 'statechange') this.onState.push(fn);
      }
      removeEventListener() {
        /* the mount gives the listener back; nothing here reads it */
      }
    }
    await withAudioContext(FakeCtx, async () => {
      const entry = TAPES[0]!;
      const game = ghost.mountGhost(root, entry.name, entry.tape, () => undefined, undefined, true);
      const ctx = made[0]!;
      // Ghost's `ensureAudio` only ever constructed the context; it never
      // asked it to run, so a context handed back asleep stayed asleep.
      expect(ctx.resumes).toBe(1);
      await new Promise((done) => setTimeout(done, 0));
      const chrome = root.querySelector('span[aria-label="cabinet"]')!;
      expect(chrome.textContent, 'a refusal is a word, not silence').toContain('asleep');
      // The browser says the state moved, and it is still not running.
      for (const fn of ctx.onState) fn();
      expect(ctx.resumes, 'every state but running is asked again').toBe(2);
      game.unmount();
    });
  });
});

describe('a probe on a machine where nothing is listening', () => {
  it('backs off rather than asking every five seconds for the whole round', async () => {
    vi.useFakeTimers();
    try {
      const game = mount();
      const tags = () => signals.filter((s) => s.url.includes('/ollama/api/tags')).length;
      await vi.advanceTimersByTimeAsync(0);
      expect(tags(), 'the mount looks once').toBe(1);

      // The word is already on the row; what is counted from here is only the
      // re-announcing of a word that has not changed.
      const seat = root.querySelector('span[aria-label="seat"]')!;
      // Said in the cabinet's own words: 'daemon' is a developer's word and
      // the row under the field is a player's.
      expect(seat.textContent).toBe(NO_MODEL_WORD);
      expect(seat.getAttribute('aria-live'), 'the transient seat spans stay quiet').toBe('off');
      let rewrites = 0;
      const watch = new MutationObserver((records) => {
        rewrites += records.length;
      });
      watch.observe(seat, { childList: true, characterData: true, subtree: true });

      await vi.advanceTimersByTimeAsync(5000);
      expect(tags(), 'the first retry is still five seconds').toBe(2);
      await vi.advanceTimersByTimeAsync(5000);
      expect(tags(), 'the wait doubled, so nothing is asked here').toBe(2);
      await vi.advanceTimersByTimeAsync(5000);
      expect(tags()).toBe(3);

      expect(rewrites, 'a live region is not rewritten with the word it has').toBe(0);
      expect(watch.takeRecords().length).toBe(0);
      watch.disconnect();
      game.unmount();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('the end scene, and where the play goes next', () => {
  it('flows into the next tape by itself once the scene has held, by the path the Next button takes', () => {
    // A frame clock of our own: the mount's loop is driven by hand.
    const frames: FrameRequestCallback[] = [];
    globalThis.requestAnimationFrame = vi.fn((cb: FrameRequestCallback) => {
      frames.push(cb);
      return frames.length;
    }) as unknown as typeof requestAnimationFrame;
    const onNext = vi.fn();
    const entry = TAPES[0]!;
    const game = mountGhost(root, entry.name, entry.tape, () => undefined, onNext, false, {
      difficulty: 'recorded',
    });
    const nextBtn = [...root.querySelectorAll('button')].find(
      (b) => b.textContent === 'Next tape',
    )!;
    expect(nextBtn.disabled).toBe(true);
    // Run the round out at fifty milliseconds a frame: the scene comes when
    // the tape's clock runs down.
    let now = 0;
    let guard = 0;
    while (nextBtn.disabled && guard++ < 6000) {
      const cb = frames.shift()!;
      now += 50;
      cb(now);
    }
    expect(nextBtn.disabled).toBe(false);
    expect(onNext).not.toHaveBeenCalled();
    // And it says so. The scene used to start a whole new tape with no
    // warning over a player who was reading the trophies.
    const chrome = root.querySelector('[aria-label="cabinet"]')!;
    expect(chrome.textContent).toContain('the next tape follows on its own');
    // The scene holds: one second in, nothing has moved on.
    const sceneAt = now;
    while (now - sceneAt < 1000) {
      frames.shift()!((now += 50));
    }
    expect(onNext).not.toHaveBeenCalled();
    // Past the hold, the play flows on exactly once and the loop stops asking for frames.
    while (now - sceneAt < NEXT_TAPE_S * 1000 + 100 && frames.length > 0) {
      frames.shift()!((now += 50));
    }
    expect(onNext).toHaveBeenCalledTimes(1);
    expect(frames.length).toBe(0);
    game.unmount();
  });

  it('stops the clock when the player says they are still there', () => {
    const frames: FrameRequestCallback[] = [];
    globalThis.requestAnimationFrame = vi.fn((cb: FrameRequestCallback) => {
      frames.push(cb);
      return frames.length;
    }) as unknown as typeof requestAnimationFrame;
    const onNext = vi.fn();
    const entry = TAPES[0]!;
    const game = mountGhost(root, entry.name, entry.tape, () => undefined, onNext, false, {
      difficulty: 'recorded',
    });
    const nextBtn = [...root.querySelectorAll('button')].find(
      (b) => b.textContent === 'Next tape',
    )!;
    let now = 0;
    let guard = 0;
    while (nextBtn.disabled && guard++ < 6000) frames.shift()!((now += 50));
    const sceneAt = now;
    // The arrows and fire do not hold the scene: a player is still on them
    // when it lands, and the tape must flow on regardless. Escape does hold
    // it: a reader is still reading. Clicking the field is NOT this either:
    // that restarts the same tape.
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft' }));
    window.dispatchEvent(new KeyboardEvent('keydown', { key: ' ' }));
    const chrome = root.querySelector('[aria-label="cabinet"]')!;
    expect(chrome.textContent).toContain('the next tape follows on its own');
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(chrome.textContent).toContain('it waits for you now');
    while (now - sceneAt < NEXT_TAPE_S * 1000 * 2 && frames.length > 0) {
      frames.shift()!((now += 50));
    }
    expect(onNext, 'the timer the player stopped stays stopped').not.toHaveBeenCalled();
    // The way on is still there, as a button.
    nextBtn.click();
    expect(onNext).toHaveBeenCalledTimes(1);
    game.unmount();
  });

  it('holds the scene when there is nothing to flow into', () => {
    const frames: FrameRequestCallback[] = [];
    globalThis.requestAnimationFrame = vi.fn((cb: FrameRequestCallback) => {
      frames.push(cb);
      return frames.length;
    }) as unknown as typeof requestAnimationFrame;
    const entry = TAPES[0]!;
    const game = mountGhost(root, entry.name, entry.tape, () => undefined, undefined, false, {
      difficulty: 'recorded',
    });
    const nextBtn = [...root.querySelectorAll('button')].find(
      (b) => b.textContent === 'Next tape',
    )!;
    let now = 0;
    let guard = 0;
    while (nextBtn.disabled && guard++ < 6000) frames.shift()!((now += 50));
    const sceneAt = now;
    while (now - sceneAt < NEXT_TAPE_S * 1000 * 2) frames.shift()!((now += 50));
    // Still asking for frames: the scene is up and stays.
    expect(frames.length).toBe(1);
    game.unmount();
  });
});

// ——— the chrome under the field ————————————————————————————————————————————
// Stage D. The chrome was one wrapping flex row carrying up to eleven controls
// of four different grammars with the explanations interleaved between them,
// and the hint under it promised a key the build may have hidden.

describe('the chrome under the field', () => {
  /** The rows under the canvas, in the order the mount lays them down. */
  function rows(): HTMLElement[] {
    return [...root.querySelectorAll('section.column > div.row')] as HTMLElement[];
  }

  it('separates what acts from what is set', () => {
    const game = mount();
    const [actions, settings] = rows();
    // The actions: the buttons a player reaches for mid-round or at end-of-round, and
    // nothing that only sets something.
    expect([...(actions?.children ?? [])].map((n) => n.tagName.toLowerCase())).toEqual([
      'button',
      'button',
      'button',
    ]);
    expect([...(actions?.querySelectorAll('button') ?? [])].map((b) => b.textContent)).toEqual([
      'Full screen',
      'Replay tape',
      'Next tape',
    ]);
    // The settings: the rung, the sound, the feel, the shake, and — in a dev
    // build, which is what a test is — the seats.
    expect(settings?.querySelector('select[aria-label="difficulty"]')).not.toBeNull();
    expect(settings?.querySelector('select[aria-label="model"]')).not.toBeNull();
    expect(settings?.getAttribute('data-local-seats')).toBe('on');
    // The way out is neither, and stays last on the page after the hint.
    const wrap = root.querySelector('section.column')!;
    const last = wrap.lastElementChild as HTMLElement;
    expect(last.tagName.toLowerCase()).toBe('button');
    expect(last.textContent).toBe('Back to the cabinets');
    game.unmount();
  });

  it('keeps a grayed box and the words about it in one group', () => {
    const game = mount();
    const box = root.querySelector('#ghost-why-seat')!.closest('.seat-group')!;
    // What it is, why it is gray, and the box itself: one box that the
    // wrapping row cannot break between.
    expect(box.querySelector('#ghost-what-seat')).not.toBeNull();
    const input = box.querySelector('input')!;
    expect(input.type).toBe('checkbox');
    expect(input.getAttribute('aria-describedby')).toBe('ghost-what-seat ghost-why-seat');
    // The sentence that used to live only in a `title`, now in the page.
    const what = root.querySelector('#ghost-what-seat')!;
    expect(what.textContent).toBe(input.closest('label')!.title);
    expect(what.className).toBe('offscreen');
    game.unmount();
  });

  it('promises F only where F does something', () => {
    const game = mount();
    // jsdom hands a canvas no fullscreen API, which is also the browser the
    // Full screen button hides itself on. The hint used to name F anyway.
    expect(root.querySelector('#ghost-hint')!.textContent).toBe(
      'Left, right, space. Click the field or press Enter to restart the same tape.',
    );
    const full = [...root.querySelectorAll('button')].find((b) => b.textContent === 'Full screen');
    expect(full?.hidden).toBe(true);
    game.unmount();
  });

  it('names F where F works, and takes a shift last clause without it', () => {
    const proto = HTMLElement.prototype as unknown as Record<string, unknown>;
    proto.requestFullscreen = function (): Promise<void> {
      return Promise.resolve();
    };
    try {
      const entry = TAPES[0]!;
      const game = mountGhost(root, entry.name, entry.tape, () => undefined, undefined, false, {
        hintTail: 'Click the field to retake this call.',
      });
      // One sentence, built from the clauses that apply: a shift supplies its
      // last clause only, so it cannot repeat the promise about F.
      expect(root.querySelector('#ghost-hint')!.textContent).toBe(
        'Left, right, space. F toggles full screen. Click the field to retake this call.',
      );
      game.unmount();
    } finally {
      Reflect.deleteProperty(proto, 'requestFullscreen');
    }
  });
});

// Ghost is dressed for a phone — the stylesheet re-pads the shell and
// re-sizes the field under 640px — and could not be played on one: the only
// inputs were a window keydown and keyup and a click that restarts a finished
// round, so a finger could start a round and then do nothing but watch it
// end. The sim reads three booleans once a frame plus `toX` and `autoFire`,
// so the zones write all five and the sim is untouched.
describe('the zones a finger plays the field with', () => {
  /** A pointer event jsdom will carry, with the fields the wiring reads. */
  function pointer(type: string, id: number, opts?: { clientX?: number; clientY?: number }): Event {
    const e = new Event(type, { bubbles: true, cancelable: true });
    Object.defineProperty(e, 'pointerId', { value: id });
    if (opts?.clientX !== undefined) Object.defineProperty(e, 'clientX', { value: opts.clientX });
    if (opts?.clientY !== undefined) Object.defineProperty(e, 'clientY', { value: opts.clientY });
    return e;
  }

  function pad(which: 'left' | 'right' | 'fire'): HTMLElement {
    return root.querySelector(`.pad-${which}`) as HTMLElement;
  }

  it('holds a move down while a finger is on the zone, and lets it go', () => {
    const game = mount();
    expect(pad('left')).not.toBeNull();
    expect(pad('fire')).not.toBeNull();
    expect(game.debug().input.left).toBe(false);

    pad('left').dispatchEvent(pointer('pointerdown', 1));
    expect(game.debug().input.left).toBe(true);
    // A hold, not a tap: fire is held the same way a move is.
    // Touch fire writes autoFire; keyboard space writes fire.
    pad('fire').dispatchEvent(pointer('pointerdown', 2));
    expect(game.debug().input.autoFire).toBe(true);
    expect(game.debug().input.fire).toBe(false);

    pad('left').dispatchEvent(pointer('pointerup', 1));
    expect(game.debug().input.left).toBe(false);
    expect(game.debug().input.autoFire, 'the other finger is still down').toBe(true);
    pad('fire').dispatchEvent(pointer('pointercancel', 2));
    expect(game.debug().input.autoFire).toBe(false);
    game.unmount();
  });

  it('keeps a move held when a second finger takes the same zone', () => {
    const game = mount();
    pad('right').dispatchEvent(pointer('pointerdown', 1));
    pad('right').dispatchEvent(pointer('pointerdown', 2));
    pad('right').dispatchEvent(pointer('pointerup', 1));
    // One finger let go, one is still on it: the ship keeps moving.
    expect(game.debug().input.right).toBe(true);
    pad('right').dispatchEvent(pointer('pointerup', 2));
    expect(game.debug().input.right).toBe(false);
    game.unmount();
  });

  it('ignores a release from a pointer it never had', () => {
    const game = mount();
    pad('left').dispatchEvent(pointer('pointerdown', 1));
    pad('left').dispatchEvent(pointer('pointerleave', 9));
    expect(game.debug().input.left).toBe(true);
    game.unmount();
  });

  it('writes toX from pointer position on move zones and clears it on release', () => {
    const game = mount();
    expect(game.debug().input.toX).toBeUndefined();
    pad('left').dispatchEvent(pointer('pointerdown', 1, { clientX: 80 }));
    expect(game.debug().input.toX).toBe(80);
    pad('left').dispatchEvent(pointer('pointermove', 1, { clientX: 120 }));
    expect(game.debug().input.toX).toBe(120);
    pad('left').dispatchEvent(pointer('pointerup', 1));
    expect(game.debug().input.toX).toBeUndefined();
    game.unmount();
  });

  it('keeps toX while any move zone is still held', () => {
    const game = mount();
    pad('left').dispatchEvent(pointer('pointerdown', 1, { clientX: 50 }));
    pad('right').dispatchEvent(pointer('pointerdown', 2, { clientX: 400 }));
    pad('left').dispatchEvent(pointer('pointerup', 1));
    // Right is still held; toX stays from the last move event.
    expect(game.debug().input.toX).toBe(400);
    pad('right').dispatchEvent(pointer('pointerup', 2));
    expect(game.debug().input.toX).toBeUndefined();
    game.unmount();
  });
});

describe('input resets, closed AudioContext, and unmount/prefetch safety in ghost.ts', () => {
  it('handles A/D case release with Shift, ignores modified shortcuts, and releases keys and zones on blur, hidden visibility, and lostpointercapture', () => {
    const game = mount();
    const pointer = (type: string, id: number): Event => {
      const e = new Event(type, { bubbles: true, cancelable: true });
      Object.defineProperty(e, 'pointerId', { value: id });
      return e;
    };

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', bubbles: true }));
    expect(game.debug().input.left).toBe(true);
    window.dispatchEvent(new KeyboardEvent('keyup', { key: 'A', bubbles: true }));
    expect(game.debug().input.left).toBe(false);

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'd', bubbles: true }));
    expect(game.debug().input.right).toBe(true);
    window.dispatchEvent(new KeyboardEvent('keyup', { key: 'D', bubbles: true }));
    expect(game.debug().input.right).toBe(false);

    const modEv = new KeyboardEvent('keydown', {
      key: 'a',
      ctrlKey: true,
      bubbles: true,
      cancelable: true,
    });
    window.dispatchEvent(modEv);
    expect(game.debug().input.left).toBe(false);
    expect(modEv.defaultPrevented).toBe(false);

    // blur clears held keys and touch zones
    window.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }));
    const padLeft = root.querySelector('.pad-left') as HTMLElement;
    padLeft.dispatchEvent(pointer('pointerdown', 10));
    expect(game.debug().input.fire).toBe(true);
    expect(game.debug().input.left).toBe(true);
    window.dispatchEvent(new Event('blur'));
    expect(game.debug().input.fire).toBe(false);
    expect(game.debug().input.left).toBe(false);

    // visibilitychange hidden clears held inputs and zones
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    expect(game.debug().input.right).toBe(true);
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
    document.dispatchEvent(new Event('visibilitychange'));
    expect(game.debug().input.right).toBe(false);
    Reflect.deleteProperty(document, 'visibilityState');

    // lostpointercapture releases held zone
    padLeft.dispatchEvent(pointer('pointerdown', 11));
    expect(game.debug().input.left).toBe(true);
    padLeft.dispatchEvent(pointer('lostpointercapture', 11));
    expect(game.debug().input.left).toBe(false);

    game.unmount();
  });

  it('removes take src attribute on unmount, tolerates matchMedia without addEventListener, guards closed AudioContext, clamps frame dt, and catches askNextIntents failures', async () => {
    const madeAudios: HTMLAudioElement[] = [];
    const RealAudio = globalThis.Audio;
    class TrackedAudio extends RealAudio {
      constructor() {
        super();
        madeAudios.push(this);
      }
    }
    vi.stubGlobal('Audio', TrackedAudio);

    const origMatchMedia = window.matchMedia;
    window.matchMedia = (() =>
      ({ matches: false }) as unknown as MediaQueryList) as typeof window.matchMedia;

    const frames: FrameRequestCallback[] = [];
    globalThis.requestAnimationFrame = vi.fn((cb: FrameRequestCallback) => {
      frames.push(cb);
      return frames.length;
    }) as unknown as typeof requestAnimationFrame;

    // Closed AudioContext must never call resume() or show sound: asleep
    class ClosedAudioContext {
      state = 'closed';
      currentTime = 0;
      destination = {};
      resumes = 0;
      createGain() {
        return { gain: paramStub(), connect: () => undefined, disconnect: () => undefined };
      }
      createOscillator() {
        return {
          type: 'sine',
          frequency: paramStub(),
          connect: () => undefined,
          disconnect: () => undefined,
          start: () => undefined,
          stop: () => undefined,
        };
      }
      resume() {
        this.resumes += 1;
        return Promise.resolve();
      }
      close() {
        return Promise.resolve();
      }
      addEventListener() {
        /* noop */
      }
      removeEventListener() {
        /* noop */
      }
    }

    let rejectGenerate: ((e: Error) => void) | null = null;
    const generateSignals: (AbortSignal | undefined)[] = [];
    globalThis.fetch = vi.fn((url: string, init?: RequestInit) => {
      signals.push({ url: String(url), signal: init?.signal ?? undefined });
      if (String(url).includes('/ollama/api/tags')) {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ models: [{ name: 'qwen2.5:7b-instruct' }] }),
        } as Response);
      }
      if (String(url).includes('/ollama/api/generate')) {
        generateSignals.push(init?.signal ?? undefined);
        return new Promise((_res, rej) => {
          rejectGenerate = rej;
        });
      }
      return Promise.reject(new Error('nope'));
    }) as never;

    try {
      await withAudioContext(ClosedAudioContext, async () => {
        const ghost = await freshGhost();
        const entry = TAPES[0]!;
        const game = ghost.mountGhost(
          root,
          entry.name,
          entry.tape,
          () => undefined,
          undefined,
          true,
          {
            difficulty: 'seat',
          },
        );

        await Promise.resolve();
        await Promise.resolve();
        expect(root.querySelector('span[aria-label="cabinet"]')?.textContent ?? '').not.toContain(
          'asleep',
        );

        const takeEl = madeAudios[0]!;
        takeEl.setAttribute('src', '/voice/audio/deadbeef.wav');

        // Enable Ollama bosses checkbox and step until askNextIntents dispatches /ollama/api/generate
        const ollamaBox = root.querySelector('input[type="checkbox"]') as HTMLInputElement;
        if (!ollamaBox.checked && !ollamaBox.disabled) {
          ollamaBox.checked = true;
          ollamaBox.dispatchEvent(new Event('change'));
        }
        let t = 1000;
        // Negative jump on frame(now) must clamp cleanly
        frames.shift()!(500);
        for (
          let step = 0;
          step < 300 && generateSignals.length === 0 && frames.length > 0;
          step++
        ) {
          frames.shift()!((t += 50));
        }

        if (generateSignals.length > 0) {
          expect(game.debug().queue.busy).toBe(true);
          rejectGenerate?.(new Error('daemon dropped'));
          await new Promise((r) => setTimeout(r, 0));
          expect(game.debug().queue.busy).toBe(false);
        }

        const voiceSignals = signals.filter((s) => s.url.includes('/voice/health'));
        expect(voiceSignals.every((s) => s.signal !== undefined)).toBe(true);

        game.unmount();
        expect(takeEl.getAttribute('src')).toBeNull();
        for (const s of voiceSignals) expect(s.signal?.aborted).toBe(true);
        // Post-unmount rAF callback is ignored cleanly
        const beforeCount = frames.length;
        frames.forEach((cb) => cb(99999));
        expect(frames.length).toBe(beforeCount);
      });
    } finally {
      window.matchMedia = origMatchMedia;
      vi.unstubAllGlobals();
    }
  });

  it('degrades cleanly on null 2D context and missing Audio, un-ducks on takeEl error, and recovers closed session music.ctx', async () => {
    const madeAudios: HTMLAudioElement[] = [];
    const RealAudio = globalThis.Audio;
    class TrackedAudio extends RealAudio {
      constructor() {
        super();
        madeAudios.push(this);
      }
    }

    // 1. Null 2D canvas + undefined Audio -> no synchronous throw, surfaces display notice
    HTMLCanvasElement.prototype.getContext = vi.fn(() => null) as never;
    vi.stubGlobal('Audio', undefined);
    try {
      const ghost = await freshGhost();
      const entry = TAPES[0]!;
      const game = ghost.mountGhost(
        root,
        entry.name,
        entry.tape,
        () => undefined,
        undefined,
        false,
      );
      expect(root.querySelector('span[aria-label="cabinet"]')?.textContent).toContain(
        'display: unavailable',
      );
      game.unmount();
    } finally {
      vi.unstubAllGlobals();
    }

    // 2. takeEl 'error' clears src and un-ducks beds, and closed music.ctx rebuilds on next gesture/mount
    HTMLCanvasElement.prototype.getContext = vi.fn(() => canvasStub()) as never;
    vi.stubGlobal('Audio', TrackedAudio);
    const createdCtxs: { state: string; resumes: number }[] = [];
    class SessionCtx {
      state = 'running';
      currentTime = 0;
      destination = {};
      resumes = 0;
      readonly listeners = new Map<string, Set<() => void>>();
      constructor() {
        createdCtxs.push(this);
      }
      createGain() {
        return { gain: paramStub(), connect: () => undefined, disconnect: () => undefined };
      }
      createOscillator() {
        return {
          type: 'sine',
          frequency: paramStub(),
          connect: () => undefined,
          disconnect: () => undefined,
          start: () => undefined,
          stop: () => undefined,
        };
      }
      resume() {
        this.resumes += 1;
        this.state = 'running';
        return Promise.resolve();
      }
      close() {
        this.state = 'closed';
        return Promise.resolve();
      }
      addEventListener(type: string, fn: () => void) {
        let s = this.listeners.get(type);
        if (!s) {
          s = new Set();
          this.listeners.set(type, s);
        }
        s.add(fn);
      }
      removeEventListener(type: string, fn: () => void) {
        this.listeners.get(type)?.delete(fn);
      }
    }

    try {
      await withAudioContext(SessionCtx, async () => {
        const ghost = await freshGhost();
        const entry = TAPES[0]!;
        const game1 = ghost.mountGhost(
          root,
          entry.name,
          entry.tape,
          () => undefined,
          undefined,
          true,
        );
        expect(createdCtxs).toHaveLength(1);
        const takeEl = madeAudios[0]!;
        takeEl.setAttribute('src', '/voice/audio/abcd1234.wav');
        takeEl.dispatchEvent(new Event('error'));
        expect(takeEl.getAttribute('src')).toBeNull();

        // Simulate browser closing session AudioContext -> next mount/gesture rebuilds a fresh context
        createdCtxs[0]!.state = 'closed';
        game1.unmount();

        const game2 = ghost.mountGhost(
          root,
          entry.name,
          entry.tape,
          () => undefined,
          undefined,
          true,
        );
        expect(createdCtxs).toHaveLength(2);
        game2.unmount();
      });
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('allows Escape to hold the closing scene from control focus, names Escape hold in FLOW_ON/hint, un-clamps landscape layoutField, and keeps fullscreen live regions accessible', () => {
    // 1. Short/landscape viewport produces s = 0 and clears inline canvas dimensions
    const origH = Object.getOwnPropertyDescriptor(window, 'innerHeight');
    const origW = Object.getOwnPropertyDescriptor(window, 'innerWidth');
    try {
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: 844 });
      Object.defineProperty(window, 'innerHeight', { configurable: true, value: 390 });
      const shortGame = mount();
      const field = root.querySelector('canvas.field') as HTMLCanvasElement;
      expect(field.style.width).toBe('');
      expect(field.style.height).toBe('');
      shortGame.unmount();
    } finally {
      if (origH) Object.defineProperty(window, 'innerHeight', origH);
      else Reflect.deleteProperty(window, 'innerHeight');
      if (origW) Object.defineProperty(window, 'innerWidth', origW);
      else Reflect.deleteProperty(window, 'innerWidth');
    }

    // 2. When onNext is present, hint and FLOW_ON advertise Escape hold, and Escape holds even when a control button is focused
    const frames: FrameRequestCallback[] = [];
    globalThis.requestAnimationFrame = vi.fn((cb: FrameRequestCallback) => {
      frames.push(cb);
      return frames.length;
    }) as unknown as typeof requestAnimationFrame;
    const onNext = vi.fn();
    const entry = TAPES[0]!;
    const game = mountGhost(root, entry.name, entry.tape, () => undefined, onNext, false, {
      difficulty: 'recorded',
    });

    expect(root.querySelector('#ghost-hint')!.textContent).toContain(
      'Escape holds the closing scene.',
    );
    const nextBtn = [...root.querySelectorAll('button')].find(
      (b) => b.textContent === 'Next tape',
    )!;
    const backBtn = [...root.querySelectorAll('button')].find(
      (b) => b.textContent === 'Back to the cabinets',
    ) as HTMLButtonElement;

    let now = 0;
    let guard = 0;
    while (nextBtn.disabled && guard++ < 6000) frames.shift()!((now += 50));

    const chrome = root.querySelector('[aria-label="cabinet"]')!;
    expect(chrome.textContent).toContain('the next tape follows on its own; press Escape to hold');

    // Focus sits on a chrome control button -> Escape STILL invokes holdScene()!
    backBtn.focus();
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(chrome.textContent).toContain('it waits for you now');

    const sceneAt = now;
    while (now - sceneAt < NEXT_TAPE_S * 1000 * 2 && frames.length > 0) {
      frames.shift()!((now += 50));
    }
    expect(onNext).not.toHaveBeenCalled();
    game.unmount();

    // 3. Fullscreen CSS overrides visibility: hidden on offscreen / status live regions
    const here = path.dirname(fileURLToPath(import.meta.url));
    const html = readFileSync(path.resolve(here, '..', 'index.html'), 'utf8');
    expect(html).toMatch(/main\.playing:fullscreen\s+\.offscreen[\s\S]*?visibility:\s*visible/);
    expect(html).toMatch(
      /main\.playing:fullscreen\s+\[aria-live='polite'\][\s\S]*?visibility:\s*visible/,
    );
    expect(html).toMatch(
      /main\.playing:fullscreen\s+\[role='status'\][\s\S]*?visibility:\s*visible/,
    );
  });

  it('sets canvas role, mute aria-pressed, volume slider, toolbar focus return, keyboard replay, and focusin auto-advance hold (2e55bd34, 1eef2c5b)', () => {
    const frames: FrameRequestCallback[] = [];
    globalThis.requestAnimationFrame = vi.fn((cb: FrameRequestCallback) => {
      frames.push(cb);
      return frames.length;
    }) as unknown as typeof requestAnimationFrame;
    const onNext = vi.fn();
    const entry = TAPES[0]!;
    const game = mountGhost(root, entry.name, entry.tape, () => undefined, onNext, false, {
      difficulty: 'recorded',
    });

    const canvas = root.querySelector('canvas.field') as HTMLCanvasElement;
    expect(canvas.getAttribute('role')).toBe('application');

    // Mute button exposes aria-pressed and returns focus to canvas after click
    const muteBtn = [...root.querySelectorAll('button')].find((b) =>
      (b.textContent ?? '').startsWith('sound:'),
    ) as HTMLButtonElement;
    expect(muteBtn.getAttribute('aria-pressed')).toBe('true');
    muteBtn.focus();
    muteBtn.click();
    expect(muteBtn.getAttribute('aria-pressed')).toBe('false');
    expect(document.activeElement).toBe(canvas);
    muteBtn.click();
    expect(muteBtn.getAttribute('aria-pressed')).toBe('true');
    expect(document.activeElement).toBe(canvas);

    // Feel select and shake toggle return focus to canvas so arrow keys keep working
    const feel = root.querySelector('select[aria-label="feel"]') as HTMLSelectElement;
    feel.focus();
    feel.value = 'medium';
    feel.dispatchEvent(new Event('change'));
    expect(document.activeElement).toBe(canvas);

    // Volume slider updates aria-valuetext and persists to ghost.prefs
    const slider = root.querySelector(
      'input[type="range"][aria-label="volume"]',
    ) as HTMLInputElement;
    expect(slider).not.toBeNull();
    slider.value = '40';
    slider.dispatchEvent(new Event('input'));
    expect(slider.getAttribute('aria-valuetext')).toBe('40%');
    expect(readPrefs().volume).toBeCloseTo(0.4, 5);

    // Reach closing scene -> focusin on controls pauses 2.5s auto-advance without pointer hover
    const replayBtn = [...root.querySelectorAll('button')].find(
      (b) => b.textContent === 'Replay tape',
    ) as HTMLButtonElement;
    expect(replayBtn.disabled).toBe(true);
    let now = 0;
    let guard = 0;
    while (replayBtn.disabled && guard++ < 6000) frames.shift()!((now += 50));
    expect(replayBtn.disabled).toBe(false);

    const chrome = root.querySelector('[aria-label="cabinet"]')!;
    replayBtn.focus();
    replayBtn.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    expect(chrome.textContent).toContain('it waits for you now');

    const heldAt = now;
    while (now - heldAt < NEXT_TAPE_S * 1000 * 2 && frames.length > 0) {
      frames.shift()!((now += 50));
    }
    expect(onNext).not.toHaveBeenCalled();

    // Replay via keyboard Enter on canvas restarts the round without mouse click
    canvas.focus();
    const enterEv = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
    canvas.dispatchEvent(enterEv);
    expect(enterEv.defaultPrevented).toBe(true);
    expect(replayBtn.disabled).toBe(true);
    expect(game.debug().t).toBe(0);

    // Reach scene again and replay via Replay tape button
    guard = 0;
    while (replayBtn.disabled && guard++ < 6000) frames.shift()!((now += 50));
    expect(replayBtn.disabled).toBe(false);
    replayBtn.click();
    expect(replayBtn.disabled).toBe(true);
    expect(document.activeElement).toBe(canvas);

    game.unmount();
  });
});
