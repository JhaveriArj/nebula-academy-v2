import type { Alliance } from '../biobuzz';
import type { WheelAsk } from '../drivetrain';
import { HIVE } from './hive';
import type { Partner } from './rounds';
import { ahead, FLOWERS, INNER, nectarOf, PARKING, wrap, type Ask, type Ball, type Robot } from './physics';
import { TURRET } from './builds';
import type { Phase } from './rules';
import { flowerPoints, inFlower } from './score';
import type { Arena } from './world';

/* The computer's robots: a partner and the other side. They work the same motors as yours through the same
   physics, and only know what a driver could see. Skill changes how fast they drive, how long they think and how
   well they aim. Nothing else. They keep out of each other's way, and out of yours, and they know the rules. */

export type Level = 'easy' | 'medium' | 'hard' | 'expert';
export const LEVELS: readonly Level[] = ['easy', 'medium', 'hard', 'expert'];
/** What the other side does: score, get in your way, or one of each. */
export type Style = 'offense' | 'defense' | 'mixed';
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
  /** Seconds before the end that it goes to park. */
  park: number;
  /** How late it brakes: more is later. */
  brisk: number;
}
export const SKILLS: Record<Level, Skill> = {
  easy: { drive: 0.37, think: 2, shake: 0.2, load: 3, late: 4.5, park: 9, brisk: 0.9 },
  medium: { drive: 0.6, think: 1, shake: 0.12, load: 3, late: 2.5, park: 10, brisk: 0.9 },
  hard: { drive: 0.82, think: 0.35, shake: 0.05, load: 4, late: 0.6, park: 8, brisk: 1 },
  expert: { drive: 1, think: 0.04, shake: 0.012, load: 4, late: 0.05, park: 5.5, brisk: 1.6 },
};

type Spot = { x: number; z: number };
const CORNER = { x: 1.12, z: 1.02 };
/** Places to launch from on its own side: how far across, in metres from the middle toward its wall. */
const STANDS = [0.42, 0.95, -0.1, 1.35] as const;
interface Claim { ball: Ball | null; stand: number | null; flower: number | null }
/** What every computer robot is after, so two never chase one ball or stand on one spot. */
const claims = new WeakMap<Arena, Map<number, Claim>>();
const chancer = (seed: number) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const gap = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.z - b.z);
const facing = (from: Spot, to: Spot) => Math.atan2(-(to.x - from.x), -(to.z - from.z));
/** The place where this robot's front is against a FLOWER, `off` metres short of it, and the way it faces there. */
export function atFlower(r: { build: { half: number } }, n: number, off = 0): Spot & { heading: number } {
  const f = FLOWERS[n]!, d = 0.062 + r.build.half + 0.002 + off, side = Math.abs(f.x) > Math.abs(f.z);
  const s = { x: side ? f.x - Math.sign(f.x) * d : f.x, z: side ? f.z : f.z - Math.sign(f.z) * d };
  return { ...s, heading: facing(s, f) };
}
const lowest = (a: Arena, n: number) => a.balls.find((b) => b.at === 'free' && b.flower === n && b.p.y < 0.1);

type Job = 'guard' | 'collect' | 'shoot' | 'rob' | 'plant' | 'park' | 'bring' | 'power' | 'ram';
/** In Battle: how often it thinks of ramming, seconds, and how far it goes for a power-up, metres. */
const FIGHT: Record<Level, { every: number; far: number }> = { easy: { every: 16, far: 1.2 }, medium: { every: 10, far: 2 }, hard: { every: 7, far: 3 }, expert: { every: 5, far: 3 } };

