export type Kind = 'team' | 'solo';
export type Phase = 'idle' | 'countdown' | 'open' | 'answering' | 'expired' | 'flash' | 'end';

export interface Config {
  kind: Kind;
  custom: boolean;
  tn: number;
  max: number;
  late: boolean;
  sound: boolean;
  lockMs: number;
  driveId: string;
}
export interface PoolItem { id: string; answer: string; mode: string }
export interface Team { name: string; devs: string[]; score: number; coolUntil: number; lockTotal: number }
export interface Snapshot { kind: 'accept' | 'decline' | 'skip'; idx: number; active: number | null; activeDev: string; who: string; scores: number[]; cools: [number, number][]; modeShown: boolean }
export interface Room {
  code: string;
  cfg: Config;
  pool: PoolItem[];
  screen: 'lobby' | 'game';
  teams: Team[];
  seq: number;
  order: number[];
  idx: number;
  phase: Phase;
  active: number | null;
  activeDev: string;
  deadline: number;
  phaseEnd: number;
  undone: boolean;
  last: Snapshot | null;
  flash: { who: string; answer: string; pts: number } | null;
  modeShown: boolean;
  pk: string;
  lastActive: number;
}

export const COUNTDOWN_START_MS = 3000;
export const COUNTDOWN_NEXT_MS = 3000;
export const ANSWER_MS = 5000;
export const FLASH_MS = 2400;
export const POINTS_BLIND = 2;
export const POINTS_NORMAL = 1;
export const DEFAULT_LOCK_MS = 15000;
export const MAX_DEVICES_CAP = 20;
export const MAX_TEAMS_CAP = 50;
export const NAME_MAX = 16;
export const MAX_PLAYER_DEVICES = 200;
export const ROOM_IDLE_MS = 24 * 60 * 60 * 1000;
export const teamCap = (c: Config) => (c.kind === 'solo' ? MAX_PLAYER_DEVICES : MAX_TEAMS_CAP);

