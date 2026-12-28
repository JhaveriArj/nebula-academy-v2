import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import checkJson from '../content/learn/check.json';
import courseJson from '../content/learn/course.json';
import moved from '../content/learn/moved.json';
import brokenLines from './broken-lines.json';
import sharedLines from '../content/learn/lines.json';
import { explainLine } from '../src/club/lines';
import { mixed } from '../src/club/order';
import { judge, runClub } from '../src/club/run';
import type { Activity, Question, Trial } from '../src/club/types';
import type { Course, LearnLesson, Task } from '../src/learn/types';
import { HARD_WORDS, JAVA_IDEAS, ROBOT_PARTS, shown } from './helpers/ideas';

/* The course, held to what docs/ADDING_A_LESSON.md promises. */

const ROOT = new URL('../content/learn/', import.meta.url).pathname;
const course = courseJson as Course;
const ready = course.lessons.filter((l) => l.ready);
const read = (dir: string, f: string) => readFileSync(`${ROOT}${dir}/${f}`, 'utf8');
const lessons = ready.map((stop) => ({ stop, lesson: JSON.parse(read(stop.dir, 'lesson.json')) as LearnLesson, files: readdirSync(ROOT + stop.dir) }));

/** Every sentence a learner reads, with the place it came from. Patterns, code and file names are left out. */
function sentences(v: unknown, at = ''): [string, string][] {
  if (typeof v === 'string') return [[at, v]];
  if (!v || typeof v !== 'object') return [];
  return Object.entries(v).flatMap(([k, x]) => (['code', 'when', 'match', 'id', 'trial', 'scene', 'trials', 'look'].includes(k) ? [] : sentences(x, `${at}/${k}`)));
}
const words = (t: string) => t.replace(/\[\[([^\]|]+)(?:\|[^\]]+)?\]\]/g, '$1').split(/\s+/).filter(Boolean).length;
const has = (text: string, word: string) => new RegExp(`(?<![\\w])${word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\w])`, /[A-Z]/.test(word) ? '' : 'i').test(text);

