import type { WheelAsk } from '../drivetrain';
import { HIVE } from './hive';
import { ahead, INNER, LAUNCHER, wrap, type Arena, type Ball, type Mind, type Robot } from './world';

/* The computer's robots: a partner and the other side. They drive with the same wheels, weight and launcher as
   yours, and only know what a driver could see. Collect, go round the HIVE frame, stand, turn, launch, and again.
   They keep out of each other's way, and out of yours. */

export type Level = 'easy' | 'medium' | 'hard';
export interface Skill {
  /** Part of full stick. */
  drive: number;
  /** Seconds it thinks before each launch and each new trip. */
  think: number;
  /** How far off its aim can be, radians. */
  shake: number;
  /** Balls it collects before it goes to launch. */
  load: number;
  /** Seconds before it starts. */
  late: number;
}
export const SKILLS: Record<Level, Skill> = {
  easy: { drive: 0.4, think: 1.8, shake: 0.2, load: 3, late: 4.5 },
  medium: { drive: 0.6, think: 1, shake: 0.12, load: 3, late: 5.5 },
  hard: { drive: 0.95, think: 0.12, shake: 0.03, load: 4, late: 0.3 },
};

const CORNER = { x: 1.12, z: 1.02 };
/** Places to launch from on its own side: how far across, in metres from the middle toward its wall. */
const STANDS = [0.42, 0.95, -0.1, 1.35] as const;
/** What every computer robot is after, so two never chase one ball or stand on one spot. */
const claims = new WeakMap<Arena, Map<number, { ball: Ball | null; stand: number | null }>>();

