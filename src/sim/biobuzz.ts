import season from '../../content/season/biobuzz.json';

/* The BIOBUZZ game on top of the robot simulator: pieces, HIVES, FLOWERS, zones, scoring.

   Every size, position and point value comes from content/season/biobuzz.json, which cites the
   manual. What is simplified is listed here, so nobody mistakes it for the real thing:
   - A HIVE tips at a set weight. The weights are our estimate. They match the four amounts in section
     12.3 of the Event Field Setup Guide.
   - Pieces are balls that fall, bounce a little and roll. They do not hit each other.
   - The launcher always throws at the same angle, and only flywheel speed changes the shot.
   - A shot that misses the opening passes the HIVE without hitting it.
   - Other robots are not on the field, and humans do not add NECTAR during a match.
   It has no randomness: the same code gives the same match. */

export type Alliance = 'red' | 'blue';
export type Side = 'audience' | 'far';
export type PieceKind = 'pollen' | 'nectarRed' | 'nectarBlue';
export type Period = 'auto' | 'driver';
/** away: the HIVE had tipped, so the CELL it was thrown at had turned to the other side. */
export type ShotResult = 'flying' | 'cell' | 'short' | 'over' | 'wide' | 'away';

export interface Piece {
  kind: PieceKind;
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  /** floor: rolls and can be picked up. held: in the robot. air: launched or falling. */
  at: 'floor' | 'held' | 'air' | 'cell' | 'flower';
  /** Which HIVE or FLOWER holds it. */
  in?: string;
  shot?: number;
  /** It has not left the place it was in when the match began, where it already scores. */
  already?: boolean;
}

export interface Shot {
  atMs: number;
  speed: number;
  result: ShotResult;
  /** Set as the ball passes its own HIVE's opening without going in. */
  passed?: 'short' | 'over';
  /** How many times its HIVE had tipped when it left the robot, or -1 if the raised end was not on the robot's side. */
  tips: number;
}

export interface Score {
  leave: number; park: number; tips: number; tipPoints: number;
  cell: number; flowers: number; garden: number; total: number;
  /** The part of `cell` and `garden` that the field came with. The robot did nothing for it. */
  already: { cell: number; garden: number };
}

export interface GameFrame {
  /** Always the same pieces in the same order. One inside a robot has held set. */
  pieces: { kind: PieceKind; x: number; y: number; z: number; held?: true }[];
  hives: Record<Alliance, { angle: number; raised: Side; count: number }>;
  held: number;
  shots: { speed: number; result: ShotResult }[];
  score: Score;
}

/** What the game needs to know about the robot each step. Speeds are fractions of full speed,
    positive meaning "the way it is meant to turn". */
export interface RobotState {
  x: number; y: number; headingDeg: number; half: number;
  touchingWall: boolean;
  intake: number;
  feeder: number;
  /** Ticks per second at the ball, already averaged over both flywheels. */
  flywheel: number;
}

const F = season.field;
const H = F.hive;
/** The faces of the clear walls. The field's 12 ft includes the walls themselves. */
export const INSIDE = F.insideCm;
const COS = Math.cos((H.tiltDeg * Math.PI) / 180);
const SIN = Math.sin((H.tiltDeg * Math.PI) / 180);
const GRAVITY = 981;
const MAX_HELD = season.pieces.maxHeldByRobot;

/** Launcher shape: fixed angle, and centimetres a second of ball speed for each tick a second. */
export const LAUNCH = { angleDeg: 70, heightCm: 34, forwardCm: 6, cmPerTick: 0.2565 } as const;
/** How long the feeder needs at full power to push one ball into the flywheels. */
export const FEED_S = 0.35;

export const hiveX = (a: Alliance): number => H.centreX + (a === 'red' ? -1 : 1) * (H.betweenHivesCm / 2);
export const radiusOf = (k: PieceKind): number => (k === 'pollen' ? season.pieces.pollen.diameterCm : season.pieces.nectar.diameterCm) / 2;

