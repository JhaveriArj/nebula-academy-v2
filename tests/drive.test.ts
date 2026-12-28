import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import words from '../content/arena/fixes.json';
import { buildScene, judge, runClub } from '../src/club/run';
import { startDriving } from '../src/runtime/java/interpreter';
import { arenaKeys, clearArena, CONTROLS, readArena, setArenaKey } from '../src/progress/arenaStore';
import { earned } from '../src/sim/biobuzz';
import { readPad } from '../src/ui/arena/pads';
import { jobsOf, readsInput } from '../src/ui/arena/reads';
import type { Activity, Scene } from '../src/club/types';

const read = (name: string) => readFileSync(`content/arena/fix/${name}`, 'utf8');
const scene = words.scene as Scene;
const challenge = (n: number) => words.fixes[n - 1] as unknown as Activity;
const play = (code: string, n: number) => judge(code, scene, challenge(n), read(challenge(n).code));

describe('drive your code', () => {
  it('the first program drives, launches and picks up', () => {
    const run = runClub(read('solution-1.java'), { ...scene, periodMs: 9000, pad: [{ from: 0.3, to: 0.6, hold: { left_stick_y: -1 } }, { from: 1, to: 8, hold: { a: true } }] });
    expect(run.error).toBeNull();
    expect(run.facts.tips).toBe(1);
    expect(run.facts.shotsShort).toBe(0);
    const pick = runClub(read('solution-1.java'), { ...scene, start: { x: 70, y: 60, headingDeg: 0 }, preload: 0, loose: [{ x: 70, y: 110 }], periodMs: 2500, pad: [{ from: 0.2, to: 2, hold: { right_bumper: true, left_stick_y: -0.7 } }] });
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

  const wrong = readdirSync('content/arena/fix').filter((f) => f.startsWith('wrong-'));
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

  const SPEED = 'flywheelPollen.getVelocity()';
  it.each<[number, string, [string, string][]]>([
    [1, 'the minus on the driving speed', [['gamepad1.left_stick_y * driveSpeed', 'gamepad1.left_stick_y * -driveSpeed']]],
    [1, 'taken away from zero', [['gamepad1.left_stick_y * driveSpeed', '(0 - gamepad1.left_stick_y) * driveSpeed']]],
    [1, 'turned around on the next line', [['gamepad1.left_stick_y * driveSpeed;', 'gamepad1.left_stick_y * driveSpeed;\n            forward = -forward;']]],
    [2, 'an if after the numbers, with its own else', [['while (opModeIsActive()) {', 'while (opModeIsActive()) {\n            if (gamepad1.left_bumper == true) { driveSpeed = 0.35; turnSpeed = 0.4; }\n            else { driveSpeed = 1; turnSpeed = 1; }']]],
    [3, 'the speed in a name', [['if (gamepad1.a) {', `double fast = ${SPEED};\n            if (gamepad1.a && fast >= 1920) {`]]],
    [3, 'one question inside the other', [['if (gamepad1.a) {', `boolean ready = ${SPEED} > 1900;\n            if (ready == true && gamepad1.a) {`]]],
    [4, 'either button', [['if (gamepad1.b) {', 'if (gamepad1.b || gamepad1.a) {']]],
    [5, 'another order, and no speed on it', [['double slide = 0;', 'double slide = gamepad1.right_stick_x;'], ['frontLeft.setPower(forward + turn)', 'frontLeft.setPower(slide + forward + turn)'], ['backLeft.setPower(forward + turn)', 'backLeft.setPower(-slide + forward + turn)'], ['frontRight.setPower(forward - turn)', 'frontRight.setPower(forward - (turn + slide))'], ['backRight.setPower(forward - turn)', 'backRight.setPower(slide + forward - turn)']]],
  ])('fix %i, written another way: %s', (n, _, edits) => {
    let code = read(`start-${n}.java`);
    for (const [a, b] of edits) { expect(code).toContain(a); code = code.replace(a, b); }
    const v = play(code, n);
    expect(v.works, v.help?.say).toBe(true);
  });

  it('a slow mode written another way passes too', () => {
    const other = read('start-2.java').replace('* driveSpeed;', '* (gamepad1.left_bumper ? 0.3 : driveSpeed);');
    expect(play(other, 2).passed).toBe(true);
  });
});

describe('driving a program a little at a time', () => {
  const shell = (body: string, more = '') => read('solution-1.java').replace(/ {8}waitForStart\(\);[\s\S]*$/, `        waitForStart();\n${body}\n    }\n${more}\n}\n`);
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
    const code = read('solution-1.java');
    expect((['left_stick_x', 'left_stick_y', 'right_bumper', 'a'] as const).every((i) => readsInput(code, i))).toBe(true);
    expect((['b', 'x', 'y', 'left_bumper', 'right_stick_x', 'dpad_up'] as const).some((i) => readsInput(code, i))).toBe(false);
    expect(readsInput('// gamepad1.b\n', 'b')).toBe(false);
    expect(readsInput('if (gamepad1.leftBumperWasPressed()) { }', 'left_bumper')).toBe(true);
  });

  it('gives every control its own key, and swaps when two would share', () => {
    const all = () => Object.values(arenaKeys()).flat();
    expect(new Set(all()).size).toBe(all().length);
    expect(setArenaKey('b', ' ')).toBe(true);
    expect(arenaKeys().b).toEqual([' ']);
    expect(arenaKeys().right_trigger).toEqual(['b']);
    // A control with a second key keeps that one.
    setArenaKey('a', 'ArrowUp');
    expect(arenaKeys().left_up).toEqual(['w']);
    expect(new Set(all()).size).toBe(all().length);
    expect(CONTROLS.every((c) => arenaKeys()[c].length > 0)).toBe(true);
    // Keys that work the page stay with the page.
    expect(setArenaKey('b', 'm')).toBe(false);
    clearArena();
  });

  it('Launch and Slow press whatever the program listens to', () => {
    const driver = readFileSync('content/arena/driver.java', 'utf8');
    expect(jobsOf(driver)).toMatchObject({ launch: 'right_trigger', slow: 'left_trigger' });
    expect(jobsOf(read('solution-2.java'))).toMatchObject({ launch: 'a', slow: 'left_bumper', more: ['right_bumper'], sticks: { left: true, right: false } });
    expect(jobsOf(read('solution-5.java')).sticks.right).toBe(true);
  });

  it('reads any save without breaking, and keeps only what it knows', () => {
    for (const raw of [null, 3, 'x', [], { keys: [], fixes: 4, fixed: {} }]) expect(readArena(raw)).toMatchObject({ code: null, keys: {}, fixes: {}, fixed: [] });
    expect(readArena({ keys: { a: 'p', zz: 'q', b: 7 }, fixes: { 1: 'x', 2: 5 }, fixed: ['1', 9] })).toMatchObject({ keys: { a: 'p' }, fixes: { 1: 'x' }, fixed: ['1'] });
  });
});

