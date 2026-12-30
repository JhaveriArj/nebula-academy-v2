import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import course from '../content/learn/course.json';
import { csv, page, percent, summary, week } from '../counter/src/numbers';
import { ALL, HOUR, Repeats, SAME } from '../counter/src/repeats';
import { DONE, LESSONS, lessonLine, MOST, partLine, PARTS, QUESTIONS, readLine } from '../src/count/lines';
import counter from '../src/count/server.json';

const KEY = 'nebula.count.v1', LIVE = 'https://www.nebula-academy.app';

describe('what can be sent to be counted', () => {
  it('knows every lesson and part of the course', () => { expect([LESSONS, PARTS]).toEqual([course.lessons.length, course.parts.length]); });
  it('reads every line the site can write', () => {
    for (let n = 1; n <= LESSONS; n++) for (const d of DONE) expect(readLine(lessonLine(n, d))).toEqual([`lesson ${n} ${d}`]);
    expect(readLine(partLine(2, { coded: 'never', how: 'right' }))).toEqual(['part 2 sent', 'part 2 coded=never', 'part 2 how=right']);
    for (let n = 1; n <= PARTS; n++) for (const [a] of QUESTIONS[0].options) for (const [b] of QUESTIONS[1].options) for (const [c] of QUESTIONS[2].options) {
      const line = partLine(n, { coded: a, again: b, how: c });
      expect(readLine(line)).toHaveLength(4);
      expect(line.length).toBeLessThanOrEqual(MOST);
    }
  });
  it('refuses everything else', () => {
    for (const bad of ['', 'lesson 0 started', 'lesson 25 started', 'lesson 07 started', 'lesson 1 started ', 'lesson 1 Started', 'lesson 1 deleted', 'lesson 1 started\nlesson 2 started', 'part 1', 'part 7 how=right', 'part 1 how=great', 'part 1 name=sam', 'part 1 how=right how=right', 'part 1 how=right coded=never', "lesson 1 started'; DROP TABLE totals", '{}', `lesson 1 ${'x'.repeat(100)}`]) expect(readLine(bad), bad).toBeNull();
  });
});

describe('the limit on repeats', () => {
  it('stops one place at the limit, not another place, and starts again after an hour', () => {
    const r = new Repeats();
    for (let i = 0; i < SAME; i++) expect(r.allow(HOUR, 'a', 'x')).toBe(true);
    expect(r.allow(HOUR, 'a', 'x')).toBe(false);
    expect(r.allow(HOUR, 'a', 'y')).toBe(true);
    expect(r.allow(HOUR, 'b', 'x')).toBe(true);
    expect(r.allow(2 * HOUR, 'a', 'x')).toBe(true);
  });
  it('also has a limit for everything from one place', () => {
    const r = new Repeats();
    let ok = 0;
    for (let i = 0; i < ALL * 2; i++) if (r.allow(HOUR, 'a', `line ${i % 40}`)) ok++;
    expect(ok).toBe(ALL);
  });
});

