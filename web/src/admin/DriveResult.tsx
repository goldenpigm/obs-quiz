import { cls } from '../lib/dom.ts';
import type { DriveCat } from '../lib/types.ts';
import { DRV_ERR, type CheckState } from './drive.ts';

export function DriveSummary({ images, cats }: { images: number; cats: DriveCat[] }) {
  return (
    <>
      <b>✔ พบ {images} รูป{cats.length ? ` ใน ${cats.length} หมวด` : ''}</b>
      {cats.length > 0 && (
        <div class="drvcats">
          {cats.map((c) => <span class="kchip" key={c.name}>{c.name} · {c.count}</span>)}
        </div>
      )}
    </>
  );
}

export function DriveResult({ state, note }: { state: CheckState; note?: string }) {
  const tone = note ? 'wait' : state.status === 'ok' ? 'ok' : state.status;
  return (
    <div class={cls('drvres', tone === 'ok' && 'ok', tone === 'wait' && 'wait', tone === 'bad' && 'bad')} role="status" aria-live="polite">
      {note ? note
        : state.status === 'wait' ? '⏳ กำลังตรวจโฟลเดอร์…'
        : state.status === 'bad' ? '⚠ ' + (DRV_ERR[state.error] || DRV_ERR.network)
        : state.status === 'ok' ? <DriveSummary images={state.images} cats={state.cats} />
        : null}
    </div>
  );
}
