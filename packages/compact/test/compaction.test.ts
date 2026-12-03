import { describe, expect, it } from 'vitest';

import {
  COLS,
  CellKind,
  DEFAULT_PATTERNS,
  FLOOR_ROW,
  INPUT_COMPACT,
  INPUT_HARD_DROP,
  applyAnchorDamage,
  cellKind,
  countBoardSlag,
  createSim,
  executeCompaction,
  findCoupledHazardRow,
  isCellPrimed,
  packCell,
  refreshPrimedState,
  resolveConductiveRows,
  stepSim,
  syncQuarantineClearance,
} from '../src/index';

describe('Signal-Framed Containment & Compaction', () => {
  it('primes an orthogonal >= 4-cell Noise pocket only when capped across its entire top boundary', () => {
    const state = createSim({ seed: 7, tier: 0 });
    state.grid.fill(0);
    // Restore 3 anchors
    for (const a of state.anchors) {
      state.grid[FLOOR_ROW * COLS + a.col] = packCell(CellKind.ANCHOR, 2);
    }

    // Place 2x2 Noise at rows 17..18, cols 2..3
    for (const r of [17, 18]) {
      for (const c of [2, 3]) {
        state.grid[r * COLS + c] = packCell(CellKind.NOISE);
      }
    }
    // Partial lid (only col 2 capped at row 16) -> NOT primed!
    state.grid[16 * COLS + 2] = packCell(CellKind.SIGNAL);
    refreshPrimedState(state, DEFAULT_PATTERNS);
    expect(state.primed.chamberCount).toBe(0);
    expect(isCellPrimed(state.grid[17 * COLS + 2]!)).toBe(false);

    // Complete lid at row 16 col 3 -> PRIMED!
    state.grid[16 * COLS + 3] = packCell(CellKind.SIGNAL);
    refreshPrimedState(state, DEFAULT_PATTERNS);
    expect(state.primed.chamberCount).toBe(1);
    expect(state.primed.framedCells).toBe(4);
    expect(isCellPrimed(state.grid[17 * COLS + 2]!)).toBe(true);

    // Collapse yields 1x SUMMARY_T1 and drops Signal lid cleanly!
    const collapsed = executeCompaction(state, DEFAULT_PATTERNS);
    expect(collapsed).toBe(true);
    expect(state.totalSummaryT1).toBe(1);
    expect(state.totalSummaryT2).toBe(0);
  });

  it('awards superlinear Summary yields (8 cells -> T2, 10 cells -> 2x T2) and sanitizes enclosed Hazards (+1 tier)', () => {
    const state = createSim({ seed: 11, tier: 0 });
    state.grid.fill(0);
    // 3 Noise + 1 Hazard (4 cells) capped by Signal -> base 1x T1 upgraded by Hazard into 1x SUMMARY_T2!
    state.grid[18 * COLS + 2] = packCell(CellKind.NOISE);
    state.grid[18 * COLS + 3] = packCell(CellKind.NOISE);
    state.grid[17 * COLS + 2] = packCell(CellKind.NOISE);
    state.grid[17 * COLS + 3] = packCell(CellKind.HAZARD);
    state.grid[16 * COLS + 2] = packCell(CellKind.SIGNAL);
    state.grid[16 * COLS + 3] = packCell(CellKind.SIGNAL);

    refreshPrimedState(state, DEFAULT_PATTERNS);
    expect(state.primed.chamberCount).toBe(1);
    expect(state.primed.enclosedHazards).toBe(1);

    executeCompaction(state, DEFAULT_PATTERNS);
    expect(state.hazardsSanitized).toBe(1);
    expect(state.totalSummaryT2).toBe(1);
    expect(state.totalSummaryT1).toBe(0);

    // Now test 10-cell Noise chamber -> 2x SUMMARY_T2!
    const s2 = createSim({ seed: 12, tier: 0 });
    s2.grid.fill(0);
    for (const r of [17, 18]) {
      for (let c = 0; c < 5; c++) {
        s2.grid[r * COLS + c] = packCell(CellKind.NOISE);
      }
    }
    for (let c = 0; c < 5; c++) {
      s2.grid[16 * COLS + c] = packCell(CellKind.SIGNAL);
    }
    refreshPrimedState(s2, DEFAULT_PATTERNS);
    expect(s2.primed.framedNoiseCells).toBe(10);
    executeCompaction(s2, DEFAULT_PATTERNS);
    expect(s2.totalSummaryT2).toBe(2);
  });

  it('calcifies a Summary tile re-compacted a 3rd time into inert SLAG (Semantic Drift)', () => {
    const state = createSim({ seed: 19, tier: 0 });
    state.grid.fill(0);

    // Compaction 1: 4 Noise at cols 2..3 -> SUMMARY_T1 (gen 1) at row 19 col 2
    for (const r of [18, 19]) {
      for (const c of [2, 3]) state.grid[r * COLS + c] = packCell(CellKind.NOISE);
    }
    state.grid[17 * COLS + 2] = packCell(CellKind.SIGNAL);
    state.grid[17 * COLS + 3] = packCell(CellKind.SIGNAL);
    executeCompaction(state, DEFAULT_PATTERNS);
    expect(countBoardSlag(state.grid)).toBe(0);

    // Compaction 2 in same columns 2..3 above buried SUMMARY_T1: upgrades SUMMARY_T1 (gen 1) -> SUMMARY_T2 (gen 2)
    for (const r of [16, 17]) {
      for (const c of [2, 3]) state.grid[r * COLS + c] = packCell(CellKind.NOISE);
    }
    state.grid[15 * COLS + 2] = packCell(CellKind.SIGNAL);
    state.grid[15 * COLS + 3] = packCell(CellKind.SIGNAL);
    executeCompaction(state, DEFAULT_PATTERNS);
    expect(countBoardSlag(state.grid)).toBe(0);

    // Compaction 3 in same columns 2..3 above buried SUMMARY_T2: calcifies SUMMARY_T2 (gen 2) -> SLAG!
    for (const r of [14, 15]) {
      for (const c of [2, 3]) state.grid[r * COLS + c] = packCell(CellKind.NOISE);
    }
    state.grid[13 * COLS + 2] = packCell(CellKind.SIGNAL);
    state.grid[13 * COLS + 3] = packCell(CellKind.SIGNAL);
    executeCompaction(state, DEFAULT_PATTERNS);
    expect(countBoardSlag(state.grid)).toBeGreaterThanOrEqual(1);
  });

  it('conducts Row 19 clears through live Anchors, vaporizes Noise/Slag below Summary rows, repairs Cracked Anchors at Chain 2+, and fires 3x3 shatter blast', () => {
    const state = createSim({ seed: 23, tier: 0 });
    state.grid.fill(0);
    // Anchor 0 at col 1 is CRACKED (1 HP), others INTACT (2 HP)
    state.anchors[0].hp = 1;
    state.grid[FLOOR_ROW * COLS + 1] = packCell(CellKind.ANCHOR, 1);
    state.grid[FLOOR_ROW * COLS + 4] = packCell(CellKind.ANCHOR, 2);
    state.grid[FLOOR_ROW * COLS + 8] = packCell(CellKind.ANCHOR, 2);

    // Fill Row 19's 7 non-Anchor cols with 6 SIGNAL + 1 NOISE at col 0;
    // put a Signal at Row 17 col 0 so when Row 18's Summary shockwave vaporizes Row 19's Noise at col 0,
    // Row 17 col 0 drops into Row 19 col 0 and triggers a Chain 2 clear on Row 19!
    state.grid[FLOOR_ROW * COLS + 0] = packCell(CellKind.NOISE);
    for (const c of [2, 3, 5, 6, 7, 9]) {
      state.grid[FLOOR_ROW * COLS + c] = packCell(CellKind.SIGNAL);
    }
    // Row 18: full conductive row with 1x SUMMARY_T1 at col 0 (weight k = 1 -> vaporizes Row 19 col 0 Noise!)
    state.grid[18 * COLS + 0] = packCell(CellKind.SUMMARY_T1, 0, 1);
    for (let c = 1; c < COLS; c++) {
      state.grid[18 * COLS + c] = packCell(CellKind.SIGNAL);
    }
    // Row 17 col 0: SIGNAL waiting to drop into Row 19 col 0 after shockwave + clear!
    state.grid[17 * COLS + 0] = packCell(CellKind.SIGNAL);

    const out1 = resolveConductiveRows(state, DEFAULT_PATTERNS);
    expect(out1.clearedRows).toBe(1);
    expect(out1.summaryWeight).toBe(1);
    expect(out1.vaporizedCells).toBe(1);
    // Live Anchors on Row 19 were NOT consumed!
    expect(cellKind(state.grid[FLOOR_ROW * COLS + 1]!)).toBe(CellKind.ANCHOR);

    // Step through clear delay to trigger Chain 2 cascade & Cracked Anchor repair!
    state.chain = 1;
    state.phase = 'clear';
    state.clearTimer = 1;
    stepSim(state, 0, DEFAULT_PATTERNS);
    expect(state.chain).toBe(2);
    expect(state.anchors[0].hp).toBe(2);

    // Verify pressing Compact with un-sanitized Hazard on Anchor fractures 1 -> 0 HP and fires 3x3 relief blast!
    state.phase = 'active';
    state.anchors[2].hp = 1;
    state.grid[FLOOR_ROW * COLS + 8] = packCell(CellKind.ANCHOR, 1);
    // Surround col 8 rows 16..18 with Slag/Noise and put un-primed Hazard at (18, 8)
    for (let r = 16; r <= 18; r++) {
      for (const c of [7, 8, 9]) {
        state.grid[r * COLS + c] = packCell(CellKind.SLAG);
      }
    }
    state.grid[18 * COLS + 8] = packCell(CellKind.HAZARD);
    refreshPrimedState(state, DEFAULT_PATTERNS);
    state.prevMask = 0;
    stepSim(state, INPUT_COMPACT, DEFAULT_PATTERNS);

    expect(state.anchors[2].hp).toBe(0);
    // 3x3 blast cleared rows 16..18 cols 7..9!
    for (let r = 16; r <= 18; r++) {
      for (const c of [7, 8, 9]) {
        expect(cellKind(state.grid[r * COLS + c]!)).toBe(CellKind.EMPTY);
      }
    }
  });

  it('bloats SLAG on thrashDrift when compactHeat >= threshold and cools compactHeat per lock', () => {
    const state = createSim({ seed: 31, tier: 0 });
    state.grid.fill(0);
    for (const a of state.anchors) {
      state.grid[FLOOR_ROW * COLS + a.col] = packCell(CellKind.ANCHOR, 2);
    }
    state.compactHeat = DEFAULT_PATTERNS.compaction.compactHeatThrashThreshold;

    // 4-cell Noise chamber -> thrashDrift bloats to max(2, 4 - 1) = 3 SLAG tiles!
    for (const r of [17, 18]) {
      for (const c of [2, 3]) state.grid[r * COLS + c] = packCell(CellKind.NOISE);
    }
    state.grid[16 * COLS + 2] = packCell(CellKind.SIGNAL);
    state.grid[16 * COLS + 3] = packCell(CellKind.SIGNAL);
    refreshPrimedState(state, DEFAULT_PATTERNS);

    expect(executeCompaction(state, DEFAULT_PATTERNS)).toBe(true);
    expect(state.totalSlagMinted).toBe(3);
    expect(countBoardSlag(state.grid)).toBe(3);
    expect(state.compactHeat).toBe(
      Math.min(
        DEFAULT_PATTERNS.compaction.compactHeatMax,
        DEFAULT_PATTERNS.compaction.compactHeatThrashThreshold +
          DEFAULT_PATTERNS.compaction.compactHeatGain,
      ),
    );

    const heatBeforeLock = state.compactHeat;
    state.prevMask = 0;
    stepSim(state, INPUT_HARD_DROP, DEFAULT_PATTERNS);
    expect(state.compactHeat).toBe(
      heatBeforeLock - DEFAULT_PATTERNS.compaction.compactHeatCoolPerLock,
    );
  });

  it('places all minted tiles when a chamber wraps around a non-chamber SIGNAL overhang', () => {
    const state = createSim({ seed: 37, tier: 0 });
    state.grid.fill(0);
    for (const a of state.anchors) {
      state.grid[FLOOR_ROW * COLS + a.col] = packCell(CellKind.ANCHOR, 2);
    }
    state.compactHeat = DEFAULT_PATTERNS.compaction.compactHeatThrashThreshold;

    // 7-cell chamber in cols 2..3 wrapping around a SIGNAL overhang at (17, 2) -> bloats to 6 SLAG tiles
    state.grid[18 * COLS + 2] = packCell(CellKind.NOISE);
    state.grid[17 * COLS + 2] = packCell(CellKind.SIGNAL);
    state.grid[16 * COLS + 2] = packCell(CellKind.NOISE);
    state.grid[15 * COLS + 2] = packCell(CellKind.NOISE);
    state.grid[18 * COLS + 3] = packCell(CellKind.NOISE);
    state.grid[17 * COLS + 3] = packCell(CellKind.NOISE);
    state.grid[16 * COLS + 3] = packCell(CellKind.NOISE);
    state.grid[15 * COLS + 3] = packCell(CellKind.NOISE);
    state.grid[14 * COLS + 2] = packCell(CellKind.SIGNAL);
    state.grid[14 * COLS + 3] = packCell(CellKind.SIGNAL);

    refreshPrimedState(state, DEFAULT_PATTERNS);
    expect(state.primed.chamberCount).toBe(1);
    expect(state.primed.framedCells).toBe(7);

    expect(executeCompaction(state, DEFAULT_PATTERNS)).toBe(true);
    expect(state.totalSlagMinted).toBe(6);
    expect(countBoardSlag(state.grid)).toBe(6);
  });

  it('couples buffer-row Hazards (rows 0..3), neutralizes quarantined Hazards on conductive clears, and emits quarantine_clear', () => {
    const state = createSim({ seed: 43, tier: 0 });
    state.grid.fill(0);
    state.grid[FLOOR_ROW * COLS + 1] = packCell(CellKind.ANCHOR, 2);
    state.grid[FLOOR_ROW * COLS + 4] = packCell(CellKind.ANCHOR, 2);
    state.grid[FLOOR_ROW * COLS + 8] = packCell(CellKind.ANCHOR, 2);

    // Unbroken conductive SIGNAL column in col 1 from row 18 up to row 4, with HAZARD at buffer row 3!
    for (let r = 4; r <= 18; r++) {
      state.grid[r * COLS + 1] = packCell(CellKind.SIGNAL);
    }
    state.grid[3 * COLS + 1] = packCell(CellKind.HAZARD);
    expect(findCoupledHazardRow(state.grid, 1)).toBe(3);

    state.anchors[0].quarantineLocks = 2;
    state.anchors[0].quarantineRow = 3;

    // Complete conductive row 3 across all other columns -> neutralizes quarantined Hazard at (3, 1)!
    for (let c = 0; c < COLS; c++) {
      if (c !== 1) state.grid[3 * COLS + c] = packCell(CellKind.SIGNAL);
    }

    const cleared = resolveConductiveRows(state, DEFAULT_PATTERNS);
    expect(cleared.clearedRows).toBe(1);
    expect(cellKind(state.grid[3 * COLS + 1]!)).toBe(CellKind.EMPTY);

    state.events = [];
    syncQuarantineClearance(state);
    expect(state.anchors[0].quarantineLocks).toBe(0);
    expect(state.anchors[0].quarantineRow).toBe(-1);
    expect(state.events).toContainEqual({ kind: 'quarantine_clear', col: 1 });
  });

  it('reports anchor_loss and drift top-out causes accurately', () => {
    const lossSim = createSim({ seed: 47, tier: 0 });
    lossSim.anchors[0].hp = 0;
    lossSim.anchors[1].hp = 0;
    lossSim.anchors[2].hp = 1;
    lossSim.grid[FLOOR_ROW * COLS + 1] = 0;
    lossSim.grid[FLOOR_ROW * COLS + 4] = 0;
    lossSim.grid[FLOOR_ROW * COLS + 8] = packCell(CellKind.ANCHOR, 1);
    applyAnchorDamage(lossSim, 2, DEFAULT_PATTERNS);
    expect(lossSim.phase).toBe('over');
    expect(lossSim.topOutCause).toBe('anchor_loss');
    expect(lossSim.events).toContainEqual({ kind: 'top_out', cause: 'anchor_loss' });

    const driftSim = createSim({ seed: 53, tier: 0 });
    for (let c = 0; c < DEFAULT_PATTERNS.compaction.driftTopOutMinSlag; c++) {
      driftSim.grid[18 * COLS + c] = packCell(CellKind.SLAG);
    }
    driftSim.active = {
      shape: 'O',
      pieceClass: 'SIGNAL',
      x: 4,
      y: 0,
      subY: 0,
      rot: 0,
      internalRot: 0,
      subTag: 0,
      lockTimer: 0,
      resetsUsed: 0,
      lowestY: 0,
      floorKickUsed: false,
    };
    // Support O piece above visible skyline (rows 0..1) by placing SIGNAL at row 2 cols 4..5
    driftSim.grid[2 * COLS + 4] = packCell(CellKind.SIGNAL);
    driftSim.grid[2 * COLS + 5] = packCell(CellKind.SIGNAL);
    driftSim.prevMask = 0;
    stepSim(driftSim, INPUT_HARD_DROP, DEFAULT_PATTERNS);
    expect(driftSim.phase).toBe('over');
    expect(driftSim.topOutCause).toBe('drift');
  });

  it('runs mid-air Compact clear cascades with immediate quarantine sync and resumeActiveAfterClear', () => {
    const state = createSim({ seed: 59, tier: 0 });
    state.grid.fill(0);
    for (const a of state.anchors) {
      state.grid[FLOOR_ROW * COLS + a.col] = packCell(CellKind.ANCHOR, 2);
    }
    state.active = {
      shape: 'O',
      pieceClass: 'SIGNAL',
      x: 0,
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

    // Row 18: SIGNAL at 0,1,4,5,6,7,9; quarantined HAZARD at (18,8); chamber NOISE at 2,3
    for (const c of [0, 1, 4, 5, 6, 7, 9]) state.grid[18 * COLS + c] = packCell(CellKind.SIGNAL);
    state.grid[18 * COLS + 8] = packCell(CellKind.HAZARD);
    state.anchors[2].quarantineLocks = 2;
    state.anchors[2].quarantineRow = 18;

    // Row 17: SIGNAL at 0,1,4,6,7,8,9; NOISE at 2,3; EMPTY at 5
    for (const c of [0, 1, 4, 6, 7, 8, 9]) state.grid[17 * COLS + c] = packCell(CellKind.SIGNAL);
    state.grid[17 * COLS + 2] = packCell(CellKind.NOISE);
    state.grid[17 * COLS + 3] = packCell(CellKind.NOISE);
    state.grid[18 * COLS + 2] = packCell(CellKind.NOISE);
    state.grid[18 * COLS + 3] = packCell(CellKind.NOISE);

    // Roof lids at (16, 2..3) + cascade triggers at (15, 2..3) and (16, 5)
    state.grid[16 * COLS + 2] = packCell(CellKind.SIGNAL);
    state.grid[16 * COLS + 3] = packCell(CellKind.SIGNAL);
    state.grid[15 * COLS + 2] = packCell(CellKind.SIGNAL);
    state.grid[15 * COLS + 3] = packCell(CellKind.SIGNAL);
    state.grid[16 * COLS + 5] = packCell(CellKind.SIGNAL);

    refreshPrimedState(state, DEFAULT_PATTERNS);
    state.prevMask = 0;
    stepSim(state, INPUT_COMPACT, DEFAULT_PATTERNS);

    expect(state.phase).toBe('clear');
    expect(state.resumeActiveAfterClear).toBe(true);
    expect(state.linesCleared).toBe(1);
    // Post-compact clear must synchronize quarantine clearance immediately (not wait for clearTimer!)
    expect(state.anchors[2].quarantineLocks).toBe(0);
    expect(state.anchors[2].quarantineRow).toBe(-1);

    // Drain lineSweepTicks -> Chain 2 cascade clears row 18!
    for (let t = 0; t < DEFAULT_PATTERNS.physics.lineSweepTicks; t++) {
      stepSim(state, 0, DEFAULT_PATTERNS);
    }
    expect(state.phase).toBe('clear');
    expect(state.chain).toBe(2);
    expect(state.linesCleared).toBe(2);

    // Drain cascadeStepTicks -> active piece resumes cleanly!
    for (let t = 0; t < DEFAULT_PATTERNS.physics.cascadeStepTicks; t++) {
      stepSim(state, 0, DEFAULT_PATTERNS);
    }
    expect(state.phase).toBe('active');
    expect(state.resumeActiveAfterClear).toBe(false);
    expect(state.active).not.toBeNull();
  });

  it('guards active piece against settled overhangs after post-Compact clear and shatter blast, nudging up or topping out', () => {
    // 1. Nudge upward when overhangs settle into state.active after post-Compact clear
    const nudgeSim = createSim({ seed: 61, tier: 0 });
    nudgeSim.grid.fill(0);
    for (const a of nudgeSim.anchors) {
      nudgeSim.grid[FLOOR_ROW * COLS + a.col] = packCell(CellKind.ANCHOR, 2);
    }
    nudgeSim.grid[FLOOR_ROW * COLS + 0] = packCell(CellKind.SIGNAL);
    for (const c of [0, 1, 4, 5, 6, 7, 8, 9]) {
      nudgeSim.grid[18 * COLS + c] = packCell(CellKind.SIGNAL);
    }
    for (let r = 15; r <= 17; r++) {
      nudgeSim.grid[r * COLS + 0] = packCell(CellKind.SIGNAL);
      nudgeSim.grid[r * COLS + 1] = packCell(CellKind.SIGNAL);
    }
    // Overhang above active piece (active at y=13..14, overhangs at rows 11..12)
    nudgeSim.grid[11 * COLS + 0] = packCell(CellKind.SIGNAL);
    nudgeSim.grid[11 * COLS + 1] = packCell(CellKind.SIGNAL);
    nudgeSim.grid[12 * COLS + 0] = packCell(CellKind.SIGNAL);
    nudgeSim.grid[12 * COLS + 1] = packCell(CellKind.SIGNAL);
    nudgeSim.active = {
      shape: 'O',
      pieceClass: 'SIGNAL',
      x: 0,
      y: 13,
      subY: 0,
      rot: 0,
      internalRot: 0,
      subTag: 0,
      lockTimer: 0,
      resetsUsed: 0,
      lowestY: 13,
      floorKickUsed: false,
    };
    for (const r of [17, 18]) {
      for (const c of [2, 3]) nudgeSim.grid[r * COLS + c] = packCell(CellKind.NOISE);
    }
    nudgeSim.grid[16 * COLS + 2] = packCell(CellKind.SIGNAL);
    nudgeSim.grid[16 * COLS + 3] = packCell(CellKind.SIGNAL);
    refreshPrimedState(nudgeSim, DEFAULT_PATTERNS);
    nudgeSim.prevMask = 0;

    stepSim(nudgeSim, INPUT_COMPACT, DEFAULT_PATTERNS);
    expect(nudgeSim.phase).toBe('clear');
    for (let t = 0; t < DEFAULT_PATTERNS.physics.lineSweepTicks; t++) {
      stepSim(nudgeSim, 0, DEFAULT_PATTERNS);
    }
    expect(nudgeSim.phase).toBe('active');
    expect(nudgeSim.active).not.toBeNull();
    // Overhangs dropped onto rows 14..15, so active nudged up from y=13 to y=12 (zero overlap!)
    expect(nudgeSim.active!.y).toBe(12);
    expect(cellKind(nudgeSim.grid[14 * COLS + 0]!)).toBe(CellKind.SIGNAL);
    expect(cellKind(nudgeSim.grid[12 * COLS + 0]!)).toBe(CellKind.EMPTY);
    expect(cellKind(nudgeSim.grid[13 * COLS + 0]!)).toBe(CellKind.EMPTY);

    // 2. Top out deterministically when settled overhang leaves no valid position above (N4x2 at y=0, dy=2..3)
    const lockOutSim = createSim({ seed: 67, tier: 0 });
    lockOutSim.grid.fill(0);
    for (const a of lockOutSim.anchors) {
      lockOutSim.grid[FLOOR_ROW * COLS + a.col] = packCell(CellKind.ANCHOR, 2);
    }
    for (const c of [5, 6, 7]) {
      lockOutSim.grid[FLOOR_ROW * COLS + c] = packCell(CellKind.SIGNAL);
    }
    for (const c of [0, 1, 4, 5, 6, 7, 8, 9]) {
      lockOutSim.grid[18 * COLS + c] = packCell(CellKind.SIGNAL);
    }
    for (const c of [4, 5, 6, 7]) {
      for (let r = 4; r <= 17; r++) {
        lockOutSim.grid[r * COLS + c] = packCell(CellKind.SIGNAL);
      }
      // Overhang above N4x2 (active occupies rows 2..3): after row 18 clears, rows 3..18 fill!
      for (const r of [0, 1]) {
        lockOutSim.grid[r * COLS + c] = packCell(CellKind.SIGNAL);
      }
    }
    lockOutSim.active = {
      shape: 'N4x2',
      pieceClass: 'NOISE',
      x: 4,
      y: 0,
      subY: 0,
      rot: 0,
      internalRot: 0,
      subTag: 0,
      lockTimer: 0,
      resetsUsed: 0,
      lowestY: 0,
      floorKickUsed: false,
    };
    for (const r of [17, 18]) {
      for (const c of [2, 3]) lockOutSim.grid[r * COLS + c] = packCell(CellKind.NOISE);
    }
    lockOutSim.grid[16 * COLS + 2] = packCell(CellKind.SIGNAL);
    lockOutSim.grid[16 * COLS + 3] = packCell(CellKind.SIGNAL);
    refreshPrimedState(lockOutSim, DEFAULT_PATTERNS);
    lockOutSim.prevMask = 0;

    stepSim(lockOutSim, INPUT_COMPACT, DEFAULT_PATTERNS);
    for (let t = 0; t < DEFAULT_PATTERNS.physics.lineSweepTicks; t++) {
      stepSim(lockOutSim, 0, DEFAULT_PATTERNS);
    }
    expect(lockOutSim.phase).toBe('over');
    expect(lockOutSim.active).toBeNull();

    // 3. Shatter blast settleColumnFrom dropping overhangs onto state.active nudges cleanly
    const shatterSim = createSim({ seed: 71, tier: 0 });
    shatterSim.grid.fill(0);
    shatterSim.anchors[0].hp = 2;
    shatterSim.anchors[1].hp = 2;
    shatterSim.anchors[2].hp = 1;
    shatterSim.grid[FLOOR_ROW * COLS + 1] = packCell(CellKind.ANCHOR, 2);
    shatterSim.grid[FLOOR_ROW * COLS + 4] = packCell(CellKind.ANCHOR, 2);
    shatterSim.grid[FLOOR_ROW * COLS + 8] = packCell(CellKind.ANCHOR, 1);
    shatterSim.grid[18 * COLS + 8] = packCell(CellKind.HAZARD);
    // Overhangs at rows 10..12 cols 7..8 drop to 13..15 (rows 16..18 blasted) into active at y=14!
    for (const r of [10, 11, 12]) {
      shatterSim.grid[r * COLS + 7] = packCell(CellKind.SIGNAL);
      shatterSim.grid[r * COLS + 8] = packCell(CellKind.SIGNAL);
    }
    shatterSim.active = {
      shape: 'O',
      pieceClass: 'SIGNAL',
      x: 7,
      y: 14,
      subY: 0,
      rot: 0,
      internalRot: 0,
      subTag: 0,
      lockTimer: 0,
      resetsUsed: 0,
      lowestY: 14,
      floorKickUsed: false,
    };
    refreshPrimedState(shatterSim, DEFAULT_PATTERNS);
    shatterSim.prevMask = 0;
    stepSim(shatterSim, INPUT_COMPACT, DEFAULT_PATTERNS);
    expect(shatterSim.anchors[2].hp).toBe(0);
    expect(shatterSim.phase).toBe('active');
    expect(shatterSim.active).not.toBeNull();
    expect(shatterSim.active!.y).toBeLessThanOrEqual(15);
    // Verify active no longer overlaps any settled grid cell
    expect(cellKind(shatterSim.grid[shatterSim.active!.y * COLS + 7]!)).toBe(CellKind.EMPTY);
    expect(cellKind(shatterSim.grid[(shatterSim.active!.y + 1) * COLS + 7]!)).toBe(CellKind.EMPTY);
  });

  it('resolves conductive rows completed by Anchor quarantine expiry or un-sanitized Compact fracture', () => {
    // 1. Quarantine expiry in lockActivePiece drops (16, 4) SIGNAL into (17, 4), completing row 17
    const qSim = createSim({ seed: 73, tier: 0 });
    qSim.grid.fill(0);
    for (const a of qSim.anchors) {
      qSim.grid[FLOOR_ROW * COLS + a.col] = packCell(CellKind.ANCHOR, 2);
    }
    qSim.anchors[1].quarantineLocks = 1;
    qSim.anchors[1].quarantineRow = 18;
    qSim.grid[18 * COLS + 0] = packCell(CellKind.NOISE);
    qSim.grid[18 * COLS + 4] = packCell(CellKind.HAZARD);
    qSim.grid[17 * COLS + 4] = packCell(CellKind.NOISE);
    qSim.grid[16 * COLS + 4] = packCell(CellKind.SIGNAL);
    for (let c = 0; c < COLS; c++) {
      if (c !== 4) qSim.grid[17 * COLS + c] = packCell(CellKind.SIGNAL);
    }
    qSim.active = {
      shape: 'O',
      pieceClass: 'SIGNAL',
      x: 0,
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
    qSim.prevMask = 0;
    stepSim(qSim, INPUT_HARD_DROP, DEFAULT_PATTERNS);
    expect(qSim.anchors[1].hp).toBe(1);
    expect(qSim.phase).toBe('clear');
    expect(qSim.linesCleared).toBe(1);

    // 2. Un-sanitized INPUT_COMPACT fracture in stepSim settles (16, 4) SIGNAL into (17, 4), completing row 17
    const fSim = createSim({ seed: 79, tier: 0 });
    fSim.grid.fill(0);
    for (const a of fSim.anchors) {
      fSim.grid[FLOOR_ROW * COLS + a.col] = packCell(CellKind.ANCHOR, 2);
    }
    fSim.grid[18 * COLS + 0] = packCell(CellKind.NOISE);
    fSim.grid[18 * COLS + 4] = packCell(CellKind.HAZARD);
    fSim.grid[17 * COLS + 4] = packCell(CellKind.NOISE);
    fSim.grid[16 * COLS + 4] = packCell(CellKind.SIGNAL);
    for (let c = 0; c < COLS; c++) {
      if (c !== 4) fSim.grid[17 * COLS + c] = packCell(CellKind.SIGNAL);
    }
    refreshPrimedState(fSim, DEFAULT_PATTERNS);
    fSim.prevMask = 0;
    stepSim(fSim, INPUT_COMPACT, DEFAULT_PATTERNS);
    expect(fSim.anchors[1].hp).toBe(1);
    expect(fSim.phase).toBe('clear');
    expect(fSim.linesCleared).toBe(1);
    expect(fSim.resumeActiveAfterClear).toBe(true);
  });
});
