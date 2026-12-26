import { BUILDS, MAKES, TURRET, type Make } from './builds';
import { HIVE } from './hive';
import { makeRival, SKILLS, type Level } from './rival';
import type { GamepadState } from '../simulation';
import { ahead, FLOWERS, INNER, PARKING, touches, wrap, type Arena, type Entry, type Setup } from './world';

/* What there is to do in the arena. Each round sets out the field and says when it is over. */

export const DRILLS = ['pickup', 'gates', 'slide', 'rings', 'lights', 'tip', 'shots', 'flower', 'moving', 'twice'] as const;
export type DrillId = (typeof DRILLS)[number];
export type RoundId = 'free' | 'first' | 'match' | 'full' | 'cup' | 'rush' | 'auto' | 'versus' | 'together' | DrillId;
export const isDrill = (id: RoundId): id is DrillId => (DRILLS as readonly string[]).includes(id);
export const isMatch = (id: RoundId): boolean => ['match', 'full', 'cup', 'auto', 'versus', 'together'].includes(id);
export const hasTwo = (id: RoundId): boolean => id === 'versus' || id === 'together';

export const MATCH_S = 120, AUTO_S = 30, GAP_S = 8;
/** How long before the end the FLOWERS open. */
const FLOWER_S = 60;
/** How long before the end the screen says to park. */
const PARK_S = 10;
/** A TIP rush starts with this long, and each TIP adds a little less than the one before. */
export const RUSH_S = 60;
export const rushBonus = (tips: number): number => Array.from({ length: tips }, (_, i) => Math.max(3, 15 - i * 3)).reduce((a, b) => a + b, 0);
/** The Cup: three matches in a row, each against a better driver. */
export const CUP: readonly Level[] = ['easy', 'medium', 'hard'];

const LOOSE = [[-0.75, 0.62], [-1.12, 0.2], [-1.0, 1.55], [0.1, 1.25], [0.62, 1.3], [1.2, 0.95], [-1.25, -0.45], [-0.5, -1.2], [0.4, -1.1], [1.25, -0.5]] as const;
type Spot = { x: number; z: number };
type Gate = Spot & { turn: number };
const SIDE = Math.PI / 2;
/** The gates to go through: the middle, and which way the way through points. */
const GATES: Partial<Record<RoundId, readonly Gate[]>> = {
  gates: [{ x: -1.1, z: 0.75, turn: 0 }, { x: -1.1, z: -0.65, turn: 0 }, { x: -0.35, z: -1.2, turn: SIDE }, { x: 0.75, z: -1.2, turn: SIDE }, { x: 1.15, z: 0.1, turn: 0 }, { x: 0.45, z: 1.25, turn: SIDE }],
  slide: [{ x: -0.7, z: 1.2, turn: SIDE }, { x: 0, z: 1.2, turn: SIDE }, { x: 0.7, z: 1.2, turn: SIDE }, { x: 0.35, z: 1.2, turn: SIDE }, { x: -0.35, z: 1.2, turn: SIDE }],
};
const GATE_HALF = 0.42;
/** How near the middle of a ring counts as in it. */
const STOP_R = 0.2;
/** Places to stop on, and places to turn to. */
const STOPS: Partial<Record<RoundId, readonly Spot[]>> = {
  rings: [{ x: -1.15, z: 0.1 }, { x: -1.0, z: -1.2 }, { x: 0.6, z: -1.2 }, { x: 1.15, z: 0.4 }],
  first: [{ x: -1.25, z: 0.95 }],
};
/** The first drive: three balls in a line from the ring to where you launch, and how gently it drives. */
const LINE: readonly (readonly [number, number])[] = [[-0.77, 1.185], [-0.65, 1.22], [-0.53, 1.255]];
const GENTLE = { drive: 0.25, turn: 0.35 };
const FIRST_R = 0.15, NEAR_HIVE = 0.25;
const FACES: readonly Spot[] = [{ x: 0.9, z: 1.1 }, { x: -1.1, z: -0.9 }, { x: -1.7, z: 1.1 }, { x: -0.3, z: 1.7 }, { x: -1.7, z: 0.3 }];

