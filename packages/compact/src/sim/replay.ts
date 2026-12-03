// RLE Uint8 input bitmask replay encoder, decoder, and bit-exact verifier.

import { DEFAULT_PATTERNS, type CompactPatterns } from '../patterns';
import { parseCompactCode } from './code';
import { computeStateHash, createSim, stepSim } from './sim';
import type { ReplayData, ReplayFrame, SimState } from './types';

export const MAX_REPLAY_TICKS = 60 * 60 * 25;
export const MAX_REPLAY_PACKET_CHARS = MAX_REPLAY_TICKS * 8;

const BASE36_RE = /^[0-9a-z]+$/i;
const HEX_HASH_RE = /^[0-9a-f]{1,8}$/i;
const HEX_BYTE_RE = /^[0-9a-f]{1,2}$/i;

export class ReplayRecorder {
  private readonly code: string;
  private readonly dasOverride: number | null;
  private readonly arrOverride: number | null;
  private readonly frames: ReplayFrame[] = [];
  private totalTicks = 0;

  constructor(state: Pick<SimState, 'code' | 'dasOverride' | 'arrOverride'>) {
    this.code = state.code;
    this.dasOverride = state.dasOverride;
    this.arrOverride = state.arrOverride;
  }

  recordTick(mask: number): void {
    const clean = mask & 0xff;
    this.totalTicks += 1;
    const last = this.frames[this.frames.length - 1];
    if (last && last.mask === clean) {
      last.deltaTicks += 1;
    } else {
      this.frames.push({ deltaTicks: 1, mask: clean });
    }
  }

  finish(state: SimState): ReplayData {
    return {
      code: this.code,
      dasOverride: this.dasOverride,
      arrOverride: this.arrOverride,
      totalTicks: this.totalTicks,
      finalStateHash: computeStateHash(state),
      frames: this.frames.map((f) => ({ ...f })),
    };
  }
}

export function encodeReplayPacket(data: ReplayData): string {
  const header = [
    data.code,
    data.dasOverride === null ? '-' : data.dasOverride.toString(36),
    data.arrOverride === null ? '-' : data.arrOverride.toString(36),
    data.totalTicks.toString(36),
    (data.finalStateHash >>> 0).toString(16),
  ].join(':');
  const body = data.frames
    .map((f) => `${f.deltaTicks.toString(36)}.${(f.mask & 0xff).toString(16)}`)
    .join(',');
  return `${header}|${body}`;
}

export function decodeReplayPacket(
  packet: string,
  patterns: CompactPatterns = DEFAULT_PATTERNS,
): ReplayData | null {
  if (typeof packet !== 'string' || packet.length > MAX_REPLAY_PACKET_CHARS) return null;
  const bar = packet.indexOf('|');
  if (bar <= 0) return null;
  const headParts = packet.slice(0, bar).split(':');
  if (headParts.length !== 5) return null;

  const code = headParts[0]!;
  if (parseCompactCode(code, patterns.words) === null) return null;

  const dasRaw = headParts[1]!;
  const arrRaw = headParts[2]!;
  const totalTicksRaw = headParts[3]!;
  const hashRaw = headParts[4]!;

  if (!BASE36_RE.test(totalTicksRaw) || !HEX_HASH_RE.test(hashRaw)) return null;
  const totalTicks = parseInt(totalTicksRaw, 36);
  const parsedHash = parseInt(hashRaw, 16);
  if (
    Number.isNaN(totalTicks) ||
    totalTicks < 0 ||
    totalTicks > MAX_REPLAY_TICKS ||
    Number.isNaN(parsedHash)
  ) {
    return null;
  }
  const finalStateHash = parsedHash >>> 0;

  let dasOverride: number | null = null;
  if (dasRaw !== '-') {
    if (!BASE36_RE.test(dasRaw)) return null;
    dasOverride = parseInt(dasRaw, 36);
    if (
      Number.isNaN(dasOverride) ||
      dasOverride < patterns.physics.dasMinTicks ||
      dasOverride > patterns.physics.dasMaxTicks
    ) {
      return null;
    }
  }

  let arrOverride: number | null = null;
  if (arrRaw !== '-') {
    if (!BASE36_RE.test(arrRaw)) return null;
    arrOverride = parseInt(arrRaw, 36);
    if (Number.isNaN(arrOverride) || arrOverride < 0 || arrOverride > 10) {
      return null;
    }
  }

  const body = packet.slice(bar + 1);
  const frames: ReplayFrame[] = [];
  let sumTicks = 0;
  if (body.length === 0) {
    if (totalTicks !== 0) return null;
  } else {
    if (totalTicks === 0) return null;
    const tokens = body.split(',');
    if (tokens.length > totalTicks) return null;
    for (let i = 0; i < tokens.length; i++) {
      const pair = tokens[i]!.split('.');
      if (pair.length !== 2) return null;
      const deltaRaw = pair[0]!;
      const maskRaw = pair[1]!;
      if (!BASE36_RE.test(deltaRaw) || !HEX_BYTE_RE.test(maskRaw)) return null;
      const deltaTicks = parseInt(deltaRaw, 36);
      const mask = parseInt(maskRaw, 16);
      if (
        Number.isNaN(deltaTicks) ||
        deltaTicks < 1 ||
        deltaTicks > MAX_REPLAY_TICKS ||
        Number.isNaN(mask) ||
        mask < 0 ||
        mask > 255 ||
        sumTicks + deltaTicks > totalTicks
      ) {
        return null;
      }
      frames.push({ deltaTicks, mask });
      sumTicks += deltaTicks;
    }
  }
  if (sumTicks !== totalTicks) return null;

  return {
    code,
    dasOverride,
    arrOverride,
    totalTicks,
    finalStateHash,
    frames,
  };
}

export function runReplay(
  data: ReplayData,
  patterns: CompactPatterns = DEFAULT_PATTERNS,
): { state: SimState; hashMatches: boolean } {
  if (data === null || typeof data !== 'object' || Array.isArray(data)) {
    throw new TypeError(
      'runReplay requires a non-null ReplayData object (for example from decodeReplayPacket)',
    );
  }
  if (!Array.isArray(data.frames) || data.frames.length > MAX_REPLAY_TICKS) {
    throw new RangeError(`invalid replay frame count (max ${MAX_REPLAY_TICKS})`);
  }
  const state = createSim({
    code: data.code,
    dasOverride: data.dasOverride,
    arrOverride: data.arrOverride,
    patterns,
  });
  let ticksExecuted = 0;
  const isOver = () => state.phase === 'over';
  for (let i = 0; i < data.frames.length && !isOver() && ticksExecuted < MAX_REPLAY_TICKS; i++) {
    const f = data.frames[i]!;
    if (!Number.isInteger(f.deltaTicks) || f.deltaTicks < 1) {
      throw new RangeError(`invalid replay frame deltaTicks: ${String(f.deltaTicks)}`);
    }
    const count = Math.min(f.deltaTicks, MAX_REPLAY_TICKS - ticksExecuted);
    for (let t = 0; t < count && !isOver(); t++) {
      stepSim(state, f.mask, patterns);
      ticksExecuted += 1;
    }
  }
  const actualHash = computeStateHash(state);
  return { state, hashMatches: actualHash === data.finalStateHash >>> 0 };
}
