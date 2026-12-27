import season from '../../../content/season/biobuzz.json';
import type { Alliance } from '../biobuzz';
import { HIVE } from './hive';
import { ahead, cornerReach, FLOWERS, INNER, nectarOf, type Physics, type Robot } from './physics';
import { autoOf, type AutoPoints } from './score';

/* The rules of a match: the clock, what is allowed when, and the referee. It reads the physics and never
   moves anything, except to let a person send in NECTAR. Section numbers are in content/season/biobuzz.json. */

const { autoSeconds: AUTO_S, gapSeconds: GAP_S, driverSeconds: DRIVER_S, flowerOpensAtSecondsLeft: FLOWER_S } = season.match;
const { pin: PIN, nectarPerTip, allNectarAtSecondsLeft } = season.fouls;

export type Phase = 'auto' | 'gap' | 'driver';
/** Which part of a match it is, and how long is left of it, this many seconds in. */
export function matchClock(s: number, parts: 'auto' | 'driver' | 'both'): { phase: Phase; left: number } {
  if (parts === 'auto') return { phase: 'auto', left: Math.max(0, AUTO_S - s) };
  const before = parts === 'both' ? AUTO_S + GAP_S : 0;
  if (s < before) return s < AUTO_S ? { phase: 'auto', left: AUTO_S - s } : { phase: 'gap', left: before - s };
  return { phase: 'driver', left: Math.max(0, before + DRIVER_S - s) };
}
export const flowersOpenAt = (phase: Phase, left: number): boolean => phase === 'driver' && left <= FLOWER_S;

export type RuleId = 'G402' | 'G407' | 'G408' | 'G409' | 'G410' | 'G417' | 'G418' | 'G420' | 'G421' | 'G426' | 'G427';
export type Level = 'warning' | 'card' | 'minor' | 'major';
export interface Call { t: number; rule: RuleId; level: Level; /** The side that broke it. */ who: Alliance; /** The robot, or -1 for a person. */ by: number }
/** What each side may count on: every point, or only the parts a first match has. */
export type RuleSet = 'open' | 'quick' | 'official';
export type Sent = 'sent' | 'locked' | 'blocked' | 'none';

const other = (who: Alliance): Alliance => (who === 'red' ? 'blue' : 'red');
/** Lost speed that counts as ramming, as a part of 2 m/s. */
const RAM = 0.7;
/** Seconds of holding a robot before a PIN count starts. */
const PIN_STARTS = 0.5;

interface Pin { by: number; on: number; held: number; count: number; away: number; fouls: number; from: { x: number; z: number }[] }

export class Referee {
  readonly calls: Call[] = [];
  phase: Phase = 'driver';
  left = Infinity;
  /** LEAVE and PARK as they stood when AUTO ended, and TIPS finished before TELEOP began. */
  auto: Record<Alliance, AutoPoints> | null = null;
  private judged: Record<Alliance, AutoPoints> | null = null;
  readonly sent: Record<Alliance, number> = { red: 0, blue: 0 };
  /** PIN counts going on now. */
  pins: Pin[] = [];
  private readonly extra = new Map<number, number>();
  private readonly once = new Set<string>();

  constructor(private readonly a: Physics, readonly rules: RuleSet, /** Fouls are called, but give no points. */ readonly soft = false, /** The referee is having a rest. */ private readonly off = false) {}

  get flowersOpen(): boolean { return flowersOpenAt(this.phase, this.left); }

  /** Foul points this side was given. */
  given(who: Alliance): number { return this.soft ? 0 : this.calls.filter((c) => c.who === other(who)).reduce((n, c) => n + (c.level === 'minor' ? season.fouls.minor : c.level === 'major' ? season.fouls.major : 0), 0); }

  /** NECTAR this side may send in now. 11.4.6, G426. */
  unlocked(who: Alliance): number {
    const stock = this.stock(who);
    if (this.rules !== 'official') return stock;
    if (this.phase === 'driver' && this.left <= allNectarAtSecondsLeft) return stock;
    return Math.max(0, Math.min(stock, this.a.hives[who].tips * nectarPerTip - this.sent[who]));
  }
  stock(who: Alliance): number { return this.a.balls.filter((b) => b.at === 'stock' && b.kind === nectarOf(who)).length; }

  /** A person sends one in. `anyway` does it even when that is a foul. */
  send(who: Alliance, anyway = false): Sent {
    if (!this.stock(who)) return 'none';
    const locked = !this.unlocked(who), room = this.a.roomToSend(who);
    if (!anyway && (locked || !room)) return locked ? 'locked' : 'blocked';
    if (locked) this.call('G426', 'minor', who, -1);
    else if (!room) this.call('G427', 'minor', who, -1);
    this.sent[who]++;
    this.a.send(who);
    return 'sent';
  }

