import { describe, expect, it } from 'vitest';

import {
  BUFFER_ROWS,
  COLS,
  CellKind,
  DEFAULT_PATTERNS,
  FLOOR_ROW,
  INPUT_COMPACT,
  INPUT_HARD_DROP,
  INPUT_LEFT,
  INPUT_ROTATE_CW,
  INPUT_SOFT_DROP,
  applyDynamicFairnessGuards,
  cellKind,
  createSim,
  getPreviewWindow,
  packCell,
  stepSim,
  surgeRadixGlyphs,
} from '../src/index';

describe('Dual-Stream Quota Scheduler & 4 Fairness Invariants', () => {
  it('enforces Invariant 1 (Clean Opening Quartet) and Invariant 2 (Anti-Flood Slab Guard) across 600 draws', () => {
    for (let seed = 1; seed <= 12; seed++) {
      const state = createSim({ seed, tier: 2 });
      // Active piece is draw 1; queue[0..2] are draws 2..4
      const opening = [
        state.active!.shape,
        state.queue[0]!.shape,
        state.queue[1]!.shape,
        state.queue[2]!.shape,
      ];
      const openingClasses = [
        state.active!.pieceClass,
        state.queue[0]!.pieceClass,
        state.queue[1]!.pieceClass,
        state.queue[2]!.pieceClass,
      ];
      expect(openingClasses).toEqual(['SIGNAL', 'SIGNAL', 'SIGNAL', 'SIGNAL']);
      for (const s of opening) {
        expect(DEFAULT_PATTERNS.pieces.openingPool).toContain(s);
      }

      // Fuzz 600 draws across 12-bag boundaries and surge injections
      let consecutiveNoise = 0;
      let prevWide = false;
      for (let d = 0; d < 600; d++) {
        if (d % 25 === 0) state.surgePending = true;
        applyDynamicFairnessGuards(state, DEFAULT_PATTERNS);
        const drawn = state.queue.shift()!;
        if (drawn.pieceClass === 'NOISE') {
          consecutiveNoise += 1;
          expect(consecutiveNoise).toBeLessThanOrEqual(2);
          const wide = drawn.shape === 'N3x2' || drawn.shape === 'N4x2';
          expect(prevWide && wide).toBe(false);
          prevWide = wide;
        } else {
          consecutiveNoise = 0;
          prevWide = false;
        }
      }
    }
  });

  it('masks Disguised Hazards in NEXT+1 and NEXT+2 and unmasks them upon entering NEXT', () => {
    const state = createSim({ seed: 99, tier: 1 });
    state.queue[0] = { shape: 'T', pieceClass: 'HAZARD', subTag: 2 };
    state.queue[1] = { shape: 'J', pieceClass: 'HAZARD', subTag: 1 };
    state.queue[2] = { shape: 'L', pieceClass: 'HAZARD', subTag: 3 };

    const [p0, p1, p2] = getPreviewWindow(state);
    expect(p0.visibleClass).toBe('HAZARD');
    expect(p0.masked).toBe(false);
    expect(p1.visibleClass).toBe('SIGNAL');
    expect(p1.masked).toBe(true);
    expect(p2.visibleClass).toBe('SIGNAL');
    expect(p2.masked).toBe(true);
  });

  it('enforces Invariant 3 (High-Gravity Anchor Shield) and Invariant 4 (Height-Triggered Signal Relief)', () => {
    const state = createSim({ seed: 55, tier: 3 }); // master starts at >= 1G
    // Stack Signal up to row 5 (only 1 open air row: row 4) above all 3 live Anchors [1, 4, 8]
    for (const col of [1, 4, 8]) {
      for (let r = 5; r < FLOOR_ROW; r++) {
        state.grid[r * COLS + col] = packCell(CellKind.SIGNAL);
      }
    }
    state.queue[0] = { shape: 'S', pieceClass: 'HAZARD', subTag: 0 };
    state.queue[1] = { shape: 'Z', pieceClass: 'HAZARD', subTag: 0 };
    state.queue[2] = { shape: 'I', pieceClass: 'SIGNAL', subTag: 0 };
    state.queue[3] = { shape: 'T', pieceClass: 'SIGNAL', subTag: 2 };

    applyDynamicFairnessGuards(state, DEFAULT_PATTERNS);
    expect(state.queue[0]!.pieceClass).toBe('SIGNAL');
    expect(state.queue[1]!.pieceClass).toBe('SIGNAL');

    // Now test Invariant 4: visible height >= 12 (row <= 7) + >= 6 unframed Noise -> wide Signal in <= 2 draws!
    const reliefState = createSim({ seed: 56, tier: 0 });
    reliefState.grid[7 * COLS + 0] = packCell(CellKind.SIGNAL);
    for (let c = 0; c < 6; c++) {
      reliefState.grid[18 * COLS + c] = packCell(CellKind.NOISE);
    }
    reliefState.queue[0] = { shape: 'O', pieceClass: 'SIGNAL', subTag: 1 };
    reliefState.queue[1] = { shape: 'S', pieceClass: 'SIGNAL', subTag: 3 };
    reliefState.queue[2] = { shape: 'I', pieceClass: 'SIGNAL', subTag: 0 };

    applyDynamicFairnessGuards(reliefState, DEFAULT_PATTERNS);
    const hasWideInTwo = [reliefState.queue[0]!, reliefState.queue[1]!].some(
      (q) => q.pieceClass === 'SIGNAL' && ['I', 'T', 'J', 'L'].includes(q.shape),
    );
    expect(hasWideInTwo).toBe(true);
  });
});

