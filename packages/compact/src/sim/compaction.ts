// Zero-float Signal-Framed Containment flood-fill, superlinear Summary compaction,
// Semantic Drift (SLAG) calcification, Anchor quarantine/shatter blast, and
// horizontal conductive Summary shockwave cascades.

import type { CompactPatterns } from '../patterns';
import { COLS, FLOOR_ROW, IDX_COL, IDX_ROW, TOTAL_ROWS } from './rotation';
import {
  CELL_PRIMED_BIT,
  CellKind,
  cellKind,
  cellMeta,
  isCellPrimed,
  isConductiveKind,
  packCell,
  type CellKindCode,
  type SimState,
} from './types';

export interface ChamberRecord {
  cells: number[];
  noiseCount: number;
  hazardCount: number;
  t1Count: number;
  t2Gen1Count: number;
  t2Gen2Count: number;
}

/**
 * Deterministic row-major 0..199 scan using pre-allocated SimState buffers.
 * Updates CELL_PRIMED_BIT on every grid cell and refreshes state.primed summary.
 */
export function refreshPrimedState(state: SimState, patterns: CompactPatterns): void {
  const { grid, visitedBuf, bfsQueue, chamberBuf } = state;
  const minCells = patterns.compaction.minChamberCells;
  const rowLut = IDX_ROW;
  const colLut = IDX_COL;

  for (let i = 0; i < 200; i++) {
    grid[i] = (grid[i] ?? 0) & ~CELL_PRIMED_BIT;
  }
  visitedBuf.fill(0);

  let chamberCount = 0;
  let framedCells = 0;
  let framedNoiseCells = 0;
  let enclosedT1 = 0;
  let enclosedT2 = 0;
  let enclosedHazards = 0;
  let stamp = 0;

  for (let start = 0; start < 200; start++) {
    if ((visitedBuf[start] ?? 0) !== 0) continue;
    const startKind = (grid[start] ?? 0) & 0x0f;
    if (startKind !== 3 && startKind !== 4) continue;

    stamp = (stamp + 1) & 0xff;
    if (stamp === 0) {
      visitedBuf.fill(0);
      stamp = 1;
    }

    let qHead = 0;
    let qTail = 0;
    let cLen = 0;
    let noiseInC = 0;
    let hazInC = 0;
    let t1InC = 0;
    let t2InC = 0;

    visitedBuf[start] = stamp;
    bfsQueue[qTail++] = start;

    while (qHead < qTail) {
      const cur = bfsQueue[qHead++] ?? 0;
      chamberBuf[cLen++] = cur;
      const curVal = grid[cur] ?? 0;
      const k = curVal & 0x0f;
      if (k === 3) noiseInC += 1;
      else if (k === 4) hazInC += 1;
      else if (k === 5) t1InC += 1;
      else if (k === 6) {
        if (((curVal >>> 8) & 0x0f) >= 2) t2InC += 1;
        else t1InC += 1;
      }

      const r = rowLut[cur] ?? 0;
      const c = colLut[cur] ?? 0;

      // 4-neighbors in deterministic Up, Down, Left, Right order
      for (let dir = 0; dir < 4; dir++) {
        const nr = dir === 0 ? r - 1 : dir === 1 ? r + 1 : r;
        const nc = dir === 2 ? c - 1 : dir === 3 ? c + 1 : c;
        if (nr < 0 || nr >= 20 || nc < 0 || nc >= 10) continue;
        const nIdx = nr * 10 + nc;
        if ((visitedBuf[nIdx] ?? 0) === stamp) continue;

        const nk = (grid[nIdx] ?? 0) & 0x0f;
        if (nk === 3 || nk === 4) {
          if ((visitedBuf[nIdx] ?? 0) !== 0) continue;
          visitedBuf[nIdx] = stamp;
          bfsQueue[qTail++] = nIdx;
        } else if (nk === 5 || nk === 6) {
          // Summary tile merges into the chamber only when enclosed (not an open-air top lid).
          if (nr > 0 && ((grid[(nr - 1) * 10 + nc] ?? 0) & 0x0f) !== 0) {
            visitedBuf[nIdx] = stamp;
            bfsQueue[qTail++] = nIdx;
          }
        }
      }
    }

    if (cLen < minCells) continue;

    let primed = true;
    for (let i = 0; i < cLen; i++) {
      const idx = chamberBuf[i] ?? 0;
      const r = rowLut[idx] ?? 0;
      const c = colLut[idx] ?? 0;
      if (r === 0) {
        primed = false;
        break;
      }
      const aboveIdx = (r - 1) * 10 + c;
      if ((visitedBuf[aboveIdx] ?? 0) === stamp) continue;
      const aboveKind = (grid[aboveIdx] ?? 0) & 0x0f;
      if (aboveKind !== 2 && aboveKind !== 5 && aboveKind !== 6) {
        primed = false;
        break;
      }
    }

    if (primed) {
      chamberCount += 1;
      framedCells += cLen;
      framedNoiseCells += noiseInC + hazInC;
      enclosedT1 += t1InC;
      enclosedT2 += t2InC;
      enclosedHazards += hazInC;
      for (let i = 0; i < cLen; i++) {
        const idx = chamberBuf[i] ?? 0;
        grid[idx] = (grid[idx] ?? 0) | CELL_PRIMED_BIT;
      }
    }
  }

  const prevCount = state.primed.chamberCount;
  state.primed = {
    chamberCount,
    framedCells,
    framedNoiseCells,
    enclosedT1,
    enclosedT2,
    enclosedHazards,
  };
  if (chamberCount > prevCount) {
    state.events.push({
      kind: 'chamber_primed',
      count: chamberCount,
      totalCells: framedCells,
    });
  }
}

