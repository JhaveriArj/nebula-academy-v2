import { drive, REST, Showdown, solid, TICK, wrap, type Ball, type BallAt, type Bot, type Ev, type Hands, type Hive, type Phase, type Why } from '../sim/showdown/game';
import { FEEL_IDS, FIELD, FIGHTERS, POWERS, SIDES, type FeelId, type FighterId, type Power, type Side } from '../sim/showdown/rules';
import { emptyGamepad, type GamepadState } from '../sim/simulation';
import { PadLine } from './host';
import { AUTO_IDS, DRIVE_IDS, type Pick, type Play } from './talk';
import { In, Out, packPads, PADS_EACH, tidyPad, type Pads } from './wire';

/* Showdown with an online friend. The browser that made the code runs the match and is red. The other one shows what it
   is told, a little late, and moves its own robot at once.

   The server passes on only messages it knows, so Showdown is said in words that were there before it: its kind is
   'arcade', a robot is one of the four driving presets, and the feel is one of the five auto presets. */

export const pickFor = (who: FighterId, feel: FeelId, was: Pick): Pick => ({ ...was, drive: DRIVE_IDS[FIGHTERS.indexOf(who)]!, auto: AUTO_IDS[FEEL_IDS.indexOf(feel)]! });
export const fighterOf = (p: Pick): FighterId => FIGHTERS[DRIVE_IDS.indexOf(p.drive)] ?? 'fast';
export const feelOf = (p: Pick): FeelId => FEEL_IDS[AUTO_IDS.indexOf(p.auto)] ?? 'C';
export const gameOf = (p: Play): Showdown => new Showdown({ feel: feelOf(p.host), red: fighterOf(p.host), blue: fighterOf(p.guest), seed: p.seed });

const padOf = (h: Hands): GamepadState => tidyPad({ ...emptyGamepad(), left_stick_x: h.x, left_stick_y: h.z, a: h.launch, b: h.boost, x: h.power });
const handsOf = (p: GamepadState): Hands => ({ x: p.left_stick_x, z: p.left_stick_y, launch: p.a, boost: p.b, power: p.x });

/* ---------------------------------------------------------------- one moment, as bytes */
/** The second byte. A browser with another version of these rules reads nothing. */
const VERSION = 201, TAG = 1, M = 1e4, V = 2000;
const PHASES: readonly Phase[] = ['ready', 'play', 'after', 'replay', 'done'], ATS: readonly BallAt[] = ['off', 'floor', 'held', 'fly', 'cell'], WHYS: readonly Why[] = ['side', 'far', 'empty', 'tipping'], WHO: readonly (Side | null)[] = [null, 'red', 'blue'], HAS: readonly (Power | null)[] = [null, ...POWERS];
type Kind = 's' | 'b' | 'n' | 'p' | 'w' | 'x' | 'f';
/** What each event carries: a side, yes or no, a count, a power-up, a reason, a place, a part of 1. */
const EVENTS: readonly [Ev['k'], Record<string, Kind>][] = [
  ['count', { n: 'n' }], ['go', {}], ['overtime', {}], ['last', { side: 's' }], ['pick', { side: 's', ball: 'n', gold: 'b' }], ['steal', { side: 's', n: 'n' }], ['boost', { side: 's' }], ['wind', { side: 's' }],
  ['fire', { side: 's', perfect: 'b', mega: 'b', gold: 'b' }], ['perfect', { side: 's' }], ['cant', { side: 's', why: 'w' }], ['in', { side: 's', perfect: 'b', mega: 'b' }], ['miss', { side: 's', x: 'x', y: 'x', z: 'x' }],
  ['blocked', { side: 's', x: 'x', y: 'x', z: 'x' }], ['hit', { by: 's', side: 's', x: 'x', z: 'x', force: 'f', balls: 'n' }], ['clash', { x: 'x', z: 'x' }], ['wall', { side: 's', x: 'x', z: 'x' }], ['guard', { side: 's', x: 'x', z: 'x' }],
  ['thud', { x: 'x', z: 'x', force: 'f' }], ['bump', { side: 's', out: 'b' }], ['tipping', { side: 's' }], ['tip', { side: 's', n: 'n', comeback: 'b' }], ['soon', { x: 'x', z: 'x' }], ['power', { power: 'p', x: 'x', z: 'x' }],
  ['took', { side: 's', power: 'p' }], ['use', { side: 's', power: 'p' }], ['gold', { x: 'x', z: 'x' }], ['drop', { x: 'x', z: 'x' }], ['round', { side: 's', gold: 'b', comeback: 'b' }], ['replay', {}], ['match', { side: 's' }],
];
const KEEP = 24;

