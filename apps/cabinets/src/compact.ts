import {
  cleanVolume,
  liveStatus as announceStatus,
  syncMuteButton,
  volumeSlider,
} from './cabinet-shell';
// COMPACT! in the browser: zero-digit Canvas renderer, offscreen tile atlas,
// Glenn Fiedler rational integer accumulator (60 Hz sim over arbitrary display Hz),
// anti-pause-scum opaque phosphor curtain + 90f three-ring resume countdown,
// and Uint8 digital arcade touch controls.

import {
  BUFFER_ROWS,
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
  ReplayRecorder,
  TOTAL_ROWS,
  cellKind,
  cellSub,
  createSim,
  dropDistance,
  getPreviewWindow,
  highestOccupiedRow,
  isCellPrimed,
  normalizeCompactSeed,
  parseCompactCode,
  stepSim,
  surgeRadixGlyphs,
  tierMetaOf,
  xmur3HashString,
  type CompactPatterns,
  type PieceClass,
  type PieceShapeId,
  type ReplayData,
  type SimEvent,
  type SimState,
  type Tier,
} from '@mcp-arcade-cabinets/compact';

import { bindCopyButton, buildShareUrl } from './clipboard';
import {
  COMPACT_MUSIC_MODES,
  DEFAULT_COMPACT_MUSIC,
  createCompactAudio,
  isCompactMusicMode,
  type AudioContextLike,
  type AudioContextStatus,
  type CompactAudioEngine,
  type CompactMusicMode,
} from './compact-audio';

export type CompactVisualMode = 'phosphor' | 'crisp' | 'calm';
export const COMPACT_VISUAL_MODES: readonly CompactVisualMode[] = ['phosphor', 'crisp', 'calm'];
export const DEFAULT_VISUAL_MODE: CompactVisualMode = 'phosphor';

export function isCompactVisualMode(v: unknown): v is CompactVisualMode {
  return typeof v === 'string' && (COMPACT_VISUAL_MODES as readonly string[]).includes(v);
}

export type CompactDasPreset = 'epoch' | 'snappy' | 'arcade' | 'gentle';
export const COMPACT_DAS_PRESETS: readonly CompactDasPreset[] = [
  'epoch',
  'snappy',
  'arcade',
  'gentle',
];

export function isCompactDasPreset(v: unknown): v is CompactDasPreset {
  return typeof v === 'string' && (COMPACT_DAS_PRESETS as readonly string[]).includes(v);
}

export function dasTicksForPreset(preset: CompactDasPreset): number | null {
  switch (preset) {
    case 'snappy':
      return 6;
    case 'arcade':
      return 9;
    case 'gentle':
      return 12;
    case 'epoch':
      return null;
  }
}

export type CompactDropMode = 'firm' | 'sonic';
export const COMPACT_DROP_MODES: readonly CompactDropMode[] = ['firm', 'sonic'];

export function isCompactDropMode(v: unknown): v is CompactDropMode {
  return typeof v === 'string' && (COMPACT_DROP_MODES as readonly string[]).includes(v);
}

const PREFS_KEY = 'compact.prefs';

export interface CompactPrefs {
  tier?: Tier;
  mode?: CompactVisualMode;
  das?: CompactDasPreset;
  drop?: CompactDropMode;
  muted?: 'on' | 'off';
  volume?: number;
  music?: CompactMusicMode;
  seed?: string;
  lastSeed?: number;
}

function rawCompactPrefs(): Record<string, unknown> {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    return { ...(parsed as Record<string, unknown>) };
  } catch {
    return {};
  }
}

export function readCompactPrefs(): CompactPrefs {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const p = parsed as Record<string, unknown>;
    const out: CompactPrefs = {};
    if (p.tier === 0 || p.tier === 1 || p.tier === 2 || p.tier === 3) out.tier = p.tier;
    if (isCompactVisualMode(p.mode)) out.mode = p.mode;
    if (isCompactDasPreset(p.das)) out.das = p.das;
    if (isCompactDropMode(p.drop)) out.drop = p.drop;
    if (p.muted === 'on' || p.muted === 'off') out.muted = p.muted;
    if (typeof p.volume === 'number' && Number.isFinite(p.volume)) {
      out.volume = cleanVolume(p.volume);
    }
    if (isCompactMusicMode(p.music)) out.music = p.music;
    if (typeof p.seed === 'string') out.seed = p.seed.slice(0, 64);
    if (
      typeof p.lastSeed === 'number' &&
      Number.isInteger(p.lastSeed) &&
      p.lastSeed >= 0 &&
      p.lastSeed <= 0xffffffff
    ) {
      out.lastSeed = p.lastSeed;
    }
    return out;
  } catch {
    return {};
  }
}

export function writeCompactPrefs(patch: Partial<CompactPrefs>): void {
  try {
    const next = { ...rawCompactPrefs(), ...patch };
    localStorage.setItem(PREFS_KEY, JSON.stringify(next));
  } catch {
    /* private browsing or blocked storage */
  }
}

export function forgetCompactPick(): void {
  try {
    const cur = rawCompactPrefs();
    delete cur.seed;
    delete cur.lastSeed;
    localStorage.setItem(PREFS_KEY, JSON.stringify(cur));
  } catch {
    /* ignore */
  }
}

// Canvas geometry (4:3 arcade field matching sibling cabinets)
export const COMPACT_CANVAS_W = 640;
export const COMPACT_CANVAS_H = 480;
const CELL_PX = 24;
const WELL_W = COLS * CELL_PX; // 240
const WELL_H = 16 * CELL_PX; // 384
const HUD_PANEL_W = 108;
const COLUMN_GAP = 36;
const HUD_LEFT_X = (COMPACT_CANVAS_W - (HUD_PANEL_W * 2 + COLUMN_GAP * 2 + WELL_W)) / 2; // 56
const WELL_X = HUD_LEFT_X + HUD_PANEL_W + COLUMN_GAP; // 200 (horizontally centered on 640)
const WELL_Y = 52;

/** 1.5s = 1500 ms (90 frames at 60 Hz) masked anti-pause-scum countdown. */
export const RESUME_COUNTDOWN_MS = 1500;

export interface MountCompactOptions {
  tier?: Tier;
  seed?: number;
  code?: string;
  mode?: CompactVisualMode;
  das?: CompactDasPreset;
  drop?: CompactDropMode;
  muted?: boolean;
  volume?: number;
  music?: CompactMusicMode;
  onExit: () => void;
  onPlayAgain?: (opts: { seed: number; tier: Tier }) => void;
  onRemount?: (mount: CompactMount) => void;
  startAudio?: boolean;
  audioContextFactory?: () => AudioContextLike | null;
}

export interface CompactMount {
  unmount: () => void;
  /** Advance rational accumulator & render by `deltaMs` (for deterministic tests). */
  tick: (deltaMs: number) => void;
  pause: () => void;
  beginResume: () => void;
  getState: () => SimState;
  getReplay: () => ReplayData;
  isCurtainUp: () => boolean;
  getResumeRemainingMs: () => number;
  getVisualMode: () => CompactVisualMode;
  audio: CompactAudioEngine;
}

type AtlasTileKey =
  | 'signal'
  | 'noise'
  | 'noise_primed'
  | 'hazard'
  | 'summary_t1'
  | 'summary_t2'
  | 'slag'
  | 'anchor_intact'
  | 'anchor_cracked'
  | 'anchor_shattered';

const ATLAS_KEYS: readonly AtlasTileKey[] = [
  'signal',
  'noise',
  'noise_primed',
  'hazard',
  'summary_t1',
  'summary_t2',
  'slag',
  'anchor_intact',
  'anchor_cracked',
  'anchor_shattered',
];

interface TileAtlas {
  canvas: HTMLCanvasElement;
  mode: CompactVisualMode;
  stride: number;
  pad: number;
  scale: number;
}

function releaseAtlas(atlas: TileAtlas | null): void {
  if (!atlas) return;
  atlas.canvas.width = 0;
  atlas.canvas.height = 0;
}

function readDevicePixelRatio(): number {
  if (typeof window === 'undefined') return 1;
  const raw = window.devicePixelRatio;
  return typeof raw === 'number' && Number.isFinite(raw) && raw > 0 ? Math.min(3, raw) : 1;
}

function drawNotchedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  notch: number,
): void {
  ctx.beginPath();
  ctx.moveTo(x + 1, y + 1);
  ctx.lineTo(x + size - 1 - notch, y + 1);
  ctx.lineTo(x + size - 1, y + 1 + notch);
  ctx.lineTo(x + size - 1, y + size - 1);
  ctx.lineTo(x + 1, y + size - 1);
  ctx.closePath();
}

