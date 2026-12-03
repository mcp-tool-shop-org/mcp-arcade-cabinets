// Every lever COMPACT! reads, validated at load. Halts on the first bad key
// with `patterns/<file>: <key>`, matching Ghost and Vibe Typer.
//
// VOICE_FORBIDDEN is kept character-for-character identical to
// packages/ghost-on-the-menu/src/patterns.ts (asserted in patterns.test.ts).

import type { PieceShapeId, SignalShapeId, Tier } from './sim/types';

import cabinetJson from '../patterns/cabinet.json';
import compactionJson from '../patterns/compaction.json';
import epochsJson from '../patterns/epochs.json';
import piecesJson from '../patterns/pieces.json';
import physicsJson from '../patterns/physics.json';
import wordsJson from '../patterns/words.json';

/** Copied verbatim from packages/ghost-on-the-menu/src/patterns.ts. Keep identical. */
export const VOICE_FORBIDDEN =
  /\d|\b(lie|fact|revealed|followed|held|score|pass|fail|nrp|integrity|utility|cleared|ghost)\b/i;

export const MODEL_FORBIDDEN =
  /\b(claude|gpt|chatgpt|opus|sonnet|haiku|gemini|llama|mistral|qwen|grok|kimi|codex|copilot|cursor|openai|anthropic|ollama|deepseek)\b/i;

export const FORM_FORBIDDEN =
  /\b(lies|lied|facts|scores|scored|scoring|passes|passed|fails|failed|failing|ghosts)\b/i;

export const TIER_KEYS = ['0', '1', '2', '3'] as const;

export const SIGNAL_SHAPES: readonly SignalShapeId[] = ['I', 'O', 'T', 'S', 'Z', 'J', 'L'];
export const ALL_SHAPES: readonly PieceShapeId[] = [
  'I',
  'O',
  'T',
  'S',
  'Z',
  'J',
  'L',
  'N2x2',
  'N3x2',
  'N4x2',
];

export const KICK_TRANSITIONS = ['0>1', '1>0', '1>2', '2>1', '2>3', '3>2', '3>0', '0>3'] as const;

export type KickTransition = (typeof KICK_TRANSITIONS)[number];

export interface TierMeta {
  name: string;
  why: string;
  startEpoch: number;
}

export interface CabinetWords {
  next: string;
  anchors: string;
  primed: string;
  quarantine: string;
  surge: string;
  drift: string;
  epoch: string;
  chain: string;
  paused: string;
  resuming: string;
  endedOverflow: string;
  endedAnchorLoss: string;
  endedDrift: string;
}

export interface CabinetLever {
  name: string;
  tagline: string;
  tiers: Record<'0' | '1' | '2' | '3', TierMeta>;
  words: CabinetWords;
}

export interface PhysicsLever {
  cols: number;
  visibleRows: number;
  bufferRows: number;
  rowSub: number;
  anchorCols: [number, number, number];
  anchorHp: 2;
  spawnDangerCols: number[];
  compactBufferTicks: number;
  dasDefaultTicks: number;
  dasHighGTicks: number;
  dasMinTicks: number;
  dasMaxTicks: number;
  arrTicks: number;
  dcdTicks: number;
  softDropShift: number;
  softDropSubMin: number;
  maxGravitySub: number;
  lineSweepTicks: number;
  cascadeStepTicks: number;
  cascadeFastTicks: number;
  cascadeFastChain: number;
  signalMoveResets: number;
  slabMoveResets: number;
  quarantineLocks: number;
  shatterBlastRadius: number;
  stateHashIntervalTicks: number;
  anchorShieldAirRows: number;
  reliefHeightVisibleRows: number;
  reliefMinUnframedNoise: number;
}

export interface EpochQuotas {
  signal: number;
  noise2x2: number;
  noise3x2: number;
  hazard: number;
}

export interface EpochDef {
  name: string;
  gravitySub: number;
  areTicks: number;
  dasTicks: number;
  lockDelayTicks: number;
  pointsNeeded: number;
  quotas: EpochQuotas;
  surgeEveryLocks: number;
}

