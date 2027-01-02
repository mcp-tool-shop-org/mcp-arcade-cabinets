// @vitest-environment jsdom
//
// Procedural Web Audio engine for COMPACT!:
//   - 25 ms poll / 100 ms lookahead scheduler with stall clamp
//   - Click-free 0.001 -> 0 gain envelope termination before oscillator stop
//   - Read-only getOutputTimestamp() (`outputLatency` fallback) 16th-note scanline phase
//   - 24-voice priority ring stealer
//   - Interrupted / suspended lifecycle recovery on user unpause

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createSim } from '@mcp-arcade-cabinets/compact';

import {
  createCompactAudio,
  scheduleClickFreeEnvelope,
  type AudioContextLike,
} from '../src/compact-audio';

interface RecordedCall {
  op: string;
  value: number;
  time: number;
}

class MockParam {
  value = 0;
  calls: RecordedCall[] = [];
  setValueAtTime(value: number, time: number): void {
    this.value = value;
    this.calls.push({ op: 'set', value, time });
  }
  exponentialRampToValueAtTime(value: number, time: number): void {
    this.value = value;
    this.calls.push({ op: 'exp', value, time });
  }
  linearRampToValueAtTime(value: number, time: number): void {
    this.value = value;
    this.calls.push({ op: 'lin', value, time });
  }
  cancelScheduledValues(time: number): void {
    this.calls.push({ op: 'cancel', value: 0, time });
  }
}

class MockAudioContext implements AudioContextLike {
  currentTime = 1.0;
  sampleRate = 48000;
  state = 'running';
  outputLatency = 0.02;
  destination = {};
  timestamp: { contextTime?: number; performanceTime?: number } | null = null;
  gains: { gain: MockParam; disconnected: boolean; connect: () => void; disconnect: () => void }[] =
    [];
  oscillators: {
    type: OscillatorType;
    frequency: MockParam;
    startedAt: number[];
    stoppedAt: number[];
    connect: () => void;
    start: (when?: number) => void;
    stop: (when?: number) => void;
  }[] = [];
  resumeCalls = 0;
  suspendCalls = 0;
  closeCalls = 0;
  createGainError: Error | null = null;
  resumeImpl: (() => Promise<void>) | null = null;
  readonly listeners = new Map<string, Set<() => void>>();

  getOutputTimestamp(): { contextTime?: number; performanceTime?: number } {
    return this.timestamp ?? {};
  }

  createGain() {
    if (this.createGainError) throw this.createGainError;
    const g = {
      gain: new MockParam(),
      disconnected: false,
      connect: () => undefined,
      disconnect: () => {
        g.disconnected = true;
      },
    };
    this.gains.push(g);
    return g;
  }

  createOscillator() {
    const osc = {
      type: 'sine' as OscillatorType,
      frequency: new MockParam(),
      startedAt: [] as number[],
      stoppedAt: [] as number[],
      connect: () => undefined,
      start: (when = 0) => {
        osc.startedAt.push(when);
      },
      stop: (when = 0) => {
        osc.stoppedAt.push(when);
      },
    };
    this.oscillators.push(osc);
    return osc;
  }

  createStereoPanner() {
    return {
      pan: new MockParam(),
      connect: () => undefined,
    };
  }

  async resume(): Promise<void> {
    this.resumeCalls += 1;
    if (this.resumeImpl) return this.resumeImpl();
    this.state = 'running';
  }

  async suspend(): Promise<void> {
    this.suspendCalls += 1;
    this.state = 'suspended';
  }

  async close(): Promise<void> {
    this.closeCalls += 1;
    this.state = 'closed';
  }

  addEventListener(type: string, fn: () => void): void {
    let set = this.listeners.get(type);
    if (!set) {
      set = new Set();
      this.listeners.set(type, set);
    }
    set.add(fn);
  }

  removeEventListener(type: string, fn: () => void): void {
    this.listeners.get(type)?.delete(fn);
  }

  emitStateChange(nextState: string): void {
    this.state = nextState;
    for (const fn of [...(this.listeners.get('statechange') ?? [])]) fn();
  }
}

