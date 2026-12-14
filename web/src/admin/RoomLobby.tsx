import { CopyButton } from './CopyButton.tsx';
import { ConfirmButton } from './ConfirmButton.tsx';
import { DrivePanel } from './DrivePanel.tsx';
import { OfflineWarn, PrepStatus, offlineTeams } from './Prep.tsx';
import { CooldownControl, ExtraSettings } from './Settings.tsx';
import { cls } from '../lib/dom.ts';
import type { RoomState } from '../lib/types.ts';
import { playerUrl, previewUrl, stripScheme, type Cfg, type DriveSel } from './config.ts';

interface RoomLobbyProps {
  room: string;
  S: RoomState;
  cfg: Cfg;
  moreOpen: boolean;
  onMoreToggle: (open: boolean) => void;
  cmd: (name: string, extra?: Record<string, unknown>) => void;
  onCooldown: (seconds: number) => void;
  onLate: () => void;
  onSound: () => void;
  onDrive: (drive: DriveSel) => void;
  onAuthLost: () => void;
  onInvite: () => void;
  onClose: () => void;
}

export function RoomLobby({ room, S, cfg, moreOpen, onMoreToggle, cmd, onCooldown, onLate, onSound, onDrive, onAuthLost, onInvite, onClose }: RoomLobbyProps) {
  const solo = S.kind === 'solo';
  const noun = solo ? 'ผู้เล่น' : 'ทีม';
  const unit = solo ? 'คน' : 'ทีม';
  const joinedN = S.fixed ? S.teams.filter((t) => t.devs > 0).length : S.teams.length;
  const hasOffline = offlineTeams(S).length > 0;

  return (
    <div class="grid">
      <div class="bar">
        <span><span class="brand">ห้อง <b class="rc">{room}</b> · ห้องรอผู้เล่น</span></span>
        <span>{solo ? '🙋 แข่งเดี่ยว' : '👥 แข่งเป็นทีม'} · เข้าร่วมแล้ว <b>{joinedN}</b>{S.fixed ? ' / ' + S.teams.length : ''} {unit}</span>
      </div>
      <div class="panel list" id="llist">
        {S.teams.length === 0 && <div class="msg">ยังไม่มี{noun} — ให้ผู้เล่นสแกน QR ที่หน้า Preview</div>}
        {S.teams.map((t, i) => {
          const idle = (S.fixed && !t.devs) || !t.online;
          const live = S.fixed ? t.devs > 0 && t.online : t.online;
          return (
            <div class="row" key={t.name}>
              <span class={idle ? 'idle' : ''}>
                <span class={cls('dot', live && 'on')}></span>
                {t.name}
                {!t.online && !(S.fixed && !t.devs) && <>{' '}<small class="dvn off">📵 หลุด</small></>}
                {!solo && (t.devs > 0 ? <>{' '}<small class="dvn">📱 {t.devs} เครื่อง</small></> : S.fixed ? <>{' '}<small class="dvn">ยังไม่มีเครื่อง</small></> : null)}
              </span>
              {!S.fixed && (
                <ConfirmButton class="x" armed="ลบ?" title={`ลบ${noun}`} onConfirm={() => cmd('remove', { team: i })}>✕</ConfirmButton>
              )}
            </div>
          );
        })}
      </div>
      <div class="side">
        <div class="panel">
          <div class="msg">ให้ผู้เล่นสแกน QR ที่จอ Preview<br />พร้อมเมื่อ{solo ? 'ทุกคน' : 'ทุกทีม'}เข้าครบ</div>
          <div class="msg prepm"><PrepStatus prep={S.prep} /></div>
          <div class="warn" hidden={!hasOffline}><OfflineWarn S={S} solo={solo} /></div>
          <button class="start" disabled={!joinedN} onClick={() => cmd('start')}>▶ เริ่มเกม</button>
        </div>
        <div class="panel">
          <CooldownControl cooldown={cfg.cooldown} noun={noun} onSet={onCooldown} />
          <ExtraSettings late={cfg.late} sound={cfg.sound} noun={noun} audioWarn={false} collapsible={false} moreOpen={moreOpen} onMoreToggle={onMoreToggle} onLate={onLate} onSound={onSound} />
        </div>
        <DrivePanel drive={cfg.drive} onApply={onDrive} onAuthLost={onAuthLost} />
        <div class="panel">
          <div class="msg">ลิงก์หน้า Preview<br /><small class="u">{stripScheme(previewUrl(room, S.pk ?? ''))}</small></div>
          <CopyButton text={previewUrl(room, S.pk ?? '')}>📋 คัดลอกลิงก์ Preview</CopyButton>
          <div class="msg">ลิงก์ผู้เล่น (ใช้เมื่อสแกน QR ไม่ได้)<br /><small class="u">{stripScheme(playerUrl(room))}</small></div>
          <CopyButton text={playerUrl(room)}>📋 คัดลอกลิงก์ผู้เล่น</CopyButton>
          <button class="ghost" type="button" onClick={onInvite}>👤 เชิญ Admin คนอื่น (QR / ลิงก์)</button>
          <ConfirmButton class="ghost danger" armedClass="" armed="⚠ กดอีกครั้งเพื่อยืนยันปิดห้อง" onConfirm={onClose}>🚪 ปิดห้อง</ConfirmButton>
        </div>
      </div>
    </div>
  );
}