/** Solid things a robot drives into: the two base bars of the HIVE frame, and the FLOWERS. */
export const OBSTACLES: readonly { x: number; y: number; hw: number; hh: number }[] = [
  ...[-1, 1].map((s) => ({ x: H.centreX + (s * H.frameWidthCm) / 2, y: H.centreY, hw: 2, hh: H.frameDepthCm / 2 })),
  ...F.flowers.map((f) => ({ x: f.x, y: f.y, hw: F.flower.radiusCm, hh: F.flower.radiusCm })),
];

/** Pushes a robot-sized square out of the first obstacle it overlaps, the shortest way. */
export function pushOutOfObstacles(x: number, y: number, half: number): { x: number; y: number; hit: boolean } {
  let hit = false;
  for (const o of OBSTACLES) {
    const ox = half + o.hw - Math.abs(x - o.x);
    const oy = half + o.hh - Math.abs(y - o.y);
    if (ox <= 0 || oy <= 0) continue;
    hit = true;
    if (ox < oy) x += Math.sign(x - o.x || 1) * ox;
    else y += Math.sign(y - o.y || 1) * oy;
  }
  return { x, y, hit };
}

interface Hive { raised: Side; angle: number; tippingMs: number }
const TIP_MS = 900;

/** The points the robot made. The rest were on the field before it moved. */
export const earned = (s: Score): number => s.total - s.already.cell - s.already.garden;

export class BioBuzz {
  readonly pieces: Piece[] = [];
  readonly shots: Shot[] = [];
  readonly hives: Record<Alliance, Hive> = {
    red: { raised: H.raisedAtStart.red as Side, angle: 0, tippingMs: 0 },
    blue: { raised: H.raisedAtStart.blue as Side, angle: 0, tippingMs: 0 },
  };
  tips: Record<Alliance, number> = { red: 0, blue: 0 };
  /** Set each step, for scoring LEAVE and PARK. */
  private robot: RobotState | null = null;
  /** LEAVE is about driving off the wall, so it only counts for a robot that began touching it. */
  startedAtWall = false;
  private feed = 0;
  private pickupWait = 0;
  /** True for the step in which a ball went through the flywheels; the sim slows them. */
  launched = false;

  constructor(readonly alliance: Alliance = 'red', readonly period: Period = 'auto', preload: number = season.pieces.pollen.perRobotAtStart, loose: readonly { x: number; y: number }[] = []) {
    const add = (kind: PieceKind, at: Piece['at'], x: number, y: number, z: number, where?: string) =>
      this.pieces.push({ kind, at, x, y, z, vx: 0, vy: 0, vz: 0, ...(where ? { in: where } : {}) });

    const pr = radiusOf('pollen');
    for (const f of F.flowers) for (let i = 0; i < 4; i++) add('pollen', 'flower', f.x, f.y, pr + 1 + i * pr * 2, f.id);
    for (let i = 0; i < 4; i++) {
      add('pollen', 'floor', F.gardens.red.x0 + pr + i * pr * 2, INSIDE.lo + pr, pr);
      add('pollen', 'floor', F.gardens.blue.x1 - pr - i * pr * 2, INSIDE.hi - pr, pr);
    }
    for (let i = 0; i < preload; i++) add('pollen', 'held', 0, 0, 0);
    for (const p of loose) add('pollen', 'floor', p.x, p.y, pr);
    for (const a of ['red', 'blue'] as const) {
      this.hives[a].angle = this.hives[a].raised === 'audience' ? H.tiltDeg : -H.tiltDeg;
      for (let i = 0; i < season.pieces.nectar.startInCell; i++) add(a === 'red' ? 'nectarRed' : 'nectarBlue', 'cell', 0, 0, 0, a);
    }
    this.layOutCells();
    for (const p of this.pieces) p.already = this.countsNow(p);
  }

