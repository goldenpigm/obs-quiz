const NAME = 'obs-quiz-imgs-v1';
const RETRIES = 2;
const WAIT = [2500, 7000];

export const supported = typeof caches !== 'undefined' && typeof fetch === 'function';

const urlOf = (id: string) => (/^fx\d+_testimg$/.test(id) ? location.origin + `/fx/${id}.svg` : `https://lh3.googleusercontent.com/d/${id}=w1200`);
const open = () => caches.open(NAME);
const objUrls = new Map<string, string>();
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export interface StoreResult {
  ok: boolean;
  tries: number;
  status?: number | string;
}

export async function has(id: string): Promise<boolean> {
  if (!supported) return false;
  return !!(await (await open()).match(urlOf(id)));
}

export async function objectUrl(id: string): Promise<string | null> {
  if (!supported) return null;
  const known = objUrls.get(id);
  if (known) return known;
  const hit = await (await open()).match(urlOf(id));
  if (!hit) return null;
  const u = URL.createObjectURL(await hit.blob());
  objUrls.set(id, u);
  return u;
}

export async function store(id: string, opt: { retries?: number } = {}): Promise<StoreResult> {
  if (!supported) return { ok: false, tries: 0, status: 'nocache' };
  const cache = await open();
  const key = urlOf(id);
  const retries = opt.retries ?? RETRIES;
  if (await cache.match(key)) return { ok: true, tries: 0 };
  let status: number | string = 'network';
  for (let n = 0; n <= retries; n++) {
    let wait = WAIT[Math.min(n, WAIT.length - 1)];
    try {
      const r = await fetch(key, { cache: 'no-store' });
      status = r.status;
      const type = r.headers.get('content-type') || '';
      if (r.ok && type.startsWith('image/')) {
        const blob = await r.blob();
        await cache.put(key, new Response(blob, { headers: { 'Content-Type': type } }));
        return { ok: true, tries: n + 1 };
      }
      const ra = Number(r.headers.get('retry-after'));
      if (ra > 0) wait = Math.min(10, ra) * 1000;
    } catch { status = 'network'; }
    if (n < retries) await sleep(wait);
  }
  return { ok: false, tries: retries + 1, status };
}

export async function refresh(id: string, opt: { retries?: number } = {}): Promise<StoreResult> {
  if (!supported) return { ok: false, tries: 0, status: 'nocache' };
  const cache = await open();
  const key = urlOf(id);
  const old = await cache.match(key);
  await cache.delete(key);
  const r = await store(id, opt);
  if (!r.ok && old) await cache.put(key, old);
  const u = objUrls.get(id);
  if (u) {
    objUrls.delete(id);
    setTimeout(() => URL.revokeObjectURL(u), 3000);
  }
  return r;
}

export async function prune(ids: string[]): Promise<void> {
  if (!supported) return;
  const keep = new Set(ids.map(urlOf));
  const cache = await open();
  for (const req of await cache.keys()) if (!keep.has(req.url)) await cache.delete(req);
}
