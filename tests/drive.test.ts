import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import words from '../content/drive/drive.json';
import { buildScene, judge, runClub } from '../src/club/run';
import { startDriving } from '../src/runtime/java/interpreter';
import { clearDrive, driveKeys, FIRST_KEYS, offerScore, readDrive, setDriveKey } from '../src/progress/driveStore';
import { earned } from '../src/sim/biobuzz';
import { padFor, readsInput } from '../src/ui/drive/inputs';
import type { Activity, Scene } from '../src/club/types';

const read = (name: string) => readFileSync(`content/drive/${name}`, 'utf8');
const scene = words.scene as Scene;
const challenge = (n: number) => words.challenges[n - 1] as unknown as Activity;
const play = (code: string, n: number) => judge(code, scene, challenge(n), read(challenge(n).code));

describe('drive your code', () => {
  it('the first program drives, launches and picks up', () => {
    const run = runClub(read('free.java'), { ...scene, periodMs: 9000, pad: [{ from: 0.3, to: 0.6, hold: { left_stick_y: -1 } }, { from: 1, to: 8, hold: { a: true } }] });
    expect(run.error).toBeNull();
    expect(run.facts.tips).toBe(1);
    expect(run.facts.shotsShort).toBe(0);
    const pick = runClub(read('free.java'), { ...scene, start: { x: 70, y: 60, headingDeg: 0 }, preload: 0, loose: [{ x: 70, y: 110 }], periodMs: 2500, pad: [{ from: 0.2, to: 2, hold: { right_bumper: true, left_stick_y: -0.7 } }] });
    expect(pick.facts.held).toBe(1);
  });

  it.each([1, 2, 3, 4, 5])('challenge %i starts broken, and its answer works', (n) => {
    const broken = play(read(`start-${n}.java`), n);
    expect(broken.passed).toBe(false);
    expect(broken.help!.id).toBe('unchanged');
    const fixed = play(read(`solution-${n}.java`), n);
    expect(fixed.goals.filter((g) => !g.met)).toEqual([]);
    expect(fixed.passed).toBe(true);
  });

  const wrong = readdirSync('content/drive').filter((f) => f.startsWith('wrong-'));
  const says: Record<string, string> = {
    'wrong-2-always-slow.java': 'always', 'wrong-2-stays-slow.java': 'sticks',
    'wrong-3-too-low.java': 'short', 'wrong-3-too-high.java': 'none', 'wrong-3-sleep.java': 'sleep',
    'wrong-4-always-on.java': 'always', 'wrong-4-both-b.java': 'other',
    'wrong-5-only-read.java': 'unused', 'wrong-5-spins.java': 'spins', 'wrong-5-other-way.java': 'mirror',
  };
  it.each(wrong)('%s gets help about its own mistake', (file) => {
    const v = play(read(file), Number(file[6]));
    expect(v.passed).toBe(false);
    expect(v.help!.id).toBe(says[file]);
    expect(v.help!.say).not.toMatch(/[{}]/);
  });

  it('a slow mode written another way passes too', () => {
    const other = read('start-2.java').replace('* driveSpeed;', '* (gamepad1.left_bumper ? 0.3 : driveSpeed);');
    expect(play(other, 2).passed).toBe(true);
  });
});

describe('driving a program a little at a time', () => {
  const shell = (body: string, more = '') => read('free.java').replace(/ {8}waitForStart\(\);[\s\S]*$/, `        waitForStart();\n${body}\n    }\n${more}\n}\n`);
  const LOOP = 'while (opModeIsActive()) { frontLeft.setPower(-gamepad1.left_stick_y); backLeft.setPower(-gamepad1.left_stick_y); frontRight.setPower(-gamepad1.left_stick_y); backRight.setPower(-gamepad1.left_stick_y); }';
  function start(source: string) {
    const sim = buildScene(scene);
    const s = startDriving(source, { sim, maxSimMs: Number.MAX_SAFE_INTEGER, maxSteps: 200_000 });
    if (!('step' in s)) throw new Error(JSON.stringify(s.diagnostics));
    return { sim, s };
  }

  it.each([
    ['in runOpMode', shell(`        ${LOOP}`)],
    ['inside an if, as in the SDK samples', shell(`        if (opModeIsActive()) {\n            ${LOOP}\n        }`)],
    ['inside another loop', shell(`        while (opModeIsActive()) { while (opModeIsActive()) { double x = 1; ${LOOP} } }`)],
    ['in the program\'s own method', shell('        double p = 1;\n        go();').replace(/\n}\n$/, `\n    void go() { DcMotor frontLeft = hardwareMap.get(DcMotor.class, "frontLeft"); DcMotor backLeft = hardwareMap.get(DcMotor.class, "backLeft"); DcMotor frontRight = hardwareMap.get(DcMotor.class, "frontRight"); DcMotor backRight = hardwareMap.get(DcMotor.class, "backRight"); ${LOOP} }\n}\n`)],
  ])('answers the stick when the loop is %s', (_, source) => {
    const { sim, s } = start(source);
    for (let i = 0; i < 20; i++) expect(s.step()).toBe(true);
    expect(sim.timeMs).toBeLessThan(1000);
    expect(sim.pose.y).toBeCloseTo(33, 0);
    sim.gamepad1.left_stick_y = -1;
    for (let i = 0; i < 25; i++) s.step();
    expect(sim.pose.y).toBeGreaterThan(45);
    sim.gamepad1.left_stick_y = 0;
    for (let i = 0; i < 50; i++) s.step();
    const stopped = sim.pose.y;
    for (let i = 0; i < 10; i++) s.step();
    expect(sim.pose.y).toBeCloseTo(stopped, 0);
  });

  it('stops a loop that never ends, quickly, and names its line', () => {
    const { s } = start(shell('        while (opModeIsActive()) {\n            while (true) { }\n        }'));
    const from = Date.now();
    while (s.step());
    const r = s.finish();
    expect(Date.now() - from).toBeLessThan(1500);
    expect(['steps', 'time']).toContain(r.stopReason);
    expect(r.stopLine).toBe(27);
  });

  it('break leaves the loop and return ends the program', () => {
    const a = start(shell('        while (true) { if (opModeIsActive()) break; }\n        frontLeft.setPower(1);\n        sleep(100);\n        return;'));
    while (a.s.step());
    expect(a.s.finish().ok).toBe(true);
    expect(a.sim.motor('frontLeft')!.power).toBe(1);
  });
});

