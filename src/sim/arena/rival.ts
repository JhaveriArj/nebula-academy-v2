import type { WheelAsk } from '../drivetrain';
import { HIVE } from './hive';
import { ahead, INNER, LAUNCHER, wrap, type Arena, type Ball, type Robot } from './world';

/* The computer's robot. It drives with the same wheels, weight and launcher as yours, and it only
   knows what a driver could see. Collect, go round the HIVE frame, stand, turn, launch, and again. */

export interface Skill { /** Part of full stick. */ drive: number; /** Seconds it thinks before each launch and each new trip. */ think: number; /** How far off its aim can be, radians. */ shake: number }
export const SKILLS = {
  easy: { drive: 0.34, think: 1.5, shake: 0.3 },
  medium: { drive: 0.62, think: 0.45, shake: 0.16 },
  hard: { drive: 0.95, think: 0.12, shake: 0.03 },
} as const satisfies Record<string, Skill>;

/** The frame, grown by half a robot turned a little. */
const BLOCK = { x: HIVE.foot.x + 0.32, z: HIVE.foot.halfZ + 0.32 };
const CORNER = { x: 1.12, z: 1.02 };

export function makeRival(skill: Skill): NonNullable<Arena['rival']> {
  let seed = 11;
  const chance = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  let job: 'collect' | 'shoot' = 'shoot';
  let target: Ball | null = null;
  let since = 0;
  let wait = 0.6;
  let aimOff = 0;
  let stuck = 0;
  let backOff = 0;
  /** Balls it could not get, and when to try them again. */
  const left = new Map<Ball, number>();

  return (a, me) => {
    const dt = 0.02;
    since += dt;
    wait = Math.max(0, wait - dt);
    const hive = a.hives[me.who];
    if (me.held.length === 0) { if (job === 'shoot') { job = 'collect'; wait = skill.think; target = null; } }
    else if (me.held.length === 4 || (job === 'collect' && since > 9)) { if (job === 'collect') { job = 'shoot'; since = 0; } }

    let goal: { x: number; z: number };
    let face: number | null = null;
    let launch = 0;
    if (job === 'collect') {
      if (!target || target.at !== 'free' || target.p.y > 0.2 || since > 4.5) {
        if (target && since > 4.5) left.set(target, a.timeS + 15);
        const good = a.balls.filter((b) => b.at === 'free' && b.p.y < 0.12 && b.kind !== (me.who === 'red' ? 'nectarBlue' : 'nectarRed') && Math.abs(b.p.x) < INNER && !underFrame(b.p.x, b.p.z) && !(Math.abs(b.p.x) > INNER - 0.16 && Math.abs(b.p.z) > INNER - 0.16) && (left.get(b) ?? 0) < a.timeS);
        const cost = (b: Ball) => Math.hypot(b.p.x - me.x, b.p.z - me.z) + (b.p.x * (me.who === 'blue' ? -1 : 1) > 0 ? 0.8 : 0);
        target = good.sort((p, q) => cost(p) - cost(q))[0] ?? null;
        since = 0;
      }
      goal = target ? { x: target.p.x, z: target.p.z } : { x: HIVE.pivotX[me.who] * 2.5, z: hive.way * 1.3 };
      face = target ? Math.atan2(-(goal.x - me.x), -(goal.z - me.z)) : null;
    } else {
      goal = { x: HIVE.pivotX[me.who] * 1.3, z: hive.way * 1.34 };
      const near = Math.hypot(goal.x - me.x, goal.z - me.z) < 0.16;
      const to = hive.middle();
      face = Math.atan2(-(to.x - me.x), -(to.z - me.z)) + aimOff;
      if (near && !hive.moving && wait === 0 && Math.abs(wrap(face - me.heading)) < 0.05 && Math.hypot(me.vx, me.vz) < 0.12) {
        launch = speedFor(a, me);
        aimOff = (chance() - 0.5) * 2 * skill.shake;
        wait = 0.35 + skill.think * (0.5 + chance());
      }
    }

    const via = round(me, goal);
    let dx = via.x - me.x, dz = via.z - me.z;
    const far = Math.hypot(dx, dz) || 1;
    const last = via === goal;
    let pace = Math.min(skill.drive, last ? 0.12 + far * (job === 'shoot' ? 0.9 : 1.3) : 1);
    // Something is in the way. Back off a little and come at it from the side.
    stuck = pace > 0.2 && Math.hypot(me.vx, me.vz) < 0.06 && far > 0.15 ? stuck + dt : 0;
    if (stuck > 0.7) { stuck = 0; backOff = 0.5; if (target) left.set(target, a.timeS + 15); target = null; }
    if (backOff > 0) { backOff -= dt; [dx, dz] = [-dx + dz, -dz - dx]; pace = 0.5; }
    if (job === 'shoot' && last && far < 0.05) pace = 0;
    // Turn to face where it drives, so it meets balls with its pick-up.
    const want = face !== null && (job === 'collect' ? far < 0.9 || last : last) ? face : Math.atan2(-dx, -dz);
    const off = wrap(want - me.heading);
    if (job === 'collect' && last && Math.abs(off) > 0.5 && far < 0.5) pace = 0;
    const [fx, fz] = ahead(me.heading);
    const k = pace / (Math.hypot(dx, dz) || 1);
    const forward = (dx * fx + dz * fz) * k, right = (-dx * fz + dz * fx) * k;
    const turn = Math.max(-0.55, Math.min(0.55, off * 1.1));
    const wheels: WheelAsk[] = [forward + right - turn, forward - right + turn, forward - right - turn, forward + right + turn].map((power) => ({ power: Math.max(-1, Math.min(1, power)), coast: false, steady: true }));
    return { wheels, intake: 1, launch };
  };
}

const underFrame = (x: number, z: number) => Math.abs(x) < HIVE.foot.x + 0.12 && Math.abs(z) < HIVE.foot.halfZ + 0.05;

/** A straight line to the goal, or the corner of the frame to go round first. */
function round(me: Robot, goal: { x: number; z: number }): { x: number; z: number } {
  if (!crosses(me.x, me.z, goal.x, goal.z)) return goal;
  let best = goal, least = Infinity;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const c = { x: sx * CORNER.x, z: sz * CORNER.z };
    if (crosses(me.x, me.z, c.x, c.z)) continue;
    const there = Math.hypot(c.x - me.x, c.z - me.z);
    if (there < 0.12) continue;
    const cost = there + Math.hypot(goal.x - c.x, goal.z - c.z) + (crosses(c.x, c.z, goal.x, goal.z) ? 1.5 : 0);
    if (cost < least) { least = cost; best = c; }
  }
  return best;
}
function crosses(x0: number, z0: number, x1: number, z1: number): boolean {
  for (let i = 1; i <= 24; i++) {
    const k = i / 24;
    if (Math.abs(x0 + (x1 - x0) * k) < BLOCK.x - 0.04 && Math.abs(z0 + (z1 - z0) * k) < BLOCK.z - 0.04) return true;
  }
  return false;
}

/** Tries speeds until the ball would come down through the middle of the opening. */
function speedFor(a: Arena, me: Robot): number {
  let first = 0, last = 0;
  for (let s = 4.6; s < 7.2; s += 0.08) if (a.aim(me, s).goes) { first ||= s; last = s; }
  return first ? (first + last) / 2 : 2300 * LAUNCHER.metresPerTick;
}
