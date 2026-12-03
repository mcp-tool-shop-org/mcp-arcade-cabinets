import { describe, expect, it } from 'vitest';

import {
  COLS,
  CellKind,
  FLOOR_ROW,
  INPUT_COMPACT,
  INPUT_HARD_DROP,
  INPUT_LEFT,
  INPUT_RIGHT,
  INPUT_ROTATE_180,
  INPUT_ROTATE_CCW,
  INPUT_ROTATE_CW,
  INPUT_SOFT_DROP,
  MAX_REPLAY_PACKET_CHARS,
  MAX_REPLAY_TICKS,
  ReplayRecorder,
  createSim,
  decodeReplayPacket,
  encodeCompactCode,
  encodeReplayPacket,
  packCell,
  runReplay,
  stepSim,
  type Tier,
} from '../src/index';
import { COMPACT_FOOTER, SCREEN_FORBIDDEN, play, renderDiegeticScreen } from '../src/play';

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

    // Rejects unknown bot, bad code, non-object args, non-string bot, non-integer/non-finite seed, or bad tier
    expect(play(null as never).ok).toBe(false);
    expect(play({ bot: 123 as never }).ok).toBe(false);
    expect(play({ bot: 'unknown' }).ok).toBe(false);
    expect(play({ seed: Number.NaN }).ok).toBe(false);
    expect(play({ seed: Number.POSITIVE_INFINITY }).ok).toBe(false);
    expect(play({ seed: 1.5 }).ok).toBe(false);
    expect(play({ code: 'bad-code' }).ok).toBe(false);
    expect(play({ tier: 9 as Tier }).ok).toBe(false);
    expect(play({ tier: 1.5 as Tier }).ok).toBe(false);
  });

  it('rejects non-hex hashes, trailing garbage, invalid overrides/codes, oversized packets, and CPU DoS tick/frame counts', () => {
    const code = encodeCompactCode(123, 0);
    // Non-hex finalStateHash must be rejected (not coerced to 0 via NaN >>> 0)
    expect(decodeReplayPacket(`${code}:-:-:0:zzzz|`)).toBeNull();
    expect(decodeReplayPacket(`${code}:-:-:0:deadbeef!|`)).toBeNull();
    expect(decodeReplayPacket(`${code}:-:-:0:123456789|`)).toBeNull();

    // Trailing garbage in base-36/hex header or frame tokens
    expect(decodeReplayPacket(`${code}:-:-:1!z:0|1.0`)).toBeNull();
    expect(decodeReplayPacket(`${code}:-:-:1:0|1!.0`)).toBeNull();
    expect(decodeReplayPacket(`${code}:-:-:1:0|1.0z`)).toBeNull();
    expect(decodeReplayPacket(`${code}:6!:1:1:0|1.0`)).toBeNull();

    // Negative or out-of-range dasOverride / arrOverride
    expect(decodeReplayPacket(`${code}:-1:-:1:0|1.0`)).toBeNull();
    expect(decodeReplayPacket(`${code}:2:-:1:0|1.0`)).toBeNull();
    expect(decodeReplayPacket(`${code}:15:-:1:0|1.0`)).toBeNull();
    expect(decodeReplayPacket(`${code}:-:-1:1:0|1.0`)).toBeNull();
    expect(decodeReplayPacket(`${code}:-:b:1:0|1.0`)).toBeNull();

    // Invalid compact code
    expect(decodeReplayPacket('notaword-vector-latch:-:-:1:0|1.0')).toBeNull();

    // Oversized packet length guard before comma splitting
    const hugePacket = `${code}:-:-:1:0|${','.repeat(MAX_REPLAY_PACKET_CHARS + 1)}`;
    expect(decodeReplayPacket(hugePacket)).toBeNull();

    // CPU DoS upper bounds on totalTicks / deltaTicks / token count
    expect(decodeReplayPacket(`${code}:-:-:zzzzzz:0|zzzzzz.0`)).toBeNull();
    const overCap = (MAX_REPLAY_TICKS + 1).toString(36);
    expect(decodeReplayPacket(`${code}:-:-:${overCap}:0|${overCap}.0`)).toBeNull();
    expect(decodeReplayPacket(`${code}:-:-:0:0|1.0`)).toBeNull();

    // runReplay rejects excessive frame arrays and non-positive deltaTicks
    expect(() =>
      runReplay({
        code,
        dasOverride: null,
        arrOverride: null,
        totalTicks: 0,
        finalStateHash: 0,
        frames: new Array(MAX_REPLAY_TICKS + 1).fill({ deltaTicks: 0, mask: 0 }),
      }),
    ).toThrow(RangeError);
    expect(() =>
      runReplay({
        code,
        dasOverride: null,
        arrOverride: null,
        totalTicks: 1,
        finalStateHash: 0,
        frames: [{ deltaTicks: 0, mask: 0 }],
      }),
    ).toThrow(RangeError);

    // runReplay exits immediately on state.phase === 'over' even if ReplayData holds huge deltaTicks
    const idle = createSim({ code });
    const rec = new ReplayRecorder(idle);
    while (idle.phase !== 'over') {
      rec.recordTick(0);
      stepSim(idle, 0);
    }
    const crafted = rec.finish(idle);
    crafted.frames.push({ deltaTicks: 1_000_000_000, mask: 0 });
    const replayed = runReplay(crafted);
    expect(replayed.state.phase).toBe('over');
    expect(replayed.hashMatches).toBe(true);
  });

  it('renders live tiles inside shattered Anchor craters on FLOOR_ROW instead of masking with _', () => {
    const state = createSim({ seed: 17, tier: 0 });
    state.anchors[1].hp = 0;
    state.grid[FLOOR_ROW * COLS + 4] = 0;

    // Empty crater renders '_'
    let lines = renderDiegeticScreen(state);
    const floorLineIdx = 1 + 15; // header epoch line + 16 visible rows (row 19 is last)
    expect(lines[floorLineIdx]![1 + 4]).toBe('_');

    // Occupied crater renders the occupying tile glyph ('#' for SIGNAL, '%' for NOISE, '!' for HAZARD)
    state.grid[FLOOR_ROW * COLS + 4] = packCell(CellKind.SIGNAL);
    lines = renderDiegeticScreen(state);
    expect(lines[floorLineIdx]![1 + 4]).toBe('#');

    state.grid[FLOOR_ROW * COLS + 4] = packCell(CellKind.NOISE);
    lines = renderDiegeticScreen(state);
    expect(lines[floorLineIdx]![1 + 4]).toBe('%');

    state.grid[FLOOR_ROW * COLS + 4] = packCell(CellKind.HAZARD);
    lines = renderDiegeticScreen(state);
    expect(lines[floorLineIdx]![1 + 4]).toBe('!');
  });
});
