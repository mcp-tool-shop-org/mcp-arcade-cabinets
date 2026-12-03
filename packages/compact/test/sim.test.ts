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
  INPUT_RIGHT,
  INPUT_ROTATE_CW,
  INPUT_SOFT_DROP,
  applyDynamicFairnessGuards,
  cellKind,
  cloneSim,
  computeStateHash,
  createBot,
  createSim,
  decodeReplayPacket,
  encodeReplayPacket,
  fillQueue,
  getPreviewWindow,
  packCell,
  refreshPrimedState,
  ReplayRecorder,
  runBotEpisode,
  runReplay,
  stepSim,
  surgeRadixGlyphs,
  type BotName,
  type Tier,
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

  it('enforces DCD delay when arrOverride=0 and caps lateral move-resets for Signal (14) and Slabs (7)', () => {
    // 1. arrOverride=0 DCD timing: hold LEFT across ARE so DAS charges to 6, spawn has dcdTimer=1
    const dcdSim = createSim({ seed: 401, tier: 0, dasOverride: 6, arrOverride: 0 });
    stepSim(dcdSim, INPUT_HARD_DROP);
    while (dcdSim.phase === 'are' && dcdSim.areTimer > 1) {
      stepSim(dcdSim, INPUT_LEFT);
    }
    expect(dcdSim.dasCharge).toBe(6);
    // Spawn tick: dcdTimer initialized to 1, horizontal shift suppressed on frame 0
    stepSim(dcdSim, INPUT_LEFT);
    expect(dcdSim.phase).toBe('active');
    expect(dcdSim.dcdTimer).toBe(1);
    const spawnX = dcdSim.active!.x;
    // Frame 1 with arrOverride=0 & full DAS: DCD consumes 1 tick without teleporting!
    stepSim(dcdSim, INPUT_LEFT);
    expect(dcdSim.dcdTimer).toBe(0);
    expect(dcdSim.active!.x).toBe(spawnX);
    // Frame 2: DCD expired -> arrOverride=0 snaps across COLS to the left wall!
    stepSim(dcdSim, INPUT_LEFT);
    expect(dcdSim.active!.x).toBe(0);

    // 2. Move-reset caps: Signal = 14, Noise Slab = 7
    const sigSim = createSim({ seed: 402, tier: 0 });
    sigSim.active = {
      shape: 'O',
      pieceClass: 'SIGNAL',
      x: 4,
      y: 17,
      subY: 0,
      rot: 0,
      internalRot: 0,
      subTag: 0,
      lockTimer: 0,
      resetsUsed: 0,
      lowestY: 17,
      floorKickUsed: false,
    };
    const maxSigResets = DEFAULT_PATTERNS.physics.signalMoveResets;
    for (let m = 0; m < maxSigResets; m++) {
      sigSim.active!.lockTimer = 10;
      sigSim.prevMask = 0;
      stepSim(sigSim, m % 2 === 0 ? INPUT_LEFT : INPUT_RIGHT);
      expect(sigSim.active!.resetsUsed).toBe(m + 1);
      // Reset to 0 in Step 3 then incremented to 1 in Step 5
      expect(sigSim.active!.lockTimer).toBe(1);
    }
    // 15th grounded move does NOT increment resetsUsed or reset lockTimer!
    sigSim.active!.lockTimer = 10;
    sigSim.prevMask = 0;
    stepSim(sigSim, INPUT_LEFT);
    expect(sigSim.active!.resetsUsed).toBe(maxSigResets);
    expect(sigSim.active!.lockTimer).toBe(11);

    const slabSim = createSim({ seed: 403, tier: 0 });
    slabSim.active = {
      shape: 'N2x2',
      pieceClass: 'NOISE',
      x: 4,
      y: 17,
      subY: 0,
      rot: 0,
      internalRot: 0,
      subTag: 0,
      lockTimer: 0,
      resetsUsed: 0,
      lowestY: 17,
      floorKickUsed: false,
    };
    const maxSlabResets = DEFAULT_PATTERNS.physics.slabMoveResets;
    for (let m = 0; m < maxSlabResets; m++) {
      slabSim.active!.lockTimer = 10;
      slabSim.prevMask = 0;
      stepSim(slabSim, m % 2 === 0 ? INPUT_LEFT : INPUT_RIGHT);
      expect(slabSim.active!.resetsUsed).toBe(m + 1);
      expect(slabSim.active!.lockTimer).toBe(1);
    }
    slabSim.active!.lockTimer = 10;
    slabSim.prevMask = 0;
    stepSim(slabSim, INPUT_LEFT);
    expect(slabSim.active!.resetsUsed).toBe(maxSlabResets);
    expect(slabSim.active!.lockTimer).toBe(11);
  });

  it('caps consecutive NOISE at 2 across heavy Epoch 9 bag boundaries and preserves queue integrity in Invariant 4', () => {
    // Test cross-bag boundary tail repair in Epoch 9 (6 NOISE + 6 non-NOISE) when trailingNoiseRun is 2 or 1
    for (let seed = 1; seed <= 40; seed++) {
      for (const initialRun of [1, 2]) {
        const s = createSim({ seed, tier: 3 });
        s.epochIndex = DEFAULT_PATTERNS.epochs.epochs.length - 1;
        s.drawsTotal = 10;
        s.queue = [];
        s.pacingBag = [];
        s.noiseSlabBag = [];
        s.trailingNoiseRun = initialRun;
        s.lastWasWideSlab = false;

        fillQueue(s, DEFAULT_PATTERNS, 24);
        let run = initialRun;
        for (const piece of s.queue) {
          if (piece.pieceClass === 'NOISE') {
            run += 1;
            expect(run, `seed=${seed}, initialRun=${initialRun}`).toBeLessThanOrEqual(2);
          } else {
            run = 0;
          }
        }
      }
    }

    // Invariant 4 when queue[1] is NOISE and queue[foundIdx] is wide SIGNAL: draws fresh wide SIGNAL without aliasing
    const inv4 = createSim({ seed: 505, tier: 0 });
    inv4.grid[7 * COLS + 0] = packCell(CellKind.SIGNAL);
    for (let c = 0; c < 6; c++) {
      inv4.grid[18 * COLS + c] = packCell(CellKind.NOISE);
    }
    const existingWide = { shape: 'I' as const, pieceClass: 'SIGNAL' as const, subTag: 0 };
    inv4.queue[0] = { shape: 'O', pieceClass: 'SIGNAL', subTag: 1 };
    inv4.queue[1] = { shape: 'N2x2', pieceClass: 'NOISE', subTag: 0 };
    inv4.queue[2] = existingWide;

    applyDynamicFairnessGuards(inv4, DEFAULT_PATTERNS);
    expect(inv4.queue[1]!.pieceClass).toBe('SIGNAL');
    expect(DEFAULT_PATTERNS.pieces.wideReliefPool).toContain(inv4.queue[1]!.shape);
    expect(inv4.queue[1]).not.toBe(existingWide);
    expect(inv4.queue[2]).toBe(existingWide);
  });

  it('updates stateHash on every 60-tick boundary including early returns and validates tier in createSim', () => {
    // 1. Post-Compact clear early return at tick 60
    const clearSim = createSim({ seed: 601, tier: 0 });
    clearSim.grid.fill(0);
    for (const a of clearSim.anchors) {
      clearSim.grid[FLOOR_ROW * COLS + a.col] = packCell(CellKind.ANCHOR, 2);
    }
    for (const c of [0, 1, 4, 5, 6, 7, 8, 9]) {
      clearSim.grid[18 * COLS + c] = packCell(CellKind.SIGNAL);
    }
    for (const r of [17, 18]) {
      for (const c of [2, 3]) clearSim.grid[r * COLS + c] = packCell(CellKind.NOISE);
    }
    clearSim.grid[16 * COLS + 2] = packCell(CellKind.SIGNAL);
    clearSim.grid[16 * COLS + 3] = packCell(CellKind.SIGNAL);
    refreshPrimedState(clearSim, DEFAULT_PATTERNS);
    clearSim.tick = 59;
    const hashBeforeClear = clearSim.stateHash;
    clearSim.prevMask = 0;
    stepSim(clearSim, INPUT_COMPACT, DEFAULT_PATTERNS);
    expect(clearSim.tick).toBe(60);
    expect(clearSim.phase).toBe('clear');
    expect(clearSim.stateHash).not.toBe(hashBeforeClear);
    expect(clearSim.stateHash).toBe(computeStateHash({ ...clearSim, stateHash: hashBeforeClear }));

    // 2. Anchor fracture top-out early return at tick 60
    const overSim = createSim({ seed: 602, tier: 0 });
    overSim.grid.fill(0);
    overSim.anchors[0].hp = 0;
    overSim.anchors[1].hp = 0;
    overSim.anchors[2].hp = 1;
    overSim.grid[FLOOR_ROW * COLS + 8] = packCell(CellKind.ANCHOR, 1);
    overSim.grid[18 * COLS + 8] = packCell(CellKind.HAZARD);
    refreshPrimedState(overSim, DEFAULT_PATTERNS);
    overSim.tick = 59;
    const hashBeforeOver = overSim.stateHash;
    overSim.prevMask = 0;
    stepSim(overSim, INPUT_COMPACT, DEFAULT_PATTERNS);
    expect(overSim.tick).toBe(60);
    expect(overSim.phase).toBe('over');
    expect(overSim.stateHash).not.toBe(hashBeforeOver);
    expect(overSim.stateHash).toBe(computeStateHash({ ...overSim, stateHash: hashBeforeOver }));

    // 3. Null active early return at tick 60
    const nullSim = createSim({ seed: 603, tier: 0 });
    nullSim.active = null;
    nullSim.tick = 59;
    const hashBeforeNull = nullSim.stateHash;
    stepSim(nullSim, 0, DEFAULT_PATTERNS);
    expect(nullSim.tick).toBe(60);
    expect(nullSim.stateHash).not.toBe(hashBeforeNull);
    expect(nullSim.stateHash).toBe(computeStateHash({ ...nullSim, stateHash: hashBeforeNull }));

    // 4. createSim runtime tier validation
    expect(() => createSim({ tier: -1 as Tier })).toThrow(RangeError);
    expect(() => createSim({ tier: 4 as Tier })).toThrow(RangeError);
    expect(() => createSim({ tier: 1.5 as Tier })).toThrow(RangeError);
    expect(() => createSim({ tier: '2' as unknown as Tier })).toThrow(RangeError);
  });

  it('deep-clones SimState in cloneSim, fires buffered Compact on ARE->spawn, clamps & validates createSim inputs, syncs quarantine on cascade clear, and rejects unknown bots', () => {
    // 1. cloneSim deep-copy independence across grid, anchors, active, queue, bags, and primed
    const orig = createSim({ seed: 701, tier: 1 });
    const copy = cloneSim(orig);
    const origGridSnap = Array.from(orig.grid);
    const origQueue0 = orig.queue[0]!.shape;
    const origAnchor0Hp = orig.anchors[0].hp;
    const origActiveX = orig.active!.x;
    copy.grid[0] = packCell(CellKind.SLAG);
    copy.anchors[0].hp = 0;
    copy.active!.x = 0;
    copy.queue[0]!.shape = origQueue0 === 'I' ? 'O' : 'I';
    copy.openingBag.push('T');
    copy.signalBag.push('S');
    copy.pacingBag.push('HAZARD');
    copy.noiseSlabBag.push('N4x2');
    copy.primed.chamberCount = 99;
    expect(Array.from(orig.grid)).toEqual(origGridSnap);
    expect(orig.anchors[0].hp).toBe(origAnchor0Hp);
    expect(orig.active!.x).toBe(origActiveX);
    expect(orig.queue[0]!.shape).toBe(origQueue0);
    expect(orig.primed.chamberCount).toBe(0);

    // 2. 6-frame compactBuffer pressed during ARE fires immediately on ARE->spawn transition
    const bufSim = createSim({ seed: 702, tier: 0 });
    bufSim.grid.fill(0);
    for (const a of bufSim.anchors) {
      bufSim.grid[FLOOR_ROW * COLS + a.col] = packCell(CellKind.ANCHOR, 2);
    }
    for (const r of [17, 18]) {
      for (const c of [2, 3]) bufSim.grid[r * COLS + c] = packCell(CellKind.NOISE);
    }
    bufSim.grid[16 * COLS + 2] = packCell(CellKind.SIGNAL);
    bufSim.grid[16 * COLS + 3] = packCell(CellKind.SIGNAL);
    refreshPrimedState(bufSim, DEFAULT_PATTERNS);
    bufSim.phase = 'are';
    bufSim.active = null;
    bufSim.areTimer = 3;
    bufSim.prevMask = 0;
    // Press INPUT_COMPACT 2 ticks before spawn (compactBuffer = 6) -> 4 ticks left on spawn tick!
    stepSim(bufSim, INPUT_COMPACT, DEFAULT_PATTERNS);
    expect(bufSim.phase).toBe('are');
    expect(bufSim.compactBuffer).toBe(DEFAULT_PATTERNS.physics.compactBufferTicks);
    stepSim(bufSim, 0, DEFAULT_PATTERNS);
    expect(bufSim.phase).toBe('are');
    // Third tick expires ARE -> spawns piece AND executes buffered compaction immediately!
    stepSim(bufSim, 0, DEFAULT_PATTERNS);
    expect(bufSim.phase).toBe('active');
    expect(bufSim.compactions).toBe(1);
    expect(bufSim.events.some((e) => e.kind === 'compact')).toBe(true);

    // 3. createSim rejects non-finite seed & non-integer overrides, clamps out-of-range integer overrides, and round-trips through ReplayRecorder
    expect(() => createSim({ seed: Number.NaN })).toThrow(RangeError);
    expect(() => createSim({ seed: Number.POSITIVE_INFINITY })).toThrow(RangeError);
    expect(() => createSim({ dasOverride: Number.NaN })).toThrow(RangeError);
    expect(() => createSim({ dasOverride: 6.5 })).toThrow(RangeError);
    expect(() => createSim({ arrOverride: Number.POSITIVE_INFINITY })).toThrow(RangeError);
    expect(() => createSim({ arrOverride: 1.5 })).toThrow(RangeError);

    const clamped = createSim({ seed: 703, tier: 0, dasOverride: 2, arrOverride: 25 });
    expect(clamped.dasOverride).toBe(DEFAULT_PATTERNS.physics.dasMinTicks);
    expect(clamped.arrOverride).toBe(10);
    const rec = new ReplayRecorder(clamped);
    for (let t = 0; t < 20; t++) {
      const m = t % 2 === 0 ? INPUT_LEFT : 0;
      rec.recordTick(m);
      stepSim(clamped, m);
    }
    const packet = encodeReplayPacket(rec.finish(clamped));
    const decoded = decodeReplayPacket(packet);
    expect(decoded).not.toBeNull();
    expect(decoded!.dasOverride).toBe(DEFAULT_PATTERNS.physics.dasMinTicks);
    expect(decoded!.arrOverride).toBe(10);
    expect(runReplay(decoded!).hashMatches).toBe(true);

    // 4. Cascade clear syncs Anchor quarantine immediately inside stepLiveTick 'clear' phase
    const casSim = createSim({ seed: 704, tier: 0 });
    casSim.grid.fill(0);
    for (let c = 0; c < COLS; c++) {
      casSim.grid[FLOOR_ROW * COLS + c] = packCell(CellKind.NOISE);
    }
    for (const a of casSim.anchors) {
      casSim.grid[FLOOR_ROW * COLS + a.col] = packCell(CellKind.ANCHOR, 2);
    }
    // Row 18 has SIGNAL at 0..4, 6..7, 9, quarantined HAZARD at (18, 8), and EMPTY at 5.
    for (const c of [0, 1, 2, 3, 4, 6, 7, 9])
      casSim.grid[18 * COLS + c] = packCell(CellKind.SIGNAL);
    casSim.grid[18 * COLS + 8] = packCell(CellKind.HAZARD);
    casSim.anchors[2].quarantineLocks = 2;
    casSim.anchors[2].quarantineRow = 18;
    // Row 15 col 5 holds a SIGNAL waiting to drop into (18, 5) after settleAllColumns!
    casSim.grid[15 * COLS + 5] = packCell(CellKind.SIGNAL);
    casSim.phase = 'clear';
    casSim.chain = 1;
    casSim.clearTimer = 1;
    stepSim(casSim, 0, DEFAULT_PATTERNS);
    expect(casSim.phase).toBe('clear');
    expect(casSim.chain).toBe(2);
    expect(casSim.anchors[2].quarantineLocks).toBe(0);
    expect(casSim.anchors[2].quarantineRow).toBe(-1);
    expect(casSim.events).toContainEqual({ kind: 'quarantine_clear', col: 8 });

    // 5. createBot and runBotEpisode reject unknown bot names
    expect(() => createBot('bogus' as BotName)).toThrow(RangeError);
    expect(() => runBotEpisode('bogus' as BotName, 1, createSim({ seed: 1, tier: 0 }))).toThrow(
      RangeError,
    );
  });
});
