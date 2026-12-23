import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import path from '../content/club/path.json';
import startJson from '../content/club/start.json';
import ideas from '../content/club/ideas.json';
import brokenLines from './broken-lines.json';
import sharedLines from '../content/club/lines.json';
import { fill, withoutComments } from '../src/club/facts';
import { explainLine } from '../src/club/lines';
import { driverScreen, judge, runClub } from '../src/club/run';
import { mixed } from '../src/club/order';
import { pathway } from '../src/content/loader';
import type { Activity, ClubLesson, Verdict } from '../src/club/types';

/* Every Club Path lesson, held to what docs/ADDING_A_LESSON.md promises. */

const ROOT = new URL('../content/club/', import.meta.url).pathname;
const ready = path.path.filter((s) => s.ready);
const read = (dir: string, f: string) => readFileSync(`${ROOT}${dir}/${f}`, 'utf8');

/** Which help each wrong answer must get. A wrong answer with no entry here fails the test. */
const EXPECTED: Record<string, string> = {
  '01 wrong-one-wheel': 'left-only', '01 wrong-seconds': 'seconds', '01 wrong-too-far': 'wall', '01 wrong-backwards': 'backwards', '01 wrong-short': 'short',
  '01 wrong-change-one': 'turned', '01 wrong-change-more': 'further',
  '02 wrong-no-minus': 'no-minus', '02 wrong-no-wait': 'no-wait', '02 wrong-one-side': 'one-side', '02 wrong-no-stop': 'no-stop', '02 wrong-change-longer-rest': 'rest', '02 wrong-change-too-far': 'too-far',
  '04 wrong-short-first': 'short-first', '04 wrong-turn-last': 'turn-last', '04 wrong-turn-right': 'turned-right', '04 wrong-no-stop': 'no-stop', '04 wrong-change-both-minus': 'both-minus', '04 wrong-change-both-plus': 'both-plus',
  '05 wrong-tired': 'tired', '05 wrong-no-name': 'no-name', '05 wrong-double': 'double', '05 wrong-spelling': 'spelling', '05 wrong-too-far': 'past', '05 wrong-change-one-move': 'one-move', '05 wrong-change-longer': 'too-far',
  '07 wrong-if': 'if-once', '07 wrong-sign': 'never', '07 wrong-semicolon': 'stray-semicolon', '07 wrong-longer-sleep': 'fixed-time', '07 wrong-too-soon': 'too-soon', '07 wrong-zero': 'hit', '07 wrong-change-bigger': 'too-soon', '07 wrong-change-zero': 'hit',
  '08 wrong-no-minus': 'no-minus', '08 wrong-left-stick-twice': 'wrong-stick', '08 wrong-no-else': 'no-off', '08 wrong-no-intake': 'no-intake', '08 wrong-always-on': 'always-on', '08 wrong-change-zero': 'still',
  '09 wrong-never-called': 'never-called', '09 wrong-not-written': 'not-written', '09 wrong-no-void': 'no-void', '09 wrong-park-first': 'park-first', '09 wrong-swapped-moves': 'missed', '09 wrong-no-stop-between': 'no-slide-time', '09 wrong-change-first': 'order', '09 wrong-change-no-brackets': 'no-brackets',
  '10 wrong-only-launch': 'park', '10 wrong-only-park': 'launch', '10 wrong-no-else': 'no-else', '10 wrong-too-far': 'past', '10 wrong-touched-the-rest': 'too-many', '10 wrong-change-still-short': 'still-short', '10 wrong-change-two-things': 'too-many',
  '03 wrong-first-only': 'method-name', '03 wrong-two-of-three': 'part-name', '03 wrong-deleted-line': 'deleted',
  '03 wrong-change-colon': 'still-semicolon', '03 wrong-change-deleted': 'deleted',
  '06 wrong-no-else': 'no-off', '06 wrong-sign': 'backwards', '06 wrong-too-high': 'never', '06 wrong-too-low': 'too-low',
  '06 wrong-stray-semicolon': 'stray-semicolon', '06 wrong-sleep': 'fixed-wait', '06 wrong-change-higher': 'too-high',
};

