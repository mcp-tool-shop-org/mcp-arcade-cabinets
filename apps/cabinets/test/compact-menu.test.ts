// @vitest-environment jsdom
//
// Menu, #compact hash route, immediate compact.prefs persistence, and 3-word
// replay code validation for COMPACT!.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { encodeCompactCode } from '@mcp-arcade-cabinets/compact';

import {
  forgetCompactPick,
  mountCompact,
  readCompactPrefs,
  writeCompactPrefs,
} from '../src/compact';

vi.mock('../src/compact', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/compact')>();
  return {
    ...actual,
    mountCompact: vi.fn(() => ({
      unmount: () => undefined,
      tick: () => undefined,
      pause: () => undefined,
      beginResume: () => undefined,
      getState: () => ({}),
      getReplay: () => ({}),
      isCurtainUp: () => false,
      getResumeRemainingMs: () => 0,
      getVisualMode: () => 'phosphor',
      audio: {
        unlock: async () => undefined,
        setMuted: () => undefined,
        isMuted: () => false,
        setMusicMode: () => undefined,
        getMusicMode: () => 'soft',
        pause: () => undefined,
        resumeFromUser: async () => undefined,
        syncSimState: () => undefined,
        emitEvents: () => undefined,
        getScanlineRowPhase: () => 0,
        debug: () => ({
          activeVoices: 0,
          stolenVoices: 0,
          bpm: 112,
          stepIndex: 0,
          contextState: 'uninitialized',
        }),
        dispose: () => undefined,
      },
    })),
  };
});

let wrap: HTMLElement;

async function paintMenu(): Promise<HTMLElement> {
  const { compactMenu } = await import('../src/main');
  wrap = document.createElement('section');
  wrap.className = 'column';
  document.body.replaceChildren(wrap);
  compactMenu(wrap);
  return wrap;
}

beforeEach(() => {
  localStorage.clear();
  vi.mocked(mountCompact).mockClear();
  globalThis.fetch = vi.fn(() => Promise.reject(new Error('no network in menu test'))) as never;
});

afterEach(() => {
  document.body.replaceChildren();
});

describe('COMPACT! menu & immediate preference persistence', () => {
  it('renders digit-free menu copy and persists difficulty, visual mode, sound, music, shift, and drop immediately', async () => {
    await paintMenu();

    expect(wrap.querySelector('h1')!.textContent).toBe('COMPACT!');
    for (const p of [...wrap.querySelectorAll('p.prose')]) {
      expect(/\d/.test(p.textContent ?? '')).toBe(false);
    }

    const pick = (label: string, value: string) => {
      const el = wrap.querySelector(`select[aria-label="${label}"]`) as HTMLSelectElement;
      el.value = value;
      el.dispatchEvent(new Event('change'));
    };

    pick('difficulty', '2');
    pick('visual mode', 'calm');
    pick('sound', 'off');
    pick('music', 'on');
    pick('shift feel', 'snappy');
    pick('drop feel', 'sonic');

    expect(vi.mocked(mountCompact)).not.toHaveBeenCalled();

    const kept = readCompactPrefs();
    expect(kept.tier).toBe(2);
    expect(kept.mode).toBe('calm');
    expect(kept.muted).toBe('on');
    expect(kept.music).toBe('on');
    expect(kept.das).toBe('snappy');
    expect(kept.drop).toBe('sonic');

    // Re-painting opens directly on the stored choices
    await paintMenu();
    expect(
      (wrap.querySelector('select[aria-label="visual mode"]') as HTMLSelectElement).value,
    ).toBe('calm');
    expect((wrap.querySelector('select[aria-label="shift feel"]') as HTMLSelectElement).value).toBe(
      'snappy',
    );
    expect((wrap.querySelector('select[aria-label="drop feel"]') as HTMLSelectElement).value).toBe(
      'sonic',
    );
  });

  it('launches a 3-word hyphenated replay code at its exact seed & tier, and refuses a mistyped code', async () => {
    await paintMenu();

    const box = wrap.querySelector('input[aria-label="replay code or seed"]') as HTMLInputElement;
    const play = wrap.querySelector('button.commit') as HTMLButtonElement;

    const code = encodeCompactCode(424242, 3);
    box.value = code.toUpperCase();
    play.click();

    expect(vi.mocked(mountCompact)).toHaveBeenCalledTimes(1);
    const opts = vi.mocked(mountCompact).mock.calls[0]![1];
    expect(opts.seed).toBe(424242);
    expect(opts.tier).toBe(3);
    expect(opts.code).toBe(code.toUpperCase());

    // Mutate one word into a non-dictionary word -> refuses to mount and prints clear accessible status
    box.value = 'notaword-vector-latch';
    play.click();
    expect(vi.mocked(mountCompact)).toHaveBeenCalledTimes(1);
    expect(box.getAttribute('aria-invalid')).toBe('true');
    expect(box.getAttribute('aria-describedby')).toBe('compact-code-status');
    expect(document.activeElement).toBe(box);
    const status = wrap.querySelector('#compact-code-status') as HTMLElement;
    expect(status.getAttribute('aria-live')).toBe('polite');
    expect(status.textContent).toContain('typo');

    // Editing or clearing the box clears validation error state
    box.value = '';
    box.dispatchEvent(new Event('input'));
    expect(box.getAttribute('aria-invalid')).toBeNull();
    expect(box.getAttribute('aria-describedby')).toBeNull();
    expect(status.textContent).toBe('');

    // Verify forgetCompactPick clears stored seed/lastSeed while keeping visual preferences
    writeCompactPrefs({ mode: 'crisp', seed: code, lastSeed: 424242 });
    forgetCompactPick();
    expect(readCompactPrefs().seed).toBeUndefined();
    expect(readCompactPrefs().lastSeed).toBeUndefined();
    expect(readCompactPrefs().mode).toBe('crisp');
  });

  it('honors prefers-reduced-motion calm default from the menu without overriding opts.mode (1eef2c5b)', async () => {
    const origMatchMedia = window.matchMedia;
    window.matchMedia = ((query: string) =>
      ({
        matches: query === '(prefers-reduced-motion: reduce)',
        media: query,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
      }) as unknown as MediaQueryList) as typeof window.matchMedia;
    try {
      await paintMenu();
      const modeSelect = wrap.querySelector(
        'select[aria-label="visual mode"]',
      ) as HTMLSelectElement;
      expect(modeSelect.value).toBe('calm');

      const play = wrap.querySelector('button.commit') as HTMLButtonElement;
      play.click();
      expect(vi.mocked(mountCompact)).toHaveBeenCalledTimes(1);
      // When the player never explicitly picked a mode, opts.mode is omitted so mountCompact tracks reduced-motion
      expect(vi.mocked(mountCompact).mock.calls[0]![1].mode).toBeUndefined();

      // Explicit visual mode choice IS forwarded
      modeSelect.value = 'crisp';
      modeSelect.dispatchEvent(new Event('change'));
      play.click();
      expect(vi.mocked(mountCompact).mock.calls[1]![1].mode).toBe('crisp');
    } finally {
      window.matchMedia = origMatchMedia;
    }
  });
});