for (const { stop, lesson, files } of lessons) {
  const { scene } = lesson;
  const small: Task = { ...lesson.build, hints: [], ...lesson.build.small };
  const tasks: Record<string, Task> = { change: lesson.change, build: lesson.build, small, ...Object.fromEntries(lesson.end.practice.map((p, i) => [`practice-${i}`, p])) };
  /** solution-change-x.java and wrong-change-x.java belong to change, and so on. No name means build. */
  const taskOf = (f: string) => tasks[Object.keys(tasks).find((t) => f.includes(`-${t}`)) ?? 'build']!;
  const run = (a: Task, source: string) => judge(source, scene, a as Activity, read(stop.dir, a.code));
  const before = course.lessons.filter((l) => l.n <= stop.n);

  describe(`lesson ${stop.n}: ${stop.title}`, () => {
    it('is the lesson its folder says', () => expect(lesson.id).toBe(stop.id));

    it('has a right answer for every task', () => {
      for (const name of Object.keys(tasks)) expect(files.filter((f) => f.startsWith('solution') && taskOf(f) === tasks[name]), name).not.toHaveLength(0);
    });
    it.each(files.filter((f) => f.startsWith('solution')))('%s passes', (f) => {
      const v = run(taskOf(f), read(stop.dir, f));
      expect(v.run.error).toBeNull();
      expect(v.goals.filter((g) => !g.met)).toEqual([]);
      expect(v.done).not.toMatch(/[{]\w+[}]/);
    });

    it.each(Object.keys(tasks))('the %s starter does not pass yet, and is told why', (name) => {
      const v = run(tasks[name]!, read(stop.dir, tasks[name]!.code));
      expect(v.passed).toBe(false);
      expect(v.works).toBe(false);
      // A Java error is explained by the translator, everything else by the lesson.
      expect(['error', ...tasks[name]!.help.map((h) => h.id)]).toContain(v.help?.id);
    });

    const wrong = files.filter((f) => f.startsWith('wrong-'));
    it('has at least three wrong answers to Build, with different reasons', () => {
      const ids = wrong.filter((f) => taskOf(f) === lesson.build).map((f) => run(lesson.build, read(stop.dir, f)).help).map((h) => (h?.id === 'error' ? h.say.replace(/\d+/g, '') : h?.id));
      expect(new Set(ids).size).toBeGreaterThanOrEqual(3);
    });
    /* The first line of a wrong answer names the reason it must get: // gets: no-minus */
    it.each(wrong)('%s fails, and gets the reason it names', (f) => {
      const source = read(stop.dir, f);
      const v = run(taskOf(f), source);
      expect(v.passed).toBe(false);
      expect(v.help?.id).toBe(/^\/\/ gets: (\S+)/.exec(source)?.[1]);
      if (v.run.error) expect(v.help!.say).toContain(v.run.error.headline); else expect(v.help!.why!.length).toBeGreaterThan(10);
      expect(v.right.length).toBeGreaterThan(10);
      expect(v.goals.some((g) => !g.met)).toBe(true);
      expect(`${v.right} ${v.help!.say} ${v.help!.why} ${v.help!.attempt}`).not.toMatch(/[{]\w+[}]/);
    });
    const works = files.filter((f) => f.startsWith('works-'));
    if (works.length) it.each(works)('%s does the job another way, so it counts', (f) => {
      const v = run(taskOf(f), read(stop.dir, f));
      expect(v).toMatchObject({ works: true, passed: false, help: null });
      expect(v.idea!.length).toBeGreaterThan(20);
    });
    it('has a line for hint 2 to point at, and an answer explained at the end', () => {
      for (const [name, t] of Object.entries(tasks)) {
        if (name === 'small' && !lesson.build.small.hints || name.startsWith('practice')) continue;
        expect(t.look, name).toBeDefined();
        if (t.look) expect(read(stop.dir, t.code).replace(/\s+/g, ''), `${name}: ${t.look}`).toContain(t.look.replace(/\s+/g, ''));
      }
    });

    it('explains a loop that never ends', () => {
      const f = files.find((x) => x === 'solution.java')!;
      const v = run(lesson.build, read(stop.dir, f).replace(/waitForStart\(\);/, 'waitForStart(); while (true) { }'));
      expect(v.passed).toBe(false);
      expect(v.help?.attempt).toBe(v.run.error?.fix);
    });

    it('what Try it and Guess say about the run is measured, not made up', () => {
      for (const s of [lesson.tryIt, lesson.guess]) {
        const r = runClub(read(stop.dir, s.code), scene, '', { name: 'this run', ...s.trial } as Trial);
        for (const t of [('what' in s ? s.what : s.saw), ...('options' in s ? s.options.map((o) => o.says) : [])]) for (const [, fact] of t.matchAll(/\{(\w+)\}/g)) expect(Object.keys(r.facts)).toContain(fact);
      }
    });

    it('uses only what has been taught', () => {
      const taught = new Set(before.flatMap((l) => l.teaches.java));
      const parts = new Set(before.flatMap((l) => l.teaches.parts));
      const setUp = taught.has('hardware-map');
      for (const f of files.filter((x) => x.endsWith('.java') && !/^(wrong|works)-/.test(x))) {
        const code = shown(read(stop.dir, f), setUp).split('\n').filter((l) => !(lesson.notYet ?? []).some((n) => explainLine(l, [n]) !== null)).join('\n');
        const uses = Object.entries(JAVA_IDEAS).filter(([id, re]) => re.test(code) && !(id === 'call' && f.startsWith('broken'))).map(([id]) => id);
        expect(uses.filter((id) => !taught.has(id)), `${f} uses these before they are taught`).toEqual([]);
        expect(ROBOT_PARTS.filter((p) => has(code, p) && !parts.has(p)), `${f} uses these robot parts before they are introduced`).toEqual([]);
      }
      const known = lessons.filter((l) => l.stop.n <= stop.n).flatMap((l) => Object.keys(l.lesson.words)).map((w) => w.toLowerCase());
      for (const [at, text] of sentences(lesson)) {
        for (const w of HARD_WORDS) if (has(text, w)) expect(known.some((k) => k === w.toLowerCase() || `${k}s` === w.toLowerCase() || k === `${w.toLowerCase()}s`), `${at} says "${w}" before any lesson's words explain it: ${text}`).toBe(true);
      }
    });

    it('teaches what the course says it does', () => {
      const all = files.filter((x) => x.endsWith('.java') && !/^(wrong|works)-/.test(x)).map((f) => read(stop.dir, f)).join('\n');
      for (const id of stop.teaches.java) expect(JAVA_IDEAS[id]!.test(all), id).toBe(true);
      for (const p of stop.teaches.parts) expect(has(all, p) || has(JSON.stringify(lesson), p), p).toBe(true);
    });

    it('gets to the robot fast: no more than 60 words before something to do', () => {
      const texts = { tryIt: `${lesson.tryIt.title} ${lesson.tryIt.says}`, guess: `${lesson.guess.title} ${lesson.guess.says} ${lesson.guess.rows.map((r) => r.says).join(' ')} ${lesson.guess.ask}`, ...Object.fromEntries(Object.entries(tasks).map(([k, t]) => [k, `${t.title} ${t.ask}`])) };
      for (const [k, t] of Object.entries(texts)) expect(words(t), k).toBeLessThanOrEqual(60);
    });

    it('opens a meaning for every marked word, and marks every new one', () => {
      const text = sentences(lesson).filter(([at]) => !at.startsWith('/words')).map(([, t]) => t).join(' ');
      const marked = [...text.matchAll(/\[\[([^\]]+)\]\]/g)].map((m) => m[1]!.split('|').at(-1)!);
      for (const w of marked) expect(Object.keys(lesson.words)).toContain(w);
      for (const w of Object.keys(lesson.words)) expect(marked, `[[${w}]] is never marked in a sentence`).toContain(w);
      // Only these sentences can open a meaning.
      for (const [at, t] of sentences(lesson)) if (t.includes('[[')) expect(at).toMatch(/^\/(tryIt\/says|guess\/says|change\/ask|build\/ask|build\/small\/ask|end\/list\/says|end\/practice\/\d\/ask)$/);
    });

    it('says what they learned and what is next', () => {
      expect(lesson.end.learned).toMatch(/^You just learned /);
      expect(lesson.end.next).toMatch(stop.n === course.lessons.length ? /./ : /^Next you will use it to /);
      expect(lesson.end.practice.length).toBeGreaterThanOrEqual(1);
    });

    it('asks questions with one right answer that does not stand out', () => {
      for (const q of [lesson.guess, lesson.review] as Question[]) {
        expect(q.options.length).toBeGreaterThanOrEqual(3);
        expect(q.options.filter((o) => o.correct)).toHaveLength(1);
        for (const o of q.options) expect(o.says.length).toBeGreaterThan(10);
        const right = q.options.find((o) => o.correct)!.text.length;
        const others = q.options.filter((o) => !o.correct).map((o) => o.text.length);
        expect(right, q.ask).toBeLessThanOrEqual(Math.max(...others) * 1.25);
        expect(right, q.ask).toBeGreaterThanOrEqual(Math.min(...others) * 0.7);
      }
    });

    it('explains every line a learner can see', () => {
      for (const f of files.filter((x) => x.endsWith('.java') && !/^(wrong|works|solution)-/.test(x))) {
        for (const line of read(stop.dir, f).split('\n')) if (line.trim()) expect(explainLine(line, lesson.lines, sharedLines), `${f}: ${line}`).not.toBeNull();
      }
    });

    it('uses the club robot, and has three hints for each task', () => {
      expect(scene.robot === 'club' || scene.look === 'club').toBe(true);
      for (const t of [lesson.change, lesson.build]) { expect(t.hints).toHaveLength(3); }
      expect(files).toContain(lesson.build.worked.code);
    });

    it('keeps the voice rules', () => {
      for (const [at, t] of sentences(lesson)) {
        expect(t, at).not.toMatch(/\b(simply|just(?! learned)|easy|easily|obviously|certified|tier|Go deeper|Club Path)\b/i);
        expect(t, at).not.toMatch(/[—–]/);
        for (const s of t.split(/[.?!:]\s/)) expect(words(s), `${at}: ${s}`).toBeLessThanOrEqual(25);
      }
    });
  });
}