const SETUPS: Record<RoundId, Setup> = {
  free: { loose: LOOSE, preload: 4, start: { x: -0.75, z: 1.35, heading: 0 } },
  first: { bare: true, preload: 0, loose: LINE, start: { x: -1.25, z: 1.5, heading: 0 } },
  pickup: { bare: true, preload: 0, loose: [[-0.95, 0.55], [-1.15, -0.55], [-0.35, -1.25], [0.75, -1.15], [1.2, 0.2], [0.55, 1.2]], start: { x: -0.95, z: 1.4, heading: 0 } },
  gates: { bare: true, preload: 0, start: { x: -1.1, z: 1.45, heading: 0 } },
  slide: { bare: true, preload: 0, start: { x: -1.25, z: 1.2, heading: 0 } },
  rings: { bare: true, preload: 0, start: { x: -1.15, z: 1.4, heading: 0 } },
  lights: { bare: true, preload: 0, start: { x: -1.1, z: 1.1, heading: 0 } },
  tip: { bare: true, preload: 3, start: { x: -1.25, z: 0.3, heading: 0 } },
  shots: { bare: true, preload: 4, loose: [[-1.1, 1.1], [-0.9, 0.95], [0.4, 1.2], [0.6, 1.4], [0.75, 1.1], [-1.2, 1.4]], start: { x: -1.25, z: -0.9, heading: Math.PI } },
  flower: { bare: true, preload: 0, start: { x: -0.95, z: 1.4, heading: 0 } },
  moving: { bare: true, preload: 4, loose: [[-1.0, 0.7], [-0.7, 1.55], [0.4, 1.5], [0.9, 1.2], [1.0, 0.7], [0, 0.95]], start: { x: -1.3, z: 1.25, heading: 0 } },
  twice: { loose: [...LOOSE, [-0.85, 1.05], [0.95, 1.4], [-1.4, 0.7], [1.45, 0.4], [0.05, -1.4]], preload: 4, start: { x: -0.95, z: 1.4, heading: 0 } },
  rush: { loose: [...LOOSE, [-0.85, 1.05], [0.95, 1.4], [-1.4, 0.7], [1.45, 0.4], [0.05, -1.4]], preload: 4, start: { x: -0.95, z: 1.4, heading: 0 } },
  auto: { loose: LOOSE }, cup: { loose: LOOSE }, match: { loose: LOOSE }, full: { loose: LOOSE }, versus: { loose: LOOSE }, together: { loose: LOOSE },
};

/** Everything the player picked before a round. */
export interface Picks { make: Make; make2: Make; level: Level }
export function setupFor(id: RoundId, { make, make2, level }: Picks): Setup {
  if (!isMatch(id)) return { ...SETUPS[id], make };
  // In a match everybody begins against their own wall, so driving off it earns LEAVE.
  const wall = (m: Make) => INNER - BUILDS[m].half - 0.003;
  const red = (m: Make, x: number) => ({ x, z: wall(m), heading: 0 }), blue = (m: Make, x: number) => ({ x, z: -wall(m), heading: Math.PI });
  // The computer's robots are the two makes you did not pick.
  const [a, b] = MAKES.filter((m) => m !== make) as [Make, Make];
  const they = (m: Make, x: number, n: number): Entry => ({ who: 'blue', make: m === 'turret' ? 'quick' : m, start: blue(m === 'turret' ? 'quick' : m, x), mind: makeRival(SKILLS[level], 100 + n * 37) });
  const others: Entry[] = id === 'auto' ? [] : id === 'match' || id === 'cup' ? [they(a, 0.95, 1)]
    : id === 'versus' ? [{ who: 'blue', make: make2, start: blue(make2, 0.95) }]
    : id === 'together' ? [{ who: 'red', make: make2, start: red(make2, -0.2) }, they(a, 0.95, 1), they(b, 0.2, 2)]
    : [{ who: 'red', make: a === 'turret' ? b : a, start: red(a === 'turret' ? b : a, -0.2), mind: makeRival(SKILLS[level], 71) }, they(a, 0.95, 1), they(b, 0.2, 2)];
  return { ...SETUPS[id], make, start: red(make, -0.95), others };
}

export interface Progress { done: number; of: number; over: boolean }
export type Phase = 'auto' | 'gap' | 'driver';
export interface Marks { gates: (Gate & { state: 'done' | 'next' | 'later' })[]; ring: (Spot & { on: boolean }) | null; post: Spot | null }

