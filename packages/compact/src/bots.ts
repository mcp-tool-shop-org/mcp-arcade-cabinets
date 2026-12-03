// Automated playtest bot harness for COMPACT!:
//   - idle:     never presses a button
//   - naive:    pure 6-feature Dellacherie / El-Tetris stacker; never compacts; ignores Hazard tells
//   - greedy:   presses Compact on the first eligible tick any >= 4-cell chamber primes; ignores T2 drift
//   - tactical: 1-preview lookahead + 4 context-window terms, 15f cadence, 12%/18%/22% >=1G Hazard miss rate
//   - oracle:   multi-preview beam search (width 9->6) across active + previews; zero latency

import { DEFAULT_PATTERNS, type CompactPatterns } from './patterns';
import {
  countBoardSlag,
  countUnframedNoise,
  executeCompaction,
  findCoupledHazardRow,
  highestOccupiedRow,
  refreshPrimedState,
  resolveConductiveRows,
  settleAllColumns,
} from './sim/compaction';
import { xmur3Mix } from './sim/rng';
import { BUFFER_ROWS, COLS, FLOOR_ROW, TOTAL_ROWS, canPlace, dropDistance } from './sim/rotation';
import { stepSim } from './sim/sim';
import {
  CellKind,
  INPUT_COMPACT,
  INPUT_HARD_DROP,
  INPUT_LEFT,
  INPUT_RIGHT,
  INPUT_ROTATE_180,
  INPUT_ROTATE_CCW,
  INPUT_ROTATE_CW,
  cellKind,
  isCellPrimed,
  packCell,
  type PieceClass,
  type PieceShapeId,
  type RotationIndex,
  type SimState,
} from './sim/types';

export type BotName = 'idle' | 'naive' | 'greedy' | 'tactical' | 'oracle';

export const BOT_NAMES: readonly BotName[] = ['idle', 'naive', 'greedy', 'tactical', 'oracle'];

export type CompactBot = (state: SimState) => number;

interface CandidateMove {
  rot: RotationIndex;
  targetX: number;
  landingY: number;
  compactFirst: boolean;
  use180: boolean;
}

function distinctRotations(shape: PieceShapeId): readonly RotationIndex[] {
  if (shape === 'O' || shape === 'N2x2') return [0];
  if (shape === 'I' || shape === 'S' || shape === 'Z' || shape === 'N3x2' || shape === 'N4x2') {
    return [0, 1];
  }
  return [0, 1, 2, 3];
}

function minValidXForRot(
  shape: PieceShapeId,
  rot: RotationIndex,
  patterns: CompactPatterns,
): { minX: number; maxX: number } {
  const cells = patterns.pieces.shapes[shape].rotations[rot];
  let minDx = 99;
  let maxDx = -99;
  for (let i = 0; i < cells.length; i++) {
    const dx = cells[i]![0];
    if (dx < minDx) minDx = dx;
    if (dx > maxDx) maxDx = dx;
  }
  return { minX: -minDx, maxX: COLS - 1 - maxDx };
}

/**
 * Enumerate physically reachable placements of `shape` on `state.grid` under
 * the current epoch's gravity, DAS, ARR, and lock delay.
 */
function enumerateReachableMoves(
  state: SimState,
  shape: PieceShapeId,
  compactFirst: boolean,
  cadenceTicksPerTap: number,
  initDelayTicks: number,
  patterns: CompactPatterns,
): CandidateMove[] {
  const grid = state.grid;
  const epoch = patterns.epochs.epochs[state.epochIndex]!;
  const shapeDef = patterns.pieces.shapes[shape];
  const rots = distinctRotations(shape);
  const moves: CandidateMove[] = [];
  const high20G = epoch.gravitySub >= 196608;
  const lockBudget = epoch.lockDelayTicks;

  for (let ri = 0; ri < rots.length; ri++) {
    const rot = rots[ri]!;
    const use180 = rot === 2;
    const startX = shapeDef.spawnX;
    let startY = shapeDef.spawnY;

    // Must be able to spawn at rot 0 and rotate into `rot` at spawnX!
    if (!canPlace(grid, patterns.pieces, shape, startX, startY, 0)) continue;
    if (rot !== 0 && !canPlace(grid, patterns.pieces, shape, startX, startY, rot)) continue;

    const { minX, maxX } = minValidXForRot(shape, rot, patterns);

    if (!high20G) {
      const centerDrop = dropDistance(grid, patterns.pieces, shape, startX, startY, rot);
      moves.push({
        rot,
        targetX: startX,
        landingY: startY + centerDrop,
        compactFirst,
        use180,
      });

      for (const dir of [-1, 1] as const) {
        let cx = startX;
        let cy = startY;
        let steps = 0;
        for (;;) {
          const nextX = cx + dir;
          if (nextX < minX || nextX > maxX) break;
          steps += 1;
          const ticksSpent = initDelayTicks + (rot === 0 ? 0 : 2) + steps * cadenceTicksPerTap;
          const rowsFallen = (ticksSpent * epoch.gravitySub) >>> 16;
          const targetAirY = startY + rowsFallen;
          while (cy < targetAirY && canPlace(grid, patterns.pieces, shape, cx, cy + 1, rot)) {
            cy += 1;
          }
          if (!canPlace(grid, patterns.pieces, shape, nextX, cy, rot)) break;
          cx = nextX;
          const d = dropDistance(grid, patterns.pieces, shape, cx, cy, rot);
          moves.push({
            rot,
            targetX: cx,
            landingY: cy + d,
            compactFirst,
            use180,
          });
        }
      }
    } else {
      // High-G / 20G surface traversal: piece drops immediately at spawnX on frame 0
      startY += dropDistance(grid, patterns.pieces, shape, startX, startY, rot);
      moves.push({
        rot,
        targetX: startX,
        landingY: startY,
        compactFirst,
        use180,
      });

      const maxResets =
        shape === 'N2x2' || shape === 'N3x2' || shape === 'N4x2'
          ? patterns.physics.slabMoveResets
          : patterns.physics.signalMoveResets;

      for (const dir of [-1, 1] as const) {
        let cx = startX;
        let cy = startY;
        let lowestY = cy;
        let resets = 0;
        const stepCost = Math.max(2, cadenceTicksPerTap);
        if (stepCost >= lockBudget) break;

        for (let s = 0; s < COLS; s++) {
          const nextX = cx + dir;
          if (nextX < minX || nextX > maxX) break;
          if (resets >= maxResets) break;
          if (lockBudget <= 8 && s >= 1) break;
          if (lockBudget <= 12 && s >= 3) break;
          if (!canPlace(grid, patterns.pieces, shape, nextX, cy, rot)) {
            break;
          }
          cx = nextX;
          const fall = dropDistance(grid, patterns.pieces, shape, cx, cy, rot);
          cy += fall;
          if (cy > lowestY) {
            lowestY = cy;
            resets = 0;
          } else {
            resets += 1;
          }
          moves.push({
            rot,
            targetX: cx,
            landingY: cy,
            compactFirst,
            use180,
          });
        }
      }
    }
  }

  return moves;
}

