import type RAPIER from '@dimforge/rapier3d-compat';
import season from '../../../content/season/biobuzz.json';
import type { Alliance, PieceKind } from '../biobuzz';
import { Drivetrain, spinInertia, type WheelAsk } from '../drivetrain';
import { buildOf, STOCK, TURRET, turretAngle, type Build, type Make, type Spec } from './builds';
import type { BattleEvent, Power } from './battle';
import { GROUP, groups, HIVE, Hive, type R, type V3 } from './hive';
import type { Arena } from './world';

/* The physics of the arena: the BIOBUZZ field with real 3D weight and bounce. Lessons do not use it.
   Metres here, with y up and the middle of the floor at zero. x runs from red to blue and z runs toward the
   audience, as in the pictures. It has no clock, points or fouls: rules.ts and score.ts read what happened here.

   Where the numbers come from:
   - Every size, and ball weights: content/season/biobuzz.json, which names its sources.
   - Air drag of a smooth ball: https://www1.grc.nasa.gov/beginners-guide-to-aeronautics/drag-of-a-sphere/
   - Motors, wheels and battery: drivetrain.ts. Robots: builds.ts.
   Guesses, all of them: bounce, grip and rolling of every surface, spin, how robots sit on their wheels, and how
   the pick-up, launcher and arm work. The ball guesses are in biobuzz.json too, so one place changes them.
   docs/PHYSICS_NUMBERS.md lists every number and its kind. */

export const STEP_S = 0.005;
const STEPS = 4;
export const POLLEN_R = season.pieces.pollen.diameterCm / 200;
export const NECTAR_R = season.pieces.nectar.diameterCm / 200;
const { feel } = season.pieces;
const KG = { pollen: season.pieces.pollen.weightLb * 0.45359237, nectar: season.pieces.nectar.weightLb * 0.45359237 };
const kg = (kind: PieceKind): number => (kind === 'pollen' ? KG.pollen : KG.nectar);
export const radiusOf = (kind: PieceKind): number => (kind === 'pollen' ? POLLEN_R : NECTAR_R);
const AIR = 1.2;
const G = 9.81;
export const CENTRE = 182.88;
export const INNER = (season.field.insideCm.hi - season.field.insideCm.lo) / 200;
export const WALL_TOP = 0.3228;
const ROBOT = { low: 0.02, top: 0.314, round: 0.02, /** How far its weight presses the wheels into the floor. */ sag: 0.006, damping: 0.55 };
const MAX_HELD = season.pieces.maxHeldByRobot;
/** Where a ball leaves the robot, and how: metres up and ahead of its middle, degrees above flat. A shot is never
    quite the same twice. How far off it can be is in builds.ts. `apart` is half the space between two barrels. */
export const LAUNCHER = { up: 0.36, ahead: 0.06, angleDeg: 70, metresPerTick: 0.0027, nectar: 0.96, loss: { pollen: 0.06, nectar: 0.1 }, spinMs: 260, backspin: 0.35, apart: 0.05 } as const;
/** The pick-up: an open mouth across the front with a roller over it. The roller drags a ball it touches inward. */
const MOUTH = { deep: 0.1, tall: 0.165, /** The roller only holds a ball whose middle is lower than this. */ grip: 0.12, roller: 0.04, pullS: 1.5, grab: 0.05, everyS: 0.12, rideS: 0.4, jamS: 0.55, jamChance: 0.1 };
/** The arm that lifts a ball over a FLOWER. Up and out it is still inside the size limit in R105. */
export const ARM = { down: 0.3, up: 0.645, out: 0.062 } as const;
/** Lost speed, m/s, that can shake a ball out of a robot. */
const KNOCK = 1.5;

export type Miss = 'slow' | 'fast' | 'close' | 'left' | 'right' | 'side' | 'out';
export interface ArenaEvent {
  kind: 'pickup' | 'launch' | 'in' | 'miss' | 'tip' | 'hit' | 'bump' | 'spit' | 'back' | 'drop' | 'jam' | 'place' | 'flower' | 'nectar' | 'fell' | 'up';
  at: V3;
  who?: Alliance;
  /** Which robot, counting from 0. 0 is the player. */
  by?: number;
  /** How hard, 0 to 1. */
  force?: number;
  why?: Miss;
  /** The robot was driving as it launched. */
  moving?: boolean;
  /** What a robot ran into, and which robot if it was one. */
  into?: 'robot' | 'hive' | 'flower' | 'wall';
  other?: number;
  /** Which ball, by its place in the list. */
  ball?: number;
  flower?: number;
}

/** Why a ball cannot go in from here: the side that is down, too close, or behind a turret. */
export type Cannot = 'side' | 'near' | 'turn';

export interface Ball {
  kind: PieceKind; radius: number; body: RAPIER.RigidBody;
  /** In a robot it is held. NECTAR beside the field, waiting for a person to send it in, is stock. */
  at: 'free' | 'held' | 'stock';
  /** The FLOWER it is inside, or -1. */
  flower: number;
  /** The robot that last had it, or -1. */
  by: number;
  /** It fell out of a HIVE and has not touched the floor yet. */
  spilled: boolean;
  /** Sent in by a person, and has not touched the floor yet. */
  entering: Alliance | null;
  /** How far through the robot it has gone, 0 to 1. */
  ride: number;
  p: V3; v: V3;
  q: { x: number; y: number; z: number; w: number };
  awake: boolean;
  /** It has not left where it was when the round began, so nobody earned it. */
  already: boolean;
  shot: { who: Alliance; by: number; tips: number; from: V3; side: boolean; heading: number; passed: V3 | null; in: boolean; moving: boolean } | null;
  outS: number;
  /** When it was picked up, for drawing it going in. */
  takenAt: number;
}

/** What a computer driver, or another player's program, asks of its robot each tick. */
export interface Ask { wheels: WheelAsk[]; intake: number; feeder?: number;
  /** How fast the launcher is turning, from a program that works its own motors. */ flywheel?: number;
  /** Or how fast to bring it to. */ spin?: number;
  turret?: number; /** 0 is down and 1 is up. */ arm?: number; /** Lets go of the ball in the claw. */ open?: boolean }
export type Mind = (a: Arena, me: Robot) => Ask;

export interface Robot {
  who: Alliance; n: number; spec: Spec; make: Make; build: Build; body: RAPIER.RigidBody; drive: Drivetrain;
  /** A computer drives it. */
  mind: Mind | null;
  /** Which way the launcher points, turned left from straight ahead. */
  turret: number;
  /** Help: a ball stays in until it can go in the HIVE. */
  careful: boolean;
  /** Aim help in a 1v1: a ball stays in while the robot is somewhere it cannot score from. */
  guarded: boolean;
  /** Help is holding a ball back now. */
  holding: boolean;
  /** Ran out of balls and has not got a good load yet, so the hint is to pick up more. */
  filling: boolean;
  launches: number;
  /** Balls it put in a CELL. */
  scored: number;
  /** It began touching the wall. LEAVE is about driving off it. */
  atWall: boolean;
  x: number; z: number; heading: number;
  vx: number; vz: number; turning: number;
  held: Ball[];
  wheelTurns: number[];
  wait: number; feed: number; flywheel: number; intake: number; hitWall: boolean;
  /** What it is pressed against: a direction, and for how many more steps. */
  press: { x: number; z: number; left: number };
  /** How it leans, and how high its middle is. */
  q: { x: number; y: number; z: number; w: number }; y: number;
  /** How upright it is: 1 is flat on its wheels and 0 is on its side. */
  upright: number; fellS: number;
  /** Seconds a ball is stuck in the pick-up for. */
  jam: number;
  /** The arm, 0 down to 1 up, and the ball in its claw. */
  arm: number; claw: Ball | null;
  /** The front is shut to balls: it is full, or the pick-up is off. */
  shutter: RAPIER.Collider;
  /** Its motors are being asked to do something. */
  trying: boolean;
  /** Help against walls. */
  slide: boolean;
  /** What a game of its own may change: how strong its motors are, how far its pick-up pulls, how hard it throws, and seconds it cannot move for. */
  perk: { drive: number; feed: number; pull: number; throw: number; stun: number; shield: boolean };
}

