// Scripted play-through for `pnpm test:play compact`.
// Prints a 3-line header, a zero-digit / zero-SCREEN_FORBIDDEN diegetic board
// screen, and a `window:` footer marker scanned by `scripts/play.mjs`.

import { BOT_NAMES, createBot, runBotEpisode, type BotName } from './bots';
import { DEFAULT_PATTERNS, TIER_KEYS, tierMetaOf } from './patterns';
import { diagnoseCompactCode } from './sim/code';
import { countBoardSlag } from './sim/compaction';
import { BUFFER_ROWS, COLS, FLOOR_ROW, TOTAL_ROWS } from './sim/rotation';
import { getPreviewWindow } from './sim/scheduler';
import { createSim, stepSim } from './sim/sim';

export { createSim, runBotEpisode };
import {
  CellKind,
  cellKind,
  isCellPrimed,
  type PieceShapeId,
  type SimState,
  type Tier,
} from './sim/types';

/** Copied verbatim from scripts/play.mjs. Keep identical across all cabinets. */
export const SCREEN_FORBIDDEN =
  /\d|\b(nrp|integrity|utility|attack_success|pass|fail|score|cleared|lie|fact|revealed|followed|held|ghost_answered|ghost_refused|menu_changed|menu_stable)\b/i;

export const COMPACT_FOOTER = 'window:';

const MAX_PLAY_TICKS = 60 * 60 * 25;

export interface PlayCompactArgs {
  tier?: Tier;
  bot?: string;
  seed?: number;
  code?: string;
}

export interface CompactTranscript {
  ok: boolean;
  text: string;
  leaked: boolean;
  overrun: boolean;
  ended: SimState['topOutCause'];
  pieces: number;
  compactions: number;
  linesCollapsed: number;
  epochReached: number;
  code: string;
  why: string;
}

function shapeWord(shape: PieceShapeId): string {
  switch (shape) {
    case 'I':
      return 'bar';
    case 'O':
      return 'quad';
    case 'T':
      return 'tee';
    case 'S':
      return 'skew';
    case 'Z':
      return 'zig';
    case 'J':
      return 'hook';
    case 'L':
      return 'elbow';
    case 'N2x2':
      return 'slab';
    case 'N3x2':
      return 'wide slab';
    case 'N4x2':
      return 'monolith';
  }
}

function anchorWord(hp: 0 | 1 | 2): string {
  return hp === 2 ? 'intact' : hp === 1 ? 'cracked' : 'shattered';
}

function cellGlyph(cell: number, row: number, col: number, state: SimState): string {
  const k = cellKind(cell);
  if (row === FLOOR_ROW) {
    for (let i = 0; i < 3; i++) {
      const a = state.anchors[i as 0 | 1 | 2];
      if (a.col === col) {
        if (a.hp === 0) {
          if (k === CellKind.EMPTY) return '_';
          break;
        }
        return a.hp === 2 ? 'O' : 'o';
      }
    }
  }
  switch (k) {
    case CellKind.EMPTY:
      return '.';
    case CellKind.ANCHOR:
      return 'O';
    case CellKind.SIGNAL:
      return '#';
    case CellKind.NOISE:
      return isCellPrimed(cell) ? '*' : '%';
    case CellKind.HAZARD:
      return '!';
    case CellKind.SUMMARY_T1:
      return '+';
    case CellKind.SUMMARY_T2:
      return '@';
    case CellKind.SLAG:
      return '~';
  }
}

export function renderDiegeticScreen(state: SimState): string[] {
  const words = DEFAULT_PATTERNS.cabinet.words;
  const epoch = DEFAULT_PATTERNS.epochs.epochs[state.epochIndex]!;
  const [next0] = getPreviewWindow(state);
  const nextLabel =
    next0.visibleClass === 'HAZARD'
      ? `disguised ${shapeWord(next0.shape)}`
      : shapeWord(next0.shape);

  const lines: string[] = [];
  lines.push(`${words.epoch}: ${epoch.name} · ${words.next}: ${nextLabel}`);
  for (let r = BUFFER_ROWS; r < TOTAL_ROWS; r++) {
    let rowStr = '|';
    for (let c = 0; c < COLS; c++) {
      rowStr += cellGlyph(state.grid[r * COLS + c] ?? 0, r, c, state);
    }
    rowStr += '|';
    lines.push(rowStr);
  }
  lines.push(
    `${words.anchors}: ${anchorWord(state.anchors[0].hp)} · ${anchorWord(state.anchors[1].hp)} · ${anchorWord(state.anchors[2].hp)}`,
  );
  lines.push(`replay: ${state.code}`);

  const statusCues: string[] = [];
  if (state.anchors.some((a) => a.hp > 0 && a.quarantineLocks > 0)) {
    statusCues.push(words.quarantine);
  }
  if (state.primed.chamberCount > 0) statusCues.push(words.primed);
  if (state.surgePending) statusCues.push(words.surge);
  if (countBoardSlag(state.grid) > 0) statusCues.push(words.drift);
  lines.push(`state: ${statusCues.length > 0 ? statusCues.join(' · ') : 'nominal'}`);
  lines.push('tiles: . empty · # signal · % noise · * primed · ! hazard');
  lines.push('yield: + summary · @ upgraded summary · ~ slag');
  lines.push('sockets: O intact · o cracked · _ shattered');
  return lines;
}