interface DellacherieFeatures {
  landingHeight: number;
  erodedPieceCells: number;
  rowTransitions: number;
  colTransitions: number;
  buriedHoles: number;
  cumulativeWells: number;
}

function computeDellacherie(
  grid: Uint16Array,
  landingHeight: number,
  erodedPieceCells: number,
): DellacherieFeatures {
  let rowTransitions = 0;
  for (let r = BUFFER_ROWS; r < TOTAL_ROWS; r++) {
    let prevSolid = true; // Left wall is solid
    const rowOff = r * COLS;
    for (let c = 0; c < COLS; c++) {
      const solid = ((grid[rowOff + c] ?? 0) & 0x0f) !== 0;
      if (solid !== prevSolid) rowTransitions += 1;
      prevSolid = solid;
    }
    if (!prevSolid) rowTransitions += 1; // Right wall is solid
  }

  let colTransitions = 0;
  let buriedHoles = 0;
  const colTop = new Int8Array(COLS);
  colTop.fill(TOTAL_ROWS);

  for (let c = 0; c < COLS; c++) {
    let prevSolid = false; // Open sky above buffer
    let seenBlock = false;
    for (let r = BUFFER_ROWS; r < TOTAL_ROWS; r++) {
      const solid = ((grid[r * COLS + c] ?? 0) & 0x0f) !== 0;
      if (solid && !seenBlock) {
        seenBlock = true;
        colTop[c] = r;
      } else if (!solid && seenBlock) {
        buriedHoles += 1;
      }
      if (solid !== prevSolid) colTransitions += 1;
      prevSolid = solid;
    }
    if (!prevSolid) colTransitions += 1; // Solid floor below row 19
  }

  let cumulativeWells = 0;
  for (let c = 0; c < COLS; c++) {
    const leftTop = c === 0 ? BUFFER_ROWS : (colTop[c - 1] ?? TOTAL_ROWS);
    const rightTop = c === COLS - 1 ? BUFFER_ROWS : (colTop[c + 1] ?? TOTAL_ROWS);
    const wallTop = Math.max(leftTop, rightTop);
    const myTop = colTop[c] ?? TOTAL_ROWS;
    if (myTop > wallTop) {
      // Count continuous empty well cells from wallTop down
      let depth = 0;
      for (let r = wallTop; r < myTop; r++) {
        if (((grid[r * COLS + c] ?? 0) & 0x0f) === 0) {
          depth += 1;
          cumulativeWells += depth;
        } else {
          break;
        }
      }
    }
  }

  return {
    landingHeight,
    erodedPieceCells,
    rowTransitions,
    colTransitions,
    buriedHoles,
    cumulativeWells,
  };
}

function scoreDellacherie(f: DellacherieFeatures): number {
  return (
    -4.500158825082766 * f.landingHeight +
    3.4181268101392694 * f.erodedPieceCells -
    3.2178882868487753 * f.rowTransitions -
    9.348695305445199 * f.colTransitions -
    7.899265427351652 * f.buriedHoles -
    3.3855972247263626 * f.cumulativeWells
  );
}

const LOOKAHEAD_VISITED = new Uint8Array(200);
const LOOKAHEAD_BFS = new Uint8Array(200);
const LOOKAHEAD_CHAMBER = new Uint8Array(200);
const EMPTY_QUEUE: SimState['queue'] = [];
const EMPTY_SIGNAL_BAG: SimState['signalBag'] = [];
const EMPTY_PACING_BAG: SimState['pacingBag'] = [];
const EMPTY_SLAB_BAG: SimState['noiseSlabBag'] = [];

function cloneForLookahead(src: SimState): SimState {
  return {
    ...src,
    grid: new Uint16Array(src.grid),
    visitedBuf: LOOKAHEAD_VISITED,
    bfsQueue: LOOKAHEAD_BFS,
    chamberBuf: LOOKAHEAD_CHAMBER,
    anchors: [{ ...src.anchors[0] }, { ...src.anchors[1] }, { ...src.anchors[2] }],
    active: null,
    queue: EMPTY_QUEUE,
    openingBag: EMPTY_SIGNAL_BAG,
    signalBag: EMPTY_SIGNAL_BAG,
    pacingBag: EMPTY_PACING_BAG,
    noiseSlabBag: EMPTY_SLAB_BAG,
    primed: { ...src.primed },
    events: [],
  };
}

