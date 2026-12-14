import type { ComponentChildren } from 'preact';
import { cls } from '../lib/dom.ts';
import { useNow } from '../lib/hooks.ts';
import type { RoomState } from '../lib/types.ts';
import { ConfirmButton } from './ConfirmButton.tsx';
import { OfflineWarn, offlineTeams } from './Prep.tsx';
import { QuestionImage } from './QuestionImage.tsx';
import { CooldownControl, ExtraSettings } from './Settings.tsx';
import type { Cfg } from './config.ts';

const MODE_ICON: Record<string, string> = { 'สถานที่': '📍', 'สิ่งของ': '📦' };

function AnswerNumber({ S, noun }: { S: RoomState; noun: string }) {
  const now = useNow(100);
  const text: ComponentChildren =
    S.phase === 'answering' ? Math.max(0, Math.ceil((S.deadline - now) / 1000))
    : S.phase === 'expired' ? (S.undone ? '↩ ตัดสินใหม่' : '⏰ หมดเวลา')
    : S.phase === 'flash' ? 'กำลังขึ้นรูปถัดไป…'
    : S.phase === 'countdown' ? 'กำลังนับถอยหลัง…'
    : `รอ${noun}กดตอบ…`;
  const live = S.phase === 'answering' || S.phase === 'expired';
  return <div class={cls('num', S.phase === 'expired' ? 'exp' : live ? '' : 'idle')}>{text}</div>;
}

function LockList({ S }: { S: RoomState }) {
  const now = useNow(100);
  const cool = S.teams.filter((t) => t.coolUntil > now).map((t) => `${t.name} (${Math.ceil((t.coolUntil - now) / 1000)})`);
  return <div class="locks">{cool.length ? '🔒 ถูกล็อก: ' + cool.join(', ') : ''}</div>;
}

interface GamePanelProps {
  S: RoomState;
  cfg: Cfg;
  previewOk: boolean;
  moreOpen: boolean;
  onMoreToggle: (open: boolean) => void;
  cmd: (name: string, extra?: Record<string, unknown>) => void;
  onCooldown: (seconds: number) => void;
  onLate: () => void;
  onSound: () => void;
}

export function GamePanel({ S, cfg, previewOk, moreOpen, onMoreToggle, cmd, onCooldown, onLate, onSound }: GamePanelProps) {
  const solo = S.kind === 'solo';
  const noun = solo ? 'ผู้เล่น' : 'ทีม';
  const live = S.phase === 'answering' || S.phase === 'expired';
  const name = S.active ? S.active.name : '—';
  const hasBar = S.hasMode !== false;
  const label = S.phase === 'countdown' ? 'เตรียมเริ่ม…' : S.mode ? `${MODE_ICON[S.mode] || '🏷️'} ${S.mode}` : '';
  const skippable = S.phase === 'open' || S.phase === 'answering' || S.phase === 'expired';
  const offline = offlineTeams(S).length > 0;

  return (
    <div class={cls('grid', !hasBar && 'nobar')}>
      {hasBar && (
        <div class="bar gb">
          <span class="gmode">{label}</span>
          {S.mode && (
            <button type="button" class={cls('revealmode', S.modeShown && 'done')} disabled={!S.canRevealMode} title="โชว์หมวดจริงบนจอ Preview (C) — หลังโชว์ ตอบถูกได้ 1 คะแนน" onClick={() => cmd('revealMode')}>
              {S.modeShown ? '✔ โชว์หมวดบนจอแล้ว' : '👁 โชว์หมวดบนจอ (C)'}
            </button>
          )}
        </div>
      )}
      <QuestionImage key={S.img ?? ''} base={S.img} previewOk={previewOk} onReloadPreview={() => cmd('reloadImg')} />
      <div class="side">
        <div class="panel answer">
          <div class="qcount" title="รูปที่กำลังเล่น / จำนวนรูปทั้งหมด">รูป {Math.min(S.idx + 1, S.total)}/{S.total}</div>
          <div class="chip">Answer</div>
          {S.answer ? <div class="txt">{S.answer}</div> : <div class="txt empty">—</div>}
        </div>
        <div class="panel team">
          <div class="chip">{live ? name : (solo ? 'Player' : 'Team') + ' —'}</div>
          <AnswerNumber S={S} noun={noun} />
          <div class="judge">
            <button type="button" class="jb yes" disabled={!live} title="ถูก (Y)" onClick={() => cmd('accept')}>✔<span class="lb">ถูก +{S.points ?? 1}</span></button>
            <button type="button" class="jb no" disabled={!live} title="ผิด (N)" onClick={() => cmd('decline')}>✘<span class="lb">ผิด</span></button>
          </div>
          <LockList S={S} />
          <CooldownControl cooldown={cfg.cooldown} noun={noun} onSet={onCooldown} />
          <ExtraSettings late={cfg.late} sound={cfg.sound} noun={noun} audioWarn={cfg.sound && S.audio === false} collapsible moreOpen={moreOpen} onMoreToggle={onMoreToggle} onLate={onLate} onSound={onSound} />
          <button type="button" class="ghost" disabled={!skippable} onClick={() => cmd('skip')}>⏭ ข้ามรูปนี้ (S)</button>
          <button type="button" class="ghost" disabled={!S.canUndo} title="ย้อนการตัดสินล่าสุด (U)" onClick={() => cmd('undo')}>
            ↩ ย้อน{S.canUndo ? ': ' + S.undoText : 'การตัดสินล่าสุด'} (U)
          </button>
          <ConfirmButton class="ghost danger finish" title="จบเกมทันทีและแสดง Leader board บนจอ Preview" armed="⚠ กดอีกครั้งเพื่อจบเกมตอนนี้ (ย้อนกลับไม่ได้)" onConfirm={() => cmd('finish')}>
            🏁 จบเกมทันที → Leader board
          </ConfirmButton>
        </div>
      </div>
      {offline && <div class="warn offwarn"><OfflineWarn S={S} solo={solo} /></div>}
    </div>
  );
}
