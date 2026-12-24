import type RAPIER from '@dimforge/rapier3d-compat';
import season from '../../../content/season/biobuzz.json';
import type { Alliance, PieceKind } from '../biobuzz';
import { ARENA_DRIVE, ARENA_TICKS_PER_REV, Drivetrain, spinInertia, type WheelAsk } from '../drivetrain';
import type { Plant, RobotPose } from '../simulation';
import { GROUP, groups, HIVE, Hive, type R, type V3 } from './hive';

/* The arena: the BIOBUZZ field with real 3D physics, for driving and playing. Lessons do not use it.
   Metres here, with y up and the middle of the floor at zero. x runs from red to blue and z runs toward the
   audience, as in the pictures. pose() turns that into the field's centimetres.

   The Java program moves its robot through Plant, one 20 ms tick at a time. Each tick is four physics steps.

   Numbers:
   - Ball weights: AndyMark, POLLEN am-5851 0.055 lb, NECTAR am-5852 0.091 lb. Sizes: the manual.
   - Air drag: 0.47, the usual figure for a smooth ball. https://www1.grc.nasa.gov/beginners-guide-to-aeronautics/drag-of-a-sphere/
   - Motors, wheels and battery: drivetrain.ts.
   Guesses, all of them: bounce and grip of every surface, rolling drag, how the launcher and pick-up work. */

export const STEP_S = 0.005;
const STEPS = 4;
export const POLLEN_R = season.pieces.pollen.diameterCm / 200;
export const NECTAR_R = season.pieces.nectar.diameterCm / 200;
const WEIGHT = { pollen: 0.055 * 0.45359237, nectar: 0.091 * 0.45359237 };
const AIR = 1.2;
const DRAG = 0.47;
const CENTRE = 182.88;
export const INNER = (season.field.insideCm.hi - season.field.insideCm.lo) / 200;
export const WALL_TOP = 0.3228;
export const ROBOT_HALF_M = 0.2286;
const ROBOT_TALL = 0.32;
const MAX_HELD = season.pieces.maxHeldByRobot;
/** Where a ball leaves the robot, and how: metres up and ahead of its middle, degrees above flat. */
export const LAUNCHER = { up: 0.36, ahead: 0.06, angleDeg: 70, metresPerTick: 0.002565, feedS: 0.24 } as const;
const PICKUP = { halfWide: 0.205, reach: 0.1, everyS: 0.16, flowerReach: 0.13, flowerEveryS: 0.35 };

export type Miss = 'slow' | 'fast' | 'close' | 'left' | 'right' | 'side' | 'out';
export interface ArenaEvent {
  kind: 'pickup' | 'launch' | 'in' | 'miss' | 'tip' | 'hit' | 'bump' | 'spit' | 'back';
  at: V3;
  who?: Alliance;
  /** How hard, 0 to 1. */
  force?: number;
  why?: Miss;
}

export interface Ball {
  kind: PieceKind; radius: number; body: RAPIER.RigidBody;
  at: 'free' | 'held' | 'flower';
  flower?: number;
  p: V3; v: V3;
  q: { x: number; y: number; z: number; w: number };
  awake: boolean;
  /** It has not left where it was when the round began, so nobody earned it. */
  already: boolean;
  shot: { who: Alliance; tips: number; from: V3; side: boolean; heading: number; passed: V3 | null; in: boolean } | null;
  outS: number;
  /** When it was picked up, for drawing it going in. */
  takenAt: number;
}

export interface Robot {
  who: Alliance; body: RAPIER.RigidBody; drive: Drivetrain;
  x: number; z: number; heading: number;
  vx: number; vz: number; turning: number;
  held: Ball[];
  wheelTurns: number[];
  wait: number; feed: number; flywheel: number; intake: number; hitWall: boolean;
  /** What it is pressed against: a direction, and for how many more steps. */
  press: { x: number; z: number; left: number };
}

