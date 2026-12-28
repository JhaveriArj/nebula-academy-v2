import season from '../../../content/season/biobuzz.json';
import { FEELS, FIELD, other, POWERS, ROSTER, RULES, SIDES, type Feel, type FeelId, type Fighter, type FighterId, type Power, type Side } from './rules';

/* The whole of a Showdown match, 60 times a second. It draws nothing and makes no sound: it says what happened in
   `events`. The same seed and the same hands always play the same match, in a test, in a browser and online. */

export const TICK = 1 / 60;
const { half: HALF, robot: BODY, ball: BALL, rail: RAIL } = FIELD;
/** The FLOWERS at the walls, as posts. Their places come from the same list as the real field. */
export const POSTS: readonly { x: number; z: number }[] = season.field.flowers.map((f) => ({ x: (f.x - 182.88) / 100, z: -(f.y - 182.88) / 100 }));
const POST = 0.07;

/** What one player's hands do. x and z are the way to go, as seen from the audience. */
export interface Hands { x: number; z: number; launch: boolean; boost: boolean; power: boolean }
export const REST: Hands = { x: 0, z: 0, launch: false, boost: false, power: false };

export interface Bot {
  side: Side; f: Fighter;
  x: number; z: number; vx: number; vz: number; heading: number;
  /** Boosts ready, with the part of the next one. */
  energy: number; dash: number; wind: number; dx: number; dz: number;
  /** Seconds it cannot steer, spins, cannot be hit, goes slowly. */
  stun: number; spin: number; safe: number; frozen: number;
  /** Seconds in which a wall counts as the end of a hit. */
  slam: number;
  /** Seconds LAUNCH has been held, or -1. */
  aim: number;
  /** Balls still to leave from this launch, and whether it was perfect. */
  volley: number; perfect: boolean; gap: number;
  held: number[]; power: Power | null; magnet: number; shield: number; mega: boolean;
  /** Buttons last tick, for "just pressed". */
  was: { launch: boolean; boost: boolean; power: boolean };
}
export type BallAt = 'off' | 'floor' | 'held' | 'fly' | 'cell';
export interface Ball {
  at: BallAt; gold: boolean; mega: boolean; glow: boolean;
  x: number; y: number; z: number; vx: number; vy: number; vz: number;
  /** Who may not pick it up yet, and for how long. */
  bar: Side | 'both' | null; barS: number;
  /** Knocked out of this side's robot, this long ago or less. */
  from: Side | null; fromS: number;
  /** In the air: whose, and whether it will go in. */
  shot: { side: Side; good: boolean; left: number } | null;
}
export interface Hive { side: Side; /** 1 is raised toward the audience and -1 away. */ up: 1 | -1; load: number; /** Seconds into a tip, or -1. */ tipping: number; tips: number; bump: number; /** For the picture: how it leans, and the swing of the last knock. */ lean: number; shake: number }
export type Why = 'side' | 'far' | 'empty' | 'tipping';
export type Ev =
  | { k: 'count'; n: number } | { k: 'go' } | { k: 'overtime' } | { k: 'last'; side: Side }
  | { k: 'pick'; side: Side; ball: number; gold: boolean } | { k: 'steal'; side: Side; n: number }
  | { k: 'boost'; side: Side } | { k: 'wind'; side: Side }
  | { k: 'fire'; side: Side; perfect: boolean; mega: boolean; gold: boolean } | { k: 'perfect'; side: Side } | { k: 'cant'; side: Side; why: Why }
  | { k: 'in'; side: Side; perfect: boolean; mega: boolean } | { k: 'miss'; side: Side; x: number; y: number; z: number }
  | { k: 'blocked'; side: Side; x: number; y: number; z: number }
  | { k: 'hit'; by: Side; side: Side; x: number; z: number; force: number; balls: number } | { k: 'clash'; x: number; z: number } | { k: 'wall'; side: Side; x: number; z: number } | { k: 'guard'; side: Side; x: number; z: number }
  | { k: 'thud'; x: number; z: number; force: number }
  | { k: 'bump'; side: Side; out: boolean } | { k: 'tipping'; side: Side } | { k: 'tip'; side: Side; n: number; comeback: boolean }
  | { k: 'soon'; x: number; z: number } | { k: 'power'; power: Power; x: number; z: number } | { k: 'took'; side: Side; power: Power } | { k: 'use'; side: Side; power: Power }
  | { k: 'gold'; x: number; z: number } | { k: 'drop'; x: number; z: number }
  | { k: 'round'; side: Side; gold: boolean; comeback: boolean } | { k: 'replay' } | { k: 'match'; side: Side };
export type Phase = 'ready' | 'play' | 'after' | 'replay' | 'done';

export interface Setup { feel: FeelId; red: FighterId; blue: FighterId; seed: number }

/** Math.hypot is several times slower, and this runs thousands of times a second. */
const len = (x: number, z: number): number => Math.sqrt(x * x + z * z);
export const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));
/** A heading of 0 looks away from the audience, and more turns left, as in the arena. */
export const headingOf = (x: number, z: number): number => Math.atan2(-x, -z);
const ease = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);

