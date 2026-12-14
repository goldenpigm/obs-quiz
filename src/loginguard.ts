import { DurableObject } from 'cloudflare:workers';
import type { Env } from './env.ts';
import { type Attempt, isStale, reserve } from './guard.ts';

export interface LoginTicket { allow: boolean; last: boolean; retryMs: number }

export class LoginGuard extends DurableObject<Env> {
  async reserve(key: string): Promise<LoginTicket> {
    const now = Date.now();
    const r = reserve(await this.ctx.storage.get<Attempt>(key), now);
    if (r.allow) {
      await this.ctx.storage.put(key, r.next);
      await this.ctx.storage.setAlarm(now + 15 * 60 * 1000 + 1000);
    }
    return { allow: r.allow, last: r.last, retryMs: r.retryMs };
  }
  async clear(key: string): Promise<void> {
    await this.ctx.storage.delete(key);
  }
  async alarm() {
    const now = Date.now();
    const all = await this.ctx.storage.list<Attempt>();
    const dead = [...all].filter(([, a]) => isStale(a, now)).map(([k]) => k);
    if (dead.length) await this.ctx.storage.delete(dead);
    if (all.size > dead.length) await this.ctx.storage.setAlarm(now + 15 * 60 * 1000 + 1000);
  }
}
