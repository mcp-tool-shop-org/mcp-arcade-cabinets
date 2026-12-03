// The voicer (G15): the client of the host-side voice worker, and the
// timing rule for a spoken line. A line is sent to the worker the moment
// it is admitted (one beat ahead); the worker speaks it, hears it back and
// runs fx-dub's spoken-content receipt. A take whose receipt failed is
// never played. A take that arrives while its line is on the field plays
// at once; one that misses its beat waits for the next breather; one
// still unplayed at the scene is dropped. Words only in every status.

import type { VoiceJob } from './host';
import { BAD_PAYLOAD, noWorkerWords, receiptWords, refusedWords, VOICE_WORDS } from './voice-words';

export { VOICE_WORDS };

/**
 * The least a job needs to be spoken: the gated words, what kind of line it
 * is, and the delivery. `VoiceJob` (a boss's line) satisfies this, and so
 * does the typing cabinet's user line, which is why `speakLine` asks for
 * this and not for the shooter's own job. Nothing about a fact, a tape or a
 * level is in here; the worker never sees one.
 */
export interface SpeakJob {
  text: string;
  kind: string;
  voice: { preset: string; rate: number; loudness: number };
  /** The longest mid-line pause the receipt allows, seconds (authored data). */
  maxGap: number;
}

export interface VoiceReceipt {
  id: string;
  ok: boolean;
  text: string;
  heard: string;
  duration_s: number;
  tts_s: number;
  asr_s: number;
  cached: boolean;
  checks: { check: string; ok: boolean; detail: string }[];
  /** Served only when the receipt passed. */
  url: string | null;
}

export interface SpeakAnswer {
  receipt: VoiceReceipt | null;
  /** Words for the status line. */
  status: 'voiced' | 'receipt failed' | 'no worker' | 'refused' | 'speak failed';
  ms: number;
  /** 400 is a bad job on a live worker; 401 is not ready. */
  refused?: 'payload' | 'auth';
  /** Set when the speak POST was aborted. */
  why?: 'timeout';
  /** Path-free worker `error` field from a 400/401/500 JSON body. */
  error?: string;
}

/**
 * The `error` word for a worker that answered and whose answer was not a
 * receipt: a 200 carrying a proxy's HTML error page, a truncated body, or
 * anything else `res.json()` cannot read.
 *
 * It rides on `receipt failed` rather than on `no worker` on purpose. The
 * worker is live — it answered — and `no worker` drops it for the rest of
 * the session on that word, which is what a live-but-wrong worker was
 * being reported as. The sibling client next door already has the right
 * vocabulary for this shape (`ollama bad payload`).
 *
 * The literal now lives in `voice-words.ts`, the leaf both voicers import,
 * so the typing cabinet can tell this case apart from any other failed
 * receipt without a value import of this file. Re-exported here because
 * this is where callers have always read it.
 */
export { BAD_PAYLOAD };

export interface VoiceOpts {
  /** The worker's base, e.g. `/voice` behind the dev proxy or `http://127.0.0.1:7788`. */
  url: string;
  /** The worker's bearer token, when it binds beyond loopback (VOICE_TOKEN). */
  token?: string;
  fetchImpl?: typeof fetch;
}

function headersFor(opts: VoiceOpts, json = false): Record<string, string> {
  const h: Record<string, string> = {};
  if (json) h['content-type'] = 'application/json';
  if (opts.token) h.authorization = `Bearer ${opts.token}`;
  return h;
}

export const MAX_VOICE_BYTES = 64 * 1024;
const MAX_ERROR_BYTES = 16 * 1024;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function baseUrl(url: string): string {
  let end = url.length;
  while (end > 0 && url.charCodeAt(end - 1) === 47) end--;
  return url.slice(0, end);
}

