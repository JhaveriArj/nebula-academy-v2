import { describe, expect, it } from 'vitest';
import station from '../content/arena/station.json';
import { readArena } from '../src/progress/arenaStore';
import { FLOWERS } from '../src/sim/arena/physics';
import { blocked, chaseShot, driverShot, onScreen, raisedCell, robotSpace, under, type Lens, type Shot, type Subject, type Taste } from '../src/ui/arena/frame';

/* While somebody aims, their raised HIVE is in the picture: under the score bar, over the ball counter and in front
   of everything that hangs in the station. `npm run test:browser` asks the same of the real page and its real words. */

/** Forty places all over the field, as close to the walls as a robot gets. */
const SPOTS = Array.from({ length: 40 }, (_, i) => ({ x: -1.54 + (i % 8) * 0.44, z: -1.54 + Math.floor(i / 8) * 0.77 }));
const SCREENS = [['1280x720', 1280, 720], ['1366x768', 1366, 768], ['1920x1080', 1920, 1080], ['2240x1138', 2240, 1138], ['split screen', 683, 768]] as const;
/** The most the page ever covers at the top and the bottom, in pixels, for each size of score bar. test:browser measures them. */
const COVERED = { small: { top: 56, bottom: 60 }, large: { top: 74, bottom: 60 } };
const USUAL: Taste = { high: 1, far: 1 }, UP = Math.PI / 6;
const lensOf = (w: number, h: number, bar: keyof typeof COVERED): Lens => ({ aspect: w / h, top: COVERED[bar].top / h, bottom: COVERED[bar].bottom / h });
const facing = (x: number, z: number, who: 'red' | 'blue', lean: number) => Math.atan2(-((who === 'red' ? -0.32 : 0.32) - x), -((lean > 0 ? -0.3 : 0.3) - z));
const shot = (camera: 'driver' | 'chase', me: Subject, lens: Lens, taste = USUAL): Shot => (camera === 'driver' ? driverShot(me, lens, taste, true) : chaseShot({ ...me, turn: me.heading, near: under(me.x, me.z), speed: 0 }, lens, taste, true));

/** What is wrong with this picture, in words. */
function wrong(s: Shot, me: Subject, lens: Lens): string[] {
  const out: string[] = [];
  const all = (points: ReturnType<typeof raisedCell>, name: string) => { for (const p of points) { const q = onScreen(s, lens.aspect, p); if (q.deep < 0.1 || q.x < 0 || q.x > 1) { out.push(`${name} is cut off at the side`); return; } if (q.y < lens.top) { out.push(`${name} is under the score bar`); return; } if (q.y > 1 - lens.bottom) { out.push(`${name} is behind the ball counter`); return; } } };
  all(raisedCell(me.who, me.lean), 'the HIVE');
  all(robotSpace(me.x, me.z, me.heading), 'the robot');
  // Nothing that hangs or stands round the field is on the way from the camera to the HIVE: not the score screens, and not the desks.
  for (const p of raisedCell(me.who, me.lean)) for (let k = 0; k < 1; k += 0.05) {
    const at = { x: s.eye.x + (p.x - s.eye.x) * k, y: s.eye.y + (p.y - s.eye.y) * k, z: s.eye.z + (p.z - s.eye.z) * k };
    if ((station.deck.screens as number[][]).some(([x, y, z]) => Math.hypot(at.x - x!, at.y - y!, at.z - z!) < 2.3)) { out.push('a score screen hangs in front of the HIVE'); return out; }
    if (Math.abs(at.x) > station.deck.desk - 0.2 && at.y < 0.95) { out.push('a desk is in front of the HIVE'); return out; }
  }
  return out;
}