describe('real controllers', () => {
  const pad = (id: string, mapping: string, down: number[], axes: number[] = []) => ({ id, mapping, axes: Object.assign([0, 0, 0, 0, 0, 0, 0, 0, 0, 3], axes), buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: down.includes(i), value: down.includes(i) ? 1 : 0 })) });
  it.each([
    ['Xbox', 'Xbox 360 Controller (STANDARD GAMEPAD)', 'standard', [0, 7], 'xbox'],
    ['PlayStation', 'DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)', 'standard', [0, 7], 'playstation'],
    ['PlayStation with its own numbers', '54c-9cc-Wireless Controller 054c', '', [1, 7], 'playstation'],
    ['F310 on X', 'Logitech Gamepad F310 (STANDARD GAMEPAD Vendor: 046d Product: c21d)', 'standard', [0, 7], 'logitech'],
    ['F310 on D', 'Logitech Dual Action (Vendor: 046d Product: c216)', '', [1, 7], 'logitech'],
  ])('%s: A and the right trigger are where the hand expects', (_, id, mapping, down, kind) => {
    const r = readPad(pad(id, mapping, down));
    expect(r.kind).toBe(kind);
    expect(r.state).toMatchObject({ a: true, b: false, x: false, y: false, right_trigger: 1, left_trigger: 0, dpad_up: false });
  });
  it('an F310 on D has its right stick and D-pad in other places', () => {
    const r = readPad(pad('Logitech Dual Action (Vendor: 046d Product: c216)', '', [], [0, 0, 1, 0, 0, -1, 0, 0, 0, 0.1429]));
    expect(r.state).toMatchObject({ right_stick_x: 1, right_stick_y: -1, dpad_down: true, dpad_up: false });
  });
  it('a stick that does not quite rest in the middle does nothing', () => {
    expect(readPad(pad('Xbox', 'standard', [], [0.07, -0.06])).state).toMatchObject({ left_stick_x: 0, left_stick_y: 0 });
  });
});
