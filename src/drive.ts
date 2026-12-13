import type { Env } from './env.ts';
import type { PoolItem } from './game.ts';

export interface DriveItem { id: string; name: string; cat: string }
export type DriveError = 'notfolder' | 'file' | 'private' | 'empty' | 'network';
export type DriveResult = { ok: true; items: DriveItem[]; images: number; loose: number; cats: { name: string; count: number }[] } | { ok: false; error: DriveError };

const IMG = /\.(png|jpe?g|webp|gif)$/i;
const MAX_SUBFOLDERS = 30;
const decode = (s: string) => s.replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>');

export function folderIdOf(url: string): { id: string } | { error: 'notfolder' | 'file' } {
  const s = String(url ?? '').trim();
  if (/\/file\/d\//.test(s)) return { error: 'file' };
  if (/^[\w-]{10,}$/.test(s)) return { id: s };
  if (!/^https?:\/\/(drive|docs)\.google\.com\//i.test(s)) return { error: 'notfolder' };
  const m = /\/folders\/([\w-]{10,})/.exec(s) || /[?&]id=([\w-]{10,})/.exec(s);
  return m ? { id: m[1] } : { error: 'notfolder' };
}

interface Entry { id: string; folder: boolean; name: string }
async function listFolder(id: string): Promise<Entry[] | null> {
  const r = await fetch('https://drive.google.com/embeddedfolderview?id=' + encodeURIComponent(id), { headers: { 'Accept-Language': 'th,en' }, signal: AbortSignal.timeout(10000) });
  if (!r.ok) return null;
  const html = await r.text();
  if (!html.includes('flip-entries')) return null;
  const out: Entry[] = [];
  const re = /<div class="flip-entry" id="entry-([\w-]+)"[^>]*>[\s\S]*?<a href="([^"]+)"[\s\S]*?flip-entry-title">([^<]*)/g;
  for (let m; (m = re.exec(html)); ) out.push({ id: m[1], folder: m[2].includes('/drive/folders/'), name: decode(m[3]) });
  return out;
}

const FIXTURE_CATS: Record<string, string[]> = { 'ของกินได้': ['กล้วย', 'มะม่วง', 'ส้ม', 'องุ่น'], 'สัตว์': ['ช้าง', 'แมว', 'ปลา', 'นก'], 'สถานที่': ['ทะเล', 'ภูเขา', 'วัด', 'ตลาด'] };
export function fixtureResult(): DriveResult {
  const items: DriveItem[] = [];
  let n = 0;
  for (const [cat, names] of Object.entries(FIXTURE_CATS)) for (const name of names) items.push({ id: `fx${String(n++).padStart(2, '0')}_testimg`, name: name + '.png', cat });
  return { ok: true, items, images: items.length, loose: 0, cats: Object.entries(FIXTURE_CATS).map(([name, l]) => ({ name, count: l.length })) };
}

export async function checkDrive(url: string, env: Pick<Env, 'DRIVE_FIXTURE'>): Promise<DriveResult> {
  const f = folderIdOf(url);
  if ('error' in f) return { ok: false, error: f.error };
  if (env.DRIVE_FIXTURE === '1') return fixtureResult();
  let top: Entry[] | null;
  try { top = await listFolder(f.id); } catch { return { ok: false, error: 'network' }; }
  if (top === null) return { ok: false, error: 'private' };
  const subs = top.filter((e) => e.folder).slice(0, MAX_SUBFOLDERS);
  const lists = await Promise.all(subs.map((s) => listFolder(s.id).catch(() => null)));
  const loose = top.filter((e) => !e.folder && IMG.test(e.name));
  const items: DriveItem[] = loose.map((e) => ({ id: e.id, name: e.name, cat: '' }));
  const cats: { name: string; count: number }[] = [];
  subs.forEach((s, i) => {
    const imgs = (lists[i] ?? []).filter((e) => !e.folder && IMG.test(e.name));
    if (imgs.length) { cats.push({ name: s.name, count: imgs.length }); imgs.forEach((e) => items.push({ id: e.id, name: e.name, cat: s.name })); }
  });
  return items.length ? { ok: true, items, images: items.length, loose: loose.length, cats } : { ok: false, error: 'empty' };
}

export const toPool = (items: DriveItem[]): PoolItem[] => items.map((it) => ({ id: it.id, answer: it.name.replace(/\.[^.]+$/, ''), mode: it.cat }));
