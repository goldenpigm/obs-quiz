import { useEffect, useRef, useState } from 'preact/hooks';
import { Closed } from '../components/Closed.tsx';
import { cls, keyQuery, previewKey, restartAnimation, roomFromPath } from '../lib/dom.ts';
import { useNet, useNow } from '../lib/hooks.ts';
import * as ImgCache from '../lib/imgcache.ts';
import type { RoomState, ServerMsg } from '../lib/types.ts';
import { Leaderboard } from './Leaderboard.tsx';
import { audioReady, play, setSoundEnabled, unlockAudio } from './sound.ts';
import { TeamsPanel } from './TeamsPanel.tsx';
import { usePicture } from './usePicture.ts';

const ROOM = roomFromPath('game', '{4}');
const KEY = previewKey();
const MODE_ICON: Record<string, string> = { 'สถานที่': '📍', 'สิ่งของ': '📦' };
const HIDDEN_MODE_TEXT = '🏷️ ????';
const TOAST_MS = 2200;
const AUDIO_REPORT_MS = 500;

interface QuestionMode {
  mode: string;
  hidden: boolean;
}

const modeOf = (m: RoomState): QuestionMode => ({ mode: m.mode || '', hidden: !!m.modeHidden });

interface Toast {
  msg: string;
  good: boolean;
  show: boolean;
}

function Countdown({ countAt }: { countAt: number }) {
  const now = useNow(80);
  const n = Math.min(3, Math.max(1, Math.ceil((countAt - now) / 1000)));
  useEffect(() => { play('count'); }, [n]);
  return (
    <div class="count321 show">
      <div class="ring" key={'ring' + n}></div>
      <div>
        <div class="cap">เตรียมตัว</div>
        <div class="n" key={'n' + n}>{n}</div>
      </div>
    </div>
  );
}

