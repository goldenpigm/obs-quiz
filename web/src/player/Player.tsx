import { useEffect, useRef, useState } from 'preact/hooks';
import { cls, cssVars, randomId, restartAnimation, roomFromPath } from '../lib/dom.ts';
import { useNet, useNow } from '../lib/hooks.ts';
import type { RoomState, ServerMsg } from '../lib/types.ts';

const ROOM = roomFromPath('join');
const KEY = 'obs-quiz-team-' + ROOM;
const DEV_KEY = KEY + '-dev';
const REMOVED_AFTER_MS = 3000;
const AUTO_JOIN_GAP_MS = 1500;

function deviceId() {
  const known = sessionStorage.getItem(DEV_KEY);
  if (known) return known;
  const id = Math.random().toString(36).slice(2);
  sessionStorage.setItem(DEV_KEY, id);
  return id;
}
const DEV = deviceId();

const TURN_VIBRATION_MS = [180, 70, 180];
function buzzHaptic() {
  if (typeof navigator.vibrate === 'function') navigator.vibrate(TURN_VIBRATION_MS);
}

interface View {
  k: string;
  ico?: string;
  ttl?: string;
  sub?: string;
  lock?: number;
  until?: number;
  mate?: boolean;
}

interface Modal {
  title: string;
  text: string;
  emoji: string;
  yes: (() => void) | null;
}

interface JoinHow {
  pick?: string;
  fresh?: boolean;
  nick?: string;
}

interface ViewInput {
  S: RoomState | null;
  name: string | null;
  closed: boolean;
  roomFull: boolean;
  up: boolean;
  now: number;
  joinedAt: number;
  wasRemoved: { current: boolean };
}

const isSolo = (S: RoomState | null) => !!S && S.kind === 'solo';
const canLateJoinOf = (S: RoomState | null, name: string | null) => !!S && S.screen === 'game' && S.late !== false && S.phase !== 'end' && !S.teams.some((t) => t.name === name);
const infoSig = (S: RoomState) => `${S.idx}|${S.active ? S.active.name : ''}`;