export interface Shown {
  t: number;
  robots: { x: number; z: number; heading: number; wheels: number[]; flywheel: number; intake: number; held: number; turret: number; y: number; q: { x: number; y: number; z: number; w: number }; arm: number; stun: number }[];
  hives: Record<Alliance, number>;
  /** x, y, z, qx, qy, qz, qw for each ball. A ball inside a robot is at y = -1. */
  balls: Float32Array;
  /** For each ball: -1 outside a robot, or the robot's number times 8 plus its place in line. */
  inside: Int8Array;
  /** 1 for a ball on its way to a HIVE. */
  flying: Uint8Array;
  events: ArenaEvent[];
  /** Only in Battle: the power-up waiting, what each robot has, and what happened in this tick. */
  battle?: { waiting: { power: Power; x: number; z: number } | null; worn: { power: Power | null; safe: boolean }[]; now: BattleEvent[] };
}

export interface Entry { who: Alliance; make?: Make; /** Its parts, when they are not the ones that make comes with. */ spec?: Spec; start: { x: number; z: number; heading: number }; preload?: number; floor?: boolean; mind?: Mind }
export interface Setup {
  /** Balls in the red robot at the start. */
  preload?: number;
  loose?: readonly (readonly [x: number, z: number])[];
  start?: { x: number; z: number; heading: number };
  make?: Make;
  spec?: Spec;
  /** The player's side. */
  who?: Alliance;
  /** The player's first balls lie on the floor against the robot instead of inside it. G304 G allows both. */
  floor?: boolean;
  /** The computer drives the first robot too, for a match nobody is playing. */
  mind?: Mind;
  /** Everybody else on the field. */
  others?: readonly Entry[];
  /** Leaves the balls that belong to a match off the field. */
  bare?: boolean;
  /** Puts the other 5 NECTAR for each side beside the field. */
  stock?: boolean;
  /** No balls in the FLOWERS, for a round that is not about them. */
  noFlowers?: boolean;
  /** Red NECTAR waiting on the floor, x and z. */
  nectar?: readonly (readonly [number, number])[];
  /** Every small chance in the arena comes from this number, so the same one plays out the same way. */
  seed?: number;
}

export const FLOWERS = season.field.flowers.map((f) => ({ x: (f.x - CENTRE) / 100, z: -(f.y - CENTRE) / 100 }));
const rect = (z: { x0: number; y0: number; x1: number; y1: number }) => ({ x0: (z.x0 - CENTRE) / 100, x1: (z.x1 - CENTRE) / 100, z0: -(z.y1 - CENTRE) / 100, z1: -(z.y0 - CENTRE) / 100 });
export const GARDENS = { red: rect(season.field.gardens.red), blue: rect(season.field.gardens.blue) };
export const PARKING = { red: rect(season.field.loadingZones.red), blue: rect(season.field.loadingZones.blue) };
export const touches = (x: number, z: number, r: number, a: ReturnType<typeof rect>) => x + r > a.x0 && x - r < a.x1 && z + r > a.z0 && z - r < a.z1;
export const ahead = (h: number): [x: number, z: number] => [-Math.sin(h), -Math.cos(h)];
export const cornerReach = (r: { heading: number; build: Build }): number => r.build.half * (Math.abs(Math.cos(r.heading)) + Math.abs(Math.sin(r.heading)));
export const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));

/** Robots, balls, HIVES and FLOWERS, and how they push each other about. It knows nothing of points or fouls. */
export class Physics {
  readonly world: RAPIER.World;
  readonly balls: Ball[] = [];
  readonly robots: Robot[] = [];
  readonly hives: Record<Alliance, Hive>;
  /** What the launcher's motors feel. NECTAR takes more out of them. */
  readonly flywheel = { spinMs: LAUNCHER.spinMs as number, loss: LAUNCHER.loss.pollen as number };
  timeS = 0;
  events: ArenaEvent[] = [];
  private luck: number;

  constructor(private readonly rapier: R, setup: Setup = {}) {
    const world = this.world = new rapier.World({ x: 0, y: -9.81, z: 0 });
    world.timestep = STEP_S;
    this.luck = 1 + ((setup.seed ?? 1) * 7919) % 2147483646;
    // Seeds next to each other begin alike, so skip a few.
    for (let i = 0; i < 5; i++) this.chance();
    this.buildField();
    this.hives = { red: new Hive(rapier, world, 'red', season.field.hive.raisedAtStart.red as 'audience'), blue: new Hive(rapier, world, 'blue', season.field.hive.raisedAtStart.blue as 'far') };
    this.addRobot({ who: setup.who ?? 'red', ...(setup.spec ? { spec: setup.spec } : {}), ...(setup.make ? { make: setup.make } : {}), ...(setup.floor ? { floor: true } : {}), start: setup.start ?? { x: -0.75, z: 1.35, heading: 0 }, preload: setup.preload ?? MAX_HELD, ...(setup.mind ? { mind: setup.mind } : {}) });
    for (const o of setup.others ?? []) this.addRobot(o);

    if (!setup.noFlowers) FLOWERS.forEach((f) => { for (let i = 0; i < 4; i++) this.addBall('pollen', { x: f.x, y: POLLEN_R + 0.001 + i * (POLLEN_R * 2 + 0.0005), z: f.z }); });
    if (!setup.bare) for (let i = 0; i < 4; i++) {
      this.addBall('pollen', { x: GARDENS.red.x0 + POLLEN_R * (1 + 2 * i) + i * 0.002, y: POLLEN_R, z: INNER - POLLEN_R - 0.002 });
      this.addBall('pollen', { x: GARDENS.blue.x1 - POLLEN_R * (1 + 2 * i) - i * 0.002, y: POLLEN_R, z: -INNER + POLLEN_R + 0.002 });
    }
    for (const [x, z] of setup.loose ?? []) this.addBall('pollen', { x, y: POLLEN_R, z });
    for (const who of ['red', 'blue'] as const) for (let i = 0; i < season.pieces.nectar.startInCell; i++) {
      const h = this.hives[who], c = Math.cos(h.phi), s = Math.sin(h.phi);
      const y = HIVE.floorY + NECTAR_R + 0.003, z = h.way * (HIVE.back + NECTAR_R + 0.01);
      // Against the back of the CELL, in a line that starts from the side nearest its own team.
      const out = who === 'red' ? -1 : 1;
      this.addBall(nectarOf(who), { x: HIVE.pivotX[who] + out * (HIVE.halfWidth - NECTAR_R - 0.004 - i * (NECTAR_R * 2 + 0.004)), y: HIVE.pivotY + y * c - z * s, z: y * s + z * c });
    }
    for (const [x, z] of setup.nectar ?? []) this.addBall('nectarRed', { x, y: NECTAR_R, z });
    if (setup.stock) for (const who of ['red', 'blue'] as const) for (let i = 0; i < season.pieces.nectar.startInAllianceArea; i++) {
      const a = PARKING[who];
      this.addBall(nectarOf(who), { x: (who === 'red' ? -1 : 1) * (INNER + 0.2), y: NECTAR_R + 0.02, z: (a.z0 + a.z1) / 2 + (i - 2) * 0.1 }, 'stock');
    }
  }

  /** The next small chance, 0 to 1. */
  chance(): number { return (this.luck = (this.luck * 16807) % 2147483647) / 2147483647; }

  /* ------------------------------------------------------------ building */

