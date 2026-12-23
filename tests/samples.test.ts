import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import lesson from '../content/samples/turn-to-an-angle/lesson.json';
import { judge, runClub } from '../src/club/run';
import type { Activity, Scene } from '../src/club/types';

/* The round 4 sample lesson, held to the same promise as the rest: the answers pass, and every
   wrong answer we know of gets its own reason. */

const DIR = 'content/samples/turn-to-an-angle/';
const read = (f: string) => readFileSync(DIR + f, 'utf8');
const scene = lesson.scene as Scene;
const parts = { change: lesson.change, build: lesson.build, small: { ...lesson.build, ...lesson.build.small }, practice: lesson.end.practice } as unknown as Record<string, Activity>;
const partOf = (f: string) => parts[Object.keys(parts).find((p) => f.includes(p)) ?? 'build']!;
const WRONG: Record<string, string> = { 'change-less': 'less', 'change-far': 'far', 'longer-sleep': 'clock', sign: 'sign', 'never-reads': 'never-reads', if: 'if', semicolon: 'semicolon', right: 'right' };

describe('the sample lesson', () => {
  const files = readdirSync(DIR);
  it.each(files.filter((f) => f.startsWith('solution')))('%s passes', (f) => {
    const v = judge(read(f), scene, partOf(f), read(partOf(f).code));
    expect(v.goals.filter((g) => !g.met)).toEqual([]);
    expect(v.passed).toBe(true);
  });
  it.each(files.filter((f) => f.startsWith('wrong')))('%s gets its own reason', (f) => {
    const v = judge(read(f), scene, partOf(f), read(partOf(f).code));
    expect(v.passed).toBe(false);
    expect(v.help?.id).toBe(WRONG[f.replace(/^wrong-|\.java$/g, '')]);
  });
  it.each(Object.keys(parts))('the %s starter does not pass yet, and is told why', (p) => {
    const v = judge(read(parts[p]!.code), scene, parts[p]!, read(parts[p]!.code));
    expect(v.passed).toBe(false);
    expect(parts[p]!.help.map((h) => h.id)).toContain(v.help?.id);
  });
  it('the opening run misses because of the battery, and the guess stops halfway', () => {
    const at = (f: string, battery: number) => runClub(read(f), scene, '', { name: '', battery }).facts.turnedDeg as number;
    expect(at('timed.java', 0.6)).toBeLessThan(80);
    expect(at('timed.java', 1)).toBeGreaterThan(80);
    expect(Math.abs(at('show.java', 0.6) - 45)).toBeLessThan(8);
  });
});