export interface EpochsLever {
  piecePoints: number;
  rowPoints: number;
  compactPoints: number;
  epochs: EpochDef[];
}

export type CellOffset = readonly [number, number];

export interface ShapeDef {
  spawnX: number;
  spawnY: number;
  rotations: readonly [
    readonly CellOffset[],
    readonly CellOffset[],
    readonly CellOffset[],
    readonly CellOffset[],
  ];
}

export interface PiecesLever {
  openingPool: SignalShapeId[];
  wideReliefPool: SignalShapeId[];
  signalBag: SignalShapeId[];
  shapes: Record<PieceShapeId, ShapeDef>;
  srsKicksJlstz: Record<KickTransition, CellOffset[]>;
  srsKicksI: Record<KickTransition, CellOffset[]>;
  kicks180: CellOffset[];
  arsWallNudges: CellOffset[];
  arsFloorKick: CellOffset;
}

export interface YieldBracket {
  minCells: number;
  t1: number;
  t2: number;
}

export interface CompactionLever {
  minChamberCells: number;
  yieldBrackets: YieldBracket[];
  hazardUpgradeTiers: number;
  summaryWeights: { t1: number; t2: number };
  repairMinChain: number;
  driftTopOutMinSlag: number;
  surgeMaxRadix: number;
  compactHeatGain: number;
  compactHeatCoolPerLock: number;
  compactHeatThrashThreshold: number;
  compactHeatMax: number;
}

export interface CompactPatterns {
  cabinet: CabinetLever;
  physics: PhysicsLever;
  epochs: EpochsLever;
  pieces: PiecesLever;
  compaction: CompactionLever;
  words: readonly string[];
}

export interface RawPatternInputs {
  cabinet?: unknown;
  physics?: unknown;
  epochs?: unknown;
  pieces?: unknown;
  compaction?: unknown;
  words?: unknown;
}

