import type { Arena } from './world';

/* Drive an auto by hand once, and get it back as Java. It keeps where the robot went and when it launched, picks
   the few places that matter, and writes the lines of a plan for content/arena/presets/auto.java. */

/** Metres up the field and to the left, as a program sees them, on either side. */
interface Spot { up: number; left: number }
interface Note extends Spot { t: number; launched: boolean; picked: boolean }
export const RECORD_S = 30;

export class Recorder {
  private readonly notes: Note[] = [];
  private launched = false;
  private picked = false;
  /** After every tick. */
  watch(a: Arena): void {
    const me = a.me, k = me.who === 'red' ? -1 : 1, last = this.notes.at(-1);
    for (const e of a.events) if (e.by === 0) { this.launched ||= e.kind === 'launch'; this.picked ||= e.kind === 'pickup'; }
    if (last && a.timeS - last.t < 0.1) return;
    this.notes.push({ t: a.timeS, up: k * me.z, left: k * me.x, launched: this.launched, picked: this.picked });
    this.launched = this.picked = false;
  }
  get length(): number { return this.notes.at(-1)?.t ?? 0; }
  /** The lines of the plan. */
  plan(): string[] {
    const out: string[] = [], { notes } = this;
    if (!notes.length) return out;
    if (notes.some((n) => n.picked)) out.push('intake.setPower(1);');
    let from = 0;
    const drive = (to: number) => { for (const s of corners(notes.slice(from, to + 1)).slice(1)) out.push(`driveTo(${num(s.up)}, ${num(s.left)});`); from = to; };
    for (let i = 0; i < notes.length; i++) {
      if (!notes[i]!.launched) continue;
      drive(i);
      out.push(`launch(${notes[i]!.up < 0 ? -1 : 1});`);
      // Balls that follow within two seconds are part of the same launch.
      let end = i;
      for (let j = i + 1; j < notes.length && notes[j]!.t - notes[end]!.t < 2; j++) if (notes[j]!.launched) end = j;
      i = from = end;
    }
    drive(notes.length - 1);
    return out;
  }
}
const num = (v: number) => String(Math.round(v * 100) / 100 + 0);

/** Leaves out every place that is within 6 cm of a straight line between the ones it keeps. */
export function corners(all: readonly Spot[]): Spot[] {
  if (all.length < 2) return [...all];
  const a = all[0]!, b = all.at(-1)!, long = Math.hypot(b.up - a.up, b.left - a.left);
  let far = 0, at = 0;
  all.forEach((p, i) => {
    const d = long < 0.02 ? Math.hypot(p.up - a.up, p.left - a.left) : (() => { const k = Math.max(0, Math.min(1, ((p.up - a.up) * (b.up - a.up) + (p.left - a.left) * (b.left - a.left)) / (long * long))); return Math.hypot(p.up - a.up - k * (b.up - a.up), p.left - a.left - k * (b.left - a.left)); })();
    if (d > far) { far = d; at = i; }
  });
  if (far > 0.06) return [...corners(all.slice(0, at + 1)).slice(0, -1), ...corners(all.slice(at))];
  return long < 0.08 ? [a] : [a, b];
}
