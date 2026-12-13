export const MAX_FAILS = 5;
export const LOCK_MS = 15 * 60 * 1000;

export interface Attempt { fails: number; first: number; lockUntil: number }
export type Status = { locked: false } | { locked: true; retryMs: number };

export const status = (a: Attempt | undefined, now: number): Status =>
  a && a.lockUntil > now ? { locked: true, retryMs: a.lockUntil - now } : { locked: false };

export function recordFail(a: Attempt | undefined, now: number): Attempt {
  const cur = a && now - a.first < LOCK_MS && a.lockUntil <= now ? a : { fails: 0, first: now, lockUntil: 0 };
  const fails = cur.fails + 1;
  return fails >= MAX_FAILS ? { fails: 0, first: now, lockUntil: now + LOCK_MS } : { fails, first: cur.first, lockUntil: 0 };
}
export const isStale = (a: Attempt, now: number) => a.lockUntil <= now && now - a.first >= LOCK_MS;
