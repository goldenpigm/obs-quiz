import { useEffect, useRef, useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';

async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const area = document.createElement('textarea');
    area.value = text;
    document.body.appendChild(area);
    area.select();
    document.execCommand('copy');
    area.remove();
  }
}

interface CopyButtonProps {
  text: string;
  class?: string;
  id?: string;
  children: ComponentChildren;
}

export function CopyButton({ text, children, ...rest }: CopyButtonProps) {
  const [done, setDone] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  return (
    <button
      type="button"
      class={rest.class ?? 'ghost'}
      id={rest.id}
      onClick={async () => {
        await copyText(text);
        setDone(true);
        clearTimeout(timer.current);
        timer.current = setTimeout(() => setDone(false), 1400);
      }}
    >
      {done ? '✔ คัดลอกแล้ว' : children}
    </button>
  );
}
