import { BUILDS, MAKES, TURRET, type Make } from './builds';
import { HIVE } from './hive';
import { makePerson, makeRival, SKILLS, type Level } from './rival';
import type { GamepadState } from '../simulation';
import { matchClock, type Phase, type RuleSet } from './rules';
import { ahead, FLOWERS, nectarOf, INNER, PARKING, touches, wrap, type Arena, type Ask, type Entry, type Robot, type Setup } from './world';
import { flowerPoints } from './score';
import { BATTLE } from './battle';

/* What there is to do in the arena. Each round sets out the field and says when it is over. */

export const DRILLS = ['pickup', 'gates', 'slide', 'rings', 'lights', 'tip', 'shots', 'flower', 'plant', 'send', 'pin', 'moving', 'twice'] as const;
export type DrillId = (typeof DRILLS)[number];
export type RoundId = 'free' | 'first' | 'match' | 'full' | 'cup' | 'rush' | 'auto' | 'versus' | 'together' | 'battle' | 'battle2' | DrillId;
export const ROUND_IDS: readonly string[] = ['free', 'first', 'match', 'full', 'cup', 'rush', 'auto', 'versus', 'together', 'battle', 'battle2', ...DRILLS];
export const isRound = (id: unknown): id is RoundId => typeof id === 'string' && ROUND_IDS.includes(id);
export const isDrill = (id: RoundId): id is DrillId => (DRILLS as readonly string[]).includes(id);
export const isMatch = (id: RoundId): boolean => ['match', 'full', 'cup', 'auto', 'versus', 'together', 'battle', 'battle2'].includes(id);
/** Our own game, not the FTC one. */
export const isBattle = (id: RoundId): boolean => id === 'battle' || id === 'battle2';
export const hasTwo = (id: RoundId): boolean => id === 'versus' || id === 'together' || id === 'battle2';

/** How long before the end the screen says to park. */
const PARK_S = 10;
/** A TIP rush starts with this long, and each TIP adds a little less than the one before. */
export const RUSH_S = 60;
export const rushBonus = (tips: number): number => Array.from({ length: tips }, (_, i) => Math.max(3, 15 - i * 3)).reduce((a, b) => a + b, 0);
/** The Cup: three matches in a row, each against a better driver. */
export const CUP: readonly Level[] = ['easy', 'medium', 'hard'];

export type { Phase } from './rules';

/** The same from both sides, for a fair Battle. */
const EVEN = [[-0.75, 0.75], [-1.2, 0.35], [-1.25, -0.45], [-0.5, -1.35], [-0.95, 1.0], [-0.35, 1.0], [0.4, 1.5]].flatMap(([x, z]) => [[x!, z!], [-x!, -z!]] as const);
const LOOSE = [[-0.75, 0.62], [-1.12, 0.2], [-0.3, 1.2], [0.1, 1.25], [0.62, 1.3], [1.2, 0.95], [-1.25, -0.45], [-0.5, -1.2], [0.4, -1.1], [1.25, -0.5]] as const;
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