export async function readJsonCapped(res: Response, maxBytes: number): Promise<unknown> {
  const lenHeader = res.headers?.get?.('content-length');
  if (lenHeader !== null && lenHeader !== undefined) {
    const declared = Number(lenHeader);
    if (Number.isFinite(declared) && declared > maxBytes) {
      await res.body?.cancel?.().catch(() => undefined);
      throw new Error('voice response exceeds size cap');
    }
  }
  if (res.body && typeof res.body.getReader === 'function') {
    const reader = res.body.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          total += value.byteLength;
          if (total > maxBytes) {
            await reader.cancel().catch(() => undefined);
            throw new Error('voice response exceeds size cap');
          }
          chunks.push(value);
        }
      }
    } finally {
      reader.releaseLock();
    }
    const merged = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
      merged.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return JSON.parse(new TextDecoder().decode(merged)) as unknown;
  }
  if (typeof res.text === 'function') {
    const text = await res.text();
    if (new TextEncoder().encode(text).byteLength > maxBytes) {
      throw new Error('voice response exceeds size cap');
    }
    return JSON.parse(text) as unknown;
  }
  return (await res.json()) as unknown;
}

/** Worker error field, dropped if it looks like a path. Never a home path. */
async function readError(res: Response): Promise<string | undefined> {
  try {
    const j = await readJsonCapped(res, MAX_ERROR_BYTES);
    if (!isPlainObject(j) || typeof j.error !== 'string') return undefined;
    const e = j.error.trim();
    if (e === '' || e.includes('/') || e.includes('\\') || /[A-Za-z]:[\\/]/.test(e)) {
      return undefined;
    }
    return e.slice(0, 80);
  } catch {
    return undefined;
  }
}

/**
 * The only shape a playable take's url may have: the worker's own
 * `/audio/<id>.wav`, whose id is the hex digest `line_id()` mints. Both
 * voicers hand `receipt.url` on to a play hook that makes it a media url in
 * a browser, so a hostile or misconfigured worker at VOICE_URL would
 * otherwise control that string. The launcher's proxy allowlist blocks the
 * practical exploit, but it lives in another package; this keeps the
 * guarantee in the client both cabinets share.
 */
export const AUDIO_URL = /^\/audio\/[0-9a-f]{8,64}\.wav$/;

/** Milliseconds a liveness probe may take before the worker counts as absent. */
export const PROBE_MS = 200;

/** Milliseconds a speak POST may take before the worker counts as absent. */
export const SPEAK_MS = 20_000;

export type VoiceHealthProbe =
  { status: 'ready'; engine: string } | { status: 'refused' } | { status: 'no-worker' };

/**
 * Probe GET /stats with the bearer and distinguish HTTP 401 auth refusal
 * from unreachable or non-ok/unreadable workers.
 */