describe('the solo match score', () => {
  it('starts at 0, with what the field came with kept apart', () => {
    const { score } = buildScene(scene).frame().game!;
    expect(earned(score)).toBe(0);
    expect(score.already).toEqual({ cell: 6, garden: 4 });
    expect(score.total).toBe(10);
  });
  it('gives nothing for standing still, and all of a tip', () => {
    const sim = buildScene(scene);
    for (let i = 0; i < 500; i++) sim.step();
    expect(earned(sim.game!.score())).toBe(0);
    for (const p of sim.game!.pieces.filter((q) => q.at === 'held').slice(0, 3)) Object.assign(p, { at: 'cell', in: 'red' });
    expect(earned(sim.game!.score())).toBe(6);
    for (let i = 0; i < 300; i++) sim.step();
    const after = sim.game!.score();
    expect(after).toMatchObject({ tips: 1, already: { cell: 0, garden: 4 } });
    expect(earned(after)).toBe(20 + after.garden - 4);
  });
  it('counts a ball that was taken out of the GARDEN and put back', () => {
    const sim = buildScene(scene);
    const ball = sim.game!.pieces.find((p) => p.already && p.at === 'floor')!;
    const home = ball.x;
    ball.x = 200;
    sim.step();
    expect(earned(sim.game!.score())).toBe(0);
    ball.x = home;
    sim.step();
    expect(earned(sim.game!.score())).toBe(1);
  });
});

describe('controls', () => {
  it('knows which inputs the code reads', () => {
    const code = read('free.java');
    expect((['left_stick_x', 'left_stick_y', 'right_bumper', 'a'] as const).every((i) => readsInput(code, i))).toBe(true);
    expect((['b', 'x', 'y', 'left_bumper', 'right_stick_x', 'dpad_up'] as const).some((i) => readsInput(code, i))).toBe(false);
    expect(readsInput('// gamepad1.b\n', 'b')).toBe(false);
    expect(readsInput('if (gamepad1.leftBumperWasPressed()) { }', 'left_bumper')).toBe(true);
  });

  it('gives every control its own key, and swaps when two would share', () => {
    expect(new Set(Object.values(FIRST_KEYS)).size).toBe(Object.keys(FIRST_KEYS).length);
    setDriveKey('b', ' ');
    expect(driveKeys().b).toBe(' ');
    expect(driveKeys().a).toBe('b');
    clearDrive();
    expect(driveKeys()).toEqual(FIRST_KEYS);
  });

  it('the arrow keys drive too, until one is given another job', () => {
    const left = (keys = driveKeys()) => padFor(read('free.java'), keys, () => undefined).sticks[0]!.keys;
    expect(left().up).toEqual(['w', 'ArrowUp']);
    expect(left({ ...FIRST_KEYS, a: 'ArrowUp' }).up).toBe('w');
    expect(left({ ...FIRST_KEYS, a: 'ArrowUp' }).down).toEqual(['s', 'ArrowDown']);
  });

  it('reads any save without breaking, and keeps only what it knows', () => {
    for (const raw of [null, 3, 'x', [], { code: 5, keys: [], earned: 'lots', done: {} }]) expect(readDrive(raw)).toEqual({ code: {}, keys: {}, earned: null, done: [] });
    expect(readDrive({ code: { free: 'a', other: 'b' }, keys: { a: 'p', zz: 'q' }, best: 50, earned: 40, done: ['1', '9'] })).toEqual({ code: { free: 'a' }, keys: { a: 'p' }, earned: 40, done: ['1'] });
    expect(offerScore(30)).toBe(true);
    expect(offerScore(20)).toBe(false);
    expect(offerScore(31)).toBe(true);
    clearDrive();
  });
});
