import type { CSSProperties } from 'preact';

export type ClassPart = string | false | null | undefined;

export const cls = (...parts: ClassPart[]) => parts.filter(Boolean).join(' ');

export function restartAnimation(el: HTMLElement | null | undefined, name: string) {
  if (!el) return;
  el.classList.remove(name);
  void el.offsetWidth;
  el.classList.add(name);
}

export const randomId = () => Math.random().toString(36).slice(2);

export function roomFromPath(prefix: string, length?: string): string {
  const re = new RegExp(`^/${prefix}/([A-Za-z0-9]${length ?? '+'})`);
  return ((re.exec(location.pathname) || [])[1] || '').toUpperCase();
}

export const previewKey = () => new URLSearchParams(location.search).get('k') ?? '';
export const keyQuery = (key: string) => (key ? '?k=' + encodeURIComponent(key) : '');

export const cssVars = (vars: Record<string, string | number>) => vars as unknown as CSSProperties;