export function makeRival(skill: Skill, seed = 11, role: Partner | 'battle' | 'guard' = 'own'): (a: Arena, me: Robot) => Ask {
  const chance = chancer(1 + (seed * 7919) % 2147483646);
  let job: Job = 'shoot', target: Ball | null = null, since = 0, wait = -1, aimOff = 0, speedOff = 1;
  let stuck = 0, backOff = 0, veer = 1, /** Which way a tank robot was driving, and the way back out. */ push0 = 1, out1 = -1, stuckAt: Spot | null = null, ease = { f: 0, r: 0, t: 0 }, launches = 0, spin = 1900, spunAt: Spot | null = null, flee = 0, opened = 0, refill = false, /** Where it last got anywhere, and for how long it has not. */ held0: Spot = { x: 9, z: 9 }, heldS = 0;
  let from: Phase = 'driver';
  /** Balls it could not get, and FLOWERS it gave up on, and when to try them again. */
  const left = new Map<Ball | number, number>();
  const fight = FIGHT[(Object.keys(SKILLS) as Level[]).find((k) => SKILLS[k] === skill) ?? 'medium'];
  let ramAt = 6 + fight.every * chance(), sawPower = -9;
  const shaky = () => { aimOff = (chance() - 0.5) * 2 * skill.shake; speedOff = 1 + (chance() - 0.5) * skill.shake * 0.35; };
  shaky();

  return (a, me) => {
    const dt = 0.02, { referee: ref } = a, official = ref.rules === 'official', { phase } = ref;
    if (wait < 0) wait = phase === 'auto' ? 0.3 + skill.think * 0.4 : skill.late;
    since += dt;
    wait = Math.max(0, wait - dt);
    if (!claims.has(a)) claims.set(a, new Map());
    const all = claims.get(a)!, mine = all.get(me.n) ?? { ball: null, stand: null, flower: null };
    all.set(me.n, mine);
    const mates = [...all].filter(([n]) => n !== me.n).map(([, c]) => c), others = a.robots.filter((r) => r !== me);
    const hive = a.hives[me.who], out = me.who === 'red' ? -1 : 1, own = nectarOf(me.who), theirs = nectarOf(me.who === 'red' ? 'blue' : 'red');
    if (phase !== from) { from = phase; since = 0; target = null; if (phase === 'driver') wait = skill.think * 0.5; }
    const holds = a.has(me), nectar = (me.claw?.kind === own ? 1 : 0) + me.held.filter((b) => b.kind === own).length, late = official && phase === 'driver' && ref.left <= 60;
    const planter = role === 'flowers' || (role === 'own' && me.n % 2 === 1);

    /* ---- what to do now */
    const to = (next: Job) => { if (job === next) return; job = next; since = 0; target = null; mine.stand = mine.flower = null; };
    const roomy = (n: number) => { const top = inFlower(a, n).at(-1); return !top || top.p.y + top.radius < 0.45; };
    const toPlant = () => FLOWERS.map((_, n) => n).filter((n) => roomy(n) && flowerPoints(a, n).owner !== me.who && !mates.some((m) => m.flower === n) && (left.get(n) ?? 0) < a.timeS).sort((p, q) => gap(FLOWERS[p]!, me) - gap(FLOWERS[q]!, me))[0];
    const toRob = () => FLOWERS.map((_, n) => n).filter((n) => lowest(a, n)?.kind === 'pollen' && !mates.some((m) => m.flower === n) && (left.get(n) ?? 0) < a.timeS && (phase !== 'auto' || FLOWERS[n]!.x * out > 0) && !(late && flowerPoints(a, n).owner === me.who)).sort((p, q) => gap(FLOWERS[p]!, me) - gap(FLOWERS[q]!, me))[0];
    // A collector brings balls to where you launch, and launches by itself in Auto, when you are full,
    // or when some are waiting there.
    const spot = { x: out * 0.32, z: hive.way * 1.32 }, brings = role === 'collect' && phase !== 'auto' && others.some((o) => o.who === me.who && a.has(o) < 3) && a.balls.filter((b) => b.at === 'free' && b.p.y < 0.12 && b.kind !== theirs && gap(b.p, spot) < 0.75).length < 2;
    const parkAt = phase === 'auto' ? 6.5 - skill.drive * 2 : skill.park;
    if (job === 'park' && phase === 'driver' && ref.left > skill.park + 1) to('collect');
    // One that defends scores in AUTO, gets in the way after it, and goes for a FLOWER and home at the end.
    const guards = role === 'guard' && phase === 'driver' && ref.left > 38;
    if (guards && job !== 'guard' && holds < 4 && flee <= 0 && since > (job === 'shoot' ? 6 : 0)) to('guard');
    if (job === 'guard' && !guards) to(holds ? 'shoot' : 'collect');
    if (ref.left < parkAt && ref.rules !== 'open') to('park');
    else if (job === 'guard') { /* It stays with it. */ }
    else if (job === 'shoot' && holds === 0) { to(role === 'flowers' && toRob() !== undefined ? 'rob' : 'collect'); wait = Math.max(wait, skill.think); }
    else if (job === 'collect' || job === 'rob') {
      if (late && planter && nectar > 0 && toPlant() !== undefined) to('plant');
      else if (holds >= (brings ? 4 : skill.load) || (holds > 0 && since > 9)) to(brings ? 'bring' : 'shoot');
    } else if (job === 'plant' && opened === 0 && (nectar === 0 || !late || (mine.flower === null && toPlant() === undefined))) to(holds ? 'shoot' : 'collect');
    else if (job === 'bring' && holds === 0) to('collect');

    const game = a.battle, enemy = game ? others[0]! : null;
    if (game && enemy) {
      const w = game.waiting, { safeS, mega } = game.of(enemy), mineNow = game.of(me);
      if (w && sawPower !== w.since && a.timeS - w.since > skill.think) { sawPower = w.since; if (gap(w, me) < fight.far && !mineNow.power) to('power'); }
      if (job === 'power' && (!w || since > 6)) to(holds ? 'shoot' : 'collect');
      // Hit somebody who has balls to lose, when there is less to lose.
      if (job !== 'ram' && job !== 'power' && a.timeS > ramAt && enemy.perk.stun <= 0 && safeS <= 0 && !enemy.perk.shield && a.has(enemy) >= (mega ? 1 : 2) && holds <= 2 && gap(enemy, me) < 1.6 && around(me, enemy, 0) === enemy) to('ram');
      if (job === 'ram' && (since > 2.2 || enemy.perk.shield || enemy.perk.stun > 0 || (since > 0.4 && gap(enemy, me) < me.build.half + enemy.build.half + 0.02))) { ramAt = a.timeS + fight.every * (0.6 + chance() * 0.8); to(holds ? 'shoot' : 'collect'); }
    }

    let goal: Spot = me, face: number | null = null, feeder = 0, intake = 1, arm = 0, open = false, near = 0.05, slow = 1, barrel = 0;
    if (job === 'collect') {
      if (!target || target.at !== 'free' || target.flower >= 0 || target.p.y > 0.2 || since > 4.5) {
        if (target && since > 4.5) left.set(target, a.timeS + 15);
        const good = a.balls.filter((b) => b.at === 'free' && b.flower < 0 && b.p.y < 0.12 && b.kind !== theirs && Math.abs(b.p.x) < INNER && Math.abs(b.p.z) < INNER && !underFrame(b.p.x, b.p.z) && (phase !== 'auto' || b.p.x * out > 0.25)
          && !(Math.abs(b.p.x) > INNER - 0.16 && Math.abs(b.p.z) > INNER - 0.16) && !FLOWERS.some((f) => gap(f, b.p) < 0.17) && (left.get(b) ?? 0) < a.timeS && !mates.some((m) => m.ball === b));
        // Near is good. A ball another robot is about to take, or one on the far side of the field, is not.
        const cost = (b: Ball) => gap(b.p, me) + (b.p.x * out < 0 ? 0.8 : 0) + (others.some((o) => gap(b.p, o) < 0.6) ? 1.2 : 0) - (official && planter && b.kind === own && phase === 'driver' && ref.left < 80 ? 2 : 0);
        target = good.sort((p, q) => cost(p) - cost(q))[0] ?? null;
        since = 0;
        // Nothing near on the floor: a FLOWER has POLLEN at the bottom.
        const n = !target || cost(target) > 1.3 ? toRob() : undefined;
        if (n !== undefined && (!target || gap(FLOWERS[n]!, me) < cost(target) - 0.3)) to('rob');
      }
      mine.ball = target;
      goal = target ? { x: target.p.x, z: target.p.z } : { x: out * 1.2, z: hive.way * 1.3 };
      face = target ? facing(me, goal) : null;
    }
    if (job === 'guard') {
      // Whoever has the most balls is on the way to launch. Stand on that way, and move with them.
      const mark = others.filter((o) => o.who !== me.who).sort((p, q) => a.has(q) - a.has(p) || gap(p, me) - gap(q, me))[0];
      if (mark) {
        const h = a.hives[mark.who], stand = { x: HIVE.pivotX[mark.who], z: h.way * 1.32 }, far = gap(mark, stand) || 1, lead = Math.min(0.62, far * 0.7);
        goal = { x: mark.x + mark.vx * 0.3 + ((stand.x - mark.x) / far) * lead, z: mark.z + mark.vz * 0.3 + ((stand.z - mark.z) / far) * lead };
        const reach = INNER - me.build.half - 0.03;
        goal = { x: Math.max(-reach, Math.min(reach, goal.x)), z: Math.max(-reach, Math.min(reach, goal.z)) };
        face = facing(me, mark); intake = 0; near = 0.08;
        // A robot that is putting NECTAR in a FLOWER is left alone.
        if (mark.arm > 0.3) goal = me;
      } else to('collect');
    }
    if (job === 'power' && game?.waiting) goal = { x: game.waiting.x, z: game.waiting.z };
    if (job === 'ram' && enemy) { goal = { x: enemy.x + enemy.vx * 0.25, z: enemy.z + enemy.vz * 0.25 }; near = 0; }
    if (job !== 'collect') mine.ball = target = null;
    if (job === 'rob') {
      mine.flower ??= toRob() ?? null;
      const n = mine.flower;
      if (n === null || !lowest(a, n) || since > 7) { if (n !== null && since > 7) left.set(n, a.timeS + 12); mine.flower = null; if (toRob() === undefined || since > 7) to(holds ? 'shoot' : 'collect'); goal = me; }
      else ({ goal, face, slow } = upTo(me, n));
    } else if (job === 'plant') {
      mine.flower ??= toPlant() ?? null;
      const n = mine.flower;
      if (n === null) { goal = me; opened = 0; } else {
        ({ goal, face, slow } = upTo(me, n));
        // The claw takes a ball only on the way up, so after one is placed the arm goes down for the next.
        if (me.arm < 0.02) refill = false; else if (!me.claw && !opened && me.arm > 0.28) refill = true;
        arm = (gap(me, FLOWERS[n]!) < 1.1 && !refill) || opened > 0 ? 1 : 0;
        // Wait for the arm a step away, then roll up to the FLOWER and let go.
        if (me.arm < 0.98 && !opened) goal = atFlower(me, n, 0.12);
        const at = a.clawAt(me), f = FLOWERS[n]!;
        if (opened > 0) { opened += dt; open = true; if (opened > 0.7) { opened = 0; mine.flower = null; since = 0; arm = 0; } }
        else if (me.claw && me.arm > 0.98 && gap(at, f) < 0.016 + skill.shake * 0.05 && Math.hypot(me.vx, me.vz) < 0.05) { open = true; opened = dt; }
        else if (since > 9) { left.set(n, a.timeS + 10); mine.flower = null; since = 0; }
      }
    } else if (job === 'park') {
      const zone = PARKING[me.who], side = others.some((o) => o.who === me.who && o.n < me.n) ? 1 : -1;
      goal = { x: out * (INNER - me.build.half - 0.05), z: (zone.z0 + zone.z1) / 2 + side * 0.24 };
      if (gap(goal, me) < 0.1) goal = me;
    } else if (job === 'bring') {
      goal = { x: out * 1.0, z: hive.way * 1.25 };
      face = facing(goal, { x: out * 0.32, z: hive.way * 1.32 });
      if (gap(goal, me) < 0.2 && Math.abs(wrap(face - me.heading)) < 0.2) { intake = -1; goal = me; }
    } else if (job === 'shoot') {
      const spot = (s: number) => ({ x: out * s, z: hive.way * 1.3 });
      const free = (s: number) => !mates.some((m) => m.stand === s) && !others.some((o) => gap(spot(s), o) < 0.55) && (phase !== 'auto' || s > 0.3);
      if (mine.stand === null || (!free(mine.stand) && gap(spot(mine.stand), me) > 0.2)) mine.stand = [...STANDS].filter(free).sort((p, q) => Math.abs(out * p - me.x) - Math.abs(out * q - me.x))[0] ?? STANDS[3];
      goal = spot(mine.stand);
      const there = gap(goal, me) < 0.16, middle = hive.middle();
      face = facing(me, middle) + aimOff;
      if (there) near = 0.16;
      if (there && (!spunAt || gap(spunAt, me) > 0.03)) { spunAt = { x: me.x, z: me.z }; spin = spinFor(a, me) * speedOff; }
      if (me.launches > launches) { launches = me.launches; shaky(); spunAt = null; wait = 0.1 + skill.think * (0.5 + chance()); }
      // One with a turret lets that do the turning.
      if (me.build.turret && Math.abs(wrap(face - me.heading)) < TURRET.rangeRad / 2 - 0.15) { barrel = wrap(face - me.heading); face = null; }
      if (there && !hive.moving && wait === 0 && Math.abs(wrap(facing(me, middle) + aimOff - me.heading - me.turret)) < 0.05 && Math.hypot(me.vx, me.vz) < 0.12 && Math.abs(me.flywheel - spin) < 70) feeder = 1;
    }

    /* ---- how to get there */
    // Pinning somebody is a foul. Back right away until the count is over.
    const pin = ref.pinLeft(me.n), held = ref.pinned(me.n) === null ? null : a.robots[ref.pinned(me.n)!]!;
    if (pin !== null && pin < 2.7 && held) flee = 3.2;
    // The count is over, so there is nobody left to back away from.
    if (!held) flee = 0;
    if ((job === 'guard' || job === 'collect') && goal !== me && inFrame(goal)) goal = beside(goal);
    const via = around(me, goal, phase === 'auto' ? out : 0);
    let dx = via.x - me.x, dz = via.z - me.z;
    const far = Math.hypot(dx, dz) || 1, last = via === goal;
    let pace = job === 'ram' ? Math.min(1, skill.drive + 0.35) : Math.min(skill.drive, last && job !== 'power' ? 0.12 + far * (job === 'collect' ? 1.44 : 1) * skill.brisk : 1) * slow;
    dx /= far; dz /= far;
    // Another robot ahead: go round it, always by the same side, and let the player go first.
    for (const o of job === 'ram' ? [] : job === 'guard' ? others.filter((o) => o.who === me.who) : others) {
      const ox = o.x - me.x, oz = o.z - me.z, space = Math.hypot(ox, oz) || 1, inWay = (ox * dx + oz * dz) / space;
      if (space > 0.95 || space > far + 0.35 || inWay < 0.35) continue;
      const push = ((0.95 - space) / 0.4) * inWay;
      dx += (oz / space) * push * 1.3 - (ox / space) * push * 0.5; dz += (-ox / space) * push * 1.3 - (oz / space) * push * 0.5;
      if (space < 0.7) pace = Math.min(pace, o.mind === null && o.who === me.who ? 0.22 : 0.35);
    }
    // Ramming a FLOWER is against the rules, so slow down near one.
    for (const f of FLOWERS) { const d = gap(f, me); if (d < 0.75 && ((f.x - me.x) * dx + (f.z - me.z) * dz) / d > 0.6) pace = Math.min(pace, 0.45); }
    if (flee > 0 && held) { flee -= dt; [dx, dz] = clearWay(me, held, others); pace = gap(held, me) < 1.25 ? Math.max(0.7, skill.drive) : 0; }
    // Something is in the way. Back off a little and come at it from the side.
    stuck = pace > 0.1 && Math.hypot(me.vx, me.vz) < 0.05 && (far > 0.12 || flee > 0) ? stuck + dt : 0;
    // Somebody stands in the lane. Waiting does not help, so back out and try another way.
    if (job !== 'shoot' || goal === me || far < 0.2 || gap(held0, me) > 0.2) { held0 = { x: me.x, z: me.z }; heldS = 0; } else heldS += dt;
    if (heldS > 3.5 + skill.think * 2) { heldS = 0; stuck = 9; }
    if (stuck > (job === 'rob' || job === 'plant' ? 1.6 : 0.7)) { stuck = 0; backOff = 0.6; veer = -veer; out1 = stuckAt && gap(stuckAt, me) < 0.05 ? -out1 : push0 < 0 ? 1 : -1; stuckAt = { x: me.x, z: me.z }; if (target) left.set(target, a.timeS + 15); if (mine.flower !== null && !opened) left.set(mine.flower, a.timeS + 6); target = null; mine.stand = null; if (!opened) mine.flower = null; }
    if (backOff > 0) { backOff -= dt; [dx, dz] = [-dx + veer * dz, -dz - veer * dx]; pace = Math.max(0.35, skill.drive * 0.7); }
    if (flee <= 0 && (goal === me || (last && far < near && (job === 'shoot' || job === 'park' || job === 'guard')))) pace = 0;
    // Before it starts, and while it thinks about a new trip, it stands still.
    const idle = (wait > 0 && (job === 'collect' || (job === 'shoot' && me.launches === 0 && phase !== 'auto' && a.timeS < skill.late))) && flee <= 0;
    if (idle) pace = 0;
    // Turn to face where it drives, so it meets balls with its pick-up.
    const want = face !== null && (job === 'collect' ? far < 0.9 || last : last) ? face : pace > 0 ? Math.atan2(-dx, -dz) : me.heading;
    const off = idle || flee > 0 ? 0 : wrap(want - me.heading);
    if (job === 'collect' && last && Math.abs(off) > 0.5 && far < 0.5) pace = 0;
    const [fx, fz] = ahead(me.heading), k = pace / (Math.hypot(dx, dz) || 1);
    const push = { f: (dx * fx + dz * fz) * k, r: (-dx * fz + dz * fx) * k, t: Math.max(-0.55, Math.min(0.55, off * 1.1)) };
    if (me.build.drive.tank) Object.assign(push, tankPush(me, Math.atan2(-dx, -dz), pace, face !== null && last && far < 0.5 ? face : null, off, far, near));
    if (me.build.drive.tank) { if (backOff > 0) Object.assign(push, { f: out1 * Math.max(0.4, skill.drive * 0.7), r: 0, t: veer * 0.3 });
      // Away from a robot it is pinning: whichever end points away goes first, with no time spent turning round.
      else if (flee > 0 && pace > 0) { const e = wrap(Math.atan2(-dx, -dz) - me.heading), s = Math.cos(e) >= 0 ? 1 : -1; Object.assign(push, { f: s * pace, r: 0, t: Math.max(-0.4, Math.min(0.4, wrap(s > 0 ? e : e + Math.PI) * 0.6)) }); }
      else if (Math.abs(push.f) > 0.05) push0 = push.f; }
    // Hands do not jump from one push to the next.
    ease = { f: ease.f + (push.f - ease.f) * 0.22, r: ease.r + (push.r - ease.r) * 0.22, t: ease.t + (push.t - ease.t) * 0.5 };
    const { f, r, t } = ease;
    const wheels: WheelAsk[] = [f + r - t, f - r + t, f - r - t, f + r + t].map((power) => ({ power: Math.max(-1, Math.min(1, Math.abs(power) < 0.012 ? 0 : power)), coast: false, steady: true }));
    return { wheels, intake, feeder, spin: job === 'shoot' ? spin : 900, arm, open, turret: 0.5 + barrel / TURRET.rangeRad };
  };
}