describe('my numbers', () => {
  const rows = [
    { day: '2027-01-03', what: 'lesson 1 started', n: 4 }, { day: '2027-01-04', what: 'lesson 1 started', n: 4 }, { day: '2027-01-04', what: 'lesson 1 finished', n: 3 },
    { day: '2027-01-05', what: 'lesson 1 finished with the answer shown', n: 1 }, { day: '2027-01-05', what: 'part 1 sent', n: 2 }, { day: '2027-01-05', what: 'part 1 how=hard', n: 1 },
  ];
  it('adds up lessons, parts and weeks', () => {
    const s = summary(rows);
    expect(s.lessons[0]).toMatchObject({ n: 1, started: 8, finished: 3, shown: 1 });
    expect(s.weeks).toEqual([{ start: '2027-01-04', started: 4, finished: 3, shown: 1, sent: 2 }, { start: '2026-12-28', started: 4, finished: 0, shown: 0, sent: 0 }]);
    expect(s.parts[0]).toMatchObject({ sent: 2, answers: [[0, 0, 0], [0, 0, 0], [0, 0, 1]] });
    expect([percent(4, 8), percent(0, 0)]).toEqual(['50%', '-']);
    expect([week('2027-01-03'), week('2027-01-04')]).toEqual(['2026-12-28', '2027-01-04']);
  });
  it('writes a page and a file with the same totals, and never says students', () => {
    const html = page(rows, '2027-01-05'), file = csv(rows);
    expect(html).toContain('<th scope="row">1. Make it move</th><td>8</td><td>3</td><td>1</td><td>50%</td>');
    expect(html).toContain('lessons finished'); expect(html).toContain('answers sent');
    expect(html).not.toMatch(/student|<script/i);
    expect(file.trim().split('\r\n')).toHaveLength(rows.length + 1);
    expect(file).toContain('2027-01-05,2027-01-04,part,1,Make it move,How was it?,Too hard,1');
  });
  it('has no key in any file', () => { for (const f of ['counter/wrangler.jsonc', 'docs/COUNTING.md']) expect(readFileSync(f, 'utf8')).not.toMatch(/NUMBERS_KEY["']?\s*[:=]\s*["'][^"']/); });
});

