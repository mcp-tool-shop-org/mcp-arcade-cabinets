// Zero-float Class-Split Rotation and grid placement helpers.

import type { KickTransition, PiecesLever } from '../patterns';
import type { ActivePiece, PieceShapeId, RotationIndex } from './types';

export const COLS = 10;
export const TOTAL_ROWS = 20;
export const BUFFER_ROWS = 4;
export const FLOOR_ROW = 19;

export const IDX_ROW = new Uint8Array(200);
export const IDX_COL = new Uint8Array(200);

for (let r = 0; r < TOTAL_ROWS; r++) {
  for (let c = 0; c < COLS; c++) {
    const idx = r * COLS + c;
    IDX_ROW[idx] = r;
    IDX_COL[idx] = c;
  }
}

export function canPlace(
  grid: Uint16Array,
  pieces: PiecesLever,
  shape: PieceShapeId,
  x: number,
  y: number,
  rot: RotationIndex,
): boolean {
  const cells = pieces.shapes[shape].rotations[rot];
  for (let i = 0; i < cells.length; i++) {
    const off = cells[i]!;
    const cx = x + off[0];
    const cy = y + off[1];
    if (cx < 0 || cx >= COLS || cy < 0 || cy >= TOTAL_ROWS) return false;
    if (((grid[cy * COLS + cx] ?? 0) & 0x0f) !== 0) return false;
  }
  return true;
}

export function dropDistance(
  grid: Uint16Array,
  pieces: PiecesLever,
  shape: PieceShapeId,
  x: number,
  y: number,
  rot: RotationIndex,
): number {
  let dist = 0;
  while (canPlace(grid, pieces, shape, x, y + dist + 1, rot)) {
    dist += 1;
  }
  return dist;
}

export interface RotateResult {
  rotated: boolean;
  kicked: boolean;
}

function transitionKey(from: RotationIndex, to: RotationIndex): KickTransition {
  return `${from}>${to}` as KickTransition;
}

export function tryRotateActive(
  grid: Uint16Array,
  pieces: PiecesLever,
  active: ActivePiece,
  delta: 1 | -1 | 2,
): RotateResult {
  const step = delta === -1 ? 3 : delta;
  const nextRot = ((active.rot + step) & 3) as RotationIndex;

  // Class 1: 2x2 Noise Slab rotates internal sub-cell tags in place without climbing.
  if (active.shape === 'N2x2') {
    active.rot = nextRot;
    active.internalRot = ((active.internalRot + step) & 3) as RotationIndex;
    return { rotated: true, kicked: false };
  }

  // Class 2: 3x2 and 4x2 Noise Slabs use bottom-aligned ARS pivot + wall nudges
  // + at most one (0, -1) upward floor kick per lowest row reached.
  if (active.shape === 'N3x2' || active.shape === 'N4x2') {
    const nudges = pieces.arsWallNudges;
    for (let i = 0; i < nudges.length; i++) {
      const k = nudges[i]!;
      const nx = active.x + k[0];
      const ny = active.y + k[1];
      if (canPlace(grid, pieces, active.shape, nx, ny, nextRot)) {
        active.x = nx;
        active.y = ny;
        active.rot = nextRot;
        return { rotated: true, kicked: k[0] !== 0 || k[1] !== 0 };
      }
    }
    if (!active.floorKickUsed) {
      const fk = pieces.arsFloorKick;
      const nx = active.x + fk[0];
      const ny = active.y + fk[1];
      if (canPlace(grid, pieces, active.shape, nx, ny, nextRot)) {
        active.x = nx;
        active.y = ny;
        active.rot = nextRot;
        active.floorKickUsed = true;
        return { rotated: true, kicked: true };
      }
    }
    return { rotated: false, kicked: false };
  }

  // Class 3: 4-cell Signal & Disguised Hazard polyominoes use SRS + 180 shaft flip.
  if (active.shape === 'O') {
    active.rot = nextRot;
    return { rotated: true, kicked: false };
  }

  if (delta === 2) {
    const kicks = pieces.kicks180;
    for (let i = 0; i < kicks.length; i++) {
      const k = kicks[i]!;
      const nx = active.x + k[0];
      const ny = active.y + k[1];
      if (canPlace(grid, pieces, active.shape, nx, ny, nextRot)) {
        active.x = nx;
        active.y = ny;
        active.rot = nextRot;
        return { rotated: true, kicked: k[0] !== 0 || k[1] !== 0 };
      }
    }
    return { rotated: false, kicked: false };
  }

  const table = active.shape === 'I' ? pieces.srsKicksI : pieces.srsKicksJlstz;
  const kicks = table[transitionKey(active.rot, nextRot)];
  for (let i = 0; i < kicks.length; i++) {
    const k = kicks[i]!;
    const nx = active.x + k[0];
    const ny = active.y + k[1];
    if (canPlace(grid, pieces, active.shape, nx, ny, nextRot)) {
      active.x = nx;
      active.y = ny;
      active.rot = nextRot;
      return { rotated: true, kicked: k[0] !== 0 || k[1] !== 0 };
    }
  }

  return { rotated: false, kicked: false };
}
