import { createGame, type Game } from '../sim/arena/game';
import { TUNE, type BattleEvent } from '../sim/arena/battle';
import { Round, type Phase } from '../sim/arena/rounds';
import type { Call } from '../sim/arena/rules';
import type { Points } from '../sim/arena/score';
import type { Alliance } from '../sim/biobuzz';
import { emptyGamepad, type GamepadState } from '../sim/simulation';
import { Arena, wrap, type ArenaEvent, type Shown } from '../sim/arena/world';
import { roundOf, turned } from './setup';
import type { Play } from './talk';
import { packPads, PADS_EACH, tidyPad, type BallShot, type RobotShot, type Shot } from './wire';

/* The other browser. It does not run the match: it shows what it is sent, a tenth of a second late, so there is always
   a next picture to move toward. Your own robot cannot wait that long, so it also drives here at once, in a small
   world of its own with the same field, the same Java and the same controls. When the match says where the robot
   really was at some moment, the difference from where this world had it then is moved in, smoothly. */

type R = Parameters<typeof createGame>[0];
type On = Parameters<typeof createGame>[1];
type Place = { x: number; z: number; heading: number; vx: number; vz: number };
const TICK = 0.02;
/** Seconds of picture kept waiting, and the most it goes up to on a rough connection. */
const LATE = { least: 0.09, most: 0.3 };
/** How fast a correction melts away, seconds. */
const MELT = 0.13;
/** But never faster than this, metres a second, so a big one is a slide and not a jump. A very big one hurries. */
const SLIDE = 1.8;

/** The field as it was told. It is never simulated. */
class Told extends Arena {
  told: Record<Alliance, Points> | null = null;
  override score(): Record<Alliance, Points> { return this.told ?? super.score(); }
}
const flip = (n: number): 0 | 1 => (n === 0 ? 1 : 0);
const lerp = (a: number, b: number, k: number): number => a + (b - a) * k;
const upright = (r: RobotShot): number => 1 - 2 * (r.q.x * r.q.x + r.q.z * r.q.z);

export interface Mirror extends Game {
  heard(s: Shot): void;
  /** Milliseconds since the match last said anything. */
  readonly quiet: number;
  readonly held: boolean;
  /** For tests: how far the last corrections moved the robot, metres. */
  readonly moved: readonly number[];
}

