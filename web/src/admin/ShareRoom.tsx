import { useState } from 'preact/hooks';
import { Qr } from '../components/Qr.tsx';
import { useConfirm } from '../lib/hooks.ts';
import type { RoomState } from '../lib/types.ts';
import { CopyButton } from './CopyButton.tsx';
import { adminUrl, isFixed, previewUrl, type Cfg } from './config.ts';

interface ShareRoomProps {
  room: string;
  cfg: Cfg;
  S: RoomState | null;
  previewOk: boolean;
  onGo: () => void;
  onCancel: () => void;
  onNewRoom: () => void;
}

const NEW_ROOM_CONFIRM_MS = 3500;

export function ShareRoom({ room, cfg, S, previewOk, onGo, onCancel, onNewRoom }: ShareRoomProps) {
  const [blocked, setBlocked] = useState(false);
  const solo = cfg.kind === 'solo';
  const noun = solo ? 'ผู้เล่น' : 'ทีม';
  const teamCount = S && S.teams ? S.teams.length : 0;
  const [armed, confirmNew] = useConfirm(onNewRoom, NEW_ROOM_CONFIRM_MS);
  const keyReady = !!(S && S.pk);
  const preview = keyReady ? previewUrl(room, S!.pk!) : '';
  const admin = adminUrl(room);
  const drive = cfg.drive;

  function openPreview(e: Event) {
    e.preventDefault();
    if (!keyReady) return;
    const w = window.open(preview, 'wordrush-preview-' + room);
    setBlocked(!w);
    if (w) w.focus();
  }

  return (
    <div class="center">
      <div class="share">
        <div class="stop">
          <div class="srow">
            <span class="okchip">✔ สร้างห้องแล้ว</span>
            <span class="rcwrap">
              <span class="roomcode">ห้อง <b>{room}</b></span>
              <button class="ghost" type="button" title="ออกรหัสและลิงก์ใหม่ (ห้องเดิมจะถูกปิด)" onClick={teamCount > 0 ? confirmNew : onNewRoom}>
                {armed ? `⚠ มี ${teamCount} ${noun}ในห้องเดิม — กดอีกครั้งเพื่อยืนยัน` : '🔄 สร้างห้องใหม่'}
              </button>
            </span>
          </div>
          <div class="chips">
            <span class="kchip">{solo ? '🙋 แข่งเดี่ยว' : '👥 แข่งเป็นทีม'}</span>
            {!cfg.custom && !solo && <span class="kchip">🔒 ระบบตั้งชื่อให้</span>}
            {isFixed(cfg) && <span class="kchip">🔢 {cfg.tn} ทีม</span>}
            {!solo && cfg.maxDev > 0 && <span class="kchip">📱 สูงสุด {cfg.maxDev} เครื่อง/ทีม</span>}
            {!cfg.late && <span class="kchip">⛔ ไม่รับเพิ่มระหว่างเกม</span>}
            {drive && <span class="kchip" title={drive.url}>📁 {drive.images} รูป{drive.cats.length ? ` · ${drive.cats.length} หมวด` : ''}</span>}
          </div>
        </div>
        <div class="cols">
          <div class="info">
            <h3>ลิงก์หน้า Preview</h3>
            <div class="urlrow">
              <input readOnly value={preview} placeholder="กำลังเตรียมลิงก์…" aria-label="ลิงก์หน้า Preview" onFocus={(e) => e.currentTarget.select()} />
              {keyReady && <CopyButton text={preview}>📋 คัดลอก</CopyButton>}
            </div>
            <a class="ghost lnk" target="_blank" rel="noopener" href={preview || undefined} onClick={openPreview}>🖥 เปิดหน้า Preview ในแท็บใหม่</a>
            <ol class="steps">
              <li>เปิดลิงก์นี้บนจอใหญ่ (โปรเจกเตอร์ / ทีวี)</li>
              <li>จอนั้นจะแสดง QR ให้ผู้เล่นสแกนเข้าร่วมห้อง</li>
              <li>เมื่อเชื่อมต่อแล้ว กด "ต่อไป" เพื่อดูห้องรอผู้เล่น</li>
            </ol>
            <div class="invite">
              <h3>👤 เชิญ Admin คนอื่น</h3>
              <div class="invrow">
                <div class="qrbox"><Qr url={admin} margin={2} label="QR ลิงก์เชิญ Admin" /></div>
                <div class="invcol">
                  <small>สแกน QR หรือส่งลิงก์ให้ Admin คนอื่นเข้ามาควบคุมห้องนี้ร่วมกัน (ต้องใส่ PIN ผู้จัดเกมก่อนเข้า)</small>
                  <div class="urlrow">
                    <input readOnly value={admin} aria-label="ลิงก์เชิญ Admin" onFocus={(e) => e.currentTarget.select()} />
                    <CopyButton text={admin}>📋 คัดลอก</CopyButton>
                  </div>
                </div>
              </div>
            </div>
            <div class={previewOk ? 'conn on' : 'conn'}>
              {previewOk ? '✅ เชื่อมต่อหน้า Preview แล้ว' : blocked ? '⚠ เบราว์เซอร์บล็อกแท็บใหม่ — คัดลอกลิงก์ไปเปิดเอง' : '⏳ รอเปิดหน้า Preview…'}
            </div>
            <button class="start" disabled={!previewOk} onClick={onGo}>ต่อไป → ห้องรอผู้เล่น</button>
            <button class="ghost" type="button" onClick={onCancel}>ยกเลิกห้อง</button>
          </div>
        </div>
      </div>
    </div>
  );
}
