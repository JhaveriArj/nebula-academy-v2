import { describe, expect, it } from 'vitest';
import content from '../content/home/home.json';
import { BEATS, HALF, LAST, LINES, PRIZE, ROCKS, rockX, storyPose } from '../src/ui/three/run/story';
import { DOOR_Z, EDGE_Z, HUB, LAUNCH_Z, TURN_X, ground } from '../src/ui/three/run/land';

/* The home page's robot run: the words, the code and the robot have to agree. */

describe('the robot run', () => {
  it('starts on the lift, drives through both doors and stops short of the edge', () => {
    expect(storyPose(0)).toMatchObject({ x: 0, turn: 0 });
    expect(storyPose(0).y).toBeGreaterThan(0.2);
    expect(storyPose(1.75).x).toBeCloseTo(TURN_X, 3);
    expect(storyPose(3).z - 0.2286).toBeGreaterThan(EDGE_Z);
    expect(storyPose(3).z).toBeLessThan(DOOR_Z);
  });
  it('gives the same place whichever way the page is scrolled, with no jumps', () => {
    let last = storyPose(0);
    for (let s = 0; s <= LAST; s += 0.002) {
      const p = storyPose(s);
      expect(Math.hypot(p.x - last.x, p.y - last.y, p.z - last.z)).toBeLessThan(0.06);
      last = p;
    }
  });
  it('lights a line only while the robot does what the line says', () => {
    const moving = (s: number) => Math.hypot(storyPose(s + 0.01).x - storyPose(s).x, storyPose(s + 0.01).z - storyPose(s).z) > 1e-4;
    const line = (stop: number, i: number) => content.stops[stop]!.lines[i]!.on as [number, number];
    expect(content.stops[0]!.lines.map((l) => l.code)).toEqual(LINES);
    expect(line(0, 0)[0]).toBe(BEATS.run1);
    expect(line(0, 1)[0]).toBe(BEATS.run2);
    // The wait covers the drive, the turn is the turn, and the robot stands still once it is told to.
    expect(line(1, 2)[0]).toBeLessThanOrEqual(BEATS.ahead[0] + 0.02);
    expect(line(1, 2)[1]).toBeGreaterThanOrEqual(BEATS.ahead[1]);
    expect(moving(line(1, 6)[0])).toBe(false);
    expect(line(2, 0)).toEqual([BEATS.cross[0], line(2, 5)[0]]);
    expect(moving(2.3)).toBe(true);
    expect(moving(2.6)).toBe(false);
  });
  it('has flat ground on the road and a real drop past the edge', () => {
    for (let z = DOOR_Z - 1.2; z > EDGE_Z + 0.02; z -= 0.1) expect(Math.abs(ground(TURN_X, z))).toBeLessThan(0.03);
    expect(ground(TURN_X, EDGE_Z - 0.4)).toBeLessThan(-1.2);
  });
  it('slides between the rocks without touching one, and picks up the ball', () => {
    for (let s = 3; s < 4; s += 0.002) {
      const p = storyPose(s);
      // Nebula rides a step behind the robot, so the pair is about a meter long.
      ROCKS.forEach((r, i) => {
        const dx = Math.max(0, Math.abs(rockX(i as 0 | 1, s) - p.x) - HALF), dz = Math.max(0, p.z - HALF - r.z, r.z - (p.z + 0.5));
        expect(Math.hypot(dx, dz), `rock ${i + 1} at ${s.toFixed(3)}`).toBeGreaterThan(r.r * 0.95);
      });
    }
    const at = storyPose(BEATS.pick);
    expect(at.x).toBeCloseTo(PRIZE.x, 1);
    expect(at.z - HALF - PRIZE.z).toBeLessThan(0.1);
  });
  it('stops where the arena says a launch goes in, before anything is launched', () => {
    const stop = storyPose(BEATS.shots[0]);
    expect(stop.z).toBeCloseTo(LAUNCH_Z, 3);
    expect(stop.x - HUB.x).toBeCloseTo(-0.3237, 3);
    expect(BEATS.shots[3] + BEATS.flight).toBeLessThan(BEATS.tip + 0.001);
    expect(storyPose(LAST)).toEqual(stop);
  });
  it('has a picture and a lit line for every place', () => {
    expect(content.stops).toHaveLength(6);
    content.stops.forEach((stop, i) => {
      expect(stop.picture).toBe(`run-${i + 1}`);
      for (const l of stop.lines) if (l.on[0]! < 9) { expect(l.on[0]).toBeGreaterThanOrEqual(i); expect(l.on[1]).toBeLessThanOrEqual(i + 1.03); }
    });
  });
  it('keeps every line of code whole on a phone', () => {
    // home.css makes the letters smaller until the longest line fits: (screen - 14px) / (letters * 0.562).
    // On a 360px phone that must still be 11px or more.
    for (const s of content.stops) for (const l of s.lines) expect((360 - 14) / (l.code.length * 0.562)).toBeGreaterThanOrEqual(11);
  });
  it('writes only real FTC names in its code', () => {
    const all = content.stops.flatMap((s) => s.lines.map((l) => l.code)).join('\n');
    expect(all).toContain('distanceSensor.getDistance(DistanceUnit.CM)');
    const calls = [...all.matchAll(/\.(\w+)\(/g)].map((m) => m[1]);
    for (const c of calls) expect(['setPower', 'getDistance']).toContain(c);
  });
  it('keeps the words short', () => {
    for (const s of content.stops) expect(s.says.split(' ').length).toBeLessThan(26);
    expect(JSON.stringify(content)).not.toMatch(/—|\b(simply|just|easy|obviously)\b/i);
  });
});
