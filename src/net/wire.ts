import { emptyGamepad, type GamepadState } from '../sim/simulation';
import type { ArenaEvent } from '../sim/arena/world';
import type { BattleEvent, Fighter, Power } from '../sim/arena/battle';
import type { Call, Level, RuleId } from '../sim/arena/rules';
import type { Points } from '../sim/arena/score';
import type { Alliance } from '../sim/biobuzz';
import { LIMITS, TAG } from './talk';

/* The match itself, packed into numbers. The browser that runs the match sends Shot after Shot of it, and the other
   sends what its driver did with the controls. Every number has a size, so a value is always within limits, and one
   that is too short, too long or odd is thrown away whole. Each piece stands alone: if one is lost, the next has it all. */

class Out {
  private readonly v = new DataView(new ArrayBuffer(LIMITS.wire));
  private at = 0;
  u8(n: number): void { this.v.setUint8(this.at, Math.max(0, Math.min(255, Math.round(n) || 0))); this.at += 1; }
  i8(n: number): void { this.v.setInt8(this.at, Math.max(-127, Math.min(127, Math.round(n) || 0))); this.at += 1; }
  u16(n: number): void { this.v.setUint16(this.at, Math.max(0, Math.min(65535, Math.round(n) || 0))); this.at += 2; }
  i16(n: number): void { this.v.setInt16(this.at, Math.max(-32767, Math.min(32767, Math.round(n) || 0))); this.at += 2; }
  done(): ArrayBuffer { return this.v.buffer.slice(0, this.at) as ArrayBuffer; }
}
class In {
  private readonly v: DataView;
  private at = 0;
  constructor(b: ArrayBuffer) { this.v = new DataView(b); }
  u8(): number { return this.v.getUint8(this.at++); }
  i8(): number { return this.v.getInt8(this.at++); }
  u16(): number { this.at += 2; return this.v.getUint16(this.at - 2); }
  i16(): number { this.at += 2; return this.v.getInt16(this.at - 2); }
  /** A number that picks from a list. */
  of<T>(list: readonly T[]): T { const n = this.u8(); if (n >= list.length) throw new RangeError('list'); return list[n]!; }
  upTo(most: number): number { const n = this.u8(); if (n > most) throw new RangeError('count'); return n; }
  get end(): boolean { return this.at === this.v.byteLength; }
}

/** Tenths of a millimetre: 3.27 m each way, and the field is 1.8 m from its middle to its wall. */
const M = 1e4, TURN = 1e4, SPIN = 1e3, V = 4e3;
const SIDES = ['red', 'blue'] as const;
const POWERS: readonly (Power | null)[] = [null, 'speed', 'shield', 'magnet', 'mega'];
const EVENTS: readonly ArenaEvent['kind'][] = ['pickup', 'launch', 'in', 'miss', 'tip', 'hit', 'bump', 'spit', 'back', 'drop', 'jam', 'place', 'flower', 'nectar', 'fell', 'up'];
const INTO = [undefined, 'robot', 'hive', 'flower', 'wall'] as const;
const WHY = [undefined, 'slow', 'fast', 'close', 'left', 'right', 'side', 'out'] as const;
const RULES: readonly RuleId[] = ['G402', 'G407', 'G408', 'G409', 'G410', 'G417', 'G418', 'G420', 'G421', 'G426', 'G427'];
const LEVELS: readonly Level[] = ['warning', 'card', 'minor', 'major'];
const FIGHTS: readonly BattleEvent['kind'][] = ['power', 'took', 'hit', 'stun', 'last', 'blocked'];