  private buildField(): void {
    const { rapier: R, world } = this;
    const still = world.createRigidBody(R.RigidBodyDesc.fixed());
    const put = (d: RAPIER.ColliderDesc, x: number, y: number, z: number, grip = 0.6, filter = GROUP.ball | GROUP.robot) =>
      world.createCollider(d.setTranslation(x, y, z).setFriction(grip).setRestitution(2 * feel.bounceOnTile - feel.bounceOnBall).setCollisionGroups(groups(GROUP.fixed, filter)), still);
    // The robot rides on its wheels, which drivetrain.ts works out, so the floor holds up balls, and a robot that has fallen over.
    put(R.ColliderDesc.cuboid(12, 0.5, 12), 0, -0.5, 0, 0.7);
    const T = 0.05;
    for (const s of [-1, 1]) {
      put(R.ColliderDesc.cuboid(T, WALL_TOP / 2, INNER + 2 * T), s * (INNER + T), WALL_TOP / 2, 0, 0.3);
      put(R.ColliderDesc.cuboid(INNER + 2 * T, WALL_TOP / 2, T), 0, WALL_TOP / 2, s * (INNER + T), 0.3);
      put(R.ColliderDesc.cuboid(HIVE.foot.halfX, HIVE.foot.height / 2, HIVE.foot.halfZ), s * HIVE.foot.x, HIVE.foot.height / 2, 0, 0.3);
      // To a robot the rail is a wall, so no corner climbs on top of it and hangs there.
      put(R.ColliderDesc.cuboid(HIVE.foot.halfX, 0.15, HIVE.foot.halfZ), s * HIVE.foot.x, 0.15, 0, 0.3, GROUP.robot);
      for (const sz of [-1, 1]) {
        const { from, to, size } = HIVE.leg;
        const d = { x: s * (to.x - from.x), y: to.y - from.y, z: sz * (to.z - from.z) };
        const long = Math.hypot(d.x, d.y, d.z);
        // Turns a tall box onto the leg's own line.
        const [ax, az, w] = [d.z / long, -d.x / long, 1 + d.y / long], n = Math.hypot(ax, az, w);
        world.createCollider(R.ColliderDesc.cuboid(size / 2, long / 2, size / 2).setTranslation(s * (from.x + to.x) / 2, (from.y + to.y) / 2, sz * (from.z + to.z) / 2)
          .setRotation({ x: ax / n, y: 0, z: az / n, w: w / n }).setFriction(0.3).setRestitution(0.35).setCollisionGroups(groups(GROUP.fixed, GROUP.ball | GROUP.robot)), still);
      }
    }
    for (const f of FLOWERS) this.buildFlower(f, put);
  }

  /** A FLOWER: a ring on the floor, a ring with a smaller hole above it, four pipes, and an open top with a backstop.
      NECTAR is wider than the hole in the middle ring, so it never comes out of the bottom. */
  private buildFlower(f: { x: number; z: number }, put: (d: RAPIER.ColliderDesc, x: number, y: number, z: number, grip?: number, filter?: number) => RAPIER.Collider): void {
    const R = this.rapier, k = season.field.flower, cm = 0.01, N = 12;
    // Which way its wall is.
    const wall = Math.abs(f.x) > Math.abs(f.z) ? Math.atan2(0, Math.sign(f.x)) : Math.atan2(Math.sign(f.z), 0);
    const ring = (hole: number, thick: number, low: number, high: number, only: (off: number) => boolean = () => true) => {
      for (let i = 0; i < N; i++) {
        const a = wall + (i * 2 * Math.PI) / N, r = hole + thick / 2;
        if (!only(wrap(a - wall))) continue;
        put(R.ColliderDesc.cuboid(thick / 2, (high - low) / 2, (hole + thick) * Math.tan(Math.PI / N)).setRotation({ x: 0, y: Math.sin(-a / 2), z: 0, w: Math.cos(-a / 2) }), f.x + Math.cos(a) * r, (low + high) / 2, f.z + Math.sin(a) * r, 0.3, GROUP.ball);
      }
    };
    ring((k.lowerRing.holeCm / 2) * cm, 0.024, 0, k.lowerRing.topCm * cm);
    ring((k.middleRing.holeCm / 2) * cm, 0.02, k.middleRing.bottomCm * cm, k.middleRing.topCm * cm);
    ring((k.topOpeningCm / 2) * cm, 0.012, k.topRing.bottomCm * cm, k.topRing.topCm * cm);
    ring((k.topOpeningCm / 2) * cm, 0.007, k.topRing.topCm * cm, (k.topHeightCm + k.backstopTallCm) * cm, (off) => Math.abs(off) < 1.4);
    const pipe = (a: number, out: number, r: number, low: number, high: number) => put(R.ColliderDesc.cylinder((high - low) / 2, r), f.x + Math.cos(a) * out, (low + high) / 2, f.z + Math.sin(a) * out, 0.3, GROUP.ball);
    for (let i = 0; i < 4; i++) pipe(wall + Math.PI / 4 + (i * Math.PI) / 2, k.pipes.fromMiddleCm * cm, (k.pipes.diameterCm / 2) * cm, 0.108, 0.54);
    for (const s of [-1, 1]) pipe(wall + s * 0.6, 0.0564, 0.013, 0.009, 0.104);
    // Robots meet the outside of it.
    const along = Math.abs(Math.cos(wall)) > 0.5, deep = (k.sizeCm.deep / 2) * cm, wide = (k.sizeCm.wide / 2) * cm;
    put(R.ColliderDesc.cuboid(along ? deep : wide, 0.22, along ? wide : deep), f.x, 0.32, f.z, 0.3, GROUP.robot);
  }

