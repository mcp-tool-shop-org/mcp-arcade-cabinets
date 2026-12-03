// Public surface of @mcp-arcade-cabinets/compact for the browser shell and tests.
// Note: src/play.ts is kept separate as the CLI play-through bundle entry.

export {
  ALL_SHAPES,
  DEFAULT_PATTERNS,
  FORM_FORBIDDEN,
  KICK_TRANSITIONS,
  MODEL_FORBIDDEN,
  SIGNAL_SHAPES,
  TIER_KEYS,
  VOICE_FORBIDDEN,
  loadPatterns,
  textFault,
  tierMetaOf,
  type CabinetLever,
  type CabinetWords,
  type CellOffset,
  type CompactPatterns,
  type CompactionLever,
  type EpochDef,
  type EpochQuotas,
  type EpochsLever,
  type KickTransition,
  type PhysicsLever,
  type PiecesLever,
  type RawPatternInputs,
  type ShapeDef,
  type TierMeta,
  type YieldBracket,
} from './patterns';

export {
  CELL_KIND_MASK,
  CELL_META_MASK,
  CELL_META_SHIFT,
  CELL_PRIMED_BIT,
  CELL_SUB_MASK,
  CELL_SUB_SHIFT,
  CellKind,
  INPUT_COMPACT,
  INPUT_HARD_DROP,
  INPUT_LEFT,
  INPUT_RIGHT,
  INPUT_ROTATE_180,
  INPUT_ROTATE_CCW,
  INPUT_ROTATE_CW,
  INPUT_SOFT_DROP,
  cellKind,
  cellMeta,
  cellSub,
  isCellPrimed,
  isConductiveKind,
  packCell,
  type ActivePiece,
  type AnchorState,
  type CellKindCode,
  type PieceClass,
  type PieceShapeId,
  type PreviewView,
  type PrimedSummary,
  type QueuedPiece,
  type ReplayData,
  type ReplayFrame,
  type RotationIndex,
  type SignalShapeId,
  type SimEvent,
  type SimPhase,
  type SimState,
  type SlabShapeId,
  type Tier,
  type TopOutCause,
} from './sim/types';

export { nextInt, nextUint32, shuffleInPlace, xmur3HashString, xmur3Mix } from './sim/rng';

export {
  COMPACT_SEED_MASK,
  compactCodeChecksum,
  diagnoseCompactCode,
  encodeCompactCode,
  normalizeCompactSeed,
  parseCompactCode,
  type ParsedCompactCode,
} from './sim/code';

export {
  BUFFER_ROWS,
  COLS,
  FLOOR_ROW,
  IDX_COL,
  IDX_ROW,
  TOTAL_ROWS,
  canPlace,
  dropDistance,
  tryRotateActive,
  type RotateResult,
} from './sim/rotation';

export {
  applyAnchorDamage,
  checkCompactUnquarantinedHazards,
  countBoardSlag,
  countUnframedNoise,
  executeCompaction,
  findCoupledHazardRow,
  highestOccupiedRow,
  maybeRepairCrackedAnchor,
  refreshPrimedState,
  resolveConductiveRows,
  settleAllColumns,
  settleColumnFrom,
  syncQuarantineClearance,
  type ChamberRecord,
  type LineClearOutcome,
} from './sim/compaction';

export { applyDynamicFairnessGuards, fillQueue, getPreviewWindow } from './sim/scheduler';

export {
  cloneSim,
  computeStateHash,
  createSim,
  stepSim,
  surgeRadixGlyphs,
  type CreateSimOptions,
} from './sim/sim';

export {
  MAX_REPLAY_PACKET_CHARS,
  MAX_REPLAY_TICKS,
  ReplayRecorder,
  decodeReplayPacket,
  encodeReplayPacket,
  runReplay,
} from './sim/replay';

export {
  BOT_NAMES,
  createBot,
  runBotEpisode,
  type BotName,
  type BotRunSummary,
  type CompactBot,
} from './bots';
