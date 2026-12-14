export type Kind = 'team' | 'solo';
export type Phase = 'idle' | 'countdown' | 'open' | 'answering' | 'expired' | 'flash' | 'end';
export type Role = 'admin' | 'preview' | 'player';

export interface TeamState {
  name: string;
  online: boolean;
  devs: number;
  score?: number;
  coolIn?: number;
  coolUntil: number;
  lockTotal?: number;
}

export interface Prep {
  total: number;
  done: number;
  err: number;
  fail: boolean;
  nocache?: boolean;
}

export interface DriveCat {
  name: string;
  count: number;
}

export interface DriveInfo {
  images: number;
  loose?: number;
  cats: DriveCat[];
}

export interface RoomState {
  t: 'state';
  screen: 'lobby' | 'game';
  kind: Kind;
  custom: boolean;
  fixed: boolean;
  max: number;
  late: boolean;
  sound: boolean;
  lockMs: number;
  countdownMs: number;
  previewUp: boolean;
  adminUp: boolean;
  drive: string;
  teams: TeamState[];
  prep?: Prep;
  imgs?: string[];
  drv?: DriveInfo;
  phase?: Phase;
  idx: number;
  total: number;
  undone?: boolean;
  active?: { i: number; name: string } | null;
  deadlineIn?: number;
  countIn?: number;
  slots?: string[];
  audio?: boolean;
  hasMode?: boolean;
  mode?: string;
  modeHidden?: boolean;
  modeShown?: boolean;
  canRevealMode?: boolean;
  imgId?: string;
  nextId?: string;
  answer?: string;
  canUndo?: boolean;
  undoText?: string;
  flash?: { who: string; answer: string; pts?: number } | null;
  gain?: number;
  points?: number;
  pressedByYou?: boolean;
  pk?: string;
  at: number;
  deadline: number;
  countAt: number;
  img?: string;
}

export type BuzzOutcome = 'ok' | 'late' | 'locked' | 'unknown' | 'paused' | 'teammate';

export type ServerMsg =
  | RoomState
  | { t: 'cmd'; cmd: 'closeRoom' | 'reloadImg' }
  | { t: 'auth' }
  | { t: 'joined'; req?: string; name: string }
  | { t: 'roomfull'; req?: string }
  | { t: 'denied' }
  | { t: 'full'; req?: string; name: string; max: number }
  | { t: 'buzzResult'; name: string; req?: string; result: BuzzOutcome }
  | { t: 'driveResult'; ok: boolean; error?: string };

export interface DriveCheckOk {
  ok: true;
  images: number;
  loose?: number;
  cats: DriveCat[];
}
export interface DriveCheckFail {
  ok?: false;
  error: string;
}
export type DriveCheck = DriveCheckOk | DriveCheckFail;
