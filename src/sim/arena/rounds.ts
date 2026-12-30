import { buildOf, MAKES, readSpec, STOCK, TURRET, type Make, type Spec } from './builds';
import { HIVE } from './hive';
import { LEVELS, makePerson, makeRival, SKILLS, type Level, type Style } from './rival';
import type { Alliance } from '../biobuzz';
import type { GamepadState } from '../simulation';
import { matchClock, type Phase, type RuleSet } from './rules';
import { ahead, FLOWERS, nectarOf, INNER, PARKING, touches, wrap, type Arena, type Ask, type Entry, type Robot, type Setup } from './world';
import { flowerPoints } from './score';
import { BATTLE } from './battle';

/* What there is to do in the arena. Each round sets out the field and says when it is over. */

export const DRILLS = ['pickup', 'gates', 'slide', 'rings', 'lights', 'tip', 'shots', 'flower', 'plant', 'send', 'pin', 'moving', 'twice', 'cycle', 'spots', 'defense', 'endgame'] as const;
export type DrillId = (typeof DRILLS)[number];
export type RoundId = 'free' | 'first' | 'show' | 'match' | 'full' | 'cup' | 'rush' | 'auto' | 'versus' | 'together' | 'battle' | 'battle2' | DrillId;
export const ROUND_IDS: readonly string[] = ['free', 'first', 'show', 'match', 'full', 'cup', 'rush', 'auto', 'versus', 'together', 'battle', 'battle2', ...DRILLS];
export const isRound = (id: unknown): id is RoundId => typeof id === 'string' && ROUND_IDS.includes(id);
export const isDrill = (id: RoundId): id is DrillId => (DRILLS as readonly string[]).includes(id);
export const isMatch = (id: RoundId): boolean => ['match', 'full', 'show', 'cup', 'auto', 'versus', 'together', 'battle', 'battle2'].includes(id);
/** Drills that last a set time and count points, so more is better. The others are races. */
export const isTimed = (id: RoundId): boolean => id === 'endgame';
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
/** Seconds added for knocking a cone. */
export const CONE_S = 1;
const CONE_AT = 0.46, CONE_R = 0.05;
/** How long the endgame drill lasts: the part of a match when FLOWERS are open. */
const ENDGAME_S = 60;
/** How near the middle of a ring counts as in it. */
const STOP_R = 0.2;
/** Places to stop on, and places to turn to. */
const STOPS: Partial<Record<RoundId, readonly Spot[]>> = {
  rings: [{ x: -1.15, z: 0.1 }, { x: -1.0, z: -1.2 }, { x: 0.6, z: -1.2 }, { x: 1.15, z: 0.4 }],
  first: [{ x: -1.25, z: 0.95 }],
  spots: [{ x: -0.95, z: 1.2 }, { x: -0.3, z: 1.35 }, { x: 0.45, z: 1.3 }],
};
/** A place to launch from is on the side of the HIVE that is up, so it changes sides when the HIVE tips. */
const stopAt = (a: Arena, id: RoundId, n: number): Spot | undefined => { const s = STOPS[id]?.[n]; return s && id === 'spots' ? { x: s.x, z: s.z * a.hives[a.me.who].way } : s; };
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
  free: { loose: LOOSE, stock: true, preload: 4, start: { x: -0.75, z: 1.35, heading: 0 } },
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
  moving: { bare: true, preload: 4, loose: [[-1.0, 0.7], [-0.7, 1.55], [0.4, 1.5], [0.9, 1.2], [1.0, 0.7], [0, 0.95], [-1.0, -0.7], [-0.7, -1.4], [0.4, -1.4], [0.9, -1.2], [1.0, -0.7], [0, -0.95]], start: { x: -1.3, z: 1.25, heading: 0 } },
  cycle: { loose: [...LOOSE, [-0.85, 1.05], [0.95, 1.4], [-1.4, 0.7], [1.45, 0.4], [0.05, -1.4]], preload: 0, start: { x: -0.95, z: 1.4, heading: 0 } },
  spots: { bare: true, preload: 4, loose: [[-1.25, 0.6], [-0.7, 1.6], [0.1, 1.6], [0.9, 1.5]], start: { x: -1.45, z: 1.4, heading: 0 } },
  defense: { loose: LOOSE, preload: 4, start: { x: -1.3, z: 0.6, heading: 0 } },
  endgame: { loose: LOOSE, stock: true, preload: 4, start: { x: -0.95, z: 1.4, heading: 0 } },
  show: {},
  twice: { loose: [...LOOSE, [-0.85, 1.05], [0.95, 1.4], [-1.4, 0.7], [1.45, 0.4], [0.05, -1.4]], preload: 4, start: { x: -0.95, z: 1.4, heading: 0 } },
  rush: { loose: [...LOOSE, [-0.85, 1.05], [0.95, 1.4], [-1.4, 0.7], [1.45, 0.4], [0.05, -1.4]], preload: 4, start: { x: -0.95, z: 1.4, heading: 0 } },
  auto: { loose: LOOSE }, cup: { loose: LOOSE }, match: { loose: LOOSE }, full: { stock: true }, versus: { loose: LOOSE }, together: { loose: LOOSE },
  battle: { loose: EVEN }, battle2: { loose: EVEN },
};

