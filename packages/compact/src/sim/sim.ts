// Zero-float 60 Hz deterministic simulation engine for COMPACT!.
// Intra-frame execution order:
//   1. Action / Compact Buffer (6f)
//   2. Rotation (with IRS on spawn)
//   3. Horizontal Shift (DAS/ARR/DCD, suppressed on spawn frame 0, preserved across ARE/clear)
//   4. Gravity (1/65536 G fixed-point sub-rows) & Soft/Hard Drop
//   5. Lock Check (30f->20f->16f->4f, 14 move-resets Signal / 7 move-resets Slabs)

import { DEFAULT_PATTERNS, tierMetaOf, type CompactPatterns } from '../patterns';
import {
  diagnoseCompactCode,
  encodeCompactCode,
  normalizeCompactSeed,
  parseCompactCode,
} from './code';
import {
  applyAnchorDamage,
  checkCompactUnquarantinedHazards,
  countBoardSlag,
  countUnframedNoise,
  executeCompaction,
  findCoupledHazardRow,
  maybeRepairCrackedAnchor,
  refreshPrimedState,
  resolveConductiveRows,
  settleAllColumns,
  syncQuarantineClearance,
  type LineClearOutcome,
} from './compaction';
import { xmur3HashString, xmur3Mix } from './rng';
import { BUFFER_ROWS, COLS, FLOOR_ROW, TOTAL_ROWS, canPlace, tryRotateActive } from './rotation';
import { applyDynamicFairnessGuards, fillQueue } from './scheduler';
import {
  CellKind,
  INPUT_COMPACT,
  INPUT_HARD_DROP,
  INPUT_LEFT,
  INPUT_RIGHT,
  INPUT_ROTATE_180,
  INPUT_ROTATE_CCW,
  INPUT_ROTATE_CW,
  INPUT_SOFT_DROP,
  cellKind,
  packCell,
  type ActivePiece,
  type AnchorState,
  type RotationIndex,
  type SimState,
  type Tier,
  type TopOutCause,
} from './types';

export interface CreateSimOptions {
  seed?: number;
  tier?: Tier;
  code?: string;
  dasOverride?: number | null;
  arrOverride?: number | null;
  patterns?: CompactPatterns;
}

export function computeStateHash(state: SimState): number {
  let h = xmur3Mix(state.stateHash, state.tick);
  h = xmur3Mix(h, state.rngState);
  h = xmur3Mix(h, state.piecesLocked);
  h = xmur3Mix(h, (state.epochIndex << 16) | state.epochPoints);
  h = xmur3Mix(h, (state.compactions << 8) | state.compactHeat);
  h = xmur3Mix(
    h,
    (state.anchors[0].hp << 8) |
      (state.anchors[1].hp << 4) |
      state.anchors[2].hp |
      (state.anchors[0].quarantineLocks << 12) |
      (state.anchors[1].quarantineLocks << 16) |
      (state.anchors[2].quarantineLocks << 20),
  );
  if (state.active) {
    h = xmur3Mix(
      h,
      ((state.active.x & 0xff) << 24) |
        ((state.active.y & 0xff) << 16) |
        ((state.active.rot & 3) << 12) |
        (state.active.lockTimer & 0xff),
    );
    h = xmur3Mix(h, state.active.subY);
  }
  for (let i = 0; i < 200; i += 2) {
    h = xmur3Mix(h, ((state.grid[i] ?? 0) << 16) | (state.grid[i + 1] ?? 0));
  }
  return h >>> 0;
}

function effectiveDasTicks(state: SimState, patterns: CompactPatterns): number {
  if (state.dasOverride !== null) {
    return Math.max(
      patterns.physics.dasMinTicks,
      Math.min(patterns.physics.dasMaxTicks, state.dasOverride),
    );
  }
  const epoch = patterns.epochs.epochs[state.epochIndex]!;
  if (epoch.gravitySub >= patterns.physics.rowSub) {
    return Math.min(epoch.dasTicks, patterns.physics.dasHighGTicks);
  }
  return epoch.dasTicks;
}

function effectiveArrTicks(state: SimState, patterns: CompactPatterns): number {
  if (state.arrOverride !== null) {
    return Math.max(0, Math.min(10, state.arrOverride));
  }
  return patterns.physics.arrTicks;
}

