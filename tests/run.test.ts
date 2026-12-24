import { describe, expect, it } from 'vitest';
import content from '../content/home/run.json';
import { BEATS, LINES, storyPose } from '../src/ui/three/run/story';
import { DOOR_Z, EDGE_Z, TURN_X, ground } from '../src/ui/three/run/land';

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
    for (let s = 0; s <= 3; s += 0.002) {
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
  it('keeps the words short', () => {
    for (const s of content.stops) expect(s.says.split(' ').length).toBeLessThan(26);
    expect(JSON.stringify(content)).not.toMatch(/—|\b(simply|just|easy|obviously)\b/i);
  });
});