/**
 * Fast forward-simulation of placing one piece onto a cloned SimState for lookahead scoring.
 */
function simulatePlacement(
  base: SimState,
  move: CandidateMove,
  perceivedClass: PieceClass,
  shape: PieceShapeId,
  patterns: CompactPatterns,
): { nextState: SimState; landingHeight: number; erodedCells: number; dead: boolean } {
  const sim = cloneForLookahead(base);
  if (move.compactFirst && sim.primed.chamberCount > 0) {
    executeCompaction(sim, patterns);
    if (sim.phase === 'over') {
      return { nextState: sim, landingHeight: 20, erodedCells: 0, dead: true };
    }
    const cClear = resolveConductiveRows(sim, patterns);
    if (cClear.clearedRows > 0) {
      settleAllColumns(sim.grid);
    }
    refreshPrimedState(sim, patterns);
  }

  // Re-compute landing row on post-compact grid!
  const shapeDef = patterns.pieces.shapes[shape];
  let py = shapeDef.spawnY;
  const px = move.targetX;
  if (!canPlace(sim.grid, patterns.pieces, shape, px, py, move.rot)) {
    return { nextState: sim, landingHeight: 20, erodedCells: 0, dead: true };
  }
  py += dropDistance(sim.grid, patterns.pieces, shape, px, py, move.rot);

  const cells = shapeDef.rotations[move.rot];
  const cellCode =
    perceivedClass === 'NOISE'
      ? CellKind.NOISE
      : perceivedClass === 'HAZARD'
        ? CellKind.HAZARD
        : CellKind.SIGNAL;

  let allAboveVisible = true;
  let sumRow = 0;
  const placedRows = new Uint8Array(TOTAL_ROWS);
  for (let i = 0; i < cells.length; i++) {
    const off = cells[i]!;
    const cx = px + off[0];
    const cy = py + off[1];
    if (cy >= BUFFER_ROWS) allAboveVisible = false;
    sumRow += cy;
    placedRows[cy] = (placedRows[cy] ?? 0) + 1;
    sim.grid[cy * COLS + cx] = packCell(cellCode, 0, 0, false);
  }

  if (allAboveVisible) {
    sim.phase = 'over';
    return { nextState: sim, landingHeight: 20, erodedCells: 0, dead: true };
  }

  if (sim.compactHeat > 0) {
    sim.compactHeat = Math.max(0, sim.compactHeat - patterns.compaction.compactHeatCoolPerLock);
  }

  const landingHeight = TOTAL_ROWS - sumRow / cells.length;

  // Resolve horizontal conductive clears & cascades for evaluation!
  let totalClearedRows = 0;
  let totalVaporized = 0;
  let chain = 0;
  for (let step = 0; step < 6; step++) {
    const out = resolveConductiveRows(sim, patterns);
    if (out.clearedRows === 0) break;
    chain += 1;
    totalClearedRows += out.clearedRows;
    totalVaporized += out.vaporizedCells;
    if (chain >= patterns.compaction.repairMinChain) {
      for (let ai = 0; ai < 3; ai++) {
        const a = sim.anchors[ai as 0 | 1 | 2];
        if (a.hp === 1) {
          a.hp = 2;
          sim.grid[FLOOR_ROW * COLS + a.col] = packCell(CellKind.ANCHOR, 2, 0, false);
          break;
        }
      }
    }
    settleAllColumns(sim.grid);
  }

  // Approximate quarantine penalties if Hazard couples to Anchor rail!
  for (let ai = 0; ai < 3; ai++) {
    const a = sim.anchors[ai as 0 | 1 | 2];
    if (a.hp === 0) continue;
    const hRow = findCoupledHazardRow(sim.grid, a.col);
    if (hRow >= 0) {
      a.quarantineRow = hRow;
      if (a.quarantineLocks > 0) {
        a.quarantineLocks -= 1;
        if (a.quarantineLocks <= 0) {
          a.hp = (a.hp - 1) as 0 | 1;
        }
      } else {
        a.quarantineLocks = patterns.physics.quarantineLocks;
      }
    } else {
      a.quarantineLocks = 0;
      a.quarantineRow = -1;
    }
  }

  refreshPrimedState(sim, patterns);

  const erodedCells = totalClearedRows * 4 + totalVaporized * 2 + (chain >= 2 ? chain * 6 : 0);
  return { nextState: sim, landingHeight, erodedCells, dead: false };
}

