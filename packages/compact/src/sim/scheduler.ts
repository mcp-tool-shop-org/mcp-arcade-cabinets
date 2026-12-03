// Dual-Stream Quota Scheduler (7-Bag Signal + 12-Piece Context Pacing Bag)
// enforcing all 4 Seed 72 Fairness Invariants:
//   1. Clean Opening Quartet (Draws 1-4 flat-bottom Signal I, O, T, J, L)
//   2. Anti-Flood Slab Guard (<= 2 consecutive Noise slabs across bag boundaries;
//      never back-to-back >= 3-wide slabs)
//   3. High-Gravity Anchor Shield (>= 1G and <= 2 open visible air rows above live Anchors
//      -> swap scheduled Hazard forward with clean Signal)
//   4. Height-Triggered Signal Relief (>= 75% visible height with >= 6 unframed Noise
//      -> guarantee wide horizontal Signal I, T, J, L within 2 draws)

import type { CompactPatterns } from '../patterns';
import { countUnframedNoise, highestOccupiedRow } from './compaction';
import { nextInt, shuffleInPlace } from './rng';
import { BUFFER_ROWS, COLS, FLOOR_ROW } from './rotation';
import {
  CellKind,
  cellKind,
  type PieceClass,
  type PieceShapeId,
  type PreviewView,
  type QueuedPiece,
  type SignalShapeId,
  type SimState,
  type SlabShapeId,
} from './types';

function isWideSlab(shape: PieceShapeId): boolean {
  return shape === 'N3x2' || shape === 'N4x2';
}

function isWideReliefSignal(piece: QueuedPiece, patterns: CompactPatterns): boolean {
  if (piece.pieceClass !== 'SIGNAL') return false;
  const pool = patterns.pieces.wideReliefPool;
  for (let i = 0; i < pool.length; i++) {
    if (pool[i] === piece.shape) return true;
  }
  return false;
}

function drawSignalShape(state: SimState, patterns: CompactPatterns): SignalShapeId {
  if (state.signalBag.length === 0) {
    state.signalBag = [...patterns.pieces.signalBag];
    shuffleInPlace(state.signalBag, state);
  }
  return state.signalBag.pop()!;
}

function refillPacingBuffers(state: SimState, patterns: CompactPatterns): void {
  const epoch = patterns.epochs.epochs[state.epochIndex]!;
  const q = epoch.quotas;

  const classes: PieceClass[] = [];
  for (let i = 0; i < q.signal; i++) classes.push('SIGNAL');
  for (let i = 0; i < q.noise2x2 + q.noise3x2; i++) classes.push('NOISE');
  for (let i = 0; i < q.hazard; i++) classes.push('HAZARD');
  shuffleInPlace(classes, state);

  const slabs: SlabShapeId[] = [];
  for (let i = 0; i < q.noise2x2; i++) slabs.push('N2x2');
  for (let i = 0; i < q.noise3x2; i++) slabs.push('N3x2');
  shuffleInPlace(slabs, state);

  // Deterministic Anti-Flood repair across bag boundary: never > 2 consecutive NOISE!
  let noiseRun = state.trailingNoiseRun;
  for (let i = 0; i < classes.length; i++) {
    if (classes[i] === 'NOISE') {
      noiseRun += 1;
      if (noiseRun > 2) {
        // Swap with the next non-NOISE slot, or an earlier safe slot if at tail.
        let swapped = false;
        for (let j = i + 1; j < classes.length; j++) {
          if (classes[j] !== 'NOISE') {
            classes[i] = classes[j]!;
            classes[j] = 'NOISE';
            noiseRun = 0;
            swapped = true;
            break;
          }
        }
        if (!swapped) {
          // Pass 1: prefer an isolated slot (zero adjacent NOISE, respecting bag boundary).
          // Pass 2: if none exist, allow a safe run of at most 2 NOISE.
          for (let maxRun = 1; maxRun <= 2 && !swapped; maxRun++) {
            for (let j = 0; j < i; j++) {
              if (classes[j] === 'NOISE') continue;
              if (j === 0 && state.trailingNoiseRun >= 2) continue;
              if (j === 0 && state.trailingNoiseRun === 1 && classes[1] === 'NOISE') continue;

              let leftRun = 0;
              for (let k = j - 1; k >= 0 && classes[k] === 'NOISE'; k--) {
                leftRun += 1;
              }
              if (leftRun === j) leftRun += state.trailingNoiseRun;

              let rightRun = 0;
              for (let k = j + 1; k < i && classes[k] === 'NOISE'; k++) {
                rightRun += 1;
              }

              if (leftRun + 1 + rightRun <= maxRun) {
                const tmp = classes[j]!;
                classes[j] = 'NOISE';
                classes[i] = tmp;
                noiseRun = 0;
                swapped = true;
                break;
              }
            }
          }
        }
      }
    } else {
      noiseRun = 0;
    }
  }

  // Push in reverse so .pop() yields index 0..11 in exact repaired order!
  for (let i = classes.length - 1; i >= 0; i--) {
    state.pacingBag.push(classes[i]!);
  }
  for (let i = slabs.length - 1; i >= 0; i--) {
    state.noiseSlabBag.push(slabs[i]!);
  }
}