function updateDasChargeOnly(state: SimState, mask: number, patterns: CompactPatterns): void {
  const left = (mask & INPUT_LEFT) !== 0;
  const right = (mask & INPUT_RIGHT) !== 0;
  const dir: -1 | 0 | 1 = left && !right ? -1 : right && !left ? 1 : 0;
  const dasMax = effectiveDasTicks(state, patterns);
  if (dir === 0) {
    state.dasDir = 0;
    state.dasCharge = 0;
    state.arrCounter = 0;
  } else if (dir !== state.dasDir) {
    state.dasDir = dir;
    state.dasCharge = 1;
    state.arrCounter = 0;
  } else if (state.dasCharge < dasMax) {
    state.dasCharge += 1;
  }
}

function advanceEpochPoints(
  state: SimState,
  deltaPoints: number,
  canCrossGate: boolean,
  patterns: CompactPatterns,
): void {
  const epochs = patterns.epochs.epochs;
  const current = epochs[state.epochIndex]!;
  const gate = current.pointsNeeded - 1;
  const nextPts = state.epochPoints + deltaPoints;

  if (!canCrossGate) {
    if (nextPts >= gate) {
      state.epochPoints = gate;
      if (!state.epochGateReached && state.epochIndex + 1 < epochs.length) {
        state.epochGateReached = true;
        state.events.push({ kind: 'epoch_gate', epochIndex: state.epochIndex });
      }
    } else {
      state.epochPoints = nextPts;
    }
    return;
  }

  // Active clear or compaction crosses the 99% gate into the next Epoch!
  if (nextPts >= current.pointsNeeded && state.epochIndex + 1 < epochs.length) {
    state.epochPoints = nextPts - current.pointsNeeded;
    state.epochIndex += 1;
    state.epochGateReached = false;
    const entered = epochs[state.epochIndex]!;
    state.events.push({
      kind: 'epoch_advance',
      epochIndex: state.epochIndex,
      name: entered.name,
    });
  } else {
    state.epochPoints = Math.min(nextPts, current.pointsNeeded);
  }
}

function determineLockOutCause(state: SimState, patterns: CompactPatterns): TopOutCause {
  const slag = countBoardSlag(state.grid);
  return slag >= patterns.compaction.driftTopOutMinSlag ? 'drift' : 'overflow';
}

function spawnNextPiece(state: SimState, heldMask: number, patterns: CompactPatterns): boolean {
  applyDynamicFairnessGuards(state, patterns);
  const next = state.queue.shift()!;
  fillQueue(state, patterns, 6);

  const shapeDef = patterns.pieces.shapes[next.shape];
  const piece: ActivePiece = {
    shape: next.shape,
    pieceClass: next.pieceClass,
    x: shapeDef.spawnX,
    y: shapeDef.spawnY,
    subY: 0,
    rot: 0,
    internalRot: 0,
    subTag: next.subTag,
    lockTimer: 0,
    resetsUsed: 0,
    lowestY: shapeDef.spawnY,
    floorKickUsed: false,
  };

  // IRS (Initial Rotation System): held rotation pre-orients spawning piece.
  const cw = (heldMask & INPUT_ROTATE_CW) !== 0;
  const ccw = (heldMask & INPUT_ROTATE_CCW) !== 0;
  const flip = (heldMask & INPUT_ROTATE_180) !== 0;
  const irsDelta: 1 | -1 | 2 | 0 = flip ? 2 : cw && !ccw ? 1 : ccw && !cw ? -1 : 0;
  if (irsDelta !== 0) {
    const targetRot = ((irsDelta === -1 ? 3 : irsDelta) & 3) as RotationIndex;
    if (piece.shape === 'N2x2') {
      piece.rot = targetRot;
      piece.internalRot = targetRot;
    } else if (canPlace(state.grid, patterns.pieces, piece.shape, piece.x, piece.y, targetRot)) {
      piece.rot = targetRot;
    }
  }

  // Spawn overlap check (including cols 3..6 lock-out).
  if (!canPlace(state.grid, patterns.pieces, piece.shape, piece.x, piece.y, piece.rot)) {
    const cause = determineLockOutCause(state, patterns);
    state.phase = 'over';
    state.topOutCause = cause;
    state.active = null;
    state.events.push({ kind: 'top_out', cause });
    return false;
  }

  state.active = piece;
  state.phase = 'active';
  if (effectiveArrTicks(state, patterns) === 0) {
    state.dcdTimer = patterns.physics.dcdTicks;
  }

  const upcomingInNext = state.queue[0];
  state.events.push({
    kind: 'spawn',
    pieceClass: piece.pieceClass,
    shape: piece.shape,
    nextIsHazard: upcomingInNext?.pieceClass === 'HAZARD',
  });
  return true;
}

