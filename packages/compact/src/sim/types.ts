// Zero-float deterministic simulation types, cell bit-packing, and Uint8 input masks.

export type Tier = 0 | 1 | 2 | 3;

export const INPUT_LEFT = 1;
export const INPUT_RIGHT = 2;
export const INPUT_SOFT_DROP = 4;
export const INPUT_HARD_DROP = 8;
export const INPUT_ROTATE_CW = 16;
export const INPUT_ROTATE_CCW = 32;
export const INPUT_COMPACT = 64;
export const INPUT_ROTATE_180 = 128;

export const CellKind = {
  EMPTY: 0,
  ANCHOR: 1,
  SIGNAL: 2,
  NOISE: 3,
  HAZARD: 4,
  SUMMARY_T1: 5,
  SUMMARY_T2: 6,
  SLAG: 7,
} as const;

export type CellKindCode = (typeof CellKind)[keyof typeof CellKind];

export const CELL_KIND_MASK = 0x000f;
export const CELL_SUB_SHIFT = 4;
export const CELL_SUB_MASK = 0x0007;
export const CELL_META_SHIFT = 8;
export const CELL_META_MASK = 0x000f;
export const CELL_PRIMED_BIT = 0x1000;

export function packCell(kind: CellKindCode, sub = 0, meta = 0, primed = false): number {
  return (
    (kind & CELL_KIND_MASK) |
    ((sub & CELL_SUB_MASK) << CELL_SUB_SHIFT) |
    ((meta & CELL_META_MASK) << CELL_META_SHIFT) |
    (primed ? CELL_PRIMED_BIT : 0)
  );
}

export function cellKind(cell: number): CellKindCode {
  return (cell & CELL_KIND_MASK) as CellKindCode;
}

export function cellSub(cell: number): number {
  return (cell >>> CELL_SUB_SHIFT) & CELL_SUB_MASK;
}

export function cellMeta(cell: number): number {
  return (cell >>> CELL_META_SHIFT) & CELL_META_MASK;
}

export function isCellPrimed(cell: number): boolean {
  return (cell & CELL_PRIMED_BIT) !== 0;
}

export function isConductiveKind(kind: CellKindCode, isFloorRow = false): boolean {
  if (kind === CellKind.SIGNAL || kind === CellKind.SUMMARY_T1 || kind === CellKind.SUMMARY_T2) {
    return true;
  }
  return isFloorRow && kind === CellKind.ANCHOR;
}

export type SignalShapeId = 'I' | 'O' | 'T' | 'S' | 'Z' | 'J' | 'L';
export type SlabShapeId = 'N2x2' | 'N3x2' | 'N4x2';
export type PieceShapeId = SignalShapeId | SlabShapeId;

export type PieceClass = 'SIGNAL' | 'NOISE' | 'HAZARD';

export type RotationIndex = 0 | 1 | 2 | 3;

export interface QueuedPiece {
  shape: PieceShapeId;
  pieceClass: PieceClass;
  /** Sub-variant tag (0..6 for Signal palette/trim or Hazard corner notch 0..3). */
  subTag: number;
}

export interface PreviewView {
  shape: PieceShapeId;
  /** Masked as 'SIGNAL' in NEXT+1 and NEXT+2; unmasked as 'HAZARD' on entering NEXT. */
  visibleClass: PieceClass;
  subTag: number;
  masked: boolean;
}

export interface ActivePiece {
  shape: PieceShapeId;
  pieceClass: PieceClass;
  x: number;
  y: number;
  subY: number;
  rot: RotationIndex;
  /** Internal sub-cell tag rotation for 2x2 Noise slabs (0..3). */
  internalRot: RotationIndex;
  subTag: number;
  lockTimer: number;
  resetsUsed: number;
  lowestY: number;
  floorKickUsed: boolean;
}

export interface AnchorState {
  col: number;
  /** 2 = INTACT, 1 = CRACKED, 0 = SHATTERED */
  hp: 0 | 1 | 2;
  /** Remaining piece locks before an unneutralized Hazard in this Anchor rail fractures it. */
  quarantineLocks: number;
  /** Internal row (0..18) of the active quarantined Hazard in this Anchor's column, or -1. */
  quarantineRow: number;
}