/** Collect all currently primed chambers for collapse execution. */
function collectPrimedChambers(state: SimState, patterns: CompactPatterns): ChamberRecord[] {
  refreshPrimedState(state, patterns);
  const { grid, visitedBuf, bfsQueue } = state;
  visitedBuf.fill(0);
  const out: ChamberRecord[] = [];
  let stamp = 0;

  for (let start = 0; start < 200; start++) {
    if ((visitedBuf[start] ?? 0) !== 0) continue;
    const startCell = grid[start] ?? 0;
    const startKind = cellKind(startCell);
    if (
      !isCellPrimed(startCell) ||
      (startKind !== CellKind.NOISE && startKind !== CellKind.HAZARD)
    ) {
      continue;
    }

    stamp = (stamp + 1) & 0xff;
    if (stamp === 0) {
      visitedBuf.fill(0);
      stamp = 1;
    }

    let qHead = 0;
    let qTail = 0;
    const cells: number[] = [];
    let noiseCount = 0;
    let hazardCount = 0;
    let t1Count = 0;
    let t2Gen1Count = 0;
    let t2Gen2Count = 0;

    visitedBuf[start] = stamp;
    bfsQueue[qTail++] = start;

    while (qHead < qTail) {
      const cur = bfsQueue[qHead++] ?? 0;
      cells.push(cur);
      const cellVal = grid[cur] ?? 0;
      const k = cellKind(cellVal);
      if (k === CellKind.NOISE) noiseCount += 1;
      else if (k === CellKind.HAZARD) hazardCount += 1;
      else if (k === CellKind.SUMMARY_T1) t1Count += 1;
      else if (k === CellKind.SUMMARY_T2) {
        if (cellMeta(cellVal) >= 2) t2Gen2Count += 1;
        else t2Gen1Count += 1;
      }

      const r = IDX_ROW[cur] ?? 0;
      const c = IDX_COL[cur] ?? 0;
      for (let dir = 0; dir < 4; dir++) {
        const nr = dir === 0 ? r - 1 : dir === 1 ? r + 1 : r;
        const nc = dir === 2 ? c - 1 : dir === 3 ? c + 1 : c;
        if (nr < 0 || nr >= TOTAL_ROWS || nc < 0 || nc >= COLS) continue;
        const nIdx = nr * COLS + nc;
        if ((visitedBuf[nIdx] ?? 0) === stamp) continue;
        if (!isCellPrimed(grid[nIdx] ?? 0)) continue;

        const nk = cellKind(grid[nIdx] ?? 0);
        if (nk === CellKind.NOISE || nk === CellKind.HAZARD) {
          if ((visitedBuf[nIdx] ?? 0) !== 0) continue;
          visitedBuf[nIdx] = stamp;
          bfsQueue[qTail++] = nIdx;
        } else if (nk === CellKind.SUMMARY_T1 || nk === CellKind.SUMMARY_T2) {
          if (nr > 0 && cellKind(grid[(nr - 1) * COLS + nc] ?? 0) !== CellKind.EMPTY) {
            visitedBuf[nIdx] = stamp;
            bfsQueue[qTail++] = nIdx;
          }
        }
      }
    }

    out.push({ cells, noiseCount, hazardCount, t1Count, t2Gen1Count, t2Gen2Count });
  }

  return out;
}