export function createSim(opts: CreateSimOptions = {}): SimState {
  if (opts === null || typeof opts !== 'object' || Array.isArray(opts)) {
    throw new RangeError('invalid compact options (expected plain object)');
  }
  const patterns = opts.patterns ?? DEFAULT_PATTERNS;
  if (
    opts.tier !== undefined &&
    (typeof opts.tier !== 'number' ||
      !Number.isInteger(opts.tier) ||
      opts.tier < 0 ||
      opts.tier > 3)
  ) {
    throw new RangeError(`invalid compact tier: ${String(opts.tier)} (expected integer 0..3)`);
  }
  if (opts.seed !== undefined && (typeof opts.seed !== 'number' || !Number.isFinite(opts.seed))) {
    throw new RangeError(`invalid compact seed: ${String(opts.seed)} (expected finite number)`);
  }
  let dasOverride: number | null = null;
  if (opts.dasOverride !== undefined && opts.dasOverride !== null) {
    if (typeof opts.dasOverride !== 'number' || !Number.isInteger(opts.dasOverride)) {
      throw new RangeError(
        `invalid compact dasOverride: ${String(opts.dasOverride)} (expected integer or null)`,
      );
    }
    dasOverride = Math.max(
      patterns.physics.dasMinTicks,
      Math.min(patterns.physics.dasMaxTicks, opts.dasOverride),
    );
  }
  let arrOverride: number | null = null;
  if (opts.arrOverride !== undefined && opts.arrOverride !== null) {
    if (typeof opts.arrOverride !== 'number' || !Number.isInteger(opts.arrOverride)) {
      throw new RangeError(
        `invalid compact arrOverride: ${String(opts.arrOverride)} (expected integer or null)`,
      );
    }
    arrOverride = Math.max(0, Math.min(10, opts.arrOverride));
  }
  const parsed = opts.code !== undefined ? parseCompactCode(opts.code, patterns.words) : null;
  if (opts.code !== undefined && parsed === null) {
    const reason = diagnoseCompactCode(opts.code, patterns.words);
    throw new Error(
      reason ? `invalid compact replay code: ${reason}` : 'invalid compact replay code',
    );
  }

  const tier: Tier = parsed ? parsed.tier : (opts.tier ?? 0);
  const seed = parsed ? parsed.seed : normalizeCompactSeed(opts.seed ?? 1);
  const code = encodeCompactCode(seed, tier, patterns.words);

  const initHash = xmur3Mix(xmur3HashString(`compact:${code}`), (seed << 2) | tier);
  const grid = new Uint16Array(200);
  const [c0, c1, c2] = patterns.physics.anchorCols;
  const anchors: [AnchorState, AnchorState, AnchorState] = [
    { col: c0, hp: 2, quarantineLocks: 0, quarantineRow: -1 },
    { col: c1, hp: 2, quarantineLocks: 0, quarantineRow: -1 },
    { col: c2, hp: 2, quarantineLocks: 0, quarantineRow: -1 },
  ];
  for (let i = 0; i < 3; i++) {
    const a = anchors[i as 0 | 1 | 2];
    grid[FLOOR_ROW * COLS + a.col] = packCell(CellKind.ANCHOR, 2, 0, false);
  }

  const startEpoch = tierMetaOf(tier, patterns).startEpoch;

  const state: SimState = {
    seed,
    tier,
    code,
    rngState: initHash || 0x9e3779b9,
    tick: 0,
    phase: 'active',
    topOutCause: null,
    grid,
    visitedBuf: new Uint8Array(200),
    bfsQueue: new Uint8Array(200),
    chamberBuf: new Uint8Array(200),
    anchors,
    active: null,
    queue: [],
    drawsTotal: 0,
    openingBag: [],
    signalBag: [],
    pacingBag: [],
    noiseSlabBag: [],
    trailingNoiseRun: 0,
    lastWasWideSlab: false,
    surgeProgress: 0,
    surgePending: false,
    prevMask: 0,
    dasDir: 0,
    dasCharge: 0,
    arrCounter: 0,
    dcdTimer: 0,
    dasOverride,
    arrOverride,
    compactBuffer: 0,
    clearTimer: 0,
    areTimer: 0,
    chain: 0,
    resumeActiveAfterClear: false,
    epochIndex: startEpoch,
    epochPoints: 0,
    epochGateReached: false,
    piecesLocked: 0,
    compactions: 0,
    compactHeat: 0,
    linesCleared: 0,
    maxChain: 0,
    totalSummaryT1: 0,
    totalSummaryT2: 0,
    totalSlagMinted: 0,
    hazardsSanitized: 0,
    primed: {
      chamberCount: 0,
      framedCells: 0,
      framedNoiseCells: 0,
      enclosedT1: 0,
      enclosedT2: 0,
      enclosedHazards: 0,
    },
    stateHash: initHash,
    events: [],
  };

  fillQueue(state, patterns, 6);
  spawnNextPiece(state, 0, patterns);
  state.stateHash = computeStateHash(state);
  return state;
}

