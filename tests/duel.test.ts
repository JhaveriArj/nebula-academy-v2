import { beforeAll, describe, expect, it } from 'vitest';
import { readArena } from '../src/progress/arenaStore';
import { STOCK } from '../src/sim/arena/builds';
import { createGame, readTape, type Game } from '../src/sim/arena/game';
import type { R } from '../src/sim/arena/hive';
import { setupFor } from '../src/sim/arena/rounds';
import { loadPhysics } from '../src/sim/arena/world';
import { emptyGamepad } from '../src/sim/simulation';
import { chaseShot, raisedCell, type Lens } from '../src/ui/arena/frame';
import { battleSays } from '../src/ui/arena/battleCard';
import { autoJava, driveJava, type DriveId } from '../src/ui/arena/presets';

/* 1v1: aim help that does not waste a ball, sides that can be swapped, and a HIVE that never fills half a screen. */

let R: R;
beforeAll(async () => { R = await loadPhysics(); });
const quiet = { event: () => undefined, count: () => undefined, phase: () => undefined, over: () => undefined, broke: () => undefined };
const launch = { ...emptyGamepad(), right_trigger: 1 };
function match(one: DriveId, two: DriveId, guard = true): Game {
  const g = createGame(R, quiet);
  expect(g.run(driveJava(one, STOCK.quick)) ?? g.setSecond(driveJava(two, STOCK.steady))).toBeNull();
  g.begin('battle2', { make: 'quick', make2: 'steady', level: 'easy' });
  g.guard(guard);
  for (let i = 0; i < 400 && g.ready > 0; i++) g.advance(20, emptyGamepad(), emptyGamepad());
  return g;
}
/** Sets robot n down, on the raised side of its HIVE or the other. */
function put(g: Game, n: 0 | 1, out: number): void {
  const r = g.arena.robots[n]!, z = out * g.arena.hives[r.who].way, turn = n ? Math.PI / 2 : -Math.PI / 2;
  r.body.setTranslation({ x: n ? 1.1 : -1.1, y: r.body.translation().y, z }, true);
  r.body.setRotation({ x: 0, y: Math.sin(turn / 2), z: 0, w: Math.cos(turn / 2) }, true);
}
const hold = (g: Game, seconds: number) => { for (let i = 0; i < seconds * 50; i++) g.advance(20, launch, launch); };

describe('aim help in a 1v1', () => {
  it('keeps every ball on the wrong side for both players, says why, and lets them go on the right side', () => {
    const g = match('standard', 'beginner');
    put(g, 0, -1.2); put(g, 1, -1.2); hold(g, 2.5);
    expect(g.arena.robots.map((r) => [r.launches, r.holding, g.arena.cannot(r)])).toEqual([[0, true, 'side'], [0, true, 'side']]);
    put(g, 0, 1.3); put(g, 1, 1.3); hold(g, 3);
    for (const r of g.arena.robots) expect(r.launches, r.who).toBeGreaterThan(0);
    g.free();
  });
  it('Pro launches from anywhere, beside a player who has help', () => {
    const g = match('standard', 'pro');
    put(g, 0, -1.2); put(g, 1, -1.2); hold(g, 2.5);
    expect(g.aimHelp(0)).toBe(true); expect(g.aimHelp(1)).toBe(false);
    expect(g.arena.robots[0]!.launches).toBe(0);
    expect(g.arena.robots[1]!.launches).toBeGreaterThan(0);
    g.free();
  });
  it('a throw that would go in is never held, wherever the robot stands', () => {
    const g = match('standard', 'standard'), r = g.arena.me;
    let goes = 0;
    for (let x = -1.5; x <= 1.5; x += 0.25) for (let z = -1.5; z <= 1.5; z += 0.25) for (let a = 0; a < 48; a++) for (const speed of [1900, 2200, 2600]) {
      Object.assign(r, { x, z, heading: (a * Math.PI) / 24, vx: 0, vz: 0 });
      if (g.arena.aim(r, speed).goes) { goes++; r.flywheel = speed; expect(g.arena.cannot(r)).toBeNull(); }
    }
    expect(goes).toBeGreaterThan(20);
    g.free();
  });
  it('a saved match remembers it, so it plays again to the same result', () => {
    const g = match('standard', 'pro');
    g.begin('battle2', { make: 'quick', make2: 'steady', level: 'easy' }, undefined, 7); g.guard(true);
    for (let i = 0; i < 1500; i++) g.advance(20, { ...launch, left_stick_y: -Math.sin(i / 60), right_stick_x: Math.sin(i / 90) }, { ...launch, left_stick_y: -Math.cos(i / 70) });
    const look = (x: Game) => JSON.stringify(x.arena.robots.map((r) => [r.x, r.z, r.launches])), first = look(g), tape = readTape(JSON.parse(JSON.stringify(g.tape())))!;
    expect(tape.guard).toBe(true);
    let ended = false;
    const again = createGame(R, { ...quiet, over() { ended = true; } });
    again.play(tape);
    for (let i = 0; i < 2000 && !ended; i++) again.advance(20, emptyGamepad());
    expect(look(again)).toBe(first);
    g.free(); again.free();
  });
});

