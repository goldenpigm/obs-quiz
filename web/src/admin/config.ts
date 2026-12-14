import { keyQuery } from '../lib/dom.ts';
import type { DriveCat, Kind } from '../lib/types.ts';

export const ROOM_KEY = 'obs-quiz-room';
export const MAXDEV_CAP = 20;
export const TEAMS_CAP = 50;
export const COOLDOWN_MIN = 1;
export const COOLDOWN_MAX = 120;

export type Stage = 'create' | 'share' | 'run';

export interface DriveSel {
  url: string;
  images: number;
  cats: DriveCat[];
}

export interface Cfg {
  kind: Kind;
  custom: boolean;
  tn: number;
  maxDev: number;
  late: boolean;
  sound: boolean;
  cooldown: number;
  drive: DriveSel | null;
}

export interface Session {
  room: string | null;
  stage: Stage;
  cfg: Cfg;
}

export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

const DEFAULTS: Cfg = { kind: 'team', custom: false, tn: 4, maxDev: 0, late: true, sound: true, cooldown: 15, drive: null };

export function loadSession(): Session {
  const session: Session = { room: null, stage: 'create', cfg: { ...DEFAULTS } };
  try {
    const r = JSON.parse(localStorage.getItem(ROOM_KEY) || 'null');
    if (r && r.code) {
      session.room = r.code;
      session.stage = r.stage === 'run' ? 'run' : 'share';
      session.cfg = {
        ...DEFAULTS,
        drive: r.drive && r.drive.url ? r.drive : null,
        kind: r.kind === 'solo' ? 'solo' : 'team',
        custom: r.custom !== false,
        late: r.late !== false,
        sound: r.sound !== false,
        tn: clamp(Number(r.tn) || 4, 1, TEAMS_CAP),
        maxDev: clamp(parseInt(r.maxDev, 10) || 0, 0, MAXDEV_CAP),
      };
    }
  } catch { }
  const invited = (/^\/admin\/([A-Za-z0-9]+)/.exec(location.pathname) || [])[1];
  if (invited) {
    session.room = invited.toUpperCase();
    session.stage = 'run';
  }
  return session;
}

export function saveSession(room: string | null, stage: Stage, cfg: Cfg) {
  if (!room) {
    localStorage.removeItem(ROOM_KEY);
    return;
  }
  const { kind, custom, late, sound, tn, drive, maxDev } = cfg;
  localStorage.setItem(ROOM_KEY, JSON.stringify({ code: room, stage, kind, custom, late, sound, tn, drive, maxDev }));
}

export const isFixed = (cfg: Cfg) => cfg.kind === 'team' && !cfg.custom;
export const adminUrl = (room: string) => location.origin + '/admin/' + room;
export const playerUrl = (room: string) => location.origin + '/join/' + room;
export const previewUrl = (room: string, key: string) => location.origin + '/room/' + room + keyQuery(key);
export const stripScheme = (url: string) => url.replace(/^https?:\/\//, '');