type Body = Omit<Bot, 'side' | 'f' | 'slam' | 'gap'>;
export interface Moment {
  n: number; tick: number; /** The last of the guest's controls that has been used, or -1. */ ack: number; held: boolean;
  phase: Phase; overtime: boolean; round: number; wins: Record<Side, number>; roundWinner: Side | null; winner: Side | null; clock: number; t: number;
  soon: Showdown['soon']; waiting: Showdown['waiting']; bots: Record<Side, Body>; hives: Record<Side, Hive>;
  balls: Pick2[]; events: { count: number; last: Ev[] };
}
type Pick2 = { at: BallAt; gold: boolean; mega: boolean; glow: boolean; side: Side; x: number; y: number; z: number };

export function packMoment(g: Showdown, n: number, tick: number, ack: number, held: boolean, events: { count: number; last: readonly Ev[] }): ArrayBuffer {
  const o = new Out(), yes = (...b: boolean[]) => b.reduce((s, v, i) => s | (v ? 1 << i : 0), 0);
  o.u8(TAG); o.u8(VERSION); o.u8(n); o.u16(tick); o.u16(ack + 1);
  o.u8(PHASES.indexOf(g.phase)); o.u8(yes(g.overtime, held, !!g.soon, !!g.waiting)); o.u8(g.round); o.u8(g.wins.red); o.u8(g.wins.blue); o.u8(WHO.indexOf(g.roundWinner)); o.u8(WHO.indexOf(g.winner)); o.u16(g.clock * 100); o.u16(g.t * 1000);
  if (g.soon) { o.u16(g.soon.at * 100); o.i16(g.soon.z * M); o.u8(HAS.indexOf(g.soon.power)); o.u8(g.soon.gold ? 1 : 0); }
  if (g.waiting) { o.i16(g.waiting.z * M); o.u8(HAS.indexOf(g.waiting.power)); }
  for (const s of SIDES) {
    const b = g.bots[s], h = g.hives[s];
    o.i16(b.x * M); o.i16(b.z * M); o.i16(b.vx * V); o.i16(b.vz * V); o.i16(wrap(b.heading) * M); o.u8(b.energy * 100); o.u8(b.dash * 250); o.u8(b.wind * 250); o.i8(b.dx * 100); o.i8(b.dz * 100);
    o.u8(b.stun * 100); o.u8(b.spin * 100); o.u8(b.safe * 80); o.u8(b.frozen * 100); o.u16((Math.min(b.aim, 60) + 1) * 1000); o.u8(b.volley); o.u8(b.magnet * 30); o.u8(b.shield * 30); o.u8(HAS.indexOf(b.power));
    o.u8(yes(b.perfect, b.mega, b.was.launch, b.was.boost, b.was.power)); o.u8(b.held.length); for (const i of b.held) o.u8(i);
    o.u8(h.up > 0 ? 1 : 0); o.u8(h.load); o.u8(h.tips); o.u8((h.tipping + 1) * 100); o.u8(h.bump * 80); o.i8(h.lean * 100); o.u8(h.shake * 200);
  }
  o.u8(g.balls.length);
  for (const b of g.balls) {
    o.u8(ATS.indexOf(b.at) | (b.gold ? 8 : 0) | (b.mega ? 16 : 0) | (b.glow ? 32 : 0) | (b.shot?.side === 'blue' ? 64 : 0));
    if (b.at === 'floor' || b.at === 'fly') { o.i16(b.x * M); o.i16(b.y * M); o.i16(b.z * M); }
  }
  const last = events.last.slice(-KEEP);
  o.u16(events.count); o.u8(last.length);
  for (const e of last) {
    const i = EVENTS.findIndex(([k]) => k === e.k), all = e as unknown as Record<string, never>;
    o.u8(i);
    for (const [name, kind] of Object.entries(EVENTS[i]![1])) { const v = all[name]!; if (kind === 'x') o.i16(v * M); else o.u8(kind === 's' ? SIDES.indexOf(v) : kind === 'b' ? (v ? 1 : 0) : kind === 'n' ? v : kind === 'p' ? HAS.indexOf(v) : kind === 'w' ? WHYS.indexOf(v) : v * 200); }
  }
  return o.done();
}