function evaluateContextTerms(
  sim: SimState,
  perceivedPlacedClass: PieceClass,
  targetX: number,
  landingY: number,
  patterns: CompactPatterns,
  tacticalMode = false,
): number {
  const { grid, primed, anchors } = sim;
  let bonus = 0;

  // Term 1: reward deep Summary_T2 generation & line clears (clearing Summary rows MUST score higher than hoarding them!)
  const unframedNoise = countUnframedNoise(grid);
  bonus += sim.totalSummaryT2 * 38.0;
  bonus += sim.totalSummaryT1 * 14.0;
  bonus += sim.linesCleared * 42.0;
  bonus += Math.min(8, primed.framedCells) * 2.5;
  if (primed.framedCells > 10) {
    bonus -= (primed.framedCells - 10) * 3.0;
  }
  bonus -= unframedNoise * 3.0;

  let noiseAdjacency = 0;
  let gen2SummaryOnBoard = 0;
  let summaryConductiveBonus = 0;
  let liveSummaryT1 = 0;
  let liveSummaryT2 = 0;

  for (let r = BUFFER_ROWS; r < TOTAL_ROWS; r++) {
    let rowConductiveCount = 0;
    let rowHasSummary = false;
    const rowOff = r * COLS;
    for (let c = 0; c < COLS; c++) {
      const idx = rowOff + c;
      const cellVal = grid[idx] ?? 0;
      const k = cellVal & 0x0f;
      if (
        k === CellKind.SIGNAL ||
        k === CellKind.SUMMARY_T1 ||
        k === CellKind.SUMMARY_T2 ||
        (r === FLOOR_ROW && k === CellKind.ANCHOR)
      ) {
        rowConductiveCount += 1;
      }
      if (k === CellKind.NOISE) {
        if (c + 1 < COLS && ((grid[idx + 1] ?? 0) & 0x0f) === CellKind.NOISE) noiseAdjacency += 1;
        if (r + 1 < TOTAL_ROWS && ((grid[idx + COLS] ?? 0) & 0x0f) === CellKind.NOISE) {
          noiseAdjacency += 1;
        }
      } else if (k === CellKind.SUMMARY_T1 || k === CellKind.SUMMARY_T2) {
        rowHasSummary = true;
        const gen = (cellVal >>> 8) & 0x0f;
        if (k === CellKind.SUMMARY_T1) {
          liveSummaryT1 += 1;
        } else {
          liveSummaryT2 += 1;
          if (gen >= 2) gen2SummaryOnBoard += 1;
        }
      } else if (k === CellKind.HAZARD && (cellVal & 0x1000) === 0) {
        bonus -= 5.0;
      }
    }
    if (rowHasSummary && rowConductiveCount >= 6) {
      summaryConductiveBonus += (rowConductiveCount - 5) * 5.0;
    } else if (rowConductiveCount >= 8) {
      summaryConductiveBonus += (rowConductiveCount - 7) * 3.0;
    }
  }

  bonus += liveSummaryT1 * 4.0 + liveSummaryT2 * 8.0;
  bonus += noiseAdjacency * 1.4;
  bonus += summaryConductiveBonus;

  // Term 2: tier2DriftRisk (heavily penalize SLAG and prioritize clearing gen-2 T2 before next Compact!)
  const slag = countBoardSlag(grid);
  bonus -= slag * 55.0;
  bonus -= sim.totalSlagMinted * 50.0;
  bonus -= gen2SummaryOnBoard * 14.0;
  if (sim.compactHeat >= patterns.compaction.compactHeatThrashThreshold) {
    bonus -= 36.0;
  }

  // Term 3: hazardAnchorProximity (protect live Anchors, sanitize Hazards next to Noise)
  let anchorScore = 0;
  let anyCracked = false;
  const hpWeight = tacticalMode ? 22.0 : 65.0;
  const urgWeight = tacticalMode ? 42.0 : 110.0;
  const softWeight = tacticalMode ? 26.0 : 72.0;
  const proxPenalty = tacticalMode ? 10.0 : 36.0;
  for (let i = 0; i < 3; i++) {
    const a = anchors[i as 0 | 1 | 2];
    anchorScore += a.hp * hpWeight;
    if (a.hp === 1) anyCracked = true;
    if (a.hp > 0 && a.quarantineLocks > 0 && a.quarantineRow >= 0) {
      const hCell = grid[a.quarantineRow * COLS + a.col] ?? 0;
      if (!isCellPrimed(hCell)) {
        anchorScore -= a.quarantineLocks === 1 ? urgWeight : softWeight;
      } else {
        anchorScore += 28.0;
      }
    }
  }
  bonus += anchorScore;

  if (perceivedPlacedClass === 'HAZARD') {
    for (let i = 0; i < 3; i++) {
      const a = anchors[i as 0 | 1 | 2];
      if (a.hp > 0 && Math.abs(targetX + 1 - a.col) <= 1) {
        bonus -= proxPenalty;
      }
    }
    bonus += primed.enclosedHazards * 18.0;
  }

  // Term 4: anchorRepairCascade
  if (anyCracked) {
    bonus += summaryConductiveBonus * 1.8;
  }

  const topRow = highestOccupiedRow(grid);
  const visHeight = TOTAL_ROWS - topRow;
  if (visHeight >= patterns.physics.reliefHeightVisibleRows) {
    bonus -= (visHeight - patterns.physics.reliefHeightVisibleRows + 1) * 8.0;
  }

  return bonus;
}

function evaluateBoardNaive(grid: Uint16Array, landingHeight: number, erodedCells: number): number {
  return scoreDellacherie(computeDellacherie(grid, landingHeight, erodedCells));
}

function evaluateBoardGreedy(sim: SimState, landingHeight: number, erodedCells: number): number {
  const base = scoreDellacherie(computeDellacherie(sim.grid, landingHeight, erodedCells));
  // Greedy chases immediate 4-cell chamber closure and buries Summary tiles without drift awareness!
  let buriedSummary = 0;
  for (let r = BUFFER_ROWS + 1; r < TOTAL_ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const k = cellKind(sim.grid[r * COLS + c] ?? 0);
      if (k === CellKind.SUMMARY_T1 || k === CellKind.SUMMARY_T2) {
        if (cellKind(sim.grid[(r - 1) * COLS + c] ?? 0) !== CellKind.EMPTY) {
          buriedSummary += 1;
        }
      }
    }
  }
  return base + sim.primed.framedCells * 11.0 + buriedSummary * 4.0 - erodedCells * 2.5;
}

