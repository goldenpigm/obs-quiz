const RETRY_EVENTS = ['pointerdown', 'keydown'] as const;

let sentinel: WakeLockSentinel | null = null;
let pending = false;

async function acquire() {
  if (pending || sentinel || document.visibilityState !== 'visible') return;
  pending = true;
  try {
    const lock = await navigator.wakeLock.request('screen');
    sentinel = lock;
    lock.addEventListener('release', () => {
      if (sentinel === lock) sentinel = null;
    });
  } catch {
    sentinel = null;
  } finally {
    pending = false;
  }
}

export function keepScreenOn() {
  if (!('wakeLock' in navigator)) return;
  void acquire();
  document.addEventListener('visibilitychange', () => void acquire());
  RETRY_EVENTS.forEach((ev) => addEventListener(ev, () => void acquire(), { passive: true }));
  addEventListener('pageshow', () => void acquire());
}