/** Moves one robot by itself: the stick, the boost and the drift. An online friend's browser uses it too, to answer at once. */
export function drive(b: Bot, h: Hands, feel: Feel, dt: number, face: number | null, gold = false): 'boost' | 'wind' | null {
  let said: 'boost' | 'wind' | null = null;
  const push = len(h.x, h.z), k = push > 1 ? 1 / push : 1, sx = h.x * k, sz = h.z * k, able = b.stun <= 0 && b.spin <= 0;
  const slow = b.frozen > 0 ? RULES.freezeTo : 1, top = feel.top * b.f.speed * slow * (b.aim >= 0 || b.volley > 0 ? 0.55 : 1) * (gold ? 0.9 : 1);
  const full = feel.dash * b.f.dash * slow;
  if (able && h.boost && !b.was.boost && b.energy >= 1 && b.dash <= 0 && b.wind <= 0) {
    b.energy -= 1;
    [b.dx, b.dz] = push > 0.25 ? [sx / Math.max(0.01, len(sx, sz)), sz / Math.max(0.01, len(sx, sz))] : [-Math.sin(b.heading), -Math.cos(b.heading)];
    if (feel.windS > 0) { b.wind = feel.windS; said = 'wind'; } else { b.dash = feel.dashS; said = 'boost'; }
  }
  if (b.wind > 0) {
    b.wind -= dt; b.vx *= 1 - ease(12, dt); b.vz *= 1 - ease(12, dt);
    // It can still turn toward where the stick points before it goes.
    if (push > 0.4) { const t = ease(9, dt); b.dx += (sx - b.dx) * t; b.dz += (sz - b.dz) * t; const n = len(b.dx, b.dz) || 1; b.dx /= n; b.dz /= n; }
    if (b.wind <= 0) { b.dash = feel.dashS; said = 'boost'; }
  } else if (b.dash > 0) {
    b.dash -= dt;
    b.vx = b.dx * full; b.vz = b.dz * full;
    if (push > 0.4) { const t = ease(2.4, dt); b.dx += (sx - b.dx) * t; b.dz += (sz - b.dz) * t; const n = len(b.dx, b.dz) || 1; b.dx /= n; b.dz /= n; }
    // Out of a boost it keeps some of the speed.
    if (b.dash <= 0) { b.vx *= 0.62; b.vz *= 0.62; }
  } else if (able) {
    const wx = sx * top, wz = sz * top, speed = len(b.vx, b.vz);
    const back = push < 0.12 || b.vx * sx + b.vz * sz < 0;
    const rate = back ? feel.stop : feel.go * b.f.go;
    // Along the way it wants to go it is quick. Across it, it drifts.
    const ux = push > 0.12 ? sx / len(sx, sz) : speed > 0.01 ? b.vx / speed : 1, uz = push > 0.12 ? sz / len(sx, sz) : speed > 0.01 ? b.vz / speed : 0;
    let along = b.vx * ux + b.vz * uz, across = -b.vx * uz + b.vz * ux;
    along += ((wx * ux + wz * uz) - along) * ease(rate, dt); across -= across * ease(push > 0.12 ? feel.grip : feel.stop, dt);
    b.vx = along * ux - across * uz; b.vz = along * uz + across * ux;
  } else { const t = ease(b.spin > 0 ? 3 : 1.6, dt); b.vx -= b.vx * t; b.vz -= b.vz * t; }
  // It turns itself: to the HIVE while it aims, and otherwise to where it is going.
  if (b.spin > 0) b.heading += 15 * dt;
  else if (able) {
    const to = face ?? (b.dash > 0 || b.wind > 0 ? headingOf(b.dx, b.dz) : push > 0.15 ? headingOf(sx, sz) : null);
    if (to !== null) { const off = wrap(to - b.heading), most = feel.turn * dt * (0.4 + Math.min(1, Math.abs(off))); b.heading = wrap(b.heading + Math.max(-most, Math.min(most, off))); }
  }
  b.x += b.vx * dt; b.z += b.vz * dt;
  return said;
}

/** Keeps a round thing out of the walls, rails and posts. Says how hard it met one, and which way that pushes. */
export function solid(p: { x: number; z: number; vx: number; vz: number }, r: number, bounce: number, rails = true): { hard: number; nx: number; nz: number; rail: number } | null {
  let met: { hard: number; nx: number; nz: number; rail: number } | null = null;
  const push = (nx: number, nz: number, deep: number, rail = 0) => {
    p.x += nx * deep; p.z += nz * deep;
    const into = -(p.vx * nx + p.vz * nz);
    if (into > 0) { p.vx += nx * into * (1 + bounce); p.vz += nz * into * (1 + bounce); }
    if (!met || into > met.hard) met = { hard: Math.max(0, into), nx, nz, rail };
  };
  const m = HALF - r;
  if (p.x > m) push(-1, 0, p.x - m); else if (p.x < -m) push(1, 0, -m - p.x);
  if (p.z > m) push(0, -1, p.z - m); else if (p.z < -m) push(0, 1, -m - p.z);
  if (rails) for (const s of [-1, 1]) {
    const cx = s * RAIL.x, cz = Math.max(-RAIL.half, Math.min(RAIL.half, p.z)), dx = p.x - cx, dz = p.z - cz, d = len(dx, dz), need = r + RAIL.thick;
    if (d < need) { if (d > 1e-4) push(dx / d, dz / d, need - d, s); else push(s, 0, need, s); }
  }
  for (const f of POSTS) { const dx = p.x - f.x, dz = p.z - f.z, d = len(dx, dz) || 1, need = r + POST; if (d < need) push(dx / d, dz / d, need - d); }
  return met;
}

const newBot = (side: Side, f: Fighter, feel: Feel): Bot => ({ side, f, x: side === 'red' ? -1.25 : 1.25, z: 0.9, vx: 0, vz: 0, heading: side === 'red' ? -Math.PI / 2 : Math.PI / 2, energy: feel.boosts, dash: 0, wind: 0, dx: 0, dz: 0, stun: 0, spin: 0, safe: 0, frozen: 0, slam: 0, aim: -1, volley: 0, perfect: false, gap: 0, held: [], power: null, magnet: 0, shield: 0, mega: false, was: { launch: false, boost: false, power: false } });
const newHive = (side: Side): Hive => ({ side, up: 1, load: 0, tipping: -1, tips: 0, bump: 0, lean: 1, shake: 0 });

