import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import season from '../content/season/biobuzz.json';
import match from '../content/season/practice-match/match.json';
import { BioBuzz, flowerPoints, pushOutOfObstacles, radiusOf } from '../src/sim/biobuzz';
import { FREE_SPEED, Simulation } from '../src/sim/simulation';
import { runClub } from '../src/club/run';
import { explainLine } from '../src/club/lines';
import sharedLines from '../content/learn/lines.json';
import type { Scene } from '../src/club/types';

const at = (x: number, y: number, more = {}) => new Simulation({ robot: 'club', start: { x, y, headingDeg: 0 }, game: { name: 'biobuzz' }, ...more });
const wait = (s: Simulation, ms: number) => { for (let t = 0; t < ms; t += 20) s.step(); };
const spin = (s: Simulation, v: number) => { s.setMotorVelocity('flywheelPollen', v); s.setMotorVelocity('flywheelPollen2', -v); };

describe('BIOBUZZ facts', () => {
  it('says where they came from and when they were checked', () => {
    expect(season.source).toMatch(/^https:\/\/ftc-resources\.firstinspires\.org\//);
    expect(season.checkedOn).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(season.simplified.why).toMatch(/our own estimate/);
    expect(season.hiveTest.section).toBe('12.3');
  });

  it('starts the field with the pieces the manual lists for one robot', () => {
    const g = new BioBuzz();
    const count = (k: string) => g.pieces.filter((p) => p.kind === k).length;
    // 16 in the FLOWERS, 8 in the GARDENS, 4 in this robot. The other 12 ride in robots not here.
    expect(count('pollen')).toBe(28);
    expect(count('nectarRed')).toBe(3);
    expect(count('nectarBlue')).toBe(3);
  });
});

describe('the launcher', () => {
  it('takes time to spin up, and longer on a tired battery', () => {
    const fresh = at(150, 60);
    const tired = at(150, 60, { battery: 0.6 });
    for (const s of [fresh, tired]) { spin(s, 2000); wait(s, 1000); }
    expect(fresh.motorVelocity('flywheelPollen')).toBeGreaterThan(1500);
    expect(fresh.motorVelocity('flywheelPollen')).toBeLessThan(1900);
    expect(tired.motorVelocity('flywheelPollen')).toBeLessThan(fresh.motorVelocity('flywheelPollen'));
  });

  it('falls short when fed early and lands when fed at speed', () => {
    for (const [ms, result] of [[200, 'short'], [3000, 'cell']] as const) {
      const s = at(150.5, 60);
      spin(s, 2000);
      wait(s, ms);
      s.setCRServoPower('pollenServo', 1);
      wait(s, 360);
      s.setCRServoPower('pollenServo', 0);
      wait(s, 3000);
      expect(s.game!.shots[0]!.result).toBe(result);
    }
  });

  it('does not launch when both wheels turn the same way', () => {
    const s = at(150.5, 60);
    s.setMotorVelocity('flywheelPollen', 2000);
    s.setMotorVelocity('flywheelPollen2', 2000);
    wait(s, 3000);
    s.setCRServoPower('pollenServo', 1);
    wait(s, 1500);
    expect(s.game!.shots[0]!.result).toBe('short');
  });

  it('cannot spin faster than a bare motor does', () => {
    const s = at(150, 60);
    spin(s, 99_999);
    wait(s, 9000);
    expect(s.motorVelocity('flywheelPollen')).toBeLessThanOrEqual(FREE_SPEED);
  });
});

describe('intake', () => {
  it('stops at four pieces, the most a robot may hold', () => {
    const s = at(123.48, 326, { game: { name: 'biobuzz', preload: 3 } });
    s.setMotorPower('intake', 1);
    wait(s, 4000);
    expect(s.game!.held).toBe(season.pieces.maxHeldByRobot);
    expect(s.game!.pieces.filter((p) => p.in === 'far')).toHaveLength(3);
  });

  it('takes pieces from the bottom of a FLOWER and lets the rest drop', () => {
    const s = at(123.48, 326, { game: { name: 'biobuzz', preload: 2 } });
    s.setMotorPower('intake', 1);
    wait(s, 1500);
    const left = s.game!.pieces.filter((p) => p.in === 'far');
    expect(s.game!.held).toBe(4);
    expect(left).toHaveLength(2);
    expect(Math.min(...left.map((p) => p.z))).toBeLessThan(10);
  });
});

describe('scoring', () => {
  it('counts a TIP once and turns the HIVE over', () => {
    const g = new BioBuzz();
    for (const p of g.pieces.filter((q) => q.at === 'held')) { p.at = 'cell'; p.in = 'red'; }
    const robot = { x: 150, y: 60, headingDeg: 0, half: 22.86, touchingWall: true, intake: 0, feeder: 0, flywheel: 0 };
    for (let t = 0; t < 6000; t += 20) g.step(robot, 0.02, t);
    expect(g.score()).toMatchObject({ tips: 1, tipPoints: 20, leave: 0, total: 20 });
    expect(g.hives.red.raised).toBe('far');
    expect(g.inCell('red')).toBe(0);
    expect(g.isBusy()).toBe(false);
  });

  it.each(season.hiveTest.rows)('matches the official test: $nectar NECTAR and $pollen POLLEN, tips $tips', ({ nectar, pollen, tips }) => {
    const g = new BioBuzz('red', 'auto', 0);
    const put = (kind: string, n: number) => g.pieces.filter((p) => p.kind === kind).forEach((p, i) => { if (i < n) { p.at = 'cell'; p.in = 'red'; } else { p.at = 'floor'; delete p.in; } });
    put('nectarRed', nectar);
    put('pollen', pollen);
    const robot = { x: 150, y: 60, headingDeg: 0, half: 22.86, touchingWall: false, intake: 0, feeder: 0, flywheel: 0 };
    for (let t = 0; t < 3000; t += 20) g.step(robot, 0.02, t);
    expect(g.tips.red).toBe(tips ? 1 : 0);
  });

  it('parks when any part of the robot is over the LOADING ZONE', () => {
    const g = new BioBuzz();
    expect(g.isParked({ x: 55, y: 270, half: 22.86 })).toBe(true);
    expect(g.isParked({ x: 56, y: 270, half: 22.86 })).toBe(false);
  });

  it('pays the lowest NECTAR and the owner of a FLOWER', () => {
    const z = (i: number) => 12 + i * 8;
    const stack = (...kinds: ('pollen' | 'nectarRed' | 'nectarBlue')[]) => kinds.map((kind, i) => ({ kind, z: z(i) }));
    expect(flowerPoints(stack('pollen', 'nectarRed', 'pollen'), 'nectarRed')).toBe(5 + 6);
    expect(flowerPoints(stack('nectarRed', 'nectarBlue'), 'nectarRed')).toBe(5);
    expect(flowerPoints(stack('nectarRed', 'nectarBlue'), 'nectarBlue')).toBe(4);
    expect(flowerPoints([{ kind: 'nectarRed', z: 4 }], 'nectarRed')).toBe(0);
    expect(radiusOf('nectarRed')).toBeCloseTo(4.55);
  });
});

describe('the field', () => {
  it('does not let a robot drive through the HIVE frame', () => {
    const { x, hit } = pushOutOfObstacles(100, 180, 22.86);
    expect(hit).toBe(true);
    expect(x + 22.86).toBeLessThanOrEqual(118.1);
  });
});

describe('the practice match', () => {
  const source = readFileSync(new URL('../content/season/practice-match/PracticeAuto.java', import.meta.url), 'utf8');
  it('scores what its title says', () => {
    const run = runClub(source, match.scene as Scene);
    expect(run.error).toBeNull();
    const score = run.frames.at(-1)!.game!.score;
    expect(score).toMatchObject({ leave: 3, park: 5, tips: 1, tipPoints: 20, total: 28 });
    expect(match.title).toContain(String(score.total));
    expect(run.endedAtMs).toBeLessThan(season.match.autoSeconds * 1000);
  });
  it('explains every line', () => {
    for (const line of source.split('\n')) if (line.trim()) expect(explainLine(line, match.lines, sharedLines), line).not.toBeNull();
  });
});