for (const stop of ready) {
  const lesson = JSON.parse(read(stop.dir, 'lesson.json')) as ClubLesson;
  const files = readdirSync(ROOT + stop.dir);
  const n = stop.dir.slice(0, 2);
  const run = (activity: Activity, source: string): Verdict => judge(source, lesson.scene, activity, read(stop.dir, activity.code));
  const activityOf = (f: string) => (f.includes('change') ? lesson.change : lesson.build);

  describe(`club lesson ${n}: ${lesson.title}`, () => {
    it('matches its place on the path', () => {
      expect(lesson.id).toBe(stop.id);
      expect(lesson.title).toBe(stop.title);
    });

    it.each(files.filter((f) => f.startsWith('solution')))('%s passes', (f) => {
      const v = run(activityOf(f), read(stop.dir, f));
      expect(v.run.error).toBeNull();
      expect(v.goals.filter((g) => !g.met)).toEqual([]);
      expect(v.passed).toBe(true);
      expect(v.done).not.toMatch(/[{]\w+[}]/);
    });

    it.each(['change', 'build'] as const)('the %s starter does not pass, and gets help', (which) => {
      const v = run(lesson[which], read(stop.dir, lesson[which].code));
      expect(v.passed).toBe(false);
      expect(v.help?.id).not.toBe('goal');
    });

    it('explains a loop that never ends', () => {
      const v = run(lesson.build, read(stop.dir, 'solution.java').replace(/waitForStart\(\);/, 'waitForStart(); while (true) { }'));
      expect(v.passed).toBe(false);
      expect(v.help?.attempt).toBe(v.run.error?.fix);
    });

    it('has at least two wrong answers', () => {
      expect(files.filter((f) => f.startsWith('wrong-') && !f.includes('change')).length).toBeGreaterThanOrEqual(2);
    });

    it.each(files.filter((f) => f.startsWith('wrong-')))('%s fails and gets help that fits', (f) => {
      const v = run(activityOf(f), read(stop.dir, f));
      expect(v.passed).toBe(false);
      expect(v.help?.id).toBe(EXPECTED[`${n} ${f.replace('.java', '')}`]);
      expect(`${v.help!.say} ${v.help!.attempt}`).not.toMatch(/[{]\w+[}]/);
    });

    it('asks questions with one right answer, and answers every choice', () => {
      for (const q of [lesson.predict, lesson.say, lesson.review]) {
        expect(q.options.filter((o) => o.correct)).toHaveLength(1);
        for (const o of q.options) expect(o.says.length).toBeGreaterThan(10);
      }
    });

    it('names help, ideas and files that exist, with three hints', () => {
      const known = new Set(ideas.map((i) => i.id));
      for (const id of lesson.ideas) expect(known).toContain(id);
      for (const a of [lesson.change, lesson.build]) {
        expect(a.hints).toHaveLength(3);
        expect(files).toContain(a.code);
        if (a.worked) expect(files).toContain(a.worked.code);
        for (const h of a.help) if (h.idea) expect(known).toContain(h.idea);
      }
      expect(lesson.build.worked).toBeDefined();
    });

    it('explains every line a learner can see', () => {
      for (const f of files.filter((x) => x.endsWith('.java') && !x.startsWith('wrong') && !x.startsWith('solution-'))) {
        for (const line of read(stop.dir, f).split('\n')) {
          if (line.trim()) expect(explainLine(line, lesson.lines, sharedLines), `${f}: ${line}`).not.toBeNull();
        }
      }
    });
  });
}