export class Showdown {
  readonly feel: Feel;
  bots: Record<Side, Bot>;
  hives: Record<Side, Hive>;
  balls: Ball[] = [];
  phase: Phase = 'ready';
  /** Seconds in this phase, and of play in this round. */
  t = 0; clock = 0;
  round = 1;
  wins: Record<Side, number> = { red: 0, blue: 0 };
  roundWinner: Side | null = null;
  winner: Side | null = null;
  overtime = false;
  /** Power-ups: the one on its way, and the one on the floor. */
  soon: { at: number; x: number; z: number; power: Power; gold: boolean } | null = null;
  waiting: { power: Power; x: number; z: number } | null = null;
  events: Ev[] = [];
  /** How long each kind of thing took, for the tests. */
  ticks = 0;
  private luck: number;
  private bag: Power[] = [];
  private nextPower: number = RULES.powerEveryS;
  private dropIn = 0;
  private behindBy: Record<Side, number> = { red: 0, blue: 0 };
  private flip: 1 | -1;

  constructor(readonly setup: Setup) {
    this.feel = FEELS[setup.feel];
    this.luck = 1 + (setup.seed * 7919) % 2147483646;
    for (let i = 0; i < 5; i++) this.chance();
    this.flip = this.chance() < 0.5 ? 1 : -1;
    this.bots = { red: newBot('red', ROSTER[setup.red], this.feel), blue: newBot('blue', ROSTER[setup.blue], this.feel) };
    this.hives = { red: newHive('red'), blue: newHive('blue') };
    this.lay();
  }
  chance(): number { return (this.luck = (this.luck * 48271) % 2147483647) / 2147483647; }

  /** Puts everything in its place for a round. */
  private lay(): void {
    const { feel } = this;
    // The field looks the same turned half around, but not in a mirror. So round 1 starts at the front, round 2 at the
    // back, and round 3 at either, and neither side has the better corner.
    const end = this.round === 1 ? 1 : this.round === 2 ? -1 : this.flip;
    for (const s of SIDES) { this.bots[s] = newBot(s, this.bots[s].f, feel); this.bots[s].z *= end; this.hives[s] = newHive(s); this.hives[s].up = this.hives[s].lean = end; this.behindBy[s] = 0; }
    this.balls = Array.from({ length: feel.balls + 36 }, (): Ball => ({ at: 'off', gold: false, mega: false, glow: false, x: 0, y: -1, z: 0, vx: 0, vy: 0, vz: 0, bar: null, barS: 0, from: null, fromS: 0, shot: null }));
    // Two balls each to begin with, and the rest the same on both sides.
    let n = 0;
    for (const s of SIDES) for (let i = 0; i < 2; i++) { this.balls[n]!.at = 'held'; this.bots[s].held.push(n++); }
    const spots: [number, number][] = [[0.35, 1.3], [0.35, 0.75], [0.95, 0.35], [1.5, 0.2], [0.95, -0.7], [0.3, -0.9], [1.35, -1.2], [0.5, -1.45], [1.55, 1.5]];
    for (const [x, z] of spots.slice(0, Math.floor((feel.balls - 4) / 2) + 1)) for (const s of [-1, 1]) this.put(this.balls[n++]!, s * x, BALL, z * end);
    this.clock = 0; this.t = 0; this.phase = 'ready'; this.overtime = false; this.soon = this.waiting = null; this.nextPower = RULES.powerEveryS; this.dropIn = 0; this.roundWinner = null;
  }
  private put(b: Ball, x: number, y: number, z: number, vx = 0, vy = 0, vz = 0): void { Object.assign(b, { at: 'floor', x, y, z, vx, vy, vz, bar: null, barS: 0, from: null, fromS: 0, shot: null, mega: false, glow: false }); }