describe('the course', () => {
  it('numbers the lessons in order, part by part, with a project at the end of each', () => {
    expect(course.lessons.map((l) => l.n)).toEqual(course.lessons.map((_, i) => i + 1));
    expect(course.lessons.map((l) => l.part)).toEqual([...course.lessons.map((l) => l.part)].sort());
    for (const p of course.parts) expect(course.lessons.filter((l) => l.part === p.n).map((l) => l.project === true)).toEqual(course.lessons.filter((l) => l.part === p.n).map((_, i, all) => i === all.length - 1));
  });
  it('introduces each idea and robot part once', () => {
    for (const kind of ['java', 'parts'] as const) {
      const all = course.lessons.flatMap((l) => l.teaches[kind]);
      expect(new Set(all).size).toBe(all.length);
    }
    for (const id of course.lessons.flatMap((l) => l.teaches.java)) expect(Object.keys(JAVA_IDEAS)).toContain(id);
  });
  it('explains each word once', () => {
    const all = lessons.flatMap((l) => Object.keys(l.lesson.words).map((w) => w.toLowerCase()));
    expect(all.filter((w, i) => all.indexOf(w) !== i)).toEqual([]);
  });
  it('only lists a lesson as ready when its folder is there', () => {
    for (const l of course.lessons) if (l.ready) expect(existsSync(`${ROOT}${l.dir}/lesson.json`)).toBe(true);
  });
  it('sends every old lesson, and every answer of the check, to a lesson that exists', () => {
    const ids = course.lessons.map((l) => l.id);
    for (const to of Object.values(moved)) expect(ids).toContain(to);
    for (const l of course.lessons) for (const old of l.was.flat()) expect(Object.keys(moved)).toContain(old);
    for (const q of checkJson.questions) { expect(ids).toContain(q.lesson); expect(q.options.filter((o) => 'correct' in o)).toHaveLength(1); }
    expect(ids).toContain(checkJson.allRight.lesson);
  });
  it('puts the right answer in every place, not mostly in one', () => {
    if (ready.length < 12) return;
    const places = lessons.flatMap(({ lesson }) => [lesson.guess, lesson.review].map((q) => mixed(q.options, q.ask).findIndex((m) => m.option.correct)));
    for (const p of [0, 1, 2]) { const share = places.filter((x) => x === p).length / places.length; expect(share, places.join(' ')).toBeGreaterThan(0.15); expect(share, places.join(' ')).toBeLessThan(0.6); }
  });
  it('programs that are broken on purpose stop at the line real javac names', () => {
    for (const [file, line] of Object.entries(brokenLines)) {
      const [dir, name] = file.split('/') as [string, string];
      const l = lessons.find((x) => x.stop.dir === dir)!;
      expect(runClub(read(dir, name), l.lesson.scene).error?.line, file).toBe(line);
    }
  });
});
