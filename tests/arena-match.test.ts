import { beforeAll, describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { Arena, INNER, loadPhysics } from '../src/sim/arena/world';
import { emptyGamepad } from '../src/sim/simulation';
import { createGame, readTape, type Game } from '../src/sim/arena/game';
import { MAKES } from '../src/sim/arena/builds';
import { makePerson, makeRival, SKILLS } from '../src/sim/arena/rival';
import { atRest } from '../src/sim/arena/rules';
import { Round, setupFor, type Picks, type RoundId } from '../src/sim/arena/rounds';

let R: Awaited<ReturnType<typeof loadPhysics>>;
beforeAll(async () => { R = await loadPhysics(); });
const java = (n: string) => readFileSync(new URL(`../content/arena/${n}.java`, import.meta.url), 'utf8');
const picks: Picks = { make: 'quick', make2: 'steady', level: 'hard' };

const newGame = (over = () => undefined as void): Game => {
  const game = createGame(R, { event: () => undefined, count: () => undefined, phase: () => undefined, over, broke: () => undefined });
  game.setAuto(java('presets/auto'));
  game.run(java('driver'));
  return game;
};
const look = (game: Game): string => { const s = game.arena.show(); return createHash('sha256').update(JSON.stringify([s.robots, s.hives, [...s.balls], game.arena.score()])).digest('hex').slice(0, 16); };
/** A made-up driver who does the same thing every time. `ms` is how long each screen frame takes. */
function drive(game: Game, seconds: number, ms = 20): void {
  for (let i = 0; i < (seconds * 1000) / ms; i++) {
    const t = Math.floor((i * ms) / 100) / 10;
    game.advance(ms, { ...emptyGamepad(), left_stick_y: Math.sin(t * 0.9) * -0.9, left_stick_x: Math.sin(t * 0.37), right_stick_x: Math.sin(t * 0.53) * 0.7, right_trigger: t % 7 > 4 ? 1 : 0 });
    if (i === Math.round(48_000 / ms)) game.send('red', true);
  }
}

describe('the same start gives the same match', () => {
  it.each(['full', 'match', 'free'] as RoundId[])('%s, twice with the same seed, and not with another', (id) => {
    const run = (seed: number) => { const g = newGame(); g.begin(id, picks, undefined, seed); drive(g, id === 'full' ? 60 : 20); const out = look(g); g.free(); return out; };
    const one = run(4);
    expect(run(4)).toBe(one);
    expect(run(5)).not.toBe(one);
  });
  it.each(['full', 'battle', 'battle2'] as RoundId[])('a saved match plays again to the same result, after a trip through a file: %s', (id) => {
    const g = newGame();
    g.begin(id, { ...picks, partner: 'flowers' }, undefined, 12);
    drive(g, 65);
    const tape = readTape(JSON.parse(JSON.stringify(g.tape())))!, first = look(g);
    g.free();
    let ended = 0;
    const again = newGame(() => { ended++; });
    again.play(tape);
    expect(again.playing).toBe(true);
    // The hands on the controls do nothing while it plays.
    for (let i = 0; i < 5000 && !ended; i++) again.advance(16, { ...emptyGamepad(), left_stick_y: 1 });
    expect(ended).toBe(1);
    expect(look(again)).toBe(first);
    const s = again.arena.score();
    expect({ red: s.red.total, blue: s.blue.total }).toEqual(tape.result);
    again.free();
  });
  it('a file that is not a match is turned away', () => {
    const g = newGame(); g.begin('match', picks); drive(g, 5);
    const good = JSON.parse(JSON.stringify(g.tape())) as Record<string, unknown>;
    g.free();
    expect(readTape(good)).not.toBeNull();
    for (const bad of [null, 5, 'x', [], {}, { ...good, version: 2 }, { ...good, id: 'nope' }, { ...good, pads: [[0, null]] }, { ...good, ticks: 1e9 }, { ...good, code: 7 }, { ...good, picks: { make: 'tank' } }]) expect(readTape(bad)).toBeNull();
    // A control that does not exist, or is out of range, is dropped.
    expect(readTape({ ...good, pads: [[0, { left_stick_y: 9, nope: 1, a: true }]] })!.pads).toEqual([[0, { a: true }]]);
  });
});

/* Four computer robots play whole official matches with no screen. All 500 are ARENA_MATCHES=500; ARENA_FROM picks where to start. */
describe('whole matches', () => {
  const N = Number(process.env.ARENA_MATCHES ?? 3), FROM = Number(process.env.ARENA_FROM ?? 1);
  const still = [0, 1, 2, 3].map(() => ({ power: 0, coast: false, steady: true }));
  function play(seed: number): { wrong: string[]; print: string } {
    const level = (['easy', 'medium', 'hard'] as const)[seed % 3]!, skill = SKILLS[level], wrong: string[] = [];
    const s = setupFor('full', { make: MAKES[Math.floor(seed / 3) % 3]!, make2: 'quick', level, seed, partner: (['own', 'collect', 'flowers'] as const)[(seed >> 1) % 3]! });
    const a = new Arena(R, { ...s, seed, people: [...s.people ?? [], makePerson('red', skill, seed + 5000)] }), round = new Round('full');
    a.me.mind = makeRival(skill, seed * 10 + 9);
    const stuck = a.robots.map(() => 0), rest = a.robots.map((r) => ({ x: r.x, z: r.z, s: 0 }));
    let settle = 0;
    for (let i = 0; i < 9000; i++) {
      a.tick(still, { intake: 0, feeder: 0, flywheel: 0 });
      round.after(a, 0.02, true);
      a.robots.forEach((r, n) => {
        stuck[n] = r.trying && Math.hypot(r.vx, r.vz) < 0.03 && Math.abs(r.turning) < 0.1 ? stuck[n]! + 0.02 : 0;
        if (stuck[n]! > 5) { wrong.push(`match ${seed}: robot ${n} stuck at ${r.x.toFixed(2)}, ${r.z.toFixed(2)}`); stuck[n] = -999; }
        if (!(Math.abs(r.x) < INNER && Math.abs(r.z) < INNER)) { wrong.push(`match ${seed}: robot ${n} out of the field`); r.x = 0; }
        // A robot with balls to launch does not stand in one place, unless somebody holds it there.
        const was = rest[n]!;
        if (round.phase !== 'driver' || a.has(r) < 3 || Math.hypot(r.x - was.x, r.z - was.z) > 0.12) rest[n] = { x: r.x, z: r.z, s: 0 };
        else if ((was.s += 0.02) > 25) { wrong.push(`match ${seed}: robot ${n} idle with ${a.has(r)} balls at ${r.x.toFixed(2)}, ${r.z.toFixed(2)}`); was.s = -999; }
        if (a.has(r) > 4) wrong.push(`match ${seed}: robot ${n} has ${a.has(r)} balls`);
      });
      if (!round.over) continue;
      a.halted = true;
      settle += 0.02;
      if ((settle > 1 && atRest(a)) || settle > 10) break;
    }
    if (settle > 10) wrong.push(`match ${seed}: never came to rest`);
    const kinds = a.balls.map((b) => b.kind), n = (k: string) => kinds.filter((o) => o === k).length;
    if (a.balls.length !== 56 || n('pollen') !== 40 || n('nectarRed') !== 8 || n('nectarBlue') !== 8) wrong.push(`match ${seed}: ${a.balls.length} balls`);
    for (const b of a.balls) if (b.at === 'free' && !(b.p.y > 0 && b.p.y < 1.6 && Math.abs(b.p.x) < INNER + 0.06 && Math.abs(b.p.z) < INNER + 0.06)) wrong.push(`match ${seed}: a ball at ${JSON.stringify(b.p)}`);
    const score = a.score();
    for (const p of [score.red, score.blue]) {
      const parts = [p.tipPoints, p.cell, p.garden, p.park, p.nectar, p.flower, p.fouls, p.auto.total];
      if (parts.some((x) => !Number.isInteger(x) || x < 0) || parts.reduce((x, y) => x + y, 0) !== p.total || p.park > 10 || p.auto.leave > 6 || p.auto.park > 10 || p.nectar > 20 || p.cell > 112) wrong.push(`match ${seed}: impossible score ${JSON.stringify(p)}`);
    }
    const print = JSON.stringify([score, a.balls.map((b) => b.p), a.referee.calls]);
    a.free();
    return { wrong, print };
  }
  it(`${N} matches: no ball lost, no robot stuck, no impossible score, and the same twice`, async () => {
    const wrong: string[] = [];
    for (let seed = FROM; seed < FROM + N; seed++) {
      // A breath between matches, so the test runner does not think it has hung.
      await new Promise((r) => setTimeout(r));
      const one = play(seed);
      wrong.push(...one.wrong);
      if (play(seed).print !== one.print) wrong.push(`match ${seed}: different the second time`);
    }
    expect(wrong).toEqual([]);
  }, 60_000 + N * 40_000);
});