  bot(s: Side): Bot { return this.bots[s]; }
  /** Which way out the raised opening is, for a side. In overtime both ends take the golden ball. */
  ups(s: Side): readonly (1 | -1)[] { return this.overtime ? [1, -1] : [this.hives[s].up]; }
  hiveX(s: Side): number { return s === 'red' ? -FIELD.hiveX : FIELD.hiveX; }
  mouth(s: Side, up: 1 | -1): { x: number; y: number; z: number } { return { x: this.hiveX(s), y: FIELD.mouth.up, z: up * FIELD.mouth.out }; }
  range(b: Bot): number { return b.f.range + (this.overtime ? Math.max(0, this.clock - RULES.overtimeS - RULES.sureS) * 0.1 : 0); }
  /** Whether a launch from here can go in, and to which end. */
  sees(b: Bot): { ok: boolean; why: Why; up: 1 | -1; far: number } {
    const h = this.hives[b.side];
    let best: { ok: boolean; why: Why; up: 1 | -1; far: number } = { ok: false, why: 'side', up: h.up, far: 9 };
    for (const up of this.ups(b.side)) {
      const m = this.mouth(b.side, up), dx = b.x - m.x, dz = (b.z - m.z) * up, far = len(dx, dz), front = dz > 0.02;
      const now = { ok: front && far <= this.range(b), why: (front ? 'far' : 'side') as Why, up, far };
      if (now.ok ? !best.ok || far < best.far : !best.ok && far < best.far) best = now;
    }
    if (h.tipping >= 0 && !this.overtime) return { ...best, ok: false, why: 'tipping' };
    return best;
  }
  /** The nearest good place to launch from. */
  spot(b: Bot): { x: number; z: number } {
    let best = { x: 0, z: 0 }, near = 99;
    for (const up of this.ups(b.side)) {
      const m = this.mouth(b.side, up), deep = Math.min(1.12, this.range(b) * 0.72);
      let dx = b.x - m.x, dz = Math.max(0.45, (b.z - m.z) * up);
      const d = len(dx, dz), k = d > deep ? deep / d : 1;
      dx *= k; dz = Math.max(0.45, dz * k);
      const p = { x: m.x + dx, z: m.z + dz * up }, far = len(p.x - b.x, p.z - b.z);
      if (far < near) { near = far; best = p; }
    }
    return best;
  }
  /** How the ring stands: 1 is open, 0 is closed on the robot. `good` is the perfect moment. */
  ring(b: Bot): { open: number; good: boolean } | null {
    if (b.aim < 0) return null;
    const { aimS, perfectS } = this.feel, round = aimS + perfectS, at = b.aim % round;
    return { open: Math.max(0, 1 - at / aimS), good: at >= aimS - perfectS * 0.35 };
  }
  golden(): Ball | null { return this.balls.find((b) => b.gold && b.at !== 'off') ?? null; }
  /** Somebody needs one more tip, or the golden ball is out. */
  get lastLight(): Side | 'both' | null { if (this.overtime) return 'both'; const r = this.hives.red.tips >= RULES.tips - 1, b = this.hives.blue.tips >= RULES.tips - 1; return r && b ? 'both' : r ? 'red' : b ? 'blue' : null; }
  /** Part of the way to the next tip. */
  near(s: Side): number { const h = this.hives[s]; return h.tipping >= 0 ? 1 : Math.min(1, h.load / this.need(s)); }
  /** Balls that this side's next tip takes. */
  need(s: Side): number { return this.feel.need[Math.min(2, this.hives[s].tips)]!; }

  /** One sixtieth of a second. */
  step(red: Hands, blue: Hands): void {
    this.events = [];
    this.ticks++; this.t += TICK;
    const hands = { red, blue };
    if (this.phase === 'ready') {
      const left = RULES.readyS - this.t, n = Math.ceil((left / RULES.readyS) * 3), was = Math.ceil(((left + TICK) / RULES.readyS) * 3);
      if (n !== was || this.t <= TICK * 1.5) if (n > 0) this.events.push({ k: 'count', n });
      for (const s of SIDES) this.keep(this.bots[s], hands[s]);
      if (left <= 0) { this.phase = 'play'; this.t = 0; this.events.push({ k: 'go' }); }
      return;
    }
    if (this.phase === 'done') return;
    if (this.phase === 'replay') {
      const pressed = SIDES.some((s) => { const h = hands[s], w = this.bots[s].was; return (h.launch && !w.launch) || (h.boost && !w.boost) || (h.power && !w.power); });
      for (const s of SIDES) this.keep(this.bots[s], hands[s]);
      if (this.t > 0.35 && (pressed || this.t >= RULES.replayS)) this.next();
      return;
    }
    if (this.phase === 'after') { this.world({ red: REST, blue: REST }); if (this.t >= RULES.afterS) { this.phase = 'replay'; this.t = 0; this.events.push({ k: 'replay' }); } return; }
    this.clock += TICK;
    this.world(hands);
    this.arrivals();
    if (this.phase === 'play' && !this.overtime && this.clock >= RULES.overtimeS) this.startOvertime();
    if (this.phase === 'play' && this.overtime && this.clock >= RULES.overtimeS + RULES.longestS) this.decide();
  }
  private next(): void {
    if (Math.max(this.wins.red, this.wins.blue) >= RULES.rounds) { this.phase = 'done'; this.t = 0; this.winner = this.wins.red > this.wins.blue ? 'red' : 'blue'; this.events.push({ k: 'match', side: this.winner }); return; }
    this.round++;
    this.lay();
  }
  private keep(b: Bot, h: Hands): void { b.was = { launch: h.launch, boost: h.boost, power: h.power }; }

  private world(hands: Record<Side, Hands>): void {
    const dt = TICK;
    // Who goes first changes every tick, so neither side has an edge.
    const order: Side[] = this.ticks % 2 ? ['red', 'blue'] : ['blue', 'red'];
    for (const s of order) this.one(this.bots[s], hands[s], dt);
    this.crash(dt);
    this.roll(dt);
    for (const s of order) { this.collect(this.bots[s]); this.keep(this.bots[s], hands[s]); }
    for (const s of SIDES) this.hang(this.hives[s], dt);
  }