  /** In our raised CELL or our GARDEN, so it scores if the match ends now. */
  private countsNow(p: Piece): boolean {
    return (p.at === 'cell' && p.in === this.alliance) || (p.at === 'floor' && overlaps(p, radiusOf(p.kind), F.gardens[this.alliance]));
  }

  get held(): number {
    return this.pieces.filter((p) => p.at === 'held').length;
  }

  inCell(a: Alliance): number {
    return this.pieces.filter((p) => p.at === 'cell' && p.in === a).length;
  }

  private weightInCell(a: Alliance): number {
    const { pollen, nectar } = season.simplified.tipWeight;
    return this.pieces.reduce((sum, p) => sum + (p.at === 'cell' && p.in === a ? (p.kind === 'pollen' ? pollen : nectar) : 0), 0);
  }

  step(robot: RobotState, dt: number, timeMs: number): void {
    this.robot = robot;
    this.launched = false;
    this.runIntake(robot, dt);
    this.runFeeder(robot, dt, timeMs);
    for (const p of this.pieces) {
      if (p.at === 'air') this.fly(p, dt);
      else if (p.at === 'floor') this.roll(p, robot, dt);
    }
    this.tilt(dt * 1000);
    // Once it has been moved out, putting it back is the robot's doing.
    for (const p of this.pieces) if (p.already && !this.countsNow(p)) p.already = false;
  }

  /** Points if this period ended right now. Everything is for the robot's own alliance. */
  score(): Score {
    const pts = season.points;
    const mine: PieceKind = this.alliance === 'red' ? 'nectarRed' : 'nectarBlue';
    const tips = this.tips[this.alliance];
    const auto = this.period === 'auto';
    const parked = this.robot !== null && this.isParked(this.robot);
    const leave = auto && this.startedAtWall && this.robot && !this.robot.touchingWall ? pts.auto.leave : 0;
    const park = parked ? (auto ? pts.auto.park : pts.driver.park) : 0;
    const tipPoints = tips * (auto ? pts.auto.hiveTip : pts.driver.hiveTip);
    let cell = 0;
    let flowers = 0;
    let garden = 0;
    const already = { cell: 0, garden: 0 };
    if (!auto) {
      cell = this.inCell(this.alliance) * pts.driver.leftInRaisedCell;
      const g = F.gardens[this.alliance];
      garden = this.pieces.filter((p) => p.at === 'floor' && overlaps(p, radiusOf(p.kind), g)).length * pts.driver.pieceInGarden;
      for (const p of this.pieces) if (p.already) { if (p.at === 'cell') already.cell += pts.driver.leftInRaisedCell; else already.garden += pts.driver.pieceInGarden; }
      flowers = F.flowers.reduce((sum, f) => sum + flowerPoints(this.pieces.filter((p) => p.at === 'flower' && p.in === f.id), mine), 0);
    }
    return { leave, park, tips, tipPoints, cell, flowers, garden, total: leave + park + tipPoints + cell + flowers + garden, already };
  }

  isParked(r: { x: number; y: number; half: number }): boolean {
    const z = F.loadingZones[this.alliance];
    return r.x + r.half > z.x0 && r.x - r.half < z.x1 && r.y + r.half > z.y0 && r.y - r.half < z.y1;
  }

  /** How far a robot still is from touching its LOADING ZONE. */
  zoneGapCm(r: { x: number; y: number; half: number }): number {
    const z = F.loadingZones[this.alliance];
    return Math.hypot(Math.max(0, z.x0 - r.x - r.half, r.x - r.half - z.x1), Math.max(0, z.y0 - r.y - r.half, r.y - r.half - z.y1));
  }

  frame(): GameFrame {
    const hive = (a: Alliance) => ({ angle: this.hives[a].angle, raised: this.hives[a].raised, count: this.inCell(a) });
    return {
      pieces: this.pieces.map((p) => ({ kind: p.kind, x: round(p.x), y: round(p.y), z: round(p.z), ...(p.at === 'held' ? { held: true as const } : {}) })),
      hives: { red: hive('red'), blue: hive('blue') },
      held: this.held,
      shots: this.shots.map((s) => ({ speed: s.speed, result: s.result })),
      score: this.score(),
    };
  }