describe('the optional cards at the end', () => {
  const dir = '07-keep-checking';
  const l7 = JSON.parse(read(dir, 'lesson.json')) as ClubLesson;
  const shows = (code: string) => { const v = judge(code, l7.scene, l7.build, read(dir, l7.build.code)); expect(v.passed).toBe(true); return driverScreen(v.run); };
  const lines = l7.more!.code!.split('\n');

  it('lesson 7: the two lines show a live number, and the page can tell when they do not', () => {
    const done = read(dir, 'solution-telemetry.java');
    for (const line of lines) expect(done).toContain(line);
    expect(shows(done)).toBe('live');
    expect(shows(done.replace(lines[1]!, ''))).toBe('nothing');
    expect(shows(read(dir, 'solution.java'))).toBe('nothing');
    expect(shows(read(dir, 'solution.java').replace('waitForStart();', `waitForStart(); ${lines.join(' ')}`))).toBe('still');
  });

  it('every link goes to a lesson that exists', () => {
    const ids = new Set(pathway.tiers.flatMap((t) => t.lessons.map((l) => `#/lesson/${l.id}`)));
    for (const s of ready) for (const link of (JSON.parse(read(s.dir, 'lesson.json')) as ClubLesson).more?.links ?? []) expect(ids).toContain(link.href);
  });
});

describe('answers cannot be guessed from how they look', () => {
  const lessons = ready.map((s) => JSON.parse(read(s.dir, 'lesson.json')) as ClubLesson);
  const all = lessons.flatMap((l) => [l.predict, l.say, l.review].map((q) => ({ l, q })));

  it.each(all.map(({ l, q }) => [`${l.id}: ${q.ask}`, q] as const))('%s', (_, q) => {
    const right = q.options.find((o) => o.correct)!.text.length;
    const wrong = q.options.filter((o) => !o.correct).map((o) => o.text.length);
    expect(q.options.length).toBeGreaterThanOrEqual(3);
    // The right one is not the odd one out for length, either way.
    expect(right).toBeLessThanOrEqual(Math.max(...wrong) * 1.25);
    expect(right).toBeGreaterThanOrEqual(Math.min(...wrong) * 0.7);
  });

  it('puts the right answer in every place, and in the same place each visit', () => {
    const places = all.map(({ l, q }) => mixed(q.options, `${l.id}/${q.ask}`).findIndex((m) => m.option.correct));
    expect(all.map(({ l, q }) => mixed(q.options, `${l.id}/${q.ask}`).findIndex((m) => m.option.correct))).toEqual(places);
    for (const p of [0, 1, 2]) {
      const share = places.filter((x) => x === p).length / places.length;
      expect(share, places.join(' ')).toBeGreaterThan(0.1);
      expect(share, places.join(' ')).toBeLessThan(0.6);
    }
  });
});

describe('club content', () => {
  it('keeps the voice rules', () => {
    const texts: string[] = [];
    const walk = (v: unknown): void => {
      if (typeof v === 'string') texts.push(v);
      else if (v && typeof v === 'object') Object.values(v).forEach(walk);
    };
    [path, startJson, ideas, sharedLines, ...ready.map((s) => JSON.parse(read(s.dir, 'lesson.json')))].forEach(walk);
    for (const t of texts) {
      expect(t).not.toMatch(/\b(simply|just|easy|easily|obviously|certified|centimetre)\b/i);
      for (const sentence of t.split(/[.?!]\s/)) expect(sentence.split(/\s+/).length, sentence).toBeLessThanOrEqual(30);
    }
  });

  it('sends every start answer to a finished lesson', () => {
    const done = new Set(ready.map((s) => s.id));
    const targets = [...startJson.choices.flatMap((c) => ('lesson' in c ? [c.lesson] : [])), ...startJson.questions.map((q) => q.lesson), startJson.allRight.lesson, ...ideas.map((i) => i.lesson)];
    for (const id of targets) expect(done).toContain(id);
    expect(startJson.questions.length).toBeLessThanOrEqual(5);
    for (const q of startJson.questions) expect(q.options.filter((o) => 'correct' in o)).toHaveLength(1);
  });

  it('only lists a lesson as ready when its folder is there', () => {
    expect(path.path).toHaveLength(10);
    for (const s of path.path) expect(existsSync(`${ROOT}${s.dir}/lesson.json`)).toBe(s.ready);
  });
});

