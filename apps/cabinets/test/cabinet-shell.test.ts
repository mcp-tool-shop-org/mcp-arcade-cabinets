// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import {
  chromeTarget,
  cleanVolume,
  resumeAudio,
  seatGroup,
  syncMuteButton,
  volumeSlider,
  watchVoice,
  whatItIs,
  whyDisabled,
} from '../src/cabinet-shell';

afterEach(() => {
  vi.useRealTimers();
});

it('preserves both accessible descriptions and routes control keys to the control', () => {
  const control = document.createElement('input');
  const explanation = whatItIs(control, 'feature', 'Reads the call');
  const disabled = whyDisabled(control, 'reason', 'Unavailable');
  const group = seatGroup(control, explanation, disabled.why);
  expect(control.getAttribute('aria-describedby')).toBe('feature reason');
  expect(group.contains(disabled.why)).toBe(true);
  expect(chromeTarget(control)).toBe(true);
  disabled.set(false);
  expect(disabled.why.hidden).toBe(true);
});

it('waits for each probe and drops a late reply on teardown', async () => {
  vi.useFakeTimers();
  let finish!: (value: boolean) => void;
  const health = vi.fn(
    () =>
      new Promise<boolean>((resolve) => {
        finish = resolve;
      }),
  );
  const ready = vi.fn();
  const down = vi.fn();
  const stop = watchVoice({
    enabled: true,
    inactive: () => false,
    health,
    ready,
    down,
    delay: () => 20,
  });
  await vi.advanceTimersByTimeAsync(100);
  expect(health).toHaveBeenCalledTimes(1);
  finish(false);
  await vi.advanceTimersByTimeAsync(21);
  expect(down).toHaveBeenCalledOnce();
  expect(health).toHaveBeenCalledTimes(2);
  stop();
  finish(true);
  await vi.advanceTimersByTimeAsync(100);
  expect(ready).not.toHaveBeenCalled();
  expect(vi.getTimerCount()).toBe(0);
});

it('does not apply a previous context resume result to a replacement cabinet', async () => {
  const report = vi.fn();
  let current: AudioContext | null = { state: 'suspended', resume: async () => {} } as AudioContext;
  resumeAudio(
    () => current,
    () => false,
    report,
  );
  current = null;
  await Promise.resolve();
  expect(report).not.toHaveBeenCalled();
});

it('clamps volume, synchronizes mute aria-pressed, and wires volume slider aria-valuetext', () => {
  expect(cleanVolume(0.5)).toBe(0.5);
  expect(cleanVolume(-1)).toBe(0);
  expect(cleanVolume(2)).toBe(1);
  expect(cleanVolume(Number.NaN, 0.7)).toBe(0.7);

  const btn = document.createElement('button');
  syncMuteButton(btn, false);
  expect(btn.textContent).toBe('sound: on');
  expect(btn.getAttribute('aria-pressed')).toBe('true');
  syncMuteButton(btn, true);
  expect(btn.textContent).toBe('sound: off');
  expect(btn.getAttribute('aria-pressed')).toBe('false');

  const seen: number[] = [];
  const { group, input } = volumeSlider(0.75, (v) => seen.push(v));
  expect(group.textContent).toBe('volume');
  expect(input.getAttribute('aria-valuetext')).toBe('75%');
  input.value = '35';
  input.dispatchEvent(new Event('input'));
  expect(input.getAttribute('aria-valuetext')).toBe('35%');
  expect(seen).toEqual([0.35]);
});
