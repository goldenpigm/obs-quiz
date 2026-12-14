import { ranking } from '../lib/rank.ts';
import type { RoomState } from '../lib/types.ts';
import { ConfirmButton } from './ConfirmButton.tsx';

interface EndPanelProps {
  S: RoomState;
  cmd: (name: string, extra?: Record<string, unknown>) => void;
}

export function EndPanel({ S, cmd }: EndPanelProps) {
  const solo = S.kind === 'solo';
  const rows = ranking(S.teams);
  return (
    <div class="grid">
      <div class="bar">
        <span class="brand">Obs Quiz · ADMIN</span>
        <span>🏁 จบเกม · {S.idx >= S.total ? <>ครบ <b>{S.total}</b> ข้อ</> : <>จบก่อนครบ · ผ่านไป <b>{S.idx}</b> จาก <b>{S.total}</b> ข้อ</>}</span>
      </div>
      <div class="panel list">
        {rows.map((r) => (
          <div class="row" key={r.name}>
            <span><b class="rk">{r.rank}</b>{r.name}</span>
            <b>{r.score} คะแนน</b>
          </div>
        ))}
      </div>
      <div class="side">
        <div class="panel">
          <div class="msg">Preview กำลังแสดง Leader board 🏆</div>
          {S.canUndo && <button type="button" class="ghost" title="ย้อนการตัดสินล่าสุด (U)" onClick={() => cmd('undo')}>↩ ย้อน: {S.undoText} (U)</button>}
          <ConfirmButton class="start" armed="⚠ กดอีกครั้งเพื่อเล่นใหม่ (คะแนนทั้งหมดจะถูกล้าง)" onConfirm={() => cmd('restart')}>
            ▶ เล่นใหม่ ({solo ? 'ผู้เล่นเดิม' : 'ทีมเดิม'})
          </ConfirmButton>
          <ConfirmButton class="ghost" armed="⚠ กดอีกครั้งเพื่อกลับห้องรอ" onConfirm={() => cmd('toLobby')}>↩ กลับห้องรอ</ConfirmButton>
        </div>
      </div>
    </div>
  );
}
