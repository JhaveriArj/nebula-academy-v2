import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import courseJson from '../content/learn/course.json';
import type { Course, LearnLesson } from '../src/learn/types';
import { startDriving, startTeleOp, type DriveSession } from '../src/runtime/java/interpreter';
import type { R } from '../src/sim/arena/hive';
import { lessonSetup } from '../src/sim/arena/lesson';
import { setupFor } from '../src/sim/arena/rounds';
import { Arena, loadPhysics } from '../src/sim/arena/world';
import { emptyGamepad, Simulation, type GamepadState } from '../src/sim/simulation';

/* "Try it in the arena" at the end of a lesson: the right answer has to do there what it did in the lesson. */

let R: R;
beforeAll(async () => { R = await loadPhysics(); });
const ROOT = new URL('../content/learn/', import.meta.url).pathname;
const lessons = (courseJson as Course).lessons.map((stop) => ({ stop, lesson: JSON.parse(readFileSync(`${ROOT}${stop.dir}/lesson.json`, 'utf8')) as LearnLesson }));
const tried = lessons.filter((l) => l.lesson.end.arena);

function drive(dir: string, lesson: LearnLesson, pads: { s: number; pad: Partial<GamepadState> }[]) {
  const { scene } = lesson, driver = scene.period === 'driver';
  const arena = new Arena(R, { ...setupFor('free', { make: 'quick', make2: 'quick', level: 'easy' }), ...lessonSetup(lesson) });
  const sim = new Simulation({ robot: 'club', plant: arena, lesson: { pairs: scene.robot === 'tank', gentle: !driver } });
  const at = { ...sim.pose }, options = { sim, maxSimMs: Number.MAX_SAFE_INTEGER, maxSteps: 200_000, teleOpForMs: Number.MAX_SAFE_INTEGER };
  const text = readFileSync(`${ROOT}${dir}/solution.java`, 'utf8');
  const session = (startTeleOp(text, options) ?? startDriving(text, options)) as DriveSession;
  if (!('step' in session)) throw new Error(JSON.stringify(session));
  let ended = false, far = 0, turned = 0;
  for (const { s, pad } of pads) {
    Object.assign(sim.gamepad1, emptyGamepad(), pad);
    for (const until = sim.timeMs + s * 1000; sim.timeMs < until && !ended;) {
      ended = !session.step();
      far = Math.max(far, Math.hypot(sim.pose.x - at.x, sim.pose.y - at.y));
      turned = Math.max(turned, Math.abs(sim.pose.headingDeg - at.headingDeg));
    }
  }
  return { thrown: ended ? session.finish().thrown : null, ended, far, turned, arena };
}

describe('a finished lesson drives the arena', () => {
  it('is offered in every lesson but the ones where it would show nothing new', () => {
    expect(lessons.filter((l) => !l.lesson.end.arena).map((l) => l.stop.n)).toEqual([3, 22, 23]);
  });
  it.each(tried.filter((l) => l.lesson.scene.period !== 'driver').map((l) => [l.stop.n, l] as const))('lesson %i runs to its last line and moves the robot', (n, { stop, lesson }) => {
    const r = drive(stop.dir, lesson, [{ s: 30, pad: {} }]);
    expect(r.thrown).toBeNull();
    expect(r.ended).toBe(true);
    expect(r.far > 30 || r.turned > 60).toBe(true);
    // These two launch four balls, tip the HIVE and drive to the LOADING ZONE.
    if (n === 21 || n === 24) expect(r.arena.score().red.total).toBe(25);
    if (n === 4 || n === 12) expect(r.arena.score().red.park).toBeGreaterThan(0);
  });
  it.each(tried.filter((l) => l.lesson.scene.period === 'driver').map((l) => [l.stop.n, l] as const))('lesson %i answers the sticks', (n, { stop, lesson }) => {
    const r = drive(stop.dir, lesson, [{ s: 2, pad: {} }, { s: 6, pad: { a: true } }, { s: 1.5, pad: { left_stick_y: -1, right_stick_y: -1 } }]);
    expect(r.thrown).toBeNull();
    expect(r.ended).toBe(false);
    if (n === 16) expect(r.arena.hives.red.tips).toBe(1); else expect(r.far).toBeGreaterThan(60);
  });
});
