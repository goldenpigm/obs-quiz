import { useCallback, useEffect, useRef, useState } from 'preact/hooks';
import type { DriveCat, DriveCheck } from '../lib/types.ts';

export const DRV_ERR: Record<string, string> = {
  notfolder: 'ลิงก์นี้ไม่ใช่ลิงก์โฟลเดอร์ Google Drive',
  file: 'ลิงก์นี้เป็นลิงก์ของไฟล์ ไม่ใช่โฟลเดอร์ — ให้วางลิงก์ของโฟลเดอร์',
  private: 'เปิดโฟลเดอร์นี้ไม่ได้ — ตรวจว่าเปิดแชร์เป็น "ใครมีลิงก์ก็ดูได้" แล้ว',
  empty: 'ไม่พบรูปในโฟลเดอร์นี้ (รองรับไฟล์ PNG / JPG / WEBP / GIF)',
  network: 'ตรวจโฟลเดอร์ไม่ได้ในตอนนี้ ลองอีกครั้ง',
};

const CHECK_DEBOUNCE_MS = 500;

export const driveIdOf = (url: string | null | undefined) => {
  const m = url && (/\/folders\/([\w-]+)/.exec(url) || /[?&]id=([\w-]+)/.exec(url));
  return m ? m[1] : '';
};

export const driveUrlOf = (id: string) => 'https://drive.google.com/drive/folders/' + id;

export async function driveCheck(url: string): Promise<DriveCheck> {
  try {
    const r = await fetch('/api/drive-check', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url }) });
    return (await r.json()) as DriveCheck;
  } catch {
    return { error: 'network' };
  }
}

export type CheckState =
  | { status: 'idle' }
  | { status: 'wait' }
  | { status: 'bad'; error: string }
  | { status: 'ok'; url: string; images: number; cats: DriveCat[] };

export function useDriveCheck(onAuthLost: () => void) {
  const [state, setState] = useState<CheckState>({ status: 'idle' });
  const seq = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => () => clearTimeout(timer.current), []);

  const reset = useCallback(() => {
    clearTimeout(timer.current);
    seq.current++;
    setState({ status: 'idle' });
  }, []);

  const check = useCallback((raw: string) => {
    const url = raw.trim();
    const mine = ++seq.current;
    clearTimeout(timer.current);
    if (!url) {
      setState({ status: 'idle' });
      return;
    }
    setState({ status: 'wait' });
    timer.current = setTimeout(async () => {
      const out = await driveCheck(url);
      if (mine !== seq.current) return;
      if (out.ok) {
        setState({ status: 'ok', url, images: out.images, cats: out.cats });
        return;
      }
      if (out.error === 'auth') onAuthLost();
      setState({ status: 'bad', error: out.error });
    }, CHECK_DEBOUNCE_MS);
  }, []);

  return { state, check, reset };
}