/** A tank robot cannot slide. It turns to where it is going and drives there, or backs up when that is behind it. */
function tankPush(me: Robot, way: number, pace: number, face: number | null, off: number, far: number, near: number): { f: number; r: number; t: number } {
  const turn = (e: number) => (Math.abs(e) < 0.03 ? 0 : Math.max(-0.7, Math.min(0.7, e * 1.5 + Math.sign(e) * 0.12)));
  if (pace === 0 || (face !== null && far < near)) return { f: 0, r: 0, t: turn(off) };
  let e = wrap(way - me.heading), sign = 1;
  if (Math.abs(e) > Math.PI / 2 && ((face !== null && Math.abs(wrap(face - me.heading)) < 1) || far < 0.35)) { e = wrap(e + Math.PI); sign = -1; }
  return { f: sign * pace * Math.max(0, Math.cos(e) - 0.35) / 0.65, r: 0, t: turn(e) };
}

/** Line up a step away from a FLOWER, then go straight in, gently. */
function upTo(me: Robot, n: number): { goal: Spot; face: number; slow: number } {
  const spot = atFlower(me, n), step = atFlower(me, n, 0.25), f = FLOWERS[n]!, side = Math.abs(f.x) > Math.abs(f.z);
  const off = Math.abs(side ? me.z - f.z : me.x - f.x), turned = Math.abs(wrap(spot.heading - me.heading)), close = gap(me, spot) < 0.4;
  if (close && off < (me.build.drive.tank ? 0.075 : 0.05) && turned < 0.12) { const d = atFlower(me, n, -0.02); return { goal: { x: d.x, z: d.z }, face: spot.heading, slow: 1 }; }
  return { goal: step, face: spot.heading, slow: 1 };
}

