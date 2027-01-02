// Zero-dependency procedural Web Audio synthesizer & 25 ms / 100 ms two-clock
// lookahead scheduler for COMPACT!.
//
// Implements:
//   - Chris Wilson's 25 ms poll / 100 ms lookahead scheduler with stall clamp
//   - Read-only `getOutputTimestamp()` (`outputLatency` fallback) `t_audible`
//     16th-note beat phase (1 row per 16th note across the 16 visible rows)
//   - Click-free envelopes (`exponentialRampToValueAtTime(0.001, t)` followed by
//     `setValueAtTime(0, t + 0.001)` before `stop()`)
//   - Single AudioContext + 24-voice priority stealer
//   - Interrupted / suspended AudioContext lifecycle recovery on user unpause

import type { SimEvent, SimState } from '@mcp-arcade-cabinets/compact';

export type CompactMusicMode = 'soft' | 'on' | 'off';

export const COMPACT_MUSIC_MODES: readonly CompactMusicMode[] = ['soft', 'on', 'off'];
export const DEFAULT_COMPACT_MUSIC: CompactMusicMode = 'soft';

export function isCompactMusicMode(v: unknown): v is CompactMusicMode {
  return typeof v === 'string' && (COMPACT_MUSIC_MODES as readonly string[]).includes(v);
}

const MAX_VOICES = 24;
const LOOKAHEAD_POLL_MS = 25;
const SCHEDULE_AHEAD_SEC = 0.1;

// D Dorian scale frequencies (Hz) for rising Summary cascade bells & melodic bed
const DORIAN_HZ: readonly number[] = [
  293.66, // D4
  329.63, // E4
  349.23, // F4
  392.0, // G4
  440.0, // A4
  493.88, // B4
  523.25, // C5
  587.33, // D5
  659.25, // E5
  698.46, // F5
  783.99, // G5
  880.0, // A5
  1174.66, // D6
];

const BASS_PATTERN: readonly number[] = [
  73.42, 0, 73.42, 110.0, 87.31, 0, 98.0, 0, 73.42, 0, 110.0, 0, 123.47, 110.0, 98.0, 82.41,
];

interface AudioTimestampLike {
  contextTime?: number;
  performanceTime?: number;
}

export interface AudioContextLike {
  readonly currentTime: number;
  readonly sampleRate: number;
  readonly state: string;
  readonly outputLatency?: number;
  readonly baseLatency?: number;
  readonly destination: unknown;
  getOutputTimestamp?: () => AudioTimestampLike;
  createGain: () => GainNodeLike;
  createOscillator: () => OscillatorNodeLike;
  createStereoPanner?: () => StereoPannerNodeLike;
  createBiquadFilter?: () => BiquadFilterNodeLike;
  resume: () => Promise<void>;
  suspend?: () => Promise<void>;
  close: () => Promise<void>;
  addEventListener?: (type: string, listener: () => void) => void;
  removeEventListener?: (type: string, listener: () => void) => void;
}

interface AudioParamLike {
  value: number;
  setValueAtTime: (value: number, startTime: number) => void;
  exponentialRampToValueAtTime: (value: number, endTime: number) => void;
  linearRampToValueAtTime: (value: number, endTime: number) => void;
  cancelScheduledValues: (startTime: number) => void;
}

interface GainNodeLike {
  gain: AudioParamLike;
  connect: (dest: unknown) => void;
  disconnect: () => void;
}

interface OscillatorNodeLike {
  type: OscillatorType;
  frequency: AudioParamLike;
  connect: (dest: unknown) => void;
  disconnect?: () => void;
  start: (when?: number) => void;
  stop: (when?: number) => void;
}

interface StereoPannerNodeLike {
  pan: AudioParamLike;
  connect: (dest: unknown) => void;
}

interface BiquadFilterNodeLike {
  type: BiquadFilterType;
  frequency: AudioParamLike;
  Q: AudioParamLike;
  connect: (dest: unknown) => void;
}

interface ActiveVoice {
  id: number;
  priority: number;
  startedAt: number;
  endsAt: number;
  gainNode: GainNodeLike;
  stopNodes: OscillatorNodeLike[];
}