export function createMirror(rapier: R, on: On, play: Play, java: { drive: string; careful: boolean; slide: boolean }, send: (b: ArrayBuffer) => void, clock: () => number = () => performance.now()): Mirror {
  const id = roundOf(play), arena = new Told(rapier, turned(play)), round = new Round(id), me = arena.me, them = arena.robots[1]!;
  let shots: Shot[] = [], newest: Shot | null = null, shown: Shot | null = null, heardAt = clock();
  /** The match's time that is on the screen. */
  let at = 0, last = clock();
  /** How far the match's clock is ahead of this one, for each message of the last few seconds. */
  let samples: { t: number; ahead: number }[] = [];
  let phase: Phase = round.phase, count = 99, events = 0, fights = 0, called = 0, over = false;
  /* Your own robot's small world. */
  let own: Game | null = null, tick = -1, spare = 0, lastAck = -1, was: Place | null = null, wheels = [0, 0, 0, 0];
  const past = new Map<number, Place>(), pads: GamepadState[] = [], moved: number[] = [];
  /** What is still to melt away, and whether the robot on the screen is the one that drives here. */
  let off = { x: 0, z: 0, heading: 0 }, mine = false, drawn: Place | null = null;
  const turn = new Float32Array(arena.balls.length * 4).map((_, i) => (i % 4 === 3 ? 1 : 0)), lastBall = new Float32Array(arena.balls.length * 3);
  const theirWheels = [0, 0, 0, 0];

  const driving = (): boolean => !!newest && newest.ready === 0 && !newest.over && !newest.halted && !newest.held && phaseOf(newest) === 'driver';
  const phaseOf = (s: Shot): Phase => { const r = new Round(id); r.clock = s.clock; return r.phase; };
  const placeOf = (g: Game): Place => { const r = g.arena.me; return { x: r.x, z: r.z, heading: r.heading, vx: r.vx, vz: r.vz }; };

  function begin(s: RobotShot): void {
    own = createGame(rapier, { event() {}, count() {}, phase() {}, over() {}, broke() {} });
    own.run(java.drive); own.slide(java.slide); own.careful(java.careful);
    const small = turned(play);
    own.begin('free', { make: me.make, make2: them.make, level: 'easy', spec: me.spec }, { who: 'blue', spec: me.spec, bare: true, noFlowers: true, loose: [], stock: false, preload: 0, floor: false, start: { x: s.x, z: s.z, heading: s.heading },
      others: [{ ...small.others![0]!, floor: false, preload: 0 }] }, play.seed);
    tick = -1; lastAck = -1; past.clear(); pads.length = 0; spare = 0; was = placeOf(own);
  }
  /** Moves the small world's robot by this much, keeping how it leans and how fast it goes. */
  function shift(dx: number, dz: number, turnBy: number, vx: number, vz: number): void {
    const r = own!.arena.me, p = r.body.translation(), q = r.body.rotation(), v = r.body.linvel(), c = Math.cos(turnBy / 2), s = Math.sin(turnBy / 2);
    r.body.setTranslation({ x: p.x + dx, y: p.y, z: p.z + dz }, true);
    r.body.setRotation({ x: c * q.x + s * q.z, y: c * q.y + s * q.w, z: c * q.z - s * q.x, w: c * q.w - s * q.y }, true);
    r.body.setLinvel({ x: v.x + vx, y: v.y, z: v.z + vz }, true);
    r.x += dx; r.z += dz; r.heading = wrap(r.heading + turnBy); r.vx += vx; r.vz += vz; r.q = r.body.rotation();
    for (const o of past.values()) { o.x += dx; o.z += dz; o.heading += turnBy; o.vx += vx; o.vz += vz; }
    if (was) { was.x += dx; was.z += dz; was.heading += turnBy; }
    off.x -= dx; off.z -= dz; off.heading = wrap(off.heading - turnBy);
  }
  function correct(s: Shot): void {
    const then = past.get(s.ack), r = s.robots[1];
    if (own && own.arena.me.upright < 0.8 && upright(r) > 0.9) {
      // It fell over here and not in the match, so it starts again from how it really stands.
      const { me: o } = own.arena, { body } = o;
      body.setTranslation({ x: r.x, y: r.y, z: r.z }, true); body.setRotation(r.q, true); body.setLinvel({ x: r.vx, y: 0, z: r.vz }, true); body.setAngvel({ x: 0, y: r.turning, z: 0 }, true);
      Object.assign(o, { x: r.x, y: r.y, z: r.z, heading: r.heading, vx: r.vx, vz: r.vz, q: r.q, upright: upright(r) });
      past.clear(); was = placeOf(own); mine = false;
      return;
    }
    if (!own || !then || s.ack === lastAck) return;
    lastAck = s.ack;
    for (const t of past.keys()) if (t < s.ack) past.delete(t);
    const dx = r.x - then.x, dz = r.z - then.z, turnBy = wrap(r.heading - then.heading);
    moved.push(Math.hypot(dx, dz)); if (moved.length > 600) moved.shift();
    shift(dx, dz, turnBy, (r.vx - then.vx) * 0.5, (r.vz - then.vz) * 0.5);
  }
  function drive(pad: GamepadState): void {
    const g = own!, r = g.arena.me, o = g.arena.robots[1]!, d = shown && shown.robots[0], b = newest?.battle;
    if (d) {
      // The other robot is where the screen shows it, so what you bump into is what you see.
      o.body.setTranslation({ x: them.x, y: d.y, z: them.z }, true); o.body.setLinvel({ x: them.vx, y: 0, z: them.vz }, true);
      o.body.setRotation({ x: 0, y: Math.sin(them.heading / 2), z: 0, w: Math.cos(them.heading / 2) }, true); o.body.setAngvel({ x: 0, y: them.turning, z: 0 }, true);
    }
    if (b) { r.perk.drive = (TUNE as Record<string, { drive: number }>)[r.make]!.drive * (b.blue.power === 'speed' ? 1.4 : 1); r.perk.stun = newest!.robots[1].stun; }
    was = placeOf(g);
    g.advance(20, pad);
    tick++;
    past.set(tick, placeOf(g));
    pads.push(pad); if (pads.length > PADS_EACH) pads.shift();
    if (tick % 2 === 1) send(packPads({ n: play.n % 256, last: tick, pads }));
  }

  /** Everything that does not glide, taken over when its moment comes on the screen. */
  function take(s: Shot): void {
    shown = s;
    round.clock = s.clock; round.over = s.over; arena.halted = s.halted;
    arena.told = s.score;
    const ref = arena.referee;
    ref.phase = round.phase; ref.left = round.left; Object.assign(ref.sent, s.sent);
    const missed = Math.min(s.calls.last.length, s.calls.count - called);
    if (missed > 0) for (const c of s.calls.last.slice(-missed)) ref.calls.push({ ...c, by: c.by < 0 ? c.by : flip(c.by) } as Call);
    called = Math.max(called, s.calls.count);
    for (const w of ['red', 'blue'] as const) arena.hives[w].told(s.hives[w].phi, s.hives[w].far, s.hives[w].tips, s.hives[w].moving);
    for (const r of arena.robots) { r.held = []; r.claw = null; }
    s.balls.forEach((b, i) => {
      const ball = arena.balls[i];
      if (!ball) return;
      ball.at = b.at === 'claw' ? 'held' : b.at;
      const r = arena.robots[flip(b.in >> 3)]!;
      if (b.at === 'claw') r.claw = ball; else if (b.at === 'held') r.held[b.in & 7] = ball;
    });
    for (const r of arena.robots) r.held = r.held.filter(Boolean);
    if (s.battle && arena.battle) {
      const a = arena.battle;
      a.clock = s.battle.clock; Object.assign(a.red, s.battle.red); Object.assign(a.blue, s.battle.blue); a.waiting = s.battle.waiting && { ...s.battle.waiting, since: 0 };
      const { count: n, last: all } = s.battle.events;
      a.now = all.slice(Math.max(0, all.length - Math.max(0, n - fights))) as BattleEvent[]; a.all.push(...a.now); fights = Math.max(fights, n);
    }
    const fresh = Math.min(s.events.last.length, s.events.count - events);
    if (fresh > 0) for (const e of s.events.last.slice(-fresh)) on.event({ ...e, ...(e.by === undefined ? {} : { by: flip(e.by) }), ...(e.other === undefined ? {} : { other: flip(e.other) }) } as ArenaEvent);
    events = Math.max(events, s.events.count);
    const c = Math.ceil(s.ready);
    if (c < count) { if (count !== 99) on.count(c); count = c; }
    if (round.phase !== phase) { phase = round.phase; on.phase(phase); }
    if (s.done && !over) { over = true; on.over(); }
  }

  const robotAt = (a: RobotShot, b: RobotShot, k: number): RobotShot => ({ ...b, x: lerp(a.x, b.x, k), y: lerp(a.y, b.y, k), z: lerp(a.z, b.z, k), heading: a.heading + wrap(b.heading - a.heading) * k, arm: lerp(a.arm, b.arm, k), turret: lerp(a.turret, b.turret, k), flywheel: lerp(a.flywheel, b.flywheel, k),
    q: ((s) => { const q = { x: lerp(a.q.x * s, b.q.x, k), y: lerp(a.q.y * s, b.q.y, k), z: lerp(a.q.z * s, b.q.z, k), w: lerp(a.q.w * s, b.q.w, k) }, n = Math.hypot(q.x, q.y, q.z, q.w) || 1; return { x: q.x / n, y: q.y / n, z: q.z / n, w: q.w / n }; })(a.q.x * b.q.x + a.q.y * b.q.y + a.q.z * b.q.z + a.q.w * b.q.w < 0 ? -1 : 1) });

  function picture(dt: number): Shown {
    const a = shown!, b = shots.find((s) => s.tick > a.tick) ?? a, k = b === a ? 0 : Math.max(0, Math.min(1, (at / TICK - a.tick) / (b.tick - a.tick)));
    const host = robotAt(a.robots[0], b.robots[0], k), guest = robotAt(a.robots[1], b.robots[1], k);
    /* Your robot: from the small world while you drive, and from the match otherwise. Changing over melts too. */
    const use = !!own && driving() && upright(newest!.robots[1]) > 0.8 && own.arena.me.upright > 0.8, r = own?.arena.me;
    let to: Place = guest;
    if (use && r && was) { const j = Math.min(1, spare / TICK); to = { x: lerp(was.x, r.x, j), z: lerp(was.z, r.z, j), heading: was.heading + wrap(r.heading - was.heading) * j, vx: r.vx, vz: r.vz }; }
    if (use !== mine && drawn) off = { x: drawn.x - to.x, z: drawn.z - to.z, heading: wrap(drawn.heading - to.heading) };
    mine = use;
    const melt = Math.exp(-dt / MELT);
    const far = Math.hypot(off.x, off.z), left = far * Math.max(melt, 1 - (Math.max(SLIDE, far * 3) * dt) / (far || 1)), k2 = far ? left / far : 0;
    off.x *= k2; off.z *= k2; off.heading *= melt;
    drawn = { ...to, x: to.x + off.x, z: to.z + off.z, heading: wrap(to.heading + off.heading) };
    const c = Math.cos((drawn.heading - guest.heading) / 2), s = Math.sin((drawn.heading - guest.heading) / 2), g = use && r ? r.q : guest.q, face = use && r ? wrap(drawn.heading - r.heading) : 0, fc = use ? Math.cos(face / 2) : c, fs = use ? Math.sin(face / 2) : s;
    const you: RobotShot = { ...guest, ...drawn, q: { x: fc * g.x + fs * g.z, y: fc * g.y + fs * g.w, z: fc * g.z - fs * g.x, w: fc * g.w - fs * g.y }, ...(use && r ? { y: r.y, arm: r.arm, turret: r.turret, flywheel: r.flywheel, intake: r.intake, turning: r.turning } : {}) };
    [you, host].forEach((v, n) => { const o = arena.robots[n]!; o.x = v.x; o.y = v.y; o.z = v.z; o.heading = wrap(v.heading); o.vx = v.vx; o.vz = v.vz; o.turning = v.turning; o.q = v.q; o.arm = v.arm; o.turret = v.turret; o.flywheel = v.flywheel; o.intake = v.intake; o.perk.stun = v.stun; o.upright = upright(v); });
    if (use && r) wheels = [...r.wheelTurns];
    else spin(wheels, you, me.build.drive.wheelR, dt);
    spin(theirWheels, host, them.build.drive.wheelR, dt);

    const n = arena.balls.length, balls = new Float32Array(n * 7), inside = new Int8Array(n).fill(-1), flying = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      const p = a.balls[i], q = b.balls[i], ball = arena.balls[i]!;
      if (!p || !q) continue;
      if (p.at === 'held') { balls.set([0, -1, 0, 0, 0, 0, 1], i * 7); inside[i] = flip(p.in >> 3) * 8 + (p.in & 7); continue; }
      const v = p.at === 'claw' ? arena.clawAt(arena.robots[flip(p.in >> 3)]!) : glide(p, q, k);
      ball.p = { x: v.x, y: v.y, z: v.z }; flying[i] = p.flying ? 1 : 0;
      roll(i, v, ball.radius);
      balls.set([v.x, v.y, v.z, turn[i * 4]!, turn[i * 4 + 1]!, turn[i * 4 + 2]!, turn[i * 4 + 3]!], i * 7);
    }
    const hives = { red: lerp(a.hives.red.phi, b.hives.red.phi, k), blue: lerp(a.hives.blue.phi, b.hives.blue.phi, k) }, { battle } = arena;
    const robots = [you, host].map((v, m) => ({ x: v.x, z: v.z, heading: wrap(v.heading), wheels: m ? [...theirWheels] : wheels, flywheel: v.flywheel, intake: v.intake, held: arena.robots[m]!.held.length, turret: v.turret, y: v.y - arena.robots[m]!.build.weightUp * upright(v), q: v.q, arm: v.arm, stun: v.stun }));
    arena.timeS = at;
    return { t: at, robots, hives, balls, inside, flying, events: [], ...(battle ? { battle: { waiting: battle.waiting && { power: battle.waiting.power, x: battle.waiting.x, z: battle.waiting.z }, worn: arena.robots.map((o) => ({ power: battle.of(o).power, safe: battle.of(o).safeS > 0 })), now: battle.now } } : {}) };
  }
  /** Near enough for wheels nobody is counting: four of them on slanted rollers. */
  function spin(w: number[], r: RobotShot | Place & { turning: number }, size: number, dt: number): void {
    const fx = -Math.sin(r.heading), fz = -Math.cos(r.heading), f = r.vx * fx + r.vz * fz, s = -r.vx * fz + r.vz * fx, t = r.turning * 0.3;
    [f + s - t, f - s + t, f - s - t, f + s + t].forEach((v, i) => { w[i]! += (v * dt) / size; });
  }
  const glide = (p: BallShot, q: BallShot, k: number) => (q.at === p.at && Math.hypot(p.x - q.x, p.z - q.z) < 0.8 ? { x: lerp(p.x, q.x, k), y: lerp(p.y, q.y, k), z: lerp(p.z, q.z, k) } : p);
  /** A ball that moves is drawn rolling that way. */
  function roll(i: number, v: { x: number; y: number; z: number }, radius: number): void {
    const o = i * 3, dx = v.x - lastBall[o]!, dz = v.z - lastBall[o + 2]!, d = Math.hypot(dx, dz);
    lastBall.set([v.x, v.y, v.z], o);
    if (d < 1e-4 || d > 0.3) return;
    const h = d / radius / 2, s = Math.sin(h), x = (dz / d) * s, z = (-dx / d) * s, w = Math.cos(h), [a, b, c, e] = [turn[i * 4]!, turn[i * 4 + 1]!, turn[i * 4 + 2]!, turn[i * 4 + 3]!];
    turn.set([w * a + x * e - z * b, w * b + z * a - x * c, w * c + z * e + x * b, w * e - x * a - z * c], i * 4);
  }

  const none = () => undefined, blank = arena.show();
  return {
    arena, round, moved,
    get ready() { return shown?.ready ?? 3; }, get held() { return newest?.held ?? false; }, get quiet() { return clock() - heardAt; },
    past: [], tip: [], items: [], line: 0, playing: false, telemetry: () => [],
    begin: none, play: none, slide: none, lesson: none, stop: none, careful: none, help2: none, guard: none, aimHelp: () => own?.aimHelp(0) ?? false, run: () => null, setAuto: () => null, setSecond: () => null, setAuto2: () => null, send: () => 'locked',
    tape: () => { throw new Error('An online match is not saved.'); },
    heard(s) {
      if (s.n !== play.n % 256 || s.balls.length !== arena.balls.length) return;
      const now = clock();
      heardAt = now;
      if (newest && s.tick < newest.tick) return;
      const sample = s.tick * TICK - now / 1000;
      if (!newest || s.tick !== newest.tick) {
        samples.push({ t: now, ahead: sample });
        shots.push(s);
      } else { shots = shots.filter((o) => o.tick < s.tick); shots.push(s); if (shown && shown.tick === s.tick) take(s); }
      newest = s;
      if (!shown) { at = s.tick * TICK; take(s); }
      correct(s);
    },
    advance(_ms, pad) {
      const now = clock(), dt = Math.min(0.25, Math.max(0, (now - last) / 1000));
      last = now;
      if (!newest || !shown) return { a: blank, b: blank, k: 1 };
      // The quickest message of the last few seconds tells how far apart the two clocks are, and the slow ones how rough the way is.
      samples = samples.filter((p) => now - p.t < 2500);
      const all = samples.map((p) => p.ahead).sort((p, q) => q - p), ahead = all[0] ?? last / 1000, rough = ahead - (all[Math.floor(all.length * 0.96)] ?? ahead);
      const end = newest.tick * TICK, want = all.length ? now / 1000 + ahead - Math.min(LATE.most, LATE.least + rough) : end;
      // It runs a little faster or slower to keep its distance, and never backwards.
      at = Math.min(end, Math.abs(want - at) > 0.5 && want > at ? want : at + dt * Math.max(0.85, Math.min(1.2, 1 + (want - at) * 2)));
      for (const s of shots) if (s.tick > shown.tick && s.tick * TICK <= at + 1e-6) take(s);
      shots = shots.filter((s) => s.tick >= shown!.tick);
      if (driving()) {
        if (!own) begin(newest.robots[1]);
        spare += Math.min(0.1, dt);
        const p = tidyPad(pad);
        // A match that has gone quiet is not driven on in, because all of it would have to be taken back.
        while (spare >= TICK) { spare -= TICK; if (now - heardAt < 700) drive(p); }
      }
      const pic = picture(dt);
      return { a: pic, b: pic, k: 1 };
    },
    free() { own?.free(); own = null; arena.free(); },
  };
}
export const restPad = emptyGamepad;