/** The way that gets it farthest from a robot it is pinning, clear of the walls, the HIVE and everybody else. */
function clearWay(me: Robot, from: Spot, others: readonly Robot[]): [x: number, z: number] {
  let best: [number, number] = [0, 0], most = -Infinity;
  for (let i = 0; i < 16; i++) {
    const h = (i * Math.PI) / 8, [x, z] = ahead(h), to = { x: me.x + x * 0.75, z: me.z + z * 0.75 }, reach = INNER - me.build.half, over = Math.max(0, Math.abs(to.x) - reach) + Math.max(0, Math.abs(to.z) - reach);
    let good = gap(to, from) - over * 2 - (Math.abs(to.x) < HIVE.foot.x + 0.25 && Math.abs(to.z) < HIVE.foot.halfZ + 0.25 ? 1.2 : 0);
    for (const o of others) if (gap(to, o) < 0.5) good -= 0.5;
    // A tank robot loses time when it has to turn first.
    if (me.build.drive.tank) good -= 0.5 * (1 - Math.abs(Math.cos(wrap(h - me.heading))));
    if (good > most) { most = good; best = [x, z]; }
  }
  return best;
}

const underFrame = (x: number, z: number) => Math.abs(x) < HIVE.foot.x + 0.12 && Math.abs(z) < HIVE.foot.halfZ + 0.05;