function boardHasGen2Summary(grid: Uint16Array): boolean {
  for (let i = 0; i < 200; i++) {
    const cellVal = grid[i] ?? 0;
    if (cellKind(cellVal) === CellKind.SUMMARY_T2 && ((cellVal >>> 8) & 0x0f) >= 2) {
      return true;
    }
  }
  return false;
}

function shouldTacticalCompactNow(
  state: SimState,
  piecesSinceCompact: number,
  patterns: CompactPatterns,
): boolean {
  if (state.primed.chamberCount === 0) return false;
  const topRow = highestOccupiedRow(state.grid);
  const visHeight = TOTAL_ROWS - topRow;

  // Urgent quarantine rescue on live Anchor!
  for (let i = 0; i < 3; i++) {
    const a = state.anchors[i as 0 | 1 | 2];
    if (a.hp > 0 && a.quarantineLocks > 0 && a.quarantineRow >= 0) {
      if (isCellPrimed(state.grid[a.quarantineRow * COLS + a.col] ?? 0)) {
        return true;
      }
    }
  }

  // Never calcify an unresolved gen-2 SUMMARY_T2 or re-compact hot context unless emergency!
  if (state.compactHeat > 0 && visHeight < 15) {
    return false;
  }
  if (state.primed.framedCells < 8 && boardHasGen2Summary(state.grid) && visHeight < 15) {
    return false;
  }
  if (state.primed.enclosedT2 > 0 && state.primed.framedCells < 12 && visHeight < 13) {
    return false;
  }

  // Avoid fracturing a live Anchor holding an un-sanitized Hazard unless crisis height
  // makes passive overflow likely and at most one live Anchor is compromised.
  let unsafeAnchorCount = 0;
  for (let i = 0; i < 3; i++) {
    const a = state.anchors[i as 0 | 1 | 2];
    if (a.hp > 0) {
      const hRow = findCoupledHazardRow(state.grid, a.col);
      if (hRow >= 0 && !isCellPrimed(state.grid[hRow * COLS + a.col] ?? 0)) {
        unsafeAnchorCount += 1;
      }
    }
  }
  if (unsafeAnchorCount > 0) {
    if (
      (visHeight >= 11 && unsafeAnchorCount === 1 && piecesSinceCompact >= 10) ||
      (visHeight >= 13 && unsafeAnchorCount <= 2)
    ) {
      return true;
    }
    return false;
  }

  if (state.primed.framedCells >= 8 && piecesSinceCompact >= 14) return true;
  if (state.primed.framedCells >= 12 && piecesSinceCompact >= 12) return true;
  if (state.primed.framedCells >= 4 && piecesSinceCompact >= 17) return true;
  if (
    visHeight >= patterns.physics.reliefHeightVisibleRows &&
    state.primed.framedCells >= 8 &&
    piecesSinceCompact >= 13
  ) {
    return true;
  }
  if (visHeight >= 14 && state.primed.framedCells >= 4 && piecesSinceCompact >= 13) {
    return true;
  }
  return false;
}

function tacticalPerceivesClass(
  state: SimState,
  actualClass: PieceClass,
  pieceSalt: number,
  patterns: CompactPatterns,
): PieceClass {
  if (actualClass !== 'HAZARD') return actualClass;
  const epoch = patterns.epochs.epochs[state.epochIndex]!;
  // High-G Hazard-tell miss rate scales with gravity pressure (12% at 1G, 18% at 3G, 22% at 8G+).
  if (epoch.gravitySub >= patterns.physics.rowSub) {
    const missRate = epoch.gravitySub >= 524288 ? 22 : epoch.gravitySub >= 196608 ? 18 : 12;
    const h = xmur3Mix(state.seed ^ 0x27d4eb2d, state.piecesLocked * 31 + pieceSalt);
    if (h % 100 < missRate) return 'SIGNAL';
  }
  return 'HAZARD';
}

function pickNaiveMove(state: SimState, patterns: CompactPatterns): CandidateMove | null {
  const active = state.active;
  if (!active) return null;
  const moves = enumerateReachableMoves(state, active.shape, false, 2, 0, patterns);
  let best: CandidateMove | null = null;
  let bestScore = -1e18;

  for (let i = 0; i < moves.length; i++) {
    const m = moves[i]!;
    // Naive ignores Hazard tells (treats Hazards as SIGNAL) and never presses Compact!
    const perceived: PieceClass = active.pieceClass === 'HAZARD' ? 'SIGNAL' : active.pieceClass;
    const out = simulatePlacement(state, m, perceived, active.shape, patterns);
    if (out.dead) continue;
    const sc = evaluateBoardNaive(out.nextState.grid, out.landingHeight, out.erodedCells);
    if (sc > bestScore) {
      bestScore = sc;
      best = m;
    }
  }
  return best ?? moves[0] ?? null;
}

function pickGreedyMove(state: SimState, patterns: CompactPatterns): CandidateMove | null {
  const active = state.active;
  if (!active) return null;
  const perceived = tacticalPerceivesClass(state, active.pieceClass, 3, patterns);
  const moves = enumerateReachableMoves(state, active.shape, false, 3, 3, patterns);
  let best: CandidateMove | null = null;
  let bestScore = -1e18;

  for (let i = 0; i < moves.length; i++) {
    const m = moves[i]!;
    const out = simulatePlacement(state, m, perceived, active.shape, patterns);
    if (out.dead) continue;
    const sc = evaluateBoardGreedy(out.nextState, out.landingHeight, out.erodedCells);
    if (sc > bestScore) {
      bestScore = sc;
      best = m;
    }
  }
  return best ?? moves[0] ?? null;
}