export interface Shown {
  t: number;
  robots: { x: number; z: number; heading: number; wheels: number[]; flywheel: number; intake: number; held: number }[];
  hives: Record<Alliance, number>;
  /** x, y, z, qx, qy, qz, qw for each ball. A ball inside a robot is at y = -1. */
  balls: Float32Array;
  events: ArenaEvent[];
}

export interface Points { tips: number; tipPoints: number; cell: number; garden: number; park: number; total: number }
export interface Setup {
  /** Balls in the red robot at the start. */
  preload?: number;
  loose?: readonly (readonly [x: number, z: number])[];
  start?: { x: number; z: number; heading: number };
  rival?: boolean;
  /** Leaves the balls that belong to a match off the field. */
  bare?: boolean;
}

export const FLOWERS = season.field.flowers.map((f) => ({ x: (f.x - CENTRE) / 100, z: -(f.y - CENTRE) / 100 }));
const rect = (z: { x0: number; y0: number; x1: number; y1: number }) => ({ x0: (z.x0 - CENTRE) / 100, x1: (z.x1 - CENTRE) / 100, z0: -(z.y1 - CENTRE) / 100, z1: -(z.y0 - CENTRE) / 100 });
export const GARDENS = { red: rect(season.field.gardens.red), blue: rect(season.field.gardens.blue) };
export const PARKING = { red: rect(season.field.loadingZones.red), blue: rect(season.field.loadingZones.blue) };
const touches = (x: number, z: number, r: number, a: ReturnType<typeof rect>) => x + r > a.x0 && x - r < a.x1 && z + r > a.z0 && z - r < a.z1;
export const ahead = (h: number): [x: number, z: number] => [-Math.sin(h), -Math.cos(h)];
export const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));

export class Arena implements Plant {
  readonly world: RAPIER.World;
  readonly balls: Ball[] = [];
  readonly robots: Robot[] = [];
  readonly hives: Record<Alliance, Hive>;
  readonly ticksPerCm = ARENA_TICKS_PER_REV / (Math.PI * ARENA_DRIVE.wheelR * 200);
  /** Guesses: a launcher with a heavy flywheel. */
  readonly flywheel = { spinMs: 260, loss: 0.06 };
  timeS = 0;
  events: ArenaEvent[] = [];
  /** Drives the other robot. Called before every tick. */
  rival: ((a: Arena, me: Robot) => { wheels: WheelAsk[]; intake: number; launch: number }) | null = null;
  /** During a match FLOWERS stay shut until the last minute. */
  flowersOpen = true;

  constructor(private readonly rapier: R, setup: Setup = {}) {
    const world = this.world = new rapier.World({ x: 0, y: -9.81, z: 0 });
    world.timestep = STEP_S;
    this.buildField();
    this.hives = { red: new Hive(rapier, world, 'red', season.field.hive.raisedAtStart.red as 'audience'), blue: new Hive(rapier, world, 'blue', season.field.hive.raisedAtStart.blue as 'far') };
    this.addRobot('red', setup.start ?? { x: -0.75, z: 1.35, heading: 0 }, setup.preload ?? MAX_HELD);
    if (setup.rival) this.addRobot('blue', { x: 0.75, z: -1.35, heading: Math.PI }, MAX_HELD);

    FLOWERS.forEach((f, n) => { for (let i = 0; i < 4; i++) this.addBall('pollen', { x: f.x, y: POLLEN_R + 0.01 + i * POLLEN_R * 2, z: f.z }, 'flower', n); });
    if (!setup.bare) for (let i = 0; i < 4; i++) {
      this.addBall('pollen', { x: GARDENS.red.x0 + POLLEN_R * (1 + 2 * i) + i * 0.002, y: POLLEN_R, z: INNER - POLLEN_R - 0.002 });
      this.addBall('pollen', { x: GARDENS.blue.x1 - POLLEN_R * (1 + 2 * i) - i * 0.002, y: POLLEN_R, z: -INNER + POLLEN_R + 0.002 });
    }
    for (const [x, z] of setup.loose ?? []) this.addBall('pollen', { x, y: POLLEN_R, z });
    for (const who of ['red', 'blue'] as const) for (let i = 0; i < season.pieces.nectar.startInCell; i++) {
      const h = this.hives[who], c = Math.cos(h.phi), s = Math.sin(h.phi);
      const y = HIVE.floorY + NECTAR_R + 0.003, z = h.way * (HIVE.back + NECTAR_R + 0.01);
      this.addBall(who === 'red' ? 'nectarRed' : 'nectarBlue', { x: HIVE.pivotX[who] + (i - 1) * (NECTAR_R * 2 + 0.01), y: HIVE.pivotY + y * c - z * s, z: y * s + z * c });
    }
    for (const b of this.balls) b.already = this.scoresNow(b) !== null;
  }

