import type { ArenaEvent, Shown } from '../../sim/arena/world';

/* Every sound is made here from waves and noise, so there are no sound files and nobody else's recordings.
   Browsers keep a page silent until the first click or key press, so wake() is called then. */

export interface Sound {
  wake(): void;
  mute(on: boolean): void;
  /** 0 to 1. */
  volume(v: number): void;
  /** Motors, wheels and launcher follow the robot. `quiet` is for a paused game. */
  follow(r: Shown['robots'][number], speed: number, quiet: boolean): void;
  happened(e: ArenaEvent): void;
  play(name: 'count' | 'go' | 'end' | 'medal' | 'gate' | 'last' | 'power' | 'took' | 'crash' | 'smash'): void;
  destroy(): void;
}

export function createSound(muted: boolean, loud: number): Sound {
  let ctx: AudioContext | null = null;
  let out: GainNode, noise: AudioBuffer;
  let quietNow = muted, volume = loud;
  const level = () => (quietNow ? 0 : volume);
  interface Hum { gain: GainNode; tune: (hz: number) => void }
  let motor: Hum, whine: Hum, brush: Hum, crowd: GainNode;

  function build(): void {
    ctx = new AudioContext({ latencyHint: 'interactive' });
    const squash = ctx.createDynamicsCompressor();
    squash.threshold.value = -16; squash.ratio.value = 5;
    out = ctx.createGain();
    out.gain.value = level();
    out.connect(squash).connect(ctx.destination);
    noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;

    const c = ctx;
    const hum = (shapes: [OscillatorType, number, number][], cut: number): Hum => {
      const gain = c.createGain(), low = c.createBiquadFilter();
      gain.gain.value = 0; low.type = 'lowpass'; low.frequency.value = cut;
      low.connect(gain).connect(out);
      const parts = shapes.map(([type, times, loud]) => { const o = c.createOscillator(), g = c.createGain(); o.type = type; g.gain.value = loud; o.connect(g).connect(low); o.start(); return [o, times] as const; });
      return { gain, tune: (hz) => { for (const [o, times] of parts) o.frequency.setTargetAtTime(hz * times, c.currentTime, 0.03); low.frequency.setTargetAtTime(cut * (0.6 + hz / 300), c.currentTime, 0.05); } };
    };
    motor = hum([['sawtooth', 1, 0.5], ['sawtooth', 1.507, 0.32], ['square', 3.02, 0.08]], 700);
    whine = hum([['triangle', 1, 0.6], ['sine', 2.01, 0.3]], 2600);
    brush = hum([['square', 1, 0.2], ['sawtooth', 0.5, 0.3]], 420);
    const loop = c.createBufferSource(), band = c.createBiquadFilter();
    loop.buffer = noise; loop.loop = true;
    band.type = 'bandpass'; band.frequency.value = 620; band.Q.value = 0.5;
    crowd = c.createGain();
    crowd.gain.value = 0.012;
    loop.connect(band).connect(crowd).connect(out);
    loop.start();
  }

  const tone = (hz: number, to: number, s: number, loud: number, type: OscillatorType = 'sine', wait = 0) => {
    if (!ctx) return;
    const t = ctx.currentTime + wait, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(hz, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + s);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(loud, t + 0.006); g.gain.exponentialRampToValueAtTime(0.0001, t + s);
    o.connect(g).connect(out); o.start(t); o.stop(t + s + 0.02);
  };
  const puff = (hz: number, to: number, s: number, loud: number, q = 0.8, wait = 0) => {
    if (!ctx) return;
    const t = ctx.currentTime + wait, n = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    n.buffer = noise;
    f.type = 'bandpass'; f.Q.value = q;
    f.frequency.setValueAtTime(hz, t); f.frequency.exponentialRampToValueAtTime(to, t + s);
    g.gain.setValueAtTime(loud, t); g.gain.exponentialRampToValueAtTime(0.0001, t + s);
    n.connect(f).connect(g).connect(out); n.start(t, Math.random()); n.stop(t + s + 0.02);
  };
  const roar = (loud: number, s: number) => {
    if (!ctx) return;
    const t = ctx.currentTime;
    crowd.gain.cancelScheduledValues(t);
    crowd.gain.setTargetAtTime(loud, t, 0.12);
    crowd.gain.setTargetAtTime(0.012, t + s, 0.7);
  };

  /** The robot's own voice: a note that slides, with a wobble, like a small happy animal. */
  const chirp = (notes: readonly (readonly [from: number, to: number, long: number])[], loudness: number, wait = 0) => {
    if (!ctx) return;
    let t = ctx.currentTime + wait;
    for (const [from, to, long] of notes) {
      const o = ctx.createOscillator(), wob = ctx.createOscillator(), deep = ctx.createGain(), mouth = ctx.createBiquadFilter(), g = ctx.createGain();
      o.type = 'square'; wob.frequency.value = 26; deep.gain.value = from * 0.03;
      o.frequency.setValueAtTime(from, t); o.frequency.exponentialRampToValueAtTime(to, t + long);
      mouth.type = 'bandpass'; mouth.Q.value = 2.2;
      mouth.frequency.setValueAtTime(700, t); mouth.frequency.linearRampToValueAtTime(1900, t + long * 0.6); mouth.frequency.linearRampToValueAtTime(900, t + long);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(loudness, t + 0.02); g.gain.setValueAtTime(loudness, t + long * 0.7); g.gain.exponentialRampToValueAtTime(0.0001, t + long);
      wob.connect(deep).connect(o.frequency); o.connect(mouth).connect(g).connect(out);
      o.start(t); wob.start(t); o.stop(t + long + 0.02); wob.stop(t + long + 0.02);
      t += long * 0.92;
    }
  };
  /** A HIVE full of bees, for a moment. */
  const buzz = (long: number, loudness: number) => {
    if (!ctx) return;
    const t = ctx.currentTime;
    for (let i = 0; i < 5; i++) {
      const o = ctx.createOscillator(), wob = ctx.createOscillator(), deep = ctx.createGain(), g = ctx.createGain();
      o.type = 'sawtooth'; o.frequency.value = 190 + i * 13; wob.frequency.value = 5 + i * 1.7; deep.gain.value = 26;
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(loudness / 5, t + 0.15); g.gain.linearRampToValueAtTime(0.0001, t + long);
      wob.connect(deep).connect(o.frequency); o.connect(g).connect(out);
      o.start(t); wob.start(t); o.stop(t + long); wob.stop(t + long);
    }
  };
  /** Each ball picked up is one step higher, so a full robot ends a tune. */
  let inside = 0;
  const TUNE = [523, 587, 659, 784];

  let hits = 0, hitAt = 0, moaned = 0;
  return {
    wake() { if (!ctx) build(); if (ctx!.state === 'suspended') void ctx!.resume(); },
    mute(on) { quietNow = on; if (ctx) out.gain.setTargetAtTime(level(), ctx.currentTime, 0.02); },
    volume(v) { volume = v; if (ctx) out.gain.setTargetAtTime(level(), ctx.currentTime, 0.02); },
    follow(r, speed, quiet) {
      if (!ctx) return;
      const t = ctx.currentTime, go = Math.min(1, speed / 2.2);
      inside = r.held;
      motor.gain.gain.setTargetAtTime(quiet ? 0 : go * 0.075, t, 0.04);
      motor.tune(52 + go * 190);
      const spin = Math.min(1, r.flywheel / 2800);
      whine.gain.gain.setTargetAtTime(quiet || r.held === 0 ? 0 : spin * 0.011, t, 0.1);
      whine.tune(180 + spin * 520);
      brush.gain.gain.setTargetAtTime(quiet ? 0 : Math.abs(r.intake) * 0.012, t, 0.06);
      brush.tune(74);
    },
    happened(e) {
      if (!ctx) return;
      const mine = e.by === 0 || e.who === undefined ? 1 : e.kind === 'tip' && e.who === 'red' ? 1 : 0.3;
      if (e.kind === 'pickup') { const hz = e.by === 0 ? TUNE[Math.min(3, inside)]! : 300; tone(hz, hz * 1.01, 0.14, 0.17 * mine, 'triangle'); puff(900, 2400, 0.07, 0.12 * mine); if (e.by === 0 && inside >= 3) chirp([[640, 980, 0.1], [980, 1300, 0.12]], 0.1, 0.12); }
      else if (e.kind === 'spit') tone(500, 220, 0.12, 0.1 * mine, 'triangle');
      else if (e.kind === 'launch') { tone(210, 70, 0.16, 0.42 * mine, 'triangle'); puff(2400, 500, 0.2, 0.3 * mine); }
      else if (e.kind === 'in') { tone(784, 790, 0.22, 0.2 * mine, 'triangle'); tone(1175, 1180, 0.32, 0.16 * mine, 'triangle', 0.07); }
      else if (e.kind === 'miss') tone(196, 130, 0.22, 0.13 * mine, 'triangle');
      else if (e.kind === 'tip') {
        tone(110, 46, 0.9, 0.6 * mine, 'sine'); puff(300, 1800, 0.7, 0.3 * mine);
        [523, 659, 784, 1047].forEach((hz, i) => tone(hz, hz * 1.005, 0.5, 0.17 * mine, 'triangle', 0.25 + i * 0.09));
        buzz(1.5, 0.16 * mine);
        if (e.who === 'red') chirp([[520, 900, 0.14], [880, 1420, 0.2], [1300, 760, 0.3]], 0.13, 0.55);
        roar(0.16 * mine, 1.6);
      } else if (e.kind === 'bump') { tone(90, 42, 0.16, 0.45 * (e.force ?? 0.3) * mine, 'sine'); puff(500, 160, 0.12, 0.3 * (e.force ?? 0.3) * mine); if (e.by === 0 && (e.force ?? 0) > 0.5 && ctx.currentTime - moaned > 2.5) { moaned = ctx.currentTime; chirp([[620, 330, 0.2]], 0.1, 0.08); } }
      else if (e.kind === 'hit') {
        // A pile of balls landing makes a rattle and not a roar.
        const t = ctx.currentTime;
        if (t - hitAt > 0.1) { hits = 0; hitAt = t; }
        if (++hits <= 3) { const f = e.force ?? 0.3; tone(420 + Math.random() * 260, 180, 0.05, 0.1 * f, 'triangle'); puff(1800, 700, 0.04, 0.14 * f, 1.4); }
      }
    },
    play(name) {
      if (name === 'count') tone(440, 440, 0.16, 0.22, 'square');
      else if (name === 'last') tone(660, 660, 0.09, 0.12, 'square');
      else if (name === 'go') { tone(880, 880, 0.5, 0.24, 'square'); roar(0.09, 0.8); }
      else if (name === 'gate') { tone(660, 990, 0.12, 0.2, 'triangle'); tone(1320, 1320, 0.16, 0.12, 'triangle', 0.06); }
      else if (name === 'power') chirp([[520, 780, 0.12], [780, 1040, 0.16]], 0.12, 0);
      else if (name === 'took') [523, 784, 1047].forEach((hz, i) => tone(hz, hz * 1.01, 0.18, 0.18, 'triangle', i * 0.06));
      else if (name === 'crash') { tone(120, 45, 0.28, 0.6, 'sine'); puff(900, 180, 0.22, 0.4); }
      else if (name === 'smash') { tone(150, 32, 0.6, 0.85, 'sine'); puff(1600, 140, 0.45, 0.6); roar(0.16, 1.2); chirp([[900, 240, 0.35]], 0.14, 0.12); }
      else if (name === 'end') { tone(233, 220, 1.1, 0.24, 'sawtooth'); tone(155, 147, 1.1, 0.2, 'sawtooth'); roar(0.12, 1.5); }
      else [659, 784, 988, 1319].forEach((hz, i) => tone(hz, hz, 0.4, 0.2, 'triangle', i * 0.1));
    },
    destroy() { void ctx?.close(); ctx = null; },
  };
}
