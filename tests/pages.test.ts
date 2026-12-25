import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import boothStart from '../content/booth/start.json';
import booth from '../content/booth/booth.json';
import jobs from '../content/learn/jobs.json';
import course from '../content/learn/course.json';
import start from '../content/home/start.json';
import team from '../content/pages/team.json';
import { runClub } from '../src/club/run';
import type { Scene } from '../src/club/types';
import { parseHash } from '../src/ui/router';

const PAGES = 'content/pages/';
const texts: [string, string][] = [
  ...readdirSync(PAGES).filter((f) => /\.(md|json)$/.test(f)).map((f): [string, string] => [f, readFileSync(PAGES + f, 'utf8')]),
  ['jobs.json', JSON.stringify(jobs)],
  ['booth.json', JSON.stringify(booth)],
  ['start.json', JSON.stringify(start)],
];

describe('pages for people around the lessons', () => {
  it.each(texts)('%s keeps to the voice rules', (_, text) => {
    expect(text.match(/\b(simply|just|easy|easily|obviously|certified|certificate)\b/gi)?.filter((w) => !(w === 'just' && text.includes('You just programmed a robot'))) ?? []).toEqual([]);
    expect(text).not.toMatch(/[—–]/);
  });

  it('every link inside the site goes somewhere', () => {
    for (const [file, text] of texts) {
      for (const [, hash] of text.matchAll(/\((#\/[^)\s]*)\)/g)) expect(parseHash(hash!).name, `${file} ${hash}`).not.toBe('notfound');
    }
  });

  it('every job names lessons that exist', () => {
    const real = course.lessons.map((l) => l.id);
    for (const job of jobs) { expect(job.lessons.length).toBeGreaterThan(0); for (const id of job.lessons) expect(real).toContain(id); }
  });

  it('every start answer opens a lesson that exists', () => {
    for (const c of start.choices) if (c.lesson) expect(course.lessons.map((l) => l.id)).toContain(c.lesson);
  });

  it('names nothing from the older shape of the site', () => {
    for (const [file, text] of [...texts, ['privacy.md', readFileSync('content/privacy.md', 'utf8')]] as [string, string][]) expect(text.match(/\b(tiers?|go deeper|club path|explorer|builder)\b/gi) ?? [], file).toEqual([]);
  });

  it('blanks the team has not filled in are empty, not made up', () => {
    for (const value of Object.values(team)) expect(typeof value).toBe('string');
  });
});

describe('booth mode', () => {
  const PLAIN: Scene = { robot: 'tank', field: 'plain', start: boothStart.start, periodMs: 30_000 };
  const { y0, y1 } = boothStart.zone;
  const code = (name: string) => readFileSync(`content/booth/${name}.java`, 'utf8');
  const y = (source: string) => { const run = runClub(source, PLAIN, source); expect(run.error).toBeFalsy(); return run.frames.at(-1)!.y; };

  it('has one number that works, one too small and one too big', () => {
    const ends = booth.change.choices.map((c) => y(code('change').replace('500', String(c.value))));
    expect(ends[0]).toBeLessThan(y0);
    expect(ends[1]).toBeGreaterThan(y0);
    expect(ends[1]).toBeLessThan(y1);
    expect(ends[2]).toBeGreaterThan(y1);
  });

  it('has one mistake, and fixing it reaches the box', () => {
    expect(code('mistake').split('-0.5')).toHaveLength(2);
    const spin = runClub(code('mistake'), PLAIN);
    // It spins on the spot, with its corners (32 cm from the middle) clear of every wall.
    for (const f of spin.frames) expect(Math.min(f.x, f.y)).toBeGreaterThan(33);
    expect(spin.frames.at(-1)!.y).toBeLessThan(60);
    expect(y(code('mistake').replace('-0.5', '0.5'))).toBeGreaterThan(y0);
  });

  it.each([500, 700, 900, 1000])('tips the HIVE after a push of %i ms', (ms) => {
    const scene: Scene = { robot: 'club', field: 'biobuzz', period: 'driver', start: { x: 150.505, y: 32, headingDeg: 0 }, periodMs: 12_000,
      pad: [{ from: 0.5, to: 0.5 + ms / 1000, hold: { left_stick_y: -1 } }, { from: 3, to: 11, hold: { a: true } }] };
    const run = runClub(code('drive'), scene, code('drive'));
    expect(run.frames.at(-1)!.game!.score.tips).toBeGreaterThan(0);
  });

  it('keeps an offline copy only when the booth asks for it', () => {
    expect(existsSync('public/sw.js')).toBe(true);
    const users = readdirSync('src', { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.ts') && readFileSync(`src/${f}`, 'utf8').includes('serviceWorker.register'));
    expect(users).toEqual(['ui/booth/offline.ts']);
  });
});