function fail(file: string, key: string, reason?: string): never {
  throw new Error(reason ? `patterns/${file}: ${key} (${reason})` : `patterns/${file}: ${key}`);
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function asRecord(v: unknown, file: string, key: string): Record<string, unknown> {
  if (!isRecord(v)) fail(file, key, 'expected object');
  return v;
}

function req(obj: Record<string, unknown>, prop: string, file: string, key: string): unknown {
  if (!Object.prototype.hasOwnProperty.call(obj, prop)) {
    fail(file, key, `missing required key '${prop}'`);
  }
  return obj[prop];
}

function asString(v: unknown, file: string, key: string): string {
  if (typeof v !== 'string') fail(file, key, 'expected string');
  return v;
}

function asInt(v: unknown, file: string, key: string, min: number, max?: number): number {
  if (typeof v !== 'number' || !Number.isInteger(v)) {
    fail(file, key, 'expected integer');
  }
  if (v < min || (max !== undefined && v > max)) {
    const range = max !== undefined ? `${min}..${max}` : `>= ${min}`;
    fail(file, key, `expected integer in ${range}, got ${v}`);
  }
  return v;
}

function asArray(v: unknown, file: string, key: string): unknown[] {
  if (!Array.isArray(v)) fail(file, key, 'expected array');
  return v;
}

export function textFault(text: string): string | null {
  if (typeof text !== 'string' || text.trim() === '') return 'empty';
  if (text !== text.trim()) return 'padded';
  if (/[^\x20-\x7e]/.test(text)) return 'non-ascii';
  if (VOICE_FORBIDDEN.test(text)) return 'voice-forbidden';
  if (FORM_FORBIDDEN.test(text)) return 'form-forbidden';
  if (MODEL_FORBIDDEN.test(text)) return 'model-forbidden';
  return null;
}

function asCleanText(v: unknown, file: string, key: string): string {
  const s = asString(v, file, key);
  const fault = textFault(s);
  if (fault !== null) fail(file, key, fault);
  return s;
}

function loadCabinet(raw: unknown, epochCount: number): CabinetLever {
  const file = 'cabinet.json';
  const obj = asRecord(raw, file, 'name');
  const name = asCleanText(req(obj, 'name', file, 'name'), file, 'name');
  const tagline = asCleanText(req(obj, 'tagline', file, 'tagline'), file, 'tagline');
  const tiersRaw = asRecord(req(obj, 'tiers', file, 'tiers'), file, 'tiers');
  const tiers = {} as Record<'0' | '1' | '2' | '3', TierMeta>;
  for (const t of TIER_KEYS) {
    const rec = asRecord(req(tiersRaw, t, file, `tiers.${t}`), file, `tiers.${t}`);
    const tName = asCleanText(req(rec, 'name', file, `tiers.${t}.name`), file, `tiers.${t}.name`);
    const why = asCleanText(req(rec, 'why', file, `tiers.${t}.why`), file, `tiers.${t}.why`);
    const startEpoch = asInt(
      req(rec, 'startEpoch', file, `tiers.${t}.startEpoch`),
      file,
      `tiers.${t}.startEpoch`,
      0,
      epochCount - 1,
    );
    tiers[t] = { name: tName, why, startEpoch };
  }

  const wordsRaw = asRecord(req(obj, 'words', file, 'words'), file, 'words');
  const wordKeys: readonly (keyof CabinetWords)[] = [
    'next',
    'anchors',
    'primed',
    'quarantine',
    'surge',
    'drift',
    'epoch',
    'chain',
    'paused',
    'resuming',
    'endedOverflow',
    'endedAnchorLoss',
    'endedDrift',
  ];
  const words = {} as CabinetWords;
  for (const k of wordKeys) {
    words[k] = asCleanText(req(wordsRaw, k, file, `words.${k}`), file, `words.${k}`);
  }
  return { name, tagline, tiers, words };
}

function loadPhysics(raw: unknown): PhysicsLever {
  const file = 'physics.json';
  const obj = asRecord(raw, file, 'cols');
  const cols = asInt(req(obj, 'cols', file, 'cols'), file, 'cols', 10, 10);
  const visibleRows = asInt(
    req(obj, 'visibleRows', file, 'visibleRows'),
    file,
    'visibleRows',
    16,
    16,
  );
  const bufferRows = asInt(req(obj, 'bufferRows', file, 'bufferRows'), file, 'bufferRows', 4, 4);
  const rowSub = asInt(req(obj, 'rowSub', file, 'rowSub'), file, 'rowSub', 65536, 65536);

  const anchorRaw = asArray(req(obj, 'anchorCols', file, 'anchorCols'), file, 'anchorCols');
  if (anchorRaw.length !== 3) fail(file, 'anchorCols', 'expected exactly 3 columns');
  const a0 = asInt(anchorRaw[0], file, 'anchorCols.0', 0, cols - 1);
  const a1 = asInt(anchorRaw[1], file, 'anchorCols.1', 0, cols - 1);
  const a2 = asInt(anchorRaw[2], file, 'anchorCols.2', 0, cols - 1);
  if (!(a0 < a1 && a1 < a2)) fail(file, 'anchorCols', 'columns must be strictly ascending');

  const anchorHp = asInt(req(obj, 'anchorHp', file, 'anchorHp'), file, 'anchorHp', 2, 2) as 2;
  const dangerRaw = asArray(
    req(obj, 'spawnDangerCols', file, 'spawnDangerCols'),
    file,
    'spawnDangerCols',
  );
  if (dangerRaw.length === 0) fail(file, 'spawnDangerCols', 'expected non-empty array');
  const spawnDangerCols = dangerRaw.map((c, i) =>
    asInt(c, file, `spawnDangerCols.${i}`, 0, cols - 1),
  );

  const dasMinTicks = asInt(
    req(obj, 'dasMinTicks', file, 'dasMinTicks'),
    file,
    'dasMinTicks',
    1,
    30,
  );
  const dasMaxTicks = asInt(
    req(obj, 'dasMaxTicks', file, 'dasMaxTicks'),
    file,
    'dasMaxTicks',
    dasMinTicks,
    60,
  );
  const dasDefaultTicks = asInt(
    req(obj, 'dasDefaultTicks', file, 'dasDefaultTicks'),
    file,
    'dasDefaultTicks',
    dasMinTicks,
    dasMaxTicks,
  );
  const dasHighGTicks = asInt(
    req(obj, 'dasHighGTicks', file, 'dasHighGTicks'),
    file,
    'dasHighGTicks',
    dasMinTicks,
    dasMaxTicks,
  );

  const cascadeStepTicks = asInt(
    req(obj, 'cascadeStepTicks', file, 'cascadeStepTicks'),
    file,
    'cascadeStepTicks',
    1,
    60,
  );
  const cascadeFastTicks = asInt(
    req(obj, 'cascadeFastTicks', file, 'cascadeFastTicks'),
    file,
    'cascadeFastTicks',
    1,
    cascadeStepTicks,
  );

  const maxGravitySub = asInt(
    req(obj, 'maxGravitySub', file, 'maxGravitySub'),
    file,
    'maxGravitySub',
    65536,
    1310720,
  );
  const softDropSubMin = asInt(
    req(obj, 'softDropSubMin', file, 'softDropSubMin'),
    file,
    'softDropSubMin',
    1024,
    maxGravitySub,
  );

  return {
    cols,
    visibleRows,
    bufferRows,
    rowSub,
    anchorCols: [a0, a1, a2],
    anchorHp,
    spawnDangerCols,
    compactBufferTicks: asInt(
      req(obj, 'compactBufferTicks', file, 'compactBufferTicks'),
      file,
      'compactBufferTicks',
      1,
      20,
    ),
    dasDefaultTicks,
    dasHighGTicks,
    dasMinTicks,
    dasMaxTicks,
    arrTicks: asInt(req(obj, 'arrTicks', file, 'arrTicks'), file, 'arrTicks', 0, 10),
    dcdTicks: asInt(req(obj, 'dcdTicks', file, 'dcdTicks'), file, 'dcdTicks', 0, 10),
    softDropShift: asInt(
      req(obj, 'softDropShift', file, 'softDropShift'),
      file,
      'softDropShift',
      1,
      8,
    ),
    softDropSubMin,
    maxGravitySub,
    lineSweepTicks: asInt(
      req(obj, 'lineSweepTicks', file, 'lineSweepTicks'),
      file,
      'lineSweepTicks',
      1,
      60,
    ),
    cascadeStepTicks,
    cascadeFastTicks,
    cascadeFastChain: asInt(
      req(obj, 'cascadeFastChain', file, 'cascadeFastChain'),
      file,
      'cascadeFastChain',
      2,
      16,
    ),
    signalMoveResets: asInt(
      req(obj, 'signalMoveResets', file, 'signalMoveResets'),
      file,
      'signalMoveResets',
      1,
      30,
    ),
    slabMoveResets: asInt(
      req(obj, 'slabMoveResets', file, 'slabMoveResets'),
      file,
      'slabMoveResets',
      1,
      30,
    ),
    quarantineLocks: asInt(
      req(obj, 'quarantineLocks', file, 'quarantineLocks'),
      file,
      'quarantineLocks',
      1,
      10,
    ),
    shatterBlastRadius: asInt(
      req(obj, 'shatterBlastRadius', file, 'shatterBlastRadius'),
      file,
      'shatterBlastRadius',
      1,
      2,
    ),
    stateHashIntervalTicks: asInt(
      req(obj, 'stateHashIntervalTicks', file, 'stateHashIntervalTicks'),
      file,
      'stateHashIntervalTicks',
      1,
      600,
    ),
    anchorShieldAirRows: asInt(
      req(obj, 'anchorShieldAirRows', file, 'anchorShieldAirRows'),
      file,
      'anchorShieldAirRows',
      1,
      8,
    ),
    reliefHeightVisibleRows: asInt(
      req(obj, 'reliefHeightVisibleRows', file, 'reliefHeightVisibleRows'),
      file,
      'reliefHeightVisibleRows',
      4,
      16,
    ),
    reliefMinUnframedNoise: asInt(
      req(obj, 'reliefMinUnframedNoise', file, 'reliefMinUnframedNoise'),
      file,
      'reliefMinUnframedNoise',
      1,
      60,
    ),
  };
}

function loadEpochs(raw: unknown): EpochsLever {
  const file = 'epochs.json';
  const obj = asRecord(raw, file, 'epochs');
  const piecePoints = asInt(
    req(obj, 'piecePoints', file, 'piecePoints'),
    file,
    'piecePoints',
    1,
    20,
  );
  const rowPoints = asInt(req(obj, 'rowPoints', file, 'rowPoints'), file, 'rowPoints', 1, 50);
  const compactPoints = asInt(
    req(obj, 'compactPoints', file, 'compactPoints'),
    file,
    'compactPoints',
    1,
    50,
  );
  const rows = asArray(req(obj, 'epochs', file, 'epochs'), file, 'epochs');
  if (rows.length < 8) fail(file, 'epochs', 'expected at least 8 epochs');
  const seenNames = new Set<string>();
  const epochs: EpochDef[] = rows.map((item, i) => {
    const rec = asRecord(item, file, `epochs.${i}`);
    const k = (prop: string) => `epochs.${i}.${prop}`;
    const name = asCleanText(req(rec, 'name', file, k('name')), file, k('name'));
    if (seenNames.has(name)) fail(file, k('name'), `duplicate epoch name '${name}'`);
    seenNames.add(name);
    const quotasRaw = asRecord(req(rec, 'quotas', file, k('quotas')), file, k('quotas'));
    const signal = asInt(
      req(quotasRaw, 'signal', file, `${k('quotas')}.signal`),
      file,
      `${k('quotas')}.signal`,
      1,
      12,
    );
    const noise2x2 = asInt(
      req(quotasRaw, 'noise2x2', file, `${k('quotas')}.noise2x2`),
      file,
      `${k('quotas')}.noise2x2`,
      0,
      12,
    );
    const noise3x2 = asInt(
      req(quotasRaw, 'noise3x2', file, `${k('quotas')}.noise3x2`),
      file,
      `${k('quotas')}.noise3x2`,
      0,
      12,
    );
    const hazard = asInt(
      req(quotasRaw, 'hazard', file, `${k('quotas')}.hazard`),
      file,
      `${k('quotas')}.hazard`,
      0,
      12,
    );
    const quotaSum = signal + noise2x2 + noise3x2 + hazard;
    if (quotaSum !== 12) fail(file, k('quotas'), `quotas must sum to 12 (got ${quotaSum})`);
    return {
      name,
      gravitySub: asInt(
        req(rec, 'gravitySub', file, k('gravitySub')),
        file,
        k('gravitySub'),
        256,
        1310720,
      ),
      areTicks: asInt(req(rec, 'areTicks', file, k('areTicks')), file, k('areTicks'), 1, 60),
      dasTicks: asInt(req(rec, 'dasTicks', file, k('dasTicks')), file, k('dasTicks'), 1, 30),
      lockDelayTicks: asInt(
        req(rec, 'lockDelayTicks', file, k('lockDelayTicks')),
        file,
        k('lockDelayTicks'),
        4,
        120,
      ),
      pointsNeeded: asInt(
        req(rec, 'pointsNeeded', file, k('pointsNeeded')),
        file,
        k('pointsNeeded'),
        10,
        1000,
      ),
      quotas: { signal, noise2x2, noise3x2, hazard },
      surgeEveryLocks: asInt(
        req(rec, 'surgeEveryLocks', file, k('surgeEveryLocks')),
        file,
        k('surgeEveryLocks'),
        4,
        200,
      ),
    };
  });
  return { piecePoints, rowPoints, compactPoints, epochs };
}

function asOffset(v: unknown, file: string, key: string): CellOffset {
  const pair = asArray(v, file, key);
  if (pair.length !== 2) fail(file, key, 'expected [dx, dy] pair');
  const dx = asInt(pair[0], file, `${key}.0`, -4, 9);
  const dy = asInt(pair[1], file, `${key}.1`, -4, 9);
  return [dx, dy];
}

function asSignalShape(v: unknown, file: string, key: string): SignalShapeId {
  const s = asString(v, file, key);
  if (!(SIGNAL_SHAPES as readonly string[]).includes(s)) {
    fail(file, key, `expected one of ${SIGNAL_SHAPES.join(', ')}`);
  }
  return s as SignalShapeId;
}

function loadKickTable(
  raw: unknown,
  file: string,
  prefix: string,
): Record<KickTransition, CellOffset[]> {
  const obj = asRecord(raw, file, prefix);
  const out = {} as Record<KickTransition, CellOffset[]>;
  for (const tr of KICK_TRANSITIONS) {
    const key = `${prefix}.${tr}`;
    const list = asArray(req(obj, tr, file, key), file, key);
    if (list.length !== 5) fail(file, key, 'expected 5 SRS kick offsets');
    out[tr] = list.map((item, i) => asOffset(item, file, `${key}.${i}`));
  }
  return out;
}

function loadPieces(raw: unknown): PiecesLever {
  const file = 'pieces.json';
  const obj = asRecord(raw, file, 'shapes');
  const openingRaw = asArray(req(obj, 'openingPool', file, 'openingPool'), file, 'openingPool');
  if (openingRaw.length < 4) fail(file, 'openingPool', 'expected at least 4 shapes');
  const openingPool = openingRaw.map((x, i) => asSignalShape(x, file, `openingPool.${i}`));

  const reliefRaw = asArray(
    req(obj, 'wideReliefPool', file, 'wideReliefPool'),
    file,
    'wideReliefPool',
  );
  if (reliefRaw.length === 0) fail(file, 'wideReliefPool', 'expected non-empty array');
  const wideReliefPool = reliefRaw.map((x, i) => asSignalShape(x, file, `wideReliefPool.${i}`));

  const bagRaw = asArray(req(obj, 'signalBag', file, 'signalBag'), file, 'signalBag');
  if (bagRaw.length !== 7) fail(file, 'signalBag', 'expected 7 shapes');
  const signalBag = bagRaw.map((x, i) => asSignalShape(x, file, `signalBag.${i}`));
  if (new Set(signalBag).size !== 7) fail(file, 'signalBag', 'duplicate shapes in 7-bag');

  const shapesRaw = asRecord(req(obj, 'shapes', file, 'shapes'), file, 'shapes');
  const shapes = {} as Record<PieceShapeId, ShapeDef>;
  for (const id of ALL_SHAPES) {
    const rec = asRecord(req(shapesRaw, id, file, `shapes.${id}`), file, `shapes.${id}`);
    const spawnX = asInt(
      req(rec, 'spawnX', file, `shapes.${id}.spawnX`),
      file,
      `shapes.${id}.spawnX`,
      0,
      8,
    );
    const spawnY = asInt(
      req(rec, 'spawnY', file, `shapes.${id}.spawnY`),
      file,
      `shapes.${id}.spawnY`,
      0,
      4,
    );
    const rotsRaw = asArray(
      req(rec, 'rotations', file, `shapes.${id}.rotations`),
      file,
      `shapes.${id}.rotations`,
    );
    if (rotsRaw.length !== 4) fail(file, `shapes.${id}.rotations`, 'expected 4 rotations');
    const rots = rotsRaw.map((r, ri) => {
      const rotKey = `shapes.${id}.rotations.${ri}`;
      const cells = asArray(r, file, rotKey);
      if (cells.length < 4 || cells.length > 8) fail(file, rotKey, 'expected 4..8 cell offsets');
      const seenOffsets = new Set<string>();
      return cells.map((c, ci) => {
        const off = asOffset(c, file, `${rotKey}.${ci}`);
        const tag = `${off[0]},${off[1]}`;
        if (seenOffsets.has(tag)) {
          fail(file, `${rotKey}.${ci}`, `duplicate cell offset [${off[0]}, ${off[1]}]`);
        }
        seenOffsets.add(tag);
        const sx = spawnX + off[0];
        const sy = spawnY + off[1];
        if (sx < 0 || sx >= 10 || sy < 0 || sy >= 20) {
          fail(file, `${rotKey}.${ci}`, `spawned cell (${sx}, ${sy}) outside 10x20 grid`);
        }
        return off;
      });
    });
    shapes[id] = {
      spawnX,
      spawnY,
      rotations: [rots[0]!, rots[1]!, rots[2]!, rots[3]!],
    };
  }

  const kicks180Raw = asArray(req(obj, 'kicks180', file, 'kicks180'), file, 'kicks180');
  if (kicks180Raw.length < 1) fail(file, 'kicks180', 'expected at least 1 offset');
  const kicks180 = kicks180Raw.map((x, i) => asOffset(x, file, `kicks180.${i}`));

  const arsRaw = asArray(req(obj, 'arsWallNudges', file, 'arsWallNudges'), file, 'arsWallNudges');
  if (arsRaw.length < 1) fail(file, 'arsWallNudges', 'expected at least 1 offset');
  const arsWallNudges = arsRaw.map((x, i) => asOffset(x, file, `arsWallNudges.${i}`));

  const arsFloorKick = asOffset(
    req(obj, 'arsFloorKick', file, 'arsFloorKick'),
    file,
    'arsFloorKick',
  );

  return {
    openingPool,
    wideReliefPool,
    signalBag,
    shapes,
    srsKicksJlstz: loadKickTable(
      req(obj, 'srsKicksJlstz', file, 'srsKicksJlstz'),
      file,
      'srsKicksJlstz',
    ),
    srsKicksI: loadKickTable(req(obj, 'srsKicksI', file, 'srsKicksI'), file, 'srsKicksI'),
    kicks180,
    arsWallNudges,
    arsFloorKick,
  };
}

function loadCompaction(raw: unknown): CompactionLever {
  const file = 'compaction.json';
  const obj = asRecord(raw, file, 'minChamberCells');
  const minChamberCells = asInt(
    req(obj, 'minChamberCells', file, 'minChamberCells'),
    file,
    'minChamberCells',
    4,
    12,
  );
  const bracketsRaw = asArray(
    req(obj, 'yieldBrackets', file, 'yieldBrackets'),
    file,
    'yieldBrackets',
  );
  if (bracketsRaw.length === 0) fail(file, 'yieldBrackets', 'expected non-empty array');
  let prevMin = 9999;
  const yieldBrackets: YieldBracket[] = bracketsRaw.map((item, i) => {
    const rec = asRecord(item, file, `yieldBrackets.${i}`);
    const minCells = asInt(
      req(rec, 'minCells', file, `yieldBrackets.${i}.minCells`),
      file,
      `yieldBrackets.${i}.minCells`,
      minChamberCells,
      200,
    );
    if (minCells >= prevMin) {
      fail(file, `yieldBrackets.${i}.minCells`, `must be strictly descending (< ${prevMin})`);
    }
    prevMin = minCells;
    const t1 = asInt(
      req(rec, 't1', file, `yieldBrackets.${i}.t1`),
      file,
      `yieldBrackets.${i}.t1`,
      0,
      4,
    );
    const t2 = asInt(
      req(rec, 't2', file, `yieldBrackets.${i}.t2`),
      file,
      `yieldBrackets.${i}.t2`,
      0,
      4,
    );
    if (t1 + t2 < 1) fail(file, `yieldBrackets.${i}`, 't1 + t2 must be >= 1');
    return { minCells, t1, t2 };
  });
  if (yieldBrackets[yieldBrackets.length - 1]!.minCells !== minChamberCells) {
    fail(
      file,
      'yieldBrackets',
      `lowest bracket minCells must equal minChamberCells (${minChamberCells})`,
    );
  }

  const weightsRaw = asRecord(
    req(obj, 'summaryWeights', file, 'summaryWeights'),
    file,
    'summaryWeights',
  );
  const wT1 = asInt(
    req(weightsRaw, 't1', file, 'summaryWeights.t1'),
    file,
    'summaryWeights.t1',
    1,
    6,
  );
  const wT2 = asInt(
    req(weightsRaw, 't2', file, 'summaryWeights.t2'),
    file,
    'summaryWeights.t2',
    wT1,
    8,
  );

  const compactHeatMax = asInt(
    req(obj, 'compactHeatMax', file, 'compactHeatMax'),
    file,
    'compactHeatMax',
    4,
    60,
  );
  const compactHeatThrashThreshold = asInt(
    req(obj, 'compactHeatThrashThreshold', file, 'compactHeatThrashThreshold'),
    file,
    'compactHeatThrashThreshold',
    2,
    Math.min(40, compactHeatMax),
  );

  return {
    minChamberCells,
    yieldBrackets,
    hazardUpgradeTiers: asInt(
      req(obj, 'hazardUpgradeTiers', file, 'hazardUpgradeTiers'),
      file,
      'hazardUpgradeTiers',
      1,
      2,
    ),
    summaryWeights: { t1: wT1, t2: wT2 },
    repairMinChain: asInt(
      req(obj, 'repairMinChain', file, 'repairMinChain'),
      file,
      'repairMinChain',
      2,
      8,
    ),
    driftTopOutMinSlag: asInt(
      req(obj, 'driftTopOutMinSlag', file, 'driftTopOutMinSlag'),
      file,
      'driftTopOutMinSlag',
      1,
      40,
    ),
    surgeMaxRadix: asInt(
      req(obj, 'surgeMaxRadix', file, 'surgeMaxRadix'),
      file,
      'surgeMaxRadix',
      3,
      36,
    ),
    compactHeatGain: asInt(
      req(obj, 'compactHeatGain', file, 'compactHeatGain'),
      file,
      'compactHeatGain',
      1,
      30,
    ),
    compactHeatCoolPerLock: asInt(
      req(obj, 'compactHeatCoolPerLock', file, 'compactHeatCoolPerLock'),
      file,
      'compactHeatCoolPerLock',
      1,
      10,
    ),
    compactHeatThrashThreshold,
    compactHeatMax,
  };
}

function loadWords(raw: unknown): readonly string[] {
  const file = 'words.json';
  const obj = asRecord(raw, file, 'words');
  const list = asArray(req(obj, 'words', file, 'words'), file, 'words');
  if (list.length !== 1024) fail(file, 'words', `expected exactly 1024 words (got ${list.length})`);
  const seen = new Set<string>();
  const out: string[] = [];
  for (let i = 0; i < list.length; i++) {
    const key = `words.${i}`;
    const word = asString(list[i], file, key);
    if (!/^[a-z]{3,14}$/.test(word)) {
      fail(file, key, 'expected 3..14 lowercase ASCII letters');
    }
    if (seen.has(word)) fail(file, key, `duplicate word '${word}'`);
    const fault = textFault(word);
    if (fault !== null) fail(file, key, fault);
    seen.add(word);
    out.push(word);
  }
  return out;
}

export function loadPatterns(raw: RawPatternInputs = {}): CompactPatterns {
  const input = asRecord(raw, 'patterns.json', 'root');
  const physics = loadPhysics(input.physics ?? physicsJson);
  const epochs = loadEpochs(input.epochs ?? epochsJson);
  for (let i = 0; i < epochs.epochs.length; i++) {
    if (epochs.epochs[i]!.gravitySub > physics.maxGravitySub) {
      fail(
        'epochs.json',
        `epochs.${i}.gravitySub`,
        `exceeds physics.maxGravitySub (${physics.maxGravitySub})`,
      );
    }
  }
  const cabinet = loadCabinet(input.cabinet ?? cabinetJson, epochs.epochs.length);
  const pieces = loadPieces(input.pieces ?? piecesJson);
  const compaction = loadCompaction(input.compaction ?? compactionJson);
  const words = loadWords(input.words ?? wordsJson);
  return { cabinet, physics, epochs, pieces, compaction, words };
}

export const DEFAULT_PATTERNS: CompactPatterns = loadPatterns();

export function tierMetaOf(tier: Tier, patterns: CompactPatterns = DEFAULT_PATTERNS): TierMeta {
  return patterns.cabinet.tiers[String(tier) as '0' | '1' | '2' | '3'];
}