/** Where a robot may begin. G304: on its own side, touching the wall, clear of the FLOWERS and the LOADING ZONE. */
export const PLACES = ['near', 'corner', 'side', 'far'] as const;
export type Place = (typeof PLACES)[number];
/** From the red side, facing into the field. Blue has the same places turned half way round. */
export function placeAt(p: Place, who: Alliance, half: number): { x: number; z: number; heading: number } {
  const w = INNER - half - 0.003, red = { near: { x: -0.3, z: w, heading: 0 }, corner: { x: -0.95, z: w, heading: 0 }, side: { x: -w, z: 0.12, heading: -Math.PI / 2 }, far: { x: -1.1, z: -w, heading: Math.PI } }[p];
  return who === 'red' ? red : { x: -red.x, z: -red.z, heading: wrap(red.heading + Math.PI) };
}

/** Everything the player picked before a round. */
export type Partner = 'collect' | 'flowers' | 'own';
/** A robot in an event: its parts, and how it plays. */
export interface Crew { spec: Spec; level: Level; role: Partner | 'guard' }
export interface Picks {
  make: Make; make2: Make; level: Level; /** What your partner does in an official match. */ partner?: Partner; seed?: number;
  /** Robots built in the Garage. */
  spec?: Spec; spec2?: Spec;
  side?: Alliance; place?: Place;
  /** The first balls lie on the floor in front of the robot. */
  floor?: boolean;
  /** The same for the second player, on the other side. */
  floor2?: boolean;
  /** How many robots each side has. 0 is only you. */
  size?: 0 | 1 | 2;
  /** Two people at this computer. */
  two?: 'with' | 'against';
  style?: Style;
  /** The other three robots, in an event: your partner, then the other side. */
  crew?: readonly [Crew, Crew, Crew];
  /** You tell your own human player when to send NECTAR. */
  ask?: boolean;
  /** Nobody calls fouls. */
  noFouls?: boolean;
}
const ROLES = ['collect', 'flowers', 'own', 'guard'] as const, STYLES: readonly Style[] = ['offense', 'defense', 'mixed'];
/** Picks from a file somebody else may have changed. Anything it does not know is left out. */
export function readPicks(raw: unknown): Picks | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const p = raw as Record<string, unknown>, one = <T extends string | number>(v: unknown, of: readonly T[]): T | undefined => of.find((o) => o === v);
  const make = one(p.make, MAKES), make2 = one(p.make2, MAKES), level = one(p.level, LEVELS);
  if (!make || !make2 || !level) return null;
  const out: Picks = { make, make2, level }, put = <K extends keyof Picks>(k: K, v: Picks[K] | null | undefined) => { if (v !== undefined && v !== null) out[k] = v; };
  const crewOf = (c: unknown): Crew | null => { const { spec, level: l, role } = (c ?? {}) as Crew, s = readSpec(spec), lv = one(l, LEVELS), r = one(role, ROLES); return s && lv && r ? { spec: s, level: lv, role: r } : null; };
  put('partner', one(p.partner, ['own', 'collect', 'flowers'] as const));
  put('spec', readSpec(p.spec)); put('spec2', readSpec(p.spec2));
  put('side', one(p.side, ['red', 'blue'] as const)); put('place', one(p.place, PLACES)); put('size', one(p.size, [0, 1, 2] as const));
  put('two', one(p.two, ['with', 'against'] as const)); put('style', one(p.style, STYLES));
  for (const k of ['floor', 'floor2', 'ask', 'noFouls'] as const) if (p[k] === true) out[k] = true;
  if (Array.isArray(p.crew) && p.crew.length === 3) { const c = p.crew.map(crewOf); if (c.every((x) => x)) out.crew = c as [Crew, Crew, Crew]; }
  return out;
}
/** What counts in each round. */
const rulesFor = (id: RoundId): RuleSet => (id === 'full' || id === 'show' || id === 'free' || id === 'endgame' || id === 'defense' || id === 'plant' || id === 'send' || id === 'pin' ? 'official' : isMatch(id) && id !== 'auto' && !isBattle(id) ? 'quick' : 'open');
type Everything = Setup & { rules: RuleSet; soft?: boolean; noFouls?: boolean; battle?: boolean; people?: ReturnType<typeof makePerson>[] };
export function setupFor(id: RoundId, picks: Picks): Everything {
  const { make, make2, level, seed = 1 } = picks, rules = rulesFor(id), spec = picks.spec ?? STOCK[make], spec2 = picks.spec2 ?? STOCK[make2];
  if (id === 'full') return official(picks, spec, spec2);
  if (id === 'show') return { ...official({ ...picks, size: 2 }, spec, spec2), mind: makeRival(SKILLS[level], seed * 10 + 9) };
  // Somebody gets in your way, by the rules.
  if (id === 'defense') return { ...SETUPS.defense, spec, rules, others: [{ who: 'blue', spec: STOCK.steady, start: { x: 0.95, z: 1.2, heading: Math.PI / 2 }, mind: makeRival(SKILLS[level], seed * 10 + 3, 'guard') }] };
  if (!isMatch(id)) return { ...SETUPS[id], spec, rules, ...(picks.noFouls ? { noFouls: true } : {}) };
  // In a match everybody begins against their own wall, so driving off it earns LEAVE.
  const at = (s: Spec, who: Alliance, x: number) => { const w = INNER - buildOf(s).half - 0.003; return who === 'red' ? { x, z: w, heading: 0 } : { x, z: -w, heading: Math.PI }; };
  const they = (s: Spec, x: number, n: number, role?: 'battle'): Entry => ({ who: 'blue', spec: s, start: at(s, 'blue', x), mind: makeRival(SKILLS[level], seed * 10 + n, role) });
  const [a, b] = (['quick', 'steady', 'round'] as const).filter((m) => m !== make).map((m) => STOCK[m]) as [Spec, Spec];
  const others: Entry[] = id === 'auto' ? [] : id === 'match' || id === 'cup' ? [they(a, 0.95, 1)]
    : id === 'battle' ? [they(spec2, 0.95, 1, 'battle')]
    : id === 'versus' || id === 'battle2' ? [{ who: 'blue', spec: spec2, start: at(spec2, 'blue', 0.95) }]
    : [{ who: 'red', spec: spec2, start: at(spec2, 'red', -0.3) }, they(a, 0.95, 1), they(b, 0.3, 2)];
  const all = { ...SETUPS[id], spec, rules, start: at(spec, 'red', -0.95), others, ...(isBattle(id) ? { battle: true, seed } : {}) };
  if (!isBattle(id) || picks.side !== 'blue') return all;
  // The sides are swapped: the same places, with you on the blue side.
  return { ...all, who: 'blue', start: at(spec, 'blue', 0.95), others: others.map((o) => ({ ...o, who: 'red', start: at(spec2, 'red', -0.95) })) };
}

