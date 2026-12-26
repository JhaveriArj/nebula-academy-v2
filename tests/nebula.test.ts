import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import type { Actor, Stage } from '../src/ui/three/run/actor';
import { makeActs, type Desk } from '../src/ui/three/run/nebula-acts';
import { Springs } from '../src/ui/three/run/spring';
import { BEATS, LINES, storyPose } from '../src/ui/three/run/story';
import { BACK, COLS, ENTER, ROWS, keyOf, makeTypist } from '../src/ui/three/run/typing';

/* Nebula on the home page: one letter for one key press, one hop that is always finished, and a robot
   that never leaves without its rider. */

const DT = 1 / 60;
const POSES = '[[0,0,0.3,0,0],[0.3,0,0.3,0,0],[0.7,0,0.27385,0,0],[0.74,0,0.1296,0,0],[0.79,0,0,0,0],[0.82,0.03042,0,0,0],[0.9,1.87527,0,0,0],[1,4.66323,0,0,0],[1.04,5.15,0,0,0],[1.3,6.71574,0,0,0],[1.5,11.11389,0,0,0],[1.65,11.8,0,0,0.6834],[1.75,11.8,0,0,1.5708],[2.2,11.8,0,-2.75624,1.5708],[2.5,11.8,0,-8.77145,1.5708],[3.2,11.8,0,-10.34266,1.5708],[3.45,12.78,0,-14.01429,1.5708],[3.6,11.8,0,-16.5,1.5708],[3.9,11.8,0,-19.40571,1.5708],[4.5,11.8,0,-23.64,1.5708],[5.2,11.8,0,-23.64,1.5708],[6,11.8,0,-23.64,1.5708]]';

/** The page's own loop, without a picture: a scroll, the story behind it, and what Nebula was asked to do. */
function play(at: number, scroll: (t: number) => number, seconds: number, dt = DT) {
  const body = new THREE.Object3D(), robot = new THREE.Object3D(); robot.add(body);
  let stage: Stage | null = null;
  const actor = { tick: (_: number, s: Stage) => { stage = s; }, nudge: () => {}, cut: () => {} } as unknown as Actor;
  const desk: Desk = { board: (c, r, h, to) => to.set(c * 0.02, 0.3 + h, r * 0.02), press: () => {} };
  const acts = makeActs(actor), log: { t: number; now: number; typed: number; riding: boolean; root: THREE.Vector3; robotY: number; feet: string }[] = [];
  let now = at; acts.place(now);
  for (let t = 0; t < seconds; t += dt) {
    const want = scroll(t), from = now;
    now += Math.max(-4 * dt, Math.min(4 * dt, (want - now) * (1 - Math.exp(-dt * 7))));
    now = acts.allow(from, now);
    const p = storyPose(now); robot.position.set(p.x, p.y, p.z); robot.rotation.y = p.turn; robot.updateMatrixWorld(true);
    acts.tick({ dt, s: now, want, clock: t, body, desk, reader: new THREE.Vector3(0, 1, 3), moving: 0, roll: 0, push: 0 });
    log.push({ t, now, typed: acts.typed()[0] + acts.typed()[1], riding: acts.riding(), root: stage!.at.clone(), robotY: p.y, feet: stage!.feet[0].key + stage!.feet[1].key });
  }
  return log;
}

describe('typing', () => {
  it('has a key for every letter of the two lines', () => {
    for (const c of LINES.join('')) expect(keyOf(c), c).toBeLessThan(COLS * ROWS - 1);
    expect(new Set([ENTER, BACK, ...'abcdefghijklmnopqrstuvwxyz0123456789'].map((k) => (typeof k === 'number' ? k : keyOf(k)))).size).toBe(38);
  });
  it('shows a letter only when a finger has reached the bottom of a key, and one letter for each', () => {
    const t = makeTypist(), text = LINES[0]!; let presses = 0, was = 0; const hands = new Set<number>();
    for (let i = 0; i < 60 * 6; i++) {
      t.tick(DT, text, text.length, 9);
      if (t.shown !== was) { expect(t.struck).toBeGreaterThanOrEqual(0); expect(t.shown - was).toBe(1); expect(t.fingers[t.struck]!.high).toBeLessThan(0); hands.add(t.struck); }
      if (t.struck >= 0) presses++;
      was = t.shown;
    }
    expect(t.shown).toBe(text.length); expect(presses).toBe(text.length); expect(hands.size).toBe(2);
  });
  it('rests on the keys when no letters are wanted', () => {
    const t = makeTypist();
    for (let i = 0; i < 300; i++) { t.tick(DT, LINES[0]!, 6, 9); if (t.shown === 6 && t.idle > 1) expect(t.struck).toBe(-1); }
    expect(t.shown).toBe(6);
    for (const f of t.fingers) expect(Math.abs(f.high)).toBeLessThan(0.001);
  });
});