describe('sides', () => {
  it('swapped, the same two robots stand in each other\'s places', () => {
    const picks = { make: 'quick', make2: 'steady', level: 'easy' } as const;
    for (const id of ['battle2', 'battle'] as const) {
      const a = setupFor(id, picks), b = setupFor(id, { ...picks, side: 'blue' });
      expect(b.who).toBe('blue'); expect(b.others![0]!.who).toBe('red');
      expect(b.spec).toEqual(a.spec); expect(b.others![0]!.spec).toEqual(a.others![0]!.spec);
      expect(Math.sign(b.start!.z)).toBe(-Math.sign(a.start!.z));
      expect(!!b.others![0]!.mind).toBe(!!a.others![0]!.mind);
    }
  });
});

describe('messages', () => {
  it('each player reads only what is about them, as "you"', () => {
    const took = { kind: 'took', who: 'blue', power: 'speed', t: 0 } as Parameters<typeof battleSays>[0];
    expect(battleSays(took, true, 'red', 'Blue')).toBeNull();
    expect(battleSays(took, true, 'blue', 'Red')?.text).toMatch(/^You /);
  });
});

describe('the last 1v1 is remembered', () => {
  it('and anything strange in the saved file is left out', () => {
    expect(readArena({ duel: { who: 'same', kind: 'arcade', best: 3 }, fast: 'turret' })).toMatchObject({ duel: { who: 'same', kind: 'arcade', best: 3 }, fast: 'turret' });
    for (const duel of [4, 'x', {}, { who: 'dog', kind: 'arcade' }, { who: 'same', kind: 'party' }]) expect(readArena({ duel, fast: 'tank' })).toMatchObject({ duel: null, fast: 'quick' });
  });
});

it('on half a screen, the raised HIVE never comes close to the camera while you aim', () => {
  const lens: Lens = { aspect: 683 / 768, top: 56 / 768, bottom: 60 / 768, clear: 2.1 };
  for (const who of ['red', 'blue'] as const) for (const lean of [Math.PI / 6, -Math.PI / 6]) for (let x = -1.4; x <= 1.4; x += 0.2) for (let z = -1.4; z <= 1.4; z += 0.2) for (let a = 0; a < 8; a++) {
    const heading = (a * Math.PI) / 4, { eye } = chaseShot({ x, z, heading, who, lean, turn: heading, near: 0, speed: 0 }, lens, { high: 1, far: 1 }, true);
    for (const p of raisedCell(who, lean)) expect(Math.hypot(p.x - eye.x, p.y - eye.y, p.z - eye.z), `${who} ${x.toFixed(1)} ${z.toFixed(1)} ${a}`).toBeGreaterThan(2);
  }
});

describe('the autonomous part of a 1v1', () => {
  const auto = (side: 'red' | 'blue') => {
    const g = createGame(R, quiet), drive = driveJava('standard', STOCK.quick);
    expect(g.run(drive) ?? g.setSecond(drive) ?? g.setAuto(autoJava('one')) ?? g.setAuto2(autoJava('one'))).toBeNull();
    g.begin('full', { make: 'quick', make2: 'quick', level: 'easy', side, two: 'against', size: 1, place: 'corner' }, undefined, 3);
    for (let i = 0; i < 2500 && g.round.phase !== 'driver'; i++) g.advance(20, emptyGamepad(), emptyGamepad());
    return g;
  };
  it.each(['red', 'blue'] as const)('gives both players the same points for the same program, with player 1 on %s', (side) => {
    const g = auto(side), { red, blue } = g.arena.score();
    expect(red.auto).toEqual(blue.auto);
    expect(red.auto.leave).toBeGreaterThan(0);
    expect(red.auto.park).toBeGreaterThan(0);
    g.free();
  });
  it('a recording from before player 2’s robot stopped still plays as it was', () => {
    const g = auto('red'), now = readTape(g.tape())!, { rests, ...old } = now;
    expect(rests).toBe(true);
    g.play({ ...old, ticks: 60_000 });
    for (let i = 0; i < 2500 && g.round.phase !== 'driver'; i++) g.advance(20, emptyGamepad(), emptyGamepad());
    expect(g.arena.score().blue.auto).toMatchObject({ leave: 0, park: 0 });
    g.free();
  });
});
