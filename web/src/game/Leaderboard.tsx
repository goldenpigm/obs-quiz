import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { cls, cssVars } from '../lib/dom.ts';
import { ranking, type Ranked, type Scored } from '../lib/rank.ts';
import { play } from './sound.ts';

const REST_PER_COL = 10;
const CONFETTI_COLORS = ['#ffe98f', '#8e5cff', '#ff5d6c', '#5de0b0', '#6fb7ff', '#fff'];
const CONFETTI_COUNT = 90;
const NAMES_PER_COLUMN = 6;

interface RestLayout {
  k: number;
  rows: number;
  fs: number;
  rw: number;
  crowded: boolean;
  gap: number;
  step: number;
}

function planRest(rest: Ranked[], H: number): RestLayout {
  const n = rest.length;
  const maxFs = innerHeight * 0.04;
  const minFs = Math.max(15, innerHeight * 0.03);
  const crowded = n > 20;
  const maxW = innerWidth * (crowded ? 0.66 : 0.62);
  const fsFor = (rows: number) => Math.min(maxFs, ((H - innerHeight * 0.04) / rows) * 0.45);
  let k = Math.max(1, Math.ceil(n / REST_PER_COL));
  let fs = fsFor(Math.ceil(n / k));
  while (fs < minFs && (k + 1) * minFs * 8.5 <= maxW && k < n) {
    k++;
    fs = fsFor(Math.ceil(n / k));
  }
  if (crowded) {
    const em = Math.max(...rest.map((r) => [...r.name].length)) * 0.6 + 1.5 + 1.3 + 1.7;
    let best = 0;
    for (let c = Math.ceil(n / REST_PER_COL); c <= Math.min(8, n); c++) {
      const f = Math.min(maxFs, fsFor(Math.ceil(n / c)), (maxW - (c - 1) * innerWidth * 0.012) / c / em);
      if (f > best) {
        best = f;
        k = c;
      }
    }
    fs = Math.min(maxFs, fsFor(Math.ceil(n / k)));
  }
  const rows = Math.ceil(n / k);
  const gap = innerWidth * 0.012;
  const colW = Math.max(fs * 8.5, k === 1 ? Math.min(innerWidth * 0.32, 560) : 0);
  const rw = Math.min(maxW, crowded ? maxW : k * colW + (k - 1) * gap);
  return { k, rows, fs, rw, crowded, gap, step: Math.min(0.09, 1.8 / Math.max(1, n)) };
}

function fitRest(wrap: HTMLElement, start: number, crowded: boolean): number {
  const names = Array.from(wrap.querySelectorAll<HTMLElement>('.rrow .rn'));
  const clipped = () => names.some((x) => x.scrollWidth > x.clientWidth + 1);
  let fs = start;
  const setFs = (f: number) => {
    fs = f;
    wrap.style.setProperty('--rfs', f + 'px');
  };
  if (!crowded) {
    for (let t = 0; t < 12 && fs > 12 && clipped(); t++) setFs(fs * 0.94);
  } else {
    let lo = 9;
    setFs(start);
    if (clipped()) {
      let top = start;
      for (let i = 0; i < 9; i++) {
        const mid = (lo + top) / 2;
        setFs(mid);
        if (clipped()) top = mid;
        else lo = mid;
      }
      setFs(lo);
    }
  }
  return fs;
}

function fitGroups(root: HTMLElement) {
  const podium = root.querySelector<HTMLElement>('.podium');
  if (!podium) return;
  podium.querySelectorAll<HTMLElement>('.grp').forEach((g) => {
    const who = g.querySelector<HTMLElement>('.who')!;
    const nms = g.querySelector<HTMLElement>('.nms')!;
    const medal = g.querySelector<HTMLElement>('.medal')!;
    const colH = parseFloat(getComputedStyle(g).getPropertyValue('--h')) / 100 * innerHeight;
    const room = podium.clientHeight - colH - innerHeight * 0.01;
    const over = () => who.scrollHeight > room || nms.scrollWidth > nms.clientWidth + 1 || (Array.from(nms.children) as HTMLElement[]).some((c) => c.scrollWidth > nms.clientWidth + 1);
    let px = parseFloat(getComputedStyle(nms).fontSize);
    for (let t = 0; t < 40 && px > 13 && over(); t++) {
      px *= 0.93;
      nms.style.fontSize = px + 'px';
    }
    if (over()) medal.style.display = 'none';
    for (let t = 0; t < 40 && px > 11 && over(); t++) {
      px *= 0.93;
      nms.style.fontSize = px + 'px';
    }
  });
}