  /** True while a ball is flying or a HIVE is moving, so a run can wait to see what happens. */
  isBusy(): boolean {
    return this.pieces.some((p) => p.at === 'air') || this.hives.red.tippingMs > 0 || this.hives.blue.tippingMs > 0;
  }

  /* ------------------------------------------------------------ robot parts */

  private runIntake(r: RobotState, dt: number): void {
    this.pickupWait = Math.max(0, this.pickupWait - dt);
    if (this.pickupWait > 0 || Math.abs(r.intake) < 0.1) return;
    const [fx, fy] = forward(r.headingDeg);
    if (r.intake < 0) {
      const p = this.pieces.find((q) => q.at === 'held');
      if (!p) return;
      const reach = r.half + radiusOf(p.kind) + 9;
      Object.assign(p, { at: 'floor', x: r.x + fx * reach, y: r.y + fy * reach, z: radiusOf(p.kind), vx: fx * 60, vy: fy * 60, vz: 0 });
      this.pickupWait = 0.4;
      return;
    }
    if (this.held >= MAX_HELD) return;
    const theirs: PieceKind = this.alliance === 'red' ? 'nectarBlue' : 'nectarRed';
    const reachable = (p: Piece): boolean => {
      const ahead = (p.x - r.x) * fx + (p.y - r.y) * fy;
      const side = Math.abs((p.x - r.x) * fy - (p.y - r.y) * fx);
      return ahead > 0 && ahead < r.half + radiusOf(p.kind) + 7 && side < 17;
    };
    // A FLOWER gives up its lowest piece first; the rest drop down.
    const p = this.pieces.find((q) => q.kind !== theirs && (q.at === 'floor' || q.at === 'flower') && reachable(q));
    if (!p) return;
    if (p.at === 'flower') {
      for (const q of this.pieces) if (q !== p && q.at === 'flower' && q.in === p.in) q.z -= radiusOf(p.kind) * 2;
    }
    p.at = 'held';
    delete p.in;
    this.pickupWait = 0.25;
  }

  private runFeeder(r: RobotState, dt: number, timeMs: number): void {
    if (r.feeder <= 0.05) return;
    const p = this.pieces.find((q) => q.at === 'held');
    if (!p) { this.feed = 0; return; }
    this.feed += (r.feeder * dt) / FEED_S;
    if (this.feed < 1) return;
    this.feed = 0;
    this.launched = true;
    const [fx, fy] = forward(r.headingDeg);
    const speed = Math.max(40, r.flywheel * LAUNCH.cmPerTick);
    const a = (LAUNCH.angleDeg * Math.PI) / 180;
    Object.assign(p, {
      at: 'air', shot: this.shots.length,
      x: r.x + fx * LAUNCH.forwardCm, y: r.y + fy * LAUNCH.forwardCm, z: LAUNCH.heightCm,
      vx: fx * speed * Math.cos(a), vy: fy * speed * Math.cos(a), vz: speed * Math.sin(a),
    });
    this.shots.push({ atMs: timeMs, speed: Math.round(r.flywheel), result: 'flying', tips: this.facing(r) ? this.tips[this.alliance] : -1 });
  }

  /* ----------------------------------------------------------------- pieces */

