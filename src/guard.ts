export const MAX_FAILS = 5;
export const LOCK_MS = 15 * 60 * 1000;

export interface Attempt { fails: number; first: number; lockUntil: number }
export type Status = { locked: false } | { locked: true; retryMs: number };
export interface Reservation { next: Attempt; allow: boolean; last: boolean; retryMs: number }

export const status = (a: Attempt | undefined, now: number): Status =>
  a && a.lockUntil > now ? { locked: true, retryMs: a.lockUntil - now } : { locked: false };

export function reserve(a: Attempt | undefined, now: number): Reservation {
  if (a && a.lockUntil > now) return { next: a, allow: false, last: false, retryMs: a.lockUntil - now };
  const cur = a && now - a.first < LOCK_MS ? a : { fails: 0, first: now, lockUntil: 0 };
  const fails = cur.fails + 1;
  const last = fails >= MAX_FAILS;
  const next: Attempt = last ? { fails: 0, first: now, lockUntil: now + LOCK_MS } : { fails, first: cur.first, lockUntil: 0 };
  return { next, allow: true, last, retryMs: last ? LOCK_MS : 0 };
}
export const isStale = (a: Attempt, now: number) => a.lockUntil <= now && now - a.first >= LOCK_MS;