function confettiPieces() {
  const r = Math.random;
  return Array.from({ length: CONFETTI_COUNT }, () => ({
    left: `${(r() * 100).toFixed(1)}%`,
    '--w': `${(0.8 + r() * 1.1).toFixed(2)}vh`,
    '--c': CONFETTI_COLORS[Math.floor(r() * CONFETTI_COLORS.length)],
    '--t': `${(4 + r() * 4).toFixed(1)}s`,
    '--dl': `${(-r() * 8).toFixed(1)}s`,
    '--rot': `${Math.floor(360 + r() * 720)}deg`,
  }));
}

interface LeaderboardProps {
  teams: Scored[];
  unit: string;
  noun: string;
  questions: number;
}

export function Leaderboard({ teams, unit, noun, questions }: LeaderboardProps) {
  const root = useRef<HTMLDivElement>(null);
  const restWrap = useRef<HTMLDivElement>(null);
  const [rows] = useState(() => ranking(teams));
  const [layout, setLayout] = useState<RestLayout | null>(null);
  const [fitted, setFitted] = useState<number | null>(null);
  const [confettiOn, setConfettiOn] = useState(false);
  const pieces = useMemo(confettiPieces, []);

  const rest = rows.filter((r) => r.rank > 3);
  const groups = [1, 2, 3].map((k) => rows.filter((r) => r.rank === k)).filter((g) => g.length);
  const shown = groups.length === 3 ? [groups[1], groups[0], groups[2]] : groups.length === 2 ? [groups[1], groups[0]] : groups;
  const anyScore = rows[0].score > 0;

  useEffect(() => {
    if (anyScore) play('win');
    const raf = requestAnimationFrame(() => {
      if (restWrap.current && rest.length) setLayout(planRest(rest, restWrap.current.clientHeight));
      if (root.current) fitGroups(root.current);
    });
    const confetti = anyScore ? setTimeout(() => setConfettiOn(true), 600 + groups.length * 1100 + 500) : undefined;
    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(confetti);
    };
  }, []);

  useLayoutEffect(() => {
    if (!layout || !restWrap.current) return;
    setFitted(fitRest(restWrap.current, layout.fs, layout.crowded));
  }, [layout]);

  const restColumns = layout
    ? Array.from({ length: layout.k }, (_, c) => {
        const part = rest.slice(c * layout.rows, (c + 1) * layout.rows);
        return (
          <div class="rcol" key={c}>
            <div class="rhead"><span class="rk">อันดับ</span><span class="rn">{noun}</span><span class="rs">คะแนน</span></div>
            <div class="rest">
              {part.map((r, j) => (
                <div class="rrow" key={r.name} style={cssVars({ '--d': ((rest.length - 1 - (c * layout.rows + j)) * layout.step).toFixed(2) + 's' })}>
                  <span class="rk">{r.rank}</span><span class="rn">{r.name}</span><span class="rs">{r.score}</span>
                </div>
              ))}
              {Array.from({ length: layout.rows - part.length }, (_, s) => <div class="rrow sp" key={'sp' + s} />)}
            </div>
          </div>
        );
      })
    : null;

  return (
    <div ref={root} class={cls('lb', 'show', rest.length > 0 && 'has-rest')} style={layout ? cssVars({ '--rw': layout.rw + 'px' }) : undefined}>
      <div class="head">
        <h1>🏆 Leader board</h1>
        <div class="sub">{teams.length} {unit} · {questions} ข้อ{anyScore ? '' : ' · ยังไม่มีใครได้คะแนน'}</div>
      </div>
      <div class="body">
        <div class="podium">
          {shown.map((g) => {
            const rk = g[0].rank;
            const d = (0.5 + (groups.length - 1 - groups.indexOf(g)) * 1.1).toFixed(2);
            return (
              <div key={rk} class={`grp r${rk}`} style={cssVars(groups.length === 1 ? { '--d': d + 's', '--mw': '50vw' } : { '--d': d + 's' })}>
                <div class="who">
                  <div class="medal">★</div>
                  <div class={cls('nms', g.length > NAMES_PER_COLUMN && 'multi')} style={g.length > NAMES_PER_COLUMN ? cssVars({ '--nr': NAMES_PER_COLUMN }) : undefined}>{g.map((r) => <span key={r.name}>{r.name}</span>)}</div>
                  <div class="sc"><b>{g[0].score}</b> คะแนน</div>
                </div>
                <div class="col">{rk}</div>
              </div>
            );
          })}
        </div>
        {rest.length > 0 && (
          <div
            class="restwrap"
            ref={restWrap}
            style={layout ? cssVars({ '--rfs': (fitted ?? layout.fs) + 'px', '--rkw': layout.crowded ? '1.5' : '1.9', '--rsw': layout.crowded ? '1.3' : '1.9', gap: layout.gap + 'px' }) : undefined}
          >
            {restColumns}
          </div>
        )}
      </div>
      <div class="confetti">
        {confettiOn && pieces.map((p, i) => <i key={i} style={cssVars(p)} />)}
      </div>
    </div>
  );
}
