import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { Qr } from '../components/Qr.tsx';
import { Closed } from '../components/Closed.tsx';
import { cls, cssVars, keyQuery, previewKey, roomFromPath } from '../lib/dom.ts';
import { useNet } from '../lib/hooks.ts';
import * as ImgCache from '../lib/imgcache.ts';
import type { Prep, RoomState, ServerMsg } from '../lib/types.ts';
import { Chip } from './Chip.tsx';

const ROOM = roomFromPath('room', '{4}');
const KEY = previewKey();
const PREP_PAR = 4;
const PREP_REPORT_GAP_MS = 400;
const PREP_FADE_MS = 4000;
const PLACE_TRIES = 500;
const PLACE_PAD = 14;
const START_REDIRECT_MS = 900;

interface Box { l: number; t: number; r: number; b: number }

const scaleFor = (n: number) => Math.max(0.5, Math.min(1, 1 - (n - 8) * 0.025));
const inflate = (r: { left: number; top: number; right: number; bottom: number }, m: number): Box => ({ l: r.left - m, t: r.top - m, r: r.right + m, b: r.bottom + m });
const hit = (a: Box, b: Box) => a.l < b.r && a.r > b.l && a.t < b.b && a.b > b.t;
const boxRect = (b: Box) => ({ left: b.l, top: b.t, right: b.r, bottom: b.b });

function prepText(p: Prep) {
  const fin = !p.fail && p.total > 0 && p.done + p.err >= p.total;
  if (p.fail) return '⚠️ อ่านรายการรูปจาก Drive ไม่ได้';
  if (p.nocache) return '⚠️ เบราว์เซอร์นี้เก็บรูปไว้ในเครื่องไม่ได้';
  if (!p.total) return '🖼️ กำลังอ่านรายการรูป…';
  if (fin) return p.err ? `⚠️ เตรียมรูปแล้ว ${p.done}/${p.total} · โหลดไม่ขึ้น ${p.err} รูป` : `✔ เตรียมรูปครบแล้ว ${p.total}/${p.total}`;
  return `🖼️ เตรียมรูปแล้ว ${p.done}/${p.total}`;
}

