import fixes from '../content/arena/fixes.json';
import words from '../content/arena/arena.json';
import { readArena } from '../src/progress/arenaStore';
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import season from '../content/season/biobuzz.json';
import { startDriving, type DriveSession } from '../src/runtime/java/interpreter';
import { HIVE } from '../src/sim/arena/hive';
import type { R } from '../src/sim/arena/hive';
import { MAKES } from '../src/sim/arena/builds';
import { CUP, DRILLS, isDrill, isTimed, Round, RUSH_S, rushBonus, setupFor, type RoundId } from '../src/sim/arena/rounds';
import { makeRival, SKILLS } from '../src/sim/arena/rival';
import { Arena, INNER, loadPhysics, NECTAR_R, type Setup } from '../src/sim/arena/world';
import { emptyGamepad, Simulation, type GamepadState } from '../src/sim/simulation';

const DRIVER = readFileSync(new URL('../content/arena/driver.java', import.meta.url), 'utf8');
let R: R;
beforeAll(async () => { R = await loadPhysics(); });

function start(setup: Setup = {}): { arena: Arena; sim: Simulation; run(seconds: number, pad?: Partial<GamepadState>, each?: () => void): void } {
  const arena = new Arena(R, setup);
  const sim = new Simulation({ robot: 'club', plant: arena });
  const session = startDriving(DRIVER, { sim, maxSimMs: Number.MAX_SAFE_INTEGER, maxSteps: 200_000 }) as DriveSession;
  if (!('step' in session)) throw new Error(JSON.stringify((session as { diagnostics: unknown }).diagnostics));
  return {
    arena, sim,
    run(seconds, pad = {}, each) {
      Object.assign(sim.gamepad1, emptyGamepad(), pad);
      const until = sim.timeMs + seconds * 1000;
      while (sim.timeMs < until) { if (!session.step()) throw new Error(JSON.stringify(session.finish().thrown)); each?.(); }
    },
  };
}

describe('the HIVE tips by weight alone', () => {
  // Section 12.3 of the Event Field Setup Guide. Real balls land in it, and the last one is tossed or set in gently.
  it.each(season.hiveTest.rows)('12.3: $nectar NECTAR and $pollen POLLEN, the last one $last: tips $tips', ({ nectar, pollen, last, tips }) => {
    // The same row with a little more or less to the side and a little faster or slower must not come out different.
    for (const [aside, faster] of [[0, 0], [0.05, 0.25], [-0.05, -0.25], [0.06, -0.3], [-0.06, 0.3]] as const) {
    const arena = new Arena(R, { bare: true, preload: 0 });
    const hive = arena.hives.red;
    const free = arena.balls.filter((b) => b.kind === 'pollen');
    const mine = arena.balls.filter((b) => b.kind === 'nectarRed');
    const still = [0, 1, 2, 3].map(() => ({ power: 0, coast: false, steady: true }));
    const wait = (s: number) => { for (let i = 0; i < s * 50; i++) arena.tick(still, { intake: 0, feeder: 0, flywheel: 0 }); };
    for (const b of mine.slice(nectar)) b.body.setTranslation({ x: 1.5, y: NECTAR_R, z: 1 }, true);
    wait(1);
    // Set in gently, one at a time, low in the CELL.
    for (const [i, b] of free.slice(0, pollen).entries()) {
      const c = Math.cos(hive.phi), s = Math.sin(hive.phi);
      const y = 0.1, z = hive.way * (HIVE.back + 0.09), x = HIVE.pivotX.red + ((i % 4) - 1.5) * 0.1;
      b.at = 'free'; b.awake = true;
      b.body.setEnabled(true);
      if (last === 'tossed' && i === pollen - 1) {
        // From an arm's length outside the opening, at about the speed of an easy underarm throw.
        const m = hive.middle(), way = { y: -Math.sin(HIVE.tilt), z: -hive.way * Math.cos(HIVE.tilt) };
        b.body.setTranslation({ x: m.x + aside, y: m.y - way.y * 0.4, z: m.z - way.z * 0.4 }, true);
        b.body.setLinvel({ x: 0, y: way.y * (2.5 + faster) + 0.6, z: way.z * (2.5 + faster) }, true);
      } else b.body.setTranslation({ x, y: HIVE.pivotY + y * c - z * s, z: y * s + z * c }, true);
      wait(0.8);
    }
    wait(3);
    expect(hive.tips > 0, `${aside} m aside, ${faster} m/s faster`).toBe(tips);
    arena.free();
    }
  });
});