  /* ------------------------------------------------------------ building */

  private buildField(): void {
    const { rapier: R, world } = this;
    const still = world.createRigidBody(R.RigidBodyDesc.fixed());
    const put = (d: RAPIER.ColliderDesc, x: number, y: number, z: number, grip = 0.6, filter = GROUP.ball | GROUP.robot) =>
      world.createCollider(d.setTranslation(x, y, z).setFriction(grip).setRestitution(0.35).setCollisionGroups(groups(GROUP.fixed, filter)), still);
    // The robot rides on its wheels, which drivetrain.ts works out, so the floor is only for balls.
    put(R.ColliderDesc.cuboid(12, 0.5, 12), 0, -0.5, 0, 0.7, GROUP.ball);
    const T = 0.05;
    for (const s of [-1, 1]) {
      put(R.ColliderDesc.cuboid(T, WALL_TOP / 2, INNER + 2 * T), s * (INNER + T), WALL_TOP / 2, 0, 0.3);
      put(R.ColliderDesc.cuboid(INNER + 2 * T, WALL_TOP / 2, T), 0, WALL_TOP / 2, s * (INNER + T), 0.3);
      put(R.ColliderDesc.cuboid(HIVE.foot.halfX, HIVE.foot.height / 2, HIVE.foot.halfZ), s * HIVE.foot.x, HIVE.foot.height / 2, 0, 0.3);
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
    for (const f of FLOWERS) put(R.ColliderDesc.cylinder(season.field.flower.topHeightCm / 200, season.field.flower.radiusCm / 100), f.x, season.field.flower.topHeightCm / 200, f.z, 0.3);
  }

  private addRobot(who: Alliance, at: { x: number; z: number; heading: number }, preload: number): void {
    const { rapier: R, world } = this;
    const m = ARENA_DRIVE.massKg, round = 0.02, spin = spinInertia(m);
    const body = world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(at.x, ROBOT_TALL / 2 + 0.01, at.z).setRotation({ x: 0, y: Math.sin(at.heading / 2), z: 0, w: Math.cos(at.heading / 2) })
      .enabledRotations(false, true, false).enabledTranslations(true, false, true).setCanSleep(false).setCcdEnabled(true)
      .setAdditionalMassProperties(m, { x: 0, y: 0, z: 0 }, { x: spin, y: spin, z: spin }, { x: 0, y: 0, z: 0, w: 1 }));
    const h = ROBOT_HALF_M - round;
    // Slippery sides, so it slides along what it touches.
    world.createCollider(R.ColliderDesc.roundCuboid(h, ROBOT_TALL / 2 - round, h, round).setDensity(0).setFriction(0.04).setFrictionCombineRule(R.CoefficientCombineRule.Min).setRestitution(0.08)
      .setRestitutionCombineRule(R.CoefficientCombineRule.Min).setCollisionGroups(groups(GROUP.robot, GROUP.fixed | GROUP.ball | GROUP.robot)), body);
    const robot: Robot = { who, body, drive: new Drivetrain(1, ARENA_DRIVE), x: at.x, z: at.z, heading: at.heading, vx: 0, vz: 0, turning: 0, held: [], wheelTurns: [0, 0, 0, 0], wait: 0, feed: 0, flywheel: 0, intake: 0, hitWall: false, press: { x: 0, z: 0, left: 0 } };
    this.robots.push(robot);
    for (let i = 0; i < preload; i++) robot.held.push(this.addBall('pollen', { x: at.x, y: 0.2, z: at.z }, 'held'));
  }