  private call(rule: RuleId, level: Level, who: Alliance, by: number): void { if (!this.off) this.calls.push({ t: this.a.timeS, rule, level, who, by }); }
  /** A warning the first time, and a yellow card after that. */
  private warn(rule: RuleId, r: Robot): void { this.call(rule, this.calls.some((c) => c.rule === rule && c.by === r.n) ? 'card' : 'warning', r.who, r.n); }

  /** After every tick of a match. */
  watch(phase: Phase, left: number, dt: number): void {
    const { a } = this;
    // 10.5 F: LEAVE and AUTO PARK are judged as AUTO ends. 10.5 B: a TIP that finishes before TELEOP starts is an AUTO one.
    if (this.phase === 'auto' && phase !== 'auto') this.judged = autoOf(a);
    if (phase === 'driver' && this.judged && !this.auto) this.auto = this.autoNow();
    this.phase = phase;
    this.left = left;
    if (this.rules !== 'official') return;
    for (const e of a.events) {
      const r = e.by === undefined ? null : a.robots[e.by]!, b = e.ball === undefined ? null : a.balls[e.ball]!;
      if (e.kind === 'flower' && b && b.kind !== 'pollen' && r && !this.flowersOpen) this.call('G410', 'major', r.who, r.n);
      if (e.kind === 'pickup' && r && b?.spilled) { b.spilled = false; this.warn('G409', r); }
      if (e.kind === 'pickup' && r && phase === 'auto' && this.theirSide(r, e.at.x)) this.spoiled(r);
      if (e.kind === 'fell' && r) { const by = this.lastHit.get(r.n); if (by && a.timeS - by.t < 1.5) this.warn('G420', a.robots[by.n]!); }
      if (e.kind === 'bump' && r) {
        if (e.into === 'robot') {
          const o = a.robots[e.other!]!;
          if (o.who !== r.who) {
            const [fast, slow] = Math.hypot(r.drive.v.forward, r.drive.v.right) >= Math.hypot(o.drive.v.forward, o.drive.v.right) ? [r, o] : [o, r];
            this.lastHit.set(slow.n, { n: fast.n, t: a.timeS });
          }
        } else if ((e.into === 'hive' || e.into === 'flower') && (e.force ?? 0) >= RAM) {
          const rule = e.into === 'hive' ? 'G417' : 'G418', before = this.calls.filter((c) => c.rule === rule && c.by === r.n);
          // One crash is one call, however often it bounces.
          if (!before.length || a.timeS - before.at(-1)!.t > 2) this.call(rule, before.length >= 2 ? 'major' : 'warning', r.who, r.n);
        }
      }
    }
    for (const r of a.robots) {
      if (r.held.some((b) => b.kind === nectarOf(other(r.who))) && !this.once.has(`G408 ${r.n}`)) { this.once.add(`G408 ${r.n}`); this.warn('G408', r); }
      if (phase === 'auto') for (const o of a.robots) if (o.who !== r.who && gapBetween(r, o) < 0.01 && this.theirSide(r, (r.x + o.x) / 2)) this.spoiled(r);
      this.tooMany(r, dt);
    }
    this.watchPins(dt);
  }
  private readonly lastHit = new Map<number, { n: number; t: number }>();
  /** A little over the line is not held against anybody. */
  private theirSide(r: Robot, x: number): boolean { return r.who === 'red' ? x > 0.12 : x < -0.12; }
  /** G402 is one foul in a whole match. */
  private spoiled(r: Robot): void { if (!this.calls.some((c) => c.rule === 'G402' && c.who === r.who)) this.call('G402', 'major', r.who, r.n); }

  /** Four inside, and pushing another along for three seconds. */
  private tooMany(r: Robot, dt: number): void {
    const [fx, fz] = ahead(r.heading), pushing = this.a.has(r) >= season.pieces.maxHeldByRobot && r.vx * fx + r.vz * fz > 0.15 && this.a.balls.some((b) => {
      const dx = b.p.x - r.x, dz = b.p.z - r.z, f = dx * fx + dz * fz;
      return b.at === 'free' && b.p.y < 0.12 && f > 0 && f < r.build.half + b.radius + 0.03 && Math.abs(-dx * fz + dz * fx) < r.build.pickHalf;
    });
    const s = pushing ? (this.extra.get(r.n) ?? 0) + dt : 0;
    this.extra.set(r.n, s);
    if (s > 3) { this.extra.set(r.n, -7); this.warn('G407', r); }
  }