describe('driving', () => {
  it('launches four balls into the HIVE from where it starts', () => {
    const { arena, run } = start({ bare: true });
    const seen: string[] = [];
    run(5, { right_trigger: 1 }, () => seen.push(...arena.events.filter((e) => e.kind === 'in' || e.kind === 'miss').map((e) => e.kind + (e.why ?? ''))));
    expect(seen).toEqual(['in', 'in', 'in', 'in']);
  });
});

/* Drives with no sense at all, into everything. The full thousand is ARENA_DRIVES=1000. */
describe('the programs to fix', () => {
  const tips = (file: string, pad: Partial<GamepadState>): number => {
    const { begin } = fixes.fixes[Number(file.at(-1)) - 1]!;
    const arena = new Arena(R, { start: { ...begin, heading: 0 } }), sim = new Simulation({ robot: 'club', plant: arena });
    const session = startDriving(readFileSync(new URL(`../content/arena/fix/${file}.java`, import.meta.url), 'utf8'), { sim, maxSimMs: Number.MAX_SAFE_INTEGER, maxSteps: 200_000 }) as DriveSession;
    Object.assign(sim.gamepad1, pad);
    while (sim.timeMs < 7000) session.step();
    return arena.score().red.tips;
  };
  it('the launcher ones miss in the arena, and tip the HIVE once they are fixed', () => {
    expect([tips('start-3', { a: true }), tips('solution-3', { a: true }), tips('start-4', { a: true }), tips('solution-4', { a: true })]).toEqual([0, 1, 0, 1]);
  });
});

describe('random driving', () => {
  const N = Number(process.env.ARENA_DRIVES ?? 24);
  it(`${N} drives: nothing sticks, falls through or goes missing`, () => {
    let seed = 5;
    const next = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
    const ask = (f: number, s: number, t: number) => [f + s + t, f - s - t, f - s + t, f + s - t].map((p) => ({ power: Math.max(-1, Math.min(1, p)), coast: false, steady: true }));
    const wrong: string[] = [];
    for (let n = 0; n < N; n++) {
      const arena = new Arena(R, { make: MAKES[n % 3]!, others: [{ who: 'blue', make: MAKES[(n + 1) % 3]!, start: { x: 0.95, z: -1.45, heading: Math.PI }, mind: makeRival(SKILLS.hard, n + 1) }], loose: [[0, 1.2], [-1.2, 0], [1.2, 0.2], [-0.4, 0.9]] });
      const total = arena.balls.length;
      let push = ask(0, 0, 0), feeder = 0, intake = 1;
      const check = () => {
        for (const r of arena.robots) if (!(Math.abs(r.x) < INNER - 0.2 && Math.abs(r.z) < INNER - 0.2)) wrong.push(`drive ${n}: a robot at ${r.x}, ${r.z}`);
        for (const b of arena.balls) if (!(b.p.y > -0.12 && Math.abs(b.p.x) < 12 && Math.abs(b.p.z) < 12)) wrong.push(`drive ${n}: a ball at ${JSON.stringify(b.p)}`);
      };
      for (let i = 0; i < 400; i++) {
        if (i % 18 === 0) { push = ask(next() * 2 - 1, next() * 2 - 1, (next() * 2 - 1) * 0.7); feeder = next() > 0.6 ? 1 : 0; intake = next() > 0.15 ? 1 : -1; }
        arena.tick(push, { intake, feeder, flywheel: 1500 + next() * 1300 });
        check();
        if (wrong.length) break;
      }
      // Wherever it ended up, it can drive away.
      arena.robots[1]!.mind = null;
      let far = 0;
      for (const [f, s] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const { x, z } = arena.me;
        for (let i = 0; i < 40; i++) { arena.tick(ask(f, s, 0), { intake: 0, feeder: 0, flywheel: 0 }); far = Math.max(far, Math.hypot(arena.me.x - x, arena.me.z - z)); }
      }
      if (far < 0.3) wrong.push(`drive ${n}: stuck at ${arena.me.x.toFixed(2)}, ${arena.me.z.toFixed(2)}`);
      // Every ball ends up inside the walls, in a CELL, in a FLOWER or in a robot.
      for (let i = 0; i < 150; i++) arena.tick(ask(0, 0, 0), { intake: 0, feeder: 0, flywheel: 0 });
      const placed = arena.balls.filter((b) => b.at !== 'free' || (Math.abs(b.p.x) < INNER + 0.06 && Math.abs(b.p.z) < INNER + 0.06 && b.p.y > 0.02)).length;
      if (placed !== total) wrong.push(`drive ${n}: ${total - placed} balls out of place`);
      arena.free();
    }
    expect(wrong).toEqual([]);
  }, 1_200_000);
});

