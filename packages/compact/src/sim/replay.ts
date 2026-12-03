// RLE Uint8 input bitmask replay encoder, decoder, and bit-exact verifier.

import { DEFAULT_PATTERNS, type CompactPatterns } from '../patterns';
import { computeStateHash, createSim, stepSim } from './sim';
import type { ReplayData, ReplayFrame, SimState } from './types';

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

export function decodeReplayPacket(packet: string): ReplayData | null {
  if (typeof packet !== 'string') return null;
  const bar = packet.indexOf('|');
  if (bar <= 0) return null;
  const headParts = packet.slice(0, bar).split(':');
  if (headParts.length !== 5) return null;

  const code = headParts[0]!;
  const dasRaw = headParts[1]!;
  const arrRaw = headParts[2]!;
  const totalTicks = parseInt(headParts[3]!, 36);
  const finalStateHash = parseInt(headParts[4]!, 16) >>> 0;
  if (Number.isNaN(totalTicks) || totalTicks < 0 || Number.isNaN(finalStateHash)) return null;

  const dasOverride = dasRaw === '-' ? null : parseInt(dasRaw, 36);
  const arrOverride = arrRaw === '-' ? null : parseInt(arrRaw, 36);
  if (
    (dasOverride !== null && Number.isNaN(dasOverride)) ||
    (arrOverride !== null && Number.isNaN(arrOverride))
  ) {
    return null;
  }

  const body = packet.slice(bar + 1);
  const frames: ReplayFrame[] = [];
  let sumTicks = 0;
  if (body.length > 0) {
    const tokens = body.split(',');
    for (let i = 0; i < tokens.length; i++) {
      const pair = tokens[i]!.split('.');
      if (pair.length !== 2) return null;
      const deltaTicks = parseInt(pair[0]!, 36);
      const mask = parseInt(pair[1]!, 16);
      if (
        Number.isNaN(deltaTicks) ||
        deltaTicks < 1 ||
        Number.isNaN(mask) ||
        mask < 0 ||
        mask > 255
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
  const state = createSim({
    code: data.code,
    dasOverride: data.dasOverride,
    arrOverride: data.arrOverride,
    patterns,
  });
  for (let i = 0; i < data.frames.length; i++) {
    const f = data.frames[i]!;
    for (let t = 0; t < f.deltaTicks; t++) {
      stepSim(state, f.mask, patterns);
    }
  }
  const actualHash = computeStateHash(state);
  return { state, hashMatches: actualHash === data.finalStateHash >>> 0 };
}