describe('programs that are broken on purpose', () => {
  it.each(Object.entries(brokenLines))('%s stops at the line real javac names', (file, line) => {
    const [dir, name] = file.split('/') as [string, string];
    const lesson = JSON.parse(read(dir, 'lesson.json')) as ClubLesson;
    expect(runClub(read(dir, name), lesson.scene).error?.line).toBe(line);
  });
});

describe('explain this line', () => {
  const book = [{ match: '*.setPower(*);', says: '$1 gets $2.' }];
  it('follows what the learner typed, whatever the spacing', () => {
    expect(explainLine('  leftDrive.setPower( 0.75 ) ; // go', book)).toBe('leftDrive gets 0.75.');
  });
  it('says nothing about a blank or unknown line', () => {
    expect(explainLine('   ', book)).toBeNull();
    expect(explainLine('int x = 3;', book)).toBeNull();
  });
});

describe('LEAVE', () => {
  it('is only for a robot that began at the wall', () => {
    const l6 = JSON.parse(read('06-make-a-decision', 'lesson.json')) as ClubLesson;
    expect(runClub(read('06-make-a-decision', 'show.java'), l6.scene).frames[0]!.game!.score.leave).toBe(0);
    expect(runClub(read('06-make-a-decision', 'show.java'), l6.scene).frames.at(-1)!.game!.score.leave).toBe(0);
  });
});

describe('the recording', () => {
  const lesson = JSON.parse(read('01-make-it-move', 'lesson.json')) as ClubLesson;
  const source = read('01-make-it-move', 'show.java');

  it('notes each line in order, with the motors as they were', () => {
    const r = runClub(source, lesson.scene);
    const lines = r.steps.map((s) => source.split('\n')[s.line - 1]!.trim());
    expect(lines.slice(2)).toEqual(['waitForStart();', 'leftDrive.setPower(0.5);', 'rightDrive.setPower(0.5);', 'sleep(1000);', 'leftDrive.setPower(0);', 'rightDrive.setPower(0);']);
    expect(r.steps[4]!.motors.leftDrive!.power).toBe(0.5);
    expect(r.steps[4]!.motors.rightDrive!.power).toBe(0);
    expect(r.steps[6]!.t - r.steps[5]!.t).toBe(1000);
  });

  it('remembers what each if answered', () => {
    const l6 = JSON.parse(read('06-make-a-decision', 'lesson.json')) as ClubLesson;
    const code = read('06-make-a-decision', 'show.java');
    const at = code.split('\n').findIndex((l) => l.includes('if (speed')) + 1;
    const answers = runClub(code, l6.scene).steps.filter((s) => s.line === at).map((s) => s.answer);
    expect(answers[0]).toBe(false);
    expect(answers).toContain(true);
  });

  it('is the same every time', () => {
    expect(runClub(source, lesson.scene)).toEqual(runClub(source, lesson.scene));
  });

  it('comes back from a loop that never ends', () => {
    const stuck = source.replace('sleep(1000);', 'while (true) { }');
    expect(runClub(stuck, lesson.scene).error?.kind).toBe('limit');
  });

  it('is not fooled by the right words in a comment or on the screen', () => {
    const l6 = JSON.parse(read('06-make-a-decision', 'lesson.json')) as ClubLesson;
    const start = read('06-make-a-decision', 'start.java');
    const talk = start.replace('pollenServo.setPower(1);', 'telemetry.addData("if (speed > 1900)", 4); telemetry.update(); pollenServo.setPower(1); // } else { pollenServo.setPower(0);');
    expect(judge(talk, l6.scene, l6.build, start).passed).toBe(false);
  });

  it('fills facts into a sentence and leaves other braces alone', () => {
    expect(fill('went {forwardCm} cm, put { } here', { forwardCm: 24 })).toBe('went 24 cm, put { } here');
    expect(withoutComments('a = "// no"; // yes')).toBe('a = "// no";       ');
  });
});
