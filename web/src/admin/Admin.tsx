import { useCallback, useEffect, useRef, useState } from 'preact/hooks';
import { cls } from '../lib/dom.ts';
import { useLatest, useNet } from '../lib/hooks.ts';
import type { RoomState, ServerMsg } from '../lib/types.ts';
import { CreateRoom } from './CreateRoom.tsx';
import { EndPanel } from './EndPanel.tsx';
import { GamePanel } from './GamePanel.tsx';
import { InviteModal } from './InviteModal.tsx';
import { PinForm } from './PinForm.tsx';
import { RoomLobby } from './RoomLobby.tsx';
import { ShareRoom } from './ShareRoom.tsx';
import { driveIdOf, driveUrlOf } from './drive.ts';
import { loadSession, saveSession, type Cfg, type DriveSel, type Stage } from './config.ts';

const SETTING_ECHO_GUARD_MS = 2500;
const MOBILE_QUERY = '(max-width: 720px)';
const HOTKEYS: Record<string, string> = {
  y: 'accept', n: 'decline', s: 'skip', u: 'undo', c: 'revealMode',
  KeyY: 'accept', KeyN: 'decline', KeyS: 'skip', KeyU: 'undo', KeyC: 'revealMode',
};

function useMobileBody() {
  useEffect(() => {
    const mq = matchMedia(MOBILE_QUERY);
    const apply = () => document.body.classList.toggle('mobile', mq.matches);
    apply();
    mq.addEventListener('change', apply);
    return () => {
      mq.removeEventListener('change', apply);
      document.body.classList.remove('mobile');
    };
  }, []);
}

