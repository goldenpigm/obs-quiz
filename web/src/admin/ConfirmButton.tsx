import type { ComponentChildren } from 'preact';
import { cls } from '../lib/dom.ts';
import { useConfirm } from '../lib/hooks.ts';

interface ConfirmButtonProps {
  class: string;
  armedClass?: string;
  armed?: ComponentChildren;
  id?: string;
  title?: string;
  ms?: number;
  onConfirm: () => void;
  children: ComponentChildren;
}

export function ConfirmButton({ class: base, armedClass = 'sure', armed: ask, id, title, ms, onConfirm, children }: ConfirmButtonProps) {
  const [armed, click] = useConfirm(onConfirm, ms);
  return (
    <button type="button" id={id} title={title} class={cls(base, armed && armedClass)} onClick={click}>
      {armed ? ask : children}
    </button>
  );
}