/** Drop unsupported non-Anchor cells downward in column `col` starting at `fromRow` upward. */
export function settleColumnFrom(grid: Uint16Array, col: number, fromRow: number): void {
  let writeRow = fromRow;
  for (let r = fromRow; r >= 0; r--) {
    const idx = r * COLS + col;
    const cell = grid[idx] ?? 0;
    const k = cellKind(cell);
    if (k === CellKind.ANCHOR) {
      writeRow = r - 1;
      continue;
    }
    if (k !== CellKind.EMPTY) {
      if (r !== writeRow) {
        grid[writeRow * COLS + col] = cell & ~CELL_PRIMED_BIT;
        grid[idx] = 0;
      }
      writeRow -= 1;
    }
  }
}

export function settleAllColumns(grid: Uint16Array): void {
  for (let c = 0; c < COLS; c++) {
    settleColumnFrom(grid, c, FLOOR_ROW);
  }
}

export function applyAnchorDamage(
  state: SimState,
  anchorIdx: 0 | 1 | 2,
  patterns: CompactPatterns,
): void {
  const anchor = state.anchors[anchorIdx];
  if (anchor.hp === 0) return;

  const nextHp = (anchor.hp - 1) as 0 | 1;
  anchor.hp = nextHp;
  anchor.quarantineLocks = 0;
  anchor.quarantineRow = -1;

  const floorIdx = FLOOR_ROW * COLS + anchor.col;
  if (nextHp === 1) {
    state.grid[floorIdx] = packCell(CellKind.ANCHOR, 1, 0, false);
    state.events.push({ kind: 'anchor_damaged', col: anchor.col, hpAfter: 1 });
    return;
  }

  // Shattered (1 -> 0 HP): socket opens into a passive crater and triggers a 3x3 relief blast above!
  state.grid[floorIdx] = 0;
  const allDead =
    state.anchors[0].hp === 0 && state.anchors[1].hp === 0 && state.anchors[2].hp === 0;

  let clearedBlastCells = 0;
  const radius = patterns.physics.shatterBlastRadius;
  const minCol = Math.max(0, anchor.col - radius);
  const maxCol = Math.min(COLS - 1, anchor.col + radius);
  for (let r = 16; r <= 18; r++) {
    for (let c = minCol; c <= maxCol; c++) {
      const idx = r * COLS + c;
      const k = cellKind(state.grid[idx] ?? 0);
      if (k !== CellKind.EMPTY && k !== CellKind.ANCHOR) {
        state.grid[idx] = 0;
        clearedBlastCells += 1;
      }
    }
  }
  for (let c = minCol; c <= maxCol; c++) {
    settleColumnFrom(state.grid, c, FLOOR_ROW);
  }

  state.events.push({ kind: 'anchor_shattered', col: anchor.col, clearedBlastCells });

  if (allDead) {
    state.phase = 'over';
    state.topOutCause = 'anchor_loss';
    state.active = null;
    state.events.push({ kind: 'top_out', cause: 'anchor_loss' });
  }
}