/** The browser's side, with a made-up browser and a counter that can be up, down, full or slow to say so. */
describe('counting in the browser', () => {
  let saved: Map<string, string>, sent: string[], up: 'up' | 'down' | 'full' | 'lost', nav: Record<string, unknown>;
  const open = async (origin = LIVE) => { vi.resetModules(); vi.stubGlobal('location', { origin, hostname: new URL(origin).hostname }); return import('../src/count/count'); };
  const rest = async () => { for (let i = 0; i < 40; i++) await Promise.resolve(); };
  const lines = () => (JSON.parse(saved.get(KEY) ?? '{}') as { lines?: Record<string, string> }).lines ?? {};
  const wait = (ms: number) => vi.setSystemTime(Date.now() + ms);
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] });
    saved = new Map(); sent = []; up = 'up'; nav = { onLine: true, webdriver: false };
    vi.stubGlobal('localStorage', { getItem: (k: string) => saved.get(k) ?? null, setItem: (k: string, v: string) => { saved.set(k, v); } });
    vi.stubGlobal('navigator', nav);
    vi.stubGlobal('addEventListener', () => undefined);
    vi.stubGlobal('fetch', async (url: string, o: RequestInit) => {
      if (!url.startsWith(`${counter.address}/v1/`) || o.credentials !== 'omit' || o.referrerPolicy !== 'no-referrer' || o.headers) throw new Error('not allowed');
      if (up === 'down') throw new TypeError('no answer');
      if (!o.body) return new Response(null, { status: 204 });
      if (up === 'full') return new Response(null, { status: 429 });
      sent.push(o.body as string);
      if (up === 'lost') throw new TypeError('the reply was lost');
      return new Response(null, { status: 204 });
    });
  });
  afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

  it('sends each thing once, also after a refresh', async () => {
    for (let i = 0; i < 2; i++) { const c = await open(); c.startCounting(); c.lessonStarted(1, false); await rest(); c.lessonStarted(1, false); await rest(); c.lessonFinished(1); await rest(); c.lessonFinished(1); await rest(); }
    expect(sent).toEqual(['lesson 1 started', 'lesson 1 finished']);
  });
  it('counts a lesson finished with the answer shown apart, and never as both', async () => {
    const c = await open(); c.lessonStarted(2, false); await rest(); c.answerShown(2, false); await rest(); c.lessonFinished(2); await rest(); c.lessonFinished(2); await rest();
    expect(sent).toEqual(['lesson 2 started', 'lesson 2 finished with the answer shown']);
  });
  it('leaves out lessons finished before', async () => { const c = await open(); c.lessonStarted(1, true); c.answerShown(1, true); await rest(); expect(sent).toEqual([]); expect(saved.size).toBe(0); });
  it('waits for a connection without using up a try', async () => {
    nav.onLine = false;
    const c = await open(); c.lessonStarted(1, false); await rest(); wait(HOUR); await c.send(); expect(sent).toEqual([]);
    nav.onLine = true; await c.send(); expect(sent).toEqual(['lesson 1 started']);
  });
  it('tries once more, later, when the counter is down, and then lets it go', async () => {
    up = 'down';
    let c = await open(); c.lessonStarted(1, false); await rest(); expect(lines()).toEqual({ 'lesson 1 started': 'again' });
    up = 'up'; await c.send(); expect(sent).toEqual([]); // Too soon.
    wait(6 * 60_000); c = await open(); await c.send(); expect(sent).toEqual(['lesson 1 started']);
    up = 'down'; c.lessonStarted(2, false); await rest(); wait(6 * 60_000); await c.send(); up = 'up'; wait(6 * 60_000); await c.send();
    expect(sent).toEqual(['lesson 1 started']);
  });
  it('tries again after "too many", and never after a reply that was lost', async () => {
    up = 'full'; const c = await open(); c.lessonStarted(1, false); await rest(); up = 'up'; wait(6 * 60_000); await c.send(); expect(sent).toEqual(['lesson 1 started']);
    up = 'lost'; c.lessonStarted(2, false); await rest(); up = 'up'; wait(6 * 60_000); await c.send(); expect(sent).toEqual(['lesson 1 started', 'lesson 2 started']);
  });
  it('stops with the switch, and drops what was waiting', async () => {
    nav.onLine = false;
    const c = await open(); c.lessonStarted(1, false); await rest(); c.setCountingOff(true); nav.onLine = true;
    await c.send(); c.lessonStarted(2, false); c.answerShown(2, false); c.lessonFinished(2); await rest();
    expect(sent).toEqual([]); expect(c.mayAsk(1, 4)).toBeNull(); expect(c.offOnly()).toBe('{"off":true}');
    c.setCountingOff(false); c.lessonStarted(3, false); await rest(); expect(sent).toEqual(['lesson 3 started']);
  });
  it.each([['Global Privacy Control', { globalPrivacyControl: true }], ['Do Not Track', { doNotTrack: '1' }], ['a browser run by a program', { webdriver: true }]])('counts nothing with %s', async (_, more) => {
    Object.assign(nav, more); const c = await open(); c.startCounting(); c.lessonStarted(1, false); c.lessonFinished(4); await rest(); expect(sent).toEqual([]); expect(saved.size).toBe(0); expect(c.mayAsk(1, 4)).toBeNull();
  });
  it('counts nothing in booth mode', async () => { const c = await open(); c.boothOpen(); c.lessonStarted(1, false); await rest(); expect(sent).toEqual([]); });
  it.each(['http://localhost:5173', 'https://nebula-academy-git-x-y.vercel.app', 'https://someone.github.io', 'https://nebula-academy.app.example.com'])('counts nothing at %s', async (at) => {
    const c = await open(at); c.startCounting(); c.lessonStarted(1, false); c.lessonFinished(4); c.answered(1, { how: 'right' }); await rest(); expect(sent).toEqual([]); expect(lines()).toEqual({});
  });
  it('counts nothing when this browser cannot remember it', async () => {
    vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => { throw new Error('full'); } }); const c = await open(); c.lessonStarted(1, false); await rest(); expect(sent).toEqual([]);
  });
  it('asks once after a part that was finished here, and sends only taps', async () => {
    const c = await open(); expect(c.mayAsk(1, 4)).toBeNull();
    c.lessonFinished(4); await rest(); expect(c.mayAsk(1, 4)).toBe('yes');
    c.answered(1, { how: 'hard' }); await rest(); expect(c.mayAsk(1, 4)).toBeNull();
    c.answered(1, { how: 'easy' }); c.answered(2, null); await rest(); expect(sent).toEqual(['lesson 4 finished', 'part 1 how=hard']);
  });
});