export const cleanName = (s: unknown): string => String(s ?? '').replace(/[,<>&"\u0000-\u001f]/g, '').replace(/\s+/g, ' ').trim().slice(0, NAME_MAX);
export const nm = (r: Room) => (r.cfg.kind === 'solo' ? 'Player' : 'Team');
export const isFixed = (c: Config) => c.kind === 'team' && !c.custom && c.tn > 0;

export function sanitizeConfig(i: Partial<Config> & Record<string, unknown>): Config {
  const kind: Kind = i.kind === 'solo' ? 'solo' : 'team';
  const custom = kind === 'solo' ? true : i.custom === true;
  const int = (v: unknown, lo: number, hi: number, d: number) => { const n = Math.floor(Number(v)); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };
  return {
    kind,
    custom,
    tn: kind === 'team' && !custom ? int(i.tn, 1, MAX_TEAMS_CAP, 4) : 0,
    max: kind === 'team' ? int(i.max, 0, MAX_DEVICES_CAP, 0) : 0,
    late: i.late !== false,
    sound: i.sound !== false,
    lockMs: int(Number(i.lockMs) / 1000, 1, 3600, DEFAULT_LOCK_MS / 1000) * 1000,
    driveId: String(i.driveId ?? '').replace(/[^\w-]/g, ''),
  };
}

const PREVIEW_KEY_BYTES = 16;
export const makeKey = () => Array.from(crypto.getRandomValues(new Uint8Array(PREVIEW_KEY_BYTES)), (b) => b.toString(16).padStart(2, '0')).join('');
export function keyOk(r: Room, given: unknown): boolean {
  if (typeof given !== 'string' || !r.pk || given.length !== r.pk.length) return false;
  let diff = 0;
  for (let i = 0; i < r.pk.length; i++) diff |= r.pk.charCodeAt(i) ^ given.charCodeAt(i);
  return diff === 0;
}

export function migrate(r: Room): Room {
  if (typeof r.pk !== 'string' || r.pk.length !== PREVIEW_KEY_BYTES * 2) r.pk = makeKey();
  if (typeof r.activeDev !== 'string') r.activeDev = '';
  if (r.last && typeof r.last.activeDev !== 'string') r.last.activeDev = '';
  if (typeof r.modeShown !== 'boolean') r.modeShown = r.screen === 'game' && r.phase !== 'countdown' && r.phase !== 'idle';
  if (r.last && typeof r.last.modeShown !== 'boolean') r.last.modeShown = true;
  if (r.flash && typeof r.flash.pts !== 'number') r.flash.pts = POINTS_NORMAL;
  return r;
}

export function newRoom(code: string, cfg: Config, pool: PoolItem[]): Room {
  const r: Room = { code, cfg, pool, screen: 'lobby', teams: [], seq: 0, order: [], idx: 0, phase: 'idle', active: null, activeDev: '', deadline: 0, phaseEnd: 0, undone: false, last: null, flash: null, modeShown: false, pk: makeKey(), lastActive: 0 };
  fillFixed(r);
  return r;
}

const mkTeam = (name: string): Team => ({ name, devs: [], score: 0, coolUntil: 0, lockTotal: 0 });
const has = (r: Room, label: string) => r.teams.some((t) => t.name.toLowerCase() === label.toLowerCase());
const freeLabel = (r: Room) => { let l: string; do { l = `${nm(r)} ${++r.seq}`; } while (has(r, l)); return l; };
const uniqueLabel = (r: Room, s: string) => { let l = s, i = 2; while (has(r, l)) l = `${s} ${i++}`; return l; };
const fixedNames = (r: Room) => (isFixed(r.cfg) ? Array.from({ length: r.cfg.tn }, (_, i) => `Team ${i + 1}`) : []);
export const slots = (r: Room) => fixedNames(r).filter((n) => !has(r, n));
function fillFixed(r: Room) {
  if (!isFixed(r.cfg)) return;
  r.teams = fixedNames(r).map((n) => r.teams.find((t) => t.name === n) ?? mkTeam(n));
}

export const joinedTeams = (r: Room) => (r.screen === 'lobby' && isFixed(r.cfg) ? r.teams.filter((t) => t.devs.length > 0) : r.teams);
export const devCount = (_r: Room, t: Team, live: ReadonlySet<string>) => t.devs.filter((d) => live.has(d)).length;
export const isOnline = (t: Team, live: ReadonlySet<string>) => (t.devs.length === 0 ? true : t.devs.some((d) => live.has(d)));

export interface JoinMsg { name?: string; nick?: string; fresh?: boolean; dev?: string; hb?: boolean; req?: string }
export type JoinReply = { t: 'joined'; req?: string; name: string } | { t: 'roomfull'; req?: string } | { t: 'full'; req?: string; name: string; max: number } | null;

export function join(r: Room, m: JoinMsg, live: ReadonlySet<string>): JoinReply {
  const cfg = r.cfg, dev = m.dev ? String(m.dev).slice(0, 40) : '';
  let t = m.name ? r.teams.find((x) => x.name === m.name) : undefined;
  if (!t) {
    if (m.hb) return null;
    if (r.screen === 'game' && (!cfg.late || r.phase === 'end')) return null;
    let label = '';
    if (isFixed(cfg)) {
      if (m.name && fixedNames(r).includes(m.name)) label = m.name;
    } else if (m.name) {
      label = cleanName(m.name);
    } else if (m.fresh) {
      const nk = cfg.custom ? cleanName(m.nick) : '';
      label = nk ? uniqueLabel(r, nk) : cfg.kind === 'solo' ? '' : freeLabel(r);
    }
    if (!label) return null;
    if (has(r, label)) t = r.teams.find((x) => x.name.toLowerCase() === label.toLowerCase());
    else {
      if (r.teams.length >= teamCap(cfg)) return { t: 'roomfull', req: m.req };
      t = mkTeam(label); r.teams.push(t);
    }
    if (!t) return null;
  }
  if (cfg.max && dev && !t.devs.includes(dev) && devCount(r, t, live) >= cfg.max) {
    return m.hb ? null : { t: 'full', req: m.req, name: t.name, max: cfg.max };
  }
  if (dev) {
    r.teams.forEach((o) => { if (o !== t) o.devs = o.devs.filter((d) => d !== dev); });
    if (!t.devs.includes(dev)) t.devs.push(dev);
  }
  return m.hb ? null : { t: 'joined', req: m.req, name: t.name };
}

export type BuzzResult = 'ok' | 'late' | 'locked' | 'unknown' | 'paused' | 'teammate';
export const isPresser = (r: Room, dev: string) => r.active !== null && (!r.activeDev || r.activeDev === dev);
export function buzz(r: Room, name: string, now: number, dev = ''): BuzzResult {
  const i = r.teams.findIndex((t) => t.name === name);
  if (i < 0 || r.screen !== 'game') return 'unknown';
  if (r.phase === 'answering' && r.active === i) return isPresser(r, dev) ? 'ok' : 'teammate';
  if (r.phase !== 'open') return 'late';
  if (r.teams[i].coolUntil > now) return 'locked';
  r.active = i; r.activeDev = dev; r.deadline = now + ANSWER_MS; r.phase = 'answering'; r.undone = false;
  return 'ok';
}

function showQuestion(r: Room) { r.active = null; r.activeDev = ''; r.phase = 'open'; r.undone = false; r.flash = null; r.modeShown = false; }
function shuffle(n: number, rng: () => number): number[] {
  const a = Array.from({ length: n }, (_, i) => i);
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
export function startGame(r: Room, now: number, rng: () => number = Math.random): boolean {
  if (!r.pool.length) return false;
  if (r.screen === 'lobby') {
    const joined = joinedTeams(r);
    if (!joined.length) return false;
    r.teams = [...joined];
  }
  r.screen = 'game';
  r.order = shuffle(r.pool.length, rng);
  r.idx = 0; r.active = null; r.phase = 'countdown'; r.phaseEnd = now + COUNTDOWN_START_MS; r.last = null; r.undone = false; r.flash = null; r.modeShown = false;
  r.teams.forEach((t) => { t.coolUntil = 0; t.lockTotal = 0; t.score = 0; });
  return true;
}
const clearCooldowns = (r: Room) => r.teams.forEach((t) => { t.coolUntil = 0; t.lockTotal = 0; });
function next(r: Room, now: number) {
  r.idx++; r.flash = null;
  clearCooldowns(r);
  if (r.idx >= r.order.length) { r.phase = 'end'; r.active = null; return; }
  r.active = null; r.activeDev = ''; r.undone = false; r.modeShown = false;
  r.phase = 'countdown'; r.phaseEnd = now + COUNTDOWN_NEXT_MS;
}
export const qOf = (r: Room): PoolItem | undefined => r.pool[r.order[r.idx]];
export const pointsFor = (r: Room) => (qOf(r)?.mode && !r.modeShown ? POINTS_BLIND : POINTS_NORMAL);
export const canUndo = (r: Room) => !!r.last && !['answering', 'expired', 'idle'].includes(r.phase);
export const undoText = (r: Room) => (!r.last ? '' : r.last.kind === 'accept' ? `ตอบถูกของ ${r.last.who}` : r.last.kind === 'decline' ? `ตอบผิดของ ${r.last.who}` : 'ข้ามรูป');
function snapshot(r: Room, kind: Snapshot['kind']) {
  r.last = { kind, idx: r.idx, active: r.active, who: r.active !== null ? r.teams[r.active].name : '', scores: r.teams.map((t) => t.score), cools: r.teams.map((t) => [t.coolUntil, t.lockTotal]), modeShown: r.modeShown, activeDev: r.activeDev };
}

export function accept(r: Room, now: number): boolean {
  if (r.screen !== 'game' || (r.phase !== 'answering' && r.phase !== 'expired') || r.active === null) return false;
  snapshot(r, 'accept');
  const t = r.teams[r.active];
  const pts = pointsFor(r);
  t.score += pts;
  r.flash = { who: t.name, answer: qOf(r)?.answer ?? '', pts };
  r.modeShown = true;
  r.phase = 'flash'; r.phaseEnd = now + FLASH_MS;
  return true;
}
export function decline(r: Room, now: number): boolean {
  if (r.screen !== 'game' || (r.phase !== 'answering' && r.phase !== 'expired') || r.active === null) return false;
  snapshot(r, 'decline');
  const t = r.teams[r.active];
  t.lockTotal = r.cfg.lockMs;
  t.coolUntil = now + r.cfg.lockMs;
  r.active = null; r.activeDev = ''; r.phase = 'open';
  return true;
}
export function skip(r: Room, now: number): boolean {
  if (r.screen !== 'game' || !['open', 'answering', 'expired'].includes(r.phase)) return false;
  snapshot(r, 'skip');
  r.active = null;
  next(r, now);
  return true;
}
export const canRevealMode = (r: Room) => r.screen === 'game' && ['open', 'answering', 'expired'].includes(r.phase) && !!qOf(r)?.mode && !r.modeShown;
export function revealMode(r: Room): boolean {
  if (!canRevealMode(r)) return false;
  r.modeShown = true;
  return true;
}
export function finish(r: Room): boolean {
  if (r.screen !== 'game' || r.phase === 'end') return false;
  r.phase = 'end'; r.active = null; r.flash = null; r.undone = false; r.last = null;
  return true;
}
export function undo(r: Room): boolean {
  if (r.screen !== 'game' || !canUndo(r) || !r.last) return false;
  const l = r.last;
  r.last = null; r.flash = null;
  l.scores.forEach((s, i) => { if (r.teams[i]) r.teams[i].score = s; });
  l.cools.forEach(([c, lt], i) => { if (r.teams[i]) { r.teams[i].coolUntil = c; r.teams[i].lockTotal = lt; } });
  const sameQ = l.idx === r.idx && r.phase !== 'end';
  const keepRevealed = sameQ && l.kind !== 'accept' && r.modeShown;
  r.idx = l.idx;
  if (!sameQ) showQuestion(r);
  r.modeShown = keepRevealed || l.modeShown;
  if (l.kind === 'skip' && l.active === null) { r.active = null; r.activeDev = ''; r.phase = 'open'; }
  else { r.active = l.active; r.activeDev = l.activeDev ?? ''; r.phase = 'expired'; r.undone = true; }
  return true;
}
export function toLobby(r: Room) {
  r.screen = 'lobby'; r.phase = 'idle'; r.active = null; r.last = null; r.flash = null; r.undone = false; r.modeShown = false; r.order = []; r.idx = 0;
  r.teams.forEach((t) => { t.score = 0; t.coolUntil = 0; t.lockTotal = 0; });
  fillFixed(r);
}
export function removeTeam(r: Room, i: number): boolean {
  if (r.screen !== 'lobby' || isFixed(r.cfg) || !r.teams[i]) return false;
  r.teams.splice(i, 1);
  return true;
}

export function tick(r: Room, now: number): boolean {
  let changed = false;
  for (let guard = 0; guard < 4; guard++) {
    if (r.phase === 'countdown' && now >= r.phaseEnd) { showQuestion(r); changed = true; }
    else if (r.phase === 'answering' && now >= r.deadline) { r.phase = 'expired'; changed = true; }
    else if (r.phase === 'flash' && now >= r.phaseEnd) { next(r, now); changed = true; }
    else break;
  }
  return changed;
}
export function nextWake(r: Room): number | null {
  if (r.phase === 'countdown' || r.phase === 'flash') return r.phaseEnd;
  if (r.phase === 'answering') return r.deadline;
  return null;
}

export type Cmd = { cmd: string; team?: number; sec?: number; on?: boolean; drive?: string };
export function command(r: Room, c: Cmd, now: number, rng: () => number = Math.random): boolean {
  switch (c.cmd) {
    case 'start': return r.screen === 'lobby' && startGame(r, now, rng);
    case 'restart': return r.screen === 'game' && startGame(r, now, rng);
    case 'accept': return accept(r, now);
    case 'decline': return decline(r, now);
    case 'skip': return skip(r, now);
    case 'undo': return undo(r);
    case 'revealMode': return revealMode(r);
    case 'finish': return finish(r);
    case 'toLobby': if (r.screen !== 'game') return false; toLobby(r); return true;
    case 'remove': return removeTeam(r, Number(c.team));
    case 'setCooldown': r.cfg.lockMs = Math.min(3600, Math.max(1, Math.floor(Number(c.sec)) || DEFAULT_LOCK_MS / 1000)) * 1000; return true;
    case 'setLate': r.cfg.late = !!c.on; return true;
    case 'setSound': r.cfg.sound = !!c.on; return true;
    default: return false;
  }
}

export type Role = 'admin' | 'preview' | 'player';
export interface ViewExtra { live: ReadonlySet<string>; now: number; previewUp: boolean; adminUp: boolean; audio: boolean; prep: unknown }
export function view(r: Room, role: Role, x: ViewExtra) {
  const { cfg } = r, now = x.now;
  const base = {
    t: 'state' as const, screen: r.screen, kind: cfg.kind, custom: cfg.custom, fixed: isFixed(cfg), max: cfg.max, late: cfg.late, sound: cfg.sound,
    lockMs: cfg.lockMs, countdownMs: ANSWER_MS, previewUp: x.previewUp, adminUp: x.adminUp, drive: role === 'admin' ? cfg.driveId : undefined,
    pk: role === 'admin' ? r.pk : undefined,
  };
  if (r.screen === 'lobby') {
    const cats = new Map<string, number>();
    r.pool.forEach((p) => p.mode && cats.set(p.mode, (cats.get(p.mode) ?? 0) + 1));
    return {
      ...base, prep: role === 'player' ? undefined : x.prep,
      imgs: role === 'preview' ? r.pool.map((p) => p.id) : undefined,
      drv: role === 'admin' ? { images: r.pool.length, loose: r.pool.filter((p) => !p.mode).length, cats: [...cats].map(([name, count]) => ({ name, count })) } : undefined,
      teams: r.teams.map((t) => ({ name: t.name, online: isOnline(t, x.live), devs: t.devs.filter((d) => x.live.has(d)).length })),
    };
  }
  const q = qOf(r);
  const act = r.active !== null && r.teams[r.active] ? { i: r.active, name: r.teams[r.active].name } : null;
  const common = {
    ...base, phase: r.phase, idx: r.idx, total: r.order.length, undone: r.undone,
    active: act, deadlineIn: r.phase === 'answering' ? Math.max(0, r.deadline - now) : 0,
    countIn: r.phase === 'countdown' ? Math.max(0, r.phaseEnd - now) : 0,
    slots: slots(r), audio: x.audio, gain: r.phase === 'flash' && r.flash ? r.flash.pts ?? POINTS_NORMAL : 0,
    teams: r.teams.map((t) => ({ name: t.name, coolIn: Math.max(0, t.coolUntil - now), lockTotal: t.lockTotal, score: t.score, online: isOnline(t, x.live), devs: t.devs.filter((d) => x.live.has(d)).length })),
  };
  if (role === 'player') return common;
  const modes = r.pool.some((p) => p.mode);
  const realMode = q?.mode ?? '';
  const withQ = { ...common, hasMode: modes, imgId: q?.id ?? '', nextId: r.order[r.idx + 1] !== undefined ? r.pool[r.order[r.idx + 1]]?.id ?? '' : '' };
  if (role === 'preview') return { ...withQ, mode: r.modeShown ? realMode : '', modeHidden: !!realMode && !r.modeShown, flash: r.phase === 'flash' ? r.flash : null };
  return { ...withQ, mode: realMode, modeShown: r.modeShown, canRevealMode: canRevealMode(r), points: r.phase === 'flash' && r.flash ? r.flash.pts : pointsFor(r), answer: q?.answer ?? '', canUndo: canUndo(r), undoText: undoText(r), flash: r.phase === 'flash' ? r.flash : null };
}
