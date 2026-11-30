import { backoffDelayMs } from '../src/inbox/backoff';

describe('backoffDelayMs', () => {
  const schedule = [10_000, 30_000, 120_000, 600_000];

  it('walks the schedule and then stays on the last delay', () => {
    expect(backoffDelayMs(1, schedule)).toBe(10_000);
    expect(backoffDelayMs(2, schedule)).toBe(30_000);
    expect(backoffDelayMs(3, schedule)).toBe(120_000);
    expect(backoffDelayMs(4, schedule)).toBe(600_000);
    expect(backoffDelayMs(5, schedule)).toBe(600_000);
  });

  it('rejects an empty schedule or a non-positive attempt', () => {
    expect(() => backoffDelayMs(1, [])).toThrow(/empty/);
    expect(() => backoffDelayMs(0, schedule)).toThrow(/positive/);
  });
});
