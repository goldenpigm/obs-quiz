import type { Prep, RoomState } from '../lib/types.ts';

export function PrepStatus({ prep }: { prep: Prep | undefined }) {
  if (!prep) return null;
  if (prep.fail) return <>⚠️ อ่านรายการรูปจาก Drive ไม่ได้</>;
  if (prep.nocache) return <>⚠️ เบราว์เซอร์ของจอ Preview เก็บรูปไว้ในเครื่องไม่ได้</>;
  if (!prep.total) return <>🖼️ กำลังอ่านรายการรูป…</>;
  const fin = prep.done + prep.err >= prep.total;
  const pct = Math.round(((prep.done + prep.err) / prep.total) * 100);
  return (
    <>
      {!fin ? <>🖼️ เตรียมรูปแล้ว <b>{prep.done}/{prep.total}</b></>
        : prep.err ? <>⚠️ เตรียมรูปแล้ว <b>{prep.done}/{prep.total}</b> · โหลดไม่ขึ้น {prep.err} รูป</>
        : <>✔ เตรียมรูปครบแล้ว <b>{prep.total}/{prep.total}</b></>}
      <div class="pbar"><i style={{ width: pct + '%' }} /></div>
    </>
  );
}

export function offlineTeams(S: RoomState) {
  return (S.teams || []).filter((t) => !t.online && !(S.screen === 'lobby' && S.fixed && !t.devs));
}

export function OfflineWarn({ S, solo }: { S: RoomState; solo: boolean }) {
  const off = offlineTeams(S);
  if (!off.length) return null;
  const unit = solo ? 'คน' : 'ทีม';
  const names = off.map((t, i) => <span key={t.name}>{i ? ', ' : ''}<b>{t.name}</b></span>);
  return S.screen === 'lobby'
    ? <>⚠ มือถือหลุด {off.length} {unit}: {names}<br /><small>เริ่มเกมได้ — กลับเข้าเกมเองเมื่อมือถือเชื่อมต่อใหม่ หรือกด ✕ เพื่อเอาออก</small></>
    : <>📵 มือถือหลุด {off.length} {unit}: {names}<br /><small>กลับเข้าเกมเองเมื่อมือถือเชื่อมต่อใหม่ (ระหว่างนี้กดตอบไม่ได้)</small></>;
}