  private addRobot({ who, make: like = 'quick', spec = STOCK[like], start: at, preload = MAX_HELD, floor = false, mind }: Entry): void {
    const build = buildOf(spec), { make } = spec;
    const { rapier: R, world } = this;
    const m = build.drive.massKg, spin = spinInertia(m), { low, top, round } = ROBOT, up = build.weightUp;
    const body = world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(at.x, up, at.z).setRotation({ x: 0, y: Math.sin(at.heading / 2), z: 0, w: Math.cos(at.heading / 2) })
      .setCanSleep(false).setCcdEnabled(true).setAngularDamping(0.4)
      .setAdditionalMassProperties(m, { x: 0, y: 0, z: 0 }, { x: spin * 0.65, y: spin, z: spin * 0.65 }, { x: 0, y: 0, z: 0, w: 1 }));
    // Slippery sides, so it slides along what it touches.
    const part = (d: RAPIER.ColliderDesc, x: number, y: number, z: number, filter: number) => world.createCollider(d.setTranslation(x, y - up, z).setDensity(0).setFriction(0.04).setFrictionCombineRule(R.CoefficientCombineRule.Min)
      .setRestitution(filter === GROUP.ball ? 0.2 : 0.08).setRestitutionCombineRule(R.CoefficientCombineRule.Min).setCollisionGroups(groups(GROUP.robot, filter)), body);
    const h = build.half - round;
    part(R.ColliderDesc.roundCuboid(h, (top - low) / 2 - round, h, round), 0, (top + low) / 2, 0, GROUP.fixed | GROUP.robot);
    // Balls meet a robot with an open mouth across its front. The front is toward minus z.
    const { deep, tall } = MOUTH, { half, pickHalf } = build, cheek = (half - pickHalf) / 2;
    part(R.ColliderDesc.cuboid(half, (top - low) / 2, half - deep / 2), 0, (top + low) / 2, deep / 2, GROUP.ball);
    part(R.ColliderDesc.cuboid(half, (top - tall) / 2, deep / 2), 0, (top + tall) / 2, -half + deep / 2, GROUP.ball);
    for (const s of [-1, 1]) part(R.ColliderDesc.cuboid(cheek, (tall - low) / 2, deep / 2), s * (half - cheek), (tall + low) / 2, -half + deep / 2, GROUP.ball);
    const shutter = part(R.ColliderDesc.cuboid(pickHalf, (tall - low) / 2, 0.01), 0, (tall + low) / 2, -half + 0.012, GROUP.ball);
    const robot: Robot = {
      who, n: this.robots.length, spec, make, build, mind: mind ?? null, turret: 0, careful: false, guarded: false, holding: false, filling: preload === 0 || floor, launches: 0, scored: 0,
      atWall: Math.max(Math.abs(at.x), Math.abs(at.z)) + build.half > INNER - 0.06, body, drive: new Drivetrain(1, build.drive),
      x: at.x, z: at.z, heading: at.heading, vx: 0, vz: 0, turning: 0, held: [], wheelTurns: [0, 0, 0, 0], wait: 0, feed: 0, flywheel: 0, intake: 0, hitWall: false, press: { x: 0, z: 0, left: 0 },
      q: body.rotation(), y: up, upright: 1, fellS: 0, jam: 0, arm: 0, claw: null, shutter, trying: false, slide: true, perk: { drive: 1, feed: 1, pull: 1, throw: 1, stun: 0, shield: false } };
    this.robots.push(robot);
    if (floor) { const [fx, fz] = ahead(at.heading); for (let i = 0; i < preload; i++) { const out = build.half + POLLEN_R + 0.001, side = (i - (preload - 1) / 2) * (POLLEN_R * 2 + 0.002); this.addBall('pollen', { x: at.x + fx * out - fz * side, y: POLLEN_R, z: at.z + fz * out + fx * side }).by = robot.n; } return; }
    for (let i = 0; i < preload; i++) { const b = this.addBall('pollen', { x: at.x, y: 0.2, z: at.z }, 'held'); b.ride = 1; b.by = robot.n; robot.held.push(b); }
  }

  private addBall(kind: PieceKind, p: V3, at: Ball['at'] = 'free'): Ball {
    const { rapier: R, world } = this;
    const radius = radiusOf(kind);
    const body = world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(p.x, p.y, p.z).setLinearDamping(feel.rollSlowPerSecond).setAngularDamping(feel.spinSlowPerSecond).setCcdEnabled(true));
    world.createCollider(R.ColliderDesc.ball(radius).setMass(kg(kind)).setFriction(feel.grip).setRestitution(feel.bounceOnBall)
      .setCollisionGroups(groups(GROUP.ball, GROUP.fixed | GROUP.ball | GROUP.robot | GROUP.hive)), body);
    if (at !== 'free') body.setEnabled(false);
    const ball: Ball = { kind, radius, body, at, flower: -1, by: -1, spilled: false, entering: null, ride: 0, p: { ...p }, v: { x: 0, y: 0, z: 0 }, q: { x: 0, y: 0, z: 0, w: 1 }, awake: true, already: false, shot: null, outS: 0, takenAt: -9 };
    this.balls.push(ball);
    return ball;
  }

  /** One tick: every robot does what it was asked for 20 ms. */
  protected run(asks: readonly Ask[]): void {
    for (const r of this.robots) { r.hitWall = false; r.trying = asks[r.n]!.wheels.some((w) => Math.abs(w.power) > 0.2); }
    for (let i = 0; i < STEPS; i++) {
      for (const r of this.robots) this.drive(r, asks[r.n]!.wheels);
      this.step();
      this.stepped();
    }
    const dt = STEP_S * STEPS;
    for (const r of this.robots) this.work(r, asks[r.n]!, dt);
  }
  /** After each small step, for whoever keeps the score. */
  protected stepped(): void { /* Nothing here needs it. */ }

  /** The pick-up, the turret, the launcher and the arm. */
  private work(r: Robot, ask: Ask, dt: number): void {
    r.intake = ask.intake;
    if (ask.spin !== undefined) r.flywheel += (ask.spin - r.flywheel) * (1 - Math.exp(-dt * 1000 / LAUNCHER.spinMs)); else if (ask.flywheel !== undefined) r.flywheel = ask.flywheel;
    if (r.build.turret) {
      const to = turretAngle(ask.turret ?? 0.5) - r.turret;
      r.turret += Math.max(-TURRET.radS * dt, Math.min(TURRET.radS * dt, to));
    }
    this.pickUp(r, ask.intake, dt);
    this.lift(r, ask.arm ?? 0, ask.open === true, dt);
    r.holding = false;
    if (r.held.length === 0) r.filling = true; else if (r.held.length >= 3) r.filling = false;
    if ((ask.feeder ?? 0) > 0.05 && r.held.length) {
      r.feed = Math.min(1, r.feed + (ask.feeder! * dt * r.perk.feed) / r.build.feedS);
      if (r.feed < 1 || r.held[0]!.ride < 1 || r.upright < 0.7) return;
      if ((r.careful && !this.aim(r).goes) || (r.guarded && this.cannot(r))) { r.holding = true; return; }
      r.feed = 0;
      // Two barrels need two balls that have come all the way through.
      const both = r.build.barrels === 2 && (r.held[1]?.ride ?? 0) >= 1;
      const { flywheel } = r;
      this.launch(r, both ? -LAUNCHER.apart : 0);
      // Each barrel has wheels of its own, so the second ball gets a full throw too.
      if (both) { r.flywheel = flywheel; this.launch(r, LAUNCHER.apart); }
    } else r.feed = Math.min(r.feed, 0.6);
  }

  /** The wheels change the robot's speed, then the physics engine decides what it runs into. */
  private drive(r: Robot, wheels: readonly WheelAsk[]): void {
    const [fx, fz] = ahead(r.heading), m = r.build.drive.massKg;
    const v = r.drive.v;
    const was = { forward: v.forward, right: v.right };
    v.forward = r.vx * fx + r.vz * fz;
    v.right = -r.vx * fz + r.vz * fx;
    v.turn = r.turning;
    const lost = Math.hypot(was.forward - v.forward, was.right - v.right);
    if (lost > 0.05) r.hitWall = true;
    if (lost > 0.35) this.bumped(r, lost);
    // The speed the wall took away points into the wall. Robots do not count: those you may push.
    if (lost > 0.012 && !this.robots.some((o) => o !== r && Math.hypot(o.x - r.x, o.z - r.z) < 0.72)) {
      const df = was.forward - v.forward, dr = was.right - v.right;
      r.press = { x: (df * fx - dr * fz) / lost, z: (df * fz + dr * fx) / lost, left: 20 };
    } else r.press.left = Math.max(0, r.press.left - 1);
    this.stand(r);
    const from = { ...v };
    if (r.perk.stun > 0) wheels = STILL;
    else if (r.perk.drive !== 1) wheels = wheels.map((w) => ({ ...w, power: w.power * r.perk.drive }));
    r.drive.step(r.slide && r.press.left > 0 && !r.build.drive.tank ? alongWall(wheels, r.press, fx, fz) : wheels, STEP_S);
    // The wheels push at the floor, below the robot's weight, so it leans back when it speeds up.
    const df = (v.forward - from.forward) * m, dr = (v.right - from.right) * m, at = r.body.translation();
    r.body.applyImpulseAtPoint({ x: df * fx - dr * fz, y: 0, z: df * fz + dr * fx }, { x: at.x, y: Math.max(0, at.y - r.build.weightUp), z: at.z }, true);
    r.body.applyTorqueImpulse({ x: 0, y: (v.turn - from.turn) * spinInertia(m), z: 0 }, true);
    if (r.trying) this.guide(r, fx, fz, wheels.reduce((n, w) => n + w.power, 0) / 4);
    for (let i = 0; i < 4; i++) r.wheelTurns[i]! += (r.drive.rims[i]! * STEP_S) / r.build.drive.wheelR;
  }

  /** Slanted guides on the front slide it sideways until a FLOWER it is pushed against is in its middle.
      With the arm up, help also turns it flat to the wall, as pushing into a wall does to a real robot. */
  private guide(r: Robot, fx: number, fz: number, push: number): void {
    const { half } = r.build, helped = r.slide && r.arm > 0.5 && push > 0.05;
    for (const f of FLOWERS) {
      if (helped && Math.hypot(f.x - r.x, f.z - r.z) < 0.5) {
        const flat = Math.abs(f.x) > Math.abs(f.z) ? (f.x > 0 ? -Math.PI / 2 : Math.PI / 2) : f.z > 0 ? Math.PI : 0, off = wrap(flat - r.heading);
        if (Math.abs(off) < 1.2) {
          const want = Math.max(-1.5, Math.min(1.5, off * 5)), m = r.build.drive.massKg;
          r.body.applyTorqueImpulse({ x: 0, y: Math.max(-0.3, Math.min(0.3, want - r.turning)) * spinInertia(m), z: 0 }, true);
          const [wx, wz] = ahead(flat), aside = -(f.x - r.x) * wz + (f.z - r.z) * wx, now = -r.vx * wz + r.vz * wx;
          const to = Math.max(-0.06, Math.min(0.06, Math.max(-0.25, Math.min(0.25, aside * 4)) - now)) * m;
          r.body.applyImpulse({ x: -wz * to, y: 0, z: wx * to }, true);
          continue;
        }
      }
      const dx = f.x - r.x, dz = f.z - r.z, front = dx * fx + dz * fz - half, side = -dx * fz + dz * fx;
      if (front < 0.03 || front > 0.1 || Math.abs(side) > 0.12 || Math.abs(side) < 0.002) continue;
      const now = -r.vx * fz + r.vz * fx, shove = Math.max(-0.06, Math.min(0.06, Math.max(-0.22, Math.min(0.22, side * 5)) - now)) * r.build.drive.massKg;
      r.body.applyImpulse({ x: -fz * shove, y: 0, z: fx * shove }, true);
    }
  }

  /** Each wheel holds up its corner like a stiff spring. How hard it is pressed down is how well it grips. */
  private stand(r: Robot): void {
    const m = r.build.drive.massKg, up = r.build.weightUp, k = (m * G) / 4 / ROBOT.sag, c = 2 * ROBOT.damping * Math.sqrt((k * m) / 4), out = r.build.half * 0.8;
    const p = r.body.translation(), v = r.body.linvel(), w = r.body.angvel(), { share } = r.drive;
    for (let i = 0; i < 4; i++) {
      const d = turnBy(r.q, { x: i % 2 ? out : -out, y: -up - ROBOT.sag, z: i < 2 ? -out : out });
      const press = -(p.y + d.y), rise = v.y + w.z * d.x - w.x * d.z;
      const n = press > 0 && r.upright > 0.5 ? Math.max(0, Math.min(m * G * 3, k * press - c * rise)) : 0;
      share[i] = (n * 4) / (m * G);
      if (n) r.body.applyImpulseAtPoint({ x: 0, y: n * STEP_S, z: 0 }, { x: p.x + d.x, y: p.y + d.y, z: p.z + d.z }, true);
    }
    // One that has fallen over is stood up again where it is.
    r.fellS = r.upright < 0.5 ? r.fellS + STEP_S : 0;
    if (r.fellS > 0 && r.fellS <= STEP_S) this.events.push({ kind: 'fell', at: { x: r.x, y: 0.2, z: r.z }, who: r.who, by: r.n });
    if (r.fellS > FELL_S) {
      const back = (n: number) => Math.max(-INNER + r.build.half * 1.5, Math.min(INNER - r.build.half * 1.5, n));
      r.body.setTranslation({ x: back(p.x), y: up + 0.02, z: back(p.z) }, true);
      r.body.setRotation({ x: 0, y: Math.sin(r.heading / 2), z: 0, w: Math.cos(r.heading / 2) }, true);
      r.body.setLinvel({ x: 0, y: 0, z: 0 }, true); r.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
      this.events.push({ kind: 'up', at: { x: r.x, y: 0.2, z: r.z }, who: r.who, by: r.n });
    }
  }

  /** A robot lost this much speed at once, so it ran into something. */
  private bumped(r: Robot, lost: number): void {
    const near = this.robots.filter((o) => o !== r).sort((a, b) => Math.hypot(a.x - r.x, a.z - r.z) - Math.hypot(b.x - r.x, b.z - r.z))[0];
    const { half } = r.build;
    const into = near && Math.hypot(near.x - r.x, near.z - r.z) < (half + near.build.half) * 1.45 ? 'robot' as const
      : Math.abs(r.x) < HIVE.foot.x + half * 1.5 && Math.abs(r.z) < HIVE.foot.halfZ + half * 1.5 ? 'hive' as const
      : FLOWERS.some((f) => Math.hypot(f.x - r.x, f.z - r.z) < half * 1.45 + 0.08) ? 'flower' as const : 'wall' as const;
    this.events.push({ kind: 'bump', at: { x: r.x, y: 0.15, z: r.z }, who: r.who, by: r.n, force: Math.min(1, lost / 2), into, ...(into === 'robot' ? { other: near!.n } : {}) });
    if (lost > KNOCK && !r.perk.shield) { const loose = r.held.find((b) => b.ride < 1) ?? (this.chance() < 0.3 ? r.held.at(-1) : undefined); if (loose) this.shake(r, loose); }
  }

  /** A ball falls out of a robot's front. */
  shake(r: Robot, b: Ball): void {
    const [fx, fz] = ahead(r.heading), d = r.build.half + b.radius + 0.02, side = (this.chance() - 0.5) * 0.2;
    r.held = r.held.filter((o) => o !== b);
    this.release(b, { x: r.x + fx * d - fz * side, y: b.radius + 0.06, z: r.z + fz * d + fx * side }, { x: r.vx + fx * 0.8, y: 0.6, z: r.vz + fz * 0.8 });
    this.events.push({ kind: 'drop', at: { ...b.p }, who: r.who, by: r.n });
  }

  private step(): void {
    for (const h of [this.hives.red, this.hives.blue]) h.before();
    for (const r of this.robots) this.roll(r);
    for (const b of this.balls) if (b.at === 'free' && b.awake) this.air(b);
    this.world.step();
    this.timeS += STEP_S;
    for (const r of this.robots) {
      const p = r.body.translation(), v = r.body.linvel(), q = r.q = r.body.rotation(), to = turnBy(q, { x: 0, y: 0, z: -1 });
      r.x = p.x; r.y = p.y; r.z = p.z; r.vx = v.x; r.vz = v.z;
      r.upright = 1 - 2 * (q.x * q.x + q.z * q.z);
      if (Math.hypot(to.x, to.z) > 0.3) r.heading = Math.atan2(-to.x, -to.z);
      r.turning = r.body.angvel().y;
    }
    for (const who of ['red', 'blue'] as const) if (this.hives[who].after()) this.events.push({ kind: 'tip', at: this.hives[who].middle(), who });
    for (const b of this.balls) if (b.at === 'free') this.follow(b);
    this.loosen();
  }

  /** POLLEN is narrower than every hole in a FLOWER, so it always drops. The physics sometimes wedges one with nothing
      under it, and a real one rattles loose, so this turns it a little. */
  private loosen(): void {
    for (const b of this.balls) {
      if (b.flower < 0 || b.at !== 'free' || b.kind !== 'pollen' || b.p.y < b.radius * 1.4 || Math.abs(b.v.y) > 0.02) continue;
      if (this.balls.some((o) => o !== b && o.flower === b.flower && o.at === 'free' && o.p.y < b.p.y - 0.02 && o.p.y > b.p.y - b.radius - o.radius - 0.004)) continue;
      const way = b.p.x * 90 + b.p.z * 50 + this.timeS * 7;
      b.body.setAngvel({ x: Math.cos(way) * 9, y: 0, z: Math.sin(way) * 9 }, true);
      b.awake = true;
    }
  }

  /** Air slows a fast ball, more the faster it goes, and a spinning ball bends. */
  private air(b: Ball): void {
    const speed = Math.hypot(b.v.x, b.v.y, b.v.z);
    if (speed < 1) return;
    const w = b.shot ? b.body.angvel() : NONE;
    b.v = flown(b.kind, b.v, w);
    b.body.setLinvel(b.v, true);
  }

  private follow(b: Ball): void {
    b.awake = !b.body.isSleeping();
    // One that comes to rest outside the wall still has to be put back.
    if (!b.awake && b.outS === 0) return;
    const was = b.p, before = b.v;
    const p = b.p = b.body.translation();
    const v = b.v = b.body.linvel();
    b.q = b.body.rotation();
    const jolt = Math.hypot(v.x - before.x, v.y - before.y + 9.81 * STEP_S, v.z - before.z);
    if (jolt > 0.9) this.events.push({ kind: 'hit', at: { ...p }, force: Math.min(1, jolt / 6) });
    if (b.shot) this.watch(b, was);
    this.place(b, was);
    // Over the wall. Somebody beside the field drops it back in.
    if (Math.abs(p.x) > INNER + 0.05 || Math.abs(p.z) > INNER + 0.05 || p.y < -0.1) {
      b.outS += STEP_S;
      if (b.outS > 1.2 || p.y < -0.1) {
        const back = (n: number) => Math.max(-INNER + 0.15, Math.min(INNER - 0.15, n));
        b.body.setTranslation({ x: back(p.x), y: 0.45, z: back(p.z) }, true);
        b.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
        b.outS = 0;
        this.events.push({ kind: 'back', at: { x: back(p.x), y: 0.45, z: back(p.z) } });
      }
    } else b.outS = 0;
  }

  /** Follows a launched ball until it is in, or on the floor. */
  private watch(b: Ball, was: V3): void {
    const shot = b.shot!, hive = this.hives[shot.who];
    const at = hive.crosses(was, b.p);
    if (at) {
      if (hive.fits(at, b.radius)) shot.in = true;
      else shot.passed ??= at;
    }
    if (shot.in && hive.holds(b.p, 0)) {
      this.robots[shot.by]!.scored++;
      this.events.push({ kind: 'in', at: { ...b.p }, who: shot.who, by: shot.by, moving: shot.moving, ball: this.balls.indexOf(b) });
      b.shot = null;
    } else if (b.p.y < b.radius + 0.02 || Math.abs(b.p.x) > INNER + 0.04 || Math.abs(b.p.z) > INNER + 0.04) {
      this.events.push({ kind: 'miss', at: { ...b.p }, who: shot.who, by: shot.by, why: this.why(shot, b) });
      b.shot = null;
    }
  }

  /** Notices a ball going into a FLOWER, out of a HIVE, or landing after a person sent it in. */
  private place(b: Ball, was: V3): void {
    const top = season.field.flower.topHeightCm / 100, n = b.p.y < top + b.radius * 0.5 ? FLOWERS.findIndex((f) => Math.hypot(b.p.x - f.x, b.p.z - f.z) < 0.055) : -1;
    if (n >= 0 && b.flower < 0 && was.y > 0.45) this.events.push({ kind: 'flower', at: { ...b.p }, flower: n, ball: this.balls.indexOf(b), ...(b.by < 0 ? {} : { by: b.by, who: this.robots[b.by]!.who }) });
    b.flower = n;
    const low = b.p.y < b.radius + 0.02;
    if (low) { b.spilled = false; b.entering = null; }
    else if (!b.shot && was.y > 0.75 && b.p.y <= 0.75 && Math.abs(b.p.x) < 0.7) b.spilled = true;
  }

  private why(shot: NonNullable<Ball['shot']>, b: Ball): Miss {
    const hive = this.hives[shot.who];
    if (shot.in) return 'out';
    if (!shot.side || hive.tips !== shot.tips) return 'side';
    const target = hive.middle();
    const want = Math.atan2(-(target.x - shot.from.x), -(target.z - shot.from.z));
    const off = wrap(Math.atan2(-(b.p.x - shot.from.x), -(b.p.z - shot.from.z)) - want);
    const far = Math.hypot(target.x - shot.from.x, target.z - shot.from.z);
    if (shot.passed ? Math.abs(shot.passed.x) > HIVE.halfWidth - b.radius : Math.sin(Math.abs(shot.heading)) * far > HIVE.halfWidth) return (shot.passed ? off : shot.heading) > 0 ? 'left' : 'right';
    if (far < 0.45) return 'close';
    return shot.passed && shot.passed.y > HIVE.sideTop ? 'fast' : 'slow';
  }

  /* ------------------------------------------------------------ robot parts */

  /** How many balls a robot has, with the one in its claw. */
  has(r: Robot): number { return r.held.length + (r.claw ? 1 : 0); }

  /** The balls the roller touches now, nearest the robot first. */
  private *atMouth(r: Robot): Generator<{ b: Ball; f: number }> {
    const [fx, fz] = ahead(r.heading), { half, pickHalf } = r.build, far = half + MOUTH.roller * r.perk.pull;
    for (const b of this.balls) {
      if (b.at !== 'free' || b.p.y > MOUTH.grip) continue;
      const dx = b.p.x - r.x, dz = b.p.z - r.z;
      if (Math.abs(dx) > 0.7 || Math.abs(dz) > 0.7) continue;
      const f = dx * fx + dz * fz;
      if (f > half - MOUTH.deep && f - b.radius < far && Math.abs(-dx * fz + dz * fx) < pickHalf) yield { b, f };
    }
  }
  private avoids(r: Robot, b: Ball): boolean { return b.kind === nectarOf(r.who === 'red' ? 'blue' : 'red'); }

  /** The roller drags in what it touches. A stopped roller does nothing. The other side's NECTAR is let go by. */
  private roll(r: Robot): void {
    const full = this.has(r) >= MAX_HELD, off = Math.abs(r.intake) < 0.1;
    if (r.shutter.isEnabled() !== (full && r.intake > -0.1)) r.shutter.setEnabled(full && r.intake > -0.1);
    if (off || full || r.jam > 0 || r.upright < 0.7 || r.perk.stun > 0) return;
    const [fx, fz] = ahead(r.heading);
    for (const { b, f } of this.atMouth(r)) {
      if (this.avoids(r, b) && r.intake > 0) continue;
      const go = -MOUTH.pullS * r.intake, now = (b.v.x - r.vx) * fx + (b.v.z - r.vz) * fz;
      const push = Math.max(-0.25, Math.min(0.25, go - now)), lift = f > r.build.half - 0.02 && b.p.y < b.radius + 0.014 && r.intake > 0 ? (b.flower >= 0 ? 0.16 : 0.045) : 0, m = kg(b.kind);
      b.body.applyImpulse({ x: push * fx * m, y: lift * m, z: push * fz * m }, true);
      b.awake = true;
    }
  }

  private pickUp(r: Robot, intake: number, dt: number): void {
    r.wait = Math.max(0, r.wait - dt);
    r.jam = Math.max(0, r.jam - dt * (intake < 0 ? 4 : 1));
    if (r.jam === 0 && intake > 0.1) for (const b of r.held) b.ride = Math.min(1, b.ride + (dt / MOUTH.rideS) * intake);
    if (r.wait > 0 || Math.abs(intake) < 0.1 || r.upright < 0.7 || r.perk.stun > 0) return;
    if (intake < 0) {
      // The last one in is the first one out.
      const b = r.held.at(-1);
      if (!b) return;
      const [fx, fz] = ahead(r.heading), d = r.build.half + b.radius + 0.03;
      r.held.pop();
      this.release(b, { x: r.x + fx * d, y: b.radius + 0.02, z: r.z + fz * d }, { x: r.vx + fx * 0.9, y: 0, z: r.vz + fz * 0.9 });
      this.events.push({ kind: 'spit', at: { ...b.p }, who: r.who, by: r.n });
      r.wait = 0.3;
      return;
    }
    if (this.has(r) >= MAX_HELD || r.jam > 0) return;
    const there = [...this.atMouth(r)].filter(({ b }) => !this.avoids(r, b)), got = there.find(({ f }) => f < r.build.half - MOUTH.grab);
    if (!got) return;
    r.wait = MOUTH.everyS;
    // Two at once can wedge in the pick-up for a moment.
    if (there.length > 1 && this.chance() < MOUTH.jamChance) { r.jam = MOUTH.jamS; this.events.push({ kind: 'jam', at: { ...got.b.p }, who: r.who, by: r.n }); }
    this.take(r, got.b);
  }

  private take(r: Robot, b: Ball): void {
    this.events.push({ kind: 'pickup', at: { ...b.p }, who: r.who, by: r.n, ball: this.balls.indexOf(b) });
    b.at = 'held';
    b.already = false;
    b.shot = null;
    b.entering = null;
    b.flower = -1;
    b.by = r.n;
    b.ride = 0;
    b.takenAt = this.timeS;
    b.body.setEnabled(false);
    // The balls that rested on it feel that it is gone.
    for (const o of this.balls) if (o !== b && o.at === 'free' && Math.hypot(o.p.x - b.p.x, o.p.z - b.p.z) < 0.2) { o.body.wakeUp(); o.awake = true; }
    r.held.push(b);
  }

  /** The arm takes the next ball as it goes up, your own NECTAR before POLLEN, and drops it when the claw opens. */
  private lift(r: Robot, to: number, open: boolean, dt: number): void {
    const was = r.arm, stopped = r.perk.stun > 0 || r.upright < 0.7;
    if (!stopped) r.arm += Math.max(-dt / r.build.armS, Math.min(dt / r.build.armS, Math.max(0, Math.min(1, to)) - r.arm));
    if (r.arm > 0.02 && r.arm > was && !r.claw && !open && r.arm < 0.3) {
      const mine = nectarOf(r.who), b = r.held.find((h) => h.kind === mine && h.ride >= 1) ?? r.held.find((h) => h.ride >= 1);
      if (b) { r.claw = b; r.held = r.held.filter((h) => h !== b); }
    }
    if (!r.claw) return;
    if (r.arm < 0.02) { r.held.unshift(r.claw); r.claw = null; return; }
    if (!open || r.arm < 0.5) return;
    const b = r.claw, p = this.clawAt(r);
    r.claw = null;
    this.release(b, { x: p.x + (this.chance() - 0.5) * 0.008, y: p.y, z: p.z + (this.chance() - 0.5) * 0.008 }, { x: r.vx, y: -0.1, z: r.vz });
    this.events.push({ kind: 'place', at: { ...p }, who: r.who, by: r.n, ball: this.balls.indexOf(b) });
  }
  /** Where the arm holds a ball. */
  clawAt(r: Robot): V3 {
    const out = r.build.half - 0.05 + (ARM.out + 0.05) * Math.min(1, r.arm * 1.6), d = turnBy(r.q, { x: 0, y: ARM.down + (ARM.up - ARM.down) * r.arm - r.build.weightUp, z: -out });
    return { x: r.x + d.x, y: r.y + d.y, z: r.z + d.z };
  }

  /** A person beside the field drops one of their NECTAR over the wall into the LOADING ZONE. */
  send(who: Alliance): Ball | null {
    const b = this.balls.find((o) => o.at === 'stock' && o.kind === nectarOf(who));
    if (!b) return null;
    const a = PARKING[who], x = (a.x0 + a.x1) / 2, free = [0, 1, -1].map((n) => ({ x, z: (a.z0 + a.z1) / 2 + n * 0.17 })).find((s) => !this.blocked(s)) ?? { x, z: (a.z0 + a.z1) / 2 };
    this.release(b, { x: free.x, y: 0.42, z: free.z }, { x: 0, y: 0, z: 0 });
    b.entering = who;
    this.events.push({ kind: 'nectar', at: { ...b.p }, who, ball: this.balls.indexOf(b) });
    return b;
  }
  /** A robot or a ball is in the way of a NECTAR dropped here. */
  private blocked(s: { x: number; z: number }): boolean {
    return this.robots.some((r) => touches(r.x, r.z, cornerReach(r) + NECTAR_R, { x0: s.x, x1: s.x, z0: s.z, z1: s.z })) || this.balls.some((b) => b.at === 'free' && b.p.y < 0.5 && Math.hypot(b.p.x - s.x, b.p.z - s.z) < b.radius + NECTAR_R);
  }
  /** There is room in the LOADING ZONE to drop one so that it meets the floor before a robot. */
  roomToSend(who: Alliance): boolean { const a = PARKING[who]; return [0, 1, -1].some((n) => !this.blocked({ x: (a.x0 + a.x1) / 2, z: (a.z0 + a.z1) / 2 + n * 0.17 })); }

  private release(b: Ball, p: V3, v: V3): void {
    b.at = 'free';
    b.p = p;
    b.v = v;
    b.awake = true;
    b.outS = 0;
    b.body.setEnabled(true);
    b.body.setTranslation(p, true);
    b.body.setLinvel(v, true);
    b.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
  }

  /** Where a ball leaves this robot, and how fast in each direction. The robot's own speed is added. */
  muzzle(r: Robot, speed: number): { p: V3; v: V3 } {
    const [fx, fz] = ahead(r.heading + r.turret), out = r.build.turret ? 0 : LAUNCHER.ahead;
    const a = (LAUNCHER.angleDeg * Math.PI) / 180, flat = speed * Math.cos(a);
    return { p: { x: r.x + fx * out, y: LAUNCHER.up, z: r.z + fz * out }, v: { x: r.vx + fx * flat, y: speed * Math.sin(a), z: r.vz + fz * flat } };
  }

  /** How fast the launcher throws this kind of ball now, m/s. */
  private throwOf(r: Robot, kind: PieceKind): number { return Math.max(0.5, r.flywheel * LAUNCHER.metresPerTick * r.perk.throw * (kind === 'pollen' ? 1 : LAUNCHER.nectar)); }

  /** `aside` is how far right of the middle the barrel is, metres. */
  private launch(r: Robot, aside = 0): void {
    const b = r.held.shift()!, { spread } = r.build, off = () => this.chance() + this.chance() - 1;
    r.launches++;
    const speed = this.throwOf(r, b.kind) * (1 + off() * spread.speed), a = off() * spread.turn;
    const { p, v: straight } = this.muzzle(r, speed), hive = this.hives[r.who], to = hive.middle();
    const v = { x: straight.x * Math.cos(a) + straight.z * Math.sin(a), y: straight.y, z: straight.z * Math.cos(a) - straight.x * Math.sin(a) };
    if (aside) { const [fx, fz] = ahead(r.heading); p.x -= fz * aside; p.z += fx * aside; }
    this.release(b, p, v);
    b.body.setAngvel(this.backspin(r, speed, b.radius), true);
    this.flywheel.loss = b.kind === 'pollen' ? LAUNCHER.loss.pollen : LAUNCHER.loss.nectar;
    r.flywheel *= 1 - this.flywheel.loss;
    b.shot = { who: r.who, by: r.n, tips: hive.tips, from: { ...p }, side: Math.sign(r.z) === hive.way && !hive.moving, heading: wrap(Math.atan2(-v.x, -v.z) - Math.atan2(-(to.x - p.x), -(to.z - p.z))), passed: null, in: false, moving: Math.hypot(r.vx, r.vz) > 0.35 };
    this.events.push({ kind: 'launch', at: { ...p }, who: r.who, by: r.n, force: Math.min(1, speed / 7), ball: this.balls.indexOf(b) });
  }
  private backspin(r: Robot, speed: number, radius: number): V3 {
    const [fx, fz] = ahead(r.heading + r.turret), w = (LAUNCHER.backspin * speed) / radius;
    return { x: -fz * w, y: 0, z: fx * w };
  }

  /** The path the next ball would take if it left now, whether it would go in, and how far off it could land.
      `ticks` is how fast the launcher turns. */
  aim(r: Robot, ticks = r.flywheel): { points: V3[]; goes: boolean; wide: number } {
    const kind = r.held[0]?.kind ?? 'pollen', radius = radiusOf(kind), speed = Math.max(0.5, ticks * LAUNCHER.metresPerTick * r.perk.throw * (kind === 'pollen' ? 1 : LAUNCHER.nectar));
    const { p, v: first } = this.muzzle(r, speed), hive = this.hives[r.who], points: V3[] = [{ ...p }];
    let goes = false, v = first, w = this.backspin(r, speed, radius);
    const start = { ...p }, damp = 1 / (1 + STEP_S * feel.rollSlowPerSecond), spin = 1 / (1 + STEP_S * feel.spinSlowPerSecond);
    for (let i = 1; i < 320; i++) {
      const was = { ...p };
      v = flown(kind, v, w);
      v = { x: v.x * damp, y: (v.y - G * STEP_S) * damp, z: v.z * damp };
      w = { x: w.x * spin, y: w.y * spin, z: w.z * spin };
      p.x += v.x * STEP_S; p.y += v.y * STEP_S; p.z += v.z * STEP_S;
      const at = hive.crosses(was, p);
      if (at && hive.fits(at, radius * 1.15) && !hive.moving) { goes = true; points.push({ ...p }); break; }
      if (i % 6 === 0) points.push({ ...p });
      if (p.y < radius) break;
    }
    // A throw a little faster goes a little farther, by about twice as much. One a little to the side misses by its share of the way.
    const far = Math.hypot(p.x - start.x, p.z - start.z);
    return { points, goes, wide: far * Math.max(2 * r.build.spread.speed, r.build.spread.turn) };
  }

  /** Why no ball can go in from this place, or null. It never says no to a throw that would go in. */
  cannot(r: Robot): Cannot | null {
    const hive = this.hives[r.who], out = r.z * hive.way;
    if (this.aim(r).goes) return null;
    if (out < 0.35) return 'side';
    // From closer than this most throws cannot come down into the HIVE.
    if (out < 1.1) return 'near';
    // A launcher that turns by itself still cannot reach straight behind the robot.
    const to = Math.atan2(-(HIVE.pivotX[r.who] - r.x), -(hive.way * 0.324 - r.z));
    return r.build.turret && Math.abs(wrap(to - r.heading)) > TURRET.rangeRad / 2 - 0.05 ? 'turn' : null;
  }

  inCell(who: Alliance): number { return this.balls.filter((b) => b.at === 'free' && this.hives[who].holds(b.p, 0)).length; }

  /** Everything the picture needs, copied, so it can be drawn between two ticks. */
  show(): Shown {
    const balls = new Float32Array(this.balls.length * 7);
    const inside = new Int8Array(this.balls.length).fill(-1), flying = new Uint8Array(this.balls.length);
    for (const r of this.robots) r.held.forEach((b, slot) => { inside[this.balls.indexOf(b)] = r.n * 8 + slot; });
    this.balls.forEach((b, i) => { if (b.shot) flying[i] = 1; });
    for (const r of this.robots) if (r.claw) { const p = this.clawAt(r); r.claw.p = p; }
    this.balls.forEach((b, i) => balls.set(b.at === 'held' && !this.robots.some((r) => r.claw === b) ? [0, -1, 0, 0, 0, 0, 1] : [b.p.x, b.p.y, b.p.z, b.q.x, b.q.y, b.q.z, b.q.w], i * 7));
    return {
      t: this.timeS,
      robots: this.robots.map((r) => ({ x: r.x, z: r.z, heading: r.heading, wheels: [...r.wheelTurns], flywheel: r.flywheel, intake: r.intake, held: r.held.length, turret: r.turret, y: r.y - r.build.weightUp * r.upright, q: { ...r.q }, arm: r.arm, stun: r.perk.stun })),
      hives: { red: this.hives.red.phi, blue: this.hives.blue.phi },
      balls, inside, flying, events: this.events,
    };
  }

  free(): void { this.world.free(); }
}