/**
 * Find the lowest active Hazard coupled to a live Anchor's column rail (either at
 * row 18 directly atop the Anchor, or resting atop unbroken conductive SIGNAL/SUMMARY
 * cells reaching down to the Anchor at row 19). Returns row 0..18, or -1 if none.
 */
export function findCoupledHazardRow(grid: Uint16Array, col: number): number {
  for (let r = FLOOR_ROW - 1; r >= 0; r--) {
    const k = cellKind(grid[r * COLS + col] ?? 0);
    if (k === CellKind.HAZARD) return r;
    if (k === CellKind.SIGNAL || k === CellKind.SUMMARY_T1 || k === CellKind.SUMMARY_T2) {
      continue;
    }
    // NOISE, SLAG, or EMPTY breaks direct conductive rail coupling to the Anchor!
    break;
  }
  return -1;
}

const BUFFER_ROW_CONST = 4;

/**
 * Synchronize Anchor quarantine indicators when Hazards are cleared/sanitized,
 * without ticking lock countdowns.
 */
export function syncQuarantineClearance(state: SimState): void {
  for (let i = 0; i < 3; i++) {
    const a = state.anchors[i as 0 | 1 | 2];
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
    } else {
      a.quarantineRow = hRow;
    }
  }
}

/**
 * Check if pressing Compact fractures any live Anchor holding an un-sanitized Hazard.
 */
export function checkCompactUnquarantinedHazards(
  state: SimState,
  patterns: CompactPatterns,
): boolean {
  let fractured = false;
  for (let i = 0; i < 3; i++) {
    const idx = i as 0 | 1 | 2;
    const a = state.anchors[idx];
    if (a.hp === 0) continue;
    const hRow = findCoupledHazardRow(state.grid, a.col);
    if (hRow >= 0) {
      const cell = state.grid[hRow * COLS + a.col] ?? 0;
      if (!isCellPrimed(cell)) {
        state.grid[hRow * COLS + a.col] = 0;
        settleColumnFrom(state.grid, a.col, FLOOR_ROW - 1);
        applyAnchorDamage(state, idx, patterns);
        fractured = true;
        if (state.phase === 'over') return true;
      }
    }
  }
  return fractured;
}

interface MintedTile {
  kind: CellKindCode;
  gen: number;
}

function computeChamberOutput(
  ch: ChamberRecord,
  thrashDrift: boolean,
  patterns: CompactPatterns,
): { minted: MintedTile[]; sanitized: number } {
  const minted: MintedTile[] = [];

  // Rapid un-cooled thrashing bloats the collapsing chamber into Hallucinated SLAG!
  if (thrashDrift) {
    const bloatCount = Math.max(2, ch.cells.length - 1);
    for (let i = 0; i < bloatCount; i++) {
      minted.push({ kind: CellKind.SLAG, gen: 3 });
    }
    return { minted, sanitized: ch.hazardCount };
  }

  // Enclosed SUMMARY_T2 with gen >= 2 (re-compacted a 3rd time) calcifies into inert SLAG!
  for (let i = 0; i < ch.t2Gen2Count; i++) {
    minted.push({ kind: CellKind.SLAG, gen: 3 });
  }

  // Enclosed SUMMARY_T2 with gen 1 advances to gen 2.
  for (let i = 0; i < ch.t2Gen1Count; i++) {
    minted.push({ kind: CellKind.SUMMARY_T2, gen: 2 });
  }

  // Enclosed SUMMARY_T1 upgrades into SUMMARY_T2 (gen 2, 2nd compaction).
  for (let i = 0; i < ch.t1Count; i++) {
    minted.push({ kind: CellKind.SUMMARY_T2, gen: 2 });
  }

  const freshCells = ch.noiseCount + ch.hazardCount;
  const brackets = patterns.compaction.yieldBrackets;
  let baseT1 = 0;
  let baseT2 = 0;
  for (let i = 0; i < brackets.length; i++) {
    const b = brackets[i]!;
    if (freshCells >= b.minCells) {
      baseT1 = b.t1;
      baseT2 = b.t2;
      break;
    }
  }

  let upgradesLeft = ch.hazardCount * patterns.compaction.hazardUpgradeTiers;
  for (let i = 0; i < baseT2; i++) {
    minted.push({ kind: CellKind.SUMMARY_T2, gen: 1 });
  }
  for (let i = 0; i < baseT1; i++) {
    if (upgradesLeft > 0) {
      minted.push({ kind: CellKind.SUMMARY_T2, gen: 1 });
      upgradesLeft -= 1;
    } else {
      minted.push({ kind: CellKind.SUMMARY_T1, gen: 1 });
    }
  }
  if (baseT1 === 0 && baseT2 === 0 && upgradesLeft > 0) {
    minted.push({ kind: CellKind.SUMMARY_T1, gen: 1 });
  }

  return { minted, sanitized: ch.hazardCount };
}