export function Game() {
  const [S, setS] = useState<RoomState | null>(null);
  const [closed, setClosed] = useState(false);
  const [denied, setDenied] = useState(false);
  const [offline, setOffline] = useState(false);
  const [toast, setToast] = useState<Toast>({ msg: '', good: false, show: false });
  const [question, setQuestion] = useState<QuestionMode | null>(null);

  const prev = useRef<RoomState | null>(null);
  const shownQ = useRef('');
  const toastTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const sentAudio = useRef<boolean | null>(null);
  const stage = useRef<HTMLDivElement>(null);
  const modeRef = useRef<HTMLSpanElement>(null);
  const picture = usePicture();

  const net = useNet(ROOM, 'preview', { onMessage, onStatus }, undefined, KEY);

  function showToast(msg: string, good = false) {
    setToast({ msg, good, show: true });
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast((t) => ({ ...t, show: false })), TOAST_MS);
  }

  function reportAudio() {
    const ready = audioReady();
    if (ready !== sentAudio.current && net.post({ t: 'audio', on: ready })) sentAudio.current = ready;
  }

  function onStatus(up: boolean) {
    setOffline(!up);
    if (up) {
      sentAudio.current = null;
      reportAudio();
    }
  }

  function onMessage(m: ServerMsg) {
    if (m.t === 'cmd' && m.cmd === 'closeRoom') setClosed(true);
    else if (m.t === 'denied') setDenied(true);
    else if (m.t === 'cmd' && m.cmd === 'reloadImg') reloadPic();
    else if (m.t === 'state') onState(m);
  }

  function reloadPic() {
    const cur = prev.current;
    if (!cur || !cur.imgId || !shownQ.current || cur.phase === 'end' || cur.phase === 'countdown') return;
    picture.reload(cur.imgId);
  }

  function onState(m: RoomState) {
    if (m.screen === 'lobby') {
      location.replace('/room/' + ROOM + keyQuery(KEY));
      return;
    }
    const p = prev.current;
    prev.current = m;
    setS(m);
    setSoundEnabled(m.sound !== false);
    const phase = m.phase;
    const pp = p ? p.phase : null;
    const active = m.active ? m.active.i : null;
    const known = new Set(p ? p.teams.map((t) => t.name) : []);
    const joined = m.teams.map((t) => t.name).filter((n) => !known.has(n));
    if (p && joined.length) {
      joined.forEach((n) => showToast(`👋 ${n} เข้าร่วมเกม`, true));
      play('join');
    }

    if (phase === 'countdown') {
      shownQ.current = '';
      picture.clear();
      if (m.imgId) void ImgCache.store(m.imgId);
    } else if (phase !== 'end' && m.imgId && `${m.idx}|${m.imgId}` !== shownQ.current) {
      shownQ.current = `${m.idx}|${m.imgId}`;
      setQuestion(modeOf(m));
      picture.show(m.imgId);
      if (pp === 'countdown') play('go');
      else if (pp !== null && m.idx > 0) play('pop');
    } else if (phase !== 'end' && m.imgId) {
      const next = modeOf(m);
      setQuestion((q) => (q && q.mode === next.mode && q.hidden === next.hidden ? q : next));
    }
    if (m.nextId) void ImgCache.store(m.nextId);

    if (p && p.screen === 'game') {
      if (phase === 'answering' && (pp !== 'answering' || (p.active && p.active.i) !== active)) play('buzz');
      if (phase === 'expired' && pp === 'answering') play('timeup');
      if (phase === 'flash' && pp !== 'flash') play('correct');
      if (phase === 'open' && (pp === 'answering' || pp === 'expired') && m.idx === p.idx && p.active) {
        showToast(`❌ ${p.active.name} ตอบผิด ถูกล็อก ${m.lockMs / 1000} วินาที`);
        play('wrong');
      }
      if (m.undone && !p.undone) showToast('↩ ย้อนการตัดสิน');
    }
  }

  useEffect(() => {
    if (!ROOM) location.replace('/admin');
    const events = ['pointerdown', 'keydown'];
    events.forEach((ev) => addEventListener(ev, unlockAudio, { passive: true }));
    const report = setInterval(reportAudio, AUDIO_REPORT_MS);
    return () => {
      events.forEach((ev) => removeEventListener(ev, unlockAudio));
      clearInterval(report);
      clearTimeout(toastTimer.current);
    };
  }, []);

  useEffect(() => {
    if (closed) net.close();
  }, [closed]);

  useEffect(() => {
    if (question) restartAnimation(modeRef.current, 'pop');
  }, [question]);

  if (!ROOM) return null;
  if (denied) return <Closed title="🔒 ลิงก์ Preview ไม่ถูกต้อง" detail="เปิดจากลิงก์ที่หน้า Admin ให้ (มี ?k=… ต่อท้าย)" />;
  if (closed) return <Closed />;

  const phase = S?.phase ?? 'idle';
  const active = S?.active ? S.active.i : null;
  const undone = !!S?.undone;
  const solo = S?.kind === 'solo';
  const noun = solo ? 'ผู้เล่น' : 'ทีม';
  const unit = solo ? 'คน' : 'ทีม';
  const who = active !== null && S?.teams[active] ? S.teams[active].name : '';
  const questions = S ? (phase === 'end' ? Math.min(S.idx, S.total) : S.total) : 0;
  const modeText = !question ? '' : question.hidden ? HIDDEN_MODE_TEXT : question.mode ? `${MODE_ICON[question.mode] || '🏷️'} ${question.mode}` : '';

  let pillClass = '';
  let pillText = '';
  if (phase === 'open' && S && S.adminUp === false) { pillClass = 'exp'; pillText = '⏸ รอผู้จัดเกมกลับมา'; }
  else if (phase === 'open') { pillClass = 'open'; pillText = '🔔 กดตอบได้เลย!'; }
  else if (phase === 'answering') { pillClass = 'ans'; pillText = `${who} ได้สิทธิ์ตอบ`; }
  else if (phase === 'expired') { pillClass = 'exp'; pillText = undone ? `↩ ย้อนการตัดสิน — รอผู้ตัดสิน (${who})` : `⏰ หมดเวลา — รอผู้ตัดสิน (${who})`; }
  const pillShown = phase === 'open' || phase === 'answering' || phase === 'expired';

  return (
    <>
      <div class="stage" ref={stage}>
        <div class="left">
          <div class="bar" style={{ display: question && !question.mode && !question.hidden ? 'none' : '' }}>
            <span class="mode" ref={modeRef}>{modeText || null}</span>
          </div>
          <div class={cls('imgbox', picture.loading && 'loading')}>
            <img
              key={picture.seq}
              class={picture.src ? 'in' : ''}
              src={picture.src ?? undefined}
              alt="โจทย์"
              style={picture.failed ? { visibility: 'hidden' } : undefined}
              onLoad={picture.loaded}
            />
            <div class="broken">กำลังโหลดรูป</div>
            <div class={cls('pill', pillClass)} style={{ display: pillShown ? '' : 'none' }}>{pillText}</div>
          </div>
        </div>
        {S && <TeamsPanel stage={stage} teams={S.teams} phase={phase} active={active} deadline={S.deadline} lockMs={S.lockMs} />}
      </div>

      {phase === 'countdown' && S && <Countdown countAt={S.countAt} />}

      {phase === 'flash' && S?.flash && (
        <div class="flash show">
          <div class="box">
            ✅ ถูกต้อง!
            <small>{S.flash.who} · +{S.flash.pts ?? 1} คะแนน</small>
            <small>เฉลย: {S.flash.answer}</small>
          </div>
        </div>
      )}

      {phase === 'end' && S && <Leaderboard teams={S.teams} unit={unit} noun={noun} questions={questions} />}

      <div class={cls('toast', toast.show && 'show', toast.good && 'ok')}>{toast.msg}</div>
      <div id="netbar" class={offline ? 'show' : ''}>⚠ ขาดการเชื่อมต่อ กำลังต่อใหม่…</div>
    </>
  );
}
