type Wave = OscillatorType;

let ctx: AudioContext | null | false = null;
let enabled = true;

function audio(): AudioContext | null {
  if (ctx === null) {
    try {
      const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      ctx = new Ctor();
    } catch {
      ctx = false;
    }
  }
  return ctx || null;
}

export const audioReady = () => !!ctx && ctx.state === 'running';
export const setSoundEnabled = (on: boolean) => { enabled = on; };

function note(f: number, t0: number, dur: number, type: Wave, vol: number, f2?: number) {
  const c = ctx as AudioContext;
  const now = c.currentTime;
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f, now + t0);
  if (f2) o.frequency.exponentialRampToValueAtTime(f2, now + t0 + dur);
  g.gain.setValueAtTime(0.0001, now + t0);
  g.gain.exponentialRampToValueAtTime(vol, now + t0 + 0.015);
  g.gain.exponentialRampToValueAtTime(0.0001, now + t0 + dur);
  o.connect(g);
  g.connect(c.destination);
  o.start(now + t0);
  o.stop(now + t0 + dur + 0.05);
}

const SFX = {
  tick: () => note(900, 0, .08, 'square', .06),
  count: () => note(520, 0, .18, 'triangle', .16),
  go: () => { note(784, 0, .12, 'triangle', .18); note(1175, .11, .32, 'triangle', .2); },
  pop: () => note(660, 0, .1, 'sine', .1, 990),
  buzz: () => { note(988, 0, .1, 'square', .1); note(1319, .09, .22, 'square', .1); },
  correct: () => [523, 659, 784, 1047].forEach((f, i) => note(f, i * .1, .24, 'triangle', .18)),
  wrong: () => note(220, 0, .4, 'sawtooth', .13, 140),
  timeup: () => { note(300, 0, .18, 'sawtooth', .13); note(300, .24, .18, 'sawtooth', .13); note(240, .48, .4, 'sawtooth', .13); },
  join: () => { note(600, 0, .08, 'sine', .12); note(900, .08, .14, 'sine', .12); },
  win: () => [523, 659, 784, 1047, 784, 1047, 1319].forEach((f, i) => note(f, i * .13, .3, 'triangle', .18)),
};

export type SfxName = keyof typeof SFX;

export function play(name: SfxName) {
  if (enabled && audioReady()) {
    try { SFX[name](); } catch { }
  }
}

export function unlockAudio() {
  const c = audio();
  if (c && c.state !== 'running') c.resume().then(() => {}, () => {});
}