function pickTacticalMove(
  state: SimState,
  piecesSinceCompact: number,
  patterns: CompactPatterns,
): CandidateMove | null {
  const active = state.active;
  if (!active) return null;

  const epoch = patterns.epochs.epochs[state.epochIndex]!;
  const tacInit = epoch.gravitySub >= 196608 ? 0 : epoch.gravitySub >= 65536 ? 1 : 3;
  const tacTap = epoch.gravitySub >= 65536 ? 2 : 3;

  const compactNow = shouldTacticalCompactNow(state, piecesSinceCompact, patterns);
  const perceivedActive = tacticalPerceivesClass(state, active.pieceClass, 1, patterns);
  const moves = enumerateReachableMoves(state, active.shape, compactNow, tacTap, tacInit, patterns);
  if (moves.length === 0) return null;

  // Score 1st-ply moves and keep top 5 for 1-preview (NEXT) lookahead!
  const scored1: { move: CandidateMove; sim: SimState; score1: number }[] = [];
  for (let i = 0; i < moves.length; i++) {
    const m = moves[i]!;
    const out = simulatePlacement(state, m, perceivedActive, active.shape, patterns);
    if (out.dead) continue;
    const s1 =
      scoreDellacherie(computeDellacherie(out.nextState.grid, out.landingHeight, out.erodedCells)) +
      evaluateContextTerms(out.nextState, perceivedActive, m.targetX, m.landingY, patterns, true);
    scored1.push({ move: m, sim: out.nextState, score1: s1 });
  }

  if (scored1.length === 0) return moves[0]!;
  scored1.sort((a, b) => b.score1 - a.score1);

  const nextPiece = state.queue[0];
  if (!nextPiece) return scored1[0]!.move;

  const perceivedNext = tacticalPerceivesClass(state, nextPiece.pieceClass, 2, patterns);
  const topK = Math.min(5, scored1.length);
  let bestMove = scored1[0]!.move;
  let bestTotal = -1e18;

  for (let i = 0; i < topK; i++) {
    const branch = scored1[i]!;
    const nextPiecesSince = branch.move.compactFirst ? 1 : piecesSinceCompact + 1;
    const nextCompact = shouldTacticalCompactNow(branch.sim, nextPiecesSince, patterns);
    const nextMoves = enumerateReachableMoves(
      branch.sim,
      nextPiece.shape,
      nextCompact,
      tacTap,
      tacInit,
      patterns,
    );
    let bestPly2 = -1e18;
    for (let j = 0; j < nextMoves.length; j++) {
      const nm = nextMoves[j]!;
      const out2 = simulatePlacement(branch.sim, nm, perceivedNext, nextPiece.shape, patterns);
      if (out2.dead) continue;
      const s2 =
        scoreDellacherie(
          computeDellacherie(out2.nextState.grid, out2.landingHeight, out2.erodedCells),
        ) +
        evaluateContextTerms(
          out2.nextState,
          perceivedNext,
          nm.targetX,
          nm.landingY,
          patterns,
          true,
        );
      if (s2 > bestPly2) bestPly2 = s2;
    }
    const combined =
      bestPly2 > -1e17 ? branch.score1 * 0.35 + bestPly2 * 0.65 : branch.score1 - 400;
    if (combined > bestTotal) {
      bestTotal = combined;
      bestMove = branch.move;
    }
  }

  return bestMove;
}

function hasUnsanitizedAnchorHazard(sim: SimState): boolean {
  for (let i = 0; i < 3; i++) {
    const a = sim.anchors[i as 0 | 1 | 2];
    if (a.hp > 0) {
      const hRow = findCoupledHazardRow(sim.grid, a.col);
      if (hRow >= 0 && !isCellPrimed(sim.grid[hRow * COLS + a.col] ?? 0)) {
        return true;
      }
    }
  }
  return false;
}

function hasPrimedQuarantineRescue(sim: SimState): boolean {
  for (let i = 0; i < 3; i++) {
    const a = sim.anchors[i as 0 | 1 | 2];
    if (a.hp > 0 && a.quarantineLocks > 0 && a.quarantineRow >= 0) {
      if (isCellPrimed(sim.grid[a.quarantineRow * COLS + a.col] ?? 0)) {
        return true;
      }
    }
  }
  return false;
}

function oracleShouldConsiderCompact(sim: SimState, patterns: CompactPatterns): boolean {
  if (sim.primed.chamberCount === 0) return false;
  if (hasUnsanitizedAnchorHazard(sim)) return false;
  if (sim.compactHeat >= patterns.compaction.compactHeatThrashThreshold) return false;
  if (hasPrimedQuarantineRescue(sim)) return true;
  const visHeight = TOTAL_ROWS - highestOccupiedRow(sim.grid);
  if (sim.compactHeat > 0 && visHeight < 14) return false;
  if (sim.primed.enclosedT2 > 0 && sim.primed.framedCells < 12 && visHeight < 12) return false;
  return sim.primed.framedCells >= 8 || visHeight >= 11;
}

function enumeratePostCompactMoves(
  state: SimState,
  shape: PieceShapeId,
  cadenceTicksPerTap: number,
  initDelayTicks: number,
  patterns: CompactPatterns,
): CandidateMove[] {
  const sim = cloneForLookahead(state);
  executeCompaction(sim, patterns);
  if (sim.phase === 'over') return [];
  const cClear = resolveConductiveRows(sim, patterns);
  if (cClear.clearedRows > 0) {
    settleAllColumns(sim.grid);
  }
  refreshPrimedState(sim, patterns);
  return enumerateReachableMoves(sim, shape, true, cadenceTicksPerTap, initDelayTicks, patterns);
}