/** Reads one moment, or says it is not one. Everything in it comes from a short list or has a limit. */
export function readMoment(raw: ArrayBuffer): Moment | null {
  try {
    const i = new In(raw), bit = (b: number, n: number) => (b & (1 << n)) !== 0;
    if (i.u8() !== TAG || i.u8() !== VERSION) return null;
    const n = i.u8(), tick = i.u16(), ack = i.u16() - 1, phase = i.of(PHASES), f = i.u8(), round = i.upTo(3), red = i.upTo(2), blue = i.upTo(2), roundWinner = i.of(WHO), winner = i.of(WHO), clock = i.u16() / 100, t = i.u16() / 1000;
    const soon = bit(f, 2) ? { at: i.u16() / 100, x: 0, z: i.i16() / M, power: i.of(HAS) ?? 'mega', gold: i.upTo(1) === 1 } : null, waiting = bit(f, 3) ? { x: 0, z: i.i16() / M, power: i.of(HAS) ?? 'mega' } : null;
    const both = SIDES.map((side) => {
      const x = i.i16() / M, z = i.i16() / M, vx = i.i16() / V, vz = i.i16() / V, heading = i.i16() / M, energy = i.u8() / 100, dash = i.u8() / 250, wind = i.u8() / 250, dx = i.i8() / 100, dz = i.i8() / 100, stun = i.u8() / 100, spin = i.u8() / 100, safe = i.u8() / 80, frozen = i.u8() / 100, aim = i.u16() / 1000 - 1, volley = i.upTo(8), magnet = i.u8() / 30, shield = i.u8() / 30, power = i.of(HAS), b = i.u8(), held = Array.from({ length: i.upTo(8) }, () => i.upTo(63));
      const up = i.upTo(1) ? 1 as const : -1 as const, load = i.u8(), tips = i.upTo(3), tipping = i.u8() / 100 - 1, bump = i.u8() / 80, lean = i.i8() / 100, shake = i.u8() / 200;
      return { bot: { x, z, vx, vz, heading, energy, dash, wind, dx, dz, stun, spin, safe, frozen, aim: aim < -0.0005 ? -1 : aim, volley, magnet, shield, power, perfect: bit(b, 0), mega: bit(b, 1), was: { launch: bit(b, 2), boost: bit(b, 3), power: bit(b, 4) }, held }, hive: { side, up, load, tips, tipping: tipping < -0.005 ? -1 : tipping, bump, lean, shake } };
    });
    const balls = Array.from({ length: i.upTo(64) }, (): Pick2 => { const b = i.u8(), at = ATS[b & 7]; if (!at) throw new RangeError('at'); const there = at === 'floor' || at === 'fly'; return { at, gold: bit(b, 3), mega: bit(b, 4), glow: bit(b, 5), side: bit(b, 6) ? 'blue' : 'red', x: there ? i.i16() / M : 0, y: there ? i.i16() / M : -1, z: there ? i.i16() / M : 0 }; });
    if (both.some((b) => b.bot.held.some((k) => k >= balls.length))) return null;
    const count = i.u16(), last = Array.from({ length: i.upTo(KEEP) }, () => {
      const [k, has] = i.of(EVENTS), e: Record<string, unknown> = { k };
      for (const [name, kind] of Object.entries(has)) e[name] = kind === 'x' ? i.i16() / M : kind === 's' ? i.of(SIDES) : kind === 'b' ? i.upTo(1) === 1 : kind === 'n' ? i.u8() : kind === 'p' ? i.of(POWERS_AT) : kind === 'w' ? i.of(WHYS) : Math.min(1, i.u8() / 200);
      return e as unknown as Ev;
    });
    return i.end ? { n, tick, ack, held: bit(f, 1), phase, overtime: bit(f, 0), round, wins: { red, blue }, roundWinner, winner, clock, t, soon, waiting, bots: { red: both[0]!.bot, blue: both[1]!.bot }, hives: { red: both[0]!.hive, blue: both[1]!.hive }, balls, events: { count, last } } : null;
  } catch { return null; }
}
const POWERS_AT: readonly Power[] = ['mega', ...POWERS];

