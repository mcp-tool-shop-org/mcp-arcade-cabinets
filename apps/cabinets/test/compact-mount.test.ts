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

import { COLS, CellKind, FLOOR_ROW, INPUT_COMPACT, packCell } from '@mcp-arcade-cabinets/compact';

import {
  RESUME_COUNTDOWN_MS,
  mountCompact,
  readCompactPrefs,
  type CompactMount,
} from '../src/compact';

interface CanvasRecord {
  texts: string[];
  arcs: number;
  draws: number;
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
        if (prop === 'fillText') rec.texts.push(String(args[0] ?? ''));
        if (prop === 'arc') rec.arcs += 1;
        if (prop === 'drawImage') rec.draws += 1;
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
  canvasRec = { texts: [], arcs: 0, draws: 0 };
  root = document.createElement('main');
  document.body.replaceChildren(root);
  HTMLCanvasElement.prototype.getContext = vi.fn(() =>
    recordingContext(canvasRec),
  ) as unknown as typeof HTMLCanvasElement.prototype.getContext;
});

afterEach(() => {
  mount?.unmount();
  mount = null;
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
  });
});