  private one(b: Bot, h: Hands, dt: number): void {
    const { feel } = this;
    for (const k of ['stun', 'spin', 'safe', 'frozen', 'slam', 'magnet', 'shield'] as const) b[k] = Math.max(0, b[k] - dt);
    const refill = ((feel.refillS * b.f.refill) / feel.even[b.f.id]) * (this.hives[b.side].tips < this.hives[other(b.side)].tips ? RULES.behind : 1);
    b.energy = Math.min(feel.boosts, b.energy + dt / refill);
    const able = b.stun <= 0 && b.spin <= 0, sees = this.sees(b);
    if (able && h.power && !b.was.power && b.power) this.use(b);
    /* Hold to aim, let go to launch. */
    if (!able || b.dash > 0 || b.wind > 0) b.aim = -1;
    else if (h.launch) { if (b.aim >= 0) b.aim += dt; else if (b.volley === 0 && (!b.was.launch || b.held.length)) { if (b.held.length) b.aim = 0; else if (!b.was.launch) this.events.push({ k: 'cant', side: b.side, why: 'empty' }); } }
    else if (b.aim >= 0) {
      const ring = this.ring(b)!;
      b.aim = -1;
      if (!sees.ok) this.events.push({ k: 'cant', side: b.side, why: sees.why });
      else { b.volley = b.held.length; b.perfect = ring.good; b.gap = 0; if (ring.good) this.events.push({ k: 'perfect', side: b.side }); }
    }
    const aiming = b.aim >= 0 || b.volley > 0, m = this.mouth(b.side, sees.up);
    const said = drive(b, h, feel, dt, aiming ? headingOf(m.x - b.x, m.z - b.z) : null, b.held.some((i) => this.balls[i]!.gold));
    if (said) this.events.push({ k: said, side: b.side });
    if (b.volley > 0) { b.gap -= dt; if (!able || !b.held.length) b.volley = 0; else if (b.gap <= 0) { b.volley--; this.fire(b); b.gap = 0.085; } }
    this.edges(b);
  }

  /** Walls, posts and the feet of the HIVES. */
  private edges(b: Bot): void {
    const speed = len(b.vx, b.vz), met = solid(b, BODY, b.dash > 0 || b.slam > 0 ? this.feel.wall : this.feel.wall * 0.4);
    if (!met) return;
    if (met.hard > 1.1) this.events.push({ k: 'thud', x: b.x - met.nx * BODY, z: b.z - met.nz * BODY, force: Math.min(1, met.hard / 6) });
    if (b.slam > 0 && met.hard > 1.5) { b.slam = 0; b.spin = RULES.spinS; b.safe = Math.max(b.safe, RULES.spinS + 0.6); this.events.push({ k: 'wall', side: b.side, x: b.x - met.nx * BODY, z: b.z - met.nz * BODY }); }
    // Boosting into the foot of the other HIVE shakes a ball out of it.
    if (met.rail && b.dash > 0 && speed > 2.5) this.bump(met.rail < 0 ? 'red' : 'blue', b.side);
    if (b.dash > 0 && met.hard > 2.5) { b.dash = 0; [b.dx, b.dz] = [b.vx, b.vz]; }
  }
  private bump(s: Side, by: Side): void {
    const h = this.hives[s];
    if (s === by || h.bump > 0 || this.phase !== 'play') return;
    h.bump = RULES.bumpS; h.shake = 1;
    const out = h.load > 0 || h.tipping >= 0;
    if (h.tipping >= 0) h.tipping = Math.max(0, h.tipping - 0.5);
    else if (h.load > 0) {
      const i = this.balls.findIndex((b) => b.at === 'cell' && b.shot?.side === s);
      h.load = Math.max(0, h.load - 1);
      if (i >= 0) { const m = this.mouth(s, h.up); this.put(this.balls[i]!, m.x, m.y - 0.1, m.z + h.up * 0.1, (this.chance() - 0.5) * 0.8, 0.8, h.up * (0.8 + this.chance() * 0.5)); }
    }
    this.events.push({ k: 'bump', side: s, out });
  }

  /** The two robots meet. */
  private crash(_dt: number): void {
    const { red: a, blue: b } = this.bots, dx = b.x - a.x, dz = b.z - a.z, d = len(dx, dz) || 1e-3, need = BODY * 2;
    if (d >= need) return;
    const nx = dx / d, nz = dz / d, ma = a.f.weight, mb = b.f.weight, all = ma + mb, deep = need - d;
    a.x -= nx * deep * (mb / all); a.z -= nz * deep * (mb / all); b.x += nx * deep * (ma / all); b.z += nz * deep * (ma / all);
    const m = HALF - BODY;
    for (const o of [a, b]) { o.x = Math.max(-m, Math.min(m, o.x)); o.z = Math.max(-m, Math.min(m, o.z)); }
    const va = a.vx * nx + a.vz * nz, vb = -(b.vx * nx + b.vz * nz), meet = va + vb, at = { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 };
    if (meet <= 0) return;
    const ram = (r: Bot, v: number) => r.dash > 0 && v > 1.2;
    const ra = ram(a, va), rb = ram(b, vb);
    if (ra || rb) {
      // Both boosting: the one with more behind it wins, unless it is close.
      if (ra && rb) { const pa = va * ma, pb = vb * mb; if (Math.abs(pa - pb) < 0.22 * (pa + pb)) { this.part(a, b, nx, nz, 3.2); a.dash = b.dash = 0; this.events.push({ k: 'clash', ...at }); return; } if (pa > pb) this.hit(a, b, nx, nz, meet, at); else this.hit(b, a, -nx, -nz, meet, at); return; }
      if (ra) this.hit(a, b, nx, nz, meet, at); else this.hit(b, a, -nx, -nz, meet, at);
      return;
    }
    const j = (1.25 * meet * ma * mb) / all;
    a.vx -= (nx * j) / ma; a.vz -= (nz * j) / ma; b.vx += (nx * j) / mb; b.vz += (nz * j) / mb;
    if (meet > 1.2) this.events.push({ k: 'thud', ...at, force: Math.min(1, meet / 6) });
  }
  private part(a: Bot, b: Bot, nx: number, nz: number, v: number): void { a.vx = (-nx * v) / a.f.weight ** 0.5; a.vz = (-nz * v) / a.f.weight ** 0.5; b.vx = (nx * v) / b.f.weight ** 0.5; b.vz = (nz * v) / b.f.weight ** 0.5; a.stun = Math.max(a.stun, 0.16); b.stun = Math.max(b.stun, 0.16); }

