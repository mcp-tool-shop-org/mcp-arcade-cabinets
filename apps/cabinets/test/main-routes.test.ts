// @vitest-environment jsdom
//
// Shell lifecycle, hash routing, active-cabinet teardown, single-cabinet
// launcher branches, and shared arcade metadata coverage (`F-eb580bb3`,
// `F-d2297acc`, `F-80fd392c`, `F-ed077560`, `F-7cdd9e13`, `F-d9528337`).

import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

interface MountedHandle {
  cabinet: 'ghost' | 'vibe' | 'compact';
  id: number;
  unmount: ReturnType<typeof vi.fn<() => void>>;
  onExit: () => void;
  onNext?: (() => void) | undefined;
  onRemount?: ((m: unknown) => void) | undefined;
}

const handles: MountedHandle[] = [];
let nextId = 1;
let throwOnGhostMount = false;
let throwOnVibeMount = false;

vi.mock('../src/ghost', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/ghost')>();
  return {
    ...actual,
    mountGhost: vi.fn(
      (
        _root: HTMLElement,
        _name: string,
        _tape: unknown,
        onExit: () => void,
        onNext?: () => void,
      ) => {
        if (throwOnGhostMount) {
          throw new Error('simulated ghost mount failure');
        }
        const id = nextId++;
        const unmount = vi.fn<() => void>();
        handles.push({ cabinet: 'ghost', id, unmount, onExit, onNext });
        return {
          unmount,
          debug: () => ({}),
        };
      },
    ),
  };
});

vi.mock('../src/vibe-typer', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/vibe-typer')>();
  return {
    ...actual,
    mountVibeTyper: vi.fn(
      (_root: HTMLElement, opts: { onExit: () => void; onRemount?: (m: unknown) => void }) => {
        if (throwOnVibeMount) {
          throw new Error('simulated vibe mount failure');
        }
        const id = nextId++;
        const unmount = vi.fn<() => void>();
        handles.push({
          cabinet: 'vibe',
          id,
          unmount,
          onExit: opts.onExit,
          onRemount: opts.onRemount,
        });
        return {
          unmount,
          tick: () => undefined,
          debug: () => ({ supplied: 0, asked: 0, accepted: 0, refused: 0, music: null }),
        };
      },
    ),
  };
});

vi.mock('../src/compact', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/compact')>();
  return {
    ...actual,
    mountCompact: vi.fn(
      (_root: HTMLElement, opts: { onExit: () => void; onRemount?: (m: unknown) => void }) => {
        const id = nextId++;
        const unmount = vi.fn<() => void>();
        handles.push({
          cabinet: 'compact',
          id,
          unmount,
          onExit: opts.onExit,
          onRemount: opts.onRemount,
        });
        return {
          unmount,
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
        };
      },
    ),
  };
});

let winListeners: { type: string; fn: EventListenerOrEventListenerObject }[] = [];
const realWinAdd = window.addEventListener.bind(window);
const realWinRemove = window.removeEventListener.bind(window);

function app(): HTMLElement {
  return document.getElementById('app')!;
}

function byText(selector: string, text: string): HTMLElement {
  const found = [...app().querySelectorAll(selector)].find((n) => n.textContent === text);
  if (!found) throw new Error(`no ${selector} reading ${text}`);
  return found as HTMLElement;
}

async function bootShell(hash = ''): Promise<void> {
  vi.resetModules();
  document.body.replaceChildren();
  const main = document.createElement('main');
  main.id = 'app';
  document.body.append(main);
  if (location.hash !== hash) location.hash = hash;
  await import('../src/main');
}

beforeEach(() => {
  localStorage.clear();
  handles.length = 0;
  nextId = 1;
  throwOnGhostMount = false;
  throwOnVibeMount = false;
  winListeners = [];
  location.hash = '';
  globalThis.fetch = vi.fn(() => Promise.reject(new Error('no network in shell test'))) as never;
  vi.spyOn(window, 'addEventListener').mockImplementation(((
    type: string,
    fn: EventListenerOrEventListenerObject,
    opts?: unknown,
  ) => {
    winListeners.push({ type, fn });
    realWinAdd(type as keyof WindowEventMap, fn as EventListener, opts as never);
  }) as never);
});