function computeView({ S, name, closed, roomFull, up, now, joinedAt, wasRemoved }: ViewInput): View {
  const solo = isSolo(S);
  const other = solo ? 'ผู้เล่นอื่น' : 'ทีมอื่น';
  if (!ROOM) return { k: 'off', ico: '🚫', ttl: 'ไม่พบห้อง', sub: 'สแกน QR จากหน้าจอเกมอีกครั้ง' };
  if (closed) return { k: 'off', ico: '🚪', ttl: 'ห้องถูกปิดแล้ว', sub: 'ผู้จัดเกมปิดห้องนี้' };
  if (roomFull) return { k: 'off', ico: '🚫', ttl: 'ห้องเต็มแล้ว', sub: 'ห้องนี้มีผู้เล่นครบจำนวนสูงสุดแล้ว' };
  if (!S || !up) return { k: 'off', ico: '📡', ttl: 'เชื่อมต่อไม่ได้', sub: 'รอการเชื่อมต่อ…' };
  const names = S.teams.map((t) => t.name);
  const me = S.teams.find((t) => t.name === name);
  const removedTtl = solo ? 'คุณถูกนำออกจากห้อง' : 'ทีมของคุณถูกนำออกจากห้อง';

  if (S.screen === 'lobby') {
    if (!name) return { k: 'wait', ico: '📡', ttl: 'กำลังเข้าร่วม…', sub: '' };
    if (!me && now - joinedAt > REMOVED_AFTER_MS) {
      wasRemoved.current = true;
      return { k: 'removed', ico: '🚪', ttl: removedTtl, sub: 'แตะเพื่อเข้าร่วมใหม่' };
    }
    const mates = !solo && me && me.devs > 1 ? `ทีมของคุณมี ${me.devs}${S.max ? '/' + S.max : ''} เครื่อง · ` : '';
    const joinedN = S.fixed ? S.teams.filter((t) => t.devs > 0).length : names.length;
    return { k: 'wait', ico: '⏳', ttl: 'รอผู้จัดเริ่มเกม', sub: `${mates}เข้าร่วมแล้ว ${joinedN} ${solo ? 'คน' : 'ทีม'}` };
  }
  const canLate = canLateJoinOf(S, name);
  if (!me) {
    if (wasRemoved.current && canLate) return { k: 'removed', ico: '🚪', ttl: removedTtl, sub: 'แตะเพื่อเข้าร่วมใหม่' };
    if (canLate) return { k: 'wait', ico: '👋', ttl: 'เกมเริ่มไปแล้ว', sub: 'เข้าร่วมได้เลย เริ่มที่ 0 คะแนน' };
    return S.phase === 'end'
      ? { k: 'removed', ico: '🏁', ttl: 'เกมจบแล้ว', sub: 'รอผู้จัดเริ่มรอบใหม่' }
      : { k: 'removed', ico: '🚫', ttl: 'เกมเริ่มไปแล้ว', sub: S.late === false ? 'ผู้จัดไม่เปิดรับผู้เล่นเพิ่มระหว่างเกม' : solo ? 'คุณไม่ได้อยู่ในเกมนี้' : 'ทีมของคุณไม่อยู่ในเกมนี้' };
  }
  const mine = !!S.active && S.active.name === name;
  const activeName = S.active ? S.active.name : other;
  const locked = me.coolUntil > now;
  switch (S.phase) {
    case 'countdown': return { k: 'wait', ico: '🎬', ttl: 'เตรียมตัว…', sub: S.idx > 0 ? 'กำลังขึ้นรูปถัดไป' : 'เกมกำลังจะเริ่ม' };
    case 'open':
      if (locked) return { k: 'locked', ico: '🔒', ttl: 'ตอบผิด ถูกล็อก', sub: 'รอเวลาล็อกหมดก่อนนะ', lock: me.coolUntil };
      if (S.adminUp === false) return { k: 'wait', ico: '⏸', ttl: 'รอผู้จัดเกมกลับมา', sub: 'ผู้จัดเกมหลุดการเชื่อมต่อ เกมหยุดรอ' };
      return { k: 'open', ico: '🖐', ttl: 'กดเลย!', sub: 'แตะโซนนี้เมื่อรู้คำตอบ' };
    case 'answering':
      if (mine && S.pressedByYou === false) return { k: 'other', ico: '🙊', ttl: 'เพื่อนในทีมได้สิทธิ์ตอบ', sub: 'รอผลตัดสิน…', mate: true };
      return mine ? { k: 'me', ico: '🎤', ttl: 'ถึงตาคุณแล้ว!', sub: 'ตอบออกเสียงได้เลย', until: S.deadline }
                  : { k: 'other', ico: '🙊', ttl: `${activeName} ได้สิทธิ์ตอบ`, sub: 'รอผลตัดสิน…' };
    case 'expired':
      return mine ? { k: 'exp', ico: '⏰', ttl: 'หมดเวลา', sub: 'รอผู้ตัดสินนะ' }
                  : { k: 'other', ico: '⏰', ttl: `${activeName} หมดเวลาตอบ`, sub: 'รอผลตัดสิน…' };
    case 'flash':
      return mine ? { k: 'win', ico: '🎉', ttl: `ตอบถูก! +${S.gain || 1} คะแนน`, sub: 'รอข้อต่อไป' }
                  : { k: 'other', ico: '✅', ttl: `${activeName} ตอบถูก`, sub: 'รอข้อต่อไป…' };
    case 'end': return { k: 'end', ico: '🏁', ttl: 'จบเกม', sub: `คุณได้ ${me.score || 0} คะแนน — ดู Leader board บนจอ` };
    default: return { k: 'wait', ico: '⏳', ttl: 'รอสักครู่…', sub: '' };
  }
}