/** The blue robot in the PIN drill. It stays by its wall, and pushes back when somebody leans on it. */
function shy(a: Arena, me: Robot): Ask {
  const you = a.me, near = Math.hypot(you.x - me.x, you.z - me.z) < 0.6, dx = near ? 0 : -0.95 - me.x, dz = near ? -1 : INNER - 0.24 - me.z;
  const [fx, fz] = ahead(me.heading), off = Math.max(-0.3, Math.min(0.3, -wrap(me.heading))), k = near ? 0.24 : Math.min(0.35, Math.hypot(dx, dz)) / Math.max(0.05, Math.hypot(dx, dz));
  const f = (dx * fx + dz * fz) * k, r = (-dx * fz + dz * fx) * k;
  return { wheels: [f + r - off, f - r + off, f - r - off, f + r + off].map((power) => ({ power, coast: false, steady: true })), intake: 0 };
}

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
  plant: { bare: true, noFlowers: true, nectar: [[-0.95, 0.3], [-1.3, -0.3], [-0.95, -0.7]], preload: 0, start: { x: -0.95, z: 0.9, heading: 0 } },
  send: { bare: true, preload: 4, stock: true, start: { x: -0.95, z: 1.1, heading: 0 } },
  pin: { bare: true, preload: 0, start: { x: -0.95, z: 0.6, heading: Math.PI }, others: [{ who: 'blue', make: 'quick', start: { x: -0.95, z: INNER - 0.24, heading: 0 }, preload: 0, mind: shy }] },
  moving: { bare: true, preload: 4, loose: [[-1.0, 0.7], [-0.7, 1.55], [0.4, 1.5], [0.9, 1.2], [1.0, 0.7], [0, 0.95]], start: { x: -1.3, z: 1.25, heading: 0 } },
  twice: { loose: [...LOOSE, [-0.85, 1.05], [0.95, 1.4], [-1.4, 0.7], [1.45, 0.4], [0.05, -1.4]], preload: 4, start: { x: -0.95, z: 1.4, heading: 0 } },
  rush: { loose: [...LOOSE, [-0.85, 1.05], [0.95, 1.4], [-1.4, 0.7], [1.45, 0.4], [0.05, -1.4]], preload: 4, start: { x: -0.95, z: 1.4, heading: 0 } },
  auto: { loose: LOOSE }, cup: { loose: LOOSE }, match: { loose: LOOSE }, full: { stock: true }, versus: { loose: LOOSE }, together: { loose: LOOSE },
  battle: { loose: EVEN }, battle2: { loose: EVEN },
};

/** Everything the player picked before a round. */
export type Partner = 'collect' | 'flowers' | 'own';
export interface Picks { make: Make; make2: Make; level: Level; /** What your partner does in an official match. */ partner?: Partner; seed?: number }
/** What counts in each round. */
const rulesFor = (id: RoundId): RuleSet => (id === 'full' || id === 'plant' || id === 'send' || id === 'pin' ? 'official' : isMatch(id) && id !== 'auto' && !isBattle(id) ? 'quick' : 'open');
export function setupFor(id: RoundId, { make, make2, level, partner = 'own', seed = 1 }: Picks): Setup & { rules: RuleSet; soft?: boolean; battle?: boolean; people?: ReturnType<typeof makePerson>[] } {
  const rules = rulesFor(id);
  if (!isMatch(id)) return { ...SETUPS[id], make, rules };
  // In a match everybody begins against their own wall, so driving off it earns LEAVE.
  const wall = (m: Make) => INNER - BUILDS[m].half - 0.003;
  const red = (m: Make, x: number) => ({ x, z: wall(m), heading: 0 }), blue = (m: Make, x: number) => ({ x, z: -wall(m), heading: Math.PI });
  // The computer's robots are the two makes you did not pick.
  const [a, b] = MAKES.filter((m) => m !== make) as [Make, Make];
  const they = (m: Make, x: number, n: number): Entry => ({ who: 'blue', make: m === 'turret' ? 'quick' : m, start: blue(m === 'turret' ? 'quick' : m, x), mind: makeRival(SKILLS[level], seed * 10 + n) });
  const others: Entry[] = id === 'auto' ? [] : id === 'match' || id === 'cup' ? [they(a, 0.95, 1)]
    : id === 'battle' ? [{ who: 'blue', make: make2, start: blue(make2, 0.95), mind: makeRival(SKILLS[level], seed * 10 + 1, 'battle') }]
    : id === 'versus' || id === 'battle2' ? [{ who: 'blue', make: make2, start: blue(make2, 0.95) }]
    : id === 'together' ? [{ who: 'red', make: make2, start: red(make2, -0.3) }, they(a, 0.95, 1), they(b, 0.3, 2)]
    : [{ who: 'red', make: a === 'turret' ? b : a, start: red(a === 'turret' ? b : a, -0.3), mind: makeRival(SKILLS[level === 'easy' ? 'medium' : level], seed * 10 + 7, partner) }, they(a, 0.95, 1), they(b, 0.3, 2)];
  return { ...SETUPS[id], make, rules, start: red(make, -0.95), others, ...(isBattle(id) ? { battle: true, seed } : {}), ...(id === 'full' ? { soft: level === 'easy', people: [makePerson('blue', SKILLS[level], seed)] } : {}) };
}

