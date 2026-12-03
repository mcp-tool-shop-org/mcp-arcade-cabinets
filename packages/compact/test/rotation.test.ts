import { describe, expect, it } from 'vitest';

import {
  COLS,
  CellKind,
  DEFAULT_PATTERNS,
  FLOOR_ROW,
  canPlace,
  dropDistance,
  packCell,
  tryRotateActive,
  type ActivePiece,
} from '../src/index';

function makePiece(
  shape: ActivePiece['shape'],
  x: number,
  y: number,
  rot: ActivePiece['rot'] = 0,
): ActivePiece {
  return {
    shape,
    pieceClass: shape.startsWith('N') ? 'NOISE' : 'SIGNAL',
    x,
    y,
    subY: 0,
    rot,
    internalRot: 0,
    subTag: 1,
    lockTimer: 0,
    resetsUsed: 0,
    lowestY: y,
    floorKickUsed: false,
  };
}

describe('Class-Split Rotation', () => {
  it('applies SRS 5-test wall kicks to Signal polyominoes', () => {
    const grid = new Uint16Array(200);
    // Vertical I at left wall (rot 3 -> x = -1 puts cells in col 0); rotate CW -> rot 0 kicks +1 to x = 0!
    const piece = makePiece('I', -1, 6, 3);
    expect(canPlace(grid, DEFAULT_PATTERNS.pieces, 'I', -1, 6, 3)).toBe(true);
    const res = tryRotateActive(grid, DEFAULT_PATTERNS.pieces, piece, 1);
    expect(res.rotated).toBe(true);
    expect(res.kicked).toBe(true);
    expect(piece.rot).toBe(0);
    expect(piece.x).toBe(0);
  });

  it('flips 180 degrees inside a 1-wide vertical shaft', () => {
    const grid = new Uint16Array(200);
    // Carve a true 1-wide vertical shaft at column 5 across rows 6..15 by filling all cols except 5.
    for (let r = 6; r <= 15; r++) {
      for (let c = 0; c < COLS; c++) {
        if (c !== 5) grid[r * COLS + c] = packCell(CellKind.SIGNAL);
      }
    }
    // Vertical I in rot 1 has dx = 2, so x = 3 places it in col 5.
    const piece = makePiece('I', 3, 8, 1);
    expect(canPlace(grid, DEFAULT_PATTERNS.pieces, 'I', 3, 8, 1)).toBe(true);

    // 180 flip -> rot 3 (dx = 1), kicking x + 1 -> x = 4 so it stays inside col 5!
    const res = tryRotateActive(grid, DEFAULT_PATTERNS.pieces, piece, 2);
    expect(res.rotated).toBe(true);
    expect(piece.rot).toBe(3);
    expect(piece.x).toBe(4);
    expect(canPlace(grid, DEFAULT_PATTERNS.pieces, 'I', piece.x, piece.y, piece.rot)).toBe(true);
  });

  it('rotates 2x2 Noise slab internal tags without climbing or shifting x/y', () => {
    const grid = new Uint16Array(200);
    // Surround 2x2 slab on left, right, and bottom
    const slab = makePiece('N2x2', 4, 10, 0);
    for (let r = 9; r <= 12; r++) {
      grid[r * COLS + 3] = packCell(CellKind.SIGNAL);
      grid[r * COLS + 6] = packCell(CellKind.SIGNAL);
    }
    grid[12 * COLS + 4] = packCell(CellKind.SIGNAL);
    grid[12 * COLS + 5] = packCell(CellKind.SIGNAL);

    const r1 = tryRotateActive(grid, DEFAULT_PATTERNS.pieces, slab, 1);
    expect(r1).toEqual({ rotated: true, kicked: false });
    expect(slab.x).toBe(4);
    expect(slab.y).toBe(10);
    expect(slab.internalRot).toBe(1);

    const r2 = tryRotateActive(grid, DEFAULT_PATTERNS.pieces, slab, -1);
    expect(r2).toEqual({ rotated: true, kicked: false });
    expect(slab.internalRot).toBe(0);
  });

  it('uses bottom-aligned ARS pivot for 3x2 and 4x2 slabs and limits upward floor kick to once per lowestY', () => {
    const grid = new Uint16Array(200);
    // N3x2 at right wall: upright rot 3 (dx 0..1) at x = 8 occupies cols 8..9, rows 10..12.
    const slab = makePiece('N3x2', 8, 10, 3);
    expect(canPlace(grid, DEFAULT_PATTERNS.pieces, 'N3x2', 8, 10, 3)).toBe(true);
    // Rotate CW -> flat rot 0 (dx 0..2, dy 1..2): nudges -1 to x = 7 (cols 7..9, rows 11..12, same bottom row 12!).
    const wallRes = tryRotateActive(grid, DEFAULT_PATTERNS.pieces, slab, 1);
    expect(wallRes).toEqual({ rotated: true, kicked: true });
    expect(slab.x).toBe(7);
    expect(slab.y).toBe(10);

    // Block row 17 col 4 so flat->upright needs upward floor kick (0, -1), then test single-use cap!
    const grid2 = new Uint16Array(200);
    // Put floor obstacles across row 18 cols 3..6 so neither (0,0), (-1,0), nor (+1,0) fits at y=16,
    // requiring the upward floor kick (0, -1) -> y=15!
    const lowSlab = makePiece('N3x2', 3, 16, 0);
    for (const c of [3, 4, 5, 6]) {
      grid2[18 * COLS + c] = packCell(CellKind.SIGNAL);
    }
    const fk1 = tryRotateActive(grid2, DEFAULT_PATTERNS.pieces, lowSlab, 1);
    expect(fk1).toEqual({ rotated: true, kicked: true });
    expect(lowSlab.y).toBe(15);
    expect(lowSlab.floorKickUsed).toBe(true);

    // Block (17, 3) so rotating back requires another floor kick while floorKickUsed is still true -> must refuse!
    grid2[17 * COLS + 3] = packCell(CellKind.SIGNAL);
    grid2[17 * COLS + 2] = packCell(CellKind.SIGNAL);
    grid2[17 * COLS + 6] = packCell(CellKind.SIGNAL);
    const fk2 = tryRotateActive(grid2, DEFAULT_PATTERNS.pieces, lowSlab, -1);
    expect(fk2.rotated).toBe(false);

    // Verify dropDistance to floor row 19 on empty col
    const emptyGrid = new Uint16Array(200);
    expect(dropDistance(emptyGrid, DEFAULT_PATTERNS.pieces, 'O', 2, 2, 0)).toBe(FLOOR_ROW - 3);
  });

  it('applies ARS wall nudges and single-use upward floor kick for N4x2 slabs', () => {
    const grid = new Uint16Array(200);
    // N4x2 upright rot 1 (dx 1..2, dy 0..3) at x = 7 occupies cols 8..9.
    // Rotate CW -> flat rot 2 (dx 0..3) nudges -1 to x = 6 (cols 6..9)!
    const n4Wall = makePiece('N4x2', 7, 10, 1);
    const wallRes = tryRotateActive(grid, DEFAULT_PATTERNS.pieces, n4Wall, 1);
    expect(wallRes).toEqual({ rotated: true, kicked: true });
    expect(n4Wall.x).toBe(6);
    expect(n4Wall.rot).toBe(2);

    // Block row 18 cols 2..7 so flat->upright (dy=3) at y=15 needs upward floor kick (0, -1) -> y=14!
    const fkGrid = new Uint16Array(200);
    for (let c = 2; c <= 7; c++) {
      fkGrid[18 * COLS + c] = packCell(CellKind.SIGNAL);
    }
    const n4Floor = makePiece('N4x2', 3, 15, 0);
    const fk1 = tryRotateActive(fkGrid, DEFAULT_PATTERNS.pieces, n4Floor, 1);
    expect(fk1).toEqual({ rotated: true, kicked: true });
    expect(n4Floor.y).toBe(14);
    expect(n4Floor.floorKickUsed).toBe(true);

    // Block row 17 across cols 2..7 so rotating back requires a second floor kick -> refused!
    for (let c = 2; c <= 7; c++) {
      fkGrid[17 * COLS + c] = packCell(CellKind.SIGNAL);
    }
    const fk2 = tryRotateActive(fkGrid, DEFAULT_PATTERNS.pieces, n4Floor, -1);
    expect(fk2.rotated).toBe(false);
  });

  it('applies SRS 5-test wall kicks for J, L, S, Z, and T polyominoes', () => {
    for (const shape of ['J', 'L', 'S', 'Z', 'T'] as const) {
      const grid = new Uint16Array(200);
      // rot 3 has cells in dx 0..1; at x = 0 occupies cols 0..1, and with col 2 blocked at y=10..12,
      // rotating 3 -> 0 (cells in dx 0..2) kicks left/up via SRS offset!
      // Test left wall kick: put piece in rot 1 (dx 1..2) at x = -1 (col 0..1);
      // rotating 1 -> 2 (dx 0..2) kicks +1 to x = 0!
      const piece = makePiece(shape, -1, 8, 1);
      expect(canPlace(grid, DEFAULT_PATTERNS.pieces, shape, -1, 8, 1)).toBe(true);
      const res = tryRotateActive(grid, DEFAULT_PATTERNS.pieces, piece, 1);
      expect(res.rotated, `${shape} 1->2 kick`).toBe(true);
      expect(res.kicked, `${shape} kicked flag`).toBe(true);
      expect(piece.rot).toBe(2);
      expect(piece.x).toBe(0);
    }
  });
});
