import { ARENA_DRIVE, ARENA_TICKS_PER_REV, freeRim, type DriveSpec } from '../drivetrain';

/* The robots in the arena, and the parts you can change in the Garage. All are our own designs, and each really
   drives differently: the motors, weight and size below go into the physics.

   Every number says where it comes from:
   - sourced: goBILDA 5203 series motors, from the maker's pages (see drivetrain.ts). 13.7:1 is 435 rpm,
     18.7 kg.cm and 384.5 ticks a turn. 19.2:1 is 312 rpm, 24.3 kg.cm and 537.7 ticks. 26.9:1 is 223 rpm,
     38.0 kg.cm and 751.8 ticks.
   - sourced: 18 in is the most a robot may measure at the start. R102 of the manual.
   - guess: every weight, how wide a pick-up is, how fast each launcher feeds, how much its shots spread, and how
     fast an arm goes up. They are picked so each robot is good at something and gives something up for it. */

export type Make = 'starter' | 'quick' | 'turret' | 'dual' | 'flower' | 'steady' | 'tank' | 'round';
export const MAKES: readonly Make[] = ['starter', 'quick', 'turret', 'dual', 'flower', 'steady', 'tank', 'round'];

export type Gear = 'fast' | 'even' | 'strong';
export type Intake = 'narrow' | 'middle' | 'wide';
export type Launcher = 'simple' | 'steady' | 'rapid' | 'double';
export type Paint = 'orange' | 'teal' | 'yellow' | 'white' | 'green' | 'violet' | 'steel' | 'black';
export const GEARS: readonly Gear[] = ['fast', 'even', 'strong'];
export const INTAKES: readonly Intake[] = ['narrow', 'middle', 'wide'];
export const LAUNCHERS: readonly Launcher[] = ['simple', 'steady', 'rapid', 'double'];
export const PAINTS: readonly Paint[] = ['orange', 'teal', 'yellow', 'white', 'green', 'violet', 'steel', 'black'];

/** What you pick in the Garage. */
export interface Spec {
  make: Make;
  drive: 'mecanum' | 'tank';
  gear: Gear;
  /** Extra weight bolted low on the frame, kg. */
  ballast: number;
  intake: Intake;
  launcher: Launcher;
  turret: boolean;
  /** A faster arm for FLOWERS. */
  lift: boolean;
  paint: Paint; trim: Paint;
}

export interface Build {
  drive: DriveSpec;
  ticksPerRev: number;
  /** Half its width and length, metres. */
  half: number;
  /** Half the width of its pick-up, metres. */
  pickHalf: number;
  /** Seconds to feed one ball. */
  feedS: number;
  /** How high its weight sits, metres. */
  weightUp: number;
  /** Its launcher turns by itself. */
  turret: boolean;
  /** Balls that leave at once, side by side. */
  barrels: 1 | 2;
  /** The most a shot is off by: part of its speed, and radians. */
  spread: { speed: number; turn: number };
  /** Seconds for the arm to go all the way up. */
  armS: number;
}