export interface RobotShot { x: number; y: number; z: number; heading: number; q: { x: number; y: number; z: number; w: number }; vx: number; vz: number; turning: number; flywheel: number; intake: number; arm: number; turret: number; stun: number; atWall: boolean }
/** A ball: on the field, in a robot, beside the field, or in a robot's claw. `in` is the robot times 8 plus its place in line. */
export interface BallShot { at: 'free' | 'held' | 'stock' | 'claw'; in: number; flying: boolean; x: number; y: number; z: number }
export interface Shot {
  /** Which game this is, and how many fiftieths of a second into it. */ n: number; tick: number;
  /** The last tick of the guest's controls that has been used, or -1. */ ack: number;
  ready: number; clock: number; over: boolean; /** Everything has stopped and the score is final. */ done: boolean; /** The match is waiting. */ held: boolean; halted: boolean;
  hives: Record<Alliance, { phi: number; far: boolean; tips: number; moving: boolean }>;
  robots: [RobotShot, RobotShot]; balls: BallShot[];
  score: Record<Alliance, Points>; sent: Record<Alliance, number>;
  /** Every call so far, and the last few of them. */ calls: { count: number; last: Call[] };
  events: { count: number; last: ArenaEvent[] };
  battle: null | { clock: number; red: Fighter; blue: Fighter; waiting: { power: Power; x: number; z: number } | null; events: { count: number; last: BattleEvent[] } };
}
const MOST = { balls: 96, calls: 8, events: 24, fights: 6 };
const POINTS = ['tips', 'tipPoints', 'cell', 'garden', 'park', 'nectar', 'flower', 'fouls', 'total'] as const;
const AUTO = ['leave', 'tips', 'park', 'total'] as const;
const FIGHTER = ['tips', 'balls', 'hits', 'stunned', 'took', 'mega'] as const;
const BALL_AT = ['free', 'held', 'stock', 'claw'] as const;
const bits = (...all: boolean[]): number => all.reduce((n, b, i) => n | (b ? 1 << i : 0), 0);

export function packShot(s: Shot): ArrayBuffer {
  const o = new Out();
  o.u8(TAG.shown); o.u8(s.n); o.u16(s.tick); o.u16(s.ack + 1);
  o.u8(bits(s.over, s.done, s.held, s.halted, s.hives.red.far, s.hives.blue.far, s.hives.red.moving, s.hives.blue.moving));
  o.u8(s.ready * 60); o.u16(s.clock * 200);
  for (const w of SIDES) { o.i16(s.hives[w].phi * TURN); o.u8(s.hives[w].tips); }
  for (const r of s.robots) {
    for (const v of [r.x, r.y, r.z]) o.i16(v * M);
    o.i16(r.heading * TURN);
    const k = r.q.w < 0 ? -32767 : 32767;
    for (const v of [r.q.x, r.q.y, r.q.z]) o.i16(v * k);
    o.i16(r.vx * V); o.i16(r.vz * V); o.i16(r.turning * SPIN); o.u16(r.flywheel * 10); o.i8(r.intake * 100); o.u8(r.arm * 255); o.i16(r.turret * TURN); o.u8(r.stun * 50); o.u8(bits(r.atWall));
  }
  const balls = s.balls.slice(0, MOST.balls);
  o.u8(balls.length);
  for (const b of balls) { o.u8(BALL_AT.indexOf(b.at) | (b.flying ? 4 : 0) | (Math.max(0, Math.min(15, b.in)) << 4)); if (b.at === 'free' || b.at === 'stock') for (const v of [b.x, b.y, b.z]) o.i16(v * M); }
  for (const w of SIDES) { for (const k of POINTS) o.u16(s.score[w][k]); for (const k of AUTO) o.u8(s.score[w].auto[k]); o.u8(s.sent[w]); }
  const calls = s.calls.last.slice(-MOST.calls);
  o.u8(s.calls.count); o.u8(calls.length);
  for (const c of calls) { o.u16(c.t * 50); o.u8(RULES.indexOf(c.rule)); o.u8(LEVELS.indexOf(c.level)); o.u8(SIDES.indexOf(c.who)); o.i8(c.by); }
  o.u8(s.battle ? 1 : 0);
  if (s.battle) {
    const b = s.battle, fights = b.events.last.slice(-MOST.fights);
    o.u16(b.clock * 200);
    for (const w of SIDES) { const f = b[w]; o.u16(f.points); for (const k of FIGHTER) o.u8(f[k]); o.u8(POWERS.indexOf(f.power)); o.u8(f.powerS * 20); o.u8(f.safeS * 20); }
    o.u8(POWERS.indexOf(b.waiting?.power ?? null)); o.i16((b.waiting?.x ?? 0) * M); o.i16((b.waiting?.z ?? 0) * M);
    o.u16(b.events.count); o.u8(fights.length);
    for (const e of fights) { o.u16(e.t * 50); o.u8(FIGHTS.indexOf(e.kind)); o.i16(e.at.x * M); o.i16(e.at.z * M); o.u8(e.who ? 1 + SIDES.indexOf(e.who) : 0); o.u8(POWERS.indexOf(e.power ?? null)); o.u8((e.force ?? 0) * 40); o.u8(e.balls ?? 0); }
  }
  const events = s.events.last.slice(-MOST.events);
  o.u16(s.events.count); o.u8(events.length);
  for (const e of events) {
    o.u8(EVENTS.indexOf(e.kind)); for (const v of [e.at.x, e.at.y, e.at.z]) o.i16(v * M);
    o.u8((e.who ? 1 + SIDES.indexOf(e.who) : 0) | ((e.by === undefined ? 0 : 1 + e.by) << 2) | ((e.other === undefined ? 0 : 1 + e.other) << 4) | (e.moving ? 64 : 0));
    o.u8((e.force ?? 0) * 255); o.u8(INTO.indexOf(e.into) | (WHY.indexOf(e.why as (typeof WHY)[number]) << 3)); o.u8(e.ball === undefined ? 255 : e.ball); o.u8(e.flower === undefined ? 255 : e.flower);
  }
  return o.done();
}