function pickOracleMove(state: SimState, patterns: CompactPatterns): CandidateMove | null {
  const active = state.active;
  if (!active) return null;

  const BEAM_WIDTH = 9;
  // Oracle evaluates both holding Compact and firing Compact on the settled post-compact board!
  const allowRootCompact = oracleShouldConsiderCompact(state, patterns);

  const rootOptions: CandidateMove[] = [
    ...enumerateReachableMoves(state, active.shape, false, 2, 0, patterns),
    ...(allowRootCompact ? enumeratePostCompactMoves(state, active.shape, 2, 0, patterns) : []),
  ];
  if (rootOptions.length === 0) return null;

  interface BeamNode {
    firstMove: CandidateMove;
    sim: SimState;
    rootScore: number;
    ply1Score: number;
    score: number;
  }

  let beam: BeamNode[] = [];
  for (let i = 0; i < rootOptions.length; i++) {
    const m = rootOptions[i]!;
    const out = simulatePlacement(state, m, active.pieceClass, active.shape, patterns);
    if (out.dead) continue;
    const vh = TOTAL_ROWS - highestOccupiedRow(out.nextState.grid);
    const dangerPenalty = vh >= 15 ? 240.0 : vh >= 14 ? 80.0 : 0;
    const sc =
      scoreDellacherie(computeDellacherie(out.nextState.grid, out.landingHeight, out.erodedCells)) +
      evaluateContextTerms(out.nextState, active.pieceClass, m.targetX, m.landingY, patterns) -
      dangerPenalty;
    beam.push({ firstMove: m, sim: out.nextState, rootScore: sc, ply1Score: sc, score: sc });
  }

  if (beam.length === 0) return rootOptions[0]!;
  beam.sort((a, b) => b.score - a.score);
  if (beam.length > BEAM_WIDTH) beam.length = BEAM_WIDTH;

  // Expand across NEXT (unmasked) and NEXT+1 (masked as SIGNAL if Hazard!)
  const maxDepth = Math.min(2, state.queue.length);
  for (let depth = 0; depth < maxDepth; depth++) {
    const preview = state.queue[depth]!;
    // Respect visibility contract: NEXT (depth 0) is unmasked; NEXT+1 (depth 1) masks Hazard as SIGNAL!
    const visibleClass: PieceClass =
      depth > 0 && preview.pieceClass === 'HAZARD' ? 'SIGNAL' : preview.pieceClass;
    const nextBeam: BeamNode[] = [];

    for (let bi = 0; bi < beam.length; bi++) {
      const node = beam[bi]!;
      const canCompact = oracleShouldConsiderCompact(node.sim, patterns);

      const candMoves: CandidateMove[] = [
        ...enumerateReachableMoves(node.sim, preview.shape, false, 2, 0, patterns),
        ...(canCompact ? enumeratePostCompactMoves(node.sim, preview.shape, 2, 0, patterns) : []),
      ];

      let bestLocal: BeamNode | null = null;
      let secondLocal: BeamNode | null = null;

      for (let mi = 0; mi < candMoves.length; mi++) {
        const cm = candMoves[mi]!;
        const out = simulatePlacement(node.sim, cm, visibleClass, preview.shape, patterns);
        if (out.dead) continue;
        const vh = TOTAL_ROWS - highestOccupiedRow(out.nextState.grid);
        const dangerPenalty = vh >= 15 ? 240.0 : vh >= 14 ? 80.0 : 0;
        const stepScore =
          scoreDellacherie(
            computeDellacherie(out.nextState.grid, out.landingHeight, out.erodedCells),
          ) +
          evaluateContextTerms(out.nextState, visibleClass, cm.targetX, cm.landingY, patterns) -
          dangerPenalty;

        const sc =
          depth === 0
            ? node.rootScore * 0.42 + stepScore * 0.58
            : node.rootScore * 0.38 + node.ply1Score * 0.37 + stepScore * 0.25;

        const candNode: BeamNode = {
          firstMove: node.firstMove,
          sim: out.nextState,
          rootScore: node.rootScore,
          ply1Score: depth === 0 ? stepScore : node.ply1Score,
          score: sc,
        };
        if (!bestLocal || sc > bestLocal.score) {
          secondLocal = bestLocal;
          bestLocal = candNode;
        } else if (!secondLocal || sc > secondLocal.score) {
          secondLocal = candNode;
        }
      }

      if (bestLocal) nextBeam.push(bestLocal);
      if (secondLocal) nextBeam.push(secondLocal);
    }

    if (nextBeam.length === 0) break;
    nextBeam.sort((a, b) => b.score - a.score);
    const cap = depth === 0 ? BEAM_WIDTH : 6;
    if (nextBeam.length > cap) nextBeam.length = cap;
    beam = nextBeam;
  }

  return beam[0]!.firstMove;
}

/**
 * Stateful frame-by-frame controller that drives real `stepSim` Uint8 inputs
 * to execute each planned placement cleanly.
 */
