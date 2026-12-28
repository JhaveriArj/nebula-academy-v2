import type { Alliance } from '../biobuzz';
import type { Make } from './builds';
import { ahead, INNER, type Ball, type Robot } from './physics';
import type { Arena } from './world';

/* Battle: one against one, for fun. These are our own rules, not FTC rules. It runs on the same physics,
   balls and HIVES, and only changes what a hit does, what is worth points, and what waits in the middle. */

export type Power = 'speed' | 'shield' | 'magnet' | 'mega';
export const POWERS: readonly Power[] = ['speed', 'shield', 'magnet', 'mega'];

export const BATTLE = {
  lengthS: 90, wins: 2,
  ball: 2, tip: 10,
  /** The last seconds count double. */
  lastS: 20,
  /** A power-up comes this often, and lasts this long. A mega launch lasts for this many balls, each worth this many times as much. */
  everyS: 15, lastsS: 7, megaBalls: 4, megaTimes: 3,
  /** Behind by this many points: a power-up lasts this many times as long. */
  behind: 10, longer: 1.4,
  /** How hard a hit is, in metres a second. A hard one knocks balls out, and a very hard one stuns. */
  hard: 0.85, stun: 1.45, stunS: 2, safeS: 3,
  /** A power-up on the floor is picked up from this far away, metres from the edge of a robot. */
  reach: 0.12,
} as const;

/** The robots that may play it. */
export const FIGHTERS = ['quick', 'steady', 'turret'] as const satisfies readonly Make[];
/** Each is good at something. Changed until none of them won much more than half: see tests/battle.test.ts. */
export const TUNE: Record<(typeof FIGHTERS)[number], { /** How strong its wheels are, times. */ drive: number; /** How fast it feeds the launcher, times. */ feed: number; /** Kilograms, for hits. */ weight: number }> = {
  quick: { drive: 0.915, feed: 0.78, weight: 10 },
  steady: { drive: 1.13, feed: 1, weight: 18 },
  turret: { drive: 1.07, feed: 0.8, weight: 15 },
};

export type BattleEvent = { t: number; kind: 'power' | 'took' | 'hit' | 'stun' | 'last' | 'blocked'; at: { x: number; z: number }; /** Whose robot it is about. */ who?: Alliance; power?: Power; force?: number; balls?: number };
export interface Fighter { points: number; tips: number; balls: number; hits: number; stunned: number; took: number; power: Power | null; powerS: number; mega: number; safeS: number }
const fresh = (): Fighter => ({ points: 0, tips: 0, balls: 0, hits: 0, stunned: 0, took: 0, power: null, powerS: 0, mega: 0, safeS: 0 });

/** The two places on the middle line that both robots can reach as fast. */
export const PADS = [{ x: 0, z: 1.25 }, { x: 0, z: -1.25 }] as const;

export class Battle {
  readonly red = fresh();
  readonly blue = fresh();
  /** The power-up waiting on the floor. */
  waiting: { power: Power; x: number; z: number; since: number } | null = null;
  /** What happened in this tick, and everything since the start. */
  now: BattleEvent[] = [];
  readonly all: BattleEvent[] = [];
  clock = 0;
  private seed: number;
  private came = 0;
  private lastHit = -9;
  /** Where each robot was going over the last few ticks. A hit is judged by how fast they met. */
  private readonly before: { vx: number; vz: number }[][] = [[], []];
  /** Mega balls in the air. */
  private readonly megas = new Set<Ball>();

  constructor(private readonly a: Arena, seed: number) { this.seed = 1 + (seed * 7919) % 2147483646; for (let i = 0; i < 5; i++) this.chance(); }

  private chance(): number { return (this.seed = (this.seed * 48271) % 2147483647) / 2147483647; }
  get left(): number { return Math.max(0, BATTLE.lengthS - this.clock); }
  get double(): boolean { return this.left <= BATTLE.lastS; }
  of(r: Robot): Fighter { return this[r.who]; }

  private say(e: Omit<BattleEvent, 't'>): void { const full = { ...e, t: this.a.timeS }; this.now.push(full); this.all.push(full); }

  /** After every tick. */
  after(dt: number): void {
    const { a } = this, was = this.double;
    this.now = [];
    this.clock += dt;
    if (this.double && !was) this.say({ kind: 'last', at: { x: 0, z: 0 } });
    const times = this.double ? 2 : 1;
    for (const e of a.events) {
      const f = e.who ? this[e.who] : null;
      if (e.kind === 'launch' && f && f.mega > 0) { f.mega--; this.megas.add(a.balls[e.ball!]!); if (!f.mega) f.power = null; }
      if (e.kind === 'in' && f) {
        const b = this.megas.has(a.balls[e.ball ?? -1]!) ? a.balls[e.ball!]! : null;
        f.balls++; f.points += BATTLE.ball * times * (b ? BATTLE.megaTimes : 1);
        if (b) this.megas.delete(b);
      }
      if (e.kind === 'tip' && f) { f.tips++; f.points += BATTLE.tip * times; }
    }
    for (const b of this.megas) if (!b.shot) this.megas.delete(b);
    this.hits();
    this.powers(dt);
    for (const r of a.robots) {
      const f = this.of(r);
      r.perk.stun = Math.max(0, r.perk.stun - dt);
      f.safeS = Math.max(0, f.safeS - dt);
      if (f.power && f.power !== 'mega') { f.powerS -= dt; if (f.powerS <= 0) f.power = null; }
      r.perk.shield = f.power === 'shield' || f.safeS > 0;
      r.perk.drive = TUNE[r.make as keyof typeof TUNE].drive * (f.power === 'speed' ? 1.4 : 1);
      r.perk.feed = TUNE[r.make as keyof typeof TUNE].feed;
      r.perk.pull = f.power === 'magnet' ? 1.8 : 1;
      if (f.power === 'magnet' && r.perk.stun <= 0 && a.has(r) < 4) this.pull(r, dt);
      const past = this.before[r.n]!;
      past.push({ vx: r.vx, vz: r.vz });
      if (past.length > 5) past.shift();
    }
  }