/* ---------------------------------------------------------------- showing what was told */
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
/** Puts the time between two moments into a game that is never played, only looked at. */
export function putInto(g: Showdown, a: Moment, b: Moment, k: number): void {
  // What cannot be half way changes when its event is told.
  const now = k >= 0.75 ? b : a, { phase, overtime, round, wins, roundWinner, winner, soon, waiting } = now;
  Object.assign(g, { phase, overtime, round, wins: { ...wins }, roundWinner, winner, soon, waiting });
  const same = a.round === b.round && a.overtime === b.overtime;
  g.clock = same ? lerp(a.clock, b.clock, k) : now.clock; g.t = now.t; g.ticks = Math.round(lerp(a.tick, b.tick, k));
  for (const s of SIDES) {
    const p = a.bots[s], q = b.bots[s], far = !same || Math.hypot(p.x - q.x, p.z - q.z) > 0.8, h = a.hives[s], j = b.hives[s];
    Object.assign(g.bots[s], now.bots[s], far ? {} : { x: lerp(p.x, q.x, k), z: lerp(p.z, q.z, k), vx: lerp(p.vx, q.vx, k), vz: lerp(p.vz, q.vz, k), heading: p.heading + wrap(q.heading - p.heading) * k });
    Object.assign(g.hives[s], now.hives[s], { lean: lerp(h.lean, j.lean, k) });
  }
  b.balls.forEach((q, n) => {
    const p = a.balls[n], o = g.balls[n];
    if (!o) return;
    const as = now.balls[n] ?? q, near = p && (p.at === 'floor' || p.at === 'fly') && (q.at === 'floor' || q.at === 'fly') && Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z) < 0.9;
    const to = near ? { x: lerp(p.x, q.x, k), y: lerp(p.y, q.y, k), z: lerp(p.z, q.z, k) } : { x: as.x, y: as.y, z: as.z };
    Object.assign(o, { at: as.at, gold: as.gold, mega: as.mega, glow: as.glow, ...to, shot: as.at === 'cell' || as.at === 'fly' ? { side: as.side, good: true, left: 0 } : null } satisfies Partial<Ball>);
  });
}

/** Shows the last few seconds once more. */
export class Again {
  private at: number;
  constructor(readonly game: Showdown, private readonly seen: readonly Moment[]) { this.at = seen[0]?.tick ?? 0; if (seen[0]) putInto(game, seen[0], seen[0], 1); }
  /** One sixtieth of a second on. False when it has all been shown. */
  step(): boolean {
    this.at++;
    const i = this.seen.findIndex((m) => m.tick >= this.at), b = this.seen[i], a = this.seen[i - 1];
    this.game.events = [];
    if (!b || !a) return !!b;
    putInto(this.game, a, b, (this.at - a.tick) / Math.max(1, b.tick - a.tick));
    if (b.tick - this.at < 1) this.game.events = fresh(a, b);
    return true;
  }
}
/** What happened between two moments. */
function fresh(a: Moment | null, b: Moment): Ev[] { const more = a ? (b.events.count - a.events.count + 65536) % 65536 : 0; return more ? b.events.last.slice(-Math.min(more, KEEP)) : []; }
const LAST_S = 2.7;

/* ---------------------------------------------------------------- the two ends */
export interface End {
  readonly side: Side; readonly game: Showdown;
  step(mine: Hands): void;
  again(): Again;
  /** For the session: whether the match says it is standing still, and for how long nothing has come. */
  readonly told: { held: boolean; quiet: number } | null;
  frame(held: boolean, at: number): void;
}