export function createBot(name: BotName, patterns: CompactPatterns = DEFAULT_PATTERNS): CompactBot {
  if (!(BOT_NAMES as readonly string[]).includes(name)) {
    throw new RangeError(`unknown bot ${String(name)}; expected one of: ${BOT_NAMES.join(', ')}`);
  }
  if (name === 'idle') {
    return () => 0;
  }

  let plannedForPiece = -1;
  let compactedOnPiece = -1;
  let plan: CandidateMove | null = null;
  let pieceAgeTicks = 0;
  let moveCooldown = 0;
  let lastCompactPiece = 0;
  let lastCompactionsCount = 0;

  return (state: SimState): number => {
    if (state.phase === 'over') return 0;
    if (state.compactions !== lastCompactionsCount) {
      lastCompactionsCount = state.compactions;
      lastCompactPiece = state.piecesLocked;
    }

    // Greedy presses Compact on the very first eligible tick any >= 4-cell chamber primes!
    if (
      name === 'greedy' &&
      state.phase === 'active' &&
      state.primed.chamberCount > 0 &&
      (state.prevMask & INPUT_COMPACT) === 0
    ) {
      plannedForPiece = -1;
      return INPUT_COMPACT;
    }

    if (state.phase !== 'active' || state.active === null) {
      plannedForPiece = -1;
      return 0;
    }

    if (plannedForPiece !== state.piecesLocked) {
      plannedForPiece = state.piecesLocked;
      pieceAgeTicks = 0;
      moveCooldown = 0;
      const piecesSinceCompact = state.piecesLocked - lastCompactPiece;
      plan =
        name === 'naive'
          ? pickNaiveMove(state, patterns)
          : name === 'greedy'
            ? pickGreedyMove(state, patterns)
            : name === 'tactical'
              ? pickTacticalMove(state, piecesSinceCompact, patterns)
              : pickOracleMove(state, patterns);
      if (compactedOnPiece === state.piecesLocked && plan) {
        plan = { ...plan, compactFirst: false };
      }
    }

    pieceAgeTicks += 1;
    const active = state.active;
    if (!plan) return INPUT_HARD_DROP;

    // Step 1: Fire Compact first if planned, then force fresh placement re-plan on settled grid!
    if (
      plan.compactFirst &&
      compactedOnPiece !== state.piecesLocked &&
      state.primed.chamberCount > 0
    ) {
      if ((state.prevMask & INPUT_COMPACT) === 0) {
        compactedOnPiece = state.piecesLocked;
        plannedForPiece = -1;
        return INPUT_COMPACT;
      }
      return 0;
    }

    const epoch = patterns.epochs.epochs[state.epochIndex]!;
    if (name === 'tactical' || name === 'greedy') {
      const initDelay = epoch.gravitySub >= 196608 ? 0 : epoch.gravitySub >= 65536 ? 1 : 3;
      if (pieceAgeTicks <= initDelay) return 0;
      if (moveCooldown > 0) {
        moveCooldown -= 1;
        return 0;
      }
    }

    // Step 2: Rotate FIRST before shifting horizontally so bounding-box offsets match plan.targetX!
    if (active.rot !== plan.rot) {
      const diff = (plan.rot - active.rot + 4) & 3;
      const rotBit =
        diff === 2 ? INPUT_ROTATE_180 : diff === 1 ? INPUT_ROTATE_CW : INPUT_ROTATE_CCW;
      if ((state.prevMask & rotBit) === 0) {
        if (name === 'tactical' && epoch.gravitySub < 65536) moveCooldown = 1;
        return rotBit;
      }
      // If rotation was already pressed and failed due to unexpected obstruction, drop cleanly!
      if (pieceAgeTicks > 8) {
        return (state.prevMask & INPUT_HARD_DROP) === 0 ? INPUT_HARD_DROP : 0;
      }
      return 0;
    }

    // Step 3: Shift horizontally toward plan.targetX (stopping cleanly if obstructed!)
    if (active.x !== plan.targetX) {
      const dir = plan.targetX < active.x ? -1 : 1;
      if (
        !canPlace(state.grid, patterns.pieces, active.shape, active.x + dir, active.y, active.rot)
      ) {
        // Blocked horizontally on live surface: commit drop instead of stalling!
        return (state.prevMask & INPUT_HARD_DROP) === 0 ? INPUT_HARD_DROP : 0;
      }
      const dirBit = dir < 0 ? INPUT_LEFT : INPUT_RIGHT;
      if ((state.prevMask & dirBit) === 0) {
        if (name === 'tactical' && epoch.gravitySub < 65536) {
          moveCooldown = 1;
        }
        return dirBit;
      }
      // Hold continuously if DAS is nearly charged so ARR=1f zips across columns!
      const rem = Math.abs(plan.targetX - active.x);
      if ((name === 'oracle' || epoch.gravitySub >= 65536) && rem >= 3 && state.dasCharge >= 4) {
        return dirBit;
      }
      return 0;
    }

    // Tactical holds ~15f total cadence on low-G epochs before committing Hard Drop!
    if (name === 'tactical' && epoch.gravitySub < 65536 && pieceAgeTicks < 15) {
      return 0;
    }

    return (state.prevMask & INPUT_HARD_DROP) === 0 ? INPUT_HARD_DROP : 0;
  };
}

export interface BotRunSummary {
  seed: number;
  bot: BotName;
  piecesLocked: number;
  epochReached: number;
  compactions: number;
  linesCleared: number;
  maxChain: number;
  slagRemaining: number;
  topOutCause: SimState['topOutCause'];
  ticks: number;
  overrun: boolean;
}

export function runBotEpisode(
  botName: BotName,
  seed: number,
  state: SimState,
  maxTicks = 60 * 60 * 25,
  patterns: CompactPatterns = DEFAULT_PATTERNS,
): BotRunSummary {
  const bot = createBot(botName, patterns);
  let overrun = false;
  while (state.phase !== 'over') {
    if (state.tick >= maxTicks) {
      overrun = true;
      break;
    }
    const mask = bot(state);
    stepSim(state, mask, patterns);
  }
  return {
    seed,
    bot: botName,
    piecesLocked: state.piecesLocked,
    epochReached: state.epochIndex + 1,
    compactions: state.compactions,
    linesCleared: state.linesCleared,
    maxChain: state.maxChain,
    slagRemaining: countBoardSlag(state.grid),
    topOutCause: state.topOutCause,
    ticks: state.tick,
    overrun,
  };
}