describe.each(SCREENS)('the raised HIVE at %s', (_, w, h) => {
  it.each(['driver', 'chase'] as const)('is never covered or cut off from 40 places: %s', (camera) => {
    const bad: string[] = [];
    let seen = 0;
    for (const bar of ['small', 'large'] as const) for (const who of ['red', 'blue'] as const) for (const lean of [UP, -UP]) for (const { x, z } of SPOTS) {
      const me = { x, z, heading: facing(x, z, who, lean), who, lean }, lens = lensOf(w, h, bar), s = shot(camera, me, lens);
      seen++;
      for (const why of wrong(s, me, lens)) bad.push(`${who} at ${x.toFixed(2)}, ${z.toFixed(2)}, ${lean > 0 ? 'far' : 'near'} end up, ${bar} bar: ${why}`);
    }
    expect(seen).toBe(2 * 2 * 2 * 40);
    expect(bad).toEqual([]);
  });
});

it('the HIVE stays in the picture behind the robot whichever way the robot faces', () => {
  const bad: string[] = [], lens = lensOf(1366, 768, 'small');
  for (const who of ['red', 'blue'] as const) for (const { x, z } of SPOTS) for (let a = 0; a < 12; a++) { const me = { x, z, heading: (a * Math.PI) / 6, who, lean: UP }; bad.push(...wrong(shot('chase', me, lens), me, lens)); }
  expect(bad).toEqual([]);
});

it('it stays in the picture at every camera height and distance in the settings', () => {
  const bad: string[] = [], lens = lensOf(1366, 768, 'large');
  for (const high of [0.7, 1.5]) for (const far of [0.7, 1.5]) for (const camera of ['driver', 'chase'] as const) for (const who of ['red', 'blue'] as const) for (const { x, z } of SPOTS) {
    const lean = -UP, me = { x, z, heading: facing(x, z, who, lean), who, lean };
    bad.push(...wrong(shot(camera, me, lens, { high, far }), me, lens).map((why) => `${camera} ${high} ${far}: ${why}`));
  }
  expect(bad).toEqual([]);
});

it('a robot that moves a little moves the camera a little', () => {
  const lens = lensOf(1366, 768, 'small');
  for (const camera of ['driver', 'chase'] as const) for (const row of [-1.4, -0.9, 0.9, 1.4]) {
    let was: Shot | null = null;
    for (let x = -1.5; x <= 1.5; x += 0.01) {
      const me = { x, z: row, heading: facing(x, row, 'red', -UP), who: 'red' as const, lean: -UP }, s = shot(camera, me, lens);
      if (was) {
        expect(Math.hypot(s.eye.x - was.eye.x, s.eye.y - was.eye.y, s.eye.z - was.eye.z), `${camera} at ${x.toFixed(2)}, ${row}`).toBeLessThan(0.12);
        expect(Math.abs(s.tilt - was.tilt)).toBeLessThan(0.05);
        expect(Math.abs(Math.atan2(Math.sin(s.turn - was.turn), Math.cos(s.turn - was.turn)))).toBeLessThan(0.08);
        expect(Math.abs(s.fov - was.fov)).toBeLessThan(2.5);
      }
      was = s;
    }
  }
});

it('on the robot, the camera backs off from a FLOWER and a wall right ahead, and from nothing else', () => {
  for (const f of FLOWERS) {
    const side = Math.abs(f.x) > Math.abs(f.z), x = side ? f.x - Math.sign(f.x) * 0.36 : f.x, z = side ? f.z : f.z - Math.sign(f.z) * 0.36, at = Math.atan2(-(f.x - x), -(f.z - z));
    expect(blocked(x, z, at)).toBeGreaterThan(0.9);
    expect(blocked(x, z, at + Math.PI)).toBeLessThan(0.05);
  }
  expect(blocked(1.5, -1.5, -Math.PI / 2)).toBeGreaterThan(0.3);
  expect(blocked(0, 0.9, 0)).toBe(0);
});

it('the camera settings are kept, and a broken one goes back to the usual', () => {
  expect(readArena({ camHigh: 1.2, camFar: 0.8, bar: 'large' })).toMatchObject({ camHigh: 1.2, camFar: 0.8, bar: 'large' });
  expect(readArena({ camHigh: 40, camFar: 'far', bar: 'huge' })).toMatchObject({ camHigh: 1, camFar: 1, bar: 'small' });
});
