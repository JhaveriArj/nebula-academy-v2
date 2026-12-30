import type { ArenaEvent, Shown } from '../../sim/arena/world';

/* The sound of a match in a station's dome: gear motors, rollers, launcher wheels, hollow balls on hard plastic, and
   the low hum of the station, which swells when something big happens.
   Every sound is made here from waves and noise, so there are no sound files and nobody else's recordings. The
   match cues are our own and are not the ones a real event plays.

   Browsers keep a page silent until the first click or key press, so wake() is called then. */

export type Cue = 'count' | 'go' | 'stop' | 'open' | 'last' | 'end' | 'foul' | 'gate' | 'medal' | 'row' | 'power' | 'took' | 'crash' | 'smash';
export interface Voice { robot: Shown['robots'][number]; /** Metres a second. */ speed: number; /** Metres from whoever is listening. */ far: number; /** -1 is left and 1 is right. */ side: number }
export interface Sound {
  wake(): void;
  mute(on: boolean): void;
  /** 0 to 1. */
  volume(v: number): void;
  /** Every robot near enough to hear. `quiet` is for a paused match. */
  follow(all: readonly Voice[], quiet: boolean): void;
  /** `far` is how many metres away it happened. */
  happened(e: ArenaEvent, far: number): void;
  play(name: Cue): void;
  destroy(): void;
}

const MOST = 4;
/** How loud the station is when nothing happens. */
const HUM = 0.05;
/** Half as loud at 3 metres, like a sound in a room with some echo. */
const near = (far: number) => 1 / (1 + far / 3);

