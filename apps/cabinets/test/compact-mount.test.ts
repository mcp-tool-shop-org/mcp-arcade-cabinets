// @vitest-environment jsdom
//
// Mounted COMPACT! browser cabinet tests:
//   - Glenn Fiedler rational integer accumulator (60 Hz over arbitrary dt + 100 ms clamp)
//   - Offscreen tile atlas switching (`phosphor` -> `crisp` -> `calm`)
//   - Anti-pause-scum opaque phosphor curtain on Escape/P, window.blur, and visibilitychange
//   - 1.5s (1500 ms) 3-ring non-numeric resume countdown (zero digits!)
//   - Uint8 digital touch pad feeding the exact simulation bitmask
//   - Zero-digit end-of-run card + 3-word replay code

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  COLS,
  CellKind,
  DEFAULT_PATTERNS,
  FLOOR_ROW,
  INPUT_COMPACT,
  INPUT_HARD_DROP,
  INPUT_LEFT,
  INPUT_RIGHT,
  INPUT_ROTATE_180,
  INPUT_ROTATE_CCW,
  INPUT_ROTATE_CW,
  INPUT_SOFT_DROP,
  VOICE_FORBIDDEN,
  packCell,
} from '@mcp-arcade-cabinets/compact';

import {
  RESUME_COUNTDOWN_MS,
  forgetCompactPick,
  mountCompact,
  readCompactPrefs,
  writeCompactPrefs,
  type CompactMount,
} from '../src/compact';

interface CanvasRecord {
  texts: string[];
  textPositions: { text: string; x: number; y: number }[];
  arcs: number;
  draws: number;
  drawCoords: { dx: number; dy: number }[];
  strokeRects: { x: number; y: number; w: number; h: number; stroke: string; alpha: number }[];
  strokes: number;
}

