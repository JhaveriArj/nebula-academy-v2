import { runJava } from '../runtime/java/interpreter';
import { firstProblem } from '../runtime/testRunner';
import { Simulation, type SimFrame } from '../sim/simulation';
import { chooseHelp, fill, holds, measure } from './facts';
import type { Activity, ClubRun, Facts, MotorView, Scene, Step, Trial, Verdict } from './types';

/* Runs a program once at full speed and keeps a recording: the robot 25 times a second, and every
   line as it was about to run. The page plays the recording back, which is what lets slow motion
   go backwards. Free of any worker or page, so tests use it directly. */

const FRAME_EVERY = 2;
/** Enough for a 30-second loop. Past this, slow motion says where it stopped keeping notes. */
export const MAX_STEPS = 6000;

export function buildScene(scene: Scene, trial?: Trial): Simulation {
  return new Simulation({
    robot: scene.robot,
    start: scene.start,
    withElements: false,
    ...(scene.field === 'biobuzz' ? { game: { name: 'biobuzz' as const, alliance: 'red' as const, period: 'auto' as const, ...(scene.preload !== undefined ? { preload: scene.preload } : {}) } } : {}),
    ...(trial?.battery !== undefined ? { battery: trial.battery } : {}),
  });
}

export function runClub(source: string, scene: Scene, starter = source, trial?: Trial): ClubRun {
  const sim = buildScene(scene, trial);
  const frames: SimFrame[] = [sim.frame()];
  const steps: Step[] = [];
  const firstDrive = { left: 0, right: 0 };
  const LEFT = scene.robot === 'tank' ? 'leftDrive' : 'frontLeft';
  const RIGHT = scene.robot === 'tank' ? 'rightDrive' : 'frontRight';
  let ticks = 0;
  let stepsCut = false;
  let motors: Record<string, MotorView> = {};
  const asking = new Map<number, Step>();
  let motorsKey = '';

  const run = runJava(source, {
    sim,
    periodMs: scene.periodMs,
    onTick: (s) => {
      firstDrive.left ||= s.motor(LEFT)?.power ?? 0;
      firstDrive.right ||= s.motor(RIGHT)?.power ?? 0;
      if (++ticks % FRAME_EVERY === 0) frames.push(s.frame());
    },
    onAnswer: (line, yes) => { const step = asking.get(line); if (step) step.answer = yes; asking.delete(line); },
    onStatement: (line, vars) => {
      if (steps.length >= MAX_STEPS) { stepsCut = true; return; }
      const now = Object.fromEntries([...sim.motors].map(([n, m]) => [n, { power: m.power, speed: Math.round(sim.motorVelocity(n)), asked: m.velocity }]));
      const key = JSON.stringify(now);
      // The same object is shared between steps where nothing changed, so it is copied once.
      if (key !== motorsKey) { motors = now; motorsKey = key; }
      const step: Step = {
        line, t: sim.timeMs, vars: vars(), motors,
        servos: Object.fromEntries([...sim.servos].map(([n, s]) => [n, { position: s.position, power: s.continuousPower }])),
      };
      steps.push(step);
      asking.set(line, step);
    },
  });
  frames.push(sim.frame());

  // Reaching the end of the period is how a match ends, not a loop that got stuck.
  const error = firstProblem(run, sim, source);
  return {
    error, frames, steps, stepsCut,
    endedAtMs: sim.atProgramEnd?.timeMs ?? sim.timeMs,
    facts: measure(run, sim, scene, source, starter, firstDrive),
  };
}

export function judge(source: string, scene: Scene, activity: Activity, starter: string): Verdict {
  const trials: (Trial | undefined)[] = activity.trials ?? [undefined];
  const runs = trials.map((trial) => ({ trial, run: runClub(source, scene, starter, trial) }));
  const met = (facts: Facts) => activity.goals.map((g) => holds(g.when, facts));
  const failed = runs.find(({ run }) => run.error || met(run.facts).includes(false));
  const shown = failed ?? runs[0]!;
  const all = runs.map(({ run }) => (run.error ? activity.goals.map(() => false) : met(run.facts)));
  let help = failed ? chooseHelp(activity.goals, activity.help, shown.run.facts) : null;
  // A loop that never ends hides everything after it. Other errors fall back to their own fix.
  const problem = shown.run.error;
  if (help && problem?.fix && (problem.kind === 'limit' || help.id === 'goal')) help = { id: 'error', say: problem.headline, attempt: problem.fix, idea: null };
  return {
    passed: !failed,
    goals: activity.goals.map((g, i) => ({ label: g.label, met: all.every((m) => m[i]) })),
    help,
    done: fill(activity.done, shown.run.facts),
    run: shown.run,
    trial: shown.trial?.name ?? null,
  };
}