  private hit(by: Bot, to: Bot, nx: number, nz: number, meet: number, at: { x: number; z: number }): void {
    const { feel } = this, over = this.phase !== 'play';
    by.dash = 0;
    if (to.shield > 0) { this.part(to, by, -nx, -nz, 3.6); to.stun = 0; to.vx = to.vz = 0; this.events.push({ k: 'guard', side: to.side, ...at }); return; }
    if (to.safe > 0 || over) { this.part(by, to, nx, nz, 1.6); by.stun = to.stun = 0; this.events.push({ k: 'thud', ...at, force: 0.4 }); return; }
    const force = feel.knock * (by.f.weight / to.f.weight) ** 0.5;
    to.vx = nx * force; to.vz = nz * force; to.stun = feel.stunS; to.slam = 0.6; to.safe = RULES.safeS; to.dash = to.wind = 0; to.aim = -1; to.volley = 0;
    // The one that hit stops short and can act at once.
    by.vx = nx * 0.8; by.vz = nz * 0.8;
    const was = to.held.length;
    let took = 0;
    while (took < by.f.grabs && to.held.length && by.held.length < by.f.carry) { by.held.push(to.held.pop()!); took++; }
    while (to.held.length) this.spill(to.held.pop()!, to, nx, nz, by.side);
    if (took) this.events.push({ k: 'steal', side: by.side, n: took });
    if (feel.shock > 0) for (const b of this.balls) if (b.at === 'floor' && b.y < 0.3) { const dx = b.x - at.x, dz = b.z - at.z, d = len(dx, dz); if (d < feel.shock * 1.3 && d > 0.01) { b.vx += (dx / d) * 1.7; b.vz += (dz / d) * 1.7; b.vy += 1.6; } }
    this.events.push({ k: 'hit', by: by.side, side: to.side, ...at, force: Math.min(1, (meet * (by.f.weight / to.f.weight) ** 0.5) / 8), balls: was });
  }
  /** A ball falls out of a robot. */
  private spill(i: number, from: Bot, nx: number, nz: number, _by: Side): void {
    const b = this.balls[i]!, turn = (this.chance() - 0.5) * 2.4, c = Math.cos(turn), s = Math.sin(turn), v = 0.9 + this.chance() * 1.3;
    const wx = nx * c - nz * s, wz = nx * s + nz * c;
    this.put(b, from.x + wx * 0.12, 0.34, from.z + wz * 0.12, wx * v, 2 + this.chance() * 1.1, wz * v);
    b.bar = from.side; b.barS = 0.9; b.from = from.side; b.fromS = RULES.looseS;
  }

  private use(b: Bot): void {
    const p = b.power!, them = this.bots[other(b.side)];
    if (p === 'mega' && !b.held.length) return; // Kept until there is a ball to make big.
    b.power = null;
    if (p === 'magnet') b.magnet = RULES.powerLastsS; else if (p === 'shield') b.shield = RULES.powerLastsS; else if (p === 'mega') b.mega = true; else if (them.shield <= 0) them.frozen = RULES.freezeS;
    this.events.push({ k: 'use', side: b.side, power: p });
  }

  private fire(b: Bot): void {
    const sees = this.sees(b), i = b.held.pop()!, ball = this.balls[i]!;
    if (!sees.ok) { b.held.push(i); b.volley = 0; return; }
    const m = this.mouth(b.side, sees.up), sure = this.overtime && this.clock > RULES.overtimeS + RULES.sureS;
    const mega = b.mega && !ball.gold;
    b.mega = b.mega && !mega;
    // Close is surer than far. Driving fast makes it less sure.
    const odds = b.f.aim * this.feel.even[b.f.id] - 0.3 * Math.max(0, sees.far / this.range(b) - 0.45) - 0.05 * Math.min(2, len(b.vx, b.vz));
    const good = b.perfect || mega || sure || this.chance() < odds;
    const miss = good ? 0 : this.chance() < 0.5 ? -1 : 1;
    const to = { x: m.x + miss * 0.3 + (this.chance() - 0.5) * 0.16, y: m.y + (good ? 0 : 0.02), z: m.z + (good ? 0 : sees.up * 0.02) };
    const from = { x: b.x - Math.sin(b.heading) * 0.12, y: 0.42, z: b.z - Math.cos(b.heading) * 0.12 }, time = (0.5 + sees.far * 0.13) * (b.perfect ? 0.66 : 1);
    Object.assign(ball, { at: 'fly', ...from, vx: (to.x - from.x) / time, vy: (to.y - from.y) / time + 4.9 * time, vz: (to.z - from.z) / time, mega, glow: b.perfect, shot: { side: b.side, good, left: time }, from: null, fromS: 0, bar: null, barS: 0 });
    this.events.push({ k: 'fire', side: b.side, perfect: b.perfect, mega, gold: ball.gold });
  }