export function readShot(raw: ArrayBuffer): Shot | null {
  if (raw.byteLength > LIMITS.wire) return null;
  try {
    const i = new In(raw);
    if (i.u8() !== TAG.shown) return null;
    const n = i.u8(), tick = i.u16(), ack = i.u16() - 1, f = i.u8(), on = (b: number) => (f & (1 << b)) !== 0, ready = i.u8() / 60, clock = i.u16() / 200;
    const hive = (b: number) => ({ phi: Math.max(-0.6, Math.min(0.6, i.i16() / TURN)), tips: i.u8(), far: on(4 + b), moving: on(6 + b) }), hives = { red: hive(0), blue: hive(1) };
    const robot = (): RobotShot => {
      const x = i.i16() / M, y = i.i16() / M, z = i.i16() / M, heading = i.i16() / TURN, a = i.i16() / 32767, b = i.i16() / 32767, c = i.i16() / 32767, w = Math.sqrt(Math.max(0, 1 - a * a - b * b - c * c)), long = Math.hypot(a, b, c, w) || 1;
      const at = { x, y, z, heading, q: { x: a / long, y: b / long, z: c / long, w: w / long }, vx: i.i16() / V, vz: i.i16() / V, turning: i.i16() / SPIN, flywheel: i.u16() / 10, intake: i.i8() / 100, arm: i.u8() / 255, turret: i.i16() / TURN, stun: i.u8() / 50 };
      return { ...at, atWall: (i.u8() & 1) === 1 };
    };
    const robots: [RobotShot, RobotShot] = [robot(), robot()], balls: BallShot[] = [], count = i.upTo(MOST.balls);
    for (let k = 0; k < count; k++) {
      const b = i.u8(), at = BALL_AT[b & 3]!, inside = b >> 4, here = at === 'free' || at === 'stock';
      if (!here && (inside & 7) > 3) return null;
      balls.push({ at, in: inside, flying: (b & 4) !== 0, x: here ? i.i16() / M : 0, y: here ? i.i16() / M : -1, z: here ? i.i16() / M : 0 });
    }
    const sent = { red: 0, blue: 0 }, side = (w: Alliance): Points => {
      const p = Object.fromEntries(POINTS.map((k) => [k, i.u16()])), auto = Object.fromEntries(AUTO.map((k) => [k, i.u8()]));
      sent[w] = i.u8();
      return { ...p, auto } as unknown as Points;
    };
    const score = { red: side('red'), blue: side('blue') };
    const callCount = i.u8(), calls: Call[] = Array.from({ length: i.upTo(MOST.calls) }, () => ({ t: i.u16() / 50, rule: i.of(RULES), level: i.of(LEVELS), who: i.of(SIDES), by: Math.max(-1, Math.min(1, i.i8())) }));
    let battle: Shot['battle'] = null;
    if (i.upTo(1)) {
      const clockS = i.u16() / 200, fighter = (): Fighter => { const points = i.u16(), all = Object.fromEntries(FIGHTER.map((k) => [k, i.u8()])); return { points, ...all, power: i.of(POWERS), powerS: i.u8() / 20, safeS: i.u8() / 20 } as unknown as Fighter; };
      const red = fighter(), blue = fighter(), power = i.of(POWERS), x = i.i16() / M, z = i.i16() / M, total = i.u16();
      const last: BattleEvent[] = Array.from({ length: i.upTo(MOST.fights) }, () => { const t = i.u16() / 50, kind = i.of(FIGHTS), at = { x: i.i16() / M, z: i.i16() / M }, who = i.of([undefined, ...SIDES]), p = i.of(POWERS); return { t, kind, at, ...(who ? { who } : {}), ...(p ? { power: p } : {}), force: i.u8() / 40, balls: i.u8() }; });
      battle = { clock: clockS, red, blue, waiting: power && { power, x, z }, events: { count: total, last } };
    }
    const eventCount = i.u16(), events: ArenaEvent[] = Array.from({ length: i.upTo(MOST.events) }, () => {
      const kind = i.of(EVENTS), at = { x: i.i16() / M, y: i.i16() / M, z: i.i16() / M }, b = i.u8(), who = [undefined, 'red', 'blue'][b & 3] as Alliance | undefined, by = ((b >> 2) & 3) - 1, other = ((b >> 4) & 3) - 1, force = i.u8() / 255, c = i.u8(), ball = i.u8(), flower = i.u8(), into = INTO[c & 7], why = WHY[c >> 3];
      if (by > 1 || other > 1 || (ball !== 255 && ball >= count) || (flower !== 255 && flower > 3)) throw new RangeError('event');
      return { kind, at, ...(who ? { who } : {}), ...(by >= 0 ? { by } : {}), ...(other >= 0 ? { other } : {}), ...(force ? { force } : {}), ...(into ? { into } : {}), ...(why ? { why: why as NonNullable<ArenaEvent['why']> } : {}), ...(ball === 255 ? {} : { ball }), ...(flower === 255 ? {} : { flower }), ...(b & 64 ? { moving: true } : {}) };
    });
    if (!i.end || robots.some((r) => Math.abs(r.x) > 2.2 || Math.abs(r.z) > 2.2)) return null;
    return { n, tick, ack, ready, clock, over: on(0), done: on(1), held: on(2), halted: on(3), hives, robots, balls, score, sent, calls: { count: callCount, last: calls }, events: { count: eventCount, last: events }, battle };
  } catch { return null; }
}