export type SimPhase = 'active' | 'clear' | 'are' | 'over';

export type TopOutCause = 'overflow' | 'anchor_loss' | 'drift';

export type SimEvent =
  | { kind: 'spawn'; pieceClass: PieceClass; shape: PieceShapeId; nextIsHazard: boolean }
  | { kind: 'move'; dir: -1 | 1 }
  | { kind: 'rotate'; rot: RotationIndex; kicked: boolean; flip180: boolean }
  | { kind: 'lock'; pieceClass: PieceClass; shape: PieceShapeId; row: number }
  | { kind: 'chamber_primed'; count: number; totalCells: number }
  | {
      kind: 'compact';
      chambers: number;
      collapsedCells: number;
      mintedT1: number;
      mintedT2: number;
      mintedSlag: number;
      sanitizedHazards: number;
    }
  | { kind: 'compact_whiff' }
  | {
      kind: 'line_clear';
      rows: number;
      summaryWeight: number;
      vaporizedCells: number;
      chain: number;
    }
  | { kind: 'quarantine_start'; col: number; locks: number }
  | { kind: 'quarantine_clear'; col: number }
  | { kind: 'anchor_damaged'; col: number; hpAfter: 0 | 1 }
  | { kind: 'anchor_shattered'; col: number; clearedBlastCells: number }
  | { kind: 'anchor_repaired'; col: number; hpAfter: 2; chain: number }
  | { kind: 'epoch_gate'; epochIndex: number }
  | { kind: 'epoch_advance'; epochIndex: number; name: string }
  | { kind: 'surge_queued' }
  | { kind: 'top_out'; cause: TopOutCause };

export interface PrimedSummary {
  chamberCount: number;
  framedCells: number;
  framedNoiseCells: number;
  enclosedT1: number;
  enclosedT2: number;
  enclosedHazards: number;
}

export interface SimState {
  seed: number;
  tier: Tier;
  code: string;
  rngState: number;
  tick: number;
  phase: SimPhase;
  topOutCause: TopOutCause | null;

  /** 10 x 20 internal grid (rows 0..3 buffer, rows 4..19 visible). */
  grid: Uint16Array;
  /** Pre-allocated traversal scratch buffers (zero per-tick heap allocations). */
  visitedBuf: Uint8Array;
  bfsQueue: Uint8Array;
  chamberBuf: Uint8Array;

  anchors: [AnchorState, AnchorState, AnchorState];
  active: ActivePiece | null;
  queue: QueuedPiece[];

  /** Scheduler state */
  drawsTotal: number;
  openingBag: SignalShapeId[];
  signalBag: SignalShapeId[];
  pacingBag: PieceClass[];
  noiseSlabBag: SlabShapeId[];
  trailingNoiseRun: number;
  lastWasWideSlab: boolean;
  surgeProgress: number;
  surgePending: boolean;

  /** Input & frame timers */
  prevMask: number;
  dasDir: -1 | 0 | 1;
  dasCharge: number;
  arrCounter: number;
  dcdTimer: number;
  dasOverride: number | null;
  arrOverride: number | null;
  compactBuffer: number;
  clearTimer: number;
  areTimer: number;
  chain: number;
  /** True when a mid-air Compact triggered a clear and paused the active piece. */
  resumeActiveAfterClear: boolean;

  /** Epoch & telemetry counters */
  epochIndex: number;
  epochPoints: number;
  epochGateReached: boolean;
  piecesLocked: number;
  compactions: number;
  compactHeat: number;
  linesCleared: number;
  maxChain: number;
  totalSummaryT1: number;
  totalSummaryT2: number;
  totalSlagMinted: number;
  hazardsSanitized: number;

  /** Cached primed chamber summary for O(1) UI and bot reads */
  primed: PrimedSummary;

  /** Rolling 60-tick xmur3 state digest */
  stateHash: number;
  events: SimEvent[];
}

export interface ReplayFrame {
  deltaTicks: number;
  mask: number;
}

export interface ReplayData {
  code: string;
  dasOverride: number | null;
  arrOverride: number | null;
  totalTicks: number;
  finalStateHash: number;
  frames: ReplayFrame[];
}
