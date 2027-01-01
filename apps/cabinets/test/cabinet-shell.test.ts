// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import {
  chromeTarget,
  resumeAudio,
  seatGroup,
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