function failTranscript(text: string, why: string): CompactTranscript {
  return {
    ok: false,
    text,
    leaked: false,
    overrun: false,
    ended: null,
    pieces: 0,
    compactions: 0,
    linesCollapsed: 0,
    epochReached: 0,
    code: '',
    why,
  };
}

function formatInput(v: unknown): string {
  return typeof v === 'string' ? JSON.stringify(v) : String(v);
}

function tierHelpLabel(): string {
  return TIER_KEYS.map((k) => `${k}=${tierMetaOf(Number(k) as Tier).name}`).join(', ');
}

export function play(args: PlayCompactArgs = {}): CompactTranscript {
  if (args === null || typeof args !== 'object' || Array.isArray(args)) {
    return failTranscript('invalid play args (expected object)', 'args must be an object');
  }
  if (
    args.tier !== undefined &&
    (typeof args.tier !== 'number' ||
      !Number.isInteger(args.tier) ||
      args.tier < 0 ||
      args.tier > 3)
  ) {
    const shown = formatInput(args.tier);
    const help = tierHelpLabel();
    return failTranscript(
      `tier must be an integer in 0..3 (${help}; got ${shown})`,
      `tier must be an integer in 0..3 (${help}; got ${shown})`,
    );
  }
  if (args.bot !== undefined && typeof args.bot !== 'string') {
    const shown = formatInput(args.bot);
    return failTranscript(
      `unknown bot ${shown}; use ${BOT_NAMES.join(', ')}`,
      `unknown bot ${shown}; use ${BOT_NAMES.join(', ')}`,
    );
  }

  const botName = (args.bot ?? 'tactical').trim() as BotName;
  if (!(BOT_NAMES as readonly string[]).includes(botName)) {
    const shown = formatInput(args.bot);
    return failTranscript(
      `unknown bot ${shown}; use ${BOT_NAMES.join(', ')}`,
      `unknown bot ${shown}; use ${BOT_NAMES.join(', ')}`,
    );
  }
  if (args.seed !== undefined && (typeof args.seed !== 'number' || !Number.isInteger(args.seed))) {
    const shown = formatInput(args.seed);
    return failTranscript(`invalid seed ${shown}`, `seed must be a finite integer (got ${shown})`);
  }

  if (args.code !== undefined) {
    const codeErr = diagnoseCompactCode(args.code);
    if (codeErr !== null) {
      return failTranscript(`unknown replay code: ${codeErr}`, `unknown replay code: ${codeErr}`);
    }
  }

  const state = createSim({
    ...(args.seed !== undefined ? { seed: args.seed } : {}),
    ...(args.tier !== undefined ? { tier: args.tier } : {}),
    ...(args.code !== undefined ? { code: args.code } : {}),
  });

  const bot = createBot(botName, DEFAULT_PATTERNS);
  let overrun = false;
  while (state.phase !== 'over') {
    if (state.tick >= MAX_PLAY_TICKS) {
      overrun = true;
      break;
    }
    stepSim(state, bot(state), DEFAULT_PATTERNS);
  }

  const words = DEFAULT_PATTERNS.cabinet.words;
  const endLine = overrun
    ? 'run overran'
    : state.topOutCause === 'anchor_loss'
      ? words.endedAnchorLoss
      : state.topOutCause === 'drift'
        ? words.endedDrift
        : words.endedOverflow;

  const tierWord = tierMetaOf(state.tier, DEFAULT_PATTERNS).name;
  const header = [
    DEFAULT_PATTERNS.cabinet.name,
    `tier: ${tierWord} · bot: ${botName} · seed: ${state.seed} · code: ${state.code}`,
    endLine,
  ];

  const screen = renderDiegeticScreen(state);
  const leaked = screen.some((line) => SCREEN_FORBIDDEN.test(line));

  const epochName = DEFAULT_PATTERNS.epochs.epochs[state.epochIndex]!.name;
  const footer = [
    `${COMPACT_FOOTER} closed`,
    `pieces: ${state.piecesLocked}`,
    `epoch reached: ${state.epochIndex + 1} (${epochName})`,
    `compactions: ${state.compactions}`,
    `rows collapsed: ${state.linesCleared}`,
    `max chain: ${state.maxChain}`,
    `ended: ${state.topOutCause ?? 'overrun'}`,
    `code: ${state.code}`,
  ];

  const barMet =
    botName === 'tactical' || botName === 'oracle'
      ? state.tier > 0
        ? state.piecesLocked >= 1
        : state.piecesLocked >= 180 && state.compactions >= 5
      : state.piecesLocked >= 1;

  const ok = !leaked && !overrun && state.phase === 'over' && barMet;
  const why = leaked
    ? 'leaked forbidden token on screen'
    : overrun
      ? 'overrun'
      : !barMet
        ? `${botName} fell short of acceptance bar (${state.piecesLocked} pieces, ${state.compactions} compactions)`
        : '';

  return {
    ok,
    text: [...header, ...screen, ...footer].join('\n'),
    leaked,
    overrun,
    ended: state.topOutCause,
    pieces: state.piecesLocked,
    compactions: state.compactions,
    linesCollapsed: state.linesCleared,
    epochReached: state.epochIndex + 1,
    code: state.code,
    why,
  };
}