function recordingContext(rec: CanvasRecord): CanvasRenderingContext2D {
  const target: Record<string, unknown> = {
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    globalAlpha: 1,
    font: '',
    textAlign: 'left',
  };
  return new Proxy(target, {
    get(obj, prop: string) {
      if (prop in obj) return obj[prop];
      return (...args: unknown[]) => {
        if (prop === 'fillText') {
          const text = String(args[0] ?? '');
          rec.texts.push(text);
          rec.textPositions.push({ text, x: Number(args[1] ?? 0), y: Number(args[2] ?? 0) });
        }
        if (prop === 'arc') rec.arcs += 1;
        if (prop === 'drawImage') {
          rec.draws += 1;
          if (args.length >= 9) {
            rec.drawCoords.push({ dx: Number(args[5]), dy: Number(args[6]) });
          }
        }
        if (prop === 'strokeRect') {
          rec.strokeRects.push({
            x: Number(args[0]),
            y: Number(args[1]),
            w: Number(args[2]),
            h: Number(args[3]),
            stroke: String(obj.strokeStyle ?? ''),
            alpha: Number(obj.globalAlpha ?? 1),
          });
        }
        if (prop === 'stroke') rec.strokes += 1;
        return undefined;
      };
    },
    set(obj, prop: string, val) {
      obj[prop] = val;
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
}

let root: HTMLElement;
let mount: CompactMount | null = null;
let canvasRec: CanvasRecord;

beforeEach(() => {
  localStorage.clear();
  canvasRec = {
    texts: [],
    textPositions: [],
    arcs: 0,
    draws: 0,
    drawCoords: [],
    strokeRects: [],
    strokes: 0,
  };
  root = document.createElement('main');
  document.body.replaceChildren(root);
  HTMLCanvasElement.prototype.getContext = vi.fn(() =>
    recordingContext(canvasRec),
  ) as unknown as typeof HTMLCanvasElement.prototype.getContext;
});

afterEach(() => {
  mount?.unmount();
  mount = null;
  vi.restoreAllMocks();
  Reflect.deleteProperty(document, 'visibilityState');
  Reflect.deleteProperty(window, 'devicePixelRatio');
  Reflect.deleteProperty(window, 'matchMedia');
  document.body.replaceChildren();
});

describe('COMPACT! mounted cabinet', () => {
  it('steps the 60 Hz sim via Fiedler rational integer accumulator, clamps >100 ms spikes, and draws zero digits', () => {
    mount = mountCompact(root, {
      seed: 17,
      tier: 0,
      onExit: () => undefined,
      startAudio: false,
      audioContextFactory: () => null,
    });

    expect(mount.getState().tick).toBe(0);

    // Three 16.6667 ms frames -> Math.round(16.6667 * 60) = 1000 per frame -> exact 3 sim ticks!
    mount.tick(16.6667);
    mount.tick(16.6667);
    mount.tick(16.6667);
    expect(mount.getState().tick).toBe(3);

    // 144 Hz frame (6.944 ms -> 417 + 417 + 417 = 1251 -> 1 tick after 3 display frames, 251 remainder!)
    mount.tick(6.95);
    mount.tick(6.95);
    expect(mount.getState().tick).toBe(3);
    mount.tick(6.95);
    expect(mount.getState().tick).toBe(4);

    // Huge 2,500 ms tab-stall delta clamps to 100 ms (6 ticks max), never spiraling!
    mount.tick(2500);
    expect(mount.getState().tick).toBe(10);

    // Every string painted onto the canvas has zero digits!
    expect(canvasRec.texts.length).toBeGreaterThan(0);
    for (const t of canvasRec.texts) {
      expect(/\d/.test(t), `unexpected digit in canvas text: "${t}"`).toBe(false);
    }
    // Offscreen tile atlas drawImage blits were used
    expect(canvasRec.draws).toBeGreaterThan(0);
  });

  it('raises the opaque anti-pause-scum curtain on Escape, blur, and visibilitychange, and counts down 1500 ms with 3 non-numeric rings', () => {
    mount = mountCompact(root, {
      seed: 29,
      tier: 0,
      onExit: () => undefined,
      startAudio: false,
      audioContextFactory: () => null,
    });

    expect(mount.isCurtainUp()).toBe(false);

    // Escape raises curtain and freezes simulation ticks
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(mount.isCurtainUp()).toBe(true);
    const frozenTick = mount.getState().tick;
    canvasRec.texts = [];
    mount.tick(50);
    expect(mount.getState().tick).toBe(frozenTick);
    expect(canvasRec.texts).toContain('window masked');
    expect(canvasRec.texts).not.toContain('up next');

    // Unpausing starts the 1500 ms (90f) masked countdown with 3 shrinking rings and ZERO digits!
    mount.beginResume();
    expect(mount.isCurtainUp()).toBe(true);
    expect(mount.getResumeRemainingMs()).toBe(RESUME_COUNTDOWN_MS);

    canvasRec.texts = [];
    canvasRec.arcs = 0;
    mount.tick(100);
    expect(mount.getResumeRemainingMs()).toBe(1400);
    expect(mount.getState().tick).toBe(frozenTick);
    expect(canvasRec.texts).toContain('realigning');
    expect(canvasRec.arcs).toBe(3);
    for (const t of canvasRec.texts) {
      expect(/\d/.test(t)).toBe(false);
    }

    // Drain remaining 1400 ms in 100 ms clamped steps -> curtain lifts and sim resumes!
    for (let i = 0; i < 14; i++) mount.tick(100);
    expect(mount.getResumeRemainingMs()).toBe(0);
    expect(mount.isCurtainUp()).toBe(false);
    mount.tick(16.6667);
    expect(mount.getState().tick).toBe(frozenTick + 1);

    // window.blur also immediately masks the window
    window.dispatchEvent(new Event('blur'));
    expect(mount.isCurtainUp()).toBe(true);

    // visibilitychange to hidden also pauses cleanly
    mount.beginResume();
    for (let i = 0; i < 15; i++) mount.tick(100);
    expect(mount.isCurtainUp()).toBe(false);
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => 'hidden',
    });
    document.dispatchEvent(new Event('visibilitychange'));
    expect(mount.isCurtainUp()).toBe(true);
  });

  it('cycles visual modes immediately into compact.prefs, drives Uint8 digital touch buttons, and renders a digit-free end card', () => {
    mount = mountCompact(root, {
      seed: 41,
      tier: 1,
      onExit: () => undefined,
      startAudio: false,
      audioContextFactory: () => null,
    });

    expect(mount.getVisualMode()).toBe('phosphor');
    const lookBtn = [...root.querySelectorAll('button')].find((b) =>
      (b.textContent ?? '').startsWith('look:'),
    )!;
    lookBtn.click();
    expect(mount.getVisualMode()).toBe('crisp');
    expect(readCompactPrefs().mode).toBe('crisp');
    lookBtn.click();
    expect(mount.getVisualMode()).toBe('calm');
    expect(readCompactPrefs().mode).toBe('calm');

    // Digital touch button for Compact sets INPUT_COMPACT (64) into recorded Uint8 bitmask!
    const compactPadBtn = root.querySelector(
      `.cpad-btn[data-bit="${INPUT_COMPACT}"]`,
    ) as HTMLButtonElement;
    expect(compactPadBtn).not.toBeNull();
    compactPadBtn.dispatchEvent(new Event('pointerdown', { bubbles: true, cancelable: true }));
    mount.tick(16.6667);
    compactPadBtn.dispatchEvent(new Event('pointerup', { bubbles: true, cancelable: true }));
    expect(mount.getState().compactBuffer).toBeGreaterThan(0);

    // Force anchor-loss top-out by shattering last Anchor on next Compact with un-primed Hazard
    const st = mount.getState();
    st.anchors[0].hp = 0;
    st.anchors[1].hp = 0;
    st.anchors[2].hp = 1;
    st.grid[FLOOR_ROW * COLS + 1] = 0;
    st.grid[FLOOR_ROW * COLS + 4] = 0;
    st.grid[FLOOR_ROW * COLS + 8] = packCell(CellKind.ANCHOR, 1);
    st.grid[18 * COLS + 8] = packCell(CellKind.HAZARD);
    st.prevMask = 0;

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'c', bubbles: true }));
    mount.tick(16.6667);
    window.dispatchEvent(new KeyboardEvent('keyup', { key: 'c', bubbles: true }));

    expect(st.phase).toBe('over');
    const endCard = root.querySelector('.compact-end-card') as HTMLElement;
    expect(endCard.hidden).toBe(false);
    expect(/\d/.test(endCard.textContent ?? '')).toBe(false);
    expect(endCard.querySelector('.compact-replay-code')!.textContent).toBe(st.code);
    expect((document.activeElement as HTMLElement | null)?.textContent).toBe('Replay same window');
  });

  it('ignores Escape/P key repeat, lets P toggle while pauseBtn is focused, and ignores modified shortcuts & dead-phase keys', () => {
    mount = mountCompact(root, {
      seed: 19,
      tier: 0,
      onExit: () => undefined,
      startAudio: false,
      audioContextFactory: () => null,
    });

    const pauseBtn = [...root.querySelectorAll('button')].find(
      (b) => b.textContent === 'Pause' || b.textContent === 'Resume',
    )!;
    pauseBtn.focus();

    // Repeat Escape/P is ignored
    window.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'p', repeat: true, bubbles: true, cancelable: true }),
    );
    expect(mount.isCurtainUp()).toBe(false);

    // Non-repeat P while pauseBtn is focused pauses the cabinet, then resumes it
    window.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'p', bubbles: true, cancelable: true }),
    );
    expect(mount.isCurtainUp()).toBe(true);
    expect(pauseBtn.textContent).toBe('Resume');

    window.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'P', bubbles: true, cancelable: true }),
    );
    expect(mount.getResumeRemainingMs()).toBe(RESUME_COUNTDOWN_MS);
    for (let i = 0; i < 15; i++) mount.tick(100);
    expect(mount.isCurtainUp()).toBe(false);

    // Ctrl+C / Ctrl+R / Alt+ArrowLeft / Meta+A are never hijacked
    for (const init of [
      { key: 'c', ctrlKey: true },
      { key: 'r', ctrlKey: true },
      { key: 'ArrowLeft', altKey: true },
      { key: 'a', metaKey: true },
    ]) {
      const ev = new KeyboardEvent('keydown', { ...init, bubbles: true, cancelable: true });
      window.dispatchEvent(ev);
      expect(ev.defaultPrevented, `${init.key} modifier shortcut must pass through`).toBe(false);
    }

    // Standalone Control rotates CCW (and calls preventDefault)
    const ctrlEv = new KeyboardEvent('keydown', {
      key: 'Control',
      ctrlKey: true,
      bubbles: true,
      cancelable: true,
    });
    window.dispatchEvent(ctrlEv);
    expect(ctrlEv.defaultPrevented).toBe(true);
    window.dispatchEvent(new KeyboardEvent('keyup', { key: 'Control', bubbles: true }));

    // Keys after phase === 'over' are ignored cleanly
    const st = mount.getState();
    st.anchors[0].hp = 0;
    st.anchors[1].hp = 0;
    st.anchors[2].hp = 1;
    st.grid[FLOOR_ROW * COLS + 1] = 0;
    st.grid[FLOOR_ROW * COLS + 4] = 0;
    st.grid[FLOOR_ROW * COLS + 8] = packCell(CellKind.ANCHOR, 1);
    st.grid[18 * COLS + 8] = packCell(CellKind.HAZARD);
    st.prevMask = 0;
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'c', bubbles: true }));
    mount.tick(16.6667);
    window.dispatchEvent(new KeyboardEvent('keyup', { key: 'c', bubbles: true }));
    expect(st.phase).toBe('over');

    const deadEv = new KeyboardEvent('keydown', {
      key: 'ArrowLeft',
      bubbles: true,
      cancelable: true,
    });
    window.dispatchEvent(deadEv);
    expect(deadEv.defaultPrevented).toBe(false);
  });

  it('tracks multi-pointer touch IDs with lostpointercapture, includes soft-drop/sonic drop, and blocks curtain buffering', () => {
    const pointerEvt = (type: string, pointerId: number) => {
      const e = new Event(type, { bubbles: true, cancelable: true });
      Object.defineProperty(e, 'pointerId', { value: pointerId });
      return e;
    };

    mount = mountCompact(root, {
      seed: 31,
      tier: 0,
      drop: 'sonic',
      onExit: () => undefined,
      startAudio: false,
      audioContextFactory: () => null,
    });

    const leftBtn = root.querySelector(`.cpad-btn[data-bit="${INPUT_LEFT}"]`) as HTMLButtonElement;
    const rightBtn = root.querySelector(
      `.cpad-btn[data-bit="${INPUT_RIGHT}"]`,
    ) as HTMLButtonElement;
    const softBtn = root.querySelector(
      `.cpad-btn[data-bit="${INPUT_SOFT_DROP}"]`,
    ) as HTMLButtonElement;
    expect(softBtn).not.toBeNull();

    const captured: number[] = [];
    leftBtn.setPointerCapture = (pid: number) => captured.push(pid);

    const startX = mount.getState().active!.x;
    leftBtn.dispatchEvent(pointerEvt('pointerdown', 1));
    rightBtn.dispatchEvent(pointerEvt('pointerdown', 2));
    expect(captured).toEqual([1]);
    // Releasing pointer 2 via lostpointercapture keeps pointer 1 (INPUT_LEFT) held!
    rightBtn.dispatchEvent(pointerEvt('lostpointercapture', 2));
    mount.tick(16.6667);
    expect(mount.getState().active!.x).toBe(startX - 1);
    leftBtn.dispatchEvent(pointerEvt('pointercancel', 1));

    // Soft-drop in sonic mode drops active piece down to surface without locking on tick 1
    const preY = mount.getState().active!.y;
    softBtn.dispatchEvent(pointerEvt('pointerdown', 3));
    mount.tick(16.6667);
    expect(mount.getState().active!.y).toBeGreaterThan(preY);
    softBtn.dispatchEvent(pointerEvt('pointerleave', 3));

    // Curtain blocks new touch presses from buffering
    mount.pause();
    expect(mount.isCurtainUp()).toBe(true);
    const frozenX = mount.getState().active!.x;
    leftBtn.dispatchEvent(pointerEvt('pointerdown', 4));
    mount.beginResume();
    for (let i = 0; i < 15; i++) mount.tick(100);
    mount.tick(16.6667);
    expect(mount.getState().active!.x).toBe(frozenX);
  });

  it('preserves mid-run visual/audio/feel changes across end-card remounts and clears prefs.seed on Fresh window', () => {
    const remounts: CompactMount[] = [];
    mount = mountCompact(root, {
      seed: 41,
      tier: 1,
      mode: 'phosphor',
      das: 'epoch',
      drop: 'firm',
      muted: false,
      music: 'soft',
      onExit: () => undefined,
      onRemount: (next) => {
        remounts.push(next);
        mount = next;
      },
      startAudio: false,
      audioContextFactory: () => null,
    });

    const lookBtn = [...root.querySelectorAll('button')].find((b) =>
      (b.textContent ?? '').startsWith('look:'),
    )!;
    const soundBtn = [...root.querySelectorAll('button')].find((b) =>
      (b.textContent ?? '').startsWith('sound:'),
    )!;
    const musicSelect = root.querySelector('select[aria-label="music"]') as HTMLSelectElement;
    const dasSelect = root.querySelector('select[aria-label="shift feel"]') as HTMLSelectElement;
    const dropSelect = root.querySelector('select[aria-label="drop feel"]') as HTMLSelectElement;

    lookBtn.click(); // 'crisp'
    soundBtn.click(); // muted = true
    musicSelect.value = 'on';
    musicSelect.dispatchEvent(new Event('change'));
    dasSelect.value = 'snappy';
    dasSelect.dispatchEvent(new Event('change'));
    dropSelect.value = 'sonic';
    dropSelect.dispatchEvent(new Event('change'));

    const forceOver = (m: CompactMount) => {
      const st = m.getState();
      st.anchors[0].hp = 0;
      st.anchors[1].hp = 0;
      st.anchors[2].hp = 1;
      st.grid[FLOOR_ROW * COLS + 1] = 0;
      st.grid[FLOOR_ROW * COLS + 4] = 0;
      st.grid[FLOOR_ROW * COLS + 8] = packCell(CellKind.ANCHOR, 1);
      st.grid[18 * COLS + 8] = packCell(CellKind.HAZARD);
      st.prevMask = 0;
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'c', bubbles: true }));
      m.tick(16.6667);
      window.dispatchEvent(new KeyboardEvent('keyup', { key: 'c', bubbles: true }));
    };
    forceOver(mount);

    const againBtn = [...root.querySelectorAll('.compact-end-card button')].find(
      (b) => b.textContent === 'Replay same window',
    ) as HTMLButtonElement;
    againBtn.click();
    expect(remounts).toHaveLength(1);
    const second = remounts[0]!;
    expect(second.getState().seed).toBe(41);
    expect(second.getVisualMode()).toBe('crisp');
    expect(second.audio.isMuted()).toBe(true);
    expect(second.audio.getMusicMode()).toBe('on');
    expect((root.querySelector('select[aria-label="shift feel"]') as HTMLSelectElement).value).toBe(
      'snappy',
    );
    expect((root.querySelector('select[aria-label="drop feel"]') as HTMLSelectElement).value).toBe(
      'sonic',
    );

    writeCompactPrefs({ seed: 'stored-code-word' });
    forceOver(second);
    const freshBtn = [...root.querySelectorAll('.compact-end-card button')].find(
      (b) => b.textContent === 'Fresh window',
    ) as HTMLButtonElement;
    freshBtn.click();
    expect(remounts).toHaveLength(2);
    expect(remounts[1]!.getState().seed).toBe(42);
    expect(remounts[1]!.getVisualMode()).toBe('crisp');
    expect(readCompactPrefs().seed).toBe('');
  });

  it('guards NaN/negative ticks, validates corrupt compact.prefs, preserves unknown keys, announces digit-free liveStatus, and uses live performance.now() for scanline phase', () => {
    localStorage.setItem('compact.prefs', '{bad-json');
    expect(readCompactPrefs()).toEqual({});
    localStorage.setItem('compact.prefs', '[1,2,3]');
    expect(readCompactPrefs()).toEqual({});
    localStorage.setItem('compact.prefs', JSON.stringify({ lastSeed: -1, best: 'kept' }));
    expect(readCompactPrefs().lastSeed).toBeUndefined();
    localStorage.setItem(
      'compact.prefs',
      JSON.stringify({ lastSeed: 0x1_0000_0000, best: 'kept' }),
    );
    expect(readCompactPrefs().lastSeed).toBeUndefined();

    writeCompactPrefs({ mode: 'calm' });
    expect(
      (JSON.parse(localStorage.getItem('compact.prefs')!) as Record<string, unknown>).best,
    ).toBe('kept');
    forgetCompactPick();
    expect(
      (JSON.parse(localStorage.getItem('compact.prefs')!) as Record<string, unknown>).best,
    ).toBe('kept');

    const phases: number[] = [];
    const createdCanvases: HTMLCanvasElement[] = [];
    const origCreate = document.createElement.bind(document);
    vi.spyOn(document, 'createElement').mockImplementation(((tag: string, ...rest: unknown[]) => {
      const el = origCreate(tag, ...(rest as []));
      if (tag.toLowerCase() === 'canvas') createdCanvases.push(el as HTMLCanvasElement);
      return el;
    }) as typeof document.createElement);
    Object.defineProperty(window, 'devicePixelRatio', { configurable: true, get: () => 2 });
    const nowSpy = vi.spyOn(performance, 'now').mockReturnValue(5250);

    mount = mountCompact(root, {
      seed: 55,
      tier: 0,
      onExit: () => undefined,
      startAudio: true,
      audioContextFactory: () => ({
        currentTime: 2.0,
        sampleRate: 48000,
        state: 'running',
        outputLatency: 0,
        destination: {},
        getOutputTimestamp: () => {
          phases.push(nowSpy.mock.results.at(-1)?.value ?? 0);
          return { contextTime: 2.0, performanceTime: 5000 };
        },
        createGain: () => ({
          gain: {
            value: 0,
            setValueAtTime: () => undefined,
            exponentialRampToValueAtTime: () => undefined,
            linearRampToValueAtTime: () => undefined,
            cancelScheduledValues: () => undefined,
          },
          connect: () => undefined,
          disconnect: () => undefined,
        }),
        createOscillator: () => ({
          type: 'sine',
          frequency: {
            value: 0,
            setValueAtTime: () => undefined,
            exponentialRampToValueAtTime: () => undefined,
            linearRampToValueAtTime: () => undefined,
            cancelScheduledValues: () => undefined,
          },
          connect: () => undefined,
          start: () => undefined,
          stop: () => undefined,
        }),
        resume: async () => undefined,
        close: async () => undefined,
      }),
    });

    // Backing canvas scaled by DPR=2 (1280x960)
    const fieldCanvas = root.querySelector('canvas.compact-canvas') as HTMLCanvasElement;
    expect(fieldCanvas.width).toBe(1280);
    expect(fieldCanvas.height).toBe(960);

    // Performance timestamp > 0 reached hardware timestamp interpolation
    expect(mount.audio.getScanlineRowPhase(5250)).not.toBe(mount.audio.getScanlineRowPhase(5000));
    expect(phases.length).toBeGreaterThan(0);

    // NaN / negative ticks never bypass resume countdown or poison ticks
    mount.pause();
    mount.beginResume();
    mount.tick(Number.NaN);
    mount.tick(-50);
    expect(mount.getResumeRemainingMs()).toBe(RESUME_COUNTDOWN_MS);
    for (let i = 0; i < 15; i++) mount.tick(100);
    expect(mount.isCurtainUp()).toBe(false);

    // Gameplay major event announces cleanly onto liveStatus with zero digits
    const st = mount.getState();
    st.anchors[0].hp = 1;
    st.anchors[1].hp = 2;
    st.anchors[2].hp = 2;
    st.grid[FLOOR_ROW * COLS + 1] = packCell(CellKind.ANCHOR, 1);
    st.grid[18 * COLS + 1] = packCell(CellKind.HAZARD);
    st.prevMask = 0;
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'c', bubbles: true }));
    mount.tick(16.6667);
    window.dispatchEvent(new KeyboardEvent('keyup', { key: 'c', bubbles: true }));
    const liveStatus = root.querySelector('[role="status"][aria-live="polite"]') as HTMLElement;
    expect(liveStatus.textContent).toBe('anchor shattered');
    expect(/\d/.test(liveStatus.textContent ?? '')).toBe(false);

    // Switching mode & unmounting releases offscreen atlas canvases (width=0, height=0)
    const firstAtlasCanvas = createdCanvases.find((c) => c !== fieldCanvas)!;
    expect(firstAtlasCanvas.width).toBeGreaterThan(0);
    const lookBtn = [...root.querySelectorAll('button')].find((b) =>
      (b.textContent ?? '').startsWith('look:'),
    )!;
    lookBtn.click();
    expect(firstAtlasCanvas.width).toBe(0);
    expect(firstAtlasCanvas.height).toBe(0);

    mount.unmount();
    const secondAtlasCanvas = createdCanvases.filter((c) => c !== fieldCanvas).at(-1)!;
    expect(secondAtlasCanvas.width).toBe(0);
    expect(secondAtlasCanvas.height).toBe(0);
  });

  it('defaults to calm under prefers-reduced-motion, tracks dynamic pointer/motion changes, and surfaces audio and null-canvas unavailability notices', async () => {
    const mqListeners = new Map<string, ((e: { matches: boolean }) => void)[]>();
    const mqMatches: Record<string, boolean> = {
      '(prefers-reduced-motion: reduce)': true,
      '(pointer: coarse)': false,
    };
    window.matchMedia = ((query: string) =>
      ({
        get matches() {
          return mqMatches[query] ?? false;
        },
        media: query,
        addEventListener: (_t: string, fn: (e: { matches: boolean }) => void) => {
          const list = mqListeners.get(query) ?? [];
          list.push(fn);
          mqListeners.set(query, list);
        },
        removeEventListener: (_t: string, fn: (e: { matches: boolean }) => void) => {
          const list = mqListeners.get(query) ?? [];
          mqListeners.set(
            query,
            list.filter((f) => f !== fn),
          );
        },
      }) as unknown as MediaQueryList) as unknown as typeof window.matchMedia;

    // 1. Null 2D canvas + unavailable audio (null factory + startAudio: true)
    HTMLCanvasElement.prototype.getContext = vi.fn(() => null) as never;
    mount = mountCompact(root, {
      seed: 61,
      tier: 0,
      onExit: () => undefined,
      startAudio: true,
      audioContextFactory: () => null,
    });

    // Should default to 'calm' from prefers-reduced-motion without crashing on null 2D context
    expect(mount.getVisualMode()).toBe('calm');
    const statusWord = root.querySelector('.compact-status') as HTMLElement;
    const liveStatus = root.querySelector('[role="status"][aria-live="polite"]') as HTMLElement;
    expect(statusWord.hidden).toBe(false);
    expect(statusWord.textContent).toContain('display: unavailable');
    expect(statusWord.textContent).toContain('sound: not on this browser');
    expect(/\d/.test(statusWord.textContent ?? '')).toBe(false);
    expect(/\d/.test(liveStatus.textContent ?? '')).toBe(false);

    // Dynamic pointer change reveals and hides touchPad dynamically
    const touchPad = root.querySelector('.compact-touch-pad') as HTMLElement;
    expect(touchPad.hidden).toBe(true);
    for (const fn of mqListeners.get('(pointer: coarse)') ?? []) fn({ matches: true });
    expect(touchPad.hidden).toBe(false);
    for (const fn of mqListeners.get('(pointer: coarse)') ?? []) fn({ matches: false });
    expect(touchPad.hidden).toBe(true);

    // Dynamic motion toggle reverts calm -> phosphor until player clicks look button manually
    for (const fn of mqListeners.get('(prefers-reduced-motion: reduce)') ?? []) {
      fn({ matches: false });
    }
    expect(mount.getVisualMode()).toBe('phosphor');
    const lookBtn = [...root.querySelectorAll('button')].find((b) =>
      (b.textContent ?? '').startsWith('look:'),
    )!;
    lookBtn.click(); // explicit player override to 'crisp'
    expect(mount.getVisualMode()).toBe('crisp');
    for (const fn of mqListeners.get('(prefers-reduced-motion: reduce)') ?? []) {
      fn({ matches: true });
    }
    expect(mount.getVisualMode()).toBe('crisp');

    mount.unmount();
    expect(mqListeners.get('(prefers-reduced-motion: reduce)') ?? []).toHaveLength(0);
    expect(mqListeners.get('(pointer: coarse)') ?? []).toHaveLength(0);

    // 2. Blocked AudioContext resume reports sound asleep until unlocked
    HTMLCanvasElement.prototype.getContext = vi.fn(() => recordingContext(canvasRec)) as never;
    let resumeBlocked = true;
    mount = mountCompact(root, {
      seed: 62,
      tier: 0,
      onExit: () => undefined,
      startAudio: true,
      audioContextFactory: () => ({
        currentTime: 0,
        sampleRate: 48000,
        get state() {
          return resumeBlocked ? 'suspended' : 'running';
        },
        destination: {},
        createGain: () => ({
          gain: {
            value: 0,
            setValueAtTime: () => undefined,
            exponentialRampToValueAtTime: () => undefined,
            linearRampToValueAtTime: () => undefined,
            cancelScheduledValues: () => undefined,
          },
          connect: () => undefined,
          disconnect: () => undefined,
        }),
        createOscillator: () => ({
          type: 'sine',
          frequency: {
            value: 0,
            setValueAtTime: () => undefined,
            exponentialRampToValueAtTime: () => undefined,
            linearRampToValueAtTime: () => undefined,
            cancelScheduledValues: () => undefined,
          },
          connect: () => undefined,
          start: () => undefined,
          stop: () => undefined,
        }),
        resume: () =>
          resumeBlocked ? Promise.reject(new Error('not allowed')) : Promise.resolve(),
        close: async () => undefined,
      }),
    });
    await Promise.resolve();
    const asleepStatus = root.querySelector('.compact-status') as HTMLElement;
    expect(asleepStatus.textContent).toContain('sound: asleep');
    resumeBlocked = false;
    await mount.audio.unlock();
    expect(asleepStatus.hidden).toBe(true);
  });

  it('announces pause hint, countdown completion, edge-triggered threats, whiff, slag, epoch gate, and copyBtn status cleanly', async () => {
    mount = mountCompact(root, {
      seed: 17,
      tier: 0,
      onExit: () => undefined,
      startAudio: false,
      audioContextFactory: () => null,
    });

    const fieldCanvas = root.querySelector('canvas.compact-canvas') as HTMLCanvasElement;
    const hint = root.querySelector('#compact-hint') as HTMLElement;
    const liveStatus = root.querySelector('[role="status"][aria-live="polite"]') as HTMLElement;

    expect(hint).not.toBeNull();
    expect(fieldCanvas.getAttribute('aria-describedby')).toBe('compact-hint');
    expect(VOICE_FORBIDDEN.test(hint.textContent ?? '')).toBe(false);

    // Pause announcement & curtain text mention P and resume instructions
    mount.pause();
    expect(liveStatus.textContent).toBe('window masked, press resume, p, or escape');
    canvasRec.texts = [];
    mount.tick(16.6667);
    expect(canvasRec.texts).toContain('press resume, p, or escape to realign');

    // Resume countdown completion announces window active (digit-free)
    mount.beginResume();
    for (let i = 0; i < 15; i++) mount.tick(100);
    expect(mount.isCurtainUp()).toBe(false);
    expect(liveStatus.textContent).toBe('window active');
    expect(VOICE_FORBIDDEN.test(liveStatus.textContent ?? '')).toBe(false);

    // Whiff announcement
    const st = mount.getState();
    st.primed.chamberCount = 0;
    st.prevMask = 0;
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'c', bubbles: true }));
    mount.tick(16.6667);
    window.dispatchEvent(new KeyboardEvent('keyup', { key: 'c', bubbles: true }));
    expect(liveStatus.textContent).toBe('no chamber primed');

    // Edge-triggered quarantine threat
    st.anchors[0].hp = 2;
    st.anchors[0].quarantineLocks = 2;
    mount.tick(16.6667);
    expect(liveStatus.textContent).toBe('anchor quarantine');

    // Does not repeat quarantine while unchanged
    liveStatus.textContent = '';
    mount.tick(16.6667);
    expect(liveStatus.textContent).toBe('');

    // Edge-triggered imminent noise surge
    st.surgePending = true;
    mount.tick(16.6667);
    expect(liveStatus.textContent).toBe('noise surge imminent');

    // Epoch gate reached on piece lock at 99% epoch points threshold
    st.surgePending = false;
    st.epochPoints = DEFAULT_PATTERNS.epochs.epochs[st.epochIndex]!.pointsNeeded - 1;
    st.epochGateReached = false;
    st.prevMask = 0;
    window.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }));
    mount.tick(16.6667);
    window.dispatchEvent(new KeyboardEvent('keyup', { key: ' ', bubbles: true }));
    expect(liveStatus.textContent).toBe('epoch gate reached');

    // Wait out ARE entry delay after piece lock before triggering compaction
    for (let i = 0; i < 30 && st.phase !== 'active'; i++) mount.tick(16.6667);

    // Drift slag minting during compaction announces zero-digit slag notice
    st.anchors[0].hp = 2;
    st.anchors[0].quarantineLocks = 0;
    st.surgePending = false;
    st.epochPoints = 0;
    st.epochGateReached = false;
    st.compactHeat = 12;
    for (let r = 14; r <= FLOOR_ROW; r++) {
      st.grid[r * COLS + 2] = 0;
      st.grid[r * COLS + 3] = 0;
    }
    st.grid[15 * COLS + 2] = packCell(CellKind.SIGNAL);
    st.grid[15 * COLS + 3] = packCell(CellKind.SIGNAL);
    st.grid[16 * COLS + 2] = packCell(CellKind.NOISE, 0, 0, true);
    st.grid[16 * COLS + 3] = packCell(CellKind.NOISE, 0, 0, true);
    st.grid[17 * COLS + 2] = packCell(CellKind.NOISE, 0, 0, true);
    st.grid[17 * COLS + 3] = packCell(CellKind.NOISE, 0, 0, true);
    st.grid[18 * COLS + 2] = packCell(CellKind.SIGNAL);
    st.grid[18 * COLS + 3] = packCell(CellKind.SIGNAL);
    st.grid[FLOOR_ROW * COLS + 2] = packCell(CellKind.SUMMARY_T2, 0, 2, false);
    st.primed.chamberCount = 1;
    st.prevMask = 0;
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'c', bubbles: true }));
    mount.tick(16.6667);
    window.dispatchEvent(new KeyboardEvent('keyup', { key: 'c', bubbles: true }));
    expect(liveStatus.textContent).toBe('drift slag minted');
    expect(VOICE_FORBIDDEN.test(liveStatus.textContent ?? '')).toBe(false);

    // End card copyBtn clipboard success & unavailable fallback UX + replay helper line
    st.anchors[0].hp = 0;
    st.anchors[1].hp = 0;
    st.anchors[2].hp = 1;
    st.grid[FLOOR_ROW * COLS + 1] = 0;
    st.grid[FLOOR_ROW * COLS + 4] = 0;
    st.grid[FLOOR_ROW * COLS + 8] = packCell(CellKind.ANCHOR, 1);
    st.grid[18 * COLS + 8] = packCell(CellKind.HAZARD);
    st.prevMask = 0;
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'c', bubbles: true }));
    mount.tick(16.6667);
    window.dispatchEvent(new KeyboardEvent('keyup', { key: 'c', bubbles: true }));
    expect(st.phase).toBe('over');

    const endCard = root.querySelector('.compact-end-card') as HTMLElement;
    expect(endCard.textContent).toContain('Type these three words on the menu to replay');
    expect(VOICE_FORBIDDEN.test(endCard.textContent ?? '')).toBe(false);

    const copyBtn = [...endCard.querySelectorAll('button')].find((b) =>
      (b.textContent ?? '').includes('Copy'),
    ) as HTMLButtonElement;
    const shareBtn = [...endCard.querySelectorAll('button')].find(
      (b) => b.textContent === 'Share link',
    ) as HTMLButtonElement;
    expect(shareBtn).toBeTruthy();

    const origClip = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    try {
      const writeText = vi.fn(() => Promise.resolve());
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: { writeText },
      });
      copyBtn.click();
      await Promise.resolve();
      expect(writeText).toHaveBeenCalledWith(st.code);
      expect(copyBtn.textContent).toBe('Copied replay code');
      expect(liveStatus.textContent).toBe('copied replay code');
      expect(/\d/.test(liveStatus.textContent ?? '')).toBe(false);
      expect(VOICE_FORBIDDEN.test(liveStatus.textContent ?? '')).toBe(false);

      shareBtn.click();
      await Promise.resolve();
      const shareWritten = (writeText.mock.calls.at(-1) as unknown[] | undefined)?.[0] as string;
      expect(shareWritten).toContain(`#compact?code=${encodeURIComponent(st.code)}`);
      expect(shareBtn.textContent).toBe('Link copied');
      expect(liveStatus.textContent).toBe('copied replay link');
      expect(/\d/.test(liveStatus.textContent ?? '')).toBe(false);
      expect(/\d/.test(endCard.textContent ?? '')).toBe(false);
      expect(VOICE_FORBIDDEN.test(liveStatus.textContent ?? '')).toBe(false);

      const rejected = vi.fn(() => Promise.reject(new Error('denied')));
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: { writeText: rejected },
      });
      copyBtn.click();
      await Promise.resolve();
      await Promise.resolve();
      expect(copyBtn.textContent).toBe('Copy unavailable');
      expect(copyBtn.textContent).not.toBe(st.code);
      expect(liveStatus.textContent).toBe('clipboard unavailable; copy the three words above');
      expect(/\d/.test(liveStatus.textContent ?? '')).toBe(false);

      shareBtn.click();
      await Promise.resolve();
      await Promise.resolve();
      expect(shareBtn.textContent).toBe('Share unavailable');
      expect(liveStatus.textContent).toBe('clipboard unavailable; copy the three words above');
      expect(/\d/.test(liveStatus.textContent ?? '')).toBe(false);
    } finally {
      if (origClip) Object.defineProperty(navigator, 'clipboard', origClip);
      else Reflect.deleteProperty(navigator, 'clipboard');
    }
  });

  it('sets descriptive aria-labels, aria-pressed state, synthetic discrete click, canvas/soundBtn audio wake, and landscape layoutField scaling', async () => {
    const pointerEvt = (type: string, pointerId: number) => {
      const e = new Event(type, { bubbles: true, cancelable: true });
      Object.defineProperty(e, 'pointerId', { value: pointerId });
      return e;
    };

    const origHeight = Object.getOwnPropertyDescriptor(window, 'innerHeight');
    const origWidth = Object.getOwnPropertyDescriptor(window, 'innerWidth');
    let resumeBlocked = true;

    try {
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: 844 });
      Object.defineProperty(window, 'innerHeight', { configurable: true, value: 390 });

      mount = mountCompact(root, {
        seed: 73,
        tier: 0,
        muted: true,
        onExit: () => undefined,
        startAudio: false,
        audioContextFactory: () => ({
          currentTime: 0,
          sampleRate: 48000,
          get state() {
            return resumeBlocked ? 'suspended' : 'running';
          },
          destination: {},
          createGain: () => ({
            gain: {
              value: 0,
              setValueAtTime: () => undefined,
              exponentialRampToValueAtTime: () => undefined,
              linearRampToValueAtTime: () => undefined,
              cancelScheduledValues: () => undefined,
            },
            connect: () => undefined,
            disconnect: () => undefined,
          }),
          createOscillator: () => ({
            type: 'sine',
            frequency: {
              value: 0,
              setValueAtTime: () => undefined,
              exponentialRampToValueAtTime: () => undefined,
              linearRampToValueAtTime: () => undefined,
              cancelScheduledValues: () => undefined,
            },
            connect: () => undefined,
            start: () => undefined,
            stop: () => undefined,
          }),
          resume: () => (resumeBlocked ? Promise.reject(new Error('locked')) : Promise.resolve()),
          close: async () => undefined,
        }),
      });

      const canvas = root.querySelector('canvas.compact-canvas') as HTMLCanvasElement;
      // Short landscape height (390) forces s = 0, clearing inline fixed dimensions
      expect(canvas.style.width).toBe('');
      expect(canvas.style.height).toBe('');

      // Pad buttons have descriptive aria-labels and aria-pressed="false" initially
      const ccw = root.querySelector(
        `.cpad-btn[data-bit="${INPUT_ROTATE_CCW}"]`,
      ) as HTMLButtonElement;
      const cw = root.querySelector(
        `.cpad-btn[data-bit="${INPUT_ROTATE_CW}"]`,
      ) as HTMLButtonElement;
      const flip = root.querySelector(
        `.cpad-btn[data-bit="${INPUT_ROTATE_180}"]`,
      ) as HTMLButtonElement;
      const drop = root.querySelector(
        `.cpad-btn[data-bit="${INPUT_HARD_DROP}"]`,
      ) as HTMLButtonElement;
      const compactBtn = root.querySelector(
        `.cpad-btn[data-bit="${INPUT_COMPACT}"]`,
      ) as HTMLButtonElement;

      expect(ccw.getAttribute('aria-label')).toBe('turn counter-clockwise');
      expect(cw.getAttribute('aria-label')).toBe('turn clockwise');
      expect(flip.getAttribute('aria-label')).toBe('flip piece');
      expect(drop.getAttribute('aria-label')).toBe('hard drop');
      expect(compactBtn.getAttribute('aria-label')).toBe('compact primed chambers');
      expect(ccw.getAttribute('aria-pressed')).toBe('false');

      ccw.dispatchEvent(pointerEvt('pointerdown', 10));
      expect(ccw.getAttribute('aria-pressed')).toBe('true');
      ccw.dispatchEvent(pointerEvt('pointercancel', 10));
      expect(ccw.getAttribute('aria-pressed')).toBe('false');

      // Synthetic click on discrete touch button pulses one tick without pointerdown
      const rotBefore = mount.getState().active!.rot;
      cw.click();
      mount.tick(16.6667);
      expect(mount.getState().active!.rot).not.toBe(rotBefore);
      await Promise.resolve();

      // Unmuting soundBtn and clicking canvas both attempt audio.unlock()
      const soundBtn = [...root.querySelectorAll('button')].find((b) =>
        (b.textContent ?? '').startsWith('sound:'),
      ) as HTMLButtonElement;
      const asleepStatus = root.querySelector('.compact-status') as HTMLElement;
      expect(asleepStatus.textContent).toContain('sound: asleep');
      resumeBlocked = false;
      soundBtn.click(); // muted: true -> false unlocks asleep context
      await Promise.resolve();
      expect(mount.audio.debug().contextState).toBe('running');
      expect(asleepStatus.hidden).toBe(true);
      canvas.click();
      expect(document.activeElement).toBe(canvas);
    } finally {
      if (origHeight) Object.defineProperty(window, 'innerHeight', origHeight);
      else Reflect.deleteProperty(window, 'innerHeight');
      if (origWidth) Object.defineProperty(window, 'innerWidth', origWidth);
      else Reflect.deleteProperty(window, 'innerWidth');
    }
  });

  it('centers the 3-column canvas symmetrically, aligns preview spacing & contrast, omits curtain weave in crisp/calm modes, and matches sibling chrome hierarchy', () => {
    mount = mountCompact(root, {
      seed: 17,
      tier: 0,
      mode: 'phosphor',
      onExit: () => undefined,
      startAudio: false,
      audioContextFactory: () => null,
    });

    // 1. Chrome hierarchy matches Ghost/Vibe Typer (actions, settings, hint.prose, Back last)
    const wrap = root.querySelector('.compact-shell')!;
    const controls = wrap.querySelector('.compact-controls')!;
    const settings = wrap.querySelector('.compact-settings')!;
    const hint = wrap.querySelector('#compact-hint')!;
    expect([...controls.querySelectorAll('button')].map((b) => b.textContent)).toEqual(['Pause']);
    expect(settings.querySelectorAll('button, select')).toHaveLength(5);
    expect(hint.classList.contains('prose')).toBe(true);
    expect((wrap.lastElementChild as HTMLElement).textContent).toBe('Back to the cabinets');

    // 2. Canvas symmetric margins (HUD_LEFT_X = 56, WELL_X = 200..440, pxBase = 476..584)
    const titlePos = canvasRec.textPositions.find((p) => p.text === 'COMPACT!')!;
    expect(titlePos.x).toBe(56);
    const wellBezel = canvasRec.strokeRects.find((r) => r.w === 242 && r.h === 386)!;
    expect(wellBezel.x).toBe(199);
    expect(wellBezel.stroke).toBe('#5c6784');

    // Three preview boxes start at x=476 with uniform 20px vertical gaps and >=3:1 opaque frames
    const nextBoxes = canvasRec.strokeRects.filter((r) => r.x === 476);
    expect(nextBoxes).toHaveLength(3);
    expect(
      nextBoxes.every((b) => b.alpha === 1 && (b.stroke === '#5c6784' || b.stroke === '#f07178')),
    ).toBe(true);
    const gap01 = nextBoxes[1]!.y - (nextBoxes[0]!.y + nextBoxes[0]!.h);
    const gap12 = nextBoxes[2]!.y - (nextBoxes[1]!.y + nextBoxes[1]!.h);
    expect(gap01).toBeCloseTo(20, 5);
    expect(gap12).toBeCloseTo(20, 5);

    // 3. Pause curtain omits phosphor weave lines in crisp and calm modes
    mount.pause();
    canvasRec.strokes = 0;
    mount.tick(16.6667);
    const phosphorCurtainStrokes = canvasRec.strokes;
    expect(phosphorCurtainStrokes).toBeGreaterThan(20);

    const lookBtn = [...root.querySelectorAll('button')].find((b) =>
      (b.textContent ?? '').startsWith('look:'),
    ) as HTMLButtonElement;
    lookBtn.click(); // 'crisp'
    canvasRec.strokes = 0;
    mount.tick(16.6667);
    expect(canvasRec.strokes).toBe(0);

    lookBtn.click(); // 'calm'
    canvasRec.strokes = 0;
    mount.tick(16.6667);
    expect(canvasRec.strokes).toBe(0);
  });

  it('sets canvas role, mute aria-pressed, volume slider, blocks Shift+Tab rotation, and stops Escape from pausing on focused controls (2e55bd34, 1eef2c5b)', () => {
    mount = mountCompact(root, {
      seed: 17,
      tier: 0,
      onExit: () => undefined,
      startAudio: false,
      audioContextFactory: () => null,
    });

    const canvas = root.querySelector('canvas.compact-canvas') as HTMLCanvasElement;
    expect(canvas.getAttribute('role')).toBe('application');

    const soundBtn = [...root.querySelectorAll('button')].find((b) =>
      (b.textContent ?? '').startsWith('sound:'),
    ) as HTMLButtonElement;
    expect(soundBtn.getAttribute('aria-pressed')).toBe('true');
    soundBtn.click();
    expect(soundBtn.getAttribute('aria-pressed')).toBe('false');
    soundBtn.click();
    expect(soundBtn.getAttribute('aria-pressed')).toBe('true');

    const slider = root.querySelector(
      'input[type="range"][aria-label="volume"]',
    ) as HTMLInputElement;
    expect(slider).not.toBeNull();
    slider.value = '60';
    slider.dispatchEvent(new Event('input'));
    expect(slider.getAttribute('aria-valuetext')).toBe('60%');
    expect(mount.audio.getVolume()).toBeCloseTo(0.6, 5);
    expect(readCompactPrefs().volume).toBeCloseTo(0.6, 5);

    // Pressing Escape on focused select/input/non-pause button must NOT raise pause curtain
    const musicSelect = root.querySelector('select[aria-label="music"]') as HTMLSelectElement;
    musicSelect.focus();
    const escOnSelect = new KeyboardEvent('keydown', {
      key: 'Escape',
      bubbles: true,
      cancelable: true,
    });
    window.dispatchEvent(escOnSelect);
    expect(escOnSelect.defaultPrevented).toBe(false);
    expect(mount.isCurtainUp()).toBe(false);

    slider.focus();
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(mount.isCurtainUp()).toBe(false);

    const lookBtn = [...root.querySelectorAll('button')].find((b) =>
      (b.textContent ?? '').startsWith('look:'),
    ) as HTMLButtonElement;
    lookBtn.focus();
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(mount.isCurtainUp()).toBe(false);

    // Shift+Tab on canvas must NOT rotate the piece or preventDefault
    canvas.focus();
    const rotBefore = mount.getState().active!.rot;
    const shiftDown = new KeyboardEvent('keydown', {
      key: 'Shift',
      shiftKey: true,
      bubbles: true,
      cancelable: true,
    });
    window.dispatchEvent(shiftDown);
    expect(shiftDown.defaultPrevented).toBe(false);
    const tabDown = new KeyboardEvent('keydown', {
      key: 'Tab',
      shiftKey: true,
      bubbles: true,
      cancelable: true,
    });
    window.dispatchEvent(tabDown);
    expect(tabDown.defaultPrevented).toBe(false);
    window.dispatchEvent(new KeyboardEvent('keyup', { key: 'Shift', bubbles: true }));
    mount.tick(16.6667);
    expect(mount.getState().active!.rot).toBe(rotBefore);

    // Bare Shift tap (no Tab) still flips 180 on keyup
    window.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Shift', shiftKey: true, bubbles: true }),
    );
    window.dispatchEvent(new KeyboardEvent('keyup', { key: 'Shift', bubbles: true }));
    mount.tick(16.6667);
    expect(mount.getState().active!.rot).toBe((rotBefore + 2) % 4);
  });
});