const KGCM = 0.0980665;
const GEARING: Record<Gear, { freeRpm: number; stallNm: number; ticks: number }> = {
  fast: { freeRpm: 435, stallNm: 18.7 * KGCM, ticks: ARENA_TICKS_PER_REV },
  even: { freeRpm: 312, stallNm: 24.3 * KGCM, ticks: 537.7 },
  strong: { freeRpm: 223, stallNm: 38 * KGCM, ticks: 751.8 },
};
/** What each launcher is good at. A wide spread misses more. */
const THROW: Record<Launcher, { feedS: number; barrels: 1 | 2; spread: Build['spread']; kg: number }> = {
  simple: { feedS: 0.42, barrels: 1, spread: { speed: 0.016, turn: 0.02 }, kg: 0 },
  steady: { feedS: 0.34, barrels: 1, spread: { speed: 0.008, turn: 0.009 }, kg: 0.8 },
  rapid: { feedS: 0.22, barrels: 1, spread: { speed: 0.014, turn: 0.016 }, kg: 0.6 },
  double: { feedS: 0.44, barrels: 2, spread: { speed: 0.014, turn: 0.016 }, kg: 1.6 },
};
const PICK_HALF: Record<Intake, number> = { narrow: 0.13, middle: 0.175, wide: 0.215 };
const INTAKE_KG: Record<Intake, number> = { narrow: 0, middle: 0.3, wide: 0.7 };
/** The bare frame of each robot: its half size, weight and wheel, and how high the weight sits. */
const FRAME: Record<Make, { half: number; kg: number; wheelR: number; weightUp: number }> = {
  starter: { half: 0.21, kg: 9.5, wheelR: 0.048, weightUp: 0.1 },
  quick: { half: 0.206, kg: 9.7, wheelR: 0.052, weightUp: 0.11 },
  turret: { half: 0.2286, kg: 11.9, wheelR: 0.048, weightUp: 0.125 },
  dual: { half: 0.2286, kg: 11.6, wheelR: 0.052, weightUp: 0.12 },
  flower: { half: 0.215, kg: 10.6, wheelR: 0.048, weightUp: 0.115 },
  steady: { half: 0.2286, kg: 13.7, wheelR: 0.052, weightUp: 0.095 },
  tank: { half: 0.225, kg: 12.4, wheelR: 0.052, weightUp: 0.09 },
  round: { half: 0.2286, kg: 11, wheelR: 0.052, weightUp: 0.11 },
};

export const STOCK: Record<Make, Spec> = {
  starter: { make: 'starter', drive: 'mecanum', gear: 'even', ballast: 0, intake: 'narrow', launcher: 'simple', turret: false, lift: false, paint: 'steel', trim: 'yellow' },
  quick: { make: 'quick', drive: 'mecanum', gear: 'fast', ballast: 0, intake: 'wide', launcher: 'rapid', turret: false, lift: false, paint: 'orange', trim: 'black' },
  turret: { make: 'turret', drive: 'mecanum', gear: 'fast', ballast: 0, intake: 'middle', launcher: 'steady', turret: true, lift: false, paint: 'teal', trim: 'white' },
  dual: { make: 'dual', drive: 'mecanum', gear: 'even', ballast: 0, intake: 'wide', launcher: 'double', turret: false, lift: false, paint: 'violet', trim: 'steel' },
  flower: { make: 'flower', drive: 'mecanum', gear: 'fast', ballast: 0, intake: 'narrow', launcher: 'simple', turret: false, lift: true, paint: 'green', trim: 'white' },
  steady: { make: 'steady', drive: 'mecanum', gear: 'even', ballast: 3, intake: 'wide', launcher: 'rapid', turret: false, lift: false, paint: 'black', trim: 'orange' },
  tank: { make: 'tank', drive: 'tank', gear: 'even', ballast: 1, intake: 'wide', launcher: 'steady', turret: false, lift: false, paint: 'yellow', trim: 'black' },
  round: { make: 'round', drive: 'mecanum', gear: 'even', ballast: 0, intake: 'middle', launcher: 'steady', turret: false, lift: true, paint: 'white', trim: 'teal' },
};

export const MOST_BALLAST = 5;
const TURRET_KG = 1.5, LIFT_KG = 0.6;

export function buildOf(s: Spec): Build {
  const f = FRAME[s.make], g = GEARING[s.gear], t = THROW[s.launcher];
  const kg = f.kg + INTAKE_KG[s.intake] + t.kg + (s.turret ? TURRET_KG : 0) + (s.lift ? LIFT_KG : 0) + s.ballast;
  return {
    drive: { freeRpm: g.freeRpm, stallNm: g.stallNm, wheelR: f.wheelR, massKg: Math.round(kg * 10) / 10, ...(s.drive === 'tank' ? { tank: true } : {}) },
    ticksPerRev: g.ticks, half: f.half, pickHalf: Math.min(PICK_HALF[s.intake], f.half - 0.013),
    // Two launchers do not both fit on a turning ring.
    feedS: t.feedS, turret: s.turret, barrels: s.turret ? 1 : t.barrels, spread: t.spread, armS: s.lift ? 0.65 : 1.2,
    // Weight bolted low brings the middle of all of it down. Things up high bring it up.
    weightUp: (f.weightUp * f.kg + 0.05 * s.ballast + (s.turret ? TURRET_KG * 0.27 : 0) + t.kg * 0.26 + (s.lift ? LIFT_KG * 0.22 : 0) + INTAKE_KG[s.intake] * 0.08) / kg,
  };
}
export const BUILDS = Object.fromEntries(MAKES.map((m) => [m, buildOf(STOCK[m])])) as Record<Make, Build>;