/**
 * Collapse all primed chambers board-wide on the exact Compact frame.
 * Returns true if at least one primed chamber collapsed.
 */
export function executeCompaction(state: SimState, patterns: CompactPatterns): boolean {
  // Check un-sanitized Hazards sitting directly on live Anchors first!
  checkCompactUnquarantinedHazards(state, patterns);
  if (state.phase === 'over') return false;

  const chambers = collectPrimedChambers(state, patterns);
  if (chambers.length === 0) return false;

  const heatBefore = state.compactHeat;
  const thrashDrift = heatBefore >= patterns.compaction.compactHeatThrashThreshold;
  state.compactHeat = Math.min(
    patterns.compaction.compactHeatMax,
    heatBefore + patterns.compaction.compactHeatGain,
  );

  const colMaxRow = new Int8Array(COLS);
  colMaxRow.fill(-1);

  let collapsedCells = 0;
  let totalT1 = 0;
  let totalT2 = 0;
  let totalSlag = 0;
  let totalSanitized = 0;

  // Clear all primed chamber cells first and record per-chamber column footprints.
  const placements: {
    cols: number[];
    bottomByCol: Int8Array;
    colRowMask: Int32Array;
    tiles: MintedTile[];
  }[] = [];

  for (let ci = 0; ci < chambers.length; ci++) {
    const ch = chambers[ci]!;
    collapsedCells += ch.cells.length;
    const bottomByCol = new Int8Array(COLS);
    bottomByCol.fill(-1);
    const colRowMask = new Int32Array(COLS);

    for (let i = 0; i < ch.cells.length; i++) {
      const idx = ch.cells[i]!;
      const r = IDX_ROW[idx] ?? 0;
      const c = IDX_COL[idx] ?? 0;
      state.grid[idx] = 0;
      colRowMask[c] = (colRowMask[c] ?? 0) | (1 << r);
      if (r > (bottomByCol[c] ?? -1)) bottomByCol[c] = r;
      if (r > (colMaxRow[c] ?? -1)) colMaxRow[c] = r;
    }

    const cols: number[] = [];
    for (let c = 0; c < COLS; c++) {
      if ((bottomByCol[c] ?? -1) >= 0) cols.push(c);
    }

    const res = computeChamberOutput(ch, thrashDrift, patterns);
    totalSanitized += res.sanitized;

    placements.push({ cols, bottomByCol, colRowMask, tiles: res.minted });
  }

  // Re-compacting while context heat is still active (before cooling via piece locks)
  // ages buried Summary tiles down the columns: T1 -> T2 (gen 2), and gen-2 T2 -> inert SLAG!
  if (heatBefore > 0) {
    for (let c = 0; c < COLS; c++) {
      const chamberBottom = colMaxRow[c] ?? -1;
      const startR = chamberBottom >= 0 ? chamberBottom + 1 : BUFFER_ROW_CONST;
      for (let r = startR; r < TOTAL_ROWS; r++) {
        const idx = r * COLS + c;
        const cellVal = state.grid[idx] ?? 0;
        const k = cellKind(cellVal);
        if (k !== CellKind.SUMMARY_T1 && k !== CellKind.SUMMARY_T2) continue;
        if (
          chamberBottom < 0 &&
          r > 0 &&
          cellKind(state.grid[(r - 1) * COLS + c] ?? 0) === CellKind.EMPTY
        ) {
          continue;
        }
        const gen = Math.max(1, cellMeta(cellVal));
        if (k === CellKind.SUMMARY_T1) {
          state.grid[idx] = packCell(CellKind.SUMMARY_T2, 0, 2, false);
          totalT2 += 1;
        } else if (gen >= 2) {
          state.grid[idx] = packCell(CellKind.SLAG, 0, 3, false);
          totalSlag += 1;
        } else {
          state.grid[idx] = packCell(CellKind.SUMMARY_T2, 0, 2, false);
        }
      }
    }
  }

  // Place minted Summary / Slag tiles at the bottom of each chamber's cleared footprint.
  for (let pi = 0; pi < placements.length; pi++) {
    const p = placements[pi]!;
    let cursor = 0;
    for (let ti = 0; ti < p.tiles.length; ti++) {
      const tile = p.tiles[ti]!;
      for (let tries = 0; tries < p.cols.length; tries++) {
        const col = p.cols[cursor]!;
        cursor += 1;
        if (cursor >= p.cols.length) cursor = 0;
        const mask = p.colRowMask[col] ?? 0;
        let row = p.bottomByCol[col] ?? -1;
        while (
          row >= 0 &&
          ((mask & (1 << row)) === 0 ||
            cellKind(state.grid[row * COLS + col] ?? 0) !== CellKind.EMPTY)
        ) {
          row -= 1;
        }
        p.bottomByCol[col] = row;
        if (row >= 0) {
          state.grid[row * COLS + col] = packCell(tile.kind, 0, tile.gen, false);
          if (tile.kind === CellKind.SUMMARY_T1) totalT1 += 1;
          else if (tile.kind === CellKind.SUMMARY_T2) totalT2 += 1;
          else if (tile.kind === CellKind.SLAG) totalSlag += 1;
          p.bottomByCol[col] = row - 1;
          break;
        }
      }
    }
  }

  // Settle columns from each affected column's lowest chamber row upward.
  for (let c = 0; c < COLS; c++) {
    const maxR = colMaxRow[c] ?? -1;
    if (maxR >= 0) {
      settleColumnFrom(state.grid, c, maxR);
    }
  }

  state.compactions += 1;
  state.totalSummaryT1 += totalT1;
  state.totalSummaryT2 += totalT2;
  state.totalSlagMinted += totalSlag;
  state.hazardsSanitized += totalSanitized;

  state.events.push({
    kind: 'compact',
    chambers: chambers.length,
    collapsedCells,
    mintedT1: totalT1,
    mintedT2: totalT2,
    mintedSlag: totalSlag,
    sanitizedHazards: totalSanitized,
  });

  syncQuarantineClearance(state);
  refreshPrimedState(state, patterns);
  return true;
}