  private fly(p: Piece, dt: number): void {
    const SUB = 4;
    const h = dt / SUB;
    const r = radiusOf(p.kind);
    for (let i = 0; i < SUB; i++) {
      const was = { x: p.x, y: p.y, z: p.z };
      p.vz -= GRAVITY * h;
      p.x += p.vx * h; p.y += p.vy * h; p.z += p.vz * h;
      const into = this.cellEntered(was, p);
      if (into) {
        this.settleShot(p, 'cell');
        Object.assign(p, { at: 'cell', in: into, vx: 0, vy: 0, vz: 0 });
        this.layOutCells();
        return;
      }
      if (p.x < INSIDE.lo + r || p.x > INSIDE.hi - r) { p.vx *= -0.3; p.x = clamp(p.x, INSIDE.lo + r, INSIDE.hi - r); }
      if (p.y < INSIDE.lo + r || p.y > INSIDE.hi - r) { p.vy *= -0.3; p.y = clamp(p.y, INSIDE.lo + r, INSIDE.hi - r); }
      if (p.z <= r && p.vz < 0) {
        p.z = r;
        this.settleShot(p, this.whyMissed(p));
        p.vz *= -0.35; p.vx *= 0.6; p.vy *= 0.6;
        if (p.vz < 40) { p.vz = 0; p.at = 'floor'; return; }
      }
    }
  }

  private settleShot(p: Piece, result: ShotResult): void {
    const s = p.shot === undefined ? undefined : this.shots[p.shot];
    if (s && s.result === 'flying') s.result = result;
    delete p.shot;
  }

  private facing(r: RobotState): boolean {
    const hive = this.hives[this.alliance];
    return hive.tippingMs === 0 && hive.raised === (r.y < H.centreY ? 'audience' : 'far');
  }

  /** Short means too low to reach the opening, over means too high, wide means off to one side. */
  private whyMissed(p: Piece): ShotResult {
    if (Math.abs(p.x - hiveX(this.alliance)) > H.cell.widthCm / 2) return 'wide';
    const shot = p.shot === undefined ? undefined : this.shots[p.shot];
    if (shot && (shot.tips !== this.tips[this.alliance] || this.hives[this.alliance].tippingMs > 0)) return 'away';
    return shot?.passed ?? 'short';
  }

  /** The raised opening is a slanted window. A ball that crosses it going inwards is in. */
  private cellEntered(a: { x: number; y: number; z: number }, b: Piece): Alliance | null {
    for (const who of ['red', 'blue'] as const) {
      const hive = this.hives[who];
      if (hive.tippingMs > 0 || Math.abs(b.x - hiveX(who)) > H.cell.widthCm / 2) continue;
      const toward = hive.raised === 'audience' ? 1 : -1;
      // Work in a view where the opening always faces -y.
      const low = { y: H.centreY - toward * (H.lengthCm / 2) * COS, z: H.openingBottomCm };
      const lean = { y: toward * H.cell.heightCm * SIN, z: H.cell.heightCm * COS };
      const side = (q: { y: number; z: number }) => ((q.y - low.y) * lean.z - (q.z - low.z) * lean.y) * toward;
      const before = side(a);
      const after = side(b);
      if (before > 0 || after <= 0) continue;
      const t = before / (before - after);
      const z = a.z + (b.z - a.z) * t;
      if (z > low.z + 1 && z < low.z + lean.z - 1) return who;
      const shot = b.shot === undefined ? undefined : this.shots[b.shot];
      if (shot && who === this.alliance) shot.passed ??= z <= low.z + 1 ? 'short' : 'over';
    }
    return null;
  }

  private roll(p: Piece, r: RobotState, dt: number): void {
    const speed = Math.hypot(p.vx, p.vy);
    const slower = Math.max(0, speed - 70 * dt);
    if (speed > 0) { p.vx *= slower / speed; p.vy *= slower / speed; }
    p.x += p.vx * dt; p.y += p.vy * dt;
    const rad = radiusOf(p.kind);
    // Push it out of the robot's square, in the robot's own frame.
    const [fx, fy] = forward(r.headingDeg);
    const ahead = (p.x - r.x) * fx + (p.y - r.y) * fy;
    const right = (p.x - r.x) * fy - (p.y - r.y) * fx;
    const oa = r.half + rad - Math.abs(ahead);
    const or = r.half + rad - Math.abs(right);
    if (oa > 0 && or > 0) {
      const a2 = oa < or ? ahead + Math.sign(ahead || 1) * oa : ahead;
      const r2 = oa < or ? right : right + Math.sign(right || 1) * or;
      p.x = r.x + fx * a2 + fy * r2;
      p.y = r.y + fy * a2 - fx * r2;
    }
    p.x = clamp(p.x, INSIDE.lo + rad, INSIDE.hi - rad);
    p.y = clamp(p.y, INSIDE.lo + rad, INSIDE.hi - rad);
  }