/** What the Garage shows about a robot: real units, worked out from the same numbers the physics uses. */
export interface Stats { /** Top speed, m/s. */ speed: number; /** Seconds to 1 m/s. */ quick: number; /** Hardest push, newtons. */ push: number; /** Part of shots that go in from a good spot, 0 to 1. */ accuracy: number; /** Balls a second. */ rate: number; /** Pick-up width, cm. */ width: number; kg: number; /** Seconds to lift the arm. */ arm: number; /** How far it leans before it tips, degrees. */ tip: number }
const GRIP = 0.8, TANK_GRIP = 0.95;
export function statsOf(b: Build): Stats {
  const { drive: d } = b, weight = d.massKg * 9.81, grip = d.tank ? TANK_GRIP : GRIP / Math.SQRT2, motors = (4 * d.stallNm) / d.wheelR, push = Math.min(weight * grip, motors);
  const top = freeRim(d) * 0.93;
  // The force falls as it speeds up, so add up small steps until 1 m/s.
  let v = 0, t = 0;
  while (v < Math.min(1, top * 0.95) && t < 3) { v += (Math.min(weight * grip, motors * (1 - v / freeRim(d))) / d.massKg) * 0.005; t += 0.005; }
  // From 1.32 m the opening is about 9 cm to each side, less half a ball. Chances are spread like a tent.
  // The room, the 1 in 20 that bounces out and the loss from two barrels fit what the 8 robots scored in 48 played matches.
  const off = 1.32 * Math.max(2 * b.spread.speed, b.spread.turn), room = 0.05, miss = Math.max(0, 1 - room / (off * 1.6));
  return { speed: top, quick: t, push, accuracy: (1 - miss * miss) * (b.barrels > 1 ? 0.86 : 0.95), rate: b.barrels / b.feedS, width: b.pickHalf * 200, kg: d.massKg, arm: b.armS, tip: (Math.atan2(b.half * 0.8, b.weightUp) * 180) / Math.PI };
}

/** Reads a saved robot, or says it is not one. */
export function readSpec(raw: unknown): Spec | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const s = raw as Spec, from = (MAKES as readonly unknown[]).includes(s.make) ? STOCK[s.make] : null;
  if (!from) return null;
  const pick = <T>(v: unknown, all: readonly T[], or: T): T => ((all as readonly unknown[]).includes(v) ? (v as T) : or);
  return {
    make: s.make, drive: pick(s.drive, ['mecanum', 'tank'] as const, from.drive), gear: pick(s.gear, GEARS, from.gear), intake: pick(s.intake, INTAKES, from.intake), launcher: pick(s.launcher, LAUNCHERS, from.launcher),
    ballast: typeof s.ballast === 'number' && s.ballast >= 0 && s.ballast <= MOST_BALLAST ? Math.round(s.ballast) : from.ballast,
    turret: s.turret === undefined ? from.turret : s.turret === true, lift: s.lift === undefined ? from.lift : s.lift === true, paint: pick(s.paint, PAINTS, from.paint), trim: pick(s.trim, PAINTS, from.trim),
  };
}

/** The turret's servo goes from 0 to 1. Halfway is straight ahead, and a bigger number turns it left. */
export const TURRET = { rangeRad: (300 * Math.PI) / 180, radS: (400 * Math.PI) / 180 } as const;
export const turretAngle = (position: number): number => (Math.max(0, Math.min(1, position)) - 0.5) * TURRET.rangeRad;
export { ARENA_DRIVE };
