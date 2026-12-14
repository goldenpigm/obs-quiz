import { DurableObject } from 'cloudflare:workers';
import type { Env } from './env.ts';
import * as G from './game.ts';
import { checkDrive, folderIdOf, toPool } from './drive.ts';

type Role = G.Role;
interface Att { role: Role; dev: string; name: string; at: number; prep?: unknown; audio?: boolean }
type Meta = Omit<G.Room, 'pool'>;

export const PRESENCE_MS = 7000;
const PRESENCE_TICK_MS = 4000;
export const MAX_POOL = 500;
const MAX_MSG = 4000;

export class GameRoom extends DurableObject<Env> {
  private r: G.Room | null = null;
  private presenceSig = '';
  private get idleMs() { return Number(this.env.ROOM_IDLE_MS) || G.ROOM_IDLE_MS; }
  private savedActive = 0;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
    ctx.blockConcurrencyWhile(async () => {
      const [meta, pool] = await Promise.all([ctx.storage.get<Meta>('meta'), ctx.storage.get<G.PoolItem[]>('pool')]);
      if (meta && pool) {
        const hadKey = typeof meta.pk === 'string';
        this.r = G.migrate({ ...meta, pool });
        this.r.lastActive ||= Date.now();
        this.savedActive = this.r.lastActive;
        if (!hadKey) await this.save();
      }
    });
  }

  private async save(withPool = false) {
    if (!this.r) return;
    const { pool, ...meta } = this.r;
    if (withPool) await this.ctx.storage.put({ meta, pool });
    else await this.ctx.storage.put('meta', meta);
  }

  private touch(now: number) {
    if (!this.r) return;
    this.r.lastActive = now;
    if (now - this.savedActive > 10 * 60 * 1000) { this.savedActive = now; void this.save(); }
  }
  private async destroy() {
    const msg = JSON.stringify({ t: 'cmd', cmd: 'closeRoom' });
    for (const s of this.ctx.getWebSockets()) { try { s.send(msg); s.close(1000, 'room closed'); } catch { } }
    await this.ctx.storage.deleteAlarm();
    await this.ctx.storage.deleteAll();
    this.r = null;
  }

  async fetch(req: Request): Promise<Response> {
    const url = new URL(req.url);
    if (url.pathname === '/init' && req.method === 'POST') {
      if (this.r) return new Response('exists', { status: 409 });
      const b = (await req.json()) as { code: string; cfg: G.Config; pool: G.PoolItem[] };
      this.r = G.newRoom(b.code, b.cfg, b.pool.slice(0, MAX_POOL));
      this.r.lastActive = Date.now();
      await this.save(true);
      await this.rearm();
      return new Response('ok');
    }
    if (url.pathname === '/exists') return new Response(null, { status: this.r ? 200 : 404 });
    if (url.pathname === '/ws') {
      if (!this.r) return new Response('no room', { status: 404 });
      if (req.headers.get('Upgrade') !== 'websocket') return new Response('expected websocket', { status: 426 });
      const q = url.searchParams;
      const role: Role = q.get('role') === 'admin' ? 'admin' : q.get('role') === 'preview' ? 'preview' : 'player';
      if (role === 'admin' && req.headers.get('X-Obs-Admin') !== '1') return new Response('forbidden', { status: 403 });
      const pair = new WebSocketPair();
      const [client, server] = [pair[0], pair[1]];
      this.ctx.acceptWebSocket(server);
      if (role === 'preview' && !G.keyOk(this.r, q.get('k'))) { server.send(JSON.stringify({ t: 'denied' })); server.close(1008, 'bad key'); return new Response(null, { status: 101, webSocket: client }); }
      const dev = String(q.get('dev') ?? '').replace(/[^\w-]/g, '').slice(0, 40);
      if (role === 'player') {
        const others = this.ctx.getWebSockets().filter((w) => { const a = w.deserializeAttachment() as Att | null; return !!a && a.role === 'player' && a.dev !== dev; }).length;
        if (others >= G.MAX_PLAYER_DEVICES) { server.send(JSON.stringify({ t: 'roomfull' })); server.close(1008, 'room full'); return new Response(null, { status: 101, webSocket: client }); }
      }
      const att: Att = { role, dev, name: '', at: Date.now() };
      server.serializeAttachment(att);
      this.touch(att.at);
      await this.afterChange(false);
      return new Response(null, { status: 101, webSocket: client });
    }
    return new Response('not found', { status: 404 });
  }

  private fresh(ws: WebSocket, att: Att, now: number) {
    const ts = this.ctx.getWebSocketAutoResponseTimestamp(ws)?.getTime() ?? att.at;
    return now - ts <= PRESENCE_MS;
  }
  private scan(now: number) {
    const live = new Set<string>();
    let previewUp = false, adminUp = false, audio = false, prep: unknown = undefined;
    const socks: { ws: WebSocket; att: Att }[] = [];
    for (const ws of this.ctx.getWebSockets()) {
      const att = ws.deserializeAttachment() as Att | null;
      if (!att) continue;
      socks.push({ ws, att });
      if (!this.fresh(ws, att, now)) continue;
      if (att.role === 'player' && att.dev) live.add(att.dev);
      if (att.role === 'admin') adminUp = true;
      if (att.role === 'preview') { previewUp = true; audio = audio || !!att.audio; prep = att.prep ?? prep; }
    }
    return { live, previewUp, adminUp, audio, prep, socks };
  }

  private broadcast(now = Date.now(), only?: Role) {
    if (!this.r) return;
    const s = this.scan(now);
    const r = this.r;
    const views: Partial<Record<Role, Record<string, unknown>>> = {};
    const texts: Partial<Record<Role, string>> = {};
    const activeName = r.active !== null ? r.teams[r.active]?.name : undefined;
    for (const { ws, att } of s.socks) {
      if (only && att.role !== only) continue;
      const view = (views[att.role] ??= G.view(r, att.role, { live: s.live, now, previewUp: s.previewUp, adminUp: s.adminUp, audio: s.audio, prep: s.prep }) as Record<string, unknown>);
      const onActiveTeam = att.role === 'player' && activeName !== undefined && att.name === activeName;
      const msg = onActiveTeam ? JSON.stringify({ ...view, pressedByYou: G.isPresser(r, att.dev) }) : (texts[att.role] ??= JSON.stringify(view));
      try { ws.send(msg); } catch { }
    }
    this.presenceSig = this.sig(s);
  }
  private sig(s: { live: Set<string>; previewUp: boolean; adminUp: boolean; audio: boolean }) { return [...s.live].sort().join(',') + '|' + s.previewUp + s.adminUp + s.audio; }

  private async afterChange(persist: boolean, withPool = false) {
    if (persist) await this.save(withPool);
    await this.rearm();
    this.broadcast();
  }
  private async rearm() {
    if (!this.r) return;
    const now = Date.now();
    const wake = G.nextWake(this.r);
    const anyone = this.ctx.getWebSockets().length > 0;
    const next = [wake, anyone ? now + PRESENCE_TICK_MS : null, this.r.lastActive + this.idleMs].filter((x): x is number => x !== null);
    if (next.length) await this.ctx.storage.setAlarm(Math.max(Math.min(...next), now + 1));
    else await this.ctx.storage.deleteAlarm();
  }

  async alarm() {
    if (!this.r) return;
    const now = Date.now();
    if (now >= this.r.lastActive + this.idleMs) return this.destroy();
    const changed = G.tick(this.r, now);
    const s = this.scan(now);
    if (changed) await this.save();
    await this.rearm();
    if (changed || this.sig(s) !== this.presenceSig) this.broadcast(now);
  }

  async webSocketMessage(ws: WebSocket, data: string | ArrayBuffer) {
    if (!this.r || typeof data !== 'string' || data.length > MAX_MSG) return;
    let m: Record<string, unknown>;
    try { m = JSON.parse(data); } catch { return; }
    if (!m || typeof m !== 'object') return;
    const att = ws.deserializeAttachment() as Att | null;
    if (!att) return;
    const now = Date.now(), r = this.r;
    this.touch(now);
    const ticked = G.tick(r, now);
    let changed = ticked;

    if (att.role === 'player') {
      if (m.t === 'join') {
        const dev = att.dev || String(m.dev ?? '').replace(/[^\w-]/g, '').slice(0, 40);
        const reply = G.join(r, { name: str(m.name), nick: str(m.nick), fresh: m.fresh === true, dev, req: str(m.req) }, this.scan(now).live.add(dev));
        if (reply) {
          if (reply.t === 'joined') { att.name = reply.name; att.dev = dev; ws.serializeAttachment(att); changed = true; }
          ws.send(JSON.stringify(reply));
        }
      } else if (m.t === 'buzz') {
        const before = r.phase;
        const result: G.BuzzResult = r.screen === 'game' && !this.scan(now).adminUp ? 'paused' : G.buzz(r, att.name, now, att.dev);
        ws.send(JSON.stringify({ t: 'buzzResult', name: att.name, req: str(m.req), result }));
        if (before !== r.phase) changed = true;
      }
    } else if (att.role === 'preview') {
      if (m.t === 'prep' && typeof m.prep === 'object') { att.prep = m.prep; ws.serializeAttachment(att); this.broadcast(now, 'admin'); }
      else if (m.t === 'audio') { att.audio = m.on === true; ws.serializeAttachment(att); this.broadcast(now, 'admin'); }
    } else if (att.role === 'admin' && m.t === 'cmd') {
      changed = (await this.adminCmd(ws, m)) || changed;
      if (!this.r) return;
    }
    if (changed) await this.afterChange(true);
  }

  private async adminCmd(ws: WebSocket, m: Record<string, unknown>): Promise<boolean> {
    const r = this.r!, cmd = str(m.cmd), now = Date.now();
    if (cmd === 'closeRoom') { await this.destroy(); return false; }
    if (cmd === 'reloadImg') {
      if (r.screen !== 'game') return false;
      const msg = JSON.stringify({ t: 'cmd', cmd: 'reloadImg' });
      for (const { ws, att } of this.scan(now).socks) if (att.role === 'preview') { try { ws.send(msg); } catch { } }
      return false;
    }
    if (cmd === 'setDrive') {
      if (r.screen !== 'lobby') return false;
      const res = await checkDrive(str(m.drive), this.env);
      if (!this.r || this.r.screen !== 'lobby') return false;
      if (!res.ok) { ws.send(JSON.stringify({ t: 'driveResult', ok: false, error: res.error })); this.broadcast(now, 'admin'); return false; }
      this.r.pool = toPool(res.items).slice(0, MAX_POOL);
      const f = folderIdOf(str(m.drive));
      if ('id' in f) this.r.cfg.driveId = f.id;
      await this.save(true);
      ws.send(JSON.stringify({ t: 'driveResult', ok: true }));
      return true;
    }
    return G.command(r, { cmd, team: num(m.team), sec: num(m.sec), on: m.on === true }, now);
  }

  async webSocketClose(ws: WebSocket) {
    try { ws.close(); } catch { }
    if (this.r) await this.ctx.storage.setAlarm(Date.now() + 200);
  }
  async webSocketError(ws: WebSocket) { await this.webSocketClose(ws); }
}

const str = (v: unknown) => (typeof v === 'string' ? v.slice(0, 200) : '');
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);
