import { useEffect } from 'preact/hooks';
import { Qr } from '../components/Qr.tsx';
import { CopyButton } from './CopyButton.tsx';
import { adminUrl } from './config.ts';

interface InviteModalProps {
  room: string;
  onClose: () => void;
}

export function InviteModal({ room, onClose }: InviteModalProps) {
  const url = adminUrl(room);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div class="invmodal" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div class="card" role="dialog" aria-label="เชิญ Admin คนอื่น">
        <h3>👤 เชิญ Admin คนอื่น</h3>
        <div class="qrbox"><Qr url={url} margin={2} label="QR ลิงก์เชิญ Admin" /></div>
        <small>สแกน QR หรือส่งลิงก์ให้ Admin คนอื่นเข้ามาควบคุมห้อง <b>{room}</b> ร่วมกัน (ต้องใส่ PIN ผู้จัดเกมก่อนเข้า)</small>
        <div class="urlrow">
          <input readOnly value={url} aria-label="ลิงก์เชิญ Admin" onFocus={(e) => e.currentTarget.select()} />
          <CopyButton text={url}>📋 คัดลอก</CopyButton>
        </div>
        <button class="ghost" type="button" onClick={onClose}>ปิด</button>
      </div>
    </div>
  );
}