afterEach(() => {
  for (const l of winListeners) {
    realWinRemove(l.type as keyof WindowEventMap, l.fn as EventListener);
  }
  winListeners = [];
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  Reflect.deleteProperty(document, 'fullscreenElement');
  Reflect.deleteProperty(document, 'exitFullscreen');
  document.body.replaceChildren();
  location.hash = '';
});

describe('shared arcade shell routing & active-cabinet teardown', () => {
  it('routes initial #ghost, #vibe, and #compact URL hashes to the selected tab', async () => {
    await bootShell('#compact');
    expect(app().querySelector('h2')!.textContent).toBe('COMPACT!');

    await bootShell('#vibe');
    expect(app().querySelector('h2')!.textContent).toBe('Vibe Typer');

    await bootShell('#ghost');
    expect(app().querySelector('h2')!.textContent).toBe('Ghost on the Menu');
  });

  it('does not swallow the next hashchange after clicking the already-selected tab', async () => {
    await bootShell('#compact');
    expect(app().querySelector('h2')!.textContent).toBe('COMPACT!');

    // Re-click the already active COMPACT! tab -> location.hash is already '#compact',
    // so jsdom/browsers fire no hashchange event. expectedHash must stay null.
    byText('button[role="tab"]', 'COMPACT!').click();
    expect(app().querySelector('h2')!.textContent).toBe('COMPACT!');

    // External navigation to #vibe must be processed cleanly on the very next hashchange!
    location.hash = '#vibe';
    window.dispatchEvent(new Event('hashchange'));
    expect(app().querySelector('h2')!.textContent).toBe('Vibe Typer');
  });

  it('unmounts the active cabinet and exits fullscreen on hashchange and global error recovery', async () => {
    let isFull = false;
    const exitFullscreen = vi.fn(() => {
      isFull = false;
      return Promise.resolve();
    });
    Object.defineProperty(document, 'fullscreenElement', {
      configurable: true,
      get: () => (isFull ? document.getElementById('app') : null),
    });
    Object.defineProperty(document, 'exitFullscreen', {
      configurable: true,
      value: exitFullscreen,
    });

    await bootShell('#compact');
    byText('button.commit', 'Play').click();
    isFull = true;
    expect(handles).toHaveLength(1);
    const compactHandle = handles[0]!;
    expect(compactHandle.unmount).not.toHaveBeenCalled();

    // Navigating away via hashchange must unmount COMPACT! and leave fullscreen.
    location.hash = '#vibe';
    window.dispatchEvent(new Event('hashchange'));
    expect(compactHandle.unmount).toHaveBeenCalledTimes(1);
    expect(exitFullscreen).toHaveBeenCalledTimes(1);
    expect(app().querySelector('h2')!.textContent).toBe('Vibe Typer');

    // Launch Vibe Typer, enter fullscreen, then trigger an unhandled error -> recover() must unmount Vibe Typer too.
    byText('button.commit', 'Play').click();
    isFull = true;
    expect(handles).toHaveLength(2);
    const vibeHandle = handles[1]!;
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    window.dispatchEvent(new ErrorEvent('error', { error: new Error('late async boom') }));
    errSpy.mockRestore();

    expect(vibeHandle.unmount).toHaveBeenCalledTimes(1);
    expect(exitFullscreen).toHaveBeenCalledTimes(2);
    expect(app().textContent).toContain('This cabinet did not open.');
  });

  it('tracks internal remounts from COMPACT! and Vibe Typer so hashchange tears down the live mount', async () => {
    await bootShell('#compact');
    byText('button.commit', 'Play').click();
    const firstCompact = handles[0]!;
    const remountedCompactUnmount = vi.fn<() => void>();
    firstCompact.onRemount?.({ unmount: remountedCompactUnmount });

    location.hash = '#vibe';
    window.dispatchEvent(new Event('hashchange'));
    // First COMPACT! mount was replaced by onRemount, so hashchange tears down the remounted one.
    expect(firstCompact.unmount).not.toHaveBeenCalled();
    expect(remountedCompactUnmount).toHaveBeenCalledTimes(1);

    byText('button.commit', 'Play').click();
    const firstVibe = handles[1]!;
    const remountedVibeUnmount = vi.fn<() => void>();
    firstVibe.onRemount?.({ unmount: remountedVibeUnmount });

    location.hash = '#ghost';
    window.dispatchEvent(new Event('hashchange'));
    expect(firstVibe.unmount).not.toHaveBeenCalled();
    expect(remountedVibeUnmount).toHaveBeenCalledTimes(1);
  });

  it('supports single-cabinet VITE_CABINET builds without rendering the switch tabs', async () => {
    for (const [cab, heading] of [
      ['ghost', 'Ghost on the Menu'],
      ['vibe', 'Vibe Typer'],
      ['compact', 'COMPACT!'],
    ] as const) {
      vi.stubEnv('VITE_CABINET', cab);
      await bootShell('');
      expect(app().querySelector('[role="tablist"]')).toBeNull();
      expect(app().querySelector('h1')!.textContent).toBe(heading);
    }
  });

  it('catches non-alphabetic 3-word COMPACT! typos and guards vibeMenu and callCard mounts', async () => {
    await bootShell('#compact');
    const codeBox = app().querySelector(
      'input[aria-label="replay code or seed"]',
    ) as HTMLInputElement;
    codeBox.value = 'vector-latch-3';
    byText('button.commit', 'Play').click();
    expect(handles).toHaveLength(0);
    expect(codeBox.getAttribute('aria-invalid')).toBe('true');
    expect(app().querySelector('[aria-label="replay code status"]')!.textContent).toContain('typo');

    // Vibe mount failure caught by guard()
    location.hash = '#vibe';
    window.dispatchEvent(new Event('hashchange'));
    throwOnVibeMount = true;
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    byText('button.commit', 'Play').click();
    expect(app().querySelector('h1')!.textContent).toBe('Vibe Typer');
    expect(app().textContent).toContain('This cabinet did not open.');
    byText('button.commit', 'Back to the cabinets').click();

    // Ghost shift callCard mount failure caught by guard(), and Back exits safely
    byText('button[role="tab"]', 'Ghost on the Menu').click();
    byText('button.commit', 'Shift').click();
    throwOnGhostMount = true;
    byText('button.commit', 'Take the call').click();
    errSpy.mockRestore();
    expect(app().querySelector('h1')!.textContent).toBe('Ghost on the Menu');
    expect(app().textContent).toContain('This cabinet did not open.');
    byText('button.commit', 'Back to the cabinets').click();
    expect(app().querySelector('#cabinet-switch')!.textContent).toBe('the cabinets');
  });

  it('advertises all three cabinets in shared HTML, manifest, and social card metadata', () => {
    const here = path.dirname(fileURLToPath(import.meta.url));
    const appDir = path.resolve(here, '..');
    const indexHtml = readFileSync(path.join(appDir, 'index.html'), 'utf8');
    const manifest = readFileSync(path.join(appDir, 'public', 'manifest.json'), 'utf8');
    const cardSvg = readFileSync(path.join(appDir, 'public', 'card.svg'), 'utf8');

    for (const [label, body] of [
      ['index.html', indexHtml],
      ['manifest.json', manifest],
      ['card.svg', cardSvg],
    ] as const) {
      expect(body, `${label} names Ghost`).toContain('Ghost on the Menu');
      expect(body, `${label} names Vibe Typer`).toContain('Vibe Typer');
      expect(body, `${label} names COMPACT!`).toContain('COMPACT!');
      expect(body, `${label} no longer claims Two cabinets`).not.toMatch(/two cabinets/i);
    }

    // Stage D PWA & social brand contrast/subpath alignment checks
    const manifestJson = JSON.parse(manifest) as {
      start_url: string;
      icons: { src: string }[];
    };
    expect(manifestJson.start_url).toBe('.');
    expect(manifestJson.icons[0]!.src).toBe('favicon.svg');

    expect(cardSvg).not.toContain('#71717a');
    expect(cardSvg).toContain('fill="#a1a1aa"');
    expect((cardSvg.match(/<circle\b/g) ?? []).length).toBeGreaterThanOrEqual(3);

    expect(indexHtml).toContain('<meta name="theme-color" content="#09090b" />');
    expect(indexHtml).not.toContain('content="#fafafa"');
    expect(indexHtml).toMatch(/button\.commit[\s\S]*?background:\s*#3a6639;/);
    expect(indexHtml).toContain('button:hover:not(:disabled)');
    expect(indexHtml).toMatch(/button\.tape-info[\s\S]*?width:\s*1\.5rem;\s*height:\s*1\.5rem;/);
    expect(indexHtml).toMatch(/@media \(max-width:\s*1080px\)[\s\S]*?\.tape-why/);
    expect(indexHtml).toMatch(
      /input\[type='text'\][\s\S]*?max-width:\s*100%;\s*min-width:\s*0;\s*box-sizing:\s*border-box;/,
    );
    expect(indexHtml).toMatch(/@media \(max-width:\s*640px\)[\s\S]*?\.cabinet-card \.tape-name/);
  });

  it('supports roving tabIndex, aria-labelledby, Arrow/Home/End navigation, and menu() return-focus restoration', async () => {
    await bootShell('#ghost');
    const body = app().querySelector('#cabinet-body') as HTMLElement;
    const tabs = [...app().querySelectorAll('[role="tab"]')] as HTMLButtonElement[];

    expect(tabs.map((t) => t.id)).toEqual([
      'cabinet-tab-ghost',
      'cabinet-tab-vibe',
      'cabinet-tab-compact',
    ]);
    expect(tabs.map((t) => t.tabIndex)).toEqual([0, -1, -1]);
    expect(body.getAttribute('aria-labelledby')).toBe('cabinet-tab-ghost');

    // ArrowRight moves focus to Vibe Typer and updates roving tabIndex + aria-labelledby
    tabs[0]!.focus();
    tabs[0]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    expect(document.activeElement).toBe(tabs[1]);
    expect(tabs.map((t) => t.tabIndex)).toEqual([-1, 0, -1]);
    expect(body.getAttribute('aria-labelledby')).toBe('cabinet-tab-vibe');

    // End jumps to COMPACT!, Home jumps back to Ghost, ArrowLeft wraps to COMPACT!
    tabs[1]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }));
    expect(document.activeElement).toBe(tabs[2]);
    expect(body.getAttribute('aria-labelledby')).toBe('cabinet-tab-compact');
    tabs[2]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true }));
    expect(document.activeElement).toBe(tabs[0]);
    expect(body.getAttribute('aria-labelledby')).toBe('cabinet-tab-ghost');
    tabs[0]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
    expect(document.activeElement).toBe(tabs[2]);
    expect(body.getAttribute('aria-labelledby')).toBe('cabinet-tab-compact');

    // Exiting an active cabinet restores focus to the menu's h1 heading
    byText('button.commit', 'Play').click();
    expect(handles).toHaveLength(1);
    handles[0]!.onExit();
    const head = app().querySelector('h1') as HTMLElement;
    expect(head.tabIndex).toBe(-1);
    expect(document.activeElement).toBe(head);
  });

  it('declares CSS-safe sideEffects in package.json and exports lazy getTapes() without breaking TAPES', async () => {
    const here = path.dirname(fileURLToPath(import.meta.url));
    const pkg = JSON.parse(readFileSync(path.resolve(here, '..', 'package.json'), 'utf8')) as {
      sideEffects?: unknown;
    };
    expect(pkg.sideEffects).toEqual(['*.css']);

    const tapesMod = await import('../src/tapes');
    const a = tapesMod.getTapes();
    const b = tapesMod.getTapes();
    expect(a.length).toBeGreaterThan(0);
    expect(b).toBe(a);
    expect(tapesMod.TAPES).toBe(a);
  });
});