describe('robots', () => {
  const push = (f: number, t = 0) => [f + t, f - t, f + t, f - t].map((p) => ({ power: p, coast: false, steady: true }));
  const off = { intake: 0, feeder: 0, flywheel: 0 };
  it('they drive differently: the quick one is fastest and the steady one is slowest', () => {
    const top = (['quick', 'steady', 'turret'] as const).map((make) => { const a = new Arena(R, { make, bare: true, preload: 0, start: { x: -1.2, z: 1.4, heading: 0 } }); let v = 0; for (let i = 0; i < 70; i++) { a.tick(push(1), off); v = Math.max(v, Math.hypot(a.me.vx, a.me.vz)); } a.free(); return v; });
    const [quick, steady, turret] = top as [number, number, number];
    expect(quick).toBeGreaterThan(turret + 0.1);
    expect(turret).toBeGreaterThan(steady + 0.2);
  });
  it('the autonomous Java tips the HIVE on every robot', () => {
    const text = readFileSync(new URL('../content/arena/presets/auto.java', import.meta.url), 'utf8');
    for (const make of MAKES) {
      const arena = new Arena(R, setupFor('full', { make, make2: 'quick', level: 'easy' }));
      arena.robots.forEach((r) => { r.mind = null; });
      const sim = new Simulation({ robot: 'club', plant: arena });
      const session = startDriving(text, { sim, maxSimMs: Number.MAX_SAFE_INTEGER, maxSteps: 200_000 }) as DriveSession;
      let going = true;
      for (let i = 0; i < 1500 && going; i++) going = session.step();
      arena.referee.watch('auto', 0, 0.02); arena.referee.watch('gap', 8, 0.02); arena.referee.watch('driver', 120, 0.02);
      expect(arena.score().red.auto, make).toMatchObject({ leave: 3, tips: 1 });
      expect(arena.score().red.tipPoints, make).toBe(0);
      expect(arena.score().red.total, make).toBeGreaterThanOrEqual(23);
      arena.free();
    }
  });
  it('help holds a throw that would miss, and lets it go when it is off', () => {
    const launches = (careful: boolean) => {
      const a = new Arena(R, { bare: true, preload: 4, start: { x: -0.32, z: 0.5, heading: 0 } });
      a.me.careful = careful;
      for (let i = 0; i < 250; i++) a.tick(push(0), { intake: 0, feeder: 1, flywheel: 2000 });
      const out = { n: a.me.launches, held: a.me.holding };
      a.free();
      return out;
    };
    expect(launches(true)).toEqual({ n: 0, held: true });
    expect(launches(false).n).toBe(4);
  });
  it('the same Java tips the HIVE for a second player on the blue side', () => {
    const a = new Arena(R, setupFor('versus', { make: 'quick', make2: 'quick', level: 'easy' }));
    const sim = new Simulation({ robot: 'club', plant: a.seat(1) });
    const session = startDriving(DRIVER, { sim, maxSimMs: Number.MAX_SAFE_INTEGER, maxSteps: 200_000 }) as DriveSession;
    Object.assign(sim.gamepad1, { left_stick_y: -0.5 });
    for (let i = 0; i < 400; i++) { if (i === 15) Object.assign(sim.gamepad1, { left_stick_y: 0, right_trigger: 1 }); session.step(); a.tick(push(0), off); }
    expect(a.score().blue.tips).toBe(1);
    expect(a.score().red.tips).toBe(0);
    a.free();
  });
  it('nobody moves between the two parts of a match', () => {
    const a = new Arena(R, setupFor('full', { make: 'quick', make2: 'quick', level: 'hard' }));
    a.halted = true;
    const from = a.robots.map((r) => [r.x, r.z]);
    for (let i = 0; i < 100; i++) a.tick(push(1), off);
    a.robots.forEach((r, i) => expect(Math.hypot(r.x - from[i]![0]!, r.z - from[i]![1]!)).toBeLessThan(0.05));
    a.free();
  });
});