export function Player() {
  const now = useNow(100);
  const [S, setS] = useState<RoomState | null>(null);
  const [name, setName] = useState<string | null>(() => sessionStorage.getItem(KEY));
  const [closed, setClosed] = useState(false);
  const [roomFull, setRoomFull] = useState(false);
  const [modal, setModal] = useState<Modal | null>(null);

  const req = useRef('');
  const lastBuzz = useRef('');
  const pending = useRef(false);
  const joinedAt = useRef(0);
  const lastAuto = useRef(0);
  const lastScore = useRef(0);
  const wasRemoved = useRef(false);
  const info = useRef<{ sig: string | null } | null>(null);
  const zoneRef = useRef<HTMLButtonElement>(null);
  const pointRef = useRef<HTMLElement>(null);
  const teamNickRef = useRef<HTMLInputElement>(null);
  const nickRef = useRef<HTMLInputElement>(null);
  const okRef = useRef<HTMLButtonElement>(null);

  const net = useNet(ROOM, 'player', { onMessage, onStatus }, DEV);

  const solo = isSolo(S);
  const other = solo ? 'ผู้เล่นอื่น' : 'ทีมอื่น';

  function join(forget?: boolean, how?: JoinHow) {
    let current = name;
    if (forget) {
      current = null;
      setName(null);
      sessionStorage.removeItem(KEY);
    }
    req.current = randomId();
    net.post({ t: 'join', name: (how && how.pick) || current, fresh: !!(how && how.fresh), nick: how && how.nick, req: req.current });
  }

  function popup(title: string, text: string, emoji?: string, yes?: () => void) {
    info.current = null;
    setModal({ title, text, emoji: emoji || '😅', yes: yes || null });
  }
  function infoPopup(title: string, text: string) {
    popup(title, text);
    info.current = { sig: null };
  }
  function shake() {
    restartAnimation(zoneRef.current, 'shake');
  }

  function onStatus(up: boolean) {
    if (up && name) join();
  }

  function onMessage(m: ServerMsg) {
    if (m.t === 'cmd' && m.cmd === 'closeRoom') setClosed(true);
    else if (m.t === 'state') setS(m);
    else if (m.t === 'joined' && m.req === req.current) {
      setName(m.name);
      wasRemoved.current = false;
      joinedAt.current = Date.now();
      sessionStorage.setItem(KEY, m.name);
    }
    else if (m.t === 'roomfull' && !m.req) setRoomFull(true);
    else if (m.t === 'roomfull') popup('ห้องเต็มแล้ว', solo ? 'ห้องนี้มีผู้เล่นครบจำนวนสูงสุดแล้ว' : 'ห้องนี้มีทีมครบจำนวนสูงสุดแล้ว สร้างทีมใหม่ไม่ได้ เลือกเข้าทีมที่มีอยู่แทน', '🚫');
    else if (m.t === 'full' && m.req === req.current) popup('ทีมนี้เต็มแล้ว', `${m.name} มีครบ ${m.max} เครื่องแล้ว กรุณาเลือกทีมอื่น`, '🚫');
    else if (m.t === 'buzzResult' && m.req === lastBuzz.current) {
      pending.current = false;
      if (m.result === 'ok') buzzHaptic();
      else if (m.result === 'late') infoPopup('โธ่… กดตอบยังไม่ทันนะ', other + 'กดไปก่อนแล้ว');
      else if (m.result === 'teammate') infoPopup('เพื่อนในทีมกดไปแล้ว', 'ทีมของคุณได้สิทธิ์ตอบแล้ว รอผลตัดสินนะ');
      else if (m.result === 'locked') shake();
      else if (m.result === 'paused') popup('รอผู้จัดเกมกลับมา', 'ผู้จัดเกมหลุดการเชื่อมต่อ เกมหยุดรอ กดตอบได้เมื่อผู้จัดกลับมา', '⏸');
    }
  }

  const canLate = canLateJoinOf(S, name);
  const choosing = !!S && (S.screen === 'lobby' || canLate) && !name && !closed && net.up;
  const custom = solo || !S || S.custom !== false;
  const autoJoin = choosing && solo && !custom;
  const fixed = !!S && S.fixed === true;
  const cur = computeView({ S, name, closed, roomFull, up: net.up, now, joinedAt: joinedAt.current, wasRemoved });

  const me = S && S.teams.find((t) => t.name === name);
  const score = (me && me.score) || 0;
  const showHead = !!S && S.screen === 'game' && !closed && !!name && S.teams.some((t) => t.name === name);

  useEffect(() => {
    const shown = info.current;
    if (!shown || !S || !modal) return;
    if (shown.sig === null) {
      if (S.phase !== 'open') shown.sig = infoSig(S);
      return;
    }
    if (S.phase === 'open' || infoSig(S) !== shown.sig) {
      info.current = null;
      setModal(null);
    }
  }, [S, net.up, modal]);

  useEffect(() => {
    if (closed) net.close();
  }, [closed]);

  useEffect(() => {
    if (modal) okRef.current?.focus();
  }, [modal]);

  useEffect(() => {
    if (autoJoin && Date.now() - lastAuto.current > AUTO_JOIN_GAP_MS) {
      lastAuto.current = Date.now();
      join(false, { fresh: true });
    }
    if (name && !wasRemoved.current && canLate && Date.now() - lastAuto.current > AUTO_JOIN_GAP_MS) {
      lastAuto.current = Date.now();
      join();
    }
  }, [S, net.up, name, closed]);

  useEffect(() => {
    if (score > lastScore.current) restartAnimation(pointRef.current, 'bump');
    lastScore.current = score;
  }, [score]);

  function onZone() {
    if (cur.k === 'open') {
      if (pending.current) return;
      pending.current = true;
      setTimeout(() => (pending.current = false), 1500);
      lastBuzz.current = randomId();
      net.post({ t: 'buzz', req: lastBuzz.current });
    }
    else if (cur.k === 'other' && cur.mate) infoPopup('เพื่อนในทีมกดไปแล้ว', 'ทีมของคุณได้สิทธิ์ตอบแล้ว รอผลตัดสินนะ');
    else if (cur.k === 'other') infoPopup('โธ่… กดตอบยังไม่ทันนะ', `${S && S.active ? S.active.name : other} ได้สิทธิ์ไปแล้ว`);
    else if (cur.k === 'locked') shake();
    else if (cur.k === 'removed' && S && (S.screen === 'lobby' || canLate)) {
      wasRemoved.current = false;
      join(true);
    }
  }

  function onNewTeam() {
    teamNickRef.current?.blur();
    const nick = (teamNickRef.current?.value ?? '').trim();
    popup(
      nick ? `สร้างทีม ${nick} ?` : 'สร้างทีมใหม่ ?',
      nick ? 'ยืนยันสร้างทีมนี้และเข้าร่วม' : 'ระบบจะตั้งชื่อทีมให้ (Team N) ยืนยันสร้างและเข้าร่วม',
      '✨',
      () => join(false, { fresh: true, nick }),
    );
  }

  function onPickTeam(team: string, full: boolean) {
    if (full) {
      popup('ทีมนี้เต็มแล้ว', `${team} มีครบ ${S?.max} เครื่องแล้ว กรุณาเลือกทีมอื่น`, '🚫');
      return;
    }
    popup(`เข้าร่วม ${team} ?`, 'ยืนยันว่าเครื่องนี้เป็นของทีมนี้', '👥', () => join(false, { pick: team }));
  }

  function onNameSubmit(e: Event) {
    e.preventDefault();
    const nick = (nickRef.current?.value ?? '').trim();
    if (!nick) {
      popup('กรุณาใส่ชื่อของคุณ', 'ต้องมีชื่อก่อนจึงจะเข้าร่วมเกมได้', '✍️');
      return;
    }
    nickRef.current?.blur();
    join(false, { fresh: true, nick });
  }

  function onModalOk() {
    const yes = modal?.yes;
    setModal(null);
    if (yes) return yes();
    if (choosing && solo && custom) nickRef.current?.focus();
  }

  const pickList = S ? [...S.teams, ...(S.slots || []).map((n) => ({ name: n, devs: 0 }))] : [];
  const maxDev = S ? S.max || 0 : 0;
  const isFull = (t: { name: string; devs: number }) => !!maxDev && t.devs >= maxDev && t.name !== name;

  let num = '';
  let barP = '0%';
  if (S && cur.until) {
    num = String(Math.max(0, Math.ceil((cur.until - now) / 1000)));
    barP = Math.max(0, (cur.until - now) / S.countdownMs) * 100 + '%';
  } else if (S && cur.lock) {
    const left = cur.lock - now;
    num = left > 0 ? String(Math.ceil(left / 1000)) : '';
    barP = Math.max(0, left / S.lockMs) * 100 + '%';
  }

  return (
    <div class="phone">
      <div class={cls('net', !!S && !closed && !net.up && 'show')} role="status">📡 ขาดการเชื่อมต่อ กำลังต่อใหม่…</div>
      <div class="head" style={{ display: showHead ? '' : 'none' }}>
        <div class="team">{name || (solo ? '—' : 'Team —')}</div>
        <div class="point">Point <b ref={pointRef}>{score}</b></div>
      </div>

      <div class={cls('pick', choosing && !solo && 'show')}>
        <h2>{fixed ? 'เลือกทีมของคุณ' : 'เข้าร่วมทีม'}</h2>
        <input
          ref={teamNickRef}
          maxLength={16}
          placeholder="ตั้งชื่อทีมของคุณ (ไม่ใส่ก็ได้)"
          enterkeyhint="go"
          spellcheck={false}
          style={{ display: custom ? '' : 'none' }}
          onKeyDown={(e) => { if (e.key === 'Enter') onNewTeam(); }}
        />
        <button class="pnew" type="button" style={{ display: fixed ? 'none' : '' }} onClick={onNewTeam}>＋ สร้างทีมใหม่</button>
        <div class="plab" style={{ display: pickList.length ? '' : 'none' }}>
          {fixed ? 'แตะทีมของคุณ (เพื่อนร่วมทีมเลือกทีมเดียวกัน)' : 'หรือเข้าร่วมทีมที่มีอยู่แล้ว (เพื่อนร่วมทีมเลือกทีมเดียวกัน)'}
        </div>
        <div class="pl">
          {pickList.map((t) => {
            const full = isFull(t);
            return (
              <button key={t.name} class={cls('pk', full && 'full')} type="button" onClick={() => onPickTeam(t.name, full)}>
                <span>{t.name}</span>
                <small>
                  {full ? `🚫 เต็มแล้ว ${t.devs}/${maxDev}` : t.devs ? `📱 ${t.devs}${maxDev ? '/' + maxDev : ''} เครื่อง` : maxDev ? `ว่าง 0/${maxDev}` : 'ยังไม่มีเครื่อง'}
                </small>
              </button>
            );
          })}
        </div>
      </div>

      <form class={cls('pick', choosing && solo && custom && 'show')} autocomplete="off" onSubmit={onNameSubmit}>
        <h2>ใส่ชื่อของคุณ</h2>
        <input ref={nickRef} maxLength={16} placeholder="ชื่อที่จะขึ้นบนจอ" enterkeyhint="go" autocapitalize="words" spellcheck={false} />
        <button class="pnew" type="submit">เข้าร่วม</button>
      </form>

      <button ref={zoneRef} class={cls('zone', cur.k, choosing && !autoJoin && 'hide')} type="button" onClick={onZone}>
        <div class="ico" aria-hidden="true">{cur.ico}</div>
        <div class="ttl">{cur.ttl}</div>
        <div class="num">{num || null}</div>
        <div class="sub">{cur.sub || ''}</div>
        <i class="bar" aria-hidden="true" style={cssVars({ '--p': barP })} />
      </button>
      <div class="sr" aria-live="polite">{choosing && !autoJoin ? '' : cur.sub ? `${cur.ttl} ${cur.sub}` : cur.ttl}</div>

      <div class={cls('modal', !!modal && 'show')} role="dialog" aria-modal="true" aria-labelledby="mdl-t" aria-describedby="mdl-p">
        <div class="card">
          <div class="e" aria-hidden="true">{modal?.emoji ?? '😅'}</div>
          <h2 id="mdl-t">{modal?.title}</h2>
          <p id="mdl-p">{modal?.text}</p>
          <div class={cls('btns', !!modal?.yes && 'two')}>
            <button class="ghost" type="button" onClick={() => setModal(null)}>ยกเลิก</button>
            <button ref={okRef} type="button" onClick={onModalOk}>{modal?.yes ? 'ยืนยัน' : 'ok'}</button>
          </div>
        </div>
      </div>
    </div>
  );
}