/** The frame, grown by half a robot turned a little. */
const FRAME = { x: HIVE.foot.x + 0.28, z: HIVE.foot.halfZ + 0.28 };
const inFrame = (p: Spot) => Math.abs(p.x) < FRAME.x && Math.abs(p.z) < FRAME.z;
/** The nearest place beside the frame where a robot fits. */
const beside = (p: Spot): Spot => (FRAME.x - Math.abs(p.x) < FRAME.z - Math.abs(p.z) ? { x: (Math.sign(p.x) || 1) * (FRAME.x + 0.01), z: p.z } : { x: p.x, z: (Math.sign(p.z) || 1) * (FRAME.z + 0.01) });

/** A straight line to the goal, or the corner of the frame to go round first. `only` keeps it on one side of the field. */
function around(me: Robot, goal: Spot, only: number): Spot {
  const crosses = (x0: number, z0: number, x1: number, z1: number, block: Spot = FRAME): boolean => {
    for (let i = 1; i <= 24; i++) {
      const k = i / 24;
      if (Math.abs(x0 + (x1 - x0) * k) < block.x && Math.abs(z0 + (z1 - z0) * k) < block.z) return true;
    }
    return false;
  };
  // Pushed in between the feet of the HIVE: the two ends are open, so go out by the nearer one.
  if (Math.abs(me.x) < HIVE.foot.x && Math.abs(me.z) < HIVE.foot.halfZ) return { x: 0, z: (Math.sign(me.z) || 1) * CORNER.z };
  // Beside the feet, with the frame between it and the goal: straight out, then round.
  if (inFrame(me) && !inFrame(goal) && crosses(me.x, me.z, goal.x, goal.z, { x: HIVE.foot.x + 0.1, z: HIVE.foot.halfZ + 0.1 })) return Math.abs(me.x) < HIVE.foot.x ? { x: me.x, z: Math.sign(me.z) * CORNER.z } : { x: Math.sign(me.x) * CORNER.x, z: me.z };
  if (!crosses(me.x, me.z, goal.x, goal.z)) return goal;
  let best = goal, least = Infinity;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const c = { x: sx * CORNER.x, z: sz * CORNER.z };
    if (only && sx !== only) continue;
    if (crosses(me.x, me.z, c.x, c.z)) continue;
    const there = Math.hypot(c.x - me.x, c.z - me.z);
    if (there < 0.12) continue;
    const cost = there + Math.hypot(goal.x - c.x, goal.z - c.z) + (crosses(c.x, c.z, goal.x, goal.z) ? 1.5 : 0);
    if (cost < least) { least = cost; best = c; }
  }
  return best;
}