describe('rounds', () => {
  const picks = { make: 'quick', make2: 'steady', level: 'easy' } as const;
  it('every round in the menu can be set out, and every drill has three times that get longer', () => {
    for (const id of [...words.modes, ...words.drills].map((r) => r.id as RoundId)) { const a = new Arena(R, setupFor(id, picks)); new Round(id).marks(a); a.free(); }
    expect(words.drills.map((d) => d.id)).toEqual([...DRILLS]);
    // The FLOWER endgame lasts a set time and counts points, so there a bigger number is the better one.
    for (const { id, medals: m } of words.drills) expect(isTimed(id as RoundId) ? m.gold > m.silver && m.silver > m.bronze : m.gold < m.silver && m.silver < m.bronze, id).toBe(true);
  });
  it('a full match is 30 seconds, then 8, then 2 minutes', () => {
    const a = new Arena(R, setupFor('full', picks)), r = new Round('full'), seen: string[] = [];
    for (let s = 0; !r.over; s++) { if (seen.at(-1)?.split(' ')[0] !== r.phase) seen.push(`${r.phase} ${s}`); r.after(a, 1, false); }
    expect([...seen, r.clock]).toEqual(['auto 0', 'gap 30', 'driver 38', 158]);
    a.free();
  });
  it('Auto only is 30 seconds with nobody else on the field, and the Java we give scores', () => {
    const a = new Arena(R, setupFor('auto', picks)), r = new Round('auto');
    expect(a.robots).toHaveLength(1);
    for (let s = 0; s < 29; s++) r.after(a, 1, false);
    expect([r.phase, r.over]).toEqual(['auto', false]);
    r.after(a, 1, false);
    expect(r.over).toBe(true);
    a.free();
  });
  it('a TIP rush waits for you, ends by itself, and every TIP adds time but never more than the last', () => {
    const a = new Arena(R, setupFor('rush', picks)), r = new Round('rush');
    r.after(a, 5, false);
    expect(r.left).toBe(RUSH_S);
    r.after(a, 10, true);
    expect(r.left).toBe(RUSH_S - 10);
    a.hives.red.tips = 1; r.after(a, 1, false);
    expect(r.left).toBe(RUSH_S - 11 + rushBonus(1));
    const adds = Array.from({ length: 12 }, (_, i) => rushBonus(i + 1) - rushBonus(i));
    expect(adds.every((n, i) => n > 0 && (i === 0 || n <= adds[i - 1]!))).toBe(true);
    for (let s = 0; s < 200; s++) r.after(a, 1, false);
    expect(r.over).toBe(true);
    a.free();
  });
  it('the Cup gets harder', () => {
    // The Cup left the menu when events came in. Old saved matches still play, so its levels stay.
    expect(CUP).toEqual(['easy', 'medium', 'hard']);
  });
  it('the coach has a line and a real drill for every kind of miss', () => {
    for (const why of [...Object.keys(words.misses), 'none', 'good']) expect(isDrill((words.coach as Record<string, { drill: RoundId }>)[why]!.drill), why).toBe(true);
  });
});

