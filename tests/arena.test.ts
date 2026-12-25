import fixes from '../content/arena/fixes.json';
import words from '../content/arena/arena.json';
import { readArena } from '../src/progress/arenaStore';
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import season from '../content/season/biobuzz.json';
import { startDriving, type DriveSession } from '../src/runtime/java/interpreter';
import { HIVE } from '../src/sim/arena/hive';
import type { R } from '../src/sim/arena/hive';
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
  it.each(season.hiveTest.rows)('$nectar NECTAR and $pollen POLLEN: tips $tips', ({ nectar, pollen, tips }) => {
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
      b.body.setTranslation({ x, y: HIVE.pivotY + y * c - z * s, z: y * s + z * c }, true);
      wait(0.8);
    }
    wait(3);
    expect(hive.tips > 0).toBe(tips);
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
      const arena = new Arena(R, { rival: true, loose: [[0, 1.2], [-1.2, 0], [1.2, 0.2], [-0.4, 0.9]] });
      arena.rival = makeRival(SKILLS.hard);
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
      arena.rival = null;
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

describe('arena words and saving', () => {
  it('every line note is about a line that is in the program', () => {
    for (const { match } of words.lines) expect(DRIVER, match).toContain(match);
  });
  it('a damaged save still opens', () => {
    expect(readArena({ camera: 7, muted: 'yes', code: 5, best: { gates: 'x', match: 40 } })).toMatchObject({ camera: 'chase', muted: false, code: null, best: { match: 40 } });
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