/** Tries launcher speeds until the ball would come down through the middle of the opening. */
export function spinFor(a: Arena, me: Robot): number {
  let first = 0, last = 0;
  for (let s = 1650; s < 2750; s += 35) if (a.aim(me, s).goes) { first ||= s; last = s; } else if (first) break;
  return first ? (first + last) / 2 : 2150;
}

/** The person beside the field for a computer side. They send in NECTAR when it is unlocked and there is room for it. */
export function makePerson(who: Alliance, skill: Skill, seed: number): (a: Arena) => void {
  const chance = chancer(1 + (seed * 104729) % 2147483646);
  let wait = 1;
  return (a) => {
    if (a.referee.phase !== 'driver') return;
    wait -= 0.02;
    if (wait > 0 || !a.referee.unlocked(who)) return;
    wait = 0.4 + skill.think * (0.5 + chance());
    // Two waiting on the floor are enough, until the last minute.
    const zone = PARKING[who], waiting = a.balls.filter((b) => b.at === 'free' && b.kind === nectarOf(who) && b.p.x > zone.x0 - 0.3 && b.p.x < zone.x1 + 0.3 && b.p.z > zone.z0 && b.p.z < zone.z1).length;
    if (waiting < (a.referee.flowersOpen ? 3 : 2)) a.referee.send(who);
  };
}