describe('parking', () => {
  it('the last 10 seconds point at a place that really counts as parked', () => {
    for (const make of MAKES) {
      const a = new Arena(R, setupFor('match', { make, make2: 'steady', level: 'easy' })), r = new Round('match');
      r.clock = 109; expect(r.marks(a).ring).toBeNull();
      r.clock = 111; const ring = r.marks(a).ring!;
      expect(ring.on).toBe(false);
      a.me.x = ring.x; a.me.z = ring.z;
      expect(r.marks(a).ring!.on).toBe(true);
      expect(a.score().red.park).toBeGreaterThan(0);
      a.free();
    }
  });
});

describe('arena words and saving', () => {
  it('every line note is about a line that is in the program', () => {
    for (const { match } of words.lines) expect(DRIVER, match).toContain(match);
    const file = (name: string) => readFileSync(new URL(`../content/arena/${name}.java`, import.meta.url), 'utf8');
    for (const { match } of words.turretLines) expect(file('driver-turret'), match).toContain(match);
    for (const { match } of words.autoLines) expect(file('presets/auto'), match).toContain(match);
  });
  it('a damaged save still opens', () => {
    expect(readArena({ camera: 7, muted: 'yes', code: 5, best: { gates: 'x', match: 40 } })).toMatchObject({ camera: 'chase', muted: false, code: null, best: { match: 40 } });
    expect(readArena({ cup: 9, cups: -1, half: 'yes' })).toMatchObject({ cup: 0, cups: 0, half: false });
    expect(readArena(null).best).toEqual({});
  });
  it('a robot pushed hard into a wall still turns and slides', () => {
    const arena = new Arena(R, { bare: true, preload: 0, start: { x: 0, z: 1.5, heading: Math.PI } });
    const ask = (f: number, s: number, t: number) => [f + s + t, f - s - t, f - s + t, f + s - t].map((p) => ({ power: Math.max(-1, Math.min(1, p)), coast: false, steady: true }));
    const go = (f: number, s: number, t: number, n: number) => { for (let i = 0; i < n; i++) arena.tick(ask(f, s, t), { intake: 0, feeder: 0, flywheel: 0 }); };
    go(1, 0, 0, 40);
    const x = arena.me.x;
    go(1, 1, 0, 50);
    expect(Math.abs(arena.me.x - x)).toBeGreaterThan(0.6);
    const before = arena.me.heading;
    go(1, 0, 0.55, 30);
    expect(Math.abs(Math.sin((arena.me.heading - before) / 2))).toBeGreaterThan(0.2);
    arena.free();
  });
});

describe('the first drive', () => {
  /** Holds one key until the step is done and a while after, as a beginner does, then lets go. */
  it.each(MAKES)('one held key finishes each step and never goes past it: %s', (make) => {
    const { arena, run, sim } = start(setupFor('first', { make, make2: 'quick', level: 'easy' })), round = new Round('first');
    const at: { x: number; z: number }[] = [];
    for (const [step, key] of ([{ left_stick_y: -1 }, { right_stick_x: 1 }, { left_stick_y: -1 }, { left_stick_y: -1 }] as Partial<GamepadState>[]).entries()) {
      const from = sim.timeMs;
      let done = 0;
      while (sim.timeMs - from < 9000 && (!done || sim.timeMs - done < 1500)) {
        run(0.02, round.ease({ ...emptyGamepad(), ...key }), () => round.after(arena, 0.02, true));
        if (!done && round.passed > step) done = sim.timeMs;
      }
      expect(round.passed, `step ${step}`).toBe(step + 1);
      at.push({ x: arena.me.x, z: arena.me.z });
      round.ease(emptyGamepad());
      run(0.3, {}, () => round.after(arena, 0.02, true));
    }
    // Still inside the ring after the first step, and near the launch spot after the last.
    expect(Math.hypot(at[0]!.x + 1.25, at[0]!.z - 0.95)).toBeLessThan(0.3);
    expect(Math.hypot(at[3]!.x + 0.324, at[3]!.z - 1.32)).toBeLessThan(0.35);
    // The last step is at full speed, and holding launch ends the drive.
    expect(round.ease({ ...emptyGamepad(), left_stick_y: -1 }).left_stick_y).toBe(-1);
    for (let i = 0; i < 1000 && !round.over; i++) run(0.02, { right_trigger: 1 }, () => round.after(arena, 0.02, true));
    expect(round.over).toBe(true);
    arena.free();
  });
});