  private hits(): void {
    const { a } = this, [r, o] = a.robots as [Robot, Robot];
    if (!a.events.some((e) => e.kind === 'bump' && e.into === 'robot') || a.timeS - this.lastHit < 0.5) return;
    const dx = o.x - r.x, dz = o.z - r.z, d = Math.hypot(dx, dz) || 1, fastest = (n: number, way: number) => Math.max(0, ...this.before[n]!.map((v) => ((v.vx * dx + v.vz * dz) / d) * way));
    const mine = fastest(r.n, 1), theirs = fastest(o.n, -1);
    if (mine + theirs < 0.35) return;
    this.lastHit = a.timeS;
    // The one that came in faster is the one that hits. A heavy robot hits harder, and is hit less hard.
    const [by, hit] = mine >= theirs ? [r, o] : [o, r], kg = (x: Robot) => TUNE[x.make as keyof typeof TUNE].weight, heavy = kg(by) / (kg(by) + kg(hit));
    const f = this.of(hit), force = (mine + theirs) * (0.5 + heavy) * (f.power === 'speed' ? 1.25 : 1), at = { x: (r.x + o.x) / 2, z: (r.z + o.z) / 2 };
    if (force < BATTLE.hard) return;
    if (hit.perk.shield) { this.say({ kind: 'blocked', at, who: hit.who, force }); return; }
    this.of(by).hits++;
    const stun = force >= BATTLE.stun, drop = Math.min(hit.held.length, (stun ? 2 : 1) * (f.power === 'magnet' ? 2 : 1));
    for (let i = 0; i < drop; i++) a.shake(hit, hit.held.at(-1)!);
    if (f.power === 'mega') { f.power = null; f.mega = 0; }
    if (stun) { hit.perk.stun = BATTLE.stunS; f.safeS = BATTLE.stunS + BATTLE.safeS; f.stunned++; }
    this.say({ kind: stun ? 'stun' : 'hit', at, who: hit.who, force, balls: drop });
  }

  private powers(dt: number): void {
    const { a } = this, due = Math.floor(this.clock / BATTLE.everyS);
    if (due > this.came && this.left > 5) {
      this.came = due;
      const pad = PADS[this.chance() < 0.5 ? 0 : 1]!, last = this.waiting?.power;
      const power = POWERS.filter((p) => p !== last)[Math.floor(this.chance() * (last ? 3 : 4))]!;
      this.waiting = { power, x: pad.x, z: pad.z, since: a.timeS };
      this.say({ kind: 'power', at: pad, power });
    }
    const w = this.waiting;
    if (!w || dt <= 0) return;
    const near = a.robots.filter((r) => r.perk.stun <= 0 && Math.hypot(r.x - w.x, r.z - w.z) < r.build.half + BATTLE.reach).sort((p, q) => Math.hypot(p.x - w.x, p.z - w.z) - Math.hypot(q.x - w.x, q.z - w.z))[0];
    if (!near) return;
    const f = this.of(near), other = this[near.who === 'red' ? 'blue' : 'red'], more = other.points - f.points >= BATTLE.behind ? BATTLE.longer : 1;
    f.power = w.power; f.powerS = BATTLE.lastsS * more; f.mega = w.power === 'mega' ? Math.round(BATTLE.megaBalls * more) : 0; f.took++;
    this.waiting = null;
    this.say({ kind: 'took', at: { x: near.x, z: near.z }, who: near.who, power: w.power });
  }

  /** A magnet draws loose balls over the floor to the front of a robot. */
  private pull(r: Robot, dt: number): void {
    const [fx, fz] = ahead(r.heading), at = { x: r.x + fx * (r.build.half + 0.02), z: r.z + fz * (r.build.half + 0.02) };
    for (const b of this.a.balls) {
      if (b.at !== 'free' || b.flower >= 0 || b.p.y > 0.12 || Math.abs(b.p.x) > INNER || Math.abs(b.p.z) > INNER || b.kind === (r.who === 'red' ? 'nectarBlue' : 'nectarRed')) continue;
      const dx = at.x - b.p.x, dz = at.z - b.p.z, d = Math.hypot(dx, dz);
      if (d > 1 || d < 0.05) continue;
      const v = b.body.linvel(), to = 1.3, k = Math.min(1, dt * 6);
      b.body.setLinvel({ x: v.x + ((dx / d) * to - v.x) * k, y: v.y, z: v.z + ((dz / d) * to - v.z) * k }, true);
    }
  }
}