  private roll(dt: number): void {
    const { feel, balls } = this, floor: Ball[] = [];
    for (const b of balls) {
      if (b.at === 'fly') {
        const s = b.shot!, them = this.bots[other(s.side)];
        b.vy -= 9.8 * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; s.left -= dt;
        // A robot in the way blocks it on its way up, unless it is a perfect or a mega one.
        if (!b.glow && !b.mega && b.vy > 0 && b.y < 1.05 && them.spin <= 0 && len(b.x - them.x, b.z - them.z) < BODY + 0.07) {
          const nx = b.x - them.x, nz = b.z - them.z, d = len(nx, nz) || 1;
          this.events.push({ k: 'blocked', side: them.side, x: b.x, y: b.y, z: b.z });
          const { gold } = b; this.put(b, b.x, b.y, b.z, (nx / d) * 1.4 - b.vx * 0.3, 1, (nz / d) * 1.4 - b.vz * 0.3); b.gold = gold; b.from = s.side; b.fromS = RULES.looseS;
          continue;
        }
        if (s.left <= 0) this.arrive(b);
        continue;
      }
      if (b.at !== 'floor') continue;
      floor.push(b);
      b.barS = Math.max(0, b.barS - dt); b.fromS = Math.max(0, b.fromS - dt);
      b.vy -= 9.8 * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
      if (b.y < BALL) { b.y = BALL; b.vy = b.vy < -0.6 ? -b.vy * feel.bounce : 0; const t = ease(b.vy === 0 ? feel.roll : 2, dt); b.vx -= b.vx * t; b.vz -= b.vz * t; }
      solid(b, BALL, feel.bounce, b.y < 0.3);
      for (const s of SIDES) {
        const r = this.bots[s];
        if (r.magnet > 0 && r.held.length < r.f.carry && b.y < 0.5) { const dx = r.x - b.x, dz = r.z - b.z, d = len(dx, dz) || 1; if (d < 1.35) { const t = ease(7, dt); b.vx += ((dx / d) * 3.4 - b.vx) * t; b.vz += ((dz / d) * 3.4 - b.vz) * t; } }
        // A robot that cannot take it pushes it along.
        const dx = b.x - r.x, dz = b.z - r.z, d = len(dx, dz) || 1, need = BODY + BALL;
        if (b.y < 0.45 && d < need && !this.may(r, b)) { b.x += (dx / d) * (need - d); b.z += (dz / d) * (need - d); const v = (r.vx - b.vx) * (dx / d) + (r.vz - b.vz) * (dz / d); if (v > 0) { b.vx += (dx / d) * v * 1.2; b.vz += (dz / d) * v * 1.2; } }
      }
    }
    for (let i = 0; i < floor.length; i++) for (let j = i + 1; j < floor.length; j++) {
      const p = floor[i]!, q = floor[j]!, dx = q.x - p.x, dz = q.z - p.z;
      if (Math.abs(dx) > BALL * 2 || Math.abs(dz) > BALL * 2 || Math.abs(p.y - q.y) > BALL * 2) continue;
      const d = len(dx, dz) || 0.001, deep = BALL * 2 - d;
      if (deep <= 0) continue;
      const nx = dx / d, nz = dz / d, v = (p.vx - q.vx) * nx + (p.vz - q.vz) * nz;
      p.x -= (nx * deep) / 2; p.z -= (nz * deep) / 2; q.x += (nx * deep) / 2; q.z += (nz * deep) / 2;
      if (v > 0) { p.vx -= nx * v * 0.9; p.vz -= nz * v * 0.9; q.vx += nx * v * 0.9; q.vz += nz * v * 0.9; }
    }
    // A squeezed ball never goes through the wall.
    const m = HALF - BALL;
    for (const b of floor) { b.x = Math.max(-m, Math.min(m, b.x)); b.z = Math.max(-m, Math.min(m, b.z)); }
  }
  private may(r: Bot, b: Ball): boolean { return r.held.length < r.f.carry && r.stun <= 0 && r.spin <= 0 && !(b.barS > 0 && (b.bar === r.side || b.bar === 'both')) && this.phase === 'play'; }

  /** A launched ball gets to the HIVE. */
  private arrive(b: Ball): void {
    const s = b.shot!, h = this.hives[s.side];
    if (s.good && this.phase === 'play' && (h.tipping < 0 || b.gold)) {
      this.events.push({ k: 'in', side: s.side, perfect: b.glow, mega: b.mega });
      b.at = 'cell'; b.vx = b.vy = b.vz = 0;
      if (b.gold) { this.finish(s.side, true); return; }
      h.load += b.mega ? RULES.megaWorth : 1; h.shake = Math.max(h.shake, 0.45);
      if (h.load >= this.need(s.side)) { h.tipping = 0; this.events.push({ k: 'tipping', side: s.side }); }
      return;
    }
    this.events.push({ k: 'miss', side: s.side, x: b.x, y: b.y, z: b.z });
    const { gold } = b, up = Math.sign(b.z) || 1;
    this.put(b, b.x, b.y, b.z, (this.chance() - 0.5) * 1.6, 1.2, up * (0.7 + this.chance() * 0.8)); b.gold = gold;
  }

  private hang(h: Hive, dt: number): void {
    h.bump = Math.max(0, h.bump - dt); h.shake = Math.max(0, h.shake - dt * 1.8);
    if (h.tipping >= 0) {
      h.tipping += dt;
      const k = Math.min(1, h.tipping / RULES.tipS);
      h.lean = h.up * (0.62 - 1.62 * k * k * (3 - 2 * k) ** 1);
      if (h.tipping >= RULES.tipS) this.tip(h);
    } else { const to = h.up * (1 - 0.38 * this.near(h.side) ** 1.4); h.lean += (to - h.lean) * ease(9, dt); }
  }
  private tip(h: Hive): void {
    const { side } = h, them = this.hives[other(side)], out = h.up;
    h.tipping = -1; h.up = (-h.up) as 1 | -1; h.load = 0; h.tips++; h.lean = h.up; h.shake = 1;
    // Everything in it rolls out over the floor, for anybody.
    for (const b of this.balls) if (b.at === 'cell' && b.shot?.side === side) { const m = this.mouth(side, out); this.put(b, m.x + (this.chance() - 0.5) * 0.3, 0.75, m.z + out * 0.12, (this.chance() - 0.5) * 2.4, 0.5, out * (0.7 + this.chance() * 1.8)); }
    this.behindBy[other(side)] = Math.max(this.behindBy[other(side)], h.tips - them.tips);
    const back = this.behindBy[side] >= 2 && h.tips >= them.tips;
    this.events.push({ k: 'tip', side, n: h.tips, comeback: back });
    if (back) this.behindBy[side] = 0;
    if (h.tips >= RULES.tips) this.finish(side, false); else if (h.tips === RULES.tips - 1) this.events.push({ k: 'last', side });
  }
  private finish(side: Side, gold: boolean): void {
    if (this.phase !== 'play') return;
    const comeback = this.hives[other(side)].tips > this.hives[side].tips || (this.wins[other(side)] > this.wins[side] && this.round === 2);
    this.phase = 'after'; this.t = 0; this.wins[side]++; this.roundWinner = side;
    this.events.push({ k: 'round', side, gold, comeback });
  }