  /** G421. A count goes on until the robots are 2 ft apart, or one is 2 ft from where it began, for 3 seconds. */
  private watchPins(dt: number): void {
    const { a } = this, two = PIN.apartCm / 100;
    for (const p of a.robots) for (const o of a.robots) {
      if (p.who === o.who) continue;
      let pin = this.pins.find((x) => x.by === p.n && x.on === o.n);
      const holding = pins(a, p, o);
      if (!pin) { if (!holding) continue; pin = { by: p.n, on: o.n, held: 0, count: 0, away: 0, fouls: 0, from: [{ x: p.x, z: p.z }, { x: o.x, z: o.z }] }; this.pins.push(pin); }
      if (pin.count === 0) {
        pin.held = holding ? pin.held + dt : 0;
        if (!holding) { this.pins = this.pins.filter((x) => x !== pin); continue; }
        if (pin.held >= PIN_STARTS) pin.count = pin.held;
        continue;
      }
      const apart = gapBetween(p, o) >= two || [p, o].some((r, i) => Math.hypot(r.x - pin.from[i]!.x, r.z - pin.from[i]!.z) >= two);
      pin.away = apart ? pin.away + dt : 0;
      if (pin.away > PIN.endsAfterSeconds || pins(a, o, p)) { this.pins = this.pins.filter((x) => x !== pin); continue; }
      if (apart) continue;
      pin.count += dt;
      if (pin.count > PIN.seconds * (pin.fouls + 1)) { pin.fouls++; this.call('G421', 'major', p.who, p.n); }
    }
  }
  /** Which robot this one is holding, while there is a count on it. */
  pinned(n: number): number | null { return this.pins.find((p) => p.by === n && p.count > 0)?.on ?? null; }
  /** Seconds until this robot's next PIN foul, or null when it is not pinning anybody. */
  pinLeft(n: number): number | null {
    const mine = this.pins.filter((p) => p.by === n && p.count > 0 && p.away === 0).map((p) => PIN.seconds * (p.fouls + 1) - p.count);
    return mine.length ? Math.max(0, Math.min(...mine)) : null;
  }

  autoNow(): Record<Alliance, AutoPoints> {
    const now = autoOf(this.a), was = this.judged;
    if (!was) return now;
    const side = (who: Alliance): AutoPoints => ({ ...was[who], tips: now[who].tips, total: was[who].leave + was[who].park + now[who].tips * season.points.auto.hiveTip });
    return { red: side('red'), blue: side('blue') };
  }
}

/** The space between two square robots, or 0 when they touch. */
export function gapBetween(a: Robot, b: Robot): number {
  let most = 0;
  for (const h of [a.heading, b.heading]) for (const turn of [0, Math.PI / 2]) {
    const x = Math.sin(h + turn), z = Math.cos(h + turn), mid = Math.abs((b.x - a.x) * x + (b.z - a.z) * z);
    const reach = (r: Robot) => { const d = r.heading - h - turn; return r.build.half * (Math.abs(Math.cos(d)) + Math.abs(Math.sin(d))); };
    most = Math.max(most, mid - reach(a) - reach(b));
  }
  return Math.max(0, most - 0.002);
}

/** p holds o in place: they touch, o has something solid behind it, is trying to move and cannot. */
function pins(a: Physics, p: Robot, o: Robot): boolean {
  if (gapBetween(p, o) > 0.015 || Math.hypot(o.vx, o.vz) > 0.12 || !o.trying) return false;
  const d = Math.hypot(o.x - p.x, o.z - p.z) || 1, dx = (o.x - p.x) / d, dz = (o.z - p.z) / d;
  return backed(a, o, dx, dz) && !backed(a, p, -dx, -dz);
}
/** Something solid is close behind this robot in this direction. */
function backed(a: Physics, r: Robot, dx: number, dz: number): boolean {
  const reach = cornerReach(r) + 0.03, to = INNER;
  if ((dx > 0.5 && r.x + reach > to) || (dx < -0.5 && r.x - reach < -to) || (dz > 0.5 && r.z + reach > to) || (dz < -0.5 && r.z - reach < -to)) return true;
  const x = r.x + dx * reach, z = r.z + dz * reach;
  if (Math.abs(x) < HIVE.foot.x + 0.04 && Math.abs(z) < HIVE.foot.halfZ + 0.04) return true;
  return FLOWERS.some((f) => Math.hypot(f.x - x, f.z - z) < 0.11);
}
/** True when everything on the field has stopped. 10.5 A, C, D and E wait for this. */
export function atRest(a: Physics): boolean {
  return a.robots.every((r) => Math.hypot(r.vx, r.vz) < 0.03 && Math.abs(r.turning) < 0.05) && [a.hives.red, a.hives.blue].every((h) => Math.abs(h.omega) < 0.03 && !h.moving)
    && a.balls.every((b) => b.at !== 'free' || (b.outS === 0 && (!b.awake || Math.hypot(b.v.x, b.v.y, b.v.z) < 0.03)));
}
