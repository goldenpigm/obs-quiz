import type { Env } from './env.ts';
import { checkPin, clearCookie, isAdmin, makeSession, sessionCookie } from './auth.ts';
import { checkDrive, folderIdOf, toPool } from './drive.ts';
import { sanitizeConfig } from './game.ts';
import { MAX_POOL } from './room.ts';

export { GameRoom } from './room.ts';
export { LoginGuard } from './loginguard.ts';

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const CODE_RE = /^[A-Z0-9]{4}$/;
const json = (o: unknown, status = 200, headers: HeadersInit = {}) => new Response(JSON.stringify(o), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers } });
const newCode = () => Array.from(crypto.getRandomValues(new Uint8Array(4)), (b) => CODE_CHARS[b % CODE_CHARS.length]).join('');
async function ipKey(req: Request, secret: string): Promise<string> {
  const ip = req.headers.get('CF-Connecting-IP') ?? 'local';
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(secret + '|ip|' + ip));
  return [...new Uint8Array(d).slice(0, 12)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
const lockedReply = (retryMs: number) => json({ ok: false, error: 'locked', retryAfter: Math.ceil(retryMs / 1000) }, 429, { 'Retry-After': String(Math.ceil(retryMs / 1000)) });
const readBody = async (req: Request): Promise<Record<string, unknown>> => {
  const b: unknown = await req.json().catch(() => null);
  return b && typeof b === 'object' && !Array.isArray(b) ? (b as Record<string, unknown>) : {};
};
const sameOrigin = (req: Request) => { const o = req.headers.get('Origin'); return !o || o === new URL(req.url).origin; };

function fixtureImage(id: string): Response {
  const hue = [...id].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 360, 7);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="675" viewBox="0 0 1200 675"><rect width="1200" height="675" fill="hsl(${hue} 55% 38%)"/><text x="600" y="360" font-size="120" text-anchor="middle" fill="#fff" font-family="sans-serif">${id.slice(0, 4).toUpperCase()}</text></svg>`;
  return new Response(svg, { headers: { 'Content-Type': 'image/svg+xml', 'Cache-Control': 'public, max-age=86400' } });
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    const p = url.pathname;
    const secure = url.protocol === 'https:';

    if (p === '/api/login' && req.method === 'POST') {
      if (!sameOrigin(req)) return json({ ok: false }, 403);
      const guard = env.GUARD.get(env.GUARD.idFromName('login'));
      const key = await ipKey(req, env.SESSION_SECRET);
      const ticket = await guard.reserve(key);
      if (!ticket.allow) return lockedReply(ticket.retryMs);
      const b = await readBody(req);
      if (!(await checkPin(String(b.pin ?? ''), env.ADMIN_PIN, env.SESSION_SECRET))) {
        return ticket.last ? lockedReply(ticket.retryMs) : json({ ok: false }, 401);
      }
      await guard.clear(key);
      return json({ ok: true }, 200, { 'Set-Cookie': sessionCookie(await makeSession(env.SESSION_SECRET), secure) });
    }
    if (p === '/api/logout' && req.method === 'POST') return json({ ok: true }, 200, { 'Set-Cookie': clearCookie(secure) });
    if (p === '/api/session') return json({ ok: await isAdmin(req, env.SESSION_SECRET) });

    if (p === '/api/drive-check' && req.method === 'POST') {
      if (!sameOrigin(req) || !(await isAdmin(req, env.SESSION_SECRET))) return json({ ok: false, error: 'auth' }, 401);
      const b = await readBody(req);
      const r = await checkDrive(String(b.url ?? ''), env);
      return json(r.ok ? { ok: true, images: r.images, loose: r.loose, cats: r.cats } : r);
    }

    const ex = /^\/api\/rooms\/([A-Za-z0-9]{4})$/.exec(p);
    if (ex && req.method === 'GET') { const r = await env.ROOMS.get(env.ROOMS.idFromName(ex[1].toUpperCase())).fetch('https://room/exists'); return json({ ok: r.ok }, r.ok ? 200 : 404); }

    if (p === '/api/rooms' && req.method === 'POST') {
      if (!sameOrigin(req) || !(await isAdmin(req, env.SESSION_SECRET))) return json({ ok: false, error: 'auth' }, 401);
      const b = await readBody(req);
      const drive = await checkDrive(String(b.drive ?? ''), env);
      if (!drive.ok) return json(drive, 422);
      const f = folderIdOf(String(b.drive ?? ''));
      const cfg = sanitizeConfig({ ...b, driveId: 'id' in f ? f.id : '' });
      const pool = toPool(drive.items).slice(0, MAX_POOL);
      for (let i = 0; i < 8; i++) {
        const code = newCode();
        const res = await env.ROOMS.get(env.ROOMS.idFromName(code)).fetch('https://room/init', { method: 'POST', body: JSON.stringify({ code, cfg, pool }) });
        if (res.ok) return json({ ok: true, code, images: pool.length });
      }
      return json({ ok: false, error: 'code' }, 503);
    }

    if (p.startsWith('/fx/') && env.DRIVE_FIXTURE === '1') return fixtureImage(p.slice(4).replace(/\.svg$/, ''));

    const ws = /^\/ws\/([A-Za-z0-9]{4})$/.exec(p);
    if (ws) {
      const code = ws[1].toUpperCase();
      if (!CODE_RE.test(code) || req.headers.get('Upgrade') !== 'websocket') return new Response('expected websocket', { status: 426 });
      const role = url.searchParams.get('role');
      const headers = new Headers(req.headers);
      headers.delete('X-Obs-Admin');
      if (role === 'admin') {
        if (!sameOrigin(req) || !req.headers.get('Origin') || !(await isAdmin(req, env.SESSION_SECRET))) return new Response('forbidden', { status: 403 });
        headers.set('X-Obs-Admin', '1');
      }
      const target = new URL(req.url); target.pathname = '/ws';
      return env.ROOMS.get(env.ROOMS.idFromName(code)).fetch(new Request(target, { headers }));
    }

    const page = (file: string) => env.ASSETS.fetch(new Request(new URL(file, url), req));
    if (p === '/admin' || /^\/admin\/[A-Za-z0-9]{4}$/.test(p)) return page('/admin.html');
    if (/^\/room\/[A-Za-z0-9]{4}$/.test(p)) return page('/lobby.html');
    if (/^\/game\/[A-Za-z0-9]{4}$/.test(p)) return page('/game.html');
    if (/^\/join\/[A-Za-z0-9]{4}$/.test(p)) return page('/player.html');
    return env.ASSETS.fetch(req);
  },
} satisfies ExportedHandler<Env>;