describe('getting on the robot', () => {
  const speeds = { slow: 0.12, normal: 0.35, fast: 3 };
  for (const [name, speed] of Object.entries(speeds)) {
    it(`${name}: hops once, after the lift is down, and the robot waits until Nebula holds on`, () => {
      const log = play(0, (t) => Math.min(1.3, t * speed), 1.3 / speed + 5);
      const air = log.filter((l) => l.root.y > 0.09 + l.robotY && !l.riding);
      expect(air.length).toBeGreaterThan(5);
      // One hop: the frames in the air are one run, and the lift has come down before it starts.
      expect(air.at(-1)!.t - air[0]!.t).toBeLessThan(0.8);
      expect(air[0]!.robotY - storyPose(0.8).y).toBeLessThan(0.005);
      const off = storyPose(0.8), left = log.find((l) => Math.abs(storyPose(l.now).x - off.x) + Math.abs(storyPose(l.now).z - off.z) > 0.002)!;
      expect(left.riding).toBe(true);
      expect(log.at(-1)!).toMatchObject({ riding: true, typed: LINES.join('').length });
      expect(log.at(-1)!.now).toBeCloseTo(1.3, 2);
    });
  }
  it('finishes the hop when the scroll stops in the middle of it, and lands on both feet', () => {
    const log = play(0.7, (t) => Math.min(0.792, 0.7 + t * 0.1), 6);
    const start = log.findIndex((l) => l.root.y > l.robotY + 0.09), end = log.findIndex((l) => l.riding);
    expect(start).toBeGreaterThan(0); expect(end).toBeGreaterThan(start);
    expect(log[end]!.t - log[start]!.t).toBeLessThan(0.8);
    expect(log.at(-1)!.feet).toBe('stepstep');
  });
  it('goes back to the desk the same way, with no jump in where Nebula is', () => {
    for (const speed of [0.3, 3]) {
      const log = play(1.2, (t) => Math.max(0.1, 1.2 - t * speed), 1.1 / speed + 6);
      const last = log.at(-1)!;
      expect(last).toMatchObject({ riding: false, typed: 0, feet: 'floorfloor' });
      const riding = log.filter((l) => l.riding).at(-1)!, after = log.filter((l) => l.t > riding.t);
      // The quickest hop is in the air for 0.18 seconds, about 11 frames. A pop would cover the way in one.
      const way = after[0]!.root.distanceTo(last.root);
      for (let i = 1; i < after.length; i++) expect(after[i]!.root.distanceTo(after[i - 1]!.root)).toBeLessThan((way / 11) * 1.25);
    }
  });
});

it('a spring ends up in the same place whether frames are even or not', () => {
  const run = (frames: number[]) => { const s = new Springs(1, 14, 0.5); s.jump(); s.goal[0] = 1; for (const f of frames) s.tick(f); return s.at[0]!; };
  const even = Array.from({ length: 30 }, () => 1 / 60), rough = Array.from({ length: 15 }, (_, i) => (i % 3 ? 0.04 : 0.02));
  expect(run(rough.slice(0, 15))).toBeCloseTo(run(even), 2);
});

it('moves the robot exactly as before: only Nebula has new timing', () => {
  // Positions photographed before Nebula was given a clock of its own.
  const was = JSON.parse(POSES) as [number, number, number, number, number][];
  for (const [s, x, y, z, turn] of was) { const p = storyPose(s); [[p.x, x], [p.y, y], [p.z, z], [p.turn, turn]].forEach(([a, b]) => expect(a!, `at ${s}`).toBeCloseTo(b!, 4)); }
  expect(BEATS.lower).toEqual([0.68, 0.79]);
});