  /* ------------------------------------------------------------------ hives */

  private tilt(ms: number): void {
    for (const who of ['red', 'blue'] as const) {
      const hive = this.hives[who];
      if (hive.tippingMs === 0) {
        if (this.weightInCell(who) >= season.simplified.tipWeight.tipsAt) hive.tippingMs = TIP_MS;
        continue;
      }
      hive.tippingMs = Math.max(0, hive.tippingMs - ms);
      const from = hive.raised === 'audience' ? H.tiltDeg : -H.tiltDeg;
      const t = 1 - hive.tippingMs / TIP_MS;
      const eased = t * t * (3 - 2 * t);
      hive.angle = from * (1 - 2 * eased);
      this.layOutCells();
      if (hive.tippingMs > 0) continue;
      // The CELL that was up now points down, and what was in it falls out.
      const toward = hive.raised === 'audience' ? -1 : 1;
      this.pieces.filter((p) => p.at === 'cell' && p.in === who).forEach((p, i) => {
        Object.assign(p, {
          at: 'air', x: hiveX(who) - 18 + (i % 4) * 12, y: H.centreY + toward * ((H.lengthCm / 2) * COS + 4 + Math.floor(i / 4) * 10), z: 80,
          vx: ((i * 7) % 5 - 2) * 9, vy: toward * (20 + ((i * 3) % 4) * 12), vz: 0,
        });
        delete p.in;
      });
      hive.raised = hive.raised === 'audience' ? 'far' : 'audience';
      this.tips[who]++;
    }
  }

  /** Puts the pieces inside a CELL where they can be drawn: rows against its back wall. */
  private layOutCells(): void {
    for (const who of ['red', 'blue'] as const) {
      const hive = this.hives[who];
      const toward = hive.raised === 'audience' ? -1 : 1;
      const lift = (hive.angle * (hive.raised === 'audience' ? 1 : -1) * Math.PI) / 180;
      this.pieces.filter((p) => p.at === 'cell' && p.in === who).forEach((p, i) => {
        const along = H.lengthCm / 2 - H.cell.depthCm + 6 + Math.floor(i / 5) * 9;
        const up = radiusOf(p.kind) + 1;
        p.x = hiveX(who) - 20 + (i % 5) * 10;
        p.y = H.centreY + toward * (along * Math.cos(lift) - up * Math.sin(lift));
        p.z = H.pivotHeightCm + along * Math.sin(lift) + up * Math.cos(lift) - 4;
      });
    }
  }
}

/** Points one FLOWER gives an alliance: the lowest NECTAR bonus, and every piece if it owns it. */
export function flowerPoints(pieces: { kind: PieceKind; z: number }[], mine: PieceKind): number {
  const f = F.flower;
  const scoring = pieces.filter((p) => p.z + radiusOf(p.kind) > f.retrievalHeightCm).sort((a, b) => a.z - b.z);
  const nectar = scoring.filter((p) => p.kind !== 'pollen');
  const lowest = nectar[0]?.kind === mine ? season.points.driver.lowestNectarInFlower : 0;
  const owned = nectar[nectar.length - 1]?.kind === mine ? scoring.length * season.points.driver.pieceInOwnedFlower : 0;
  return lowest + owned;
}

const forward = (deg: number): [number, number] => [-Math.sin((deg * Math.PI) / 180), Math.cos((deg * Math.PI) / 180)];
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const round = (v: number) => Math.round(v * 10) / 10;
const overlaps = (p: { x: number; y: number }, r: number, z: { x0: number; y0: number; x1: number; y1: number }) =>
  p.x + r > z.x0 && p.x - r < z.x1 && p.y + r > z.y0 && p.y - r < z.y1;
