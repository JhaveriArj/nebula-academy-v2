import { parse } from '../runtime/java/parser';
import type { RunResult } from '../runtime/java/interpreter';
import { ROBOT_HALF } from '../sim/field';
import { normalizeDeg, type Simulation } from '../sim/simulation';
import type { Facts, Goal, Help, Scene, Test, When } from './types';

/* Plain measurements of what a program did. Goals and help are both written against these, in
   lesson JSON, so a message can quote the learner's own run: "Your robot moved 24 cm".

   Facts describe the robot first and the code second. A goal should use the robot's facts, so any
   program that does the job passes. The code facts are for help, to say which line to look at. */

export function measure(run: RunResult, sim: Simulation, scene: Scene, source: string, starter: string, firstDrive: { left: number; right: number }): Facts {
  const { start, zone } = scene;
  const rad = (start.headingDeg * Math.PI) / 180;
  const dx = sim.pose.x - start.x;
  const dy = sim.pose.y - start.y;
  const { x, y } = sim.pose;
  const error = run.diagnostics.find((d) => d.severity === 'error');
  const shots = sim.game?.shots ?? [];
  const count = (r: string) => shots.filter((s) => s.result === r).length;
  const speeds = shots.map((s) => s.speed);
  const score = sim.game?.score();
  const code = withoutComments(source);

  return {
    error: error?.code ?? (run.thrown ? 'crash' : ''),
    errorLine: error?.line ?? run.thrown?.line ?? 0,
    errorName: error?.symbol ?? '',
    stop: run.stopReason,
    seconds: Math.round((sim.atProgramEnd?.timeMs ?? sim.timeMs) / 100) / 10,

    movedCm: Math.round(Math.hypot(dx, dy)),
    forwardCm: Math.round(-dx * Math.sin(rad) + dy * Math.cos(rad)),
    turnedDeg: Math.round(Math.abs(normalizeDeg(sim.pose.headingDeg - start.headingDeg))),
    turnedLeft: normalizeDeg(sim.pose.headingDeg - start.headingDeg) > 0,
    leftPower: firstDrive.left,
    rightPower: firstDrive.right,
    hitWall: sim.hitWall,
    offWall: !sim.touchingWall(),
    inZone: !!zone && x - ROBOT_HALF >= zone.x0 && x + ROBOT_HALF <= zone.x1 && y - ROBOT_HALF >= zone.y0 && y + ROBOT_HALF <= zone.y1,
    beforeZone: !!zone && y - ROBOT_HALF < zone.y0,
    pastZone: !!zone && y + ROBOT_HALF > zone.y1,

    shots: shots.length,
    shotsIn: count('cell'),
    shotsShort: count('short'),
    shotsOver: count('over'),
    slowestShot: speeds.length ? Math.min(...speeds) : 0,
    firstShot: speeds[0] ?? 0,
    held: sim.game?.held ?? 0,
    tips: score?.tips ?? 0,
    points: score?.total ?? 0,
    topSpeed: Math.round(sim.motors.get('flywheelPollen')?.peakShaft ?? 0),
    telemetryLines: sim.telemetry.length,

    unchanged: squash(code) === squash(withoutComments(starter)),
    code,
    parses: parse(source).diagnostics.length === 0,
  };
}

export function holds(when: When, facts: Facts): boolean {
  return Object.entries(when).every(([name, test]) => {
    // code.2 lets one condition look at the code twice; JSON objects cannot repeat a key.
    const value = facts[name.replace(/\.\d+$/, '')];
    if (value === undefined) throw new Error(`There is no fact called "${name}". See src/club/facts.ts.`);
    return passes(value, test);
  });
}

function passes(value: Facts[string], test: Test): boolean {
  if (typeof test !== 'object') return value === test;
  if (test.lt !== undefined && !(Number(value) < test.lt)) return false;
  if (test.gt !== undefined && !(Number(value) > test.gt)) return false;
  if (test.has !== undefined && !new RegExp(test.has).test(String(value))) return false;
  if (test.lacks !== undefined && new RegExp(test.lacks).test(String(value))) return false;
  return true;
}

export const fill = (text: string, facts: Facts): string =>
  text.replace(/\{(\w+)\}/g, (whole, name: string) => (name in facts ? String(facts[name]) : whole));

/** The first help that fits this run, or the first goal it missed, in the lesson's own words. */
export function chooseHelp(goals: Goal[], help: Help[], facts: Facts) {
  const fits = help.find((h) => holds(h.when, facts));
  if (fits) return { id: fits.id, say: fill(fits.say, facts), attempt: fill(fits.attempt, facts), idea: fits.idea ?? null };
  const missed = goals.find((g) => !holds(g.when, facts));
  return { id: 'goal', say: fill(missed?.missed ?? '', facts), attempt: 'Step through it in slow motion to see which line did that.', idea: null };
}

/** Blanks comments but keeps text in quotes and every line break. */
export function withoutComments(source: string): string {
  return source.replace(/"(?:\\.|[^"\\\n])*"|\/\/[^\n]*|\/\*[\s\S]*?\*\//g, (m) => (m[0] === '"' ? m : m.replace(/[^\n]/g, ' ')));
}
const squash = (s: string) => s.replace(/\s+/g, '');
