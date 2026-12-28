import type { Shown } from '../../../sim/arena/world';
import { POLLEN_R } from '../../../sim/arena/physics';
import { STOCK, type Spec } from '../../../sim/arena/builds';
import { FIELD, SIDES, type FighterId } from '../../../sim/showdown/rules';
import type { Showdown } from '../../../sim/showdown/game';
import type { Cast } from '../view';

/* Turns a moment of Showdown into the same kind of picture that a real match gives, so the field, the HIVES, the robots
   and the balls are drawn by the same code. */

/** Which of our robots plays each part. All four have the same size in the rules. */
export const BODY: Readonly<Record<FighterId, Spec>> = {
  fast: { ...STOCK.quick, trim: 'white' }, heavy: { ...STOCK.tank, trim: 'steel' }, long: { ...STOCK.turret, trim: 'white' }, thief: { ...STOCK.flower, trim: 'black' },
};
const BALLS = Array.from({ length: 64 }, () => ({ kind: 'pollen' as const, radius: POLLEN_R }));
export const castOf = (red: FighterId, blue: FighterId): Cast => ({ robots: [{ who: 'red', spec: BODY[red], tint: '--showdown-red' }, { who: 'blue', spec: BODY[blue], tint: '--showdown-blue' }], me: { who: 'red' }, balls: BALLS, big: FIELD.ball / POLLEN_R });

/** What only the picture needs to remember between two moments. */
export class Frames {
  private readonly wheels = [[0, 0, 0, 0], [0, 0, 0, 0]];
  private readonly fly = [0, 0];
  private readonly lean = [{ x: 0, z: 0, vx: 0, vz: 0 }, { x: 0, z: 0, vx: 0, vz: 0 }];
  /** How each ball has rolled. */
  private readonly turned = new Float32Array(64 * 4).map((_, i) => (i % 4 === 3 ? 1 : 0));
  private readonly was = new Float32Array(64 * 3);

  shown(g: Showdown, dt: number): Shown {
    const balls = new Float32Array(64 * 7), inside = new Int8Array(64).fill(-1), flying = new Uint8Array(64);
    const robots = SIDES.map((s, n) => {
      const b = g.bots[s], w = this.wheels[n]!, fx = -Math.sin(b.heading), fz = -Math.cos(b.heading), along = b.vx * fx + b.vz * fz, across = b.vx * -fz + b.vz * fx, l = this.lean[n]!;
      // Sideways, the four wheels turn against each other, as mecanum wheels do.
      [1, -1, -1, 1].forEach((k, i) => { w[i]! += ((along + across * k) / 0.052) * dt; });
      this.fly[n]! += ((b.aim >= 0 || b.volley > 0 ? 3000 : 500) - this.fly[n]!) * Math.min(1, dt * 9);
      // It dips when it brakes and lifts when it goes, and leans out of a turn.
      const ax = Math.max(-26, Math.min(26, (b.vx - l.vx) / dt)), az = Math.max(-26, Math.min(26, (b.vz - l.vz) / dt)), k = Math.min(1, dt * 10);
      l.vx = b.vx; l.vz = b.vz; l.x += (az * 0.0085 - l.x) * k; l.z += (-ax * 0.0085 - l.z) * k;
      const crouch = b.wind > 0 ? 0.02 : 0;
      // First the heading, then the lean, which is measured along the field.
      const hs = Math.sin(b.heading / 2), hc = Math.cos(b.heading / 2), lx = l.x / 2, lz = l.z / 2, m = 1 / Math.hypot(1, lx, lz);
      const q = { x: (lx * hc - lz * hs) * m, y: hs * m, z: (lz * hc + lx * hs) * m, w: hc * m };
      return { x: b.x, z: b.z, heading: b.heading, wheels: [...w], flywheel: this.fly[n]!, intake: b.held.length < b.f.carry ? 1 : 0.2, held: b.held.length, turret: 0, y: Math.hypot(l.x, l.z) * 0.12 - crouch, q, arm: 0, stun: 0 };
    });
    g.balls.forEach((b, i) => {
      const o = i * 7, t = i * 4, T = this.turned;
      let { x, y, z } = b;
      if (b.at === 'off' || b.at === 'held' || b.gold) y = -1;
      if (b.at === 'cell') {
        // In rows on the floor of the raised end, turning with it.
        const side = b.shot!.side, h = g.hives[side], n = g.balls.slice(0, i).filter((q) => q.at === 'cell' && q.shot?.side === side).length, phi = -h.lean * FIELD.tilt, c = Math.cos(phi), s = Math.sin(phi), slot = n % 6, layer = Math.floor(n / 6);
        const across = ((slot % 3) - 1) * 0.145, up = 0.036 + layer * 0.11, out = h.up * (0.32 + Math.floor(slot / 3) * 0.14);
        x = g.hiveX(side) + across; y = FIELD.pivotY + up * c - out * s; z = up * s + out * c;
      }
      const dx = x - this.was[i * 3]!, dz = z - this.was[i * 3 + 2]!, d = Math.hypot(dx, dz);
      if (y > 0 && d > 1e-5 && d < 0.3) {
        const a = d / FIELD.ball / 2, sn = Math.sin(a) / d, qx = dz * sn, qz = -dx * sn, qw = Math.cos(a), [px, py, pz, pw] = [T[t]!, T[t + 1]!, T[t + 2]!, T[t + 3]!];
        T[t] = qw * px + qx * pw - qz * py; T[t + 1] = qw * py + qz * px - qx * pz; T[t + 2] = qw * pz + qz * pw + qx * py; T[t + 3] = qw * pw - qx * px - qz * pz;
      }
      this.was[i * 3] = x; this.was[i * 3 + 2] = z;
      balls.set([x, y, z, T[t]!, T[t + 1]!, T[t + 2]!, T[t + 3]!], o);
      if (b.at === 'fly') flying[i] = 1;
    });
    for (let i = g.balls.length; i < 64; i++) balls[i * 7 + 1] = -1;
    SIDES.forEach((s, n) => g.bots[s].held.forEach((i, k) => { if (!g.balls[i]!.gold) inside[i] = n * 8 + Math.min(3, k); }));
    const hive = (s: 'red' | 'blue') => { const h = g.hives[s]; return -h.lean * FIELD.tilt + Math.sin(g.ticks * 0.55) * h.shake * h.shake * 0.05; };
    return { t: g.ticks / 60, robots, hives: { red: hive('red'), blue: hive('blue') }, balls, inside, flying, events: [] };
  }
}