describe('60 Hz Intra-Frame Timing, DAS/IRS Preservation, Quarantine & TGM 99% Gate', () => {
  it('suppresses horizontal shift on spawn frame 0 while preserving DAS charge and applying IRS across ARE', () => {
    const state = createSim({ seed: 101, tier: 0, dasOverride: 6, arrOverride: 1 });
    // Hard drop first piece immediately to enter ARE
    stepSim(state, INPUT_HARD_DROP);
    expect(state.phase).toBe('are');

    const areTicks = state.areTimer;
    // Hold LEFT + ROTATE_CW throughout ARE so DAS reaches full charge (6) and IRS rotates next piece to rot 1!
    for (let i = 0; i < areTicks - 1; i++) {
      stepSim(state, INPUT_LEFT | INPUT_ROTATE_CW);
      expect(state.phase).toBe('are');
    }
    expect(state.dasCharge).toBe(6);

    // Next tick spawns piece on frame 0: IRS applies rot 1 (unless O/N2x2), horizontal shift is suppressed on frame 0!
    const expectedShape = state.queue[0]!.shape;
    const expectedSpawnX = DEFAULT_PATTERNS.pieces.shapes[expectedShape].spawnX;
    stepSim(state, INPUT_LEFT | INPUT_ROTATE_CW);
    expect(state.phase).toBe('active');
    expect(state.active!.x).toBe(expectedSpawnX);
    if (expectedShape !== 'O') {
      expect(state.active!.rot).toBe(1);
    }

    // On frame 1 after spawn, preserved DAS shifts piece left immediately!
    stepSim(state, INPUT_LEFT);
    expect(state.active!.x).toBe(expectedSpawnX - 1);
  });

  it('starts a 2-piece Anchor quarantine when a Hazard lands atop a live Anchor and damages after 2 locks if unneutralized', () => {
    const state = createSim({ seed: 202, tier: 0 });
    // Turn active piece into a single-column drop onto Anchor col 4 by placing O-Hazard at x=4
    state.active = {
      shape: 'O',
      pieceClass: 'HAZARD',
      x: 4,
      y: 2,
      subY: 0,
      rot: 0,
      internalRot: 0,
      subTag: 0,
      lockTimer: 0,
      resetsUsed: 0,
      lowestY: 2,
      floorKickUsed: false,
    };
    stepSim(state, INPUT_HARD_DROP);
    // Anchor 1 (col 4) now has quarantineLocks === 2 and still 2 HP!
    expect(state.anchors[1].hp).toBe(2);
    expect(state.anchors[1].quarantineLocks).toBe(2);

    const isAre = () => state.phase === 'are';
    // Advance past ARE and drop Piece +1 cleanly on left wall (col 0): quarantine ticks 2 -> 1
    while (isAre()) stepSim(state, INPUT_LEFT);
    state.active!.x = 0;
    state.prevMask = 0;
    stepSim(state, INPUT_HARD_DROP);
    expect(state.anchors[1].hp).toBe(2);
    expect(state.anchors[1].quarantineLocks).toBe(1);

    // Advance past ARE and drop Piece +2 cleanly on left wall (col 0): quarantine expires -> Anchor 1 takes -1 HP!
    while (isAre()) stepSim(state, 0);
    state.active!.x = 0;
    state.prevMask = 0;
    stepSim(state, INPUT_HARD_DROP);
    expect(state.anchors[1].hp).toBe(1);
    expect(state.anchors[1].quarantineLocks).toBe(0);
  });

  it('holds Epoch progress at the 99% gate on passive piece locks until a line clear or Compact crosses into the next Epoch', () => {
    const state = createSim({ seed: 303, tier: 0 });
    const needed = DEFAULT_PATTERNS.epochs.epochs[0]!.pointsNeeded;
    state.epochPoints = needed - 2;

    // Lock 1st piece -> reaches gate (needed - 1) and emits epoch_gate
    stepSim(state, INPUT_HARD_DROP);
    expect(state.epochIndex).toBe(0);
    expect(state.epochPoints).toBe(needed - 1);
    expect(state.epochGateReached).toBe(true);

    const isAre = () => state.phase === 'are';
    // Lock 2nd piece without clearing -> stays clamped at gate (needed - 1)!
    while (isAre()) stepSim(state, 0);
    state.active!.x = 7;
    state.prevMask = 0;
    stepSim(state, INPUT_HARD_DROP);
    expect(state.epochIndex).toBe(0);
    expect(state.epochPoints).toBe(needed - 1);

    // Prime a 4-cell Noise chamber and fire buffered Compact -> crosses gate into Epoch 1!
    while (isAre()) stepSim(state, 0);
    for (const r of [17, 18]) {
      for (const c of [2, 3]) state.grid[r * COLS + c] = packCell(CellKind.NOISE);
    }
    state.grid[16 * COLS + 2] = packCell(CellKind.SIGNAL);
    state.grid[16 * COLS + 3] = packCell(CellKind.SIGNAL);
    // Soft drop 1 tick and trigger Compact
    stepSim(state, INPUT_SOFT_DROP);
    // Refresh primed via a clean lock or prime directly:
    state.primed = {
      chamberCount: 1,
      framedCells: 4,
      framedNoiseCells: 4,
      enclosedT1: 0,
      enclosedT2: 0,
      enclosedHazards: 0,
    };
    state.prevMask = 0;
    stepSim(state, INPUT_COMPACT);
    expect(state.epochIndex).toBe(1);

    // Also verify Puyo radix surge glyph decomposition (Slab=6, Bar=3, Dot=1)
    state.surgeProgress = 11;
    state.surgePending = false;
    expect(surgeRadixGlyphs(state)).toEqual({ slabs: 1, bars: 1, dots: 2, imminent: false });
    expect(cellKind(state.grid[BUFFER_ROWS * COLS] ?? 0)).toBeDefined();
  });
});
