import { useLayoutEffect, useEffect, useRef, useState } from 'preact/hooks';
import { cls, cssVars } from '../lib/dom.ts';

const rnd = (a: number, b: number) => a + Math.random() * (b - a);

function randomVars() {
  return {
    '--rot': `${rnd(-4, 4).toFixed(1)}deg`,
    '--dx': `${rnd(6, 16).toFixed(0)}px`,
    '--dy': `${rnd(6, 16).toFixed(0)}px`,
    '--dur': `${rnd(3, 5.5).toFixed(1)}s`,
    '--delay': `${rnd(-3, 0).toFixed(1)}s`,
  };
}

interface ChipProps {
  name: string;
  devs: number;
  online: boolean;
  fixed: boolean;
  register: (name: string, el: HTMLElement | null) => void;
}

export function Chip({ name, devs, online, fixed, register }: ChipProps) {
  const [vars] = useState(randomVars);
  const [fresh, setFresh] = useState(true);
  const el = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const t = setTimeout(() => setFresh(false), 1300);
    return () => clearTimeout(t);
  }, []);

  useLayoutEffect(() => {
    register(name, el.current);
    return () => register(name, null);
  }, [name]);

  return (
    <div ref={el} class={cls('chip', fresh && 'new', fixed && devs === 0 && 'idle', !online && 'off')}>
      <div class="pop">
        <span class="float" style={cssVars(vars)}>
          {name}
          {devs >= 2 && <i class="dv">📱{devs}</i>}
        </span>
      </div>
    </div>
  );
}