function drawOctagon(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number): void {
  const cut = r * 0.42;
  ctx.beginPath();
  ctx.moveTo(cx - r + cut, cy - r);
  ctx.lineTo(cx + r - cut, cy - r);
  ctx.lineTo(cx + r, cy - r + cut);
  ctx.lineTo(cx + r, cy + r - cut);
  ctx.lineTo(cx + r - cut, cy + r);
  ctx.lineTo(cx - r + cut, cy + r);
  ctx.lineTo(cx - r, cy + r - cut);
  ctx.lineTo(cx - r, cy - r + cut);
  ctx.closePath();
}

function buildTileAtlas(mode: CompactVisualMode, dpr = 1): TileAtlas | null {
  if (typeof document === 'undefined') return null;
  const scale = Number.isFinite(dpr) && dpr > 0 ? Math.min(3, dpr) : 1;
  const pad = 4;
  const stride = CELL_PX + pad * 2;
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(stride * ATLAS_KEYS.length * scale);
  canvas.height = Math.round(stride * scale);
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    canvas.width = 0;
    canvas.height = 0;
    return null;
  }
  ctx.setTransform?.(scale, 0, 0, scale, 0, 0);

  const bloom = mode === 'phosphor';

  ATLAS_KEYS.forEach((key, index) => {
    const ox = index * stride + pad;
    const oy = pad;
    ctx.save();

    if (key === 'signal') {
      if (bloom) {
        ctx.fillStyle = 'rgba(72, 232, 218, 0.22)';
        ctx.fillRect(ox - 2, oy - 2, CELL_PX + 4, CELL_PX + 4);
      }
      ctx.fillStyle = '#207a78';
      ctx.fillRect(ox + 1, oy + 1, CELL_PX - 2, CELL_PX - 2);
      ctx.strokeStyle = '#6cf5e8';
      ctx.lineWidth = 2;
      ctx.strokeRect(ox + 2, oy + 2, CELL_PX - 4, CELL_PX - 4);
      ctx.fillStyle = '#bffcf5';
      ctx.fillRect(ox + 5, oy + 5, 4, 4);
    } else if (key === 'noise') {
      ctx.fillStyle = '#2b2f3c';
      ctx.fillRect(ox + 1, oy + 1, CELL_PX - 2, CELL_PX - 2);
      ctx.strokeStyle = '#5a6178';
      ctx.lineWidth = 1;
      ctx.strokeRect(ox + 1.5, oy + 1.5, CELL_PX - 3, CELL_PX - 3);
      // Matte diagonal hatch lines (still at rest, preattentively distinct from cyan Signal)
      ctx.beginPath();
      ctx.moveTo(ox + 4, oy + CELL_PX - 4);
      ctx.lineTo(ox + CELL_PX - 4, oy + 4);
      ctx.moveTo(ox + 4, oy + 11);
      ctx.lineTo(ox + 11, oy + 4);
      ctx.moveTo(ox + 13, oy + CELL_PX - 4);
      ctx.lineTo(ox + CELL_PX - 4, oy + 13);
      ctx.stroke();
    } else if (key === 'noise_primed') {
      if (bloom) {
        ctx.fillStyle = 'rgba(232, 160, 74, 0.28)';
        ctx.fillRect(ox - 2, oy - 2, CELL_PX + 4, CELL_PX + 4);
      }
      ctx.fillStyle = '#3d2d18';
      ctx.fillRect(ox + 1, oy + 1, CELL_PX - 2, CELL_PX - 2);
      ctx.strokeStyle = '#f2b84b';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(ox + 2, oy + 2, CELL_PX - 4, CELL_PX - 4);
      // Ignited circuit trace cross + center node
      ctx.beginPath();
      ctx.moveTo(ox + 4, oy + CELL_PX / 2);
      ctx.lineTo(ox + CELL_PX - 4, oy + CELL_PX / 2);
      ctx.moveTo(ox + CELL_PX / 2, oy + 4);
      ctx.lineTo(ox + CELL_PX / 2, oy + CELL_PX - 4);
      ctx.stroke();
      ctx.fillStyle = '#ffe59e';
      ctx.fillRect(ox + CELL_PX / 2 - 2, oy + CELL_PX / 2 - 2, 4, 4);
    } else if (key === 'hazard') {
      // Redundant non-color cues: 45-degree top-right corner bite-notch + internal dot stipple!
      ctx.fillStyle = '#5c2434';
      drawNotchedRect(ctx, ox, oy, CELL_PX, 7);
      ctx.fill();
      ctx.strokeStyle = '#f07178';
      ctx.lineWidth = 2;
      drawNotchedRect(ctx, ox + 1, oy + 1, CELL_PX - 2, 6);
      ctx.stroke();
      ctx.fillStyle = '#ffb3b8';
      for (const [dx, dy] of [
        [6, 7],
        [11, 12],
        [6, 16],
        [15, 16],
      ] as const) {
        ctx.fillRect(ox + dx, oy + dy, 2, 2);
      }
    } else if (key === 'summary_t1') {
      if (bloom) {
        ctx.fillStyle = 'rgba(232, 160, 74, 0.25)';
        ctx.fillRect(ox - 2, oy - 2, CELL_PX + 4, CELL_PX + 4);
      }
      ctx.fillStyle = '#85531c';
      ctx.fillRect(ox + 1, oy + 1, CELL_PX - 2, CELL_PX - 2);
      ctx.strokeStyle = '#f4b958';
      ctx.lineWidth = 2;
      ctx.strokeRect(ox + 2, oy + 2, CELL_PX - 4, CELL_PX - 4);
      // Inner diamond core
      ctx.fillStyle = '#ffe6b3';
      ctx.beginPath();
      ctx.moveTo(ox + CELL_PX / 2, oy + 5);
      ctx.lineTo(ox + CELL_PX - 5, oy + CELL_PX / 2);
      ctx.lineTo(ox + CELL_PX / 2, oy + CELL_PX - 5);
      ctx.lineTo(ox + 5, oy + CELL_PX / 2);
      ctx.closePath();
      ctx.fill();
    } else if (key === 'summary_t2') {
      if (bloom) {
        ctx.fillStyle = 'rgba(245, 250, 255, 0.34)';
        ctx.fillRect(ox - 2, oy - 2, CELL_PX + 4, CELL_PX + 4);
      }
      ctx.fillStyle = '#4c688a';
      ctx.fillRect(ox + 1, oy + 1, CELL_PX - 2, CELL_PX - 2);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.strokeRect(ox + 2, oy + 2, CELL_PX - 4, CELL_PX - 4);
      ctx.strokeStyle = '#ffd580';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(ox + 5, oy + 5, CELL_PX - 10, CELL_PX - 10);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(ox + 8, oy + 8, CELL_PX - 16, CELL_PX - 16);
    } else if (key === 'slag') {
      ctx.fillStyle = '#221a24';
      ctx.fillRect(ox + 1, oy + 1, CELL_PX - 2, CELL_PX - 2);
      ctx.strokeStyle = '#5c435e';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(ox + 1.5, oy + 1.5, CELL_PX - 3, CELL_PX - 3);
      // Cracked semantic drift fissure
      ctx.strokeStyle = '#8f5d78';
      ctx.beginPath();
      ctx.moveTo(ox + 3, oy + 5);
      ctx.lineTo(ox + 10, oy + 11);
      ctx.lineTo(ox + 7, oy + 16);
      ctx.lineTo(ox + 19, oy + 20);
      ctx.stroke();
    } else if (key === 'anchor_intact') {
      if (bloom) {
        ctx.fillStyle = 'rgba(91, 224, 158, 0.25)';
        ctx.fillRect(ox - 2, oy - 2, CELL_PX + 4, CELL_PX + 4);
      }
      ctx.fillStyle = '#194d3c';
      drawOctagon(ctx, ox + CELL_PX / 2, oy + CELL_PX / 2, CELL_PX / 2 - 1);
      ctx.fill();
      ctx.strokeStyle = '#6cf0b2';
      ctx.lineWidth = 2;
      drawOctagon(ctx, ox + CELL_PX / 2, oy + CELL_PX / 2, CELL_PX / 2 - 2);
      ctx.stroke();
      ctx.strokeRect(ox + 8, oy + 8, CELL_PX - 16, CELL_PX - 16);
    } else if (key === 'anchor_cracked') {
      ctx.fillStyle = '#4a3118';
      drawOctagon(ctx, ox + CELL_PX / 2, oy + CELL_PX / 2, CELL_PX / 2 - 1);
      ctx.fill();
      ctx.strokeStyle = '#e8a04a';
      ctx.lineWidth = 2;
      drawOctagon(ctx, ox + CELL_PX / 2, oy + CELL_PX / 2, CELL_PX / 2 - 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(ox + 5, oy + 6);
      ctx.lineTo(ox + 12, oy + 13);
      ctx.lineTo(ox + 18, oy + 19);
      ctx.stroke();
    } else if (key === 'anchor_shattered') {
      ctx.strokeStyle = '#6c6582';
      ctx.lineWidth = 1;
      drawOctagon(ctx, ox + CELL_PX / 2, oy + CELL_PX / 2, CELL_PX / 2 - 3);
      ctx.stroke();
    }

    ctx.restore();
  });

  return { canvas, mode, stride, pad, scale };
}