/** Help, not physics. With every wheel slipping against a wall, a robot can hardly turn or slide, and that
    feels like being stuck. So the part of the driving that pushes into the wall is taken off the wheels. */
function alongWall(wheels: readonly WheelAsk[], wall: { x: number; z: number }, fx: number, fz: number): WheelAsk[] {
  const [a, b, c, d] = wheels.map((w) => w.power) as [number, number, number, number];
  const f = (a + b + c + d) / 4, s = (a - b - c + d) / 4;
  const into = f * (fx * wall.x + fz * wall.z) + s * (-fz * wall.x + fx * wall.z);
  if (into <= 0.04) return [...wheels];
  const cut = into - 0.04, df = cut * (fx * wall.x + fz * wall.z), ds = cut * (-fz * wall.x + fx * wall.z);
  const off = [df + ds, df - ds, df - ds, df + ds];
  return wheels.map((w, i) => ({ ...w, power: w.power - off[i]! }));
}
/** How much of its speed a ball loses to the air each second, for each m/s it is going. */
const airBrake = (kind: PieceKind): number => (0.5 * AIR * feel.airDrag * Math.PI * radiusOf(kind) ** 2) / kg(kind);
/** Speed after one small step through the air. Backspin holds a ball up a little. */
function flown(kind: PieceKind, v: V3, w: V3): V3 {
  const k = 1 - airBrake(kind) * Math.hypot(v.x, v.y, v.z) * STEP_S, r = radiusOf(kind);
  const lift = (0.5 * AIR * feel.spinLift * Math.PI * r ** 3 * STEP_S) / kg(kind);
  return { x: v.x * k + lift * (w.y * v.z - w.z * v.y), y: v.y * k + lift * (w.z * v.x - w.x * v.z), z: v.z * k + lift * (w.x * v.y - w.y * v.x) };
}
const NONE: V3 = { x: 0, y: 0, z: 0 };
const STILL: readonly WheelAsk[] = [0, 1, 2, 3].map(() => ({ power: 0, coast: false, steady: true }));
/** Seconds a robot lies on its side before somebody stands it up. */
const FELL_S = 2.5;
export const nectarOf = (who: Alliance): PieceKind => (who === 'red' ? 'nectarRed' : 'nectarBlue');
/** Turns a direction by a rotation. */
export function turnBy(q: { x: number; y: number; z: number; w: number }, v: V3): V3 {
  const tx = 2 * (q.y * v.z - q.z * v.y), ty = 2 * (q.z * v.x - q.x * v.z), tz = 2 * (q.x * v.y - q.y * v.x);
  return { x: v.x + q.w * tx + q.y * tz - q.z * ty, y: v.y + q.w * ty + q.z * tx - q.x * tz, z: v.z + q.w * tz + q.x * ty - q.y * tx };
}

let ready: Promise<R> | null = null;
/** The physics engine is big, so it is fetched only by pages that use it. */
export function loadPhysics(): Promise<R> {
  return (ready ??= import('@dimforge/rapier3d-compat').then(async (m) => { await m.default.init(); return m.default; }).catch((e: unknown) => { ready = null; throw e; }));
}
