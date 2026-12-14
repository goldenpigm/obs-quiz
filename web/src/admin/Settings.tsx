import { useEffect, useRef, useState } from 'preact/hooks';
import { cls } from '../lib/dom.ts';
import { clamp, COOLDOWN_MAX, COOLDOWN_MIN } from './config.ts';

interface CooldownControlProps {
  cooldown: number;
  noun: string;
  onSet: (seconds: number) => void;
}

export function CooldownControl({ cooldown, noun, onSet }: CooldownControlProps) {
  const [draft, setDraft] = useState(String(cooldown));
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (document.activeElement !== input.current) setDraft(String(cooldown));
  }, [cooldown]);

  function commit(raw: number) {
    let v = Math.round(raw);
    if (!Number.isFinite(v)) v = cooldown;
    v = clamp(v, COOLDOWN_MIN, COOLDOWN_MAX);
    onSet(v);
    setDraft(String(v));
  }

  return (
    <div class="setting">
      <span>🔒 ล็อก{noun}ที่ตอบผิด</span>
      <div class="stepper">
        <button type="button" title="ลด 5" onClick={() => commit(cooldown - 5)}>−5</button>
        <button type="button" onClick={() => commit(cooldown - 1)}>−</button>
        <input
          ref={input}
          id="cd"
          type="number"
          inputMode="numeric"
          min={COOLDOWN_MIN}
          max={COOLDOWN_MAX}
          value={draft}
          aria-label="เวลาล็อก (วินาที)"
          onInput={(e) => setDraft(e.currentTarget.value)}
          onChange={(e) => commit(Number(e.currentTarget.value))}
        />
        <button type="button" onClick={() => commit(cooldown + 1)}>＋</button>
        <button type="button" title="เพิ่ม 5" onClick={() => commit(cooldown + 5)}>+5</button>
      </div>
      <span class="unit">วินาที</span>
    </div>
  );
}

interface ExtraSettingsProps {
  late: boolean;
  sound: boolean;
  noun: string;
  audioWarn: boolean;
  collapsible: boolean;
  moreOpen: boolean;
  onMoreToggle: (open: boolean) => void;
  onLate: () => void;
  onSound: () => void;
}

export function ExtraSettings({ late, sound, noun, audioWarn, collapsible, moreOpen, onMoreToggle, onLate, onSound }: ExtraSettingsProps) {
  const body = (
    <>
      <button type="button" class={cls('ghost', 'latebtn', sound && 'on')} onClick={onSound}>
        {sound ? '🔊 เสียงบนจอ Preview: เปิด' : '🔇 เสียงบนจอ Preview: ปิด'}
      </button>
      {audioWarn && (
        <div class="warn">
          🔇 จอ Preview ยังไม่ได้ปลดล็อกเสียง<br />
          <small>เบราว์เซอร์กำหนดให้แตะหรือกดแป้นใดก็ได้บนจอ Preview 1 ครั้ง (ตอนตั้งจอ)</small>
        </div>
      )}
      <button
        type="button"
        class={cls('ghost', 'latebtn', late && 'on')}
        title={late ? 'ผู้เล่นที่สแกนเข้ามาหลังเกมเริ่มจะเข้าร่วมได้ (เริ่มที่ 0 คะแนน)' : 'ผู้เล่นที่สแกนเข้ามาหลังเกมเริ่มจะเข้าไม่ได้'}
        onClick={onLate}
      >
        {late ? `🚪 รับ${noun}เข้าระหว่างเกม: เปิด` : `⛔ รับ${noun}เข้าระหว่างเกม: ปิด`}
      </button>
    </>
  );
  if (!collapsible) return body;
  return (
    <details class="more" open={moreOpen} onToggle={(e) => onMoreToggle(e.currentTarget.open)}>
      <summary>⚙ ตั้งค่าเพิ่มเติม</summary>
      {body}
    </details>
  );
}