  private startOvertime(): void {
    this.overtime = true;
    for (const b of this.balls) { b.at = 'off'; b.y = -1; b.shot = null; }
    for (const s of SIDES) { const b = this.bots[s], h = this.hives[s]; b.held = []; b.aim = -1; b.volley = 0; b.mega = false; h.load = 0; h.tipping = -1; }
    this.waiting = null;
    this.soon = { at: this.clock + 1.6, x: 0, z: this.flip * FIELD.drop, power: 'mega', gold: true };
    this.nextPower = this.clock + RULES.powerEveryS;
    this.events.push({ k: 'overtime' }, { k: 'soon', x: 0, z: this.soon.z });
  }
  /** Nobody landed it. More tips wins, then the last to hold it, then the one nearer to it. */
  private decide(): void {
    const r = this.hives.red.tips - this.hives.blue.tips, g = this.golden(), gap = (s: Side) => { const b = this.bots[s]; return b.held.length ? -1 : g ? len(g.x - b.x, g.z - b.z) : 0; };
    this.finish(r ? (r > 0 ? 'red' : 'blue') : gap('red') === gap('blue') ? (this.chance() < 0.5 ? 'red' : 'blue') : gap('red') < gap('blue') ? 'red' : 'blue', true);
  }

  /** Balls and power-ups that come down in the middle. */
  private arrivals(): void {
    const { feel, clock } = this;
    if (!this.overtime) {
      const lying = this.balls.reduce((n, b) => n + (b.at === 'floor' || b.at === 'held' ? 1 : 0), 0);
      this.dropIn = Math.max(0, this.dropIn - TICK);
      if (lying < feel.balls && this.dropIn <= 0) {
        // Two at a time, one on each side of the middle, so it is fair.
        const free = this.balls.filter((b) => b.at === 'off'), z = (this.chance() * 2 - 1) * 1.35, x = 0.1 + this.chance() * 0.35;
        if (free.length > 1) for (const [i, s] of [-1, 1].entries()) this.put(free[i]!, s * x, 1.9 + i * 0.05, z, s * 0.2, 0, 0);
        this.events.push({ k: 'drop', x: 0, z });
        this.dropIn = 0.8;
      }
    }
    if (!this.soon && !this.waiting && clock >= this.nextPower - RULES.powerWarnS) {
      if (!this.bag.length) { this.bag = [...POWERS]; for (let i = this.bag.length - 1; i > 0; i--) { const j = Math.floor(this.chance() * (i + 1)); [this.bag[i], this.bag[j]] = [this.bag[j]!, this.bag[i]!]; } }
      let power = this.bag.pop()!;
      if (this.overtime && power === 'mega') power = 'freeze'; // A mega ball does nothing for the golden one.
      this.flip = (-this.flip) as 1 | -1;
      this.soon = { at: Math.max(clock + 0.5, this.nextPower), x: 0, z: this.flip * FIELD.drop, power, gold: false };
      this.events.push({ k: 'soon', x: 0, z: this.soon.z });
    }
    if (this.soon && clock >= this.soon.at) {
      const { x, z, power, gold } = this.soon;
      this.soon = null;
      if (gold) { const b = this.balls[0]!; this.put(b, x, 1.4, z); b.gold = true; this.events.push({ k: 'gold', x, z }); }
      else { this.waiting = { power, x, z }; this.nextPower += RULES.powerEveryS; this.events.push({ k: 'power', power, x, z }); }
    }
    const w = this.waiting;
    if (!w) return;
    const near = SIDES.map((s) => this.bots[s]).filter((b) => b.stun <= 0 && b.spin <= 0 && len(b.x - w.x, b.z - w.z) < BODY + 0.13).sort((a, b) => len(a.x - w.x, a.z - w.z) - len(b.x - w.x, b.z - w.z))[0];
    if (!near) return;
    near.power = w.power; this.waiting = null; this.nextPower = Math.max(this.nextPower, clock + 5);
    this.events.push({ k: 'took', side: near.side, power: w.power });
  }

  private collect(r: Bot): void {
    for (let i = 0; i < this.balls.length; i++) {
      const b = this.balls[i]!;
      if (b.at !== 'floor' || b.y > 0.5 || !this.may(r, b) || len(b.x - r.x, b.z - r.z) > BODY + BALL + 0.03) continue;
      b.at = 'held'; b.y = -1; b.vx = b.vy = b.vz = 0;
      if (b.gold) r.held.unshift(i); else r.held.push(i);
      const stolen = b.fromS > 0 && b.from === other(r.side);
      b.from = null;
      this.events.push({ k: 'pick', side: r.side, ball: i, gold: b.gold });
      if (stolen) this.events.push({ k: 'steal', side: r.side, n: 1 });
    }
  }
}