export async function probeVoiceHealth(
  opts: VoiceOpts & { timeoutMs?: number },
): Promise<VoiceHealthProbe> {
  const f = opts.fetchImpl ?? fetch;
  const ctl = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = ctl ? setTimeout(() => ctl.abort(), opts.timeoutMs ?? PROBE_MS) : null;
  try {
    const res = await f(`${baseUrl(opts.url)}/stats`, {
      headers: headersFor(opts),
      redirect: 'error',
      ...(ctl ? { signal: ctl.signal } : {}),
    });
    if (res.status === 401) return { status: 'refused' };
    if (!res.ok) return { status: 'no-worker' };
    const j = await readJsonCapped(res, MAX_VOICE_BYTES);
    if (!isPlainObject(j) || j.ok !== true) return { status: 'no-worker' };
    return { status: 'ready', engine: String(j.engine ?? '') };
  } catch {
    return { status: 'no-worker' };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * Whether a worker will speak for us. Open GET /health is not enough: it
 * never requires the bearer, so a token mismatch still looks live while
 * POST /speak 401s. Probe GET /stats with the bearer; 401 is not ready.
 * Null when none. The probe aborts after PROBE_MS so it can run beside
 * the beat, never on it.
 */
export async function voiceHealth(
  opts: VoiceOpts & { timeoutMs?: number },
): Promise<{ engine: string } | null> {
  const probe = await probeVoiceHealth(opts);
  return probe.status === 'ready' ? { engine: probe.engine } : null;
}

/** Ask the worker to speak one gated line in the persona's voice and receipt it. */
export async function speakLine(
  job: SpeakJob,
  opts: VoiceOpts & { timeoutMs?: number },
): Promise<SpeakAnswer> {
  const f = opts.fetchImpl ?? fetch;
  const t0 = Date.now();
  const ctl = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = ctl ? setTimeout(() => ctl.abort(), opts.timeoutMs ?? SPEAK_MS) : null;
  try {
    const res = await f(`${baseUrl(opts.url)}/speak`, {
      method: 'POST',
      headers: headersFor(opts, true),
      redirect: 'error',
      body: JSON.stringify({
        text: job.text,
        kind: job.kind,
        preset: job.voice.preset,
        rate: job.voice.rate,
        loudness: job.voice.loudness,
        max_gap_s: job.maxGap,
      }),
      ...(ctl ? { signal: ctl.signal } : {}),
    });
    const ms = Date.now() - t0;
    if (res.status === 400 || res.status === 401 || res.status === 500) {
      const error = await readError(res);
      if (res.status === 500) {
        return { receipt: null, status: 'speak failed', ms, ...(error ? { error } : {}) };
      }
      return {
        receipt: null,
        status: 'refused',
        ms,
        refused: res.status === 401 ? 'auth' : 'payload',
        ...(error ? { error } : {}),
      };
    }
    if (!res.ok) return { receipt: null, status: 'no worker', ms };
    let raw: unknown;
    try {
      raw = await readJsonCapped(res, MAX_VOICE_BYTES);
    } catch {
      return { receipt: null, status: 'receipt failed', ms, error: BAD_PAYLOAD };
    }
    if (!isPlainObject(raw)) {
      return { receipt: null, status: 'receipt failed', ms, error: BAD_PAYLOAD };
    }
    const r = raw as unknown as VoiceReceipt;
    if (r.ok !== true) return { receipt: r, status: 'receipt failed', ms };
    // A passed receipt whose url is not the worker's own take path is not a
    // take: treat it as a failed receipt so nothing downstream plays it.
    if (typeof r.url !== 'string' || !AUDIO_URL.test(r.url)) {
      return { receipt: r, status: 'receipt failed', ms };
    }
    return { receipt: r, status: 'voiced', ms };
  } catch (err) {
    const ms = Date.now() - t0;
    const timedOut =
      ctl?.signal.aborted === true || (err instanceof Error && err.name === 'AbortError');
    return {
      receipt: null,
      status: 'no worker',
      ms,
      ...(timedOut ? { why: 'timeout' as const } : {}),
    };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export interface VoicerStats {
  asked: number;
  voiced: number;
  playedOnBeat: number;
  playedInBreather: number;
  dropped: number;
  receiptFailed: number;
  noWorker: number;
  /**
   * A worker that answered 500. It had no bucket, so `asked` could exceed
   * the outcomes by the number of takes a worker had failed outright and
   * the difference read as takes still in flight.
   */
  speakFailed: number;
  /** A 400 (bad job) or a 401 (bearer). Same gap, same reason. */
  refused: number;
  cached: number;
  msSum: number;
}

/**
 * Every outcome a settled take can have. `asked` is this sum plus what is
 * still in flight, which is the identity `voiceOutcomes` lets a test state
 * rather than infer — `dropped` is not in it, because a take can be voiced
 * and then dropped and would otherwise be counted twice.
 */
export function voiceOutcomes(s: VoicerStats): number {
  return s.voiced + s.receiptFailed + s.noWorker + s.speakFailed + s.refused;
}

export interface Voicer {
  /** The host's voice hook: hand a job in. */
  job(job: VoiceJob): void;
  /**
   * Call every frame with the round clock, the caption on the field (kind
   * and text, or null), whether the round is in a breather, and whether it
   * ended.
   */
  tick(
    t: number,
    caption: { kind: string; text: string; line?: string } | null,
    breather: boolean,
    ended: boolean,
  ): void;
  stats(): VoicerStats;
  status(): string;
}

export interface VoicerOpts {
  speak: (job: VoiceJob) => Promise<SpeakAnswer>;
  /** Play a passed take by its url. */
  play: (url: string, job: VoiceJob) => void;
  /** Seconds a line stays on the field (the sim's SAY_CAPTION_T). */
  captionSeconds: number;
  onStatus?: (status: string) => void;
}

/**
 * The timing rule. One take in flight at a time; a new job while one is
 * pending replaces it, and drops a take that is ready or held for the
 * breather (the boss says the newer thing). Ending the round bumps the
 * generation token so a late receipt cannot land next round. The take
 * plays at once if its own line is on the field, or within the caption
 * window on a clear field; never over a catch or a wave card; else at
 * the next breather; else never.
 */
export function createVoicer(opts: VoicerOpts): Voicer {
  const stats: VoicerStats = {
    asked: 0,
    voiced: 0,
    playedOnBeat: 0,
    playedInBreather: 0,
    dropped: 0,
    receiptFailed: 0,
    noWorker: 0,
    speakFailed: 0,
    refused: 0,
    cached: 0,
    msSum: 0,
  };
  let token = 0;
  let pending: { job: VoiceJob; token: number } | null = null;
  let ready: { job: VoiceJob; url: string } | null = null;
  let held: { job: VoiceJob; url: string } | null = null;
  let last = 'voice waiting';
  let now = 0;
  const say = (s: string) => {
    last = s;
    opts.onStatus?.(s);
  };

  return {
    job(job) {
      const mine = ++token;
      pending = { job, token: mine };
      // One take at a time: a newer line drops a held breather take and an
      // already-receipted ready take, so the next tick cannot play the stale
      // line over (or beside) the new one.
      if (held) {
        held = null;
        stats.dropped += 1;
      }
      if (ready) {
        ready = null;
        stats.dropped += 1;
      }
      stats.asked += 1;
      say(VOICE_WORDS.asked);
      void opts
        .speak(job)
        .then((a) => {
          if (!pending || pending.token !== mine) return;
          pending = null;
          stats.msSum += a.ms;
          if (a.status === 'voiced' && a.receipt?.url) {
            stats.voiced += 1;
            if (a.receipt.cached) stats.cached += 1;
            ready = { job, url: a.receipt.url };
            say(VOICE_WORDS.receipt);
            return;
          }
          if (a.status === 'receipt failed') {
            stats.receiptFailed += 1;
            say(receiptWords(a.error));
            return;
          }
          if (a.status === 'speak failed') {
            stats.speakFailed += 1;
            say(VOICE_WORDS.speakFailed);
            return;
          }
          if (a.status === 'no worker') {
            stats.noWorker += 1;
            say(noWorkerWords(a.why));
            return;
          }
          stats.refused += 1;
          // One static phrase per class, and never `a.error`. This used to
          // interpolate the worker's own error word behind a filter of digits
          // and path separators only, so an engine, a model or a vendor name
          // in a worker's refusal body landed on the bezel. The sibling
          // voicer refused exactly this and wrote down why; the rule is one
          // rule and this is the half that was not keeping it (G17).
          say(refusedWords(a.refused));
        })
        .catch(() => {
          if (!pending || pending.token !== mine) return;
          pending = null;
          stats.noWorker += 1;
          say(VOICE_WORDS.noAnswer);
        });
    },
    tick(t, caption, breather, ended) {
      now = t;
      if (ended) {
        token += 1;
        if (ready || held || pending) stats.dropped += 1;
        pending = null;
        ready = null;
        held = null;
        return;
      }
      if (ready) {
        // Its own line is on the field, or the field is clear and its time
        // is within the caption window: play now. Never over a catch or a card.
        // Its own line: a seat's aside, or the boss's spawn line under its wave card.
        const ownLine =
          caption !== null &&
          ((caption.kind === 'aside' && caption.text === ready.job.text) ||
            (caption.kind === 'wave' && caption.line === ready.job.text));
        const clearWindow = caption === null && now < ready.job.at + opts.captionSeconds;
        if (ownLine || clearWindow) {
          opts.play(ready.url, ready.job);
          stats.playedOnBeat += 1;
          say('voice: spoke on the beat');
          ready = null;
        } else {
          // Missed its beat: wait for the next breather.
          held = ready;
          ready = null;
          say('voice: held for the breather');
        }
      }
      if (held && breather) {
        opts.play(held.url, held.job);
        stats.playedInBreather += 1;
        say('voice: spoke in the breather');
        held = null;
      }
    },
    stats: () => stats,
    status: () => last,
  };
}