  private addBall(kind: PieceKind, p: V3, at: Ball['at'] = 'free', flower?: number): Ball {
    const { rapier: R, world } = this;
    const radius = kind === 'pollen' ? POLLEN_R : NECTAR_R;
    const body = world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(p.x, p.y, p.z).setLinearDamping(0.12).setAngularDamping(2.2).setCcdEnabled(true));
    world.createCollider(R.ColliderDesc.ball(radius).setMass(kind === 'pollen' ? WEIGHT.pollen : WEIGHT.nectar).setFriction(0.6).setRestitution(0.45)
      .setCollisionGroups(groups(GROUP.ball, GROUP.fixed | GROUP.ball | GROUP.robot | GROUP.hive)), body);
    if (at !== 'free') body.setEnabled(false);
    const ball: Ball = { kind, radius, body, at, ...(flower === undefined ? {} : { flower }), p: { ...p }, v: { x: 0, y: 0, z: 0 }, q: { x: 0, y: 0, z: 0, w: 1 }, awake: true, already: false, shot: null, outS: 0, takenAt: -9 };
    this.balls.push(ball);
    return ball;
  }

  /* ------------------------------------------------------------ Plant */

  get me(): Robot { return this.robots[0]!; }
  get pose(): RobotPose {
    const r = this.me;
    return { x: CENTRE + r.x * 100, y: CENTRE - r.z * 100, headingDeg: (wrap(r.heading) * 180) / Math.PI };
  }
  position(): { x: number; y: number; vx: number; vy: number; turning: number } {
    const r = this.me;
    return { x: CENTRE + r.x * 100, y: CENTRE - r.z * 100, vx: r.vx * 100, vy: -r.vz * 100, turning: (r.turning * 180) / Math.PI };
  }

  tick(wheels: WheelAsk[], parts: { intake: number; feeder: number; flywheel: number }): { rimsCmS: readonly number[]; launched: boolean; hitWall: boolean } {
    const me = this.me, other = this.robots[1];
    this.events = [];
    me.flywheel = parts.flywheel;
    me.intake = parts.intake;
    const ask = other && this.rival ? this.rival(this, other) : null;
    for (const r of this.robots) r.hitWall = false;
    for (let i = 0; i < STEPS; i++) {
      this.drive(me, wheels);
      if (other) this.drive(other, ask?.wheels ?? STOPPED);
      this.step();
    }
    const dt = STEP_S * STEPS;
    this.pickUp(me, parts.intake, dt);
    let launched = false;
    if (parts.feeder > 0.05 && me.held.length) {
      me.feed += (parts.feeder * dt) / LAUNCHER.feedS;
      if (me.feed >= 1) { me.feed = 0; launched = true; this.launch(me, Math.max(0.5, parts.flywheel * LAUNCHER.metresPerTick)); }
    } else me.feed = Math.min(me.feed, 0.6);
    if (other && ask) {
      other.intake = ask.intake;
      this.pickUp(other, ask.intake, dt);
      if (ask.launch > 0 && other.held.length) this.launch(other, ask.launch);
    }
    return { rimsCmS: me.drive.rims.map((v) => v * 100), launched, hitWall: me.hitWall };
  }

  /** The wheels change the robot's speed, then the physics engine decides what it runs into. */
  private drive(r: Robot, wheels: readonly WheelAsk[]): void {
    const [fx, fz] = ahead(r.heading);
    const v = r.drive.v;
    const was = { forward: v.forward, right: v.right };
    v.forward = r.vx * fx + r.vz * fz;
    v.right = -r.vx * fz + r.vz * fx;
    v.turn = r.turning;
    const lost = Math.hypot(was.forward - v.forward, was.right - v.right);
    if (lost > 0.05) r.hitWall = true;
    if (lost > 0.35) this.events.push({ kind: 'bump', at: { x: r.x, y: 0.15, z: r.z }, who: r.who, force: Math.min(1, lost / 2) });
    // The speed the wall took away points into the wall. Robots do not count: those you may push.
    const other = this.robots.find((o) => o !== r);
    if (lost > 0.012 && !(other && Math.hypot(other.x - r.x, other.z - r.z) < 0.72)) {
      const df = was.forward - v.forward, dr = was.right - v.right;
      r.press = { x: (df * fx - dr * fz) / lost, z: (df * fz + dr * fx) / lost, left: 20 };
    } else r.press.left = Math.max(0, r.press.left - 1);
    r.drive.step(r.press.left > 0 ? alongWall(wheels, r.press, fx, fz) : wheels, STEP_S);
    r.body.setLinvel({ x: v.forward * fx - v.right * fz, y: 0, z: v.forward * fz + v.right * fx }, true);
    r.body.setAngvel({ x: 0, y: v.turn, z: 0 }, true);
    // What the next step compares against has to be in the heading it will have then.
    for (let i = 0; i < 4; i++) r.wheelTurns[i]! += (r.drive.rims[i]! * STEP_S) / ARENA_DRIVE.wheelR;
  }

  private step(): void {
    for (const h of [this.hives.red, this.hives.blue]) h.before();
    for (const b of this.balls) if (b.at === 'free' && b.awake) this.air(b);
    this.world.step();
    this.timeS += STEP_S;
    for (const r of this.robots) {
      const p = r.body.translation(), v = r.body.linvel(), q = r.body.rotation();
      r.x = p.x; r.z = p.z; r.vx = v.x; r.vz = v.z;
      r.heading = 2 * Math.atan2(q.y, q.w);
      r.turning = r.body.angvel().y;
    }
    for (const who of ['red', 'blue'] as const) if (this.hives[who].after()) this.events.push({ kind: 'tip', at: this.hives[who].middle(), who });
    for (const b of this.balls) if (b.at === 'free') this.follow(b);
  }

  /** Air slows a fast ball, more the faster it goes. */
  private air(b: Ball): void {
    const speed = Math.hypot(b.v.x, b.v.y, b.v.z);
    if (speed < 1) return;
    const k = 1 - airBrake(b.kind) * speed * STEP_S;
    b.body.setLinvel({ x: b.v.x * k, y: b.v.y * k, z: b.v.z * k }, true);
    b.v = { x: b.v.x * k, y: b.v.y * k, z: b.v.z * k };
  }

  private follow(b: Ball): void {
    b.awake = !b.body.isSleeping();
    if (!b.awake) return;
    const was = b.p, before = b.v;
    const p = b.p = b.body.translation();
    const v = b.v = b.body.linvel();
    b.q = b.body.rotation();
    const jolt = Math.hypot(v.x - before.x, v.y - before.y + 9.81 * STEP_S, v.z - before.z);
    if (jolt > 0.9) this.events.push({ kind: 'hit', at: { ...p }, force: Math.min(1, jolt / 6) });
    if (b.shot) this.watch(b, was);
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
    if (b.already && this.scoresNow(b) === null) b.already = false;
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
      this.events.push({ kind: 'in', at: { ...b.p }, who: shot.who });
      b.shot = null;
    } else if (b.p.y < b.radius + 0.02 || Math.abs(b.p.x) > INNER + 0.04 || Math.abs(b.p.z) > INNER + 0.04) {
      this.events.push({ kind: 'miss', at: { ...b.p }, who: shot.who, why: this.why(shot, b) });
      b.shot = null;
    }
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

  private pickUp(r: Robot, intake: number, dt: number): void {
    r.wait = Math.max(0, r.wait - dt);
    if (r.wait > 0 || Math.abs(intake) < 0.1) return;
    const [fx, fz] = ahead(r.heading);
    if (intake < 0) {
      const b = r.held.shift();
      if (!b) return;
      const d = ROBOT_HALF_M + b.radius + 0.03;
      this.release(b, { x: r.x + fx * d, y: b.radius + 0.02, z: r.z + fz * d }, { x: r.vx + fx * 0.9, y: 0, z: r.vz + fz * 0.9 });
      this.events.push({ kind: 'spit', at: { ...b.p }, who: r.who });
      r.wait = 0.3;
      return;
    }
    if (r.held.length >= MAX_HELD) return;
    const theirs: PieceKind = r.who === 'red' ? 'nectarBlue' : 'nectarRed';
    const reach = (p: V3, extra: number): boolean => {
      const dx = p.x - r.x, dz = p.z - r.z, f = dx * fx + dz * fz;
      return f > 0 && f < ROBOT_HALF_M + extra && Math.abs(-dx * fz + dz * fx) < PICKUP.halfWide;
    };
    let got = this.balls.find((b) => b.at === 'free' && b.kind !== theirs && b.p.y < 0.16 && reach(b.p, b.radius + PICKUP.reach));
    r.wait = PICKUP.everyS;
    if (!got && this.flowersOpen) {
      // A FLOWER gives up its lowest ball, and the rest drop down.
      got = this.balls.find((b) => b.at === 'flower' && b.p.y < 0.06 && reach(b.p, PICKUP.flowerReach));
      if (got) {
        for (const b of this.balls) if (b !== got && b.at === 'flower' && b.flower === got.flower) b.p.y -= b.radius * 2;
        r.wait = PICKUP.flowerEveryS;
      }
    }
    if (!got) { r.wait = 0; return; }
    got.at = 'held';
    got.already = false;
    got.shot = null;
    got.takenAt = this.timeS;
    got.body.setEnabled(false);
    r.held.push(got);
    this.events.push({ kind: 'pickup', at: { ...got.p }, who: r.who });
  }

  private release(b: Ball, p: V3, v: V3): void {
    b.at = 'free';
    b.p = p;
    b.v = v;
    b.awake = true;
    b.body.setEnabled(true);
    b.body.setTranslation(p, true);
    b.body.setLinvel(v, true);
    b.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
  }

  /** Where a ball leaves this robot, and how fast in each direction. The robot's own speed is added. */
  muzzle(r: Robot, speed: number): { p: V3; v: V3 } {
    const [fx, fz] = ahead(r.heading);
    const a = (LAUNCHER.angleDeg * Math.PI) / 180, flat = speed * Math.cos(a);
    return { p: { x: r.x + fx * LAUNCHER.ahead, y: LAUNCHER.up, z: r.z + fz * LAUNCHER.ahead }, v: { x: r.vx + fx * flat, y: speed * Math.sin(a), z: r.vz + fz * flat } };
  }

  private launch(r: Robot, speed: number): void {
    const b = r.held.shift()!;
    const { p, v } = this.muzzle(r, speed);
    const hive = this.hives[r.who], to = hive.middle();
    this.release(b, p, v);
    b.shot = { who: r.who, tips: hive.tips, from: { ...p }, side: Math.sign(r.z) === hive.way && !hive.moving, heading: wrap(Math.atan2(-v.x, -v.z) - Math.atan2(-(to.x - p.x), -(to.z - p.z))), passed: null, in: false };
    this.events.push({ kind: 'launch', at: { ...p }, who: r.who, force: Math.min(1, speed / 7) });
  }

  /** The path a ball would take if it left now, and whether it would go in. */
  aim(r: Robot, speed: number): { points: V3[]; goes: boolean } {
    const { p, v } = this.muzzle(r, speed);
    const hive = this.hives[r.who], brake = airBrake('pollen'), points: V3[] = [{ ...p }];
    let goes = false;
    for (let i = 1; i < 320; i++) {
      const was = { ...p }, k = 1 - brake * Math.hypot(v.x, v.y, v.z) * STEP_S;
      v.x *= k; v.y = v.y * k - 9.81 * STEP_S; v.z *= k;
      p.x += v.x * STEP_S; p.y += v.y * STEP_S; p.z += v.z * STEP_S;
      const at = hive.crosses(was, p);
      if (at && hive.fits(at, POLLEN_R * 1.15) && !hive.moving) { goes = true; points.push({ ...p }); break; }
      if (i % 6 === 0) points.push({ ...p });
      if (p.y < POLLEN_R) break;
    }
    return { points, goes };
  }

  /* ------------------------------------------------------------ score */

  private scoresNow(b: Ball): { who: Alliance; for: 'cell' | 'garden' } | null {
    if (b.at !== 'free') return null;
    for (const who of ['red', 'blue'] as const) {
      if (this.hives[who].holds(b.p, 0)) return { who, for: 'cell' };
      if (b.p.y < b.radius + 0.03 && touches(b.p.x, b.p.z, b.radius, GARDENS[who])) return { who, for: 'garden' };
    }
    return null;
  }

  /** What each side has earned since the round began, by the driver period's points. */
  score(): Record<Alliance, Points> {
    const pts = season.points.driver;
    const out = {} as Record<Alliance, Points>;
    for (const who of ['red', 'blue'] as const) {
      const r = this.robots.find((x) => x.who === who);
      const tips = this.hives[who].tips;
      out[who] = { tips, tipPoints: tips * pts.hiveTip, cell: 0, garden: 0, park: r && touches(r.x, r.z, ROBOT_HALF_M, PARKING[who]) ? pts.park : 0, total: 0 };
    }
    for (const b of this.balls) {
      const s = b.already ? null : this.scoresNow(b);
      if (s) out[s.who][s.for] += s.for === 'cell' ? pts.leftInRaisedCell : pts.pieceInGarden;
    }
    for (const p of Object.values(out)) p.total = p.tipPoints + p.cell + p.garden + p.park;
    return out;
  }

  inCell(who: Alliance): number { return this.balls.filter((b) => b.at === 'free' && this.hives[who].holds(b.p, 0)).length; }

  /** Everything the picture needs, copied, so it can be drawn between two ticks. */
  show(): Shown {
    const balls = new Float32Array(this.balls.length * 7);
    this.balls.forEach((b, i) => balls.set(b.at === 'held' ? [0, -1, 0, 0, 0, 0, 1] : [b.p.x, b.p.y, b.p.z, b.q.x, b.q.y, b.q.z, b.q.w], i * 7));
    return {
      t: this.timeS,
      robots: this.robots.map((r) => ({ x: r.x, z: r.z, heading: r.heading, wheels: [...r.wheelTurns], flywheel: r.flywheel, intake: r.intake, held: r.held.length })),
      hives: { red: this.hives.red.phi, blue: this.hives.blue.phi },
      balls, events: this.events,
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
const STOPPED: WheelAsk[] = [0, 1, 2, 3].map(() => ({ power: 0, coast: false, steady: true }));
/** How much of its speed a ball loses to the air each second, for each m/s it is going. */
export function airBrake(kind: PieceKind): number {
  const r = kind === 'pollen' ? POLLEN_R : NECTAR_R;
  return (0.5 * AIR * DRAG * Math.PI * r * r) / (kind === 'pollen' ? WEIGHT.pollen : WEIGHT.nectar);
}

let ready: Promise<R> | null = null;
/** The physics engine is big, so it is fetched only by pages that use it. */
export function loadPhysics(): Promise<R> {
  return (ready ??= import('@dimforge/rapier3d-compat').then(async (m) => { await m.default.init(); return m.default; }).catch((e: unknown) => { ready = null; throw e; }));
}