export interface CompactAudioEngine {
  unlock: () => Promise<void>;
  setMuted: (muted: boolean) => void;
  isMuted: () => boolean;
  setVolume: (volume: number) => void;
  getVolume: () => number;
  setMusicMode: (mode: CompactMusicMode) => void;
  getMusicMode: () => CompactMusicMode;
  pause: () => void;
  resumeFromUser: () => Promise<void>;
  syncSimState: (state: SimState) => void;
  emitEvents: (events: readonly SimEvent[]) => void;
  /** Returns visible scanline row phase in [0, 16), derived strictly from DAC output timestamp. */
  getScanlineRowPhase: (perfNowMs: number) => number;
  /** Inspection snapshot for unit tests. */
  debug: () => {
    activeVoices: number;
    stolenVoices: number;
    bpm: number;
    stepIndex: number;
    contextState: string;
  };
  dispose: () => void;
}

export type AudioContextStatus = 'running' | 'asleep' | 'unavailable';

export interface CreateCompactAudioOptions {
  muted?: boolean;
  volume?: number;
  music?: CompactMusicMode;
  contextFactory?: () => AudioContextLike | null;
  onStatusChange?: (status: AudioContextStatus) => void;
}

function defaultContextFactory(): AudioContextLike | null {
  const g = globalThis as unknown as {
    AudioContext?: new () => AudioContextLike;
    webkitAudioContext?: new () => AudioContextLike;
  };
  const Ctor = g.AudioContext ?? g.webkitAudioContext;
  if (!Ctor) return null;
  try {
    return new Ctor();
  } catch {
    return null;
  }
}

/**
 * Click-free gain envelope: ramps exponentially to 0.001 (never 0, which throws
 * on exponentialRampToValueAtTime), then snaps to 0 at +1 ms before oscillator stop.
 */
export function scheduleClickFreeEnvelope(
  param: AudioParamLike,
  startTime: number,
  peakGain: number,
  attackSec: number,
  ReleaseDurationSec: number,
): number {
  const safePeak = Math.max(0.0015, peakGain);
  const tAttack = startTime + Math.max(0.002, attackSec);
  const tDecay = tAttack + Math.max(0.008, ReleaseDurationSec);
  const tZero = tDecay + 0.001;
  param.setValueAtTime(0.001, startTime);
  param.exponentialRampToValueAtTime(safePeak, tAttack);
  param.exponentialRampToValueAtTime(0.001, tDecay);
  param.setValueAtTime(0, tZero);
  return tZero + 0.002;
}

