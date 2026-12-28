/* The sound of Showdown: its music and every hit. All of it is made here from waves and noise, by us, so there are no
   sound files and nobody else's recordings. The tune is ours too: a bass line in A minor that gets busier as the round does.

   `make` gives another kind of audio, and `now` another clock. The film of the game uses both. */

export type Heat = 'off' | 'menu' | 'play' | 'last' | 'over' | 'win';
export type Sfx = 'join' | 'move' | 'ok' | 'count' | 'go' | 'pick' | 'gold' | 'steal' | 'boost' | 'wind' | 'ready' | 'fire' | 'perfect' | 'mega' | 'cant' | 'in' | 'miss' | 'blocked' | 'hit' | 'clash' | 'wall' | 'guard' | 'thud' | 'bump' | 'tipping' | 'tip' | 'last' | 'soon' | 'power' | 'took' | 'magnet' | 'shield' | 'freeze' | 'overtime' | 'round' | 'match' | 'comeback' | 'replay' | 'drop';
export interface PartySound {
  wake(): void;
  set(muted: boolean, volume: number): void;
  /** `side` is -1 left to 1 right. `much` is how strong it is, 0 to 1. */
  play(name: Sfx, side?: number, much?: number): void;
  music(h: Heat): void;
  /** Call every picture: it plays the next notes. `slow` is part of full speed. */
  tick(slow?: number): void;
  destroy(): void;
}

const BPM = 128, STEP = 60 / BPM / 4;
const hz = (n: number) => 440 * 2 ** ((n - 69) / 12);
/** Four bars: the note each is built on, and the chord over it. */
const BARS = [[45, [57, 60, 64]], [41, [57, 60, 65]], [43, [59, 62, 67]], [40, [56, 59, 64]]] as const;
const BASS = [0, -1, 0, 12, -1, 0, -1, 10, 0, -1, 12, -1, 0, 7, -1, 10], RIFF = [12, -1, 7, -1, 10, -1, 7, 3, 5, -1, 3, -1, 0, -1, 3, 5];

