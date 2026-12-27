import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { createGame } from '../src/sim/arena/game';
import { emptyGamepad } from '../src/sim/simulation';
import { MAKES } from '../src/sim/arena/builds';
import type { R } from '../src/sim/arena/hive';
import { hasTwo, ROUND_IDS, type RoundId, setupFor, whatNext } from '../src/sim/arena/rounds';
import { atRest } from '../src/sim/arena/rules';
import { Arena, FLOWERS, loadPhysics } from '../src/sim/arena/world';

/* Things that once left a robot or a ball stuck. */

let R: R;
beforeAll(async () => { R = await loadPhysics(); });
const wheels = (f: number, side: number, turn: number) => [f + side - turn, f - side + turn, f - side - turn, f + side + turn].map((p) => ({ power: Math.max(-1, Math.min(1, p)), coast: false, steady: true }));
/** Half a robot, in metres. */
const HALF = 0.206;
const OFF = { intake: 0, feeder: 0, flywheel: 0 };
/** Drives this way across the FIELD, whichever way the robot faces. */
const toward = (a: Arena, dx: number, dz: number, power: number, turn = 0) => { const h = a.me.heading, l = Math.hypot(dx, dz) || 1; a.tick(wheels(((-Math.sin(h) * dx - Math.cos(h) * dz) / l) * power, ((Math.cos(h) * dx - Math.sin(h) * dz) / l) * power, turn), OFF); };

describe('nothing gets stuck', () => {
  it('no round starts with a loose ball under a robot', { timeout: 30_000 }, () => {
    for (const id of ROUND_IDS as readonly RoundId[]) {
      const a = new Arena(R, setupFor(id, { make: 'quick', make2: 'steady', level: 'medium', seed: 1 }));
      for (const r of a.robots) for (const b of a.balls) if (b.at === 'free') {
        const dx = b.p.x - r.x, dz = b.p.z - r.z, h = r.heading, front = -Math.sin(h) * dx - Math.cos(h) * dz, side = Math.cos(h) * dx - Math.sin(h) * dz;
        expect(Math.abs(front) < HALF && Math.abs(side) < HALF, `${id}: robot ${r.n} at ${r.x}, ${r.z}`).toBe(false);
      }
      a.free();
    }
  });
  it('a robot rammed into a foot of the HIVE from any side can drive away', () => {
    for (let k = 0; k < 24; k++) {
      const way = k * 0.7, turn = k * 1.3, fx = (k & 1 ? 1 : -1) * 0.6, fz = (k & 2 ? 1 : -1) * 0.5, x = Math.max(-1.4, Math.min(1.4, fx + Math.cos(way) * 0.75)), z = Math.max(-1.4, Math.min(1.4, fz + Math.sin(way) * 0.75));
      const a = new Arena(R, { bare: true, noFlowers: true, preload: 0, make: MAKES[k % 3]!, start: { x, z, heading: turn }, seed: k + 1 });
      for (let i = 0; i < 100; i++) toward(a, fx - x, fz - z, 1, Math.sin(i / 9) * 0.5);
      const from = { x: a.me.x, z: a.me.z };
      for (let i = 0; i < 150; i++) toward(a, x - fx, z - fz, 0.8);
      expect(Math.hypot(a.me.x - from.x, a.me.z - from.z), `try ${k}`).toBeGreaterThan(0.15);
      a.free();
    }
  }, 60_000);
  it('with help on, a robot that comes to a FLOWER at an angle is squared to the wall', () => {
    const f = FLOWERS.reduce((p, q) => (q.x < p.x || (q.x === p.x && q.z > p.z) ? q : p));
    const a = new Arena(R, { bare: true, preload: 0, start: { x: f.x + 0.6, z: f.z, heading: Math.PI / 2 - 0.35 } });
    a.me.slide = true;
    for (let i = 0; i < 200; i++) a.tick(wheels(0.35, 0, 0), { ...OFF, arm: 1 } as typeof OFF);
    expect(Math.abs(a.me.heading - Math.PI / 2)).toBeLessThan(0.1);
  });
  it('a match waits for a ball that is outside the wall to be handed back', () => {
    const a = new Arena(R, { bare: true, preload: 0, start: { x: -1, z: 0.9, heading: 0 } });
    for (let i = 0; i < 100; i++) a.tick(wheels(0, 0, 0), OFF);
    expect(atRest(a)).toBe(true);
    a.balls.find((b) => b.at === 'free')!.outS = 0.5;
    expect(atRest(a)).toBe(false);
  });
  it('player 2 can drive in every round for two', () => {
    const java = readFileSync(new URL('../content/arena/driver.java', import.meta.url), 'utf8');
    for (const id of ROUND_IDS.filter((r) => hasTwo(r as RoundId)) as RoundId[]) {
      const game = createGame(R, { event() {}, count() {}, phase() {}, over() {}, broke() {} });
      expect(game.run(java)).toBeNull();
      expect(game.setSecond(java)).toBeNull();
      game.begin(id, { make: 'quick', make2: 'quick', level: 'easy' });
      const p2 = game.arena.robots[1]!, from = { x: p2.x, z: p2.z };
      for (let i = 0; i < 300; i++) game.advance(20, emptyGamepad(), { ...emptyGamepad(), left_stick_y: -1 });
      expect(Math.hypot(p2.x - from.x, p2.z - from.z), id).toBeGreaterThan(0.3);
      game.free();
    }
  });
  it('the next thing to do is always one of the things with words', async () => {
    const words = (await import('../content/arena/arena.json')).default, a = new Arena(R, setupFor('battle', { make: 'quick', make2: 'quick', level: 'easy' }));
    expect(Object.keys(words.next)).toContain(whatNext(a));
  });
});
