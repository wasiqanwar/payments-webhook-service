export const DEFAULT_BACKOFF_MS = [10_000, 30_000, 120_000, 600_000] as const;

export function backoffDelayMs(attempt: number, schedule: readonly number[]): number {
  if (schedule.length === 0) {
    throw new Error('Backoff schedule must not be empty');
  }
  if (!Number.isInteger(attempt) || attempt < 1) {
    throw new Error('Attempt must be a positive integer');
  }
  const index = Math.min(attempt, schedule.length) - 1;
  return schedule[index];
}
