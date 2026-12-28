import type { V3 } from '../../../sim/arena/hive';
import { SIDES, type Side } from '../../../sim/showdown/rules';
import type { Showdown } from '../../../sim/showdown/game';

/* Showdown's cameras. They all look from the audience's side, so pushing the stick right always sends a robot right.
   The shared one moves and zooms so both robots and both HIVES are in the picture. */

export type Scene = 'pick' | 'play' | 'replay' | 'win';
const FOV = 34, TILT = 0.74, CLOSEST = 3.5;
type Fit = { r: number; u: number; f: number };

/** The nearest place on a line of sight from which all of these are in the picture. `top` and `bottom` are what the score covers. */
export function fitAll(points: readonly V3[], aspect: number, tilt = TILT, top = 0.16, bottom = 0.1, fov = FOV): Fit {
  const s = Math.sin(tilt), c = Math.cos(tilt), t = Math.tan((fov * Math.PI) / 360), th = t * aspect * 0.95, tt = t * (1 - 2 * top), tb = t * (1 - 2 * bottom);
  let a = -99, b = -99, d = -99, e = -99;
  for (const p of points) { const r = p.x, u = p.y * c - p.z * s, f = -p.y * s - p.z * c; a = Math.max(a, r - f * th); b = Math.max(b, -r - f * th); d = Math.max(d, u - f * tt); e = Math.max(e, -u - f * tb); }
  const f = Math.min(-(a + b) / (2 * th), -(d + e) / (tt + tb));
  return { r: (a - b) / 2, u: (d + f * tt - (e + f * tb)) / 2, f };
}
export const eyeOf = (p: Fit, tilt = TILT): V3 => { const s = Math.sin(tilt), c = Math.cos(tilt); return { x: p.r, y: p.u * c - p.f * s, z: -p.u * s - p.f * c }; };

export class Shots {
  mode: 'shared' | 'split' | Side = 'shared';
  calm = false;
  /** How hard the picture was just hit. */
  kick = 0;
  private g: Showdown | null = null;
  private scene: Scene = 'pick';
  private fresh = [true, true];
  private readonly at: Fit[] = [{ r: 0, u: 0, f: -5 }, { r: 0, u: 0, f: -5 }];
  private readonly speed: Fit[] = [{ r: 0, u: 0, f: 0 }, { r: 0, u: 0, f: 0 }];
  private spin = 0;
  private time = 0;

  use(g: Showdown | null, scene: Scene): void { if (scene !== this.scene || g !== this.g) { if (scene !== this.scene) this.fresh = [true, true]; this.spin = 0; } this.g = g; this.scene = scene; }
  get now(): Scene { return this.scene; }
  hit(much: number): void { this.kick = Math.max(this.kick, much); }

  shot(person: 0 | 1, aspect: number, dt: number, jump: boolean): { eye: V3; look: V3; fov: number; fade?: number } {
    const { g } = this;
    if (!person) { this.time += dt; this.spin += dt; this.kick *= Math.exp(-dt * 6.5); }
    if (!g) return { eye: { x: 0, y: 3, z: 5 }, look: { x: 0, y: 0.5, z: 0 }, fov: FOV };
    if (this.scene === 'pick') return { eye: { x: 0, y: 0.72, z: 2.85 }, look: { x: 0, y: 0.05, z: 0.9 }, fov: aspect > 1.2 ? 40 : 60 };
    const sway = this.calm ? 0 : 1;
    if (this.scene === 'win') { const b = g.bots[g.winner ?? 'red'], a = -0.5 + Math.sin(this.spin * 0.35) * 0.5 * sway, far = 1.5; return { eye: { x: b.x + Math.sin(a) * far, y: 0.62, z: b.z + Math.cos(a) * far }, look: { x: b.x + 0.32, y: 0.3, z: b.z }, fov: 44 }; }
    if (this.scene === 'replay') {
      // Low, and going slowly round the HIVE that tipped.
      const s = g.roundWinner ?? 'red', x = g.hiveX(s), a = (s === 'red' ? -1 : 1) * (0.95 - this.spin * 0.12 * sway);
      return { eye: { x: x + Math.sin(a) * 3.1, y: 1.25, z: Math.cos(a) * 3.1 }, look: { x, y: 1, z: 0 }, fov: 42, fade: 0 }; // Here the HIVE is what to look at.
    }
    const mine: Side | null = this.mode === 'shared' ? null : this.mode === 'split' ? SIDES[person]! : this.mode, all: V3[] = [];
    const robot = (s: Side, room: number) => { const b = g.bots[s], x = b.x + b.vx * 0.12, z = b.z + b.vz * 0.12; for (const i of [-1, 1]) for (const k of [-1, 1]) all.push({ x: x + i * room, y: 0, z: z + k * room }, { x: x + i * 0.2, y: 0.8, z: z + k * 0.2 }); };
    const hive = (s: Side) => { const x = g.hiveX(s); for (const i of [-1, 1]) all.push({ x: x + i * 0.32, y: 1.72, z: 0.45 }, { x: x + i * 0.32, y: 1.72, z: -0.45 }, { x: x + i * 0.32, y: 0, z: 0.5 }); };
    if (mine) { robot(mine, 0.45); hive(mine); } else { for (const s of SIDES) { robot(s, 0.4); hive(s); } }
    const want = fitAll(all, aspect), here = this.at[person]!, fast = this.speed[person]!;
    want.f = Math.min(want.f, mine ? -3 : -CLOSEST);
    if (jump || this.fresh[person]) { Object.assign(here, want); Object.assign(fast, { r: 0, u: 0, f: 0 }); this.fresh[person] = false; }
    for (const k of ['r', 'u', 'f'] as const) {
      // Quick to open up, slow to close in, and never a jolt.
      const rate = k === 'f' && want.f > here.f ? 2.2 : 4.6, x = here[k] - want[k], push = (fast[k] + rate * x) * dt, e = Math.exp(-rate * dt);
      fast[k] = (fast[k] - rate * push) * e; here[k] = want[k] + (x + push) * e;
    }
    const eye = eyeOf(here), n = this.kick * sway * 0.03, t = this.time;
    eye.x += Math.sin(t * 47) * n; eye.y += Math.sin(t * 59 + 1) * n;
    return { eye, look: { x: eye.x + Math.sin(t * 41) * n * 0.3, y: eye.y - Math.sin(TILT), z: eye.z - Math.cos(TILT) }, fov: FOV };
  }
}
