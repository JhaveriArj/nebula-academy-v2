import { parse } from '../runtime/java/parser';
import type { RunResult } from '../runtime/java/interpreter';
import { ROBOT_HALF } from '../sim/field';
import { normalizeDeg, type Simulation } from '../sim/simulation';
import type { Facts, Goal, Help, Scene, Test, When } from './types';

/* Plain measurements of what a program did. Goals and help are both written against these, in
   lesson JSON, so a message can quote the learner's own run: "Your robot moved 24 cm".

   Facts describe the robot first and the code second. A goal should use the robot's facts, so any
   program that does the job passes. The code facts are for help, to say which line to look at. */

/** Things only visible while the program runs. */
export interface Seen { left: number; right: number; farthestCm: number; widestCm: number; firstTurn: 'left' | 'right' | 'none'; stillMs: number; intakeRan: boolean; intakeOut: boolean; startMs: number; ran: string[]; atOnce: number }

export function measure(run: RunResult, sim: Simulation, scene: Scene, source: string, starter: string, seen: Seen): Facts {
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
    /** How long the sleep was that got the run stopped early, or 0. */
    waitSeconds: Math.round((run.waitMs ?? 0) / 1000),
    seconds: Math.round((sim.atProgramEnd?.timeMs ?? sim.timeMs) / 100) / 10,

    movedCm: Math.round(Math.hypot(dx, dy)),
    forwardCm: Math.round(-dx * Math.sin(rad) + dy * Math.cos(rad)),
    /** To the robot's right is a plus. */
    sidewaysCm: Math.round(dx * Math.cos(rad) + dy * Math.sin(rad)),
    turnedDeg: Math.round(Math.abs(normalizeDeg(sim.pose.headingDeg - start.headingDeg))),
    turnedLeft: normalizeDeg(sim.pose.headingDeg - start.headingDeg) > 0,
    leftPower: seen.left,
    rightPower: seen.right,
    /** How far ahead of the start it ever got, and its longest rest between two moves. */
    farthestCm: Math.round(seen.farthestCm),
    /** How far to either side of its start line it ever got. */
    widestCm: Math.round(seen.widestCm),
    /** When it first moved, which motors ever had power, in order, and the most that had it at once. */
    startSeconds: Math.round(seen.startMs / 100) / 10,
    motorsRun: seen.ran.join(' '),
    motorsAtOnce: seen.atOnce,
    /** The way it first turned more than 30 degrees. */
    firstTurn: seen.firstTurn,
    restSeconds: Math.round(seen.stillMs / 100) / 10,
    motorsOff: (sim.atProgramEnd?.drivePowers ?? [0]).every((p) => p === 0),
    wallAheadCm: Math.round(sim.distanceCm()),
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
    parked: (score?.park ?? 0) > 0,
    intakeRan: seen.intakeRan,
    /** It ran backward, to push a piece out. */
    intakeOut: seen.intakeOut,
    intakeOn: Math.abs(sim.motors.get('intake')?.shaftTicksS ?? 0) > 200,
    tips: score?.tips ?? 0,
    points: score?.total ?? 0,
    topSpeed: Math.round(sim.motors.get('flywheelPollen')?.peakShaft ?? 0),
    telemetryLines: sim.telemetry.length,

    linesChanged: changedLines(code, withoutComments(starter)),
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
export function chooseHelp(goals: Goal[], help: Help[], facts: Facts, trial?: string) {
  const fits = help.find((h) => (!h.trial || h.trial === trial) && holds(h.when, facts));
  if (fits) return { id: fits.id, say: fill(fits.say, facts), attempt: fill(fits.attempt, facts), idea: fits.idea ?? null };
  const missed = goals.find((g) => (!g.trial || g.trial === trial) && !holds(g.when, facts));
  return { id: 'goal', say: fill(missed?.missed ?? '', facts), attempt: 'Step through it in slow motion to see which line did that.', idea: null };
}

/** Blanks comments but keeps text in quotes and every line break. */
export function withoutComments(source: string): string {
  return source.replace(/"(?:\\.|[^"\\\n])*"|\/\/[^\n]*|\/\*[\s\S]*?\*\//g, (m) => (m[0] === '"' ? m : m.replace(/[^\n]/g, ' ')));
}
/** How many lines are new or different, whatever order they are in. */
function changedLines(now: string, before: string): number {
  const old = before.split('\n').map(squash).filter(Boolean);
  return now.split('\n').map(squash).filter(Boolean).filter((l) => { const i = old.indexOf(l); if (i >= 0) old.splice(i, 1); return i < 0; }).length;
}
const squash = (s: string) => s.replace(/\s+/g, '');