function drawNextRawPiece(state: SimState, patterns: CompactPatterns): QueuedPiece {
  // Invariant 1: Clean Opening Quartet (Draws 1-4 are flat-bottom Signal pieces).
  if (state.drawsTotal < 4) {
    if (state.openingBag.length === 0) {
      state.openingBag = [...patterns.pieces.openingPool];
      shuffleInPlace(state.openingBag, state);
    }
    const shape = state.openingBag.pop()!;
    state.drawsTotal += 1;
    state.trailingNoiseRun = 0;
    state.lastWasWideSlab = false;
    return {
      shape,
      pieceClass: 'SIGNAL',
      subTag: patterns.pieces.signalBag.indexOf(shape) & 7,
    };
  }

  // Telegraphed 4x2 Surge Monolith when surgePending is set and Anti-Flood permits!
  if (state.surgePending && state.trailingNoiseRun < 2 && !state.lastWasWideSlab) {
    state.surgePending = false;
    state.drawsTotal += 1;
    state.trailingNoiseRun += 1;
    state.lastWasWideSlab = true;
    return {
      shape: 'N4x2',
      pieceClass: 'NOISE',
      subTag: nextInt(state, 4),
    };
  }

  if (state.pacingBag.length === 0) {
    refillPacingBuffers(state, patterns);
  }

  let pieceClass = state.pacingBag.pop()!;
  if (pieceClass === 'NOISE' && state.trailingNoiseRun >= 2) {
    // Boundary safety if surge injection pushed trailingNoiseRun to 2: swap with next non-NOISE!
    let swapIdx = -1;
    for (let i = state.pacingBag.length - 1; i >= 0; i--) {
      if (state.pacingBag[i] !== 'NOISE') {
        swapIdx = i;
        break;
      }
    }
    if (swapIdx >= 0) {
      const replacement = state.pacingBag[swapIdx]!;
      state.pacingBag[swapIdx] = 'NOISE';
      pieceClass = replacement;
    } else {
      pieceClass = 'SIGNAL';
    }
  }

  state.drawsTotal += 1;

  if (pieceClass === 'NOISE') {
    let slab: SlabShapeId = state.noiseSlabBag.pop() ?? 'N2x2';
    // Invariant 2b: Never back-to-back >= 3-wide slabs!
    if (state.lastWasWideSlab && isWideSlab(slab)) {
      let found2x2 = -1;
      for (let i = state.noiseSlabBag.length - 1; i >= 0; i--) {
        if (state.noiseSlabBag[i] === 'N2x2') {
          found2x2 = i;
          break;
        }
      }
      if (found2x2 >= 0) {
        state.noiseSlabBag[found2x2] = slab;
        slab = 'N2x2';
      } else {
        slab = 'N2x2';
      }
    }
    state.trailingNoiseRun += 1;
    state.lastWasWideSlab = isWideSlab(slab);
    return {
      shape: slab,
      pieceClass: 'NOISE',
      subTag: nextInt(state, 4),
    };
  }

  state.trailingNoiseRun = 0;
  state.lastWasWideSlab = false;
  const sigShape = drawSignalShape(state, patterns);

  if (pieceClass === 'HAZARD') {
    return {
      shape: sigShape,
      pieceClass: 'HAZARD',
      subTag: nextInt(state, 4),
    };
  }

  return {
    shape: sigShape,
    pieceClass: 'SIGNAL',
    subTag: patterns.pieces.signalBag.indexOf(sigShape) & 7,
  };
}

/** Ensure state.queue holds at least `minLen` upcoming pieces. */
export function fillQueue(state: SimState, patterns: CompactPatterns, minLen = 6): void {
  while (state.queue.length < minLen) {
    state.queue.push(drawNextRawPiece(state, patterns));
  }
}

function shouldActivateAnchorShield(state: SimState, patterns: CompactPatterns): boolean {
  const epoch = patterns.epochs.epochs[state.epochIndex]!;
  if (epoch.gravitySub < patterns.physics.rowSub) return false;

  let liveAnchors = 0;
  const maxOpenAir = patterns.physics.anchorShieldAirRows;

  for (let i = 0; i < 3; i++) {
    const a = state.anchors[i as 0 | 1 | 2];
    if (a.hp === 0) continue;
    liveAnchors += 1;

    let openAir = 0;
    for (let r = BUFFER_ROWS; r < FLOOR_ROW; r++) {
      if (cellKind(state.grid[r * COLS + a.col] ?? 0) === CellKind.EMPTY) {
        openAir += 1;
      } else {
        break;
      }
    }
    if (openAir > maxOpenAir) return false;
  }

  return liveAnchors > 0;
}