export function createPartySound(muted: boolean, loud: number, make?: () => BaseAudioContext, now?: () => number): PartySound {
  let c: BaseAudioContext | null = null, out: GainNode, fx: GainNode, tune: GainNode, dull: BiquadFilterNode, room: GainNode, noise: AudioBuffer;
  let quiet = muted, volume = loud, heat: Heat = 'off', step = 0, next = 0;
  const time = () => (now ? now() : c!.currentTime);
  const gain = (v: number, to: AudioNode) => { const g = c!.createGain(); g.gain.value = v; g.connect(to); return g; };

  function build(): void {
    c = make ? make() : new AudioContext({ latencyHint: 'interactive' });
    const squash = c.createDynamicsCompressor(); squash.threshold.value = -12; squash.ratio.value = 5; squash.attack.value = 0.002; squash.release.value = 0.16; 
    // The squeeze makes everything louder, so this brings the loudest crash back under what a speaker can play.
    squash.connect(gain(0.55, c.destination));
    out = gain(quiet ? 0 : volume, squash); fx = gain(1, out);
    dull = c.createBiquadFilter(); dull.type = 'lowpass'; dull.frequency.value = 9000; dull.connect(out); tune = gain(0.5, dull);
    noise = c.createBuffer(1, c.sampleRate, c.sampleRate);
    const d = noise.getChannelData(0); let seed = 7; for (let i = 0; i < d.length; i++) { seed = (seed * 16807) % 2147483647; d[i] = (seed / 2147483647) * 2 - 1; }
    const tail = c.createBuffer(2, Math.round(c.sampleRate * 1.3), c.sampleRate);
    for (let ch = 0; ch < 2; ch++) { const r = tail.getChannelData(ch); for (let i = 0; i < r.length; i++) { seed = (seed * 16807) % 2147483647; r[i] = ((seed / 2147483647) * 2 - 1) * Math.exp((-i / c.sampleRate) * 5); } }
    const hall = c.createConvolver(); hall.buffer = tail; hall.connect(out); room = gain(0.16, hall);
    next = time() + 0.05;
  }

  /** One note that slides from `from` to `to`. */
  function tone(from: number, to: number, s: number, v: number, type: OscillatorType = 'sine', wait = 0, into: AudioNode = fx, attack = 0.004): void {
    const t = time() + wait, o = c!.createOscillator(), g = c!.createGain();
    o.type = type; o.frequency.setValueAtTime(from, t); if (to !== from) o.frequency.exponentialRampToValueAtTime(Math.max(18, to), t + s);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(0.0002, v), t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + s);
    o.connect(g).connect(into); o.start(t); o.stop(t + s + 0.03);
  }
  function hiss(from: number, to: number, s: number, v: number, q = 0.8, wait = 0, into: AudioNode = fx, type: BiquadFilterType = 'bandpass'): void {
    const t = time() + wait, n = c!.createBufferSource(), f = c!.createBiquadFilter(), g = c!.createGain();
    n.buffer = noise; n.loop = true; f.type = type; f.Q.value = q; f.frequency.setValueAtTime(from, t); f.frequency.exponentialRampToValueAtTime(to, t + s);
    g.gain.setValueAtTime(Math.max(0.0002, v), t); g.gain.exponentialRampToValueAtTime(0.0001, t + s);
    n.connect(f).connect(g).connect(into); n.start(t, (step * 0.137) % 0.9); n.stop(t + s + 0.03);
  }
  const chord = (notes: readonly number[], s: number, v: number, gapS = 0, type: OscillatorType = 'triangle', to: AudioNode = fx) => notes.forEach((n, i) => { tone(hz(n), hz(n), s, v, type, i * gapS, to); tone(hz(n) * 1.005, hz(n) * 1.005, s, v * 0.6, 'sawtooth', i * gapS, to); });

  type Say = (at: AudioNode, m: number) => void;
  const SOUNDS: Record<Sfx, Say> = {
    join: (a) => { tone(392, 392, 0.1, 0.25, 'square', 0, a); tone(784, 784, 0.24, 0.25, 'square', 0.09, a); },
    move: (a) => { tone(660, 700, 0.05, 0.16, 'square', 0, a); },
    ok: (a) => { [523, 659, 1047].forEach((f, i) => tone(f, f, 0.14, 0.2, 'square', i * 0.06, a)); },
    count: (a) => { tone(440, 440, 0.16, 0.4, 'square', 0, a); tone(110, 80, 0.2, 0.5, 'sine', 0, a); },
    go: (a) => { chord([69, 73, 76, 81], 0.55, 0.13, 0, 'square', a); hiss(600, 5000, 0.4, 0.3, 0.6, 0, a); },
    pick: (a, m) => { tone(420 + m * 420, 640 + m * 640, 0.08, 0.34, 'triangle', 0, a); hiss(1800, 900, 0.04, 0.14, 1, 0, a); },
    gold: (a) => { [76, 81, 85, 88].forEach((n, i) => tone(hz(n), hz(n), 0.4, 0.16, 'triangle', i * 0.05, a)); },
    steal: (a) => { tone(500, 900, 0.09, 0.3, 'square', 0, a); tone(750, 1500, 0.13, 0.3, 'square', 0.09, a); },
    boost: (a) => { hiss(300, 2600, 0.28, 0.5, 0.7, 0, a); tone(120, 330, 0.22, 0.28, 'sawtooth', 0, a); },
    wind: (a) => { tone(70, 150, 0.2, 0.5, 'sawtooth', 0, a); hiss(200, 700, 0.2, 0.3, 1, 0, a); },
    ready: (a) => { tone(1568, 1568, 0.07, 0.16, 'sine', 0, a); },
    fire: (a) => { tone(260, 90, 0.11, 0.42, 'triangle', 0, a); hiss(1900, 500, 0.1, 0.34, 0.6, 0, a); },
    perfect: (a) => { hiss(900, 6500, 0.32, 0.4, 0.8, 0, a); [81, 85, 88, 93].forEach((n, i) => tone(hz(n), hz(n), 0.35, 0.17, 'triangle', i * 0.035, a)); tone(180, 60, 0.2, 0.5, 'sine', 0, a); },
    mega: (a) => { tone(110, 38, 0.5, 0.8, 'sawtooth', 0, a); hiss(500, 90, 0.4, 0.5, 0.5, 0, a); },
    cant: (a) => { tone(210, 196, 0.09, 0.22, 'square', 0, a); tone(165, 156, 0.13, 0.22, 'square', 0.1, a); },
    in: (a, m) => { const f = hz(64 + Math.round(m * 7) * 2 - (Math.round(m * 7) > 2 ? 1 : 0)); tone(f, f, 0.22, 0.34, 'triangle', 0, a); tone(f * 2.76, f * 2.7, 0.09, 0.12, 'sine', 0, a); hiss(1200, 700, 0.05, 0.25, 1, 0, a); },
    miss: (a) => { tone(310, 240, 0.12, 0.2, 'triangle', 0, a); hiss(700, 300, 0.09, 0.2, 1, 0, a); },
    blocked: (a) => { for (const f of [523, 787, 1244]) tone(f, f * 0.98, 0.3, 0.2, 'square', 0, a); hiss(3200, 900, 0.14, 0.5, 0.7, 0, a); tone(150, 60, 0.16, 0.6, 'sine', 0, a); },
    hit: (a, m) => { tone(190, 34, 0.32, 0.7 + m * 0.4, 'sine', 0, a); hiss(2600, 160, 0.26, 0.5 + m * 0.4, 0.5, 0, a); tone(90, 40, 0.2, 0.4 * m, 'sawtooth', 0, a); for (let i = 0; i < 3; i++) tone(700 + i * 230, 420, 0.05, 0.12, 'triangle', 0.05 + i * 0.04, a); },
    clash: (a) => { for (const f of [330, 494, 740, 1110]) tone(f, f * 0.96, 0.35, 0.18, 'sawtooth', 0, a); hiss(4000, 600, 0.25, 0.6, 0.6, 0, a); },
    wall: (a) => { tone(120, 28, 0.45, 1, 'sine', 0, a); hiss(1400, 80, 0.4, 0.8, 0.4, 0, a); for (let i = 0; i < 8; i++) tone(900 - i * 40, 700 - i * 40, 0.07, 0.1, 'triangle', 0.15 + i * 0.1, a); },
    guard: (a) => { tone(880, 1760, 0.2, 0.25, 'triangle', 0, a); tone(1320, 1330, 0.4, 0.2, 'sine', 0, a); tone(100, 60, 0.15, 0.5, 'sine', 0, a); },
    thud: (a, m) => { tone(110, 50, 0.1, 0.42 * m, 'sine', 0, a); hiss(700, 300, 0.05, 0.22 * m, 0.8, 0, a); },
    bump: (a) => { for (const f of [147, 220, 311, 466]) tone(f, f * 0.99, 0.7, 0.2, 'triangle', 0, a); hiss(900, 200, 0.12, 0.6, 0.6, 0, a); },
    tipping: (a) => { for (let i = 0; i < 9; i++) tone(180 + i * 26, 160 + i * 24, 0.08, 0.16, 'sawtooth', i * 0.07, a); hiss(200, 1400, 0.7, 0.3, 0.8, 0, a); },
    tip: (a) => { tone(150, 24, 1.1, 1.3, 'sine', 0, a); tone(76, 30, 0.7, 0.7, 'sawtooth', 0, a); hiss(3800, 90, 0.9, 1, 0.35, 0, a); hiss(6000, 1600, 0.5, 0.4, 0.8, 0.05, a); for (let i = 0; i < 12; i++) tone(620 + ((i * 197) % 700), 420, 0.06, 0.15, 'triangle', 0.14 + i * 0.055, a); chord([57, 64, 69, 73], 1, 0.1, 0, 'sawtooth', a); },
    last: (a) => { [57, 60, 64, 69].forEach((n, i) => tone(hz(n), hz(n), 0.3, 0.22, 'sawtooth', i * 0.09, a)); },
    soon: (a, m) => { tone(520 + m * 260, 520 + m * 260, 0.13, 0.26, 'sine', 0, a); tone(1040 + m * 520, 1040 + m * 520, 0.1, 0.12, 'sine', 0, a); },
    power: (a) => { hiss(5000, 500, 0.3, 0.35, 0.8, 0, a); tone(130, 60, 0.2, 0.5, 'sine', 0.05, a); chord([76, 80, 83], 0.4, 0.09, 0.03, 'triangle', a); },
    took: (a) => { [72, 76, 79, 84, 88].forEach((n, i) => tone(hz(n), hz(n), 0.13, 0.24, 'square', i * 0.045, a)); },
    magnet: (a) => { for (let i = 0; i < 4; i++) tone(180, 560, 0.16, 0.24, 'sine', i * 0.13, a); },
    shield: (a) => { tone(330, 660, 0.35, 0.28, 'triangle', 0, a); tone(495, 990, 0.45, 0.2, 'sine', 0.05, a); },
    freeze: (a) => { [96, 93, 91, 88, 84].forEach((n, i) => tone(hz(n), hz(n) * 0.97, 0.3, 0.16, 'sine', i * 0.05, a)); hiss(8000, 2500, 0.6, 0.28, 1.4, 0, a); },
    overtime: (a) => { for (let i = 0; i < 3; i++) { tone(392, 587, 0.3, 0.3, 'sawtooth', i * 0.34, a); tone(98, 98, 0.3, 0.4, 'square', i * 0.34, a); } },
    round: (a) => { [[57, 64, 69], [60, 67, 72], [62, 69, 74], [64, 71, 76]].forEach((all, i) => { for (const n of all) tone(hz(n), hz(n), i === 3 ? 0.9 : 0.15, 0.16, 'square', i * 0.14, a); }); },
    match: (a) => { const n = [69, 69, 69, 72, 74, 72, 74, 76]; n.forEach((x, i) => { const w = [0, 0.13, 0.26, 0.39, 0.59, 0.79, 0.92, 1.05][i]!; tone(hz(x), hz(x), i === 7 ? 1.1 : 0.16, 0.24, 'square', w, a); tone(hz(x - 5), hz(x - 5), i === 7 ? 1.1 : 0.16, 0.14, 'sawtooth', w, a); tone(hz(x - 24), hz(x - 24), 0.2, 0.3, 'triangle', w, a); }); },
    comeback: (a) => { [60, 64, 67, 72, 76, 79].forEach((n, i) => tone(hz(n), hz(n), 0.22, 0.2, 'sawtooth', i * 0.05, a)); },
    replay: (a) => { tone(900, 200, 0.35, 0.2, 'sawtooth', 0, a); hiss(4000, 500, 0.35, 0.25, 0.8, 0, a); },
    drop: (a) => { tone(1300, 500, 0.14, 0.08, 'sine', 0, a); },
  };

  /** The next sixteenth of the tune. */
  function note(wait: number): void {
    const s = step % 16, bar = Math.floor(step / 16) % 4, [root, notes] = BARS[bar]!, up = heat === 'over' ? 2 : 0, hot = heat === 'last' || heat === 'over';
    const kick = (v: number) => tone(150, 42, 0.14, v, 'sine', wait, tune), hat = (v: number) => hiss(9000, 7500, 0.035, v, 1, wait, tune, 'highpass'), snare = (v: number) => { hiss(2400, 1500, 0.12, v, 0.6, wait, tune); tone(220, 150, 0.07, v * 0.5, 'triangle', wait, tune); };
    if (heat === 'menu') { if (s % 8 === 0) kick(0.5); if (s % 4 === 2) hat(0.12); if (s % 4 === 0) { const n = notes[(s / 4) % 3]!; tone(hz(n + 12), hz(n + 12), 0.4, 0.16, 'triangle', wait, tune); } if (s === 0) tone(hz(root), hz(root), 1.4, 0.4, 'triangle', wait, tune, 0.02); return; }
    if (heat === 'win') { if (s % 4 === 0) kick(0.8); if (s % 8 === 4) snare(0.4); hat(s % 2 ? 0.08 : 0.16); if (s % 2 === 0) { const n = [57, 61, 64, 69, 64, 61, 64, 73][s / 2]! + (bar % 2 ? 5 : 0); tone(hz(n + 12), hz(n + 12), 0.2, 0.22, 'square', wait, tune); } if (s % 4 === 2) tone(hz(45 + (bar % 2 ? 5 : 0)), hz(45 + (bar % 2 ? 5 : 0)), 0.18, 0.5, 'sawtooth', wait, tune); return; }
    if (hot ? s % 4 === 0 : s === 0 || s === 6 || s === 8 || s === 14) kick(hot ? 1 : 0.85);
    if (s % 8 === 4) snare(0.42);
    if (hot && bar === 3 && s >= 8) snare(0.1 + (s - 8) * 0.035);
    hat(s % 4 === 2 ? 0.24 : hot || s % 2 === 0 ? 0.1 : 0.04);
    const b = BASS[s]!;
    if (b >= 0) tone(hz(root + b + up - 12), hz(root + b + up - 12), 0.13, 0.55, 'sawtooth', wait, tune);
    if (hot) { const n = notes[s % 3]! + (s % 6 > 2 ? 12 : 0) + up; tone(hz(n + 12), hz(n + 12), 0.1, 0.17, 'square', wait, tune); }
    else if (bar >= 2 || step % 128 > 64) { const r = RIFF[s]!; if (r >= 0) tone(hz(57 + r), hz(57 + r), 0.14, 0.15, 'square', wait, tune); }
  }

  const level = () => (quiet ? 0 : volume);
  return {
    wake() { if (!c) build(); if (c instanceof AudioContext && c.state === 'suspended') void c.resume(); },
    set(m, v) { quiet = m; volume = v; if (c) out.gain.setTargetAtTime(level(), time(), 0.02); },
    play(name, side = 0, much = 0.6) {
      if (!c || quiet) return;
      const pan = c.createStereoPanner(); pan.pan.setValueAtTime(Math.max(-0.8, Math.min(0.8, side)), time()); pan.connect(fx); pan.connect(room);
      SOUNDS[name](pan, much);
      // The tune steps back for the biggest moments.
      if (name === 'tip' || name === 'wall' || name === 'hit') { const t = time(), low = name === 'tip' ? 0.06 : 0.17; tune.gain.cancelScheduledValues(t); tune.gain.setTargetAtTime(low, t, 0.02); tune.gain.setTargetAtTime(0.5, t + (name === 'tip' ? 0.9 : 0.16), 0.2); }
    },
    music(h) { if (h === heat) return; const from = heat; heat = h; if (from === 'off' || h === 'win' || h === 'over') step = 0; if (c) next = Math.max(next, time() + 0.03); },
    tick(slow = 1) {
      if (!c) return;
      dull.frequency.setTargetAtTime(slow < 0.9 ? 500 : heat === 'menu' ? 5000 : 11000, time(), 0.05);
      if (heat === 'off') { next = time() + 0.03; return; }
      if (next < time() - 0.2) next = time() + 0.02;
      const beat = STEP * (heat === 'over' ? 0.9 : 1) / Math.max(0.5, slow);
      while (next < time() + 0.1) { if (!quiet) note(Math.max(0, next - time())); step++; next += beat; }
    },
    destroy() { if (c instanceof AudioContext) void c.close(); c = null; },
  };
}