export function createCompactAudio(opts: CreateCompactAudioOptions = {}): CompactAudioEngine {
  let muted = opts.muted === true;
  let volume =
    typeof opts.volume === 'number' && Number.isFinite(opts.volume)
      ? Math.max(0, Math.min(1, opts.volume))
      : 1;
  let musicMode: CompactMusicMode = opts.music ?? DEFAULT_COMPACT_MUSIC;
  const targetMasterGain = (): number => 0.85 * volume;
  const makeContext = opts.contextFactory ?? defaultContextFactory;

  let ctx: AudioContextLike | null = null;
  let masterGain: GainNodeLike | null = null;
  let subHumOsc: OscillatorNodeLike | null = null;
  let subHumGain: GainNodeLike | null = null;

  let schedulerTimer: ReturnType<typeof setInterval> | null = null;
  let paused = false;
  let disposed = false;
  let contextFailed = false;
  let wakingFromState = false;
  let unlockGen = 0;
  let lastStatus: AudioContextStatus | null = null;

  function notifyStatus(status: AudioContextStatus): void {
    if (disposed || lastStatus === status) return;
    lastStatus = status;
    opts.onStatusChange?.(status);
  }

  let bpm = 112;
  let primedChambers = 0;
  let minQuarantineLocks = 0;
  let nextNoteTime = 0;
  let stepIndex = 0;
  let barOriginAudioTime = 0;

  let nextVoiceId = 1;
  let stolenVoices = 0;
  const voices: ActiveVoice[] = [];

  function sixteenthDurationSec(): number {
    return 60 / bpm / 4;
  }

  function pruneExpiredVoices(now: number): void {
    for (let i = voices.length - 1; i >= 0; i--) {
      if (voices[i]!.endsAt <= now) {
        try {
          voices[i]!.gainNode.disconnect();
        } catch {
          /* already disconnected */
        }
        voices.splice(i, 1);
      }
    }
  }

  function allocateVoice(priority: number, now: number, endsAt: number): GainNodeLike | null {
    if (!ctx || !masterGain) return null;
    pruneExpiredVoices(ctx.currentTime);

    if (voices.length >= MAX_VOICES) {
      // Find oldest voice with lowest priority <= incoming priority!
      let victimIdx = -1;
      let lowestPrio = priority;
      let oldestStart = Infinity;
      for (let i = 0; i < voices.length; i++) {
        const v = voices[i]!;
        if (v.priority < lowestPrio || (v.priority === lowestPrio && v.startedAt < oldestStart)) {
          lowestPrio = v.priority;
          oldestStart = v.startedAt;
          victimIdx = i;
        }
      }
      if (victimIdx < 0) return null;
      const victim = voices[victimIdx]!;
      try {
        const t = ctx.currentTime;
        victim.gainNode.gain.cancelScheduledValues(t);
        victim.gainNode.gain.setValueAtTime(Math.max(0.001, victim.gainNode.gain.value || 0.01), t);
        victim.gainNode.gain.exponentialRampToValueAtTime(0.001, t + 0.006);
        victim.gainNode.gain.setValueAtTime(0, t + 0.007);
        for (const osc of victim.stopNodes) {
          osc.stop(t + 0.009);
        }
      } catch {
        /* ignore stop race */
      }
      try {
        victim.gainNode.disconnect();
      } catch {
        /* already disconnected */
      }
      voices.splice(victimIdx, 1);
      stolenVoices += 1;
    }

    const gainNode = ctx.createGain();
    const record: ActiveVoice = {
      id: nextVoiceId++,
      priority,
      startedAt: now,
      endsAt,
      gainNode,
      stopNodes: [],
    };
    voices.push(record);
    return gainNode;
  }

  function attachStopNode(gainNode: GainNodeLike, osc: OscillatorNodeLike): void {
    const found = voices.find((v) => v.gainNode === gainNode);
    if (found) found.stopNodes.push(osc);
  }

  function connectWithPan(source: GainNodeLike, pan: number): void {
    if (!ctx || !masterGain) return;
    if (pan !== 0 && typeof ctx.createStereoPanner === 'function') {
      const panner = ctx.createStereoPanner();
      panner.pan.setValueAtTime(Math.max(-1, Math.min(1, pan)), ctx.currentTime);
      source.connect(panner);
      panner.connect(masterGain);
    } else {
      source.connect(masterGain);
    }
  }

  function playTone(params: {
    freq: number;
    endFreq?: number;
    type: OscillatorType;
    when: number;
    attack: number;
    release: number;
    gain: number;
    priority: number;
    pan?: number;
  }): void {
    if (!ctx || muted || disposed) return;
    const totalEnd = params.when + params.attack + params.release + 0.01;
    const vGain = allocateVoice(params.priority, params.when, totalEnd);
    if (!vGain) return;

    const osc = ctx.createOscillator();
    osc.type = params.type;
    osc.frequency.setValueAtTime(Math.max(20, params.freq), params.when);
    if (params.endFreq !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(
        Math.max(20, params.endFreq),
        params.when + params.attack + params.release,
      );
    }

    const stopAt = scheduleClickFreeEnvelope(
      vGain.gain,
      params.when,
      params.gain,
      params.attack,
      params.release,
    );
    osc.connect(vGain);
    connectWithPan(vGain, params.pan ?? 0);
    attachStopNode(vGain, osc);
    osc.start(params.when);
    osc.stop(stopAt);
  }

  function playHazardChirp(when: number): void {
    if (!ctx || muted || disposed) return;
    const endAt = when + 0.16;
    const vGain = allocateVoice(4, when, endAt);
    if (!vGain) return;

    // Harsh inharmonic FM bit-crush chirp when a disguised Hazard enters NEXT!
    const carrier = ctx.createOscillator();
    const mod = ctx.createOscillator();
    const modGain = ctx.createGain();

    carrier.type = 'sawtooth';
    mod.type = 'square';
    carrier.frequency.setValueAtTime(620, when);
    carrier.frequency.setValueAtTime(415, when + 0.04);
    carrier.frequency.setValueAtTime(830, when + 0.08);
    mod.frequency.setValueAtTime(1480, when);
    modGain.gain.setValueAtTime(340, when);

    const stopAt = scheduleClickFreeEnvelope(vGain.gain, when, 0.14, 0.004, 0.12);
    mod.connect(modGain);
    modGain.connect(carrier.frequency);
    carrier.connect(vGain);
    connectWithPan(vGain, 0.25);

    attachStopNode(vGain, carrier);
    attachStopNode(vGain, mod);
    mod.start(when);
    carrier.start(when);
    mod.stop(stopAt);
    carrier.stop(stopAt);
  }

  function scheduleSixteenthStep(step: number, time: number): void {
    if (!ctx || muted || paused || disposed) return;

    // Anchor quarantine Geiger ticks on 16th-note subdivisions when a live Anchor is threatened!
    if (minQuarantineLocks > 0) {
      const urgent = minQuarantineLocks === 1;
      if (urgent || (step & 1) === 0) {
        playTone({
          freq: urgent ? 2400 : 1750,
          endFreq: 420,
          type: 'square',
          when: time,
          attack: 0.002,
          release: 0.022,
          gain: urgent ? 0.09 : 0.055,
          priority: 4,
        });
      }
    }

    if (musicMode === 'off') return;

    const stepDur = sixteenthDurationSec();
    if (musicMode === 'soft') {
      // Quiet phosphor pulse on quarter beats so nothing shouts
      if ((step & 3) === 0) {
        playTone({
          freq: step === 0 ? 146.83 : 110.0,
          type: 'triangle',
          when: time,
          attack: 0.008,
          release: stepDur * 1.4,
          gain: 0.045,
          priority: 1,
        });
      }
      return;
    }

    // Full 'on' adaptive Dorian synth bed
    const bassHz = BASS_PATTERN[step & 15] ?? 0;
    if (bassHz > 0) {
      playTone({
        freq: bassHz,
        type: 'sawtooth',
        when: time,
        attack: 0.006,
        release: stepDur * 1.5,
        gain: 0.065,
        priority: 1,
      });
    }
    if ((step & 1) === 1) {
      const arpNote = DORIAN_HZ[(step * 3) % 7]!;
      playTone({
        freq: arpNote,
        type: 'triangle',
        when: time,
        attack: 0.005,
        release: stepDur * 0.9,
        gain: 0.035,
        priority: 1,
        pan: (step & 2) === 0 ? -0.22 : 0.22,
      });
    }
  }

  function cleanupClosedContext(): void {
    stopScheduler();
    voices.length = 0;
    if (ctx) {
      ctx.removeEventListener?.('statechange', onContextStateChange);
    }
    ctx = null;
    masterGain = null;
    subHumOsc = null;
    subHumGain = null;
  }

  function schedulerTick(): void {
    if (!ctx || paused || disposed) return;
    if (ctx.state === 'closed') {
      cleanupClosedContext();
      notifyStatus('unavailable');
      return;
    }
    if (ctx.state !== 'running') return;

    // Stall clamp: never burst-play queued notes after a tab backgrounding or main-thread hitch!
    if (nextNoteTime < ctx.currentTime) {
      nextNoteTime = ctx.currentTime + 0.02;
      barOriginAudioTime = nextNoteTime - (stepIndex & 15) * sixteenthDurationSec();
    }

    while (nextNoteTime < ctx.currentTime + SCHEDULE_AHEAD_SEC) {
      if ((stepIndex & 15) === 0) {
        barOriginAudioTime = nextNoteTime;
      }
      scheduleSixteenthStep(stepIndex & 15, nextNoteTime);
      nextNoteTime += sixteenthDurationSec();
      stepIndex = (stepIndex + 1) & 0x7fffffff;
    }
  }

  function startScheduler(): void {
    if (schedulerTimer !== null || !ctx || ctx.state === 'closed' || disposed || paused) return;
    nextNoteTime = ctx.currentTime + 0.02;
    barOriginAudioTime = nextNoteTime;
    schedulerTimer = setInterval(schedulerTick, LOOKAHEAD_POLL_MS);
  }

  function stopScheduler(): void {
    if (schedulerTimer !== null) {
      clearInterval(schedulerTimer);
      schedulerTimer = null;
    }
  }

  const onContextStateChange = (): void => {
    if (disposed || !ctx) return;
    if (ctx.state === 'closed') {
      cleanupClosedContext();
      notifyStatus('unavailable');
      return;
    }
    if (ctx.state === 'running') {
      notifyStatus('running');
      if (!paused) {
        startScheduler();
        updateSubHum();
      }
      return;
    }
    if (!paused && !wakingFromState && (ctx.state === 'suspended' || ctx.state === 'interrupted')) {
      wakingFromState = true;
      const target = ctx;
      try {
        void Promise.resolve(target.resume())
          .then(() => {
            if (disposed || target !== ctx) return;
            if ((target.state as string) === 'closed') {
              cleanupClosedContext();
              notifyStatus('unavailable');
              return;
            }
            if (target.state === 'running') {
              notifyStatus('running');
              if (!paused) {
                startScheduler();
                updateSubHum();
              }
            } else if (!paused) {
              notifyStatus('asleep');
            }
          })
          .catch(() => {
            if (!disposed && target === ctx && !paused) {
              notifyStatus((target.state as string) === 'closed' ? 'unavailable' : 'asleep');
            }
          })
          .finally(() => {
            wakingFromState = false;
          });
      } catch {
        wakingFromState = false;
        if (!paused) notifyStatus('asleep');
      }
    }
  };

  function ensureContext(): AudioContextLike | null {
    if (disposed || contextFailed) {
      if (contextFailed) notifyStatus('unavailable');
      return null;
    }
    if (ctx) {
      if (ctx.state === 'closed') {
        cleanupClosedContext();
      } else {
        return ctx;
      }
    }
    let built: AudioContextLike | null = null;
    try {
      built = makeContext();
    } catch {
      contextFailed = true;
      notifyStatus('unavailable');
      return null;
    }
    if (!built) {
      notifyStatus('unavailable');
      return null;
    }

    try {
      const master = built.createGain();
      master.gain.setValueAtTime(muted ? 0 : targetMasterGain(), built.currentTime);
      master.connect(built.destination);

      // Continuous low sub-hum modulated by primed chamber presence
      const humOsc = built.createOscillator();
      const humGain = built.createGain();
      humOsc.type = 'sine';
      humOsc.frequency.setValueAtTime(55.0, built.currentTime);
      humGain.gain.setValueAtTime(0, built.currentTime);
      humOsc.connect(humGain);
      humGain.connect(master);
      humOsc.start(built.currentTime);

      ctx = built;
      masterGain = master;
      subHumOsc = humOsc;
      subHumGain = humGain;
      built.addEventListener?.('statechange', onContextStateChange);
      if (built.state === 'running') {
        notifyStatus('running');
        if (!paused) startScheduler();
      }
      return built;
    } catch {
      contextFailed = true;
      ctx = null;
      masterGain = null;
      subHumOsc = null;
      subHumGain = null;
      try {
        void Promise.resolve(built.close()).catch(() => undefined);
      } catch {
        /* ignore close failure */
      }
      notifyStatus('unavailable');
      return null;
    }
  }

  function updateSubHum(): void {
    if (!ctx || !subHumGain || disposed) return;
    const t = ctx.currentTime;
    const want = !muted && !paused && primedChambers > 0;
    subHumGain.gain.cancelScheduledValues(t);
    if (want) {
      subHumGain.gain.setValueAtTime(Math.max(0.001, subHumGain.gain.value || 0.001), t);
      subHumGain.gain.exponentialRampToValueAtTime(
        Math.min(0.08, 0.035 + primedChambers * 0.015),
        t + 0.06,
      );
    } else {
      subHumGain.gain.setValueAtTime(Math.max(0.001, subHumGain.gain.value || 0.001), t);
      subHumGain.gain.exponentialRampToValueAtTime(0.001, t + 0.04);
      subHumGain.gain.setValueAtTime(0, t + 0.041);
    }
  }

  async function unlock(): Promise<void> {
    if (disposed || paused) return;
    const gen = ++unlockGen;
    const c = ensureContext();
    if (!c) return;
    if (c.state === 'closed') {
      cleanupClosedContext();
      notifyStatus('unavailable');
      return;
    }
    let resumedOk = true;
    if (c.state === 'suspended' || c.state === 'interrupted') {
      try {
        await c.resume();
      } catch {
        resumedOk = false;
      }
    }
    if (disposed || c !== ctx || gen !== unlockGen) return;
    if ((c.state as string) === 'closed') {
      cleanupClosedContext();
      notifyStatus('unavailable');
      return;
    }
    if (paused) return;
    if (!resumedOk || c.state !== 'running') {
      notifyStatus('asleep');
      return;
    }
    notifyStatus('running');
    startScheduler();
    updateSubHum();
  }

  function pause(): void {
    paused = true;
    stopScheduler();
    updateSubHum();
    if (ctx && typeof ctx.suspend === 'function' && ctx.state === 'running') {
      try {
        void Promise.resolve(ctx.suspend()).catch(() => undefined);
      } catch {
        /* ignore synchronous suspend throw */
      }
    }
  }

  async function resumeFromUser(): Promise<void> {
    if (disposed) return;
    const gen = ++unlockGen;
    paused = false;
    const c = ensureContext();
    if (!c) return;
    if (c.state === 'closed') {
      cleanupClosedContext();
      notifyStatus('unavailable');
      return;
    }
    let resumedOk = true;
    if (c.state === 'suspended' || c.state === 'interrupted') {
      try {
        await c.resume();
      } catch {
        resumedOk = false;
      }
    }
    if (disposed || c !== ctx || gen !== unlockGen) return;
    if ((c.state as string) === 'closed') {
      cleanupClosedContext();
      notifyStatus('unavailable');
      return;
    }
    if (paused) return;
    if (!resumedOk || c.state !== 'running') {
      notifyStatus('asleep');
      return;
    }
    notifyStatus('running');
    nextNoteTime = c.currentTime + 0.02;
    startScheduler();
    updateSubHum();
  }

  function syncSimState(state: SimState): void {
    bpm = Math.min(144, 110 + state.epochIndex * 4);
    const prevPrimed = primedChambers;
    primedChambers = state.primed.chamberCount;

    let minQ = 0;
    for (let i = 0; i < 3; i++) {
      const a = state.anchors[i as 0 | 1 | 2];
      if (a.hp > 0 && a.quarantineLocks > 0) {
        if (minQ === 0 || a.quarantineLocks < minQ) minQ = a.quarantineLocks;
      }
    }
    minQuarantineLocks = minQ;

    if (prevPrimed !== primedChambers) {
      updateSubHum();
    }
  }

  function emitEvents(events: readonly SimEvent[]): void {
    if (!ctx || muted || paused || disposed || events.length === 0) return;
    const now = ctx.currentTime + 0.002;

    for (let i = 0; i < events.length; i++) {
      const ev = events[i]!;
      switch (ev.kind) {
        case 'spawn':
          if (ev.nextIsHazard) {
            playHazardChirp(now);
          }
          break;
        case 'move':
          playTone({
            freq: 210,
            endFreq: 250,
            type: 'triangle',
            when: now,
            attack: 0.002,
            release: 0.025,
            gain: 0.05,
            priority: 2,
            pan: ev.dir * 0.25,
          });
          break;
        case 'rotate':
          playTone({
            freq: ev.flip180 ? 520 : 390,
            endFreq: ev.kicked ? 680 : 480,
            type: 'sine',
            when: now,
            attack: 0.003,
            release: 0.04,
            gain: 0.07,
            priority: 2,
          });
          break;
        case 'lock':
          playTone({
            freq: ev.pieceClass === 'NOISE' ? 115 : 165,
            endFreq: 68,
            type: 'triangle',
            when: now,
            attack: 0.003,
            release: 0.06,
            gain: 0.09,
            priority: 3,
          });
          break;
        case 'chamber_primed':
          // Perfect fifth latch (D5 + A5)
          playTone({
            freq: 587.33,
            type: 'triangle',
            when: now,
            attack: 0.005,
            release: 0.14,
            gain: 0.09,
            priority: 3,
            pan: -0.15,
          });
          playTone({
            freq: 880.0,
            type: 'triangle',
            when: now + 0.028,
            attack: 0.005,
            release: 0.18,
            gain: 0.1,
            priority: 3,
            pan: 0.15,
          });
          break;
        case 'compact': {
          // Crisp vacuum implosion + upward Summary chime
          playTone({
            freq: 280,
            endFreq: 72,
            type: 'sawtooth',
            when: now,
            attack: 0.004,
            release: 0.16,
            gain: 0.14,
            priority: 4,
          });
          const chimeHz = ev.mintedSlag > 0 ? 155.56 : ev.mintedT2 > 0 ? 880.0 : 659.25;
          playTone({
            freq: chimeHz,
            type: ev.mintedSlag > 0 ? 'sawtooth' : 'sine',
            when: now + 0.035,
            attack: 0.006,
            release: 0.24,
            gain: 0.13,
            priority: 4,
          });
          break;
        }
        case 'compact_whiff':
          playTone({
            freq: 140,
            endFreq: 112,
            type: 'sine',
            when: now,
            attack: 0.003,
            release: 0.05,
            gain: 0.05,
            priority: 2,
          });
          break;
        case 'line_clear': {
          // Dorian cascade bells + stereo panner widening with chain depth!
          const idx = Math.min(
            DORIAN_HZ.length - 1,
            (ev.chain - 1) * 2 + (ev.summaryWeight > 0 ? 2 : 0),
          );
          const rootHz = DORIAN_HZ[idx]!;
          const fifthHz = DORIAN_HZ[Math.min(DORIAN_HZ.length - 1, idx + 4)]!;
          const spread = Math.min(0.85, 0.18 * ev.chain);
          playTone({
            freq: rootHz,
            type: 'sine',
            when: now,
            attack: 0.005,
            release: 0.26,
            gain: 0.13,
            priority: 5,
            pan: -spread,
          });
          playTone({
            freq: fifthHz,
            type: 'triangle',
            when: now + 0.03,
            attack: 0.005,
            release: 0.3,
            gain: 0.12,
            priority: 5,
            pan: spread,
          });
          break;
        }
        case 'epoch_gate':
          // TGM 99% metallic gate bell
          playTone({
            freq: 1046.5,
            type: 'sine',
            when: now,
            attack: 0.003,
            release: 0.34,
            gain: 0.11,
            priority: 4,
          });
          playTone({
            freq: 1480.0,
            type: 'sine',
            when: now + 0.005,
            attack: 0.003,
            release: 0.22,
            gain: 0.08,
            priority: 4,
          });
          break;
        case 'epoch_advance':
          playTone({
            freq: 440,
            endFreq: 880,
            type: 'triangle',
            when: now,
            attack: 0.01,
            release: 0.28,
            gain: 0.12,
            priority: 4,
          });
          break;
        case 'anchor_damaged':
          playTone({
            freq: 196,
            endFreq: 78,
            type: 'sawtooth',
            when: now,
            attack: 0.004,
            release: 0.24,
            gain: 0.15,
            priority: 5,
          });
          break;
        case 'anchor_shattered':
          // Deep sub shatter drop
          playTone({
            freq: 150,
            endFreq: 38,
            type: 'sawtooth',
            when: now,
            attack: 0.003,
            release: 0.42,
            gain: 0.18,
            priority: 5,
          });
          break;
        case 'anchor_repaired':
          // Warm Dorian sixth chord pad (D4 + F4 + B4)
          for (const [hz, pan] of [
            [293.66, -0.35],
            [349.23, 0],
            [493.88, 0.35],
          ] as const) {
            playTone({
              freq: hz,
              type: 'triangle',
              when: now,
              attack: 0.04,
              release: 0.45,
              gain: 0.09,
              priority: 5,
              pan,
            });
          }
          break;
        case 'top_out':
          playTone({
            freq: 293.66,
            endFreq: 73.42,
            type: 'sawtooth',
            when: now,
            attack: 0.01,
            release: 0.55,
            gain: 0.14,
            priority: 5,
          });
          break;
        default:
          break;
      }
    }
  }

  function getScanlineRowPhase(perfNowMs: number): number {
    const safePerf = Number.isFinite(perfNowMs) ? perfNowMs : 0;
    const safeBpm = Number.isFinite(bpm) && bpm > 0 ? bpm : 112;
    if (!ctx || ctx.state !== 'running' || paused) {
      const barMs = (60_000 / safeBpm) * 4;
      const out = (((safePerf % barMs) + barMs) % barMs) / (barMs / 16);
      return Number.isFinite(out) ? out : 0;
    }

    const current = Number.isFinite(ctx.currentTime) ? ctx.currentTime : 0;
    const latency =
      typeof ctx.outputLatency === 'number' && Number.isFinite(ctx.outputLatency)
        ? ctx.outputLatency
        : typeof ctx.baseLatency === 'number' && Number.isFinite(ctx.baseLatency)
          ? ctx.baseLatency
          : 0;
    let tAudible = current - latency;
    if (typeof ctx.getOutputTimestamp === 'function') {
      try {
        const ts = ctx.getOutputTimestamp();
        if (
          ts &&
          typeof ts.contextTime === 'number' &&
          Number.isFinite(ts.contextTime) &&
          ts.contextTime > 0 &&
          typeof ts.performanceTime === 'number' &&
          Number.isFinite(ts.performanceTime)
        ) {
          const elapsedSinceStampSec = Math.max(0, (safePerf - ts.performanceTime) / 1000);
          tAudible = ts.contextTime + elapsedSinceStampSec;
        }
      } catch {
        /* fall back to currentTime - latency */
      }
    }

    const stepSec = 60 / safeBpm / 4;
    const barSec = stepSec * 16;
    if (!Number.isFinite(tAudible) || !Number.isFinite(barSec) || barSec <= 0) return 0;
    const origin = Number.isFinite(barOriginAudioTime) ? barOriginAudioTime : 0;
    const rel = (((tAudible - origin) % barSec) + barSec) % barSec;
    const phase = (rel / barSec) * 16;
    return Number.isFinite(phase) ? phase : 0;
  }

  function applyMasterGain(): void {
    if (!ctx || !masterGain) return;
    const t = ctx.currentTime;
    const target = muted ? 0 : targetMasterGain();
    masterGain.gain.cancelScheduledValues(t);
    if (target <= 0.001) {
      masterGain.gain.setValueAtTime(Math.max(0.001, masterGain.gain.value || 0.001), t);
      masterGain.gain.exponentialRampToValueAtTime(0.001, t + 0.015);
      masterGain.gain.setValueAtTime(0, t + 0.016);
    } else {
      masterGain.gain.setValueAtTime(Math.max(0.001, masterGain.gain.value || 0.001), t);
      masterGain.gain.exponentialRampToValueAtTime(target, t + 0.02);
    }
  }

  function setMuted(nextMuted: boolean): void {
    muted = nextMuted;
    applyMasterGain();
    updateSubHum();
  }

  function setVolume(nextVolume: number): void {
    volume = Number.isFinite(nextVolume) ? Math.max(0, Math.min(1, nextVolume)) : 1;
    applyMasterGain();
  }

  function setMusicMode(mode: CompactMusicMode): void {
    musicMode = mode;
  }

  function dispose(): void {
    if (disposed) return;
    disposed = true;
    stopScheduler();
    for (const v of voices) {
      try {
        if (ctx) {
          for (const osc of v.stopNodes) osc.stop(ctx.currentTime + 0.005);
        }
      } catch {
        /* ignore */
      }
      try {
        v.gainNode.disconnect();
      } catch {
        /* already disconnected */
      }
    }
    voices.length = 0;
    if (ctx) {
      ctx.removeEventListener?.('statechange', onContextStateChange);
      try {
        subHumOsc?.stop(ctx.currentTime + 0.01);
      } catch {
        /* ignore */
      }
      try {
        subHumGain?.disconnect();
      } catch {
        /* ignore */
      }
      try {
        masterGain?.disconnect();
      } catch {
        /* ignore */
      }
      try {
        void Promise.resolve(ctx.close()).catch(() => undefined);
      } catch {
        /* ignore close failure */
      }
    }
    ctx = null;
    masterGain = null;
    subHumOsc = null;
    subHumGain = null;
  }

  return {
    unlock,
    setMuted,
    isMuted: () => muted,
    setVolume,
    getVolume: () => volume,
    setMusicMode,
    getMusicMode: () => musicMode,
    pause,
    resumeFromUser,
    syncSimState,
    emitEvents,
    getScanlineRowPhase,
    debug: () => ({
      activeVoices: voices.length,
      stolenVoices,
      bpm,
      stepIndex,
      contextState: ctx ? ctx.state : 'uninitialized',
    }),
    dispose,
  };
}
