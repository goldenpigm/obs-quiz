import { useRef, useState } from 'preact/hooks';
import { DriveResult, DriveSummary } from './DriveResult.tsx';
import { driveIdOf, useDriveCheck } from './drive.ts';
import { stripScheme, type DriveSel } from './config.ts';

interface DrivePanelProps {
  drive: DriveSel | null;
  onApply: (drive: DriveSel) => void;
  onAuthLost: () => void;
}

export function DrivePanel({ drive, onApply, onAuthLost }: DrivePanelProps) {
  const [editing, setEditing] = useState(false);
  const { state, check, reset } = useDriveCheck(onAuthLost);
  const input = useRef<HTMLInputElement>(null);
  const sameFolder = state.status === 'ok' && driveIdOf(state.url) === driveIdOf(drive && drive.url);

  function close() {
    reset();
    setEditing(false);
    if (input.current) input.current.value = '';
  }

  function apply() {
    if (state.status !== 'ok' || sameFolder) return;
    onApply({ url: state.url, images: state.images, cats: state.cats });
    close();
  }

  return (
    <div class="panel" id="drvPanel">
      <div class="msg">📁 โฟลเดอร์รูปโจทย์<br /><small class="u">{drive ? stripScheme(drive.url) : ''}</small></div>
      <div class="drvres ok">
        {drive ? (drive.images ? <DriveSummary images={drive.images} cats={drive.cats} /> : <small>ยังตรวจจำนวนรูปไม่ได้</small>) : null}
      </div>
      <button class="ghost" id="drvEdit" type="button" hidden={editing} onClick={() => { setEditing(true); setTimeout(() => input.current?.focus(), 0); }}>✏️ เปลี่ยนโฟลเดอร์ Drive</button>
      <div id="drvForm" hidden={!editing}>
        <input
          ref={input}
          class="drvinp"
          type="url"
          inputMode="url"
          autocomplete="off"
          spellcheck={false}
          placeholder="วางลิงก์โฟลเดอร์ใหม่ https://drive.google.com/drive/folders/…"
          aria-label="ลิงก์โฟลเดอร์ Drive ใหม่"
          onInput={(e) => check(e.currentTarget.value)}
        />
        <DriveResult state={state} note={sameFolder ? 'นี่คือโฟลเดอร์ที่ใช้อยู่แล้ว' : undefined} />
        <button class="start" type="button" disabled={state.status !== 'ok' || sameFolder} onClick={apply}>ใช้โฟลเดอร์นี้</button>
        <button class="ghost" type="button" onClick={close}>ยกเลิก</button>
      </div>
    </div>
  );
}