function drawAtlasTile(
  ctx: CanvasRenderingContext2D,
  atlas: TileAtlas | null,
  key: AtlasTileKey,
  dx: number,
  dy: number,
  scale = 1,
): void {
  const index = ATLAS_KEYS.indexOf(key);
  if (atlas && index >= 0) {
    const sx = index * atlas.stride * atlas.scale;
    const sw = atlas.stride * atlas.scale;
    const padScaled = atlas.pad * scale;
    const smooth = scale !== 1 || !Number.isInteger(atlas.scale);
    ctx.imageSmoothingEnabled = smooth;
    if (smooth && 'imageSmoothingQuality' in ctx) {
      ctx.imageSmoothingQuality = 'high';
    }
    ctx.drawImage(
      atlas.canvas,
      sx,
      0,
      sw,
      sw,
      dx - padScaled,
      dy - padScaled,
      atlas.stride * scale,
      atlas.stride * scale,
    );
    return;
  }
  ctx.fillStyle = key === 'hazard' ? '#f07178' : key === 'signal' ? '#6cf5e8' : '#888';
  ctx.fillRect(dx + 1, dy + 1, CELL_PX * scale - 2, CELL_PX * scale - 2);
}

function keyForGridCell(cell: number): AtlasTileKey | null {
  const k = cellKind(cell);
  switch (k) {
    case CellKind.EMPTY:
      return null;
    case CellKind.ANCHOR:
      return cellSub(cell) === 1 ? 'anchor_cracked' : 'anchor_intact';
    case CellKind.SIGNAL:
      return 'signal';
    case CellKind.NOISE:
      return isCellPrimed(cell) ? 'noise_primed' : 'noise';
    case CellKind.HAZARD:
      return isCellPrimed(cell) ? 'noise_primed' : 'hazard';
    case CellKind.SUMMARY_T1:
      return 'summary_t1';
    case CellKind.SUMMARY_T2:
      return 'summary_t2';
    case CellKind.SLAG:
      return 'slag';
  }
}

function keyForPieceClass(cls: PieceClass): AtlasTileKey {
  return cls === 'HAZARD' ? 'hazard' : cls === 'NOISE' ? 'noise' : 'signal';
}

export function resolveSeedInput(
  raw: string | undefined,
  fallbackSeed: number,
): {
  seed: number;
  code?: string;
} {
  const trimmed = (raw ?? '').trim();
  if (trimmed === '') return { seed: normalizeCompactSeed(fallbackSeed) };
  const asCode = parseCompactCode(trimmed);
  if (asCode) return { seed: asCode.seed, code: trimmed };
  if (/^\d+$/.test(trimmed)) return { seed: normalizeCompactSeed(Number(trimmed)) };
  return { seed: normalizeCompactSeed(xmur3HashString(trimmed)) };
}

function safeMatchMedia(query: string): MediaQueryList | null {
  try {
    return typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia(query)
      : null;
  } catch {
    return null;
  }
}