export function cloneSim(src: SimState): SimState {
  return {
    ...src,
    grid: new Uint16Array(src.grid),
    visitedBuf: new Uint8Array(200),
    bfsQueue: new Uint8Array(200),
    chamberBuf: new Uint8Array(200),
    anchors: [{ ...src.anchors[0] }, { ...src.anchors[1] }, { ...src.anchors[2] }],
    active: src.active ? { ...src.active } : null,
    queue: src.queue.map((q) => ({ ...q })),
    openingBag: [...src.openingBag],
    signalBag: [...src.signalBag],
    pacingBag: [...src.pacingBag],
    noiseSlabBag: [...src.noiseSlabBag],
    primed: { ...src.primed },
    events: [],
  };
}

function maxMoveResetsFor(piece: ActivePiece, patterns: CompactPatterns): number {
  return piece.pieceClass === 'NOISE'
    ? patterns.physics.slabMoveResets
    : patterns.physics.signalMoveResets;
}

function subCellTagFor(piece: ActivePiece, cellIdx: number): number {
  if (piece.shape === 'N2x2') {
    return (piece.subTag + piece.internalRot + cellIdx) & 7;
  }
  return piece.subTag & 7;
}

function maybeUpdateStateHash(state: SimState, patterns: CompactPatterns): void {
  if (state.tick % patterns.physics.stateHashIntervalTicks === 0) {
    state.stateHash = computeStateHash(state);
  }
}

function beginLineClearPhase(
  state: SimState,
  clearOut: LineClearOutcome,
  deltaEpochPoints: number,
  resumeActive: boolean,
  patterns: CompactPatterns,
): void {
  state.chain = 1;
  if (state.chain > state.maxChain) state.maxChain = state.chain;
  state.linesCleared += clearOut.clearedRows;
  state.events.push({
    kind: 'line_clear',
    rows: clearOut.clearedRows,
    summaryWeight: clearOut.summaryWeight,
    vaporizedCells: clearOut.vaporizedCells,
    chain: 1,
  });
  advanceEpochPoints(state, deltaEpochPoints, true, patterns);
  syncQuarantineClearance(state);
  state.phase = 'clear';
  state.clearTimer = patterns.physics.lineSweepTicks;
  state.resumeActiveAfterClear = resumeActive;
}

function resolveActiveOverlapAfterSettle(state: SimState, patterns: CompactPatterns): boolean {
  const active = state.active;
  if (!active) return true;
  if (canPlace(state.grid, patterns.pieces, active.shape, active.x, active.y, active.rot)) {
    return true;
  }
  for (let ny = active.y - 1; ny >= 0; ny--) {
    if (canPlace(state.grid, patterns.pieces, active.shape, active.x, ny, active.rot)) {
      active.y = ny;
      active.subY = 0;
      active.lockTimer = 0;
      active.lowestY = ny;
      active.resetsUsed = 0;
      active.floorKickUsed = false;
      return true;
    }
  }
  const cause = determineLockOutCause(state, patterns);
  state.phase = 'over';
  state.topOutCause = cause;
  state.active = null;
  state.resumeActiveAfterClear = false;
  state.events.push({ kind: 'top_out', cause });
  return false;
}