describe('COMPACT! procedural Web Audio engine', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('terminates gain envelopes cleanly via exponentialRampToValueAtTime(0.001) then setValueAtTime(0) before stop', () => {
    const param = new MockParam();
    const stopAt = scheduleClickFreeEnvelope(param, 2.0, 0.14, 0.005, 0.12);

    expect(param.calls[0]).toEqual({ op: 'set', value: 0.001, time: 2.0 });
    expect(param.calls[1]).toEqual({ op: 'exp', value: 0.14, time: 2.005 });
    expect(param.calls[2]!.op).toBe('exp');
    expect(param.calls[2]!.value).toBe(0.001);
    expect(param.calls[3]!.op).toBe('set');
    expect(param.calls[3]!.value).toBe(0);
    expect(param.calls[3]!.time).toBeGreaterThan(param.calls[2]!.time);
    expect(stopAt).toBeGreaterThan(param.calls[3]!.time);
  });

  it('clamps stalled lookahead scheduling after a background hitch without note bursts', async () => {
    const mockCtx = new MockAudioContext();
    const audio = createCompactAudio({
      music: 'on',
      contextFactory: () => mockCtx,
    });
    await audio.unlock();

    // Advance 25 ms normally -> schedules ~100 ms window (1-2 sixteenth steps)
    vi.advanceTimersByTime(25);
    const stepAfterNormal = audio.debug().stepIndex;
    expect(stepAfterNormal).toBeGreaterThan(0);
    expect(stepAfterNormal).toBeLessThanOrEqual(4);

    // Simulate a 12-second tab stall on AudioContext.currentTime while only firing one timer tick!
    mockCtx.currentTime += 12.0;
    vi.advanceTimersByTime(25);

    // Without the stall clamp, 12 seconds of 16th notes (~90+ steps) would burst at once;
    // with the stall clamp, at most one 100 ms window (~1-2 steps) schedules!
    const deltaSteps = audio.debug().stepIndex - stepAfterNormal;
    expect(deltaSteps).toBeLessThanOrEqual(4);

    audio.dispose();
  });

  it('derives 16th-note scanline phase [0, 16) from getOutputTimestamp() with outputLatency fallback', async () => {
    const mockCtx = new MockAudioContext();
    const audio = createCompactAudio({
      music: 'soft',
      contextFactory: () => mockCtx,
    });
    await audio.unlock();

    // Fallback path when getOutputTimestamp returns empty object (uses currentTime - outputLatency)
    mockCtx.timestamp = null;
    mockCtx.currentTime = 1.25;
    const fallbackPhase = audio.getScanlineRowPhase(1250);
    expect(fallbackPhase).toBeGreaterThanOrEqual(0);
    expect(fallbackPhase).toBeLessThan(16);

    // Explicit getOutputTimestamp() synchronization
    mockCtx.timestamp = { contextTime: 2.0, performanceTime: 2000 };
    const p0 = audio.getScanlineRowPhase(2000);
    const pHalf = audio.getScanlineRowPhase(2150);
    expect(p0).toBeGreaterThanOrEqual(0);
    expect(p0).toBeLessThan(16);
    expect(pHalf).not.toBe(p0);

    audio.dispose();
  });

  it('caps active polyphony at 24 voices via priority stealing and recovers from interrupted state', async () => {
    const mockCtx = new MockAudioContext();
    const audio = createCompactAudio({
      music: 'off',
      contextFactory: () => mockCtx,
    });
    await audio.unlock();

    const sim = createSim({ seed: 5, tier: 0 });
    audio.syncSimState(sim);

    // Fire 20 low-priority move ticks followed by 10 high-priority cascade/anchor events at the same timestamp
    for (let i = 0; i < 20; i++) {
      audio.emitEvents([{ kind: 'move', dir: 1 }]);
    }
    for (let i = 0; i < 6; i++) {
      audio.emitEvents([
        { kind: 'line_clear', rows: 2, summaryWeight: 2, vaporizedCells: 6, chain: 3 },
      ]);
    }

    expect(audio.debug().activeVoices).toBeLessThanOrEqual(24);
    expect(audio.debug().stolenVoices).toBeGreaterThan(0);

    // Simulate iOS/Safari 'interrupted' state during pause and verify resumeFromUser() recovers!
    audio.pause();
    expect(mockCtx.suspendCalls).toBe(1);
    mockCtx.state = 'interrupted';

    await audio.resumeFromUser();
    expect(mockCtx.resumeCalls).toBeGreaterThanOrEqual(1);
    expect(audio.debug().contextState).toBe('running');

    audio.dispose();
  });

  it('closes and caches failure when AudioContext wiring throws, handles resume() rejection, and never leaks timers or voices across pause/dispose', async () => {
    // 1. Wiring failure closes leaked context and prevents rebuild
    const broken = new MockAudioContext();
    broken.createGainError = new Error('wiring failed');
    let built = 0;
    const failedAudio = createCompactAudio({
      contextFactory: () => {
        built += 1;
        return broken;
      },
    });
    await failedAudio.unlock();
    expect(built).toBe(1);
    expect(broken.closeCalls).toBe(1);
    await failedAudio.unlock();
    expect(built).toBe(1);
    failedAudio.dispose();

    // 2. Rejected resume() is caught and unlock() while paused keeps scheduler stopped
    const pausedCtx = new MockAudioContext();
    pausedCtx.state = 'suspended';
    pausedCtx.resumeImpl = () => Promise.reject(new Error('gesture required'));
    const pausedAudio = createCompactAudio({
      music: 'on',
      contextFactory: () => pausedCtx,
    });
    pausedAudio.pause();
    await pausedAudio.unlock();
    vi.advanceTimersByTime(100);
    expect(pausedAudio.debug().stepIndex).toBe(0);
    pausedAudio.dispose();

    // 3. pause() / dispose() during pending await resume() prevents interval leak
    let resolveResume!: () => void;
    const raceCtx = new MockAudioContext();
    raceCtx.state = 'suspended';
    raceCtx.resumeImpl = () =>
      new Promise<void>((resolve) => {
        resolveResume = () => {
          raceCtx.state = 'running';
          resolve();
        };
      });
    const raceAudio = createCompactAudio({
      music: 'on',
      contextFactory: () => raceCtx,
    });
    const pendingUnlock = raceAudio.unlock();
    raceAudio.pause();
    resolveResume();
    await pendingUnlock;
    vi.advanceTimersByTime(100);
    expect(raceAudio.debug().stepIndex).toBe(0);

    const pendingUser = raceAudio.resumeFromUser();
    raceAudio.dispose();
    resolveResume();
    await pendingUser;
    vi.advanceTimersByTime(100);
    expect(raceAudio.debug().stepIndex).toBe(0);
    expect(raceCtx.listeners.get('statechange')?.size ?? 0).toBe(0);

    // 4. statechange recovery from interrupted + pruneExpiredVoices uses ctx.currentTime + disconnect on steal/dispose
    const liveCtx = new MockAudioContext();
    liveCtx.state = 'running';
    const liveAudio = createCompactAudio({
      music: 'on',
      contextFactory: () => liveCtx,
    });
    await liveAudio.unlock();
    liveCtx.emitStateChange('interrupted');
    await Promise.resolve();
    expect(liveCtx.resumeCalls).toBeGreaterThanOrEqual(1);

    // Schedule 24 move notes; lookahead notes stay alive, stealing disconnects victim gainNode
    for (let i = 0; i < 24; i++) {
      liveAudio.emitEvents([{ kind: 'move', dir: 1 }]);
    }
    expect(liveAudio.debug().activeVoices).toBe(24);
    liveAudio.emitEvents([
      { kind: 'line_clear', rows: 2, summaryWeight: 2, vaporizedCells: 6, chain: 2 },
    ]);
    expect(liveAudio.debug().stolenVoices).toBeGreaterThan(0);
    expect(liveCtx.gains.some((g) => g.disconnected)).toBe(true);

    liveAudio.dispose();
    expect(liveCtx.gains.every((g) => g.disconnected)).toBe(true);
    expect(liveCtx.listeners.get('statechange')?.size ?? 0).toBe(0);
  });

  it('guards non-finite or throwing timestamps, cleans up on external closed transitions, reports status transitions, and catches suspend/close rejections', async () => {
    const statuses: string[] = [];
    const extCtx = new MockAudioContext();
    extCtx.state = 'suspended';
    extCtx.resumeImpl = () => Promise.reject(new Error('blocked'));

    const audio = createCompactAudio({
      music: 'on',
      contextFactory: () => extCtx,
      onStatusChange: (s) => statuses.push(s),
    });

    await audio.unlock();
    expect(statuses).toContain('asleep');

    // Recover to running -> status updates to 'running'
    extCtx.resumeImpl = null;
    await audio.unlock();
    expect(statuses.at(-1)).toBe('running');

    // Non-finite inputs, outputLatency, and throwing getOutputTimestamp never return NaN
    extCtx.outputLatency = Number.NaN;
    extCtx.timestamp = { contextTime: Number.POSITIVE_INFINITY, performanceTime: Number.NaN };
    const pNan = audio.getScanlineRowPhase(Number.NaN);
    expect(Number.isFinite(pNan)).toBe(true);
    expect(pNan).toBeGreaterThanOrEqual(0);
    expect(pNan).toBeLessThan(16);

    extCtx.getOutputTimestamp = () => {
      throw new Error('timestamp unsupported');
    };
    const pThrow = audio.getScanlineRowPhase(1000);
    expect(Number.isFinite(pThrow)).toBe(true);

    // Rejecting suspend() / close() never produce unhandled rejections
    extCtx.suspend = () => Promise.reject(new Error('suspend refused'));
    extCtx.close = () => Promise.reject(new Error('close refused'));
    audio.pause();
    await Promise.resolve();
    await audio.resumeFromUser();

    // External 'closed' statechange stops scheduler and reports unavailable
    extCtx.emitStateChange('closed');
    expect(statuses.at(-1)).toBe('unavailable');
    expect(extCtx.listeners.get('statechange')?.size ?? 0).toBe(0);
    const stepsAtClose = audio.debug().stepIndex;
    vi.advanceTimersByTime(100);
    expect(audio.debug().stepIndex).toBe(stepsAtClose);

    audio.dispose();
  });

  it('scales master gain via setVolume and clamps non-finite/out-of-range values', async () => {
    const mockCtx = new MockAudioContext();
    const audio = createCompactAudio({
      music: 'off',
      volume: 0.5,
      contextFactory: () => mockCtx,
    });
    expect(audio.getVolume()).toBeCloseTo(0.5, 5);
    await audio.unlock();
    const master = mockCtx.gains[0]!;
    expect(master.gain.value).toBeCloseTo(0.425, 5);

    audio.setVolume(0);
    expect(audio.getVolume()).toBe(0);
    expect(master.gain.value).toBe(0);

    audio.setVolume(2);
    expect(audio.getVolume()).toBe(1);
    expect(master.gain.value).toBeCloseTo(0.85, 5);

    audio.dispose();
  });
});