export interface Progress { done: number; of: number; over: boolean }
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
  /** The NECTAR that was sent in last. */
  private sentIn: number | null = null;
  /** Where the PIN going on now has got to, in the PIN drill. */
  private pinned: 'none' | 'on' | 'off' | 'late' | 'done' = 'none';
  /** In the PIN drill: push, back away, or stay away. */
  get pinStep(): 'pin1' | 'pin2' | 'pin3' { return this.pinned === 'none' ? 'pin1' : this.pinned === 'done' ? 'pin3' : 'pin2'; }
  /** The step of the first drive is done, and the sticks have not been let go yet. */
  waiting = false;

  constructor(readonly id: RoundId) {}

  private get part(): ReturnType<typeof matchClock> { return isBattle(this.id) ? { phase: 'driver', left: Math.max(0, BATTLE.lengthS - this.clock) } : matchClock(this.clock, this.id === 'auto' ? 'auto' : this.id === 'full' ? 'both' : 'driver'); }
  get phase(): Phase { return this.part.phase; }
  /** Seconds left on the clock in this part of a match. */
  get left(): number { return this.id === 'rush' ? Math.max(0, RUSH_S + rushBonus(this.passed) - this.clock) : this.part.left; }

  /** The last seconds of a match, when the thing to do is park. */
  get parking(): boolean { return isMatch(this.id) && !isBattle(this.id) && this.phase === 'driver' && this.left <= PARK_S && !this.over; }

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
      a.referee.watch(this.phase, this.left, dt);
      if ((this.phase === 'driver' || id === 'auto') && this.left <= 0) this.over = true;
      return;
    }
    if (id === 'rush') { this.passed = a.hives.red.tips; if (this.left <= 0) this.over = true; return; }
    const mine = a.events.filter((e) => e.by === 0);
    const stay = (yes: boolean, s: number): boolean => { this.held = yes ? this.held + dt : 0; if (this.held < s) return false; this.held = 0; return true; };
    const on = (s: Spot, r: number) => Math.hypot(s.x - me.x, s.z - me.z) < r;
    const slow = Math.hypot(me.vx, me.vz) < 0.12;
    if (id === 'plant' || id === 'send' || id === 'pin') a.referee.watch('driver', id === 'plant' ? 60 : 100, dt);
    const entering = a.balls.findIndex((b) => b.entering === me.who);
    if (entering >= 0) this.sentIn = entering;
    if (id === 'plant') this.passed = FLOWERS.filter((_, i) => flowerPoints(a, i).owner === me.who).length;
    if (id === 'send') this.passed = this.sentIn !== null && a.balls[this.sentIn]!.at === 'held' ? 3 : a.referee.sent.red ? Math.max(2, this.passed) : a.hives.red.tips ? Math.max(1, this.passed) : 0;
    if (id === 'pin') {
      // Back away before the count is up. A foul means that one does not count.
      const count = a.referee.pins.find((p) => p.by === 0 && p.count > 0);
      if (count) { this.pinned = count.fouls ? 'late' : count.away > 0.6 && this.pinned === 'on' ? 'off' : this.pinned === 'none' ? 'on' : this.pinned; if (this.pinned === 'off') { this.passed++; this.pinned = 'done'; } }
      else this.pinned = 'none';
    }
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

  get of(): number { return { free: 0, battle: 0, battle2: 0, match: 0, full: 0, cup: 0, rush: 0, auto: 0, versus: 0, together: 0, first: 5, pickup: 4, gates: 6, slide: 5, rings: 4, lights: 5, tip: 1, shots: 3, flower: 4, plant: 2, send: 3, pin: 2, moving: 2, twice: 2 }[this.id]; }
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
      post: this.id === 'first' && n === 1 ? { x: LINE[1]![0], z: LINE[1]![1] } : this.id === 'lights' ? FACES[n] ?? null : this.id === 'flower' && a.me.held.length < 4 ? nearFlower(a) : this.id === 'plant' ? (plantAt(a) ?? null) : null,
    };
  }
}