function anchorHpSum(state: SimState): number {
  return state.anchors[0].hp + state.anchors[1].hp + state.anchors[2].hp;
}

function handlePostSettle(
  state: SimState,
  patterns: CompactPatterns,
  refreshIfNoClear: boolean,
): boolean {
  const clearOut = resolveConductiveRows(state, patterns);
  if (clearOut.clearedRows > 0) {
    beginLineClearPhase(
      state,
      clearOut,
      clearOut.clearedRows * patterns.epochs.rowPoints,
      state.active !== null,
      patterns,
    );
    return true;
  }
  if (refreshIfNoClear) {
    syncQuarantineClearance(state);
    refreshPrimedState(state, patterns);
  }
  resolveActiveOverlapAfterSettle(state, patterns);
  return state.phase === 'over';
}

function lockActivePiece(state: SimState, patterns: CompactPatterns): void {
  const piece = state.active;
  if (!piece) return;

  const cells = patterns.pieces.shapes[piece.shape].rotations[piece.rot];
  const targetKind =
    piece.pieceClass === 'NOISE'
      ? CellKind.NOISE
      : piece.pieceClass === 'HAZARD'
        ? CellKind.HAZARD
        : CellKind.SIGNAL;

  let allAboveVisible = true;
  let lowestStampedRow = 0;

  for (let i = 0; i < cells.length; i++) {
    const off = cells[i]!;
    const cx = piece.x + off[0];
    const cy = piece.y + off[1];
    if (cy >= BUFFER_ROWS) allAboveVisible = false;
    if (cy > lowestStampedRow) lowestStampedRow = cy;
    if (cx >= 0 && cx < COLS && cy >= 0 && cy < TOTAL_ROWS) {
      state.grid[cy * COLS + cx] = packCell(targetKind, subCellTagFor(piece, i), 0, false);
    }
  }

  state.active = null;
  state.piecesLocked += 1;
  if (state.compactHeat > 0) {
    state.compactHeat = Math.max(0, state.compactHeat - patterns.compaction.compactHeatCoolPerLock);
  }
  state.events.push({
    kind: 'lock',
    pieceClass: piece.pieceClass,
    shape: piece.shape,
    row: lowestStampedRow,
  });

  // Lock-out above visible skyline.
  if (allAboveVisible) {
    const cause = determineLockOutCause(state, patterns);
    state.phase = 'over';
    state.topOutCause = cause;
    state.events.push({ kind: 'top_out', cause });
    return;
  }

  // Track preexisting quarantines before checking line clears & countdown ticks.
  const hadQuarantine: [boolean, boolean, boolean] = [
    state.anchors[0].quarantineLocks > 0,
    state.anchors[1].quarantineLocks > 0,
    state.anchors[2].quarantineLocks > 0,
  ];

  // Check horizontal conductive row clears first!
  const clearOut = resolveConductiveRows(state, patterns);

  if (clearOut.clearedRows > 0) {
    beginLineClearPhase(
      state,
      clearOut,
      patterns.epochs.piecePoints + clearOut.clearedRows * patterns.epochs.rowPoints,
      false,
      patterns,
    );
    return;
  }

  advanceEpochPoints(state, patterns.epochs.piecePoints, false, patterns);

  // Process Anchor quarantine countdowns (2 piece locks after Hazard couples to live Anchor).
  let anchorSettled = false;
  for (let i = 0; i < 3; i++) {
    const aIdx = i as 0 | 1 | 2;
    const a = state.anchors[aIdx];
    if (a.hp === 0) {
      a.quarantineLocks = 0;
      a.quarantineRow = -1;
      continue;
    }
    const hRow = findCoupledHazardRow(state.grid, a.col);

    if (hRow < 0) {
      if (a.quarantineLocks > 0) {
        a.quarantineLocks = 0;
        a.quarantineRow = -1;
        state.events.push({ kind: 'quarantine_clear', col: a.col });
      }
      continue;
    }

    a.quarantineRow = hRow;
    if (hadQuarantine[aIdx]) {
      a.quarantineLocks -= 1;
      if (a.quarantineLocks <= 0) {
        state.grid[hRow * COLS + a.col] = 0;
        settleColumnFromLock(state, a.col);
        applyAnchorDamage(state, aIdx, patterns);
        anchorSettled = true;
        if (state.phase === 'over') return;
      }
    } else {
      a.quarantineLocks = patterns.physics.quarantineLocks;
      state.events.push({
        kind: 'quarantine_start',
        col: a.col,
        locks: a.quarantineLocks,
      });
    }
  }

  if (anchorSettled) {
    const anchorClear = resolveConductiveRows(state, patterns);
    if (anchorClear.clearedRows > 0) {
      beginLineClearPhase(
        state,
        anchorClear,
        anchorClear.clearedRows * patterns.epochs.rowPoints,
        false,
        patterns,
      );
      return;
    }
    syncQuarantineClearance(state);
  }

  refreshPrimedState(state, patterns);

  // Update surge counter (1 per lock + extra pressure when unframed Noise builds up).
  const epoch = patterns.epochs.epochs[state.epochIndex]!;
  const unframed = countUnframedNoise(state.grid);
  state.surgeProgress += unframed >= 8 ? 2 : 1;
  if (state.surgeProgress >= epoch.surgeEveryLocks) {
    state.surgeProgress = 0;
    if (!state.surgePending) {
      state.surgePending = true;
      state.events.push({ kind: 'surge_queued' });
    }
  }

  state.chain = 0;
  state.phase = 'are';
  state.areTimer = epoch.areTicks;
}