export interface LineClearOutcome {
  clearedRows: number;
  summaryWeight: number;
  vaporizedCells: number;
}

/**
 * Resolve all full 10-wide conductive rows on `state.grid` (including Row 19
 * live Anchor conductivity) and fire Summary shockwaves into up to `k` rows below.
 * Does NOT drop columns yet so `clearTimer` can play the sweep pause first!
 */
export function resolveConductiveRows(
  state: SimState,
  patterns: CompactPatterns,
): LineClearOutcome {
  const { grid } = state;
  const fullRows: number[] = [];
  const rowWeights: number[] = [];

  for (let r = 0; r < TOTAL_ROWS; r++) {
    const isFloor = r === FLOOR_ROW;
    let conductiveAll = true;
    let nonAnchorCount = 0;
    let weight = 0;

    for (let c = 0; c < COLS; c++) {
      const k = cellKind(grid[r * COLS + c] ?? 0);
      if (!isConductiveKind(k, isFloor)) {
        // Completing the row holding a quarantined Hazard neutralizes it cleanly!
        const quarantinedHere =
          k === CellKind.HAZARD &&
          state.anchors.some((a) => a.hp > 0 && a.col === c && findCoupledHazardRow(grid, c) === r);
        if (!quarantinedHere) {
          conductiveAll = false;
          break;
        }
      }
      if (k !== CellKind.ANCHOR) nonAnchorCount += 1;
      if (k === CellKind.SUMMARY_T1) weight += patterns.compaction.summaryWeights.t1;
      else if (k === CellKind.SUMMARY_T2) weight += patterns.compaction.summaryWeights.t2;
    }

    if (conductiveAll && nonAnchorCount > 0) {
      fullRows.push(r);
      rowWeights.push(weight);
    }
  }

  if (fullRows.length === 0) {
    return { clearedRows: 0, summaryWeight: 0, vaporizedCells: 0 };
  }

  let totalWeight = 0;
  let vaporizedCells = 0;

  for (let i = 0; i < fullRows.length; i++) {
    const r = fullRows[i]!;
    const w = rowWeights[i]!;
    totalWeight += w;

    for (let c = 0; c < COLS; c++) {
      const idx = r * COLS + c;
      if (cellKind(grid[idx] ?? 0) !== CellKind.ANCHOR) {
        grid[idx] = 0;
      }
    }

    // Summary shockwave vaporizes NOISE, HAZARD, and SLAG in up to `w` rows directly beneath `r`.
    for (let depth = 1; depth <= w; depth++) {
      const tr = r + depth;
      if (tr > FLOOR_ROW) break;
      for (let c = 0; c < COLS; c++) {
        const idx = tr * COLS + c;
        const k = cellKind(grid[idx] ?? 0);
        if (k === CellKind.NOISE || k === CellKind.HAZARD || k === CellKind.SLAG) {
          grid[idx] = 0;
          vaporizedCells += 1;
        }
      }
    }
  }

  return {
    clearedRows: fullRows.length,
    summaryWeight: totalWeight,
    vaporizedCells,
  };
}