/** The browser that runs the match. */
export class HostEnd implements End {
  readonly side = 'red';
  readonly line = new PadLine();
  readonly told = null;
  readonly game: Showdown;
  private events: Ev[] = [];
  private count = 0;
  private tick = 0;
  private sentAt = -1e9;
  private seen: Moment[] = [];
  constructor(private readonly play: Play, private readonly send: (b: ArrayBuffer) => void) { this.game = gameOf(play); }
  heard(p: Pads): void { if (p.n === this.play.n) this.line.add(p); }
  step(mine: Hands): void {
    this.game.step(handsOf(padOf(mine)), handsOf(this.line.next()));
    this.tick++;
    this.events.push(...this.game.events); this.count = (this.count + this.game.events.length) % 65536;
    this.events = this.events.slice(-KEEP);
    if (this.tick % 2 === 0) this.tell(false);
  }
  private tell(held: boolean): void {
    const b = packMoment(this.game, this.play.n, this.tick, this.line.last, held, { count: this.count, last: this.events });
    this.send(b);
    this.sentAt = performance.now();
    if (held || this.game.phase === 'replay') return;
    const m = readMoment(b)!;
    this.seen = [...this.seen.filter((x) => x.tick > m.tick - LAST_S * 60), m];
  }
  /** A match that stands still, or is over, is still told now and then. */
  frame(held: boolean, at: number): void { if (at - this.sentAt > (held ? 120 : 250)) this.tell(held); }
  again(): Again { return new Again(gameOf(this.play), this.seen); }
}

/** The friend's browser. */
export class GuestEnd implements End {
  readonly side = 'blue';
  readonly game: Showdown;
  private moments: Moment[] = [];
  private seen: Moment[] = [];
  private ahead: { t: number; by: number }[] = [];
  /** The match's time that is on the screen, in ticks. */
  private at = -1;
  private shown: Moment | null = null;
  private heardAt: number;
  private held = false;
  private tick = -1;
  private readonly pads: GamepadState[] = [];
  /** This player's robot as it is here and now, and what is left to melt away. */
  private readonly me: Bot;
  private off = { x: 0, z: 0, heading: 0 };
  private fresh: Moment | null = null;
  /** For tests: how far each correction moved this player's robot. */
  readonly moved: number[] = [];