function settleColumnFromLock(state: SimState, col: number): void {
  let writeRow = FLOOR_ROW - 1;
  for (let r = FLOOR_ROW - 1; r >= 0; r--) {
    const idx = r * COLS + col;
    const cell = state.grid[idx] ?? 0;
    if (cellKind(cell) !== CellKind.EMPTY) {
      if (r !== writeRow) {
        state.grid[writeRow * COLS + col] = cell;
        state.grid[idx] = 0;
      }
      writeRow -= 1;
    }
  }
}

export function stepSim(
  state: SimState,
  rawMask: number,
  patterns: CompactPatterns = DEFAULT_PATTERNS,
): void {
  state.events = [];
  if (state.phase === 'over') return;

  stepLiveTick(state, rawMask, patterns);
  maybeUpdateStateHash(state, patterns);
}

function stepLiveTick(state: SimState, rawMask: number, patterns: CompactPatterns): void {
  const mask = rawMask & 0xff;
  const pressed = mask & ~state.prevMask & 0xff;
  state.prevMask = mask;
  state.tick += 1;

  // Compact input buffer (6f) updates across all live phases.
  if ((pressed & INPUT_COMPACT) !== 0) {
    state.compactBuffer = patterns.physics.compactBufferTicks;
  } else if (state.compactBuffer > 0) {
    state.compactBuffer -= 1;
  }

  // Phase: Line-clear / Step-cascade delay (DAS preserved!)
  if (state.phase === 'clear') {
    updateDasChargeOnly(state, mask, patterns);
    state.clearTimer -= 1;
    if (state.clearTimer <= 0) {
      settleAllColumns(state.grid);
      syncQuarantineClearance(state);
      const cascadeClear = resolveConductiveRows(state, patterns);
      if (cascadeClear.clearedRows > 0) {
        state.chain += 1;
        if (state.chain > state.maxChain) state.maxChain = state.chain;
        state.linesCleared += cascadeClear.clearedRows;
        state.events.push({
          kind: 'line_clear',
          rows: cascadeClear.clearedRows,
          summaryWeight: cascadeClear.summaryWeight,
          vaporizedCells: cascadeClear.vaporizedCells,
          chain: state.chain,
        });
        maybeRepairCrackedAnchor(state, patterns);
        advanceEpochPoints(
          state,
          cascadeClear.clearedRows * patterns.epochs.rowPoints,
          true,
          patterns,
        );
        syncQuarantineClearance(state);
        state.clearTimer =
          state.chain >= patterns.physics.cascadeFastChain
            ? patterns.physics.cascadeFastTicks
            : patterns.physics.cascadeStepTicks;
      } else {
        refreshPrimedState(state, patterns);
        state.chain = 0;
        if (state.resumeActiveAfterClear && state.active !== null) {
          if (resolveActiveOverlapAfterSettle(state, patterns)) {
            state.resumeActiveAfterClear = false;
            state.phase = 'active';
          }
        } else {
          state.resumeActiveAfterClear = false;
          state.phase = 'are';
          state.areTimer = patterns.epochs.epochs[state.epochIndex]!.areTicks;
        }
      }
    }
    return;
  }

  let spawnedThisTick = false;

  // Phase: Entry delay (ARE) — DAS preserved across ARE; spawn occurs when areTimer expires.
  if (state.phase === 'are') {
    updateDasChargeOnly(state, mask, patterns);
    state.areTimer -= 1;
    if (state.areTimer > 0) {
      return;
    }
    if (!spawnNextPiece(state, mask, patterns)) {
      return;
    }
    spawnedThisTick = true;
  }

  // Phase: Active piece execution
  // Step 1: Action / Compact Buffer (6f)
  const isOver = () => state.phase === 'over';
  if (state.compactBuffer > 0) {
    if (state.primed.chamberCount > 0) {
      state.compactBuffer = 0;
      const hpBefore = anchorHpSum(state);
      const collapsed = executeCompaction(state, patterns);
      if (isOver()) return;
      const fracturedDuringCompact = anchorHpSum(state) < hpBefore;
      if (collapsed) {
        advanceEpochPoints(state, patterns.epochs.compactPoints, true, patterns);
      }
      if (
        (collapsed || fracturedDuringCompact) &&
        handlePostSettle(state, patterns, !collapsed && fracturedDuringCompact)
      ) {
        return;
      }
    } else if ((pressed & INPUT_COMPACT) !== 0) {
      const fractured = checkCompactUnquarantinedHazards(state, patterns);
      if (fractured) {
        state.compactBuffer = 0;
        if (isOver()) return;
        if (handlePostSettle(state, patterns, true)) return;
      } else {
        state.events.push({ kind: 'compact_whiff' });
      }
    }
  }

  const active = state.active;
  if (!active) return;

  const isGrounded = () =>
    !canPlace(state.grid, patterns.pieces, active.shape, active.x, active.y + 1, active.rot);

  // Step 2: Rotation (skipped on spawn frame 0 because IRS already applied)
  if (!spawnedThisTick) {
    const rot180 = (pressed & INPUT_ROTATE_180) !== 0;
    const rotCW = (pressed & INPUT_ROTATE_CW) !== 0;
    const rotCCW = (pressed & INPUT_ROTATE_CCW) !== 0;
    const rotDelta: 1 | -1 | 2 | 0 = rot180 ? 2 : rotCW && !rotCCW ? 1 : rotCCW && !rotCW ? -1 : 0;
    if (rotDelta !== 0) {
      const groundedBefore = isGrounded();
      const res = tryRotateActive(state.grid, patterns.pieces, active, rotDelta);
      if (res.rotated) {
        state.events.push({
          kind: 'rotate',
          rot: active.rot,
          kicked: res.kicked,
          flip180: rotDelta === 2,
        });
        if (active.y > active.lowestY) {
          active.lowestY = active.y;
          active.lockTimer = 0;
          active.resetsUsed = 0;
          active.floorKickUsed = false;
        } else if (
          (groundedBefore || isGrounded()) &&
          active.resetsUsed < maxMoveResetsFor(active, patterns)
        ) {
          active.lockTimer = 0;
          active.resetsUsed += 1;
        }
      }
    }
  }

  // Step 3: Horizontal Shift (suppressed on spawn frame 0!)
  const left = (mask & INPUT_LEFT) !== 0;
  const right = (mask & INPUT_RIGHT) !== 0;
  const wantDir: -1 | 0 | 1 = left && !right ? -1 : right && !left ? 1 : 0;
  const dasMax = effectiveDasTicks(state, patterns);
  const arr = effectiveArrTicks(state, patterns);

  if (spawnedThisTick) {
    updateDasChargeOnly(state, mask, patterns);
  } else if (wantDir === 0) {
    state.dasDir = 0;
    state.dasCharge = 0;
    state.arrCounter = 0;
  } else {
    let stepsToMove = 0;
    if (wantDir !== state.dasDir) {
      state.dasDir = wantDir;
      state.dasCharge = 1;
      state.arrCounter = 0;
      stepsToMove = 1;
    } else if (state.dasCharge < dasMax) {
      state.dasCharge += 1;
      if (state.dasCharge >= dasMax) {
        if (arr === 0) {
          if (state.dcdTimer > 0) state.dcdTimer -= 1;
          else stepsToMove = COLS;
        } else {
          stepsToMove = 1;
          state.arrCounter = 0;
        }
      }
    } else if (arr === 0) {
      if (state.dcdTimer > 0) state.dcdTimer -= 1;
      else stepsToMove = COLS;
    } else {
      state.arrCounter += 1;
      if (state.arrCounter >= arr) {
        state.arrCounter = 0;
        stepsToMove = 1;
      }
    }

    if (stepsToMove > 0) {
      const groundedBefore = isGrounded();
      let movedAny = false;
      for (let s = 0; s < stepsToMove; s++) {
        if (
          canPlace(
            state.grid,
            patterns.pieces,
            active.shape,
            active.x + wantDir,
            active.y,
            active.rot,
          )
        ) {
          active.x += wantDir;
          movedAny = true;
        } else {
          break;
        }
      }
      if (movedAny) {
        state.events.push({ kind: 'move', dir: wantDir });
        if (
          (groundedBefore || isGrounded()) &&
          active.resetsUsed < maxMoveResetsFor(active, patterns)
        ) {
          active.lockTimer = 0;
          active.resetsUsed += 1;
        }
      }
    }
  }

  // Step 4: Gravity & Drop
  if ((pressed & INPUT_HARD_DROP) !== 0) {
    while (
      canPlace(state.grid, patterns.pieces, active.shape, active.x, active.y + 1, active.rot)
    ) {
      active.y += 1;
    }
    active.subY = 0;
    lockActivePiece(state, patterns);
    return;
  }

  const epoch = patterns.epochs.epochs[state.epochIndex]!;
  let gravSub = epoch.gravitySub;
  if ((mask & INPUT_SOFT_DROP) !== 0) {
    const shifted = Math.min(
      patterns.physics.maxGravitySub,
      gravSub << patterns.physics.softDropShift,
    );
    gravSub = Math.max(shifted, patterns.physics.softDropSubMin);
  }

  active.subY += gravSub;
  const rowSub = patterns.physics.rowSub;
  while (active.subY >= rowSub) {
    if (canPlace(state.grid, patterns.pieces, active.shape, active.x, active.y + 1, active.rot)) {
      active.y += 1;
      active.subY -= rowSub;
      if (active.y > active.lowestY) {
        active.lowestY = active.y;
        active.lockTimer = 0;
        active.resetsUsed = 0;
        active.floorKickUsed = false;
      }
    } else {
      active.subY = 0;
      break;
    }
  }

  // Step 5: Lock Check
  if (isGrounded()) {
    active.subY = 0;
    active.lockTimer += 1;
    if (active.lockTimer >= epoch.lockDelayTicks) {
      lockActivePiece(state, patterns);
    }
  } else {
    active.lockTimer = 0;
  }
}

/**
 * Decompose current surge progress into Puyo-style radix glyphs (Slab=6, Bar=3, Dot=1)
 * using pure integer subtraction (zero division).
 */
export function surgeRadixGlyphs(
  state: SimState,
  patterns: CompactPatterns = DEFAULT_PATTERNS,
): { slabs: number; bars: number; dots: number; imminent: boolean } {
  let rem = Math.min(patterns.compaction.surgeMaxRadix, state.surgeProgress);
  if (state.surgePending) rem = patterns.compaction.surgeMaxRadix;
  let slabs = 0;
  while (rem >= 6) {
    slabs += 1;
    rem -= 6;
  }
  let bars = 0;
  while (rem >= 3) {
    bars += 1;
    rem -= 3;
  }
  return { slabs, bars, dots: rem, imminent: state.surgePending };
}