/* ------------------------------------------------------------ the guest's controls */
const STICKS = ['left_stick_x', 'left_stick_y', 'right_stick_x', 'right_stick_y', 'left_trigger', 'right_trigger'] as const;
const BUTTONS = ['a', 'b', 'x', 'y', 'left_bumper', 'right_bumper', 'dpad_up', 'dpad_down', 'dpad_left', 'dpad_right'] as const;
/** How many fiftieths of a second each message holds, so the next few make up for a lost one. */
export const PADS_EACH = 14;
export interface Pads { n: number; /** The tick of the last of them. */ last: number; pads: GamepadState[] }
/** Sticks as the robot will be told them, so both browsers work with the same numbers. */
export const tidyPad = (p: GamepadState): GamepadState => ({ ...emptyGamepad(), ...Object.fromEntries(STICKS.map((k) => [k, Math.round(Math.max(-1, Math.min(1, p[k] || 0)) * 100) / 100 + 0])), ...Object.fromEntries(BUTTONS.map((k) => [k, p[k] === true])) });
export function packPads(p: Pads): ArrayBuffer {
  const o = new Out(), pads = p.pads.slice(-PADS_EACH);
  o.u8(TAG.pads); o.u8(p.n); o.u16(p.last); o.u8(pads.length);
  for (const pad of pads) { for (const k of STICKS) o.i8(pad[k] * 100); o.u16(bits(...BUTTONS.map((k) => pad[k]))); }
  return o.done();
}
export function readPads(raw: ArrayBuffer): Pads | null {
  if (raw.byteLength > 5 + PADS_EACH * 8) return null;
  try {
    const i = new In(raw);
    if (i.u8() !== TAG.pads) return null;
    const n = i.u8(), last = i.u16(), count = i.upTo(PADS_EACH), pads: GamepadState[] = [];
    for (let k = 0; k < count; k++) {
      const pad = emptyGamepad();
      for (const s of STICKS) pad[s] = Math.max(s.endsWith('trigger') ? 0 : -1, Math.min(1, i.i8() / 100));
      const b = i.u16();
      BUTTONS.forEach((name, j) => { pad[name] = (b & (1 << j)) !== 0; });
      pads.push(pad);
    }
    return i.end && count > 0 && last + 1 >= count ? { n, last, pads } : null;
  } catch { return null; }
}
