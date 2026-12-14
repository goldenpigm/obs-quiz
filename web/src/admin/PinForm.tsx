import { useEffect, useRef, useState } from 'preact/hooks';
import { restartAnimation } from '../lib/dom.ts';

const LOCKED_FALLBACK_SECONDS = 900;

export function PinForm({ onAuthed }: { onAuthed: () => void }) {
  const [error, setError] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const card = useRef<HTMLFormElement>(null);

  useEffect(() => { input.current?.focus(); }, []);

  async function submit(e: Event) {
    e.preventDefault();
    let ok = false;
    let locked = 0;
    try {
      const r = await fetch('/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pin: input.current?.value ?? '' }) });
      ok = r.ok;
      if (r.status === 429) locked = Number((await r.json()).retryAfter) || LOCKED_FALLBACK_SECONDS;
    } catch { }
    if (ok) {
      onAuthed();
      return;
    }
    setError(locked ? `ใส่ผิดหลายครั้งเกินไป ลองใหม่ในอีก ${Math.ceil(locked / 60)} นาที` : 'PIN ไม่ถูกต้อง ลองใหม่อีกครั้ง');
    if (input.current) {
      input.current.value = '';
      input.current.focus();
    }
    restartAnimation(card.current, 'shake');
  }

  return (
    <div class="center">
      <div class="hero">
        <div class="logo">Obs Quiz</div>
        <div class="tag">ผู้จัดเกม</div>
        <form class="card" ref={card} autocomplete="off" onSubmit={submit}>
          <h2>ใส่ PIN ผู้จัดเกม</h2>
          <p>หน้านี้สำหรับผู้จัดเกมเท่านั้น ใส่ PIN เพื่อเข้าควบคุมห้อง</p>
          <input ref={input} class="pininp" type="password" inputMode="numeric" maxLength={8} placeholder="• • • •" aria-label="PIN ผู้จัดเกม" autocomplete="off" />
          <div class="pinerr" role="alert">{error}</div>
          <button class="start" type="submit">เข้าสู่ระบบ</button>
        </form>
      </div>
    </div>
  );
}
