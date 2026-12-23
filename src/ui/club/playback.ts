import type { ClubRun, Step } from '../../club/types';
import type { SimFrame } from '../../sim/simulation';

/* Plays a recorded run: at normal speed, or one line at a time in either direction.

   In slow motion the lit line is the one that has now run, and everything shown is how things
   stand after it. Stepping forward over a sleep( ) plays the driving that happens during it. */

export interface Moment {
  frame: SimFrame;
  path: { x: number; y: number }[];
  /** Position in run.steps, or -1 before the first line. */
  index: number;
  step: Step | null;
  /** How things stand once this line has run. */
  after: Step | null;
  playing: boolean;
  /** Moving one line at a time, not playing the whole run. */
  stepping: boolean;
  ended: boolean;
}

/** Stepping over a long wait is shown at this length at most. */
const LONGEST_STEP_MS = 2400;

export class Playback {
  private at = 0;
  private index = -1;
  private raf = 0;
  private stopAt: number | null = null;
  private speed = 1;
  private stepping = false;

  constructor(readonly run: ClubRun, private readonly onChange: (m: Moment) => void) {}

  get length(): number { return this.run.steps.length; }
  private get end(): number { return this.run.frames[this.run.frames.length - 1]!.t; }
  private timeAfter(i: number): number { return this.run.steps[i + 1]?.t ?? this.run.endedAtMs; }

  play(): void { this.index = -1; this.move(0, this.end, 1); }

  resume(): void { this.move(this.at, this.end, 1); }

  pause(): void {
    this.stepping = true;
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.emit();
  }

  /** Jumps to the end without playing it, for people who asked for less motion or are in a hurry. */
  finish(): void { cancelAnimationFrame(this.raf); this.raf = 0; this.at = this.end; this.index = this.length - 1; this.emit(); }

  goTo(i: number): void {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.stepping = true;
    this.index = Math.max(-1, Math.min(this.length - 1, i));
    this.at = this.index < 0 ? 0 : this.timeAfter(this.index);
    this.emit();
  }

  back(): void { this.goTo(this.index - 1); }

  forward(): void {
    if (this.raf) { this.finishStep(); return; }
    if (this.index >= this.length - 1) { this.move(this.at, this.end, 1); return; }
    this.index++;
    const to = this.timeAfter(this.index);
    this.move(this.at, to, Math.max(1, (to - this.at) / LONGEST_STEP_MS));
  }

  /** On to the next line that has not run in the last few. Skips round a loop that is repeating. */
  nextNew(): void {
    const recent = new Set(this.run.steps.slice(Math.max(0, this.index - 30), this.index + 1).map((s) => s.line));
    let i = this.index + 1;
    while (i < this.length && recent.has(this.run.steps[i]!.line)) i++;
    this.goTo(Math.min(i, this.length - 1));
  }

  destroy(): void { cancelAnimationFrame(this.raf); }

  private finishStep(): void { cancelAnimationFrame(this.raf); this.raf = 0; this.at = this.stopAt ?? this.at; this.emit(); }

  private move(from: number, to: number, speed: number): void {
    cancelAnimationFrame(this.raf);
    this.at = from;
    this.stopAt = to;
    this.speed = speed;
    const stepping = to !== this.end || from > this.run.endedAtMs;
    this.stepping = stepping;
    let last: number | null = null;
    const tick = (now: number) => {
      if (last !== null) this.at = Math.min(to, this.at + Math.min(100, now - last) * this.speed);
      last = now;
      if (!stepping) this.index = this.lineAt(this.at);
      this.raf = this.at < to ? requestAnimationFrame(tick) : 0;
      this.emit();
    };
    this.raf = requestAnimationFrame(tick);
    if (from >= to) { cancelAnimationFrame(this.raf); this.raf = 0; this.emit(); }
  }

  /** The last line that had started by this time. */
  private lineAt(t: number): number {
    const { steps } = this.run;
    let lo = 0;
    let hi = steps.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (steps[mid]!.t <= t) lo = mid + 1; else hi = mid; }
    return lo - 1;
  }

  private emit(): void {
    const { frames, steps } = this.run;
    let i = Math.min(frames.length - 1, Math.max(0, frames.findIndex((f) => f.t > this.at) - 1));
    if (this.at >= this.end) i = frames.length - 1;
    const a = frames[i]!;
    const b = frames[Math.min(frames.length - 1, i + 1)]!;
    const step = steps[this.index] ?? null;
    this.onChange({
      frame: between(a, b, b.t > a.t ? Math.min(1, (this.at - a.t) / (b.t - a.t)) : 0),
      path: trimmed(frames, i),
      index: this.index, step, after: steps[this.index + 1] ?? null,
      playing: this.raf !== 0,
      stepping: this.stepping,
      ended: this.raf === 0 && this.at >= this.end,
    });
  }
}

/** The path so far, without the points where the robot stood still. */
function trimmed(frames: SimFrame[], upTo: number): { x: number; y: number }[] {
  const out: { x: number; y: number }[] = [];
  for (let i = 0; i <= upTo; i++) {
    const f = frames[i]!;
    const p = out[out.length - 1];
    if (!p || Math.hypot(f.x - p.x, f.y - p.y) > 1.5 || (i === upTo && Math.hypot(f.x - p.x, f.y - p.y) > 0.2)) out.push({ x: f.x, y: f.y });
  }
  return out;
}

export function between(a: SimFrame, b: SimFrame, t: number): SimFrame {
  if (t <= 0 || a === b) return a;
  const mix = (x: number, y: number) => x + (y - x) * t;
  const turn = ((b.headingDeg - a.headingDeg + 540) % 360) - 180;
  return {
    ...a,
    x: mix(a.x, b.x), y: mix(a.y, b.y), headingDeg: a.headingDeg + turn * t,
    motors: Object.fromEntries(Object.entries(a.motors).map(([n, m]) => [n, { ...m, ticks: mix(m.ticks, b.motors[n]!.ticks) }])),
    game: a.game && b.game ? {
      ...a.game,
      hives: { red: { ...a.game.hives.red, angle: mix(a.game.hives.red.angle, b.game.hives.red.angle) }, blue: { ...a.game.hives.blue, angle: mix(a.game.hives.blue.angle, b.game.hives.blue.angle) } },
      pieces: a.game.pieces.map((p, i) => { const q = b.game!.pieces[i]!; return p.held || q.held ? p : { ...p, x: mix(p.x, q.x), y: mix(p.y, q.y), z: mix(p.z, q.z) }; }),
    } : a.game,
  };
}
