import { describe, expect, it } from 'vitest';

import {
  INPUT_COMPACT,
  INPUT_HARD_DROP,
  INPUT_LEFT,
  INPUT_RIGHT,
  INPUT_ROTATE_180,
  INPUT_ROTATE_CCW,
  INPUT_ROTATE_CW,
  INPUT_SOFT_DROP,
  ReplayRecorder,
  createSim,
  decodeReplayPacket,
  encodeReplayPacket,
  runReplay,
  stepSim,
} from '../src/index';
import { COMPACT_FOOTER, SCREEN_FORBIDDEN, play } from '../src/play';

describe('Uint8 RLE replay & CLI play-through screen gate', () => {
  it('compresses held inputs into RLE deltaTicks and preserves all 8 input bits', () => {
    const sim = createSim({ seed: 88, tier: 0 });
    const rec = new ReplayRecorder(sim);
    const masks = [
      INPUT_LEFT,
      INPUT_LEFT,
      INPUT_LEFT,
      INPUT_ROTATE_CW,
      INPUT_RIGHT,
      INPUT_ROTATE_CCW,
      INPUT_ROTATE_180,
      INPUT_SOFT_DROP,
      INPUT_SOFT_DROP,
      INPUT_COMPACT,
      INPUT_HARD_DROP,
    ];
    for (const m of masks) {
      rec.recordTick(m);
      stepSim(sim, m);
    }
    const finished = rec.finish(sim);
    expect(finished.totalTicks).toBe(masks.length);
    expect(finished.frames.length).toBe(8);

    const encoded = encodeReplayPacket(finished);
    const decoded = decodeReplayPacket(encoded);
    expect(decoded).not.toBeNull();
    const replayed = runReplay(decoded!);
    expect(replayed.hashMatches).toBe(true);
  });

  it('prints a zero-digit, zero-SCREEN_FORBIDDEN screen between the 3-line header and window: footer', () => {
    const out = play({ tier: 0, bot: 'idle', seed: 3 });
    expect(out.ok).toBe(true);
    expect(out.leaked).toBe(false);
    expect(out.overrun).toBe(false);

    const lines = out.text.split('\n');
    expect(lines[0]).toBe('COMPACT!');
    const footerIdx = lines.findIndex((l, i) => i >= 3 && l.startsWith(COMPACT_FOOTER));
    expect(footerIdx).toBeGreaterThan(3);

    const screenLines = lines.slice(3, footerIdx);
    expect(screenLines.length).toBeGreaterThanOrEqual(18);
    for (const line of screenLines) {
      expect(SCREEN_FORBIDDEN.test(line), `screen line leaked: ${line}`).toBe(false);
    }

    // Replaying by printed 3-word code reproduces the exact piece count
    const byCode = play({ code: out.code, bot: 'idle' });
    expect(byCode.ok).toBe(true);
    expect(byCode.pieces).toBe(out.pieces);

    // Rejects unknown bot or bad code cleanly without throwing
    expect(play({ bot: 'unknown' }).ok).toBe(false);
    expect(play({ code: 'bad-code' }).ok).toBe(false);
  });
});
