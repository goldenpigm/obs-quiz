import { useEffect, useRef, useState } from 'preact/hooks';
import { cls } from '../lib/dom.ts';

const RETRY_WAIT_MS = [2500, 7000];
const MAX_RETRIES = 2;
const RELOAD_LABEL = '🔄 โหลดรูปใหม่';
const LABEL_RESET_MS = 2200;

const withParam = (base: string, value: string) => base + (base.includes('?') ? '&' : '?') + 'r=' + value;

interface QuestionImageProps {
  base: string | undefined;
  previewOk: boolean;
  onReloadPreview: () => void;
}

export function QuestionImage({ base, previewOk, onReloadPreview }: QuestionImageProps) {
  const [src, setSrc] = useState(base);
  const [loading, setLoading] = useState(!!base);
  const [hidden, setHidden] = useState(false);
  const [label, setLabel] = useState(RELOAD_LABEL);
  const img = useRef<HTMLImageElement>(null);
  const tries = useRef(0);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);

  useEffect(() => {
    const el = img.current;
    if (el && el.complete && el.naturalWidth > 0) setLoading(false);
    return () => timers.current.forEach(clearTimeout);
  }, []);

  function later(fn: () => void, ms: number) {
    timers.current.push(setTimeout(fn, ms));
  }

  function onError() {
    setHidden(true);
    if (!base || tries.current >= MAX_RETRIES) return;
    const n = ++tries.current;
    later(() => {
      setHidden(false);
      setSrc(withParam(base, String(n)));
    }, RETRY_WAIT_MS[n - 1]);
  }

  function reload() {
    if (!base) return;
    tries.current = 0;
    setHidden(false);
    setLoading(true);
    setSrc(withParam(base, 'm' + Date.now()));
    if (previewOk) onReloadPreview();
    setLabel(previewOk ? '✔ สั่งโหลดแล้ว (รวมจอ Preview)' : '⚠ ไม่พบจอ Preview — โหลดเฉพาะหน้านี้');
    later(() => setLabel(RELOAD_LABEL), LABEL_RESET_MS);
  }

  return (
    <div class={cls('imgbox', loading && 'loading')}>
      {base && (
        <>
          <div class="loadmsg">กำลังโหลดรูป</div>
          <img ref={img} src={src} alt="โจทย์" style={hidden ? { visibility: 'hidden' } : undefined} onLoad={() => setLoading(false)} onError={onError} />
          <button class="reload" type="button" title="รูปไม่ขึ้นหรือค้าง: โหลดรูปนี้ใหม่ ทั้งหน้านี้และจอ Preview" onClick={(e) => { e.currentTarget.blur(); reload(); }}>{label}</button>
        </>
      )}
    </div>
  );
}
