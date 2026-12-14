import type { Role, RoomState, ServerMsg } from './types.ts';

const PING_MS = 1500;
const STALE_MS = 5000;

const isFixture = (id: string) => /^fx\d+_testimg$/.test(id);
export const thumb = (id: string) => (isFixture(id) ? `/fx/${id}.svg` : `https://drive.google.com/thumbnail?id=${id}&sz=w1200`);

function convert(m: RoomState): RoomState {
  const at = Date.now();
  m.at = at;
  if (m.screen === 'game') {
    m.deadline = at + (m.deadlineIn || 0);
    m.countAt = at + (m.countIn || 0);
    m.teams.forEach((t) => { t.coolUntil = at + (t.coolIn || 0); });
    m.img = m.imgId ? thumb(m.imgId) : undefined;
  }
  return m;
}

export interface Net {
  up: boolean;
  onmessage: ((m: ServerMsg) => void) | null;
  onstatus: ((up: boolean) => void) | null;
  postMessage: (m: Record<string, unknown>) => boolean;
  close: () => void;
}

export interface NetOptions {
  room: string;
  role: Role;
  dev?: string;
  key?: string;
}

export function openNet({ room, role, dev = '', key = '' }: NetOptions): Net {
  const c: Net = { up: false, onmessage: null, onstatus: null, postMessage, close };
  let ws: WebSocket | null = null;
  let closed = false;
  let tries = 0;
  let lastRx = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const emit = (m: ServerMsg) => c.onmessage?.(m);
  const setUp = (up: boolean) => {
    if (c.up !== up) {
      c.up = up;
      c.onstatus?.(up);
    }
  };

  function connect() {
    if (closed) return;
    const url = `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws/${room}?role=${role}&dev=${encodeURIComponent(dev)}${key ? '&k=' + encodeURIComponent(key) : ''}`;
    let opened = false;
    const sock = new WebSocket(url);
    ws = sock;
    sock.onopen = () => {
      opened = true;
      tries = 0;
      lastRx = Date.now();
      setUp(true);
    };
    sock.onmessage = (e) => {
      lastRx = Date.now();
      if (e.data === 'pong') return;
      let m: ServerMsg;
      try { m = JSON.parse(e.data); } catch { return; }
      if (m.t === 'roomfull' || m.t === 'denied') closed = true;
      emit(m.t === 'state' ? convert(m) : m);
    };
    sock.onclose = async () => {
      setUp(false);
      if (closed) return;
      if (!opened) await probe();
      if (closed) return;
      timer = setTimeout(connect, Math.min(5000, 800 + tries++ * 700));
    };
    sock.onerror = () => {};
  }

  async function probe() {
    try {
      const r = await fetch(`/api/rooms/${room}`, { cache: 'no-store' });
      if (r.status === 404) {
        closed = true;
        emit({ t: 'cmd', cmd: 'closeRoom' });
        return;
      }
      if (role === 'admin') {
        const s = await (await fetch('/api/session', { cache: 'no-store' })).json();
        if (!s.ok) {
          closed = true;
          emit({ t: 'auth' });
        }
      }
    } catch { }
  }

  function postMessage(m: Record<string, unknown>) {
    if (m.t === 'hello' || m.t === 'ping') return false;
    if (!ws || ws.readyState !== 1) return false;
    ws.send(JSON.stringify(m));
    return true;
  }

  function onVisible() {
    if (!document.hidden && ws && ws.readyState === 1 && Date.now() - lastRx > STALE_MS) {
      try { ws.close(); } catch { }
    }
  }

  const ping = setInterval(() => {
    if (!ws || ws.readyState !== 1) return;
    if (Date.now() - lastRx > STALE_MS) {
      try { ws.close(); } catch { }
      return;
    }
    ws.send('ping');
  }, PING_MS);
  document.addEventListener('visibilitychange', onVisible);

  function close() {
    closed = true;
    clearTimeout(timer);
    clearInterval(ping);
    document.removeEventListener('visibilitychange', onVisible);
    try { ws?.close(); } catch { }
  }

  connect();
  return c;
}