export class Round {
  /** Seconds since it began. Drills begin at the first push of the controls. */
  clock = 0;
  running = false;
  over = false;
  /** Gates, stops, faces or steps done, or launches in a row. */
  passed = 0;
  /** Seconds in the right place. */
  private held = 0;
  private was: Spot | null = null;
  /** The step of the first drive is done, and the sticks have not been let go yet. */
  waiting = false;

  constructor(readonly id: RoundId) {}

  get phase(): Phase { return this.id === 'auto' ? 'auto' : this.id !== 'full' ? 'driver' : this.clock < AUTO_S ? 'auto' : this.clock < AUTO_S + GAP_S ? 'gap' : 'driver'; }
  /** Seconds left on the clock in this part of a match. */
  get left(): number {
    if (this.id === 'rush') return Math.max(0, RUSH_S + rushBonus(this.passed) - this.clock);
    const c = this.clock, before = this.id === 'full' ? AUTO_S + GAP_S : 0;
    return Math.max(0, this.phase === 'auto' ? AUTO_S - c : this.phase === 'gap' ? before - c : before + MATCH_S - c);
  }

  /** The last seconds of a match, when the thing to do is park. */
  get parking(): boolean { return isMatch(this.id) && this.phase === 'driver' && this.left <= PARK_S && !this.over; }

  /** The first drive is gentle until its last step. Each step ends with the robot standing still, until the
      sticks are let go, so a held key never carries it past the place it was sent to. */
  ease(pad: GamepadState): GamepadState {
    if (this.id !== 'first') return pad;
    const { left_stick_x: x, left_stick_y: y, right_stick_x: turn, right_stick_y: up } = pad;
    if (Math.max(Math.abs(x), Math.abs(y), Math.abs(turn), Math.abs(up)) < 0.1) this.waiting = false;
    const k = this.waiting ? { drive: 0, turn: 0 } : this.passed < this.of - 1 ? GENTLE : { drive: 1, turn: 1 };
    return { ...pad, left_stick_x: x * k.drive, left_stick_y: y * k.drive, right_stick_x: turn * k.turn, right_stick_y: up * k.turn };
  }

  /** Call after every tick. `touched` is true once the player has done something. */
  after(a: Arena, dt: number, touched: boolean): void {
    const { id } = this, me = a.me;
    if (this.over || id === 'free') return;
    this.running ||= touched || isMatch(id);
    if (!this.running) return;
    this.clock += dt;
    if (isMatch(id)) {
      a.flowersOpen = this.phase === 'driver' && this.left <= FLOWER_S;
      if ((this.phase === 'driver' || id === 'auto') && this.left <= 0) this.over = true;
      return;
    }
    if (id === 'rush') { this.passed = a.hives.red.tips; if (this.left <= 0) this.over = true; return; }
    const mine = a.events.filter((e) => e.by === 0);
    const stay = (yes: boolean, s: number): boolean => { this.held = yes ? this.held + dt : 0; if (this.held < s) return false; this.held = 0; return true; };
    const on = (s: Spot, r: number) => Math.hypot(s.x - me.x, s.z - me.z) < r;
    const slow = Math.hypot(me.vx, me.vz) < 0.12;
    if (id === 'pickup' || id === 'flower') this.passed = me.held.length;
    if (id === 'shots') for (const e of mine) { if (e.kind === 'in') this.passed++; if (e.kind === 'miss') this.passed = 0; }
    if (id === 'moving') for (const e of mine) if (e.kind === 'in' && e.moving) this.passed++;
    if (id === 'tip' || id === 'twice') this.passed = a.hives.red.tips;
    if (id === 'rings' && stay(on(STOPS.rings![this.passed]!, STOP_R) && slow, 0.35)) this.passed++;
    if (id === 'lights') { const to = FACES[this.passed]!; if (stay(Math.abs(wrap(Math.atan2(-(to.x - me.x), -(to.z - me.z)) - me.heading)) < 0.12 && Math.abs(me.turning) < 0.6, 0.2)) this.passed++; }
    if (id === 'gates' || id === 'slide') this.through(me, GATES[id]!);
    if (id === 'first') {
      const spot = launchSpot(a), was = this.passed, [bx, bz] = LINE[1]!;
      if (this.passed === 0 && on(STOPS.first![0]!, FIRST_R)) this.passed = 1;
      else if (this.passed === 1 && (me.held.length >= 3 || Math.abs(wrap(Math.atan2(-(bx - me.x), -(bz - me.z)) - me.heading)) < 0.12)) this.passed = 2;
      else if (this.passed === 2 && me.held.length >= 3) this.passed = 3;
      else if (this.passed === 3 && on(spot, NEAR_HIVE)) this.passed = 4;
      if (this.passed > was) this.waiting = true;
      if (a.hives.red.tips > 0) this.passed = 5;
    }
    if (this.passed >= this.of) this.over = true;
  }

