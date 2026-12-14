import { useEffect, useState } from 'preact/hooks';
import { cls } from '../lib/dom.ts';
import { DriveResult } from './DriveResult.tsx';
import { useDriveCheck } from './drive.ts';
import { clamp, isFixed, MAXDEV_CAP, TEAMS_CAP, type Cfg } from './config.ts';
import type { Kind } from '../lib/types.ts';
import { DRV_ERR } from './drive.ts';

interface CreateRoomProps {
  cfg: Cfg;
  patch: (p: Partial<Cfg>) => void;
  onCreate: () => Promise<string | null>;
  onAuthLost: () => void;
}

const KINDS: { kind: Kind; icon: string; label: string }[] = [
  { kind: 'team', icon: '👥', label: 'แข่งเป็นทีม' },
  { kind: 'solo', icon: '🙋', label: 'แข่งเดี่ยว' },
];

export function CreateRoom({ cfg, patch, onCreate, onAuthLost }: CreateRoomProps) {
  const { state, check } = useDriveCheck(onAuthLost);
  const [creating, setCreating] = useState(false);
  const [failure, setFailure] = useState('');
  const solo = cfg.kind === 'solo';
  const fixed = isFixed(cfg);
  const shown = state.status === 'idle' && cfg.drive ? { status: 'ok' as const, url: cfg.drive.url, images: cfg.drive.images, cats: cfg.drive.cats } : state;

  useEffect(() => {
    if (state.status === 'ok') patch({ drive: { url: state.url, images: state.images, cats: state.cats } });
  }, [state]);

  async function create() {
    if (!cfg.drive) return;
    setCreating(true);
    setFailure('');
    const error = await onCreate();
    if (error) {
      setCreating(false);
      setFailure(DRV_ERR[error] || 'สร้างห้องไม่ได้ในตอนนี้ ลองอีกครั้ง');
    }
  }

  return (
    <div class="center">
      <div class="hero">
        <div class="logo">Obs Quiz</div>
        <div class="tag">ผู้จัดเกม</div>
        <div class="card">
          <h2>สร้างห้องใหม่</h2>
          <p>สร้างห้องเพื่อรับลิงก์ของหน้า <b>Preview</b> (จอใหญ่สำหรับโปรเจกเตอร์/ทีวี) ผู้เล่นจะสแกน QR ที่ขึ้นบนจอนั้นเพื่อเข้าร่วม</p>
          <div class="fld">
            <label for="drv">📁 ลิงก์โฟลเดอร์รูปโจทย์ (Google Drive)</label>
            <input
              id="drv"
              class="drvinp"
              type="url"
              inputMode="url"
              autocomplete="off"
              spellcheck={false}
              placeholder="วางลิงก์โฟลเดอร์ เช่น https://drive.google.com/drive/folders/…"
              defaultValue={cfg.drive ? cfg.drive.url : ''}
              onInput={(e) => {
                patch({ drive: null });
                setFailure('');
                check(e.currentTarget.value);
              }}
            />
            <DriveResult state={shown} />
            <small>โฟลเดอร์ต้องเปิดแชร์แบบ "ใครมีลิงก์ก็ดูได้" · ชื่อไฟล์ = เฉลย · ชื่อโฟลเดอร์ย่อย = หมวด</small>
          </div>
          <div class="kinds" role="radiogroup" aria-label="รูปแบบการแข่ง">
            {KINDS.map((k) => (
              <button key={k.kind} type="button" class={cls('kind', cfg.kind === k.kind && 'on')} role="radio" aria-checked={cfg.kind === k.kind} onClick={() => patch({ kind: k.kind })}>
                <span class="ki" aria-hidden="true">{k.icon}</span>
                <b>{k.label}</b>
              </button>
            ))}
          </div>
          <label class="opt" style={{ display: solo ? 'none' : '' }}>
            <input type="checkbox" checked={cfg.custom} onChange={(e) => patch({ custom: e.currentTarget.checked })} />
            <span class="sw"></span>
            <span>ให้ตั้งชื่อทีมเอง</span>
          </label>
          <label class="opt">
            <input type="checkbox" checked={cfg.late} onChange={(e) => patch({ late: e.currentTarget.checked })} />
            <span class="sw"></span>
            <span>ให้ผู้เล่นเข้าร่วมระหว่างเกมได้</span>
          </label>
          <div class="opt stp" style={{ display: fixed ? '' : 'none' }}>
            <span>จำนวนทีมเริ่มต้น</span>
            <button type="button" class="stb" aria-label="ลดจำนวนทีม" onClick={() => patch({ tn: clamp(cfg.tn - 1, 1, TEAMS_CAP) })}>−</button>
            <b>{cfg.tn}</b>
            <button type="button" class="stb" aria-label="เพิ่มจำนวนทีม" onClick={() => patch({ tn: clamp(cfg.tn + 1, 1, TEAMS_CAP) })}>＋</button>
          </div>
          <div class="opt stp" style={{ display: solo ? 'none' : '' }}>
            <span>จำนวนเครื่องสูงสุดต่อทีม</span>
            <button type="button" class="stb" aria-label="ลดจำนวนเครื่องต่อทีม" onClick={() => patch({ maxDev: clamp(cfg.maxDev - 1, 0, MAXDEV_CAP) })}>−</button>
            <b>{cfg.maxDev ? String(cfg.maxDev) : 'ไม่จำกัด'}</b>
            <button type="button" class="stb" aria-label="เพิ่มจำนวนเครื่องต่อทีม" onClick={() => patch({ maxDev: clamp(cfg.maxDev + 1, 0, MAXDEV_CAP) })}>＋</button>
          </div>
          <button class="start" disabled={!cfg.drive || creating} onClick={create}>{creating ? '⏳ กำลังสร้างห้อง…' : '＋ สร้างห้อง'}</button>
          <div class="msg" hidden={!!cfg.drive && !failure}>
            <small>{failure ? '⚠ ' + failure : 'วางลิงก์โฟลเดอร์รูปโจทย์ก่อน จึงจะสร้างห้องได้'}</small>
          </div>
        </div>
      </div>
    </div>
  );
}
