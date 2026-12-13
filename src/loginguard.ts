import { DurableObject } from 'cloudflare:workers';
import type { Env } from './env.ts';
import { type Attempt, type Status, isStale, recordFail, status } from './guard.ts';

export class LoginGuard extends DurableObject<Env> {
  async check(key: string): Promise<Status> {
    return status(await this.ctx.storage.get<Attempt>(key), Date.now());
  }
  async fail(key: string): Promise<Status> {
    const now = Date.now();
    const next = recordFail(await this.ctx.storage.get<Attempt>(key), now);
    await this.ctx.storage.put(key, next);
    await this.ctx.storage.setAlarm(now + 15 * 60 * 1000 + 1000);
    return status(next, now);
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