export function Admin() {
  const [initial] = useState(loadSession);
  const [authed, setAuthed] = useState<boolean | null>(null);
  const [room, setRoom] = useState<string | null>(initial.room);
  const [stage, setStage] = useState<Stage>(initial.stage);
  const [cfg, setCfg] = useState<Cfg>(initial.cfg);
  const [S, setS] = useState<RoomState | null>(null);
  const [moreOpen, setMoreOpen] = useState(false);
  const [inviting, setInviting] = useState(false);

  const lateLock = useRef(0);
  const cooldownLock = useRef(0);
  const adoptedDrive = useRef('');

  useMobileBody();

  const net = useNet(authed && room ? room : '', 'admin', { onMessage });

  const patch = useCallback((p: Partial<Cfg>) => setCfg((c) => ({ ...c, ...p })), []);
  const cmd = useCallback((name: string, extra: Record<string, unknown> = {}) => net.post({ t: 'cmd', cmd: name, ...extra }), [net.post]);
  const solo = cfg.kind === 'solo';
  const previewOk = net.up && !!S && S.previewUp === true;

  function onMessage(m: ServerMsg) {
    if (m.t === 'auth') setAuthed(false);
    else if (m.t === 'cmd' && m.cmd === 'closeRoom') leaveRoom();
    else if (m.t === 'state') setS(m);
  }

  function leaveRoom() {
    setRoom(null);
    setStage('create');
    setS(null);
  }

  function closeRoom() {
    cmd('closeRoom');
    leaveRoom();
  }

  async function createRoom(): Promise<string | null> {
    const drive = cfg.drive;
    if (!drive) return 'network';
    let out: { ok?: boolean; code?: string; error?: string };
    try {
      const r = await fetch('/api/rooms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ drive: drive.url, kind: cfg.kind, custom: solo ? true : cfg.custom, tn: cfg.tn, max: solo ? 0 : cfg.maxDev, late: cfg.late, sound: cfg.sound, lockMs: cfg.cooldown * 1000 }),
      });
      out = await r.json();
    } catch {
      out = { error: 'network' };
    }
    if (!out.ok || !out.code) {
      if (out.error === 'auth') {
        setAuthed(false);
        return null;
      }
      return out.error || 'unknown';
    }
    cmd('closeRoom');
    setRoom(out.code);
    setStage('share');
    return null;
  }

  function setCooldown(sec: number) {
    cooldownLock.current = Date.now() + SETTING_ECHO_GUARD_MS;
    patch({ cooldown: sec });
    cmd('setCooldown', { sec });
  }

  function toggleLate() {
    const on = !cfg.late;
    lateLock.current = Date.now() + SETTING_ECHO_GUARD_MS;
    patch({ late: on });
    cmd('setLate', { on });
  }

  function toggleSound() {
    const on = !cfg.sound;
    lateLock.current = Date.now() + SETTING_ECHO_GUARD_MS;
    patch({ sound: on });
    cmd('setSound', { on });
  }

  function applyDrive(drive: DriveSel) {
    adoptedDrive.current = driveIdOf(drive.url);
    patch({ drive });
    cmd('setDrive', { drive: adoptedDrive.current });
  }

  useEffect(() => {
    (async () => {
      let ok = false;
      try { ok = (await (await fetch('/api/session', { cache: 'no-store' })).json()).ok === true; } catch { }
      setAuthed(ok);
    })();
  }, []);

  useEffect(() => {
    saveSession(room, stage, cfg);
  }, [room, stage, cfg]);

  useEffect(() => {
    if (!S) return;
    const next: Partial<Cfg> = {};
    const sec = S.lockMs ? Math.round(S.lockMs / 1000) : 0;
    if (sec && sec !== cfg.cooldown && Date.now() >= cooldownLock.current) next.cooldown = sec;
    if (typeof S.custom === 'boolean' && S.custom !== cfg.custom) next.custom = S.custom;
    if (S.drive && S.drive !== driveIdOf(cfg.drive && cfg.drive.url)) {
      if (adoptedDrive.current !== S.drive) {
        adoptedDrive.current = S.drive;
        next.drive = { url: driveUrlOf(S.drive), images: S.drv ? S.drv.images : 0, cats: S.drv ? S.drv.cats : [] };
      }
    } else if (S.drv && cfg.drive && (cfg.drive.images !== S.drv.images || cfg.drive.cats.length !== S.drv.cats.length)) {
      next.drive = { ...cfg.drive, images: S.drv.images, cats: S.drv.cats };
    }
    if (typeof S.late === 'boolean' && S.late !== cfg.late && Date.now() > lateLock.current) next.late = S.late;
    if (typeof S.sound === 'boolean' && S.sound !== cfg.sound && Date.now() > lateLock.current) next.sound = S.sound;
    if (S.fixed && S.screen === 'lobby' && S.teams.length !== cfg.tn) next.tn = S.teams.length;
    if (S.kind && S.kind !== cfg.kind) next.kind = S.kind;
    if (Object.keys(next).length) patch(next);
    if (stage === 'share' && S.screen === 'game') setStage('run');
  }, [S]);

  const keys = useLatest({ S, stage, authed, cmd });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const { S: state, stage: at, authed: ok, cmd: send } = keys.current;
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat || e.isComposing) return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === 'SELECT' || tag === 'INPUT' || tag === 'TEXTAREA' || at !== 'run' || !ok) return;
      const hotkey = HOTKEYS[e.key.toLowerCase()] ?? HOTKEYS[e.code];
      if (hotkey) send(hotkey);
      else if (e.key === 'Enter' && (!target || target === document.body) && state && state.screen === 'lobby') send('start');
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, []);

  if (authed === null) return null;
  if (!authed) {
    return (
      <div class="app">
        <PinForm onAuthed={() => setAuthed(true)} />
      </div>
    );
  }

  const onAuthLost = () => setAuthed(false);
  const offlineBar = stage === 'run' && !previewOk;
  const offlineText = room && !net.up ? '⚠ ขาดการเชื่อมต่อกับเซิร์ฟเวอร์ กำลังต่อใหม่…' : 'ไม่พบหน้า Preview — เปิดลิงก์ Preview ของห้องนี้ไว้ในอีกแท็บ';

  let body;
  if (stage === 'create' || !room) {
    body = <CreateRoom cfg={cfg} patch={patch} onCreate={createRoom} onAuthLost={onAuthLost} />;
  } else if (stage === 'share') {
    body = <ShareRoom room={room} cfg={cfg} S={S} previewOk={previewOk} onGo={() => setStage('run')} onCancel={closeRoom} onNewRoom={() => void createRoom()} />;
  } else if (!S) {
    body = <div class="center"><div class="msg">⏳ กำลังเชื่อมต่อหน้า Preview…</div></div>;
  } else if (S.screen === 'lobby') {
    body = (
      <RoomLobby
        room={room}
        S={S}
        cfg={cfg}
        moreOpen={moreOpen}
        onMoreToggle={setMoreOpen}
        cmd={cmd}
        onCooldown={setCooldown}
        onLate={toggleLate}
        onSound={toggleSound}
        onDrive={applyDrive}
        onAuthLost={onAuthLost}
        onInvite={() => setInviting(true)}
        onClose={closeRoom}
      />
    );
  } else if (S.phase === 'end') {
    body = <EndPanel S={S} cmd={cmd} />;
  } else {
    body = <GamePanel S={S} cfg={cfg} previewOk={previewOk} moreOpen={moreOpen} onMoreToggle={setMoreOpen} cmd={cmd} onCooldown={setCooldown} onLate={toggleLate} onSound={toggleSound} />;
  }

  return (
    <>
      <div class={cls('offline', offlineBar && 'show')}>{offlineText}</div>
      <div class="app">{body}</div>
      {inviting && room && <InviteModal room={room} onClose={() => setInviting(false)} />}
    </>
  );
}
