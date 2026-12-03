import { describe, expect, it } from 'vitest';

import {
  COLS,
  CellKind,
  DEFAULT_PATTERNS,
  FLOOR_ROW,
  INPUT_COMPACT,
  cellKind,
  countBoardSlag,
  createSim,
  executeCompaction,
  isCellPrimed,
  packCell,
  refreshPrimedState,
  resolveConductiveRows,
  stepSim,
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
});
