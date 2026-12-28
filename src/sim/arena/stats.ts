import type { DrillId, Phase } from './rounds';
import { INNER, type Arena } from './world';

/* What your robot did in a match: how long each trip took, where each ball was launched from, where the time
   went, and the one thing that would help most. It only watches. */

export interface Shot { t: number; x: number; z: number; in: boolean | null; why?: string }
export const HEAT = 12;
export interface MatchStats {
  /** Seconds for each trip: from an empty robot to the next empty robot. */
  cycles: number[]; shots: Shot[];
  /** Seconds in each square of the field, HEAT by HEAT, from the far left corner. */
  heat: number[];
  /** Seconds of driving time, and of those: standing still with nothing to do, pushing without moving, and waiting to launch. */
  driven: number; still: number; blocked: number; aiming: number;
  metres: number; top: number;
}
export const blankStats = (): MatchStats => ({ cycles: [], shots: [], heat: new Array<number>(HEAT * HEAT).fill(0), driven: 0, still: 0, blocked: 0, aiming: 0, metres: 0, top: 0 });

export class Watcher {
  readonly now = blankStats();
  private began = -1;
  private loaded = false;
  private stillFor = 0;

  constructor(private readonly n = 0) {}

  /** After every tick. `launching` is true while the driver holds Launch. */
  after(a: Arena, phase: Phase, launching: boolean, dt: number): void {
    const s = this.now, me = a.robots[this.n]!, speed = Math.hypot(me.vx, me.vz);
    for (const e of a.events) {
      if (e.by !== this.n) continue;
      if (e.kind === 'launch') s.shots.push({ t: a.timeS, x: me.x, z: me.z, in: null });
      // Balls land in the order they left, near enough.
      if (e.kind === 'in' || e.kind === 'miss') { const shot = s.shots.find((x) => x.in === null); if (shot) { shot.in = e.kind === 'in'; if (e.why) shot.why = e.why; } }
    }
    if (phase !== 'driver') { this.began = a.timeS; return; }
    if (this.began < 0) this.began = a.timeS;
    if (me.held.length >= 2) this.loaded = true;
    if (this.loaded && !me.held.length) { this.loaded = false; s.cycles.push(a.timeS - this.began); this.began = a.timeS; }
    const at = (v: number) => Math.max(0, Math.min(HEAT - 1, Math.floor(((v + INNER) / (2 * INNER)) * HEAT)));
    s.heat[at(me.z) * HEAT + at(me.x)]! += dt;
    s.driven += dt; s.metres += speed * dt; s.top = Math.max(s.top, speed);
    if (launching && me.held.length) s.aiming += dt;
    else if (speed < 0.06 && Math.abs(me.turning) < 0.2) { this.stillFor += dt; if (me.trying) s.blocked += dt; else if (this.stillFor > 0.7) s.still += dt; } else this.stillFor = 0;
  }
}

export type Lesson = 'stand' | 'stuck' | 'miss' | 'aim' | 'half' | 'slow' | 'flowers' | 'fouls' | 'park' | 'tips' | 'none';
/** The drill that helps with each. */
export const PRACTISE: Record<Lesson, DrillId> = { stand: 'cycle', stuck: 'defense', miss: 'spots', aim: 'moving', half: 'pickup', slow: 'gates', flowers: 'endgame', fouls: 'pin', park: 'rings', tips: 'cycle', none: 'pickup' };
export interface Facts { mine: { nectar: number; flower: number; park: number; tips: number }; /** Fouls your robot made. */ fouls: number; size: 0 | 1 | 2 }
/** The one thing to practice next: the biggest loss first. */
export function advise(s: MatchStats, f: Facts): Lesson {
  const shots = s.shots.filter((x) => x.in !== null), good = shots.length ? shots.filter((x) => x.in).length / shots.length : 0;
  if (!s.shots.length) return 'none';
  if (f.fouls >= 1) return 'fouls';
  if (shots.length >= 6 && good < 0.6) return 'miss';
  if (s.still > 20) return 'stand';
  if (s.blocked > 14) return 'stuck';
  if (s.aiming > 40) return 'aim';
  if (s.shots.length / Math.max(1, s.cycles.length) < 2.6 && s.cycles.length >= 3) return 'half';
  if (!f.mine.nectar && !f.mine.flower) return 'flowers';
  if (!f.mine.park) return 'park';
  if (mean(s.cycles) > 20) return 'slow';
  return 'tips';
}
export const mean = (all: readonly number[]): number => (all.length ? all.reduce((a, b) => a + b, 0) / all.length : 0);