  private through(me: { x: number; z: number; heading: number }, gates: readonly Gate[]): void {
    const now = { x: me.x, z: me.z }, g = gates[this.passed]!, [fx, fz] = ahead(g.turn);
    if (this.was) {
      const side = (p: Spot) => (p.x - g.x) * fx + (p.z - g.z) * fz;
      const along = Math.abs(-(now.x - g.x) * fz + (now.z - g.z) * fx);
      // Either way through counts. Sliding means the front still faces the HIVE.
      if (Math.sign(side(this.was)) !== Math.sign(side(now)) && along < GATE_HALF && (this.id !== 'slide' || Math.abs(wrap(me.heading)) < 0.6)) this.passed++;
    }
    this.was = now;
  }

  get of(): number { return { free: 0, match: 0, full: 0, cup: 0, rush: 0, auto: 0, versus: 0, together: 0, first: 5, pickup: 4, gates: 6, slide: 5, rings: 4, lights: 5, tip: 1, shots: 3, flower: 4, moving: 2, twice: 2 }[this.id]; }
  progress(): Progress { return { done: Math.min(this.passed, this.of), of: this.of, over: this.over }; }

  /** What to draw on the floor for this round. */
  marks(a: Arena): Marks {
    const n = this.passed, stop = STOPS[this.id]?.[n], me = a.me;
    if (this.parking) {
      const zone = PARKING[me.who], x = (zone.x0 + zone.x1) / 2, reach = INNER - me.build.half;
      return { gates: [], post: null, ring: { x: Math.max(-reach, Math.min(reach, x)), z: (zone.z0 + zone.z1) / 2, on: touches(me.x, me.z, me.build.half, zone) } };
    }
    return {
      gates: (GATES[this.id] ?? []).map((g, i) => ({ ...g, state: i < n ? 'done' : i === n ? 'next' : 'later' })),
      ring: stop ? { ...stop, on: Math.hypot(stop.x - a.me.x, stop.z - a.me.z) < (this.id === 'first' ? FIRST_R : STOP_R) } : null,
      post: this.id === 'first' && n === 1 ? { x: LINE[1]![0], z: LINE[1]![1] } : this.id === 'lights' ? FACES[n] ?? null : this.id === 'flower' && a.me.held.length < 4 ? nearFlower(a) : null,
    };
  }
}

function nearFlower(a: Arena): Spot | null {
  const full = FLOWERS.filter((_, i) => a.balls.some((b) => b.at === 'flower' && b.flower === i));
  return full.sort((p, q) => Math.hypot(p.x - a.me.x, p.z - a.me.z) - Math.hypot(q.x - a.me.x, q.z - a.me.z))[0] ?? null;
}

/** A good place to launch from: in front of the end of the red HIVE that is up. */
export function launchSpot(a: Arena, n = 0): Spot { const { who } = a.robots[n]!; return { x: HIVE.pivotX[who], z: a.hives[who].way * 1.32 }; }

export type Next = 'collect' | 'side' | 'near' | 'turn' | 'launch' | 'tipping';
export function whatNext(a: Arena, n = 0): Next {
  const me = a.robots[n]!, hive = a.hives[me.who];
  if (me.filling) return 'collect';
  if (hive.moving) return 'tipping';
  if (me.z * hive.way < 0.35) return 'side';
  // From closer than this no throw can come down into the HIVE.
  if (me.z * hive.way < 1.0) return 'near';
  // A launcher that turns by itself still cannot reach straight behind the robot.
  const to = Math.atan2(-(HIVE.pivotX[me.who] - me.x), -(hive.way * 0.324 - me.z));
  return me.build.turret && Math.abs(wrap(to - me.heading)) > TURRET.rangeRad / 2 - 0.05 ? 'turn' : 'launch';
}