export function Lobby() {
  const [S, setS] = useState<RoomState | null>(null);
  const [offline, setOffline] = useState(false);
  const [closed, setClosed] = useState(false);
  const [denied, setDenied] = useState(false);
  const [starting, setStarting] = useState(false);
  const [prep, setPrep] = useState<Prep | null>(null);
  const [faded, setFaded] = useState(false);

  const going = useRef(false);
  const prepRef = useRef<Prep | null>(null);
  const prepSig = useRef('');
  const prepGen = useRef(0);
  const prepFaded = useRef(false);
  const fadeTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const lastSent = useRef(0);
  const boxes = useRef(new Map<string, Box>());
  const els = useRef(new Map<string, HTMLElement>());
  const lastScale = useRef<number | null>(null);
  const headerRef = useRef<HTMLElement>(null);
  const qrRef = useRef<HTMLDivElement>(null);
  const footRef = useRef<HTMLElement>(null);

  const net = useNet(ROOM, 'preview', { onMessage, onStatus }, undefined, KEY);

  const teams = S ? S.teams : [];
  const solo = !!S && S.kind === 'solo';
  const fixed = !!S && S.fixed;
  const unit = solo ? 'คน' : 'ทีม';
  const joinedN = fixed ? teams.filter((t) => t.devs > 0).length : teams.length;
  const scale = scaleFor(teams.length);
  const namesSig = teams.map((t) => t.name).join('\n');

  function onStatus(up: boolean) {
    setOffline(!up);
    if (up && prepRef.current) reportPrep(true);
  }

  function onMessage(m: ServerMsg) {
    if (m.t === 'cmd' && m.cmd === 'closeRoom') setClosed(true);
    else if (m.t === 'denied') setDenied(true);
    else if (m.t === 'state') onState(m);
  }

  function onState(m: RoomState) {
    if (m.screen === 'game') {
      if (going.current) return;
      going.current = true;
      if (m.phase === 'countdown') setStarting(true);
      setTimeout(() => location.replace('/game/' + ROOM + keyQuery(KEY)), m.phase === 'countdown' ? START_REDIRECT_MS : 0);
      return;
    }
    setS(m);
    if (m.imgs) void prepImages(m.imgs);
  }

  function reportPrep(force?: boolean) {
    const now = Date.now();
    if (!force && now - lastSent.current < PREP_REPORT_GAP_MS) return;
    lastSent.current = now;
    net.post({ t: 'prep', prep: prepRef.current });
  }

  function showPrep() {
    const p = prepRef.current;
    if (!p) return;
    const fin = !p.fail && p.total > 0 && p.done + p.err >= p.total;
    setPrep({ ...p });
    if (fin && !p.err && !prepFaded.current) {
      prepFaded.current = true;
      fadeTimer.current = setTimeout(() => setFaded(true), PREP_FADE_MS);
    }
    reportPrep(fin || p.fail || !!p.nocache);
  }

  async function prepImages(ids: string[]) {
    const sig = ids.join(',');
    if (sig === prepSig.current) return;
    prepSig.current = sig;
    const gen = ++prepGen.current;
    clearTimeout(fadeTimer.current);
    prepFaded.current = false;
    setFaded(false);
    const p: Prep = { total: ids.length, done: 0, err: 0, fail: false };
    prepRef.current = p;
    if (!ImgCache.supported) {
      p.nocache = true;
      showPrep();
      return;
    }
    showPrep();
    await ImgCache.prune(ids).catch(() => {});
    let next = 0;
    const worker = async () => {
      while (gen === prepGen.current && next < ids.length) {
        const r = await ImgCache.store(ids[next++]);
        if (gen !== prepGen.current) return;
        if (r.ok) p.done++; else p.err++;
        showPrep();
      }
    };
    await Promise.all(Array.from({ length: PREP_PAR }, worker));
  }

  useEffect(() => {
    if (!ROOM) location.replace('/admin');
    return () => {
      clearTimeout(fadeTimer.current);
      prepGen.current++;
    };
  }, []);

  useEffect(() => {
    if (closed) net.close();
  }, [closed]);

  const register = (name: string, el: HTMLElement | null) => {
    if (el) els.current.set(name, el);
    else els.current.delete(name);
  };

  function placeChip(el: HTMLElement, others: Box[]): Box {
    const w = el.offsetWidth, h = el.offsetHeight, W = innerWidth, H = innerHeight;
    const blockers = [[headerRef.current, 18], [qrRef.current, 52], [footRef.current, 18]]
      .filter((x): x is [HTMLElement, number] => !!x[0])
      .map(([node, margin]) => inflate(node.getBoundingClientRect(), margin));
    let best: Box | null = null;
    let bestScore = Infinity;
    for (let i = 0; i < PLACE_TRIES; i++) {
      const x = PLACE_PAD + Math.random() * Math.max(1, W - w - PLACE_PAD * 2);
      const y = PLACE_PAD + Math.random() * Math.max(1, H - h - PLACE_PAD * 2);
      const box: Box = { l: x, t: y, r: x + w, b: y + h };
      const bad = blockers.filter((f) => hit(box, f)).length * 10 + others.filter((o) => hit(box, inflate(boxRect(o), 14))).length;
      if (bad < bestScore) {
        bestScore = bad;
        best = box;
        if (!bad) break;
      }
    }
    const chosen = best!;
    el.style.transform = `translate(${chosen.l}px, ${chosen.t}px)`;
    return chosen;
  }

  function layoutChips(all: boolean) {
    const names = teams.map((t) => t.name);
    let relayout = all;
    for (const known of [...boxes.current.keys()]) {
      if (!names.includes(known)) {
        boxes.current.delete(known);
        relayout = true;
      }
    }
    if (lastScale.current !== null && lastScale.current !== scale) relayout = true;
    lastScale.current = scale;
    if (relayout) boxes.current.clear();
    const placed = [...boxes.current.values()];
    for (const n of names) {
      if (boxes.current.has(n)) continue;
      const el = els.current.get(n);
      if (!el) continue;
      const box = placeChip(el, placed);
      boxes.current.set(n, box);
      placed.push(box);
    }
  }

  useLayoutEffect(() => {
    layoutChips(false);
  }, [namesSig, scale]);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const onResize = () => {
      clearTimeout(timer);
      timer = setTimeout(() => layoutChips(true), 150);
    };
    addEventListener('resize', onResize);
    return () => {
      clearTimeout(timer);
      removeEventListener('resize', onResize);
    };
  }, [namesSig, scale]);

  if (!ROOM) return null;
  if (denied) return <Closed title="🔒 ลิงก์ Preview ไม่ถูกต้อง" detail="เปิดจากลิงก์ที่หน้า Admin ให้ (มี ?k=… ต่อท้าย)" />;
  if (closed) return <Closed detail="ผู้จัดเกมปิดห้องจากหน้า Admin" />;

  const joinUrl = location.origin + '/join/' + ROOM;

  return (
    <>
      <div class="orb a"></div>
      <div class="orb b"></div>
      <div class="orb c"></div>

      <header ref={headerRef}>
        <h1>Obs Quiz</h1>
      </header>

      <div id="field" style={cssVars({ '--scale': scale })}>
        {teams.map((t) => (
          <Chip key={t.name} name={t.name} devs={t.devs} online={t.online} fixed={fixed} register={register} />
        ))}
      </div>

      <div class="center">
        <div class="qrwrap" ref={qrRef}>
          <div class="qrcard">
            <Qr url={joinUrl} />
          </div>
          <div class="scan">📱 สแกนเพื่อเข้าร่วม</div>
        </div>
      </div>

      <footer ref={footRef}>
        <div class="count">
          <span>เข้าร่วมแล้ว <b>{joinedN}</b> <span>{unit}</span></span>
        </div>
        <div class={cls('count', 'prep', faded && 'fade')} hidden={!prep}>
          <span>{prep ? prepText(prep) : ''}</span>
        </div>
      </footer>

      <div id="go" class={starting ? 'show' : ''}>
        <div>
          <h2>เริ่มเกม!</h2>
          <p>เตรียมนับถอยหลัง…</p>
        </div>
      </div>
      <div id="netbar" class={offline ? 'show' : ''}>⚠ ขาดการเชื่อมต่อ กำลังต่อใหม่…</div>
    </>
  );
}
