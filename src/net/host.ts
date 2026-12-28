import type { Game } from '../sim/arena/game';
import type { BattleEvent } from '../sim/arena/battle';
import type { ArenaEvent } from '../sim/arena/world';
import { emptyGamepad, type GamepadState } from '../sim/simulation';
import { packShot, type Pads, type Shot } from './wire';

/* The browser that runs the match. The match is the same one two people play at one computer: only the second
   player's controls come from the network. Twenty-five times a second it sends what everything looks like. */

const EVERY = 2;
/** Controls this many ticks old are too old to go on with, so the friend's robot lets go of everything. */
const STALE = 25;

/** The friend's controls, one for each fiftieth of a second, in the order they were pressed. */
export class PadLine {
  /** The last tick that has been used. */
  last = -1;
  private readonly waiting = new Map<number, GamepadState>();
  private newest = -1;
  private now = emptyGamepad();
  private starved = 0;
  /** The fewest that were waiting lately. More than a few is delay for nothing. */
  private least = 99;
  private seen = 0;

  add(p: Pads): void {
    p.pads.forEach((pad, i) => { const tick = p.last - (p.pads.length - 1 - i); if (tick > this.last && tick < this.last + 500 && !this.waiting.has(tick)) this.waiting.set(tick, pad); });
    if (p.last < this.last + 500) this.newest = Math.max(this.newest, p.last);
  }
  next(): GamepadState {
    const have = this.newest - this.last;
    this.least = Math.min(this.least, have);
    if (++this.seen >= 50) { if (this.least > 4) this.step(); this.least = 99; this.seen = 0; }
    if (this.newest <= this.last) { if (++this.starved > STALE) this.now = emptyGamepad(); return this.now; }
    this.starved = 0;
    this.step();
    return this.now;
  }
  private step(): void {
    for (let t = this.last + 1; t <= this.newest; t++) { const pad = this.waiting.get(t); if (!pad) continue; this.now = pad; this.last = t; break; }
    for (const t of this.waiting.keys()) if (t <= this.last) this.waiting.delete(t);
  }
}

export class HostSide {
  readonly line = new PadLine();
  private tick = 0;
  private due = false;
  private sentAt = -1e9;
  private final: ArrayBuffer | null = null;
  private count = 0;
  private events: ArenaEvent[] = [];

  constructor(private readonly n: number, private readonly send: (b: ArrayBuffer) => void) {}

  heard(p: Pads): void { if (p.n === this.n) this.line.add(p); }
  /** The friend's controls for this tick. Nobody drives in the autonomous part, so those are not used up then. */
  pad(g: Game): GamepadState { return g.round.phase === 'driver' && !g.round.over ? this.line.next() : emptyGamepad(); }

  after(g: Game): void {
    this.tick++;
    for (const e of g.arena.events) if (e.kind !== 'hit' || (e.force ?? 0) > 0.35) { this.events.push(e); this.count++; }
    if (this.events.length > 24) this.events = this.events.slice(-24);
    if (this.tick % EVERY === 0) this.due = true;
  }
  /** Every picture. A match that stands still is sent now and then too, so the friend knows that it does. */
  frame(g: Game, at: number, held: boolean): void {
    if (!this.due && at - this.sentAt < (this.final ? 250 : 80)) return;
    this.due = false; this.sentAt = at;
    this.send(this.final ?? packShot(this.shot(g, held, false)));
  }
  /** The score is final. From now on only this is sent, so both screens show the same one. */
  finish(g: Game): void { this.final = packShot(this.shot(g, false, true)); this.sentAt = -1e9; }

  shot(g: Game, held: boolean, done: boolean): Shot {
    const { arena: a, round: r } = g, { battle: b } = a, now = a.show();
    const hive = (w: 'red' | 'blue') => ({ phi: a.hives[w].phi, far: a.hives[w].raised === 'far', tips: a.hives[w].tips, moving: a.hives[w].moving });
    const robot = (n: 0 | 1): Shot['robots'][0] => { const o = a.robots[n]!, s = now.robots[n]!; return { x: o.x, y: s.y, z: o.z, heading: o.heading, q: o.q, vx: o.vx, vz: o.vz, turning: o.turning, flywheel: o.flywheel, intake: o.intake, arm: o.arm, turret: o.turret, stun: o.perk.stun, atWall: o.atWall }; };
    return {
      n: this.n % 256, tick: this.tick, ack: this.line.last, ready: g.ready, clock: r.clock, over: r.over, done, held, halted: a.halted,
      hives: { red: hive('red'), blue: hive('blue') }, robots: [robot(0), robot(1)],
      balls: a.balls.map((o, i) => { const claw = a.robots.findIndex((x) => x.claw === o); return { at: claw >= 0 ? 'claw' as const : o.at, in: claw >= 0 ? claw * 8 : Math.max(0, now.inside[i]!), flying: !!o.shot, x: o.p.x, y: o.p.y, z: o.p.z }; }),
      score: a.score(), sent: { ...a.referee.sent }, calls: { count: a.referee.calls.length, last: a.referee.calls.slice(-8) }, events: { count: this.count, last: this.events },
      battle: b && { clock: b.clock, red: b.red, blue: b.blue, waiting: b.waiting && { power: b.waiting.power, x: b.waiting.x, z: b.waiting.z }, events: { count: b.all.length, last: b.all.slice(-6) as BattleEvent[] } },
    };
  }
}