export function makeRival(skill: Skill, seed = 11): Mind {
  const chance = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  let job: 'collect' | 'shoot' = 'shoot';
  let target: Ball | null = null;
  let since = 0, wait = skill.late, aimOff = (chance() - 0.5) * 2 * skill.shake, stuck = 0, backOff = 0, veer = 1;
  let ease = { f: 0, r: 0, t: 0 };
  /** Balls it could not get, and when to try them again. */
  const left = new Map<Ball, number>();

  return (a, me) => {
    const dt = 0.02;
    since += dt;
    wait = Math.max(0, wait - dt);
    if (!claims.has(a)) claims.set(a, new Map());
    const all = claims.get(a)!, mine = all.get(me.n) ?? { ball: null, stand: null };
    all.set(me.n, mine);
    const mates = [...all].filter(([n]) => n !== me.n).map(([, c]) => c);
    const others = a.robots.filter((r) => r !== me);
    const hive = a.hives[me.who], out = me.who === 'red' ? -1 : 1;
    if (job === 'shoot' && me.held.length === 0) { job = 'collect'; wait = Math.max(wait, skill.think); target = null; }
    else if (job === 'collect' && me.held.length > 0 && (me.held.length >= skill.load || since > 9)) { job = 'shoot'; since = 0; mine.stand = null; }

    let goal: { x: number; z: number };
    let face: number | null = null;
    let launch = 0;
    if (job === 'collect') {
      mine.stand = null;
      if (!target || target.at !== 'free' || target.p.y > 0.2 || since > 4.5) {
        if (target && since > 4.5) left.set(target, a.timeS + 15);
        const good = a.balls.filter((b) => b.at === 'free' && b.p.y < 0.12 && b.kind !== (me.who === 'red' ? 'nectarBlue' : 'nectarRed') && Math.abs(b.p.x) < INNER && !underFrame(b.p.x, b.p.z)
          && !(Math.abs(b.p.x) > INNER - 0.16 && Math.abs(b.p.z) > INNER - 0.16) && (left.get(b) ?? 0) < a.timeS && !mates.some((m) => m.ball === b));
        // Near is good. A ball another robot is about to take, or one on the far side of the field, is not.
        const cost = (b: Ball) => Math.hypot(b.p.x - me.x, b.p.z - me.z) + (b.p.x * out < 0 ? 0.8 : 0) + (others.some((o) => Math.hypot(b.p.x - o.x, b.p.z - o.z) < 0.6) ? 1.2 : 0);
        target = good.sort((p, q) => cost(p) - cost(q))[0] ?? null;
        since = 0;
      }
      mine.ball = target;
      goal = target ? { x: target.p.x, z: target.p.z } : { x: out * 1.2, z: hive.way * 1.3 };
      face = target ? Math.atan2(-(goal.x - me.x), -(goal.z - me.z)) : null;
    } else {
      mine.ball = target = null;
      const spot = (s: number) => ({ x: out * s, z: hive.way * 1.3 });
      const free = (s: number) => !mates.some((m) => m.stand === s) && !others.some((o) => Math.hypot(spot(s).x - o.x, spot(s).z - o.z) < 0.55);
      if (mine.stand === null || (!free(mine.stand) && Math.hypot(spot(mine.stand).x - me.x, spot(mine.stand).z - me.z) > 0.2)) {
        mine.stand = [...STANDS].filter(free).sort((p, q) => Math.abs(out * p - me.x) - Math.abs(out * q - me.x))[0] ?? STANDS[3];
      }
      goal = spot(mine.stand);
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
    dx /= far; dz /= far;
    // Another robot ahead: go round it, always by the same side, and let the player go first.
    for (const o of others) {
      const ox = o.x - me.x, oz = o.z - me.z, gap = Math.hypot(ox, oz) || 1, inWay = (ox * dx + oz * dz) / gap;
      if (gap > 0.95 || gap > far + 0.35 || inWay < 0.35) continue;
      const push = ((0.95 - gap) / 0.4) * inWay;
      dx += (oz / gap) * push * 1.3 - (ox / gap) * push * 0.5; dz += (-ox / gap) * push * 1.3 - (oz / gap) * push * 0.5;
      if (gap < 0.7) pace = Math.min(pace, o.n === 0 ? 0.22 : 0.35);
    }
    // Something is in the way. Back off a little and come at it from the side.
    stuck = pace > 0.2 && Math.hypot(me.vx, me.vz) < 0.06 && far > 0.15 ? stuck + dt : 0;
    if (stuck > 0.7) { stuck = 0; backOff = 0.6; veer = -veer; if (target) left.set(target, a.timeS + 15); target = null; mine.stand = null; }
    if (backOff > 0) { backOff -= dt; [dx, dz] = [-dx + veer * dz, -dz - veer * dx]; pace = Math.max(0.35, skill.drive * 0.7); }
    if (job === 'shoot' && last && far < 0.05) pace = 0;
    // Before it starts, and while it thinks about a new trip, it stands still.
    const idle = a.timeS < skill.late || (job === 'collect' && wait > 0);
    if (idle) pace = 0;
    // Turn to face where it drives, so it meets balls with its pick-up.
    const want = face !== null && (job === 'collect' ? far < 0.9 || last : last) ? face : Math.atan2(-dx, -dz);
    const off = idle ? 0 : wrap(want - me.heading);
    if (job === 'collect' && last && Math.abs(off) > 0.5 && far < 0.5) pace = 0;
    const [fx, fz] = ahead(me.heading);
    const k = pace / (Math.hypot(dx, dz) || 1);
    const to = { f: (dx * fx + dz * fz) * k, r: (-dx * fz + dz * fx) * k, t: Math.max(-0.55, Math.min(0.55, off * 1.1)) };
    // Hands do not jump from one push to the next.
    ease = { f: ease.f + (to.f - ease.f) * 0.22, r: ease.r + (to.r - ease.r) * 0.22, t: ease.t + (to.t - ease.t) * 0.5 };
    const { f, r, t } = ease;
    const wheels: WheelAsk[] = [f + r - t, f - r + t, f - r - t, f + r + t].map((power) => ({ power: Math.max(-1, Math.min(1, Math.abs(power) < 0.012 ? 0 : power)), coast: false, steady: true }));
    return { wheels, intake: 1, launch, flywheel: job === 'shoot' ? 2200 : 900 };
  };
}

const underFrame = (x: number, z: number) => Math.abs(x) < HIVE.foot.x + 0.12 && Math.abs(z) < HIVE.foot.halfZ + 0.05;

/** A straight line to the goal, or the corner of the frame to go round first. */
function round(me: Robot, goal: { x: number; z: number }): { x: number; z: number } {
  // The frame, grown by half a robot turned a little.
  const block = { x: HIVE.foot.x + 0.28, z: HIVE.foot.halfZ + 0.28 };
  const crosses = (x0: number, z0: number, x1: number, z1: number): boolean => {
    for (let i = 1; i <= 24; i++) {
      const k = i / 24;
      if (Math.abs(x0 + (x1 - x0) * k) < block.x && Math.abs(z0 + (z1 - z0) * k) < block.z) return true;
    }
    return false;
  };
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

/** Tries speeds until the ball would come down through the middle of the opening. */
function speedFor(a: Arena, me: Robot): number {
  let first = 0, last = 0;
  for (let s = 4.6; s < 7.2; s += 0.08) if (a.aim(me, s).goes) { first ||= s; last = s; }
  return first ? (first + last) / 2 : 2300 * LAUNCHER.metresPerTick;
}