/**
 * Repair +1 HP on one CRACKED (1 -> 2 HP) Anchor when reaching Chain 2+.
 * Never revives 0 HP SHATTERED craters.
 */
export function maybeRepairCrackedAnchor(state: SimState, patterns: CompactPatterns): boolean {
  if (state.chain < patterns.compaction.repairMinChain) return false;
  for (let i = 0; i < 3; i++) {
    const a = state.anchors[i as 0 | 1 | 2];
    if (a.hp === 1) {
      a.hp = 2;
      state.grid[FLOOR_ROW * COLS + a.col] = packCell(CellKind.ANCHOR, 2, 0, false);
      state.events.push({ kind: 'anchor_repaired', col: a.col, hpAfter: 2, chain: state.chain });
      return true;
    }
  }
  return false;
}

export function countBoardSlag(grid: Uint16Array): number {
  let count = 0;
  for (let i = 0; i < 200; i++) {
    if (cellKind(grid[i] ?? 0) === CellKind.SLAG) count += 1;
  }
  return count;
}

export function countUnframedNoise(grid: Uint16Array): number {
  let count = 0;
  for (let i = 0; i < 200; i++) {
    const cell = grid[i] ?? 0;
    if (cellKind(cell) === CellKind.NOISE && !isCellPrimed(cell)) count += 1;
  }
  return count;
}

export function highestOccupiedRow(grid: Uint16Array): number {
  for (let r = 0; r < TOTAL_ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const k = cellKind(grid[r * COLS + c] ?? 0);
      if (k !== CellKind.EMPTY && k !== CellKind.ANCHOR) return r;
    }
  }
  return TOTAL_ROWS;
}