function nearFlower(a: Arena): Spot | null {
  const full = FLOWERS.filter((_, i) => a.balls.some((b) => b.at === 'free' && b.flower === i && b.p.y < 0.1));
  return full.sort((p, q) => Math.hypot(p.x - a.me.x, p.z - a.me.z) - Math.hypot(q.x - a.me.x, q.z - a.me.z))[0] ?? null;
}

/** A good place to launch from: in front of the end of the red HIVE that is up. */
export function launchSpot(a: Arena, n = 0): Spot { const { who } = a.robots[n]!; return { x: HIVE.pivotX[who], z: a.hives[who].way * 1.32 }; }

/** The nearest FLOWER your NECTAR would take over, when you have some to put in. */
function plantAt(a: Arena, n = 0): Spot | null {
  const me = a.robots[n]!, own = nectarOf(me.who);
  if (me.claw?.kind !== own && !me.held.some((b) => b.kind === own)) return null;
  return FLOWERS.filter((_, i) => flowerPoints(a, i).owner !== me.who).sort((p, q) => Math.hypot(p.x - me.x, p.z - me.z) - Math.hypot(q.x - me.x, q.z - me.z))[0] ?? null;
}

export type Next = 'collect' | 'side' | 'near' | 'turn' | 'launch' | 'tipping' | 'nectar' | 'toFlower' | 'lift' | 'forward' | 'drop' | 'send';
/** The one best thing to do next. */
export function whatNext(a: Arena, n = 0): Next {
  const me = a.robots[n]!, hive = a.hives[me.who], ref = a.referee;
  if (ref.rules === 'official' && ref.flowersOpen) {
    const at = plantAt(a, n);
    if (at) {
      const away = Math.hypot(at.x - me.x, at.z - me.z), claw = a.clawAt(me), over = Math.hypot(claw.x - at.x, claw.z - at.z) < 0.025;
      return away > 0.95 ? 'toFlower' : me.arm < 0.9 ? 'lift' : !over ? 'forward' : 'drop';
    }
    if (a.has(me) < 4 && nectarFor(a, n)) return 'nectar';
    if (a.has(me) < 4 && ref.unlocked(me.who)) return 'send';
  }
  if (me.filling) return 'collect';
  if (hive.moving) return 'tipping';
  if (me.z * hive.way < 0.35) return 'side';
  // From closer than this no throw can come down into the HIVE.
  if (me.z * hive.way < 1.0) return 'near';
  // A launcher that turns by itself still cannot reach straight behind the robot.
  const to = Math.atan2(-(HIVE.pivotX[me.who] - me.x), -(hive.way * 0.324 - me.z));
  return me.build.turret && Math.abs(wrap(to - me.heading)) > TURRET.rangeRad / 2 - 0.05 ? 'turn' : 'launch';
}
/** The nearest NECTAR of your own colour on the floor. */
export function nectarFor(a: Arena, n = 0): Spot | null {
  const me = a.robots[n]!, own = nectarOf(me.who);
  return a.balls.filter((b) => b.at === 'free' && b.kind === own && b.p.y < 0.12 && b.flower < 0 && Math.abs(b.p.x) < INNER && Math.abs(b.p.z) < INNER).map((b) => b.p).sort((p, q) => Math.hypot(p.x - me.x, p.z - me.z) - Math.hypot(q.x - me.x, q.z - me.z))[0] ?? null;
}
/** Which FLOWER to drive to with NECTAR. */
export const flowerFor = plantAt;
