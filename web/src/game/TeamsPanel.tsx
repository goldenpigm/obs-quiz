import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { RefObject } from 'preact';
import { cls, cssVars } from '../lib/dom.ts';
import { useNow } from '../lib/hooks.ts';
import { ranking } from '../lib/rank.ts';
import type { Phase, TeamState } from '../lib/types.ts';
import { play } from './sound.ts';

const GAP_VH = 0.9;
const MAX_PER_COL = 10;
const SINGLE_COL_WIDTH = 'clamp(190px, 22vw, 380px)';

function planColumns(n: number, H: number) {
  const minRow = Math.max(30, innerHeight * 0.042);
  const gap = innerHeight * GAP_VH / 100;
  const maxCols = Math.max(1, Math.min(6, Math.floor(innerWidth * 0.6 / 150)));
  for (let k = Math.max(1, Math.ceil(n / MAX_PER_COL)); k <= maxCols; k++) {
    const rows = Math.ceil(n / k);
    if ((rows + 2.2) * minRow + (rows - 1) * gap <= H) return { cols: k, rows };
  }
  return { cols: maxCols, rows: Math.ceil(n / maxCols) };
}

const CROWN_PATH = 'M3 18 L2 7 L7.5 11.5 L12 4 L16.5 11.5 L22 7 L21 18 Z M3 20 H21 V22 H3 Z';
const CROWN_LABEL: Record<number, string> = { 1: 'มงกุฎทอง', 2: 'มงกุฎเงิน', 3: 'มงกุฎทองแดง' };

function Crown({ rank }: { rank: number }) {
  return (
    <svg class={`crown r${rank}`} viewBox="0 0 24 24" role="img" aria-label={CROWN_LABEL[rank]}>
      <path d={CROWN_PATH} />
    </svg>
  );
}

function crownRanks(teams: TeamState[]) {
  const ranks = new Map<string, number>();
  if (!teams.some((t) => (t.score || 0) > 0)) return ranks;
  ranking(teams).forEach((r) => {
    if (r.rank <= 3 && r.score > 0) ranks.set(r.name, r.rank);
  });
  return ranks;
}

interface TeamRowProps {
  team: TeamState;
  rank: number;
  active: boolean;
  phase: Phase;
  deadline: number;
  lockMs: number;
  now: number;
}

function TeamRow({ team, rank, active, phase, deadline, lockMs, now }: TeamRowProps) {
  const left = team.coolUntil - now;
  const cooling = left > 0;
  const style = cooling ? cssVars({ '--p': Math.min(1, left / (team.lockTotal || lockMs)) }) : undefined;
  return (
    <div class={cls('team', active && 'active', active && phase === 'expired' && 'exp', cooling && 'cool', !team.online && 'off')} style={style}>
      <span class="cd"><b>{cooling ? Math.ceil(left / 1000) : ''}</b></span>
      <span class="nm">{rank > 0 && <Crown rank={rank} />}{team.name}</span>
      <span class="num">{active ? (phase === 'answering' ? Math.max(0, Math.ceil((deadline - now) / 1000)) : '0') : ''}</span>
    </div>
  );
}

interface TeamsPanelProps {
  stage: RefObject<HTMLElement | null>;
  teams: TeamState[];
  phase: Phase;
  active: number | null;
  deadline: number;
  lockMs: number;
}

export function TeamsPanel({ stage, teams, phase, active, deadline, lockMs }: TeamsPanelProps) {
  const now = useNow(80);
  const wrap = useRef<HTMLDivElement>(null);
  const [plan, setPlan] = useState({ cols: 1, rows: teams.length, rfs: 0 });
  const [resized, setResized] = useState(0);
  const namesSig = teams.map((t) => t.name).join('\n');
  const crowns = crownRanks(teams);

  useLayoutEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const H = el.clientHeight;
    const { cols, rows } = planColumns(teams.length, H);
    const gap = innerHeight * GAP_VH / 100;
    const h = (H - (rows - 1) * gap) / (rows + 2.2);
    stage.current?.style.setProperty('--tw', cols === 1 ? SINGLE_COL_WIDTH : `calc(${cols} * clamp(130px, 14vw, 240px) + ${(cols - 1) * GAP_VH}vw)`);
    setPlan({ cols, rows, rfs: Math.max(9, Math.min(innerHeight * 0.034, h * 0.42)) });
  }, [namesSig, resized]);

  useEffect(() => {
    const onResize = () => { if (teams.length) setResized((n) => n + 1); };
    addEventListener('resize', onResize);
    return () => removeEventListener('resize', onResize);
  }, [teams.length]);

  const secs = phase === 'answering' ? Math.ceil((deadline - now) / 1000) : -1;
  useEffect(() => {
    if (secs > 0 && secs <= 3) play('tick');
  }, [secs]);

  return (
    <div class="teams" ref={wrap} data-cols={plan.cols} style={plan.rfs ? cssVars({ '--rfs': plan.rfs + 'px' }) : undefined}>
      {Array.from({ length: plan.cols }, (_, c) => {
        const part = teams.slice(c * plan.rows, (c + 1) * plan.rows);
        return (
          <div class="tcol" key={c}>
            {part.map((t, i) => (
              <TeamRow key={t.name} team={t} rank={crowns.get(t.name) ?? 0} active={active === c * plan.rows + i} phase={phase} deadline={deadline} lockMs={lockMs} now={now} />
            ))}
            {Array.from({ length: plan.rows - part.length }, (_, k) => <div class="tspacer" key={'spacer' + k} />)}
          </div>
        );
      })}
    </div>
  );
}