function drawWideReliefSignal(state: SimState, patterns: CompactPatterns): QueuedPiece {
  const pool = patterns.pieces.wideReliefPool;
  const shape = pool[nextInt(state, pool.length)]!;
  return {
    shape,
    pieceClass: 'SIGNAL',
    subTag: patterns.pieces.signalBag.indexOf(shape) & 7,
  };
}

/**
 * Enforce dynamic board-dependent fairness invariants (Invariants 3 & 4)
 * right before popping NEXT (`queue[0]`).
 */
export function applyDynamicFairnessGuards(state: SimState, patterns: CompactPatterns): void {
  fillQueue(state, patterns, 6);

  // Invariant 3: High-Gravity Anchor Shield
  // When >= 1G and every column above a live Anchor has <= 2 open visible air rows below spawn,
  // swap any scheduled HAZARD at queue[0] (or queue[1] about to enter NEXT) forward with the next clean SIGNAL.
  if (shouldActivateAnchorShield(state, patterns)) {
    for (let targetSlot = 0; targetSlot <= 1; targetSlot++) {
      if (state.queue[targetSlot]?.pieceClass === 'HAZARD') {
        let swapped = false;
        for (let j = targetSlot + 1; j < state.queue.length; j++) {
          if (state.queue[j]!.pieceClass === 'SIGNAL') {
            const tmp = state.queue[targetSlot]!;
            state.queue[targetSlot] = state.queue[j]!;
            state.queue[j] = tmp;
            swapped = true;
            break;
          }
        }
        if (!swapped) {
          const shape = drawSignalShape(state, patterns);
          state.queue[targetSlot] = {
            shape,
            pieceClass: 'SIGNAL',
            subTag: patterns.pieces.signalBag.indexOf(shape) & 7,
          };
        }
      }
    }
  }

  // Invariant 4: Height-Triggered Signal Relief
  // When visible stack height >= 75% (12+ visible rows -> internal row <= 7) with >= 6 unframed Noise cells,
  // guarantee a wide horizontal Signal piece (I, T, J, L) within the next 2 draws (queue[0] or queue[1]).
  const topRow = highestOccupiedRow(state.grid);
  const visibleHeight = TOTAL_ROWS_CONST - topRow;
  if (visibleHeight >= patterns.physics.reliefHeightVisibleRows) {
    const unframed = countUnframedNoise(state.grid);
    if (unframed >= patterns.physics.reliefMinUnframedNoise) {
      const q0 = state.queue[0]!;
      const q1 = state.queue[1]!;
      if (!isWideReliefSignal(q0, patterns) && !isWideReliefSignal(q1, patterns)) {
        // Prefer swapping into queue[1] (still masked/dimmed) so NEXT never visibly pops,
        // while guaranteeing delivery within 2 draws!
        let foundIdx = -1;
        for (let j = 2; j < state.queue.length; j++) {
          if (isWideReliefSignal(state.queue[j]!, patterns)) {
            foundIdx = j;
            break;
          }
        }
        if (foundIdx >= 0 && state.queue[1]!.pieceClass !== 'NOISE') {
          const candidate = state.queue[foundIdx]!;
          state.queue[foundIdx] = state.queue[1]!;
          state.queue[1] = candidate;
        } else {
          // Draw a fresh wide Signal when queue[1] is NOISE or no relief piece is queued,
          // keeping queue[foundIdx] and Noise anti-flood ordering intact.
          state.queue[1] = drawWideReliefSignal(state, patterns);
        }
      }
    }
  }
}

const TOTAL_ROWS_CONST = 20;

/**
 * Player-facing 3-preview window:
 * - NEXT (`index 0`): full fidelity, Hazards UNMASKED.
 * - NEXT+1, NEXT+2 (`index 1, 2`): dimmed, Hazards MASKED as clean 'SIGNAL'.
 */
export function getPreviewWindow(state: SimState): [PreviewView, PreviewView, PreviewView] {
  const views: PreviewView[] = [];
  for (let i = 0; i < 3; i++) {
    const q = state.queue[i];
    if (!q) {
      views.push({ shape: 'O', visibleClass: 'SIGNAL', subTag: 0, masked: false });
      continue;
    }
    const masked = i > 0 && q.pieceClass === 'HAZARD';
    views.push({
      shape: q.shape,
      visibleClass: masked ? 'SIGNAL' : q.pieceClass,
      subTag: q.subTag,
      masked,
    });
  }
  return [views[0]!, views[1]!, views[2]!];
}