export function mountCompact(root: HTMLElement, opts: MountCompactOptions): CompactMount {
  const patterns: CompactPatterns = DEFAULT_PATTERNS;
  const words = patterns.cabinet.words;
  const prefs = readCompactPrefs();

  const motionMq = safeMatchMedia('(prefers-reduced-motion: reduce)');
  const pointerMq = safeMatchMedia('(pointer: coarse)');
  let modeTouched = opts.mode !== undefined || prefs.mode !== undefined;
  let visualMode: CompactVisualMode =
    opts.mode ?? prefs.mode ?? (motionMq?.matches === true ? 'calm' : DEFAULT_VISUAL_MODE);
  let dasPreset: CompactDasPreset = opts.das ?? prefs.das ?? 'epoch';
  let dropMode: CompactDropMode = opts.drop ?? prefs.drop ?? 'firm';

  const sim = createSim({
    ...(opts.seed !== undefined ? { seed: opts.seed } : {}),
    ...(opts.tier !== undefined ? { tier: opts.tier } : {}),
    ...(opts.code !== undefined ? { code: opts.code } : {}),
    dasOverride: dasTicksForPreset(dasPreset),
  });

  writeCompactPrefs({ lastSeed: sim.seed, tier: sim.tier });

  const recorder = new ReplayRecorder(sim);
  let finishedReplay: ReplayData | null = null;

  let soundNotice = '';
  let canvasUnavailable = false;
  let unmounted = false;

  // Screen-reader polite status line (words only, zero digits)
  const liveStatus = document.createElement('p');
  liveStatus.className = 'offscreen';
  announceStatus(liveStatus, 'cabinet');

  const statusWord = document.createElement('p');
  statusWord.className = 'muted compact-status';
  statusWord.setAttribute('aria-label', 'cabinet status');
  statusWord.hidden = true;

  const syncChromeStatus = (spokenNotice?: string): void => {
    const parts: string[] = [];
    if (canvasUnavailable) parts.push('display: unavailable');
    if (soundNotice) parts.push(soundNotice);
    const text = parts.join(' · ');
    if (statusWord.textContent !== text) statusWord.textContent = text;
    statusWord.hidden = text === '';
    if (spokenNotice !== undefined && liveStatus.textContent !== spokenNotice) {
      liveStatus.textContent = spokenNotice;
    }
  };

  const handleAudioStatus = (status: AudioContextStatus): void => {
    if (status === 'running') {
      soundNotice = '';
      const cur = liveStatus.textContent ?? '';
      syncChromeStatus(cur === 'sound asleep' || cur === 'sound unavailable' ? '' : undefined);
      return;
    }
    if (status === 'asleep') {
      soundNotice = 'sound: asleep, press window to wake';
      syncChromeStatus('sound asleep');
      return;
    }
    soundNotice = 'sound: not on this browser';
    syncChromeStatus('sound unavailable');
  };

  const audio = createCompactAudio({
    muted: opts.muted ?? prefs.muted === 'on',
    volume: opts.volume ?? prefs.volume ?? 1,
    music: opts.music ?? prefs.music ?? DEFAULT_COMPACT_MUSIC,
    ...(opts.audioContextFactory ? { contextFactory: opts.audioContextFactory } : {}),
    onStatusChange: handleAudioStatus,
  });

  let currentDpr = readDevicePixelRatio();
  let atlas = buildTileAtlas(visualMode, currentDpr);

  // DOM structure
  root.replaceChildren();
  root.classList.add('playing');

  const wrap = document.createElement('section');
  wrap.className = 'column compact-shell';

  const fieldBox = document.createElement('div');
  fieldBox.className = 'field-box compact-field-box';

  const canvas = document.createElement('canvas');
  canvas.className = 'field compact-canvas';
  canvas.width = Math.round(COMPACT_CANVAS_W * currentDpr);
  canvas.height = Math.round(COMPACT_CANVAS_H * currentDpr);
  canvas.tabIndex = 0;
  canvas.setAttribute('role', 'application');
  canvas.setAttribute('aria-label', 'COMPACT! context window field');
  const wakeFromField = (): void => {
    if (isCurtainUp()) return;
    canvas.focus();
    void audio.unlock();
  };
  canvas.addEventListener('pointerdown', wakeFromField);
  canvas.addEventListener('click', wakeFromField);
  fieldBox.append(canvas);

  // Digital Uint8 touch arcade pad (coarse pointers & responsive play — zero column teleportation!)
  const touchPad = document.createElement('div');
  touchPad.className = 'compact-touch-pad';
  let isCoarse = pointerMq?.matches === true;
  const syncTouchPad = (): void => {
    touchPad.hidden = sim.phase === 'over' || !isCoarse;
  };
  syncTouchPad();

  let keyMask = 0;
  let touchPulseMask = 0;
  const activeTouches = new Map<number, number>();
  const padButtons: { bit: number; btn: HTMLButtonElement; clearTapState: () => void }[] = [];
  const computeTouchMask = (): number => {
    let mask = 0;
    for (const bit of activeTouches.values()) mask |= bit;
    return mask;
  };
  const syncPadPressedState = (): void => {
    for (const entry of padButtons) {
      let held = false;
      for (const bit of activeTouches.values()) {
        if (bit === entry.bit) {
          held = true;
          break;
        }
      }
      entry.btn.setAttribute('aria-pressed', held ? 'true' : 'false');
    }
  };
  const clearTouchInputs = (): void => {
    activeTouches.clear();
    touchPulseMask = 0;
    for (const entry of padButtons) entry.clearTapState();
    syncPadPressedState();
  };

  const padDefs: {
    label: string;
    ariaLabel: string;
    bit: number;
    cls: string;
    discrete?: boolean;
  }[] = [
    { label: 'left', ariaLabel: 'move left', bit: INPUT_LEFT, cls: 'cpad-left' },
    { label: 'right', ariaLabel: 'move right', bit: INPUT_RIGHT, cls: 'cpad-right' },
    { label: 'soft drop', ariaLabel: 'soft drop', bit: INPUT_SOFT_DROP, cls: 'cpad-soft-drop' },
    {
      label: 'turn ccw',
      ariaLabel: 'turn counter-clockwise',
      bit: INPUT_ROTATE_CCW,
      cls: 'cpad-ccw',
      discrete: true,
    },
    {
      label: 'turn cw',
      ariaLabel: 'turn clockwise',
      bit: INPUT_ROTATE_CW,
      cls: 'cpad-cw',
      discrete: true,
    },
    {
      label: 'flip',
      ariaLabel: 'flip piece',
      bit: INPUT_ROTATE_180,
      cls: 'cpad-flip',
      discrete: true,
    },
    {
      label: 'drop',
      ariaLabel: 'hard drop',
      bit: INPUT_HARD_DROP,
      cls: 'cpad-drop',
      discrete: true,
    },
    {
      label: 'compact',
      ariaLabel: 'compact primed chambers',
      bit: INPUT_COMPACT,
      cls: 'cpad-compact commit',
      discrete: true,
    },
  ];

  for (const def of padDefs) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `cpad-btn ${def.cls}`;
    btn.textContent = def.label;
    btn.setAttribute('aria-label', def.ariaLabel);
    btn.setAttribute('aria-pressed', 'false');
    btn.setAttribute('data-bit', String(def.bit));
    let lastPointerUpAt = -Infinity;
    const entry = {
      bit: def.bit,
      btn,
      clearTapState: () => {
        lastPointerUpAt = -Infinity;
      },
    };
    padButtons.push(entry);

    const pressBit = (e: Event) => {
      e.preventDefault();
      if (isCurtainUp() || sim.phase === 'over') return;
      void audio.unlock();
      const pe = e as PointerEvent;
      const pid = typeof pe.pointerId === 'number' ? pe.pointerId : 0;
      activeTouches.set(pid, def.bit);
      syncPadPressedState();
      try {
        btn.setPointerCapture?.(pid);
      } catch {
        /* pointer may have already been released */
      }
    };
    const releaseBit = (e: Event) => {
      e.preventDefault();
      const pe = e as PointerEvent;
      const pid = typeof pe.pointerId === 'number' ? pe.pointerId : 0;
      if (!activeTouches.has(pid)) return;
      activeTouches.delete(pid);
      lastPointerUpAt = livePerfNow();
      syncPadPressedState();
    };
    btn.addEventListener('pointerdown', pressBit);
    btn.addEventListener('pointerup', releaseBit);
    btn.addEventListener('pointercancel', releaseBit);
    btn.addEventListener('pointerleave', releaseBit);
    btn.addEventListener('lostpointercapture', releaseBit);
    if (def.discrete) {
      btn.addEventListener('click', (e) => {
        if (isCurtainUp() || sim.phase === 'over') return;
        const pe = e as PointerEvent;
        const me = e as MouseEvent;
        const heldNow = btn.getAttribute('aria-pressed') === 'true';
        const isRecentPointerTap =
          (Boolean(pe.pointerType) || me.detail > 0) &&
          (heldNow || livePerfNow() - lastPointerUpAt < 500);
        if (isRecentPointerTap) return;
        void audio.unlock();
        touchPulseMask |= def.bit;
      });
    }
    touchPad.append(btn);
  }

  // Action row directly beneath the field, separated from gameplay settings
  const controls = document.createElement('div');
  controls.className = 'row compact-controls';
  const settings = document.createElement('div');
  settings.className = 'row compact-settings';

  const modeBtn = document.createElement('button');
  modeBtn.type = 'button';
  const syncModeBtn = () => {
    modeBtn.textContent = `look: ${visualMode}`;
  };
  syncModeBtn();
  modeBtn.addEventListener('click', () => {
    modeTouched = true;
    const idx = COMPACT_VISUAL_MODES.indexOf(visualMode);
    visualMode = COMPACT_VISUAL_MODES[(idx + 1) % COMPACT_VISUAL_MODES.length]!;
    writeCompactPrefs({ mode: visualMode });
    releaseAtlas(atlas);
    currentDpr = readDevicePixelRatio();
    atlas = buildTileAtlas(visualMode, currentDpr);
    syncModeBtn();
    canvas.focus();
  });

  const onMotionChange = (e: MediaQueryListEvent) => {
    if (unmounted || modeTouched) return;
    const nextMode: CompactVisualMode = e.matches ? 'calm' : DEFAULT_VISUAL_MODE;
    if (nextMode === visualMode) return;
    visualMode = nextMode;
    releaseAtlas(atlas);
    currentDpr = readDevicePixelRatio();
    atlas = buildTileAtlas(visualMode, currentDpr);
    syncModeBtn();
  };
  if (motionMq && typeof motionMq.addEventListener === 'function') {
    motionMq.addEventListener('change', onMotionChange);
  }

  const onPointerChange = (e: MediaQueryListEvent) => {
    if (unmounted) return;
    isCoarse = e.matches;
    syncTouchPad();
  };
  if (pointerMq && typeof pointerMq.addEventListener === 'function') {
    pointerMq.addEventListener('change', onPointerChange);
  }

  const soundBtn = document.createElement('button');
  soundBtn.type = 'button';
  const syncSoundBtn = () => {
    syncMuteButton(soundBtn, audio.isMuted());
  };
  syncSoundBtn();
  soundBtn.addEventListener('click', () => {
    const nextMuted = !audio.isMuted();
    audio.setMuted(nextMuted);
    if (!nextMuted && !isCurtainUp()) {
      void audio.unlock();
    }
    writeCompactPrefs({ muted: nextMuted ? 'on' : 'off' });
    syncSoundBtn();
    canvas.focus();
  });

  const volControl = volumeSlider(audio.getVolume(), (next) => {
    audio.setVolume(next);
    writeCompactPrefs({ volume: next });
  });

  const musicSelect = document.createElement('select');
  musicSelect.setAttribute('aria-label', 'music');
  for (const m of COMPACT_MUSIC_MODES) {
    const o = document.createElement('option');
    o.value = m;
    o.textContent = `music: ${m}`;
    musicSelect.append(o);
  }
  musicSelect.value = audio.getMusicMode();
  musicSelect.addEventListener('change', () => {
    const chosen = isCompactMusicMode(musicSelect.value)
      ? musicSelect.value
      : DEFAULT_COMPACT_MUSIC;
    audio.setMusicMode(chosen);
    writeCompactPrefs({ music: chosen });
    canvas.focus();
  });

  const dasSelect = document.createElement('select');
  dasSelect.setAttribute('aria-label', 'shift feel');
  for (const preset of COMPACT_DAS_PRESETS) {
    const o = document.createElement('option');
    o.value = preset;
    o.textContent = `shift: ${preset}`;
    dasSelect.append(o);
  }
  dasSelect.value = dasPreset;
  dasSelect.addEventListener('change', () => {
    dasPreset = isCompactDasPreset(dasSelect.value) ? dasSelect.value : 'epoch';
    sim.dasOverride = dasTicksForPreset(dasPreset);
    writeCompactPrefs({ das: dasPreset });
    canvas.focus();
  });

  const dropSelect = document.createElement('select');
  dropSelect.setAttribute('aria-label', 'drop feel');
  for (const dm of COMPACT_DROP_MODES) {
    const o = document.createElement('option');
    o.value = dm;
    o.textContent = `drop: ${dm}`;
    dropSelect.append(o);
  }
  dropSelect.value = dropMode;
  dropSelect.addEventListener('change', () => {
    dropMode = isCompactDropMode(dropSelect.value) ? dropSelect.value : 'firm';
    writeCompactPrefs({ drop: dropMode });
    canvas.focus();
  });

  const pauseBtn = document.createElement('button');
  pauseBtn.type = 'button';
  pauseBtn.textContent = 'Pause';

  const backBtn = document.createElement('button');
  backBtn.type = 'button';
  backBtn.textContent = 'Back to the cabinets';

  controls.append(pauseBtn);
  settings.append(modeBtn, soundBtn, volControl.group, musicSelect, dasSelect, dropSelect);

  const hint = document.createElement('p');
  hint.className = 'muted prose';
  hint.id = 'compact-hint';
  hint.textContent =
    'Left, right, a, or d moves; down or s drops softly; space drops; up or x turns clockwise, z or control turns counter-clockwise, shift or v flips; c or enter compacts; p or escape pauses.';
  canvas.setAttribute('aria-describedby', hint.id);

  // End-of-run zero-digit diegetic summary card (hidden until sim.phase === 'over')
  const endCard = document.createElement('div');
  endCard.className = 'column block compact-end-card';
  endCard.hidden = true;

  wrap.append(
    fieldBox,
    touchPad,
    controls,
    settings,
    statusWord,
    hint,
    liveStatus,
    endCard,
    backBtn,
  );
  root.append(wrap);

  if (opts.startAudio) {
    void audio.unlock();
  }

  const compactChromeAllowance = (): number => {
    const docRoot = document.documentElement;
    if (typeof getComputedStyle !== 'function') return 11 * 16;
    const style = getComputedStyle(docRoot);
    const rootPx = Number.parseFloat(style.fontSize) || 16;
    const raw = style.getPropertyValue('--field-chrome').trim();
    const rem = /^(\d*\.?\d+)rem$/.exec(raw);
    if (rem) return Number.parseFloat(rem[1]!) * rootPx;
    const px = /^(\d*\.?\d+)px$/.exec(raw);
    if (px) return Number.parseFloat(px[1]!);
    return 11 * rootPx;
  };

  const syncCanvasResolution = () => {
    const dpr = readDevicePixelRatio();
    if (dpr !== currentDpr) {
      currentDpr = dpr;
      releaseAtlas(atlas);
      atlas = buildTileAtlas(visualMode, currentDpr);
    }
    const targetW = Math.round(COMPACT_CANVAS_W * currentDpr);
    const targetH = Math.round(COMPACT_CANVAS_H * currentDpr);
    if (canvas.width !== targetW) canvas.width = targetW;
    if (canvas.height !== targetH) canvas.height = targetH;
  };

  const layoutField = () => {
    syncCanvasResolution();
    const maxW = wrap.clientWidth || COMPACT_CANVAS_W;
    const maxH = Math.max(0, window.innerHeight - compactChromeAllowance());
    const s = Math.min(Math.floor(maxW / COMPACT_CANVAS_W), Math.floor(maxH / COMPACT_CANVAS_H));
    if (s >= 1) {
      canvas.style.width = `${COMPACT_CANVAS_W * s}px`;
      canvas.style.height = `${COMPACT_CANVAS_H * s}px`;
    } else {
      canvas.style.removeProperty('width');
      canvas.style.removeProperty('height');
    }
  };
  window.addEventListener('resize', layoutField);
  layoutField();

  canvas.focus();

  // Anti-pause-scum curtain & 1.5s non-numeric resume countdown state
  let paused = false;
  let resumeRemainingMs = 0;
  let pendingShiftFlip = false;

  function isCurtainUp(): boolean {
    return (paused || resumeRemainingMs > 0) && sim.phase !== 'over';
  }

  function enterPause(): void {
    if (sim.phase === 'over' || paused) return;
    paused = true;
    resumeRemainingMs = 0;
    keyMask = 0;
    pendingShiftFlip = false;
    clearTouchInputs();
    pauseBtn.textContent = 'Resume';
    liveStatus.textContent = `${words.paused}, press resume, p, or escape`;
    audio.pause();
  }

  function beginResume(): void {
    if (!paused || sim.phase === 'over') return;
    paused = false;
    resumeRemainingMs = RESUME_COUNTDOWN_MS;
    keyMask = 0;
    clearTouchInputs();
    pauseBtn.textContent = 'Pause';
    liveStatus.textContent = words.resuming;
    void audio.resumeFromUser();
    canvas.focus();
  }

  pauseBtn.addEventListener('click', () => {
    if (paused) beginResume();
    else enterPause();
  });

  // Keyboard mapping -> Uint8 input mask
  function bitForKey(e: KeyboardEvent): number {
    switch (e.key) {
      case 'ArrowLeft':
      case 'a':
      case 'A':
        return INPUT_LEFT;
      case 'ArrowRight':
      case 'd':
      case 'D':
        return INPUT_RIGHT;
      case 'ArrowDown':
      case 's':
      case 'S':
        return INPUT_SOFT_DROP;
      case ' ':
        return INPUT_HARD_DROP;
      case 'ArrowUp':
      case 'x':
      case 'X':
        return INPUT_ROTATE_CW;
      case 'z':
      case 'Z':
      case 'Control':
        return INPUT_ROTATE_CCW;
      case 'v':
      case 'V':
        return INPUT_ROTATE_180;
      case 'c':
      case 'C':
      case 'Enter':
        return INPUT_COMPACT;
      default:
        return 0;
    }
  }

  const onKeyDown = (e: KeyboardEvent) => {
    if ((e.ctrlKey && e.key !== 'Control') || e.metaKey || e.altKey) {
      pendingShiftFlip = false;
      return;
    }
    if (sim.phase === 'over') {
      pendingShiftFlip = false;
      return;
    }

    const activeEl = document.activeElement;
    const isPauseToggle = e.key === 'Escape' || e.key === 'p' || e.key === 'P';
    if (
      activeEl &&
      (activeEl.tagName === 'SELECT' ||
        activeEl.tagName === 'INPUT' ||
        (activeEl.tagName === 'BUTTON' &&
          activeEl !== canvas &&
          !(activeEl === pauseBtn && isPauseToggle)))
    ) {
      pendingShiftFlip = false;
      return;
    }

    if (e.key === 'Shift') {
      if (!e.repeat && !isCurtainUp() && activeEl !== pauseBtn) {
        pendingShiftFlip = true;
      }
      return;
    }
    pendingShiftFlip = false;

    if (isPauseToggle) {
      e.preventDefault();
      if (e.repeat) return;
      if (paused) beginResume();
      else if (resumeRemainingMs === 0) enterPause();
      return;
    }

    if (activeEl === pauseBtn) return;

    const bit = bitForKey(e);
    if (bit !== 0) {
      e.preventDefault();
      void audio.unlock();
      if (!isCurtainUp()) {
        keyMask |= bit;
      }
    }
  };

  const onKeyUp = (e: KeyboardEvent) => {
    if (e.key === 'Shift') {
      if (pendingShiftFlip) {
        pendingShiftFlip = false;
        if (!isCurtainUp() && sim.phase !== 'over') {
          void audio.unlock();
          touchPulseMask |= INPUT_ROTATE_180;
        }
      }
      return;
    }
    const bit = bitForKey(e);
    if (bit !== 0) {
      keyMask &= ~bit;
    }
  };

  const onWindowBlur = () => {
    enterPause();
  };

  const onVisibilityChange = () => {
    if (document.visibilityState === 'hidden') {
      enterPause();
    }
  };

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onWindowBlur);
  document.addEventListener('visibilitychange', onVisibilityChange);

  // Glenn Fiedler rational integer accumulator (accumScaled += clampedDeltaMs * 60; 1000 per step)
  let accumScaled = 0;
  let clockPerfMs = 0;
  let chainFlashTicks = 0;
  let lastChainDisplayed = 0;
  let endCardRendered = false;

  function populateEndCard(): void {
    if (endCardRendered) return;
    endCardRendered = true;
    keyMask = 0;
    pendingShiftFlip = false;
    clearTouchInputs();
    finishedReplay = recorder.finish(sim);
    touchPad.hidden = true;
    pauseBtn.disabled = true;
    endCard.hidden = false;
    endCard.replaceChildren();

    const endTitle = document.createElement('h2');
    endTitle.textContent =
      sim.topOutCause === 'anchor_loss'
        ? words.endedAnchorLoss
        : sim.topOutCause === 'drift'
          ? words.endedDrift
          : words.endedOverflow;

    const epochWord = patterns.epochs.epochs[sim.epochIndex]!.name;
    const tierWord = tierMetaOf(sim.tier, patterns).name;
    const anchorWords = sim.anchors
      .map((a) => (a.hp === 2 ? 'intact' : a.hp === 1 ? 'cracked' : 'shattered'))
      .join(' · ');

    const metaLine = document.createElement('p');
    metaLine.className = 'muted';
    metaLine.textContent = `${words.epoch} ${epochWord} · difficulty ${tierWord} · ${words.anchors} ${anchorWords}`;

    const codeLine = document.createElement('p');
    codeLine.className = 'shift-code compact-replay-code';
    codeLine.textContent = sim.code;

    const codeWhy = document.createElement('p');
    codeWhy.className = 'muted';
    codeWhy.textContent = 'Type these three words on the menu to replay the same window.';

    const actionRow = document.createElement('div');
    actionRow.className = 'row';

    const copyBtn = document.createElement('button');
    copyBtn.type = 'button';
    copyBtn.textContent = 'Copy replay code';
    bindCopyButton({
      button: copyBtn,
      getValue: () => sim.code,
      status: liveStatus,
      copiedText: 'Copied replay code',
      copiedStatus: 'copied replay code',
      unavailableText: 'Copy unavailable',
      unavailableStatus: 'clipboard unavailable; copy the three words above',
      isDead: () => unmounted,
    });

    const shareBtn = document.createElement('button');
    shareBtn.type = 'button';
    shareBtn.textContent = 'Share link';
    bindCopyButton({
      button: shareBtn,
      getValue: () => buildShareUrl('compact', sim.code),
      status: liveStatus,
      copiedText: 'Link copied',
      copiedStatus: 'copied replay link',
      unavailableText: 'Share unavailable',
      unavailableStatus: 'clipboard unavailable; copy the three words above',
      isDead: () => unmounted,
    });

    const liveMountOpts = (): MountCompactOptions => ({
      ...opts,
      mode: visualMode,
      das: dasPreset,
      drop: dropMode,
      muted: audio.isMuted(),
      volume: audio.getVolume(),
      music: audio.getMusicMode(),
      startAudio: true,
    });

    const againBtn = document.createElement('button');
    againBtn.type = 'button';
    againBtn.className = 'commit';
    againBtn.textContent = 'Replay same window';
    againBtn.addEventListener('click', () => {
      unmount();
      if (opts.onPlayAgain) {
        opts.onPlayAgain({ seed: sim.seed, tier: sim.tier });
      } else {
        const nextMount = mountCompact(root, {
          ...liveMountOpts(),
          seed: sim.seed,
          tier: sim.tier,
          code: sim.code,
        });
        opts.onRemount?.(nextMount);
      }
    });

    const freshBtn = document.createElement('button');
    freshBtn.type = 'button';
    freshBtn.textContent = 'Fresh window';
    freshBtn.addEventListener('click', () => {
      const nextSeed = normalizeCompactSeed(sim.seed + 1);
      writeCompactPrefs({ seed: '', lastSeed: nextSeed });
      unmount();
      if (opts.onPlayAgain) {
        opts.onPlayAgain({ seed: nextSeed, tier: sim.tier });
      } else {
        const nextOpts: MountCompactOptions = {
          ...liveMountOpts(),
          seed: nextSeed,
          tier: sim.tier,
        };
        delete nextOpts.code;
        const nextMount = mountCompact(root, nextOpts);
        opts.onRemount?.(nextMount);
      }
    });

    actionRow.append(againBtn, freshBtn, copyBtn, shareBtn);
    endCard.append(endTitle, metaLine, codeLine, codeWhy, actionRow);
    liveStatus.textContent = `${endTitle.textContent}. replay ${sim.code}`;
    againBtn.focus();
  }

  function livePerfNow(): number {
    return typeof performance !== 'undefined' && typeof performance.now === 'function'
      ? performance.now()
      : clockPerfMs;
  }

  function renderFrame(perfNowMs = livePerfNow()): void {
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      if (!canvasUnavailable) {
        canvasUnavailable = true;
        syncChromeStatus('display unavailable');
      }
      return;
    }
    if (canvasUnavailable) {
      canvasUnavailable = false;
      syncChromeStatus('');
    }

    ctx.save();
    ctx.setTransform?.(currentDpr, 0, 0, currentDpr, 0, 0);
    try {
      ctx.fillStyle = '#090b10';
      ctx.fillRect(0, 0, COMPACT_CANVAS_W, COMPACT_CANVAS_H);

      // Anti-pause-scum opaque phosphor curtain: masks BOTH the well AND all 3 previews completely!
      if (isCurtainUp()) {
        ctx.fillStyle = '#0d111a';
        ctx.fillRect(24, 24, COMPACT_CANVAS_W - 48, COMPACT_CANVAS_H - 48);
        ctx.strokeStyle = '#3b6e6c';
        ctx.lineWidth = 2;
        ctx.strokeRect(24, 24, COMPACT_CANVAS_W - 48, COMPACT_CANVAS_H - 48);

        // Subtle phosphor weave lines (phosphor visual mode only)
        if (visualMode === 'phosphor') {
          ctx.strokeStyle = 'rgba(108, 245, 232, 0.06)';
          ctx.lineWidth = 1;
          for (let y = 32; y < COMPACT_CANVAS_H - 32; y += 6) {
            ctx.beginPath();
            ctx.moveTo(28, y);
            ctx.lineTo(COMPACT_CANVAS_W - 28, y);
            ctx.stroke();
          }
        }

        const cx = COMPACT_CANVAS_W / 2;
        const cy = COMPACT_CANVAS_H / 2;
        ctx.fillStyle = '#a8fff7';
        ctx.font = '600 20px ui-monospace, monospace';
        ctx.textAlign = 'center';

        if (paused) {
          ctx.fillText(words.paused, cx, cy - 12);
          ctx.fillStyle = '#8b95a8';
          ctx.font = '14px system-ui, sans-serif';
          ctx.fillText('press resume, p, or escape to realign', cx, cy + 18);
        } else {
          // Non-numeric 1.5s masked countdown: 3 shrinking concentric phosphor rings / pips (ZERO digits!)
          ctx.fillText(words.resuming, cx, cy - 52);
          const litRings = resumeRemainingMs > 1000 ? 3 : resumeRemainingMs > 500 ? 2 : 1;
          for (let rIdx = 1; rIdx <= 3; rIdx++) {
            const activeRing = rIdx <= litRings;
            ctx.strokeStyle = activeRing ? '#6cf5e8' : 'rgba(108, 245, 232, 0.18)';
            ctx.lineWidth = activeRing ? 3 : 1;
            ctx.beginPath();
            ctx.arc(cx, cy + 8, rIdx * 14, 0, Math.PI * 2);
            ctx.stroke();
          }
        }
        ctx.textAlign = 'left';
        return;
      }

      const epoch = patterns.epochs.epochs[sim.epochIndex]!;
      const topOcc = highestOccupiedRow(sim.grid);
      const visHeight = TOTAL_ROWS - topOcc;

      // Off-beat 8th-note 2 px horizontal glitch-shear for Hazards (disabled in 'calm' reduced-motion mode!)
      const scanPhase = audio.getScanlineRowPhase(perfNowMs);
      const offBeatWindow = visualMode !== 'calm' && (Math.floor(scanPhase * 2) & 3) === 2 ? 2 : 0;

      // Well background
      ctx.fillStyle = '#0e121b';
      ctx.fillRect(WELL_X, WELL_Y, WELL_W, WELL_H);

      // Subtle column grid lines & Anchor column vertical rails [1, 4, 8]
      for (let c = 0; c <= COLS; c++) {
        ctx.strokeStyle = 'rgba(94, 108, 138, 0.14)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(WELL_X + c * CELL_PX, WELL_Y);
        ctx.lineTo(WELL_X + c * CELL_PX, WELL_Y + WELL_H);
        ctx.stroke();
      }
      for (const a of sim.anchors) {
        if (a.hp === 0) continue;
        ctx.fillStyle =
          a.quarantineLocks > 0 ? 'rgba(240, 113, 120, 0.09)' : 'rgba(108, 240, 178, 0.035)';
        ctx.fillRect(WELL_X + a.col * CELL_PX, WELL_Y, CELL_PX, WELL_H);
      }

      // 16th-note vertical phosphor scanline (1 row per 16th note across 16 visible rows)
      if (visualMode !== 'calm') {
        const scanY = WELL_Y + (scanPhase % 16) * CELL_PX;
        ctx.fillStyle =
          visualMode === 'phosphor' ? 'rgba(108, 245, 232, 0.08)' : 'rgba(108, 245, 232, 0.035)';
        ctx.fillRect(WELL_X, scanY, WELL_W, 3);
      }

      // Ceiling danger crosshair on spawn columns [3, 4, 5, 6] + rising danger escalation!
      for (const dc of patterns.physics.spawnDangerCols) {
        const cx = WELL_X + dc * CELL_PX + CELL_PX / 2;
        const cy = WELL_Y + 10;
        ctx.strokeStyle =
          visHeight >= 13 ? 'rgba(240, 113, 120, 0.85)' : 'rgba(154, 164, 188, 0.35)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(cx - 5, cy);
        ctx.lineTo(cx + 5, cy);
        ctx.moveTo(cx, cy - 5);
        ctx.lineTo(cx, cy + 5);
        ctx.stroke();
      }

      // Danger embers (>= 65% = 10+ rows), buzz border (>= 80% = 13+ rows), top clamps (>= 90% = 14+ rows)
      if (visHeight >= 10) {
        ctx.fillStyle = 'rgba(232, 160, 74, 0.16)';
        ctx.fillRect(WELL_X, WELL_Y, WELL_W, 6);
      }
      if (visHeight >= 13) {
        ctx.strokeStyle = 'rgba(240, 113, 120, 0.65)';
        ctx.lineWidth = 2;
        ctx.strokeRect(WELL_X - 2, WELL_Y - 2, WELL_W + 4, WELL_H + 4);
      }
      if (visHeight >= 14) {
        ctx.fillStyle = '#f07178';
        ctx.fillRect(WELL_X + 3 * CELL_PX, WELL_Y - 4, 4 * CELL_PX, 4);
      }

      // Draw settled visible grid rows (rows 4..19 -> visible 0..15)
      const primedRowFlags = new Uint8Array(16);
      for (let r = BUFFER_ROWS; r < TOTAL_ROWS; r++) {
        const vr = r - BUFFER_ROWS;
        const py = WELL_Y + vr * CELL_PX;
        for (let c = 0; c < COLS; c++) {
          const px = WELL_X + c * CELL_PX;
          // Draw shattered crater socket if floor Anchor is 0 HP and cell is empty
          const cell = sim.grid[r * COLS + c] ?? 0;
          if (r === FLOOR_ROW && cellKind(cell) === CellKind.EMPTY) {
            const deadAnchor = sim.anchors.find((a) => a.col === c && a.hp === 0);
            if (deadAnchor) {
              drawAtlasTile(ctx, atlas, 'anchor_shattered', px, py);
              continue;
            }
          }
          const tileKey = keyForGridCell(cell);
          if (!tileKey) continue;
          if (isCellPrimed(cell)) primedRowFlags[vr] = 1;
          const shear = tileKey === 'hazard' ? offBeatWindow : 0;
          drawAtlasTile(ctx, atlas, tileKey, px + shear, py);
        }
      }

      // Quarantine warning diamond ring over threatened live Anchors
      for (const a of sim.anchors) {
        if (a.hp > 0 && a.quarantineLocks > 0) {
          const ax = WELL_X + a.col * CELL_PX + CELL_PX / 2;
          const ay = WELL_Y + 15 * CELL_PX + CELL_PX / 2;
          ctx.strokeStyle = a.quarantineLocks === 1 ? '#ff6b72' : '#f2b84b';
          ctx.lineWidth = 2;
          ctx.strokeRect(ax - 11, ay - 11, 22, 22);
        }
      }

      // Primed chamber side-rail chevrons (`>>` left, `<<` right)
      ctx.fillStyle = '#f2b84b';
      ctx.font = 'bold 12px ui-monospace, monospace';
      for (let vr = 0; vr < 16; vr++) {
        if (primedRowFlags[vr]) {
          const ry = WELL_Y + vr * CELL_PX + 16;
          ctx.fillText('>>', WELL_X - 22, ry);
          ctx.fillText('<<', WELL_X + WELL_W + 6, ry);
        }
      }

      // Active falling piece + subtle ghost landing outline
      if (sim.active && sim.phase === 'active') {
        const act = sim.active;
        const cells = patterns.pieces.shapes[act.shape].rotations[act.rot];
        const ghostDist = dropDistance(sim.grid, patterns.pieces, act.shape, act.x, act.y, act.rot);
        const ghostY = act.y + ghostDist;

        // Ghost outline
        if (ghostDist > 0) {
          ctx.strokeStyle =
            act.pieceClass === 'HAZARD' ? 'rgba(240, 113, 120, 0.4)' : 'rgba(108, 245, 232, 0.28)';
          ctx.lineWidth = 1.5;
          for (const [dx, dy] of cells) {
            const gr = ghostY + dy;
            const gc = act.x + dx;
            if (gr >= BUFFER_ROWS && gr < TOTAL_ROWS && gc >= 0 && gc < COLS) {
              ctx.strokeRect(
                WELL_X + gc * CELL_PX + 3,
                WELL_Y + (gr - BUFFER_ROWS) * CELL_PX + 3,
                CELL_PX - 6,
                CELL_PX - 6,
              );
            }
          }
        }

        // Active piece (interpolated smoothly by integer subY / 65536 on renderer side only!)
        const subOffsetPx = visualMode === 'calm' ? 0 : (act.subY / 65536) * CELL_PX;
        const tKey = keyForPieceClass(act.pieceClass);
        const shear = act.pieceClass === 'HAZARD' ? offBeatWindow : 0;
        for (const [dx, dy] of cells) {
          const r = act.y + dy;
          const c = act.x + dx;
          if (r >= BUFFER_ROWS && r < TOTAL_ROWS && c >= 0 && c < COLS) {
            const px = WELL_X + c * CELL_PX + shear;
            const py = Math.min(
              WELL_Y + 15 * CELL_PX,
              WELL_Y + (r - BUFFER_ROWS) * CELL_PX + (ghostDist > 0 ? subOffsetPx : 0),
            );
            drawAtlasTile(ctx, atlas, tKey, px, py);
          }
        }
      }

      // Well outer bezel + clockwise 1-px Epoch progress filament (white at 99% gate!)
      ctx.strokeStyle = '#5c6784';
      ctx.lineWidth = 1;
      ctx.strokeRect(WELL_X - 1, WELL_Y - 1, WELL_W + 2, WELL_H + 2);

      const progressRatio = Math.min(1, sim.epochPoints / Math.max(1, epoch.pointsNeeded));
      const perim = (WELL_W + 6) * 2 + (WELL_H + 6) * 2;
      let remainingLen = perim * progressRatio;
      ctx.strokeStyle = sim.epochGateReached ? '#ffffff' : '#6cf5e8';
      ctx.lineWidth = sim.epochGateReached ? 2 : 1.5;
      ctx.beginPath();
      const bx = WELL_X - 3;
      const by = WELL_Y - 3;
      const bw = WELL_W + 6;
      const bh = WELL_H + 6;
      ctx.moveTo(bx, by);
      // Top edge
      const seg1 = Math.min(bw, remainingLen);
      ctx.lineTo(bx + seg1, by);
      remainingLen -= seg1;
      // Right edge
      if (remainingLen > 0) {
        const seg2 = Math.min(bh, remainingLen);
        ctx.lineTo(bx + bw, by + seg2);
        remainingLen -= seg2;
      }
      // Bottom edge
      if (remainingLen > 0) {
        const seg3 = Math.min(bw, remainingLen);
        ctx.lineTo(bx + bw - seg3, by + bh);
        remainingLen -= seg3;
      }
      // Left edge
      if (remainingLen > 0) {
        const seg4 = Math.min(bh, remainingLen);
        ctx.lineTo(bx, by + bh - seg4);
      }
      ctx.stroke();

      // Top-of-well Puyo radix surge glyphs (Slab=6, Bar=3, Dot=1 — zero digits!)
      const surge = surgeRadixGlyphs(sim, patterns);
      let gx = WELL_X;
      const gy = WELL_Y - 22;
      ctx.fillStyle = surge.imminent ? '#f07178' : '#9aa4bc';
      for (let i = 0; i < surge.slabs; i++) {
        ctx.fillRect(gx, gy, 18, 10);
        gx += 22;
      }
      for (let i = 0; i < surge.bars; i++) {
        ctx.fillRect(gx, gy + 2, 12, 6);
        gx += 16;
      }
      for (let i = 0; i < surge.dots; i++) {
        ctx.beginPath();
        ctx.arc(gx + 3, gy + 5, 3, 0, Math.PI * 2);
        ctx.fill();
        gx += 10;
      }

      // Left panel: Cabinet title, current Epoch word, Primed indicator, and Chain harmonic bars
      ctx.fillStyle = '#e6edf7';
      ctx.font = '700 18px ui-monospace, monospace';
      ctx.fillText(patterns.cabinet.name, HUD_LEFT_X, WELL_Y + 18);

      ctx.fillStyle = '#8b95a8';
      ctx.font = '12px ui-monospace, monospace';
      ctx.fillText(words.epoch, HUD_LEFT_X, WELL_Y + 52);
      ctx.fillStyle = sim.epochGateReached ? '#ffffff' : '#6cf5e8';
      ctx.font = '600 15px ui-monospace, monospace';
      ctx.fillText(epoch.name, HUD_LEFT_X, WELL_Y + 70);

      if (sim.primed.chamberCount > 0) {
        ctx.fillStyle = '#f2b84b';
        ctx.font = '600 13px ui-monospace, monospace';
        ctx.fillText(words.primed, HUD_LEFT_X, WELL_Y + 106);
      }

      // Chain 1..4+ non-numeric harmonic bars
      if (chainFlashTicks > 0 && lastChainDisplayed > 0) {
        ctx.fillStyle = '#8b95a8';
        ctx.font = '12px ui-monospace, monospace';
        ctx.fillText(words.chain, HUD_LEFT_X, WELL_Y + 144);
        const bars = Math.min(4, lastChainDisplayed);
        for (let b = 0; b < 4; b++) {
          ctx.fillStyle =
            b < bars ? (bars >= 4 ? '#ffffff' : bars >= 2 ? '#f4b958' : '#6cf5e8') : '#1e2433';
          ctx.fillRect(HUD_LEFT_X + b * 22, WELL_Y + 152, 18, 8);
        }
      }

      // Right panel: NEXT (100% scale, Hazards unmasked) + NEXT+1 & NEXT+2 (65% scale, Hazards masked!)
      const previews = getPreviewWindow(sim);
      const pxBase = WELL_X + WELL_W + COLUMN_GAP;
      ctx.fillStyle = '#8b95a8';
      ctx.font = '12px ui-monospace, monospace';
      ctx.fillText(words.next, pxBase, WELL_Y + 12);

      const previewGap = 20;
      let nextBoxY = WELL_Y + 24;
      previews.forEach((p, idx) => {
        const scale = idx === 0 ? 1 : 0.65;
        const boxW = 108 * scale;
        const boxH = 76 * scale;
        const boxY = nextBoxY;
        nextBoxY += boxH + previewGap;
        ctx.save();
        ctx.globalAlpha = 1;
        ctx.strokeStyle = idx === 0 && p.visibleClass === 'HAZARD' ? '#f07178' : '#5c6784';
        ctx.lineWidth = 1;
        ctx.strokeRect(pxBase, boxY, boxW, boxH);

        const pCells = patterns.pieces.shapes[p.shape].rotations[0];
        let minDx = Infinity;
        let maxDx = -Infinity;
        let minDy = Infinity;
        let maxDy = -Infinity;
        for (const [dx, dy] of pCells) {
          if (dx < minDx) minDx = dx;
          if (dx > maxDx) maxDx = dx;
          if (dy < minDy) minDy = dy;
          if (dy > maxDy) maxDy = dy;
        }
        const pieceW = (maxDx - minDx + 1) * CELL_PX * scale;
        const pieceH = (maxDy - minDy + 1) * CELL_PX * scale;
        const pKey = keyForPieceClass(p.visibleClass);
        const shear = idx === 0 && p.visibleClass === 'HAZARD' ? offBeatWindow : 0;
        const offsetX = pxBase + (boxW - pieceW) / 2 - minDx * CELL_PX * scale;
        const offsetY = boxY + (boxH - pieceH) / 2 - minDy * CELL_PX * scale;
        ctx.globalAlpha = idx === 0 ? 1 : 0.65;
        for (const [dx, dy] of pCells) {
          drawAtlasTile(
            ctx,
            atlas,
            pKey,
            offsetX + dx * CELL_PX * scale + shear,
            offsetY + dy * CELL_PX * scale,
            scale,
          );
        }
        ctx.restore();
      });

      // Anchor integrity pips on right panel (diegetic octagons, zero digits!)
      ctx.fillStyle = '#8b95a8';
      ctx.font = '12px ui-monospace, monospace';
      ctx.fillText(words.anchors, pxBase, WELL_Y + 312);
      sim.anchors.forEach((a, idx) => {
        const aKey: AtlasTileKey =
          a.hp === 2 ? 'anchor_intact' : a.hp === 1 ? 'anchor_cracked' : 'anchor_shattered';
        drawAtlasTile(ctx, atlas, aKey, pxBase + 9 + idx * 34, WELL_Y + 326, 0.9);
      });
    } finally {
      ctx.restore();
    }
  }

  let wasQuarantined = sim.anchors.some((a) => a.hp > 0 && a.quarantineLocks > 0);
  let wasSurgeImminent = surgeRadixGlyphs(sim, patterns).imminent;

  function eventPriority(ev: SimEvent): { prio: number; text: string } | null {
    switch (ev.kind) {
      case 'anchor_shattered':
        return { prio: 10, text: 'anchor shattered' };
      case 'anchor_damaged':
        return { prio: 9, text: 'anchor cracked' };
      case 'anchor_repaired':
        return { prio: 8, text: 'anchor repaired' };
      case 'quarantine_start':
        return { prio: 7, text: `anchor ${words.quarantine}` };
      case 'epoch_advance':
        return { prio: 6, text: `${words.epoch} ${ev.name}` };
      case 'epoch_gate':
        return { prio: 4, text: 'epoch gate reached' };
      case 'line_clear':
        return {
          prio: 3,
          text: ev.chain > 1 ? `${words.chain} cascade` : 'row collapse',
        };
      case 'compact':
        return ev.mintedSlag > 0 ? { prio: 2, text: `${words.drift} slag minted` } : null;
      case 'chamber_primed':
        return { prio: 1, text: words.primed };
      case 'compact_whiff':
        return { prio: 0, text: 'no chamber primed' };
      default:
        return null;
    }
  }

  function advanceBy(deltaMs: number, perfNowMs?: number): void {
    const safeDelta = Number.isFinite(deltaMs) ? deltaMs : 0;
    const clamped = Math.min(100, Math.max(0, safeDelta));
    clockPerfMs += clamped;

    if (paused) {
      renderFrame(perfNowMs);
      return;
    }

    if (resumeRemainingMs > 0) {
      resumeRemainingMs = Math.max(0, resumeRemainingMs - clamped);
      if (resumeRemainingMs === 0) {
        liveStatus.textContent = 'window active';
      }
      renderFrame(perfNowMs);
      return;
    }

    const isLive = () => sim.phase !== 'over';
    if (isLive()) {
      let bestText: string | null = null;
      let bestPrio = -1;
      const noteCandidate = (cand: { prio: number; text: string } | null): void => {
        if (cand && cand.prio > bestPrio) {
          bestPrio = cand.prio;
          bestText = cand.text;
        }
      };
      accumScaled += Math.round(clamped * 60);
      while (accumScaled >= 1000 && isLive()) {
        accumScaled -= 1000;
        let combined = (keyMask | computeTouchMask() | touchPulseMask) & 0xff;
        touchPulseMask = 0;
        // Sonic drop option converts soft-drop into instant non-locking surface drop
        if (dropMode === 'sonic' && (combined & INPUT_SOFT_DROP) !== 0 && sim.active) {
          const d = dropDistance(
            sim.grid,
            patterns.pieces,
            sim.active.shape,
            sim.active.x,
            sim.active.y,
            sim.active.rot,
          );
          if (d > 0) sim.active.y += d;
          combined &= ~INPUT_SOFT_DROP;
        }
        recorder.recordTick(combined);
        stepSim(sim, combined, patterns);

        for (const ev of sim.events) {
          if (ev.kind === 'line_clear') {
            lastChainDisplayed = ev.chain;
            chainFlashTicks = 90;
          }
          noteCandidate(eventPriority(ev));
        }
        const quarantinedNow = sim.anchors.some((a) => a.hp > 0 && a.quarantineLocks > 0);
        if (quarantinedNow && !wasQuarantined) {
          noteCandidate({ prio: 7, text: `anchor ${words.quarantine}` });
        }
        wasQuarantined = quarantinedNow;

        const surgeImminentNow = surgeRadixGlyphs(sim, patterns).imminent;
        if (surgeImminentNow && !wasSurgeImminent) {
          noteCandidate({ prio: 5, text: `noise ${words.surge} imminent` });
        }
        wasSurgeImminent = surgeImminentNow;

        if (chainFlashTicks > 0) chainFlashTicks -= 1;

        audio.syncSimState(sim);
        audio.emitEvents(sim.events);
      }

      if (!isLive()) {
        populateEndCard();
      } else if (bestText !== null && liveStatus.textContent !== bestText) {
        liveStatus.textContent = bestText;
      }
    }

    renderFrame(perfNowMs);
  }

  let rafId: number | null = null;
  let lastRafAt: number | null = null;

  const frameLoop = (now: number) => {
    if (unmounted) return;
    const finiteNow = Number.isFinite(now);
    const dt = !finiteNow ? 0 : lastRafAt === null ? 16.6667 : Math.max(0, now - lastRafAt);
    if (finiteNow) lastRafAt = now;
    advanceBy(dt, finiteNow ? now : undefined);
    if (!unmounted && typeof requestAnimationFrame === 'function') {
      rafId = requestAnimationFrame(frameLoop);
    }
  };

  renderFrame();
  if (typeof requestAnimationFrame === 'function') {
    rafId = requestAnimationFrame(frameLoop);
  }

  function unmount(): void {
    if (unmounted) return;
    unmounted = true;
    keyMask = 0;
    pendingShiftFlip = false;
    clearTouchInputs();
    if (rafId !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('keyup', onKeyUp);
    window.removeEventListener('blur', onWindowBlur);
    window.removeEventListener('resize', layoutField);
    document.removeEventListener('visibilitychange', onVisibilityChange);
    if (motionMq && typeof motionMq.removeEventListener === 'function') {
      motionMq.removeEventListener('change', onMotionChange);
    }
    if (pointerMq && typeof pointerMq.removeEventListener === 'function') {
      pointerMq.removeEventListener('change', onPointerChange);
    }
    releaseAtlas(atlas);
    atlas = null;
    root.classList.remove('playing');
    audio.dispose();
  }

  backBtn.addEventListener('click', () => {
    unmount();
    opts.onExit();
  });

  return {
    unmount,
    tick: (deltaMs: number) => {
      if (!unmounted) advanceBy(deltaMs);
    },
    pause: enterPause,
    beginResume,
    getState: () => sim,
    getReplay: () => finishedReplay ?? recorder.finish(sim),
    isCurtainUp,
    getResumeRemainingMs: () => resumeRemainingMs,
    getVisualMode: () => visualMode,
    audio,
  };
}

export function shapePreviewLabel(shape: PieceShapeId): string {
  return shape;
}