export function createSound(muted: boolean, loud: number): Sound {
  let ctx: AudioContext | null = null, out: GainNode, echo: GainNode, noise: AudioBuffer, hum: { gain: GainNode; band: BiquadFilterNode };
  let quietNow = muted, volume = loud;
  const level = () => (quietNow ? 0 : volume);
  interface Engine { all: GainNode; side: StereoPannerNode; gears: OscillatorNode[]; gear: GainNode; grit: GainNode; gritBand: BiquadFilterNode; roller: GainNode; brush: OscillatorNode; wheel: GainNode; wheelTone: OscillatorNode[]; wind: BiquadFilterNode }
  let engines: Engine[] = [];

  const loopNoise = (c: AudioContext, rate = 1) => { const n = c.createBufferSource(); n.buffer = noise; n.loop = true; n.playbackRate.value = rate; n.start(0, Math.random()); return n; };
  const filter = (c: AudioContext, type: BiquadFilterType, hz: number, q = 0.7) => { const f = c.createBiquadFilter(); f.type = type; f.frequency.value = hz; f.Q.value = q; return f; };
  const gain = (c: AudioContext, v: number) => { const g = c.createGain(); g.gain.value = v; return g; };

  function engine(c: AudioContext): Engine {
    const all = gain(c, 0), side = c.createStereoPanner();
    all.connect(side).connect(out); side.connect(echo);
    // Straight-cut gears: a buzzing whine that climbs with speed, and grit on top of it.
    const gear = gain(c, 0), low = filter(c, 'bandpass', 900, 0.5);
    const gears = ([['sawtooth', 1, 0.3], ['sawtooth', 1.013, 0.24], ['square', 2.02, 0.09], ['triangle', 0.25, 0.5]] as const).map(([type, times, v]) => { const o = c.createOscillator(), g = gain(c, v); o.type = type; o.frequency.value = 200 * times; o.connect(g).connect(low); o.start(); return o; });
    low.connect(gear).connect(all);
    const grit = gain(c, 0), gritBand = filter(c, 'bandpass', 1800, 1.1);
    loopNoise(c).connect(gritBand).connect(grit).connect(all);
    // Pick-up rollers: rubber slapping round about 15 times a second.
    const roller = gain(c, 0), slap = gain(c, 0.55), brush = c.createOscillator(), body = filter(c, 'bandpass', 520, 0.8), flutter = gain(c, 0.45);
    brush.type = 'sawtooth'; brush.frequency.value = 15; brush.connect(flutter).connect(slap.gain); brush.start();
    loopNoise(c, 0.7).connect(body).connect(slap).connect(roller).connect(all);
    // Launcher wheels: a hum and the air they move.
    const wheel = gain(c, 0), wind = filter(c, 'bandpass', 700, 0.9);
    const wheelTone = ([1, 2.01, 3.98] as const).map((times, i) => { const o = c.createOscillator(), g = gain(c, [0.5, 0.2, 0.07][i]!); o.type = i ? 'sine' : 'triangle'; o.frequency.value = 80 * times; o.connect(g).connect(wheel); o.start(); return o; });
    loopNoise(c, 0.9).connect(wind).connect(gain(c, 0.5)).connect(wheel);
    wheel.connect(all);
    return { all, side, gears, gear, grit, gritBand, roller, brush, wheel, wheelTone, wind };
  }

  function build(): void {
    const c = ctx = new AudioContext({ latencyHint: 'interactive' });
    const squash = c.createDynamicsCompressor();
    squash.threshold.value = -14; squash.ratio.value = 4;
    out = gain(c, level());
    out.connect(squash).connect(c.destination);
    noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    // The echo of a big hard room: noise that dies away in a second and a half.
    const room = c.createBuffer(2, Math.round(c.sampleRate * 1.5), c.sampleRate);
    for (let ch = 0; ch < 2; ch++) { const r = room.getChannelData(ch); let soft = 0; for (let i = 0; i < r.length; i++) { const t = i / c.sampleRate; soft += ((Math.random() * 2 - 1) - soft) * 0.35; r[i] = soft * Math.exp(-t * 4.2) * Math.min(1, i / 600); } }
    const dome = c.createConvolver();
    dome.buffer = room;
    echo = gain(c, 0.32);
    echo.connect(dome).connect(out);
    // The station: air in the pipes, and machines far below.
    const band = filter(c, 'lowpass', 190, 0.6), g = gain(c, HUM), sway = c.createOscillator(), depth = gain(c, 0.006);
    sway.frequency.value = 0.11; sway.connect(depth).connect(g.gain); sway.start();
    loopNoise(c, 0.4).connect(band).connect(g).connect(out);
    for (const [hz, v] of [[55, 0.16], [82.6, 0.07], [110.4, 0.04]] as const) { const o = c.createOscillator(), low = gain(c, v); o.type = 'sine'; o.frequency.value = hz; o.connect(low).connect(g); o.start(); }
    hum = { gain: g, band };
    engines = Array.from({ length: MOST }, () => engine(c));
  }

  const tone = (hz: number, to: number, s: number, v: number, type: OscillatorType = 'sine', wait = 0, wet = true) => {
    if (!ctx) return;
    const t = ctx.currentTime + wait, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(hz, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + s);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(0.0002, v), t + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t + s);
    o.connect(g).connect(out); if (wet) g.connect(echo);
    o.start(t); o.stop(t + s + 0.02);
  };
  const puff = (hz: number, to: number, s: number, v: number, q = 0.8, wait = 0) => {
    if (!ctx) return;
    const t = ctx.currentTime + wait, n = ctx.createBufferSource(), f = filter(ctx, 'bandpass', hz, q), g = ctx.createGain();
    n.buffer = noise;
    f.frequency.setValueAtTime(hz, t); f.frequency.exponentialRampToValueAtTime(to, t + s);
    g.gain.setValueAtTime(Math.max(0.0002, v), t); g.gain.exponentialRampToValueAtTime(0.0001, t + s);
    n.connect(f).connect(g).connect(out); g.connect(echo);
    n.start(t, Math.random()); n.stop(t + s + 0.02);
  };
  /** A light hollow ball on something hard: a click, and the ring of its shell. */
  const clack = (v: number, wait = 0) => { const hz = 820 + Math.random() * 380; tone(hz, hz * 0.86, 0.045, v * 0.5, 'triangle', wait); puff(2600, 1500, 0.022, v * 0.7, 1.2, wait); };
  /** Something heavy landing on foam. */
  const thud = (v: number, wait = 0) => { tone(96, 44, 0.2, v, 'sine', wait); puff(260, 120, 0.12, v * 0.5, 0.7, wait); };
  /** Held notes that start and stop together, like a horn in the roof. */
  const horn = (notes: readonly number[], s: number, v: number, wait = 0) => {
    if (!ctx) return;
    const t = ctx.currentTime + wait, g = ctx.createGain(), low = filter(ctx, 'lowpass', 1700, 0.4);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v, t + 0.025); g.gain.setValueAtTime(v, t + s - 0.05); g.gain.exponentialRampToValueAtTime(0.0001, t + s);
    for (const hz of notes) for (const off of [0.997, 1.003]) { const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = hz * off; o.connect(low); o.start(t); o.stop(t + s + 0.02); }
    low.connect(g).connect(out); g.connect(echo);
  };
  /** The lights of the whole station come up: the hum opens, and a soft chord rises over it. */
  const swell = (v: number, s: number) => {
    if (!ctx) return;
    const t = ctx.currentTime;
    hum.gain.gain.cancelScheduledValues(t); hum.gain.gain.setTargetAtTime(HUM + v * 0.5, t, 0.12); hum.gain.gain.setTargetAtTime(HUM, t + s, 0.8);
    hum.band.frequency.cancelScheduledValues(t); hum.band.frequency.setTargetAtTime(900, t, 0.14); hum.band.frequency.setTargetAtTime(190, t + s, 0.7);
    for (const [i, hz] of [147, 220, 294, 440].entries()) tone(hz * 0.985, hz, s + 0.5, v * (0.42 - i * 0.07), 'triangle', i * 0.05);
  };

  let hits = 0, hitAt = 0;
  return {
    wake() { if (!ctx) build(); if (ctx!.state === 'suspended') void ctx!.resume(); },
    mute(on) { quietNow = on; if (ctx) out.gain.setTargetAtTime(level(), ctx.currentTime, 0.02); },
    volume(v) { volume = v; if (ctx) out.gain.setTargetAtTime(level(), ctx.currentTime, 0.02); },
    follow(all, quiet) {
      if (!ctx) return;
      const t = ctx.currentTime;
      engines.forEach((e, i) => {
        const v = all[i];
        if (!v || quiet) { e.all.gain.setTargetAtTime(0, t, 0.05); return; }
        const go = Math.min(1.2, v.speed / 2.2), spin = Math.min(1.1, v.robot.flywheel / 2800), hz = 120 + go * 880;
        e.all.gain.setTargetAtTime(near(v.far) * 1.15, t, 0.06);
        e.side.pan.setTargetAtTime(Math.max(-0.8, Math.min(0.8, v.side)), t, 0.06);
        [1, 1.013, 2.02, 0.25].forEach((times, n) => e.gears[n]!.frequency.setTargetAtTime(hz * times, t, 0.035));
        e.gear.gain.setTargetAtTime(go < 0.02 ? 0 : 0.018 + go * 0.055, t, 0.03);
        e.grit.gain.setTargetAtTime(go * 0.024, t, 0.03);
        e.gritBand.frequency.setTargetAtTime(1200 + go * 1700, t, 0.05);
        e.roller.gain.setTargetAtTime(Math.abs(v.robot.intake) * 0.05, t, 0.07);
        e.wheel.gain.setTargetAtTime(spin * spin * 0.05, t, 0.12);
        [1, 2.01, 3.98].forEach((times, n) => e.wheelTone[n]!.frequency.setTargetAtTime((34 + spin * 66) * times, t, 0.08));
        e.wind.frequency.setTargetAtTime(420 + spin * 700, t, 0.1);
      });
    },
    happened(e, far) {
      if (!ctx) return;
      const v = near(far);
      if (e.kind === 'pickup') { puff(420, 900, 0.1, 0.22 * v); clack(0.2 * v, 0.03); clack(0.14 * v, 0.17); }
      else if (e.kind === 'spit') { puff(800, 350, 0.1, 0.16 * v); clack(0.12 * v); }
      else if (e.kind === 'launch') { puff(1700, 420, 0.11, 0.42 * v, 0.6); tone(170, 84, 0.1, 0.36 * v, 'triangle'); clack(0.16 * v, 0.01); }
      else if (e.kind === 'in') { clack(0.42 * v); clack(0.22 * v, 0.07); clack(0.12 * v, 0.15); puff(520, 300, 0.09, 0.16 * v); }
      else if (e.kind === 'miss') clack(0.26 * v);
      else if (e.kind === 'flower') { clack(0.36 * v); tone(610, 560, 0.12, 0.07 * v, 'triangle', 0.02); }
      else if (e.kind === 'tip') {
        // The hinge creaks, the long box swings, and its foot hits the stop.
        for (let i = 0; i < 7; i++) tone(250 + i * 16 + Math.random() * 20, 225 + i * 12, 0.05, 0.05 * v, 'sawtooth', i * 0.06);
        puff(300, 700, 0.5, 0.2 * v, 0.7);
        thud(0.95 * v, 0.55); puff(900, 300, 0.09, 0.6 * v, 0.6, 0.55); tone(318, 300, 0.4, 0.13 * v, 'triangle', 0.55); tone(187, 180, 0.5, 0.15 * v, 'triangle', 0.55);
        thud(0.3 * v, 0.78);
        swell(0.12, 1.7);
      } else if (e.kind === 'bump' && e.into === 'robot') {
        // Two robots of 15 kilos: a low thump, the bumpers' slap, and the frames ringing after it.
        const f = 0.35 + (e.force ?? 0.3) * 0.75;
        thud(0.95 * f * v); tone(62, 38, 0.26, 0.6 * f * v); puff(1300, 260, 0.1, 0.6 * f * v, 0.7); clack(0.3 * f * v, 0.02);
        tone(318, 296, 0.22, 0.1 * f * v, 'triangle', 0.02); tone(507, 490, 0.16, 0.05 * f * v, 'triangle', 0.03); puff(2100, 900, 0.16, 0.12 * f * v, 1.4, 0.05);
      } else if (e.kind === 'bump') { const f = e.force ?? 0.3; thud(0.7 * f * v); puff(1100, 380, 0.07, 0.42 * f * v, 0.8); if (f > 0.4) { clack(0.24 * v, 0.03); tone(420, 380, 0.12, 0.07 * v, 'triangle', 0.02); } }
      else if (e.kind === 'fell') { thud(1 * v, 0.1); puff(1400, 300, 0.3, 0.5 * v, 0.6, 0.1); swell(0.07, 0.8); }
      else if (e.kind === 'hit') {
        // A pile of balls landing makes a rattle and not a roar.
        const t = ctx.currentTime;
        if (t - hitAt > 0.1) { hits = 0; hitAt = t; }
        if (++hits <= 4) clack(0.24 * (e.force ?? 0.3) * v, Math.random() * 0.02);
      }
    },
    play(name) {
      if (name === 'count') tone(587, 587, 0.13, 0.17, 'square', 0, false);
      else if (name === 'last') tone(784, 784, 0.07, 0.09, 'square', 0, false);
      else if (name === 'go') { horn([294, 440], 0.26, 0.07); horn([392, 587], 0.62, 0.08, 0.28); swell(0.06, 0.9); }
      else if (name === 'stop') { horn([330, 415], 0.3, 0.07); horn([220, 277], 0.7, 0.08, 0.32); }
      else if (name === 'open') { for (let i = 0; i < 2; i++) { tone(1175, 1170, 0.5, 0.13, 'triangle', i * 0.24); tone(1760, 1755, 0.6, 0.07, 'sine', i * 0.24); } }
      else if (name === 'end') { horn([196, 233, 294], 1.5, 0.085); swell(0.13, 2.6); }
      else if (name === 'foul') { for (let i = 0; i < 2; i++) { tone(2480, 2440, 0.17, 0.045, 'square', i * 0.24); puff(2500, 2450, 0.17, 0.1, 9, i * 0.24); } }
      else if (name === 'gate') { tone(880, 875, 0.1, 0.11, 'triangle'); tone(1320, 1315, 0.16, 0.08, 'triangle', 0.07); }
      else if (name === 'row') { clack(0.12); }
      else if (name === 'power') { tone(440, 880, 0.2, 0.12, 'triangle'); }
      else if (name === 'took') [523, 784, 1047].forEach((hz, i) => tone(hz, hz * 1.01, 0.18, 0.14, 'triangle', i * 0.06));
      else if (name === 'crash') { thud(0.95); tone(58, 34, 0.3, 0.6); puff(1300, 200, 0.24, 0.5); tone(305, 288, 0.28, 0.09, 'triangle', 0.02); clack(0.3, 0.03); clack(0.18, 0.11); }
      else if (name === 'smash') { thud(1.1); tone(52, 30, 0.42, 0.75); puff(1700, 140, 0.45, 0.65); tone(268, 250, 0.42, 0.11, 'triangle', 0.02); tone(431, 414, 0.3, 0.06, 'triangle', 0.03); for (const at of [0.06, 0.14, 0.25]) clack(0.26 - at * 0.6, at); swell(0.14, 1.2); }
      else { [392, 494, 587, 784].forEach((hz, i) => tone(hz, hz, 0.45, 0.12, 'triangle', i * 0.11)); swell(0.08, 1); }
    },
    destroy() { void ctx?.close(); ctx = null; engines = []; },
  };
}
