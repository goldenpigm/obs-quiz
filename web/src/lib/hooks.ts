import { useCallback, useEffect, useRef, useState } from 'preact/hooks';
import { openNet, type Net } from './net.ts';
import type { Role, ServerMsg } from './types.ts';

export function useNow(ms: number): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(id);
  }, [ms]);
  return now;
}

export function useLatest<T>(value: T) {
  const ref = useRef(value);
  ref.current = value;
  return ref;
}

export function useConfirm(run: () => void, ms = 3000): [boolean, () => void] {
  const [armed, setArmed] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const latest = useLatest(run);
  useEffect(() => () => clearTimeout(timer.current), []);
  const click = useCallback(() => {
    clearTimeout(timer.current);
    if (armed) {
      setArmed(false);
      latest.current();
      return;
    }
    setArmed(true);
    timer.current = setTimeout(() => setArmed(false), ms);
  }, [armed, ms]);
  return [armed, click];
}

export interface NetHandlers {
  onMessage?: (m: ServerMsg) => void;
  onStatus?: (up: boolean) => void;
}

export interface NetHandle {
  up: boolean;
  post: (m: Record<string, unknown>) => boolean;
  close: () => void;
}

export function useNet(room: string, role: Role, handlers: NetHandlers, dev?: string, key?: string): NetHandle {
  const [up, setUp] = useState(false);
  const netRef = useRef<Net | null>(null);
  const latest = useLatest(handlers);

  useEffect(() => {
    if (!room) return;
    const net = openNet({ room, role, dev, key });
    netRef.current = net;
    net.onmessage = (m) => latest.current.onMessage?.(m);
    net.onstatus = (value) => {
      setUp(value);
      latest.current.onStatus?.(value);
    };
    return () => {
      net.onmessage = null;
      net.onstatus = null;
      net.close();
      netRef.current = null;
    };
  }, [room, role, dev, key]);

  const post = useCallback((m: Record<string, unknown>) => netRef.current?.postMessage(m) ?? false, []);
  const close = useCallback(() => netRef.current?.close(), []);
  return { up, post, close };
}