/** An official match: 2 against 2, 1 against 1, or you alone. */
function official(picks: Picks, spec: Spec, spec2: Spec): Everything {
  const { level, partner = 'own', seed = 1, side = 'red', place = 'corner', size = 2, two, style = 'mixed', crew } = picks, them: Alliance = side === 'red' ? 'blue' : 'red';
  const enter = (s: Spec, who: Alliance, p: Place, mind?: Entry['mind']): Entry => ({ who, spec: s, start: placeAt(p, who, buildOf(s).half), ...(mind ? { mind } : {}) });
  // Different robots each match, and never two the same.
  const pool = MAKES.filter((m) => m !== spec.make && m !== spec2.make), pick = (n: number) => STOCK[pool[(seed * 3 + n * 2) % pool.length]!];
  const free = PLACES.filter((p) => p !== place), beside: Place = place === 'near' ? 'corner' : place === 'corner' ? 'near' : free[0]!;
  const roles = style === 'offense' ? ['own', 'own'] as const : style === 'defense' ? ['guard', 'own'] as const : (['own', seed % 2 ? 'guard' : 'own'] as const);
  const mind = (l: Level, n: number, role: Partner | 'guard') => makeRival(SKILLS[l], seed * 10 + n, role);
  // Your partner is as good as Medium, or as Hard on the two harder levels.
  const others: Entry[] = [];
  if (size === 2) others.push(two === 'with' ? enter(spec2, side, beside) : crew ? enter(crew[0].spec, side, beside, mind(crew[0].level, 7, crew[0].role)) : enter(pick(2), side, beside, mind(level === 'hard' || level === 'expert' ? 'hard' : 'medium', 7, partner)));
  if (size >= 1) others.push(two === 'against' ? { ...enter(spec2, them, 'corner'), ...(picks.floor2 ? { floor: true } : {}) } : crew ? enter(crew[1].spec, them, 'corner', mind(crew[1].level, 1, crew[1].role)) : enter(pick(0), them, 'corner', mind(level, 1, roles[0])));
  if (size === 2) others.push(crew ? enter(crew[2].spec, them, 'near', mind(crew[2].level, 2, crew[2].role)) : enter(pick(1), them, 'near', mind(level, 2, roles[1])));
  // The second player is always robot 1, so their program has the same seat in every match.
  if (two === 'against') others.sort((p, q) => Number(p.mind !== undefined) - Number(q.mind !== undefined));
  const people = [...(size >= 1 && two !== 'against' ? [makePerson(them, SKILLS[level], seed)] : []), ...(two === 'against' && !picks.ask ? [makePerson(them, SKILLS.medium, seed)] : []), ...(picks.ask ? [] : [makePerson(side, SKILLS.medium, seed + 5)])];
  return { ...SETUPS.full, spec, rules: 'official', who: side, start: placeAt(place, side, buildOf(spec).half), ...(picks.floor ? { floor: true } : {}), others, ...(picks.noFouls ? { noFouls: true } : {}), people };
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

  private get part(): ReturnType<typeof matchClock> { return isBattle(this.id) ? { phase: 'driver', left: Math.max(0, BATTLE.lengthS - this.clock) } : matchClock(this.clock, this.id === 'auto' ? 'auto' : this.id === 'full' || this.id === 'show' ? 'both' : 'driver'); }
  get phase(): Phase { return this.part.phase; }
  /** Seconds left on the clock in this part of a match. */
  get left(): number { return this.id === 'rush' ? Math.max(0, RUSH_S + rushBonus(this.passed) - this.clock) : this.id === 'endgame' ? Math.max(0, ENDGAME_S - this.clock) : this.part.left; }
  /** Cones knocked in the gates drill. */
  cones = 0;
  private touching = false;
  /** Trips in the cycle drill: when each one ended. */
  readonly trips: number[] = [];
  private loaded = false;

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
    if (this.over) return;
    // Free drive has no clock. FLOWERS are open and every NECTAR may be sent in, so everything can be tried.
    if (id === 'free') { a.referee.watch('driver', ENDGAME_S, dt); return; }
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
    if (id === 'plant' || id === 'send' || id === 'pin' || id === 'defense') a.referee.watch('driver', id === 'plant' ? 60 : 100, dt);
    if (id === 'endgame') { a.referee.watch('driver', this.left, dt); if (this.left <= 0) this.over = true; return; }
    if (id === 'defense') for (const e of mine) if (e.kind === 'in') this.passed++;
    if (id === 'cycle') {
      // A trip is a full robot, then an empty one.
      if (me.held.length >= 4) this.loaded = true;
      if (this.loaded && !me.held.length) { this.loaded = false; this.passed++; this.trips.push(this.clock); }
    }
    if (id === 'spots' && mine.some((e) => e.kind === 'launch') && on(stopAt(a, id, this.passed)!, STOP_R + 0.06)) this.from = this.passed;
    if (id === 'spots' && this.from === this.passed && mine.some((e) => e.kind === 'in')) { this.passed++; this.from = -1; }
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

  /** The spot the ball in the air was launched from. */
  private from = -1;

  private through(me: Robot, gates: readonly Gate[]): void {
    if (this.id === 'gates') {
      const knocked = gates.some((g) => [-1, 1].some((s) => {
        const dx = g.x + s * CONE_AT * Math.cos(g.turn) - me.x, dz = g.z - s * CONE_AT * Math.sin(g.turn) - me.z, [fx, fz] = ahead(me.heading), reach = me.build.half + CONE_R;
        return Math.abs(dx * fx + dz * fz) < reach && Math.abs(-dx * fz + dz * fx) < reach;
      }));
      if (knocked && !this.touching) { this.cones++; this.clock += CONE_S; }
      this.touching = knocked;
    }
    const now = { x: me.x, z: me.z }, g = gates[this.passed]!, [fx, fz] = ahead(g.turn);
    if (this.was) {
      const side = (p: Spot) => (p.x - g.x) * fx + (p.z - g.z) * fz;
      const along = Math.abs(-(now.x - g.x) * fz + (now.z - g.z) * fx);
      // Either way through counts. Sliding means the front still faces the HIVE.
      if (Math.sign(side(this.was)) !== Math.sign(side(now)) && along < GATE_HALF && (this.id !== 'slide' || Math.abs(wrap(me.heading)) < 0.6)) this.passed++;
    }
    this.was = now;
  }

  get of(): number { return { free: 0, battle: 0, battle2: 0, match: 0, full: 0, cup: 0, rush: 0, auto: 0, versus: 0, together: 0, first: 5, pickup: 4, gates: 6, slide: 5, rings: 4, lights: 5, tip: 1, shots: 3, flower: 4, plant: 2, send: 3, pin: 2, moving: 6, twice: 2, show: 0, cycle: 3, spots: 3, defense: 6, endgame: 0 }[this.id]; }
  progress(): Progress { return { done: Math.min(this.passed, this.of), of: this.of, over: this.over }; }

  /** What to draw on the floor for this round. */
  /** Where the NECTAR is that was sent in, until it is picked up. */
  private parcel(a: Arena): Spot | null {
    const b = this.sentIn === null ? null : a.balls[this.sentIn]!;
    return b?.at === 'free' && !this.over ? { x: b.p.x, z: b.p.z } : null;
  }
  marks(a: Arena): Marks {
    const n = this.passed, stop = stopAt(a, this.id, n), me = a.me;
    if (this.parking) {
      const zone = PARKING[me.who], x = (zone.x0 + zone.x1) / 2, reach = INNER - me.build.half;
      return { gates: [], post: null, ring: { x: Math.max(-reach, Math.min(reach, x)), z: (zone.z0 + zone.z1) / 2, on: touches(me.x, me.z, me.build.half, zone) } };
    }
    return {
      gates: (GATES[this.id] ?? []).map((g, i) => ({ ...g, state: i < n ? 'done' : i === n ? 'next' : 'later' })),
      ring: stop ? { ...stop, on: Math.hypot(stop.x - a.me.x, stop.z - a.me.z) < (this.id === 'first' ? FIRST_R : STOP_R) } : null,
      post: this.id === 'send' ? this.parcel(a) : this.id === 'first' && n === 1 ? { x: LINE[1]![0], z: LINE[1]![1] } : this.id === 'lights' ? FACES[n] ?? null : this.id === 'flower' && a.me.held.length < 4 ? nearFlower(a) : this.id === 'plant' ? (plantAt(a) ?? null) : null,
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