  constructor(private readonly play: Play, private readonly send: (b: ArrayBuffer) => void, private readonly now: () => number = () => performance.now()) { this.game = gameOf(play); this.me = { ...this.game.bots.blue, held: [...this.game.bots.blue.held] }; this.heardAt = now(); }
  get told(): { held: boolean; quiet: number } { return { held: this.held, quiet: this.now() - this.heardAt }; }
  heard(raw: ArrayBuffer): void {
    const m = readMoment(raw), now = this.now();
    if (!m || m.n !== this.play.n) return;
    this.heardAt = now; this.held = m.held;
    if (m.held) { this.ahead = []; if (this.moments.length) return; }
    const last = this.moments.at(-1);
    if (last && m.tick <= last.tick) return;
    this.moments.push(m); this.fresh = m;
    if (this.moments.length > 60) this.moments.shift();
    if (m.phase !== 'replay') this.seen = [...this.seen.filter((x) => x.tick > m.tick - LAST_S * 60), m];
    const t = now / 1000;
    this.ahead = [...this.ahead.filter((x) => x.t > t - 2), { t, by: m.tick / 60 - t }];
  }
  step(mine: Hands): void {
    const { game, me } = this, events: Ev[] = [], pad = padOf(mine), hands = handsOf(pad);
    this.tick++;
    this.pads.push(pad); if (this.pads.length > 60) this.pads.shift();
    if (this.tick % 2 === 1) this.send(packPads({ n: this.play.n, last: this.tick, pads: this.pads.slice(-PADS_EACH) }));
    /* What everything else looks like, a little late, so there is a next moment to move toward. */
    const newest = this.moments.at(-1);
    if (!newest) { game.events = []; return; }
    if (this.ahead.length) {
      const by = this.ahead.map((x) => x.by), most = Math.max(...by), late = Math.max(0.05, Math.min(0.3, most - Math.min(...by) + 0.035)), want = (this.now() / 1000 + most - late) * 60, gap = want - this.at;
      this.at = this.at < 0 || Math.abs(gap) > 45 ? want : this.at + 1 + Math.max(-0.5, Math.min(0.5, gap * 0.08));
    } else this.at += 1;
    this.at = Math.min(this.at, newest.tick);
    const i = Math.max(0, this.moments.findIndex((m) => m.tick >= this.at)), b = this.moments[i]!, a = this.moments[i - 1] ?? b;
    for (const m of this.moments.slice(0, i)) if (!this.shown || m.tick > this.shown.tick) { events.push(...fresh(this.shown, m)); this.shown = m; }
    if (b.tick <= this.at + 0.5 && (!this.shown || b.tick > this.shown.tick)) { events.push(...fresh(this.shown, b)); this.shown = b; }
    if (i > 1) this.moments.splice(0, i - 1);
    putInto(game, a, b, a === b ? 1 : (this.at - a.tick) / (b.tick - a.tick));
    /* My own robot, from the newest word on it and everything I have pressed since. */
    const live = newest.phase === 'play' || newest.phase === 'after';
    let said: 'boost' | 'wind' | null = live ? this.move(me, hands, newest) : null;
    if (this.fresh) {
      const x = me.x + this.off.x, z = me.z + this.off.z, heading = me.heading + this.off.heading, was = { x: me.x, z: me.z };
      this.fresh = null;
      Object.assign(me, newest.bots.blue, { held: [...newest.bots.blue.held], was: { ...newest.bots.blue.was } });
      const since = Math.max(0, Math.min(this.tick - newest.ack, this.pads.length, 40));
      if (live) for (const p of this.pads.slice(this.pads.length - since)) this.move(me, handsOf(p), newest);
      const far = Math.hypot(was.x - me.x, was.z - me.z);
      this.moved.push(far); if (this.moved.length > 600) this.moved.shift();
      // The picture stays where it was, and what is left of the mistake melts away.
      this.off = !live ? { x: 0, z: 0, heading: 0 } : { x: x - me.x, z: z - me.z, heading: wrap(heading - me.heading) };
    }
    // Quickly, but never more than 3.5 cm in one step. A hit that I hear of late can be a meter off, and must not look like a jump.
    const melt = Math.max(Math.exp(-TICK / 0.09), 1 - 0.035 / Math.max(0.035, Math.hypot(this.off.x, this.off.z)));
    this.off = { x: this.off.x * melt, z: this.off.z * melt, heading: this.off.heading * melt };
    if (live) Object.assign(game.bots.blue, { x: me.x + this.off.x, z: me.z + this.off.z, vx: me.vx, vz: me.vz, heading: wrap(me.heading + this.off.heading), aim: me.aim, energy: me.energy, dash: me.dash, wind: me.wind });
    if (game.phase !== 'play') said = null;
    // My own boost is heard when I press it, and not again when the match says so.
    game.events = [...events.filter((e) => !((e.k === 'boost' || e.k === 'wind') && e.side === 'blue')), ...(said ? [{ k: said, side: 'blue' as const }] : [])];
  }
  /** One sixtieth of a second of my own robot, by the same rules as the match. */
  private move(b: Bot, h: Hands, m: Moment): 'boost' | 'wind' | null {
    const { feel } = this.game;
    for (const k of ['stun', 'spin', 'safe', 'frozen'] as const) b[k] = Math.max(0, b[k] - TICK);
    const able = b.stun <= 0 && b.spin <= 0;
    if (!able || b.dash > 0 || b.wind > 0) b.aim = -1;
    else if (h.launch && b.held.length) b.aim = b.aim >= 0 ? b.aim + TICK : 0; else b.aim = -1;
    const up = m.hives.blue.up, said = drive(b, m.phase === 'play' ? h : REST, feel, TICK, b.aim >= 0 || b.volley > 0 ? Math.atan2(-(FIELD.hiveX - b.x), -(up * FIELD.mouth.out - b.z)) : null);
    solid(b, FIELD.robot, feel.wall * (b.dash > 0 ? 1 : 0.4));
    b.was = { launch: h.launch, boost: h.boost, power: h.power };
    const o = m.bots.red, dx = b.x - o.x, dz = b.z - o.z, d = Math.hypot(dx, dz) || 1, need = FIELD.robot * 2;
    // Their robot is shown late and can land on mine, so this pushes a little at a time.
    if (d < need && b.dash <= 0) { const by = Math.min(0.025, (need - d) * 0.5); b.x += (dx / d) * by; b.z += (dz / d) * by; }
    return said;
  }
  frame(): void { /* It speaks in every second step. */ }
  again(): Again { return new Again(gameOf(this.play), this.seen); }
}
