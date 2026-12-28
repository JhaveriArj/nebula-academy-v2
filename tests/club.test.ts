import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { fill, withoutComments } from '../src/club/facts';
import { explainLine } from '../src/club/lines';
import { judge, runClub } from '../src/club/run';
import type { LearnLesson } from '../src/learn/types';

/* The part of the site that runs a program, records it and judges it. tests/learn.test.ts holds
   every lesson to it. */

const open = (dir: string) => {
  const read = (f: string) => readFileSync(new URL(`../content/learn/${dir}/${f}`, import.meta.url), 'utf8');
  return { read, lesson: JSON.parse(read('lesson.json')) as LearnLesson };
};
const first = open('01-make-it-move');
const choose = open('08-make-a-decision');
const job = open('24-your-first-team-job');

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

describe('the recording', () => {
  const source = first.read('show.java');
  const { scene } = first.lesson;

  it('notes each line in order, with the motors as they were', () => {
    const r = runClub(source, scene);
    const lines = r.steps.map((s) => source.split('\n')[s.line - 1]!.trim());
    const from = lines.indexOf('leftDrive.setPower(0.5);');
    expect(lines.slice(from)).toEqual(['leftDrive.setPower(0.5);', 'rightDrive.setPower(0.5);', 'sleep(1000);', 'leftDrive.setPower(0);', 'rightDrive.setPower(0);']);
    expect(r.steps[from + 1]!.motors.leftDrive!.power).toBe(0.5);
    expect(r.steps[from + 1]!.motors.rightDrive!.power).toBe(0);
    expect(r.steps[from + 3]!.t - r.steps[from + 2]!.t).toBe(1000);
  });

  it('remembers what each if answered', () => {
    const code = choose.read('solution.java');
    const at = code.split('\n').findIndex((l) => l.trim().startsWith('if (')) + 1;
    const answers = choose.lesson.build.trials!.map((t) => runClub(code, { ...choose.lesson.scene, ...(t.start ? { start: t.start } : {}) }).steps.find((s) => s.line === at)?.answer);
    expect(answers).toContain(true);
    expect(answers).toContain(false);
  });

  it('is the same every time', () => {
    expect(runClub(source, scene)).toEqual(runClub(source, scene));
  });

  it('comes back from a loop that never ends', () => {
    expect(runClub(source.replace('sleep(1000);', 'while (true) { }'), scene).error?.kind).toBe('limit');
  });

  it('stops on an import Android Studio would ask for', () => {
    const error = runClub(source.replace(/import .*DcMotor;\n/, ''), scene).error;
    expect(error?.headline).toMatch(/DcMotor/);
    expect(error?.raw).toMatch(/cannot find symbol/);
  });

  it('is not fooled by the right words in a comment or on the screen', () => {
    const { scene: at, build } = job.lesson;
    const start = job.read(build.code);
    const talk = start.replace(/waitForStart\(\);/, (m) => `${m} telemetry.addData("${withoutComments(job.read('solution.java')).match(/if \([^)]*\)/)?.[0] ?? 'if'}", 4); telemetry.update(); // pollenServo.setPower(1);`);
    expect(talk).not.toBe(start);
    expect(judge(talk, at, build, start).passed).toBe(false);
  });

  it('fills facts into a sentence and leaves other braces alone', () => {
    expect(fill('went {forwardCm} cm, put { } here', { forwardCm: 24 })).toBe('went 24 cm, put { } here');
    expect(withoutComments('a = "// no"; // yes')).toBe('a = "// no";       ');
  });
});

describe('a wait that is far too long', () => {
  const long = first.read('start.java').replace('setPower(0)', 'setPower(0.5)').replace('setPower(0)', 'setPower(0.5)');
  it('stops early and says how long it was', () => {
    const { scene, build } = first.lesson, { passed, help, run } = judge(long.replace('sleep(1000)', 'sleep(10500000)'), scene, build, long);
    expect(passed).toBe(false);
    expect(help).toMatchObject({ say: 'You told it to wait for 10,500 seconds.', attempt: 'Try a smaller number.' });
    expect(run.endedAtMs).toBeLessThan(3000);
  });
  it('a long wait that fits in the run is left alone', () => {
    expect(runClub(long.replace('sleep(1000)', 'sleep(9000)'), first.lesson.scene).error).toBeNull();
  });
});

describe('the line a message names', () => {
  const { scene, build } = first.lesson, good = first.read('solution.java');
  it.each([['a missing import', good.replace(/import .*DcMotor;\n/, '')], ['a missing }', good.replace(/\}\s*\}\s*$/, '}')], ['a missing ;', good.replace('sleep(2000);', 'sleep(2000)')]])('is the line marked in the code: %s', (_, code) => {
    const { help, run } = judge(code, scene, build, good);
    expect(run.error!.line).toBeGreaterThan(0);
    expect(help!.say).toContain(run.error!.headline);
    expect(help!.say).toMatch(new RegExp(`line ${run.error!.line}\\b`, 'i'));
  });
});
