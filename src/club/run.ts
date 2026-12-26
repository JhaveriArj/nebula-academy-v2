import { runJava } from '../runtime/java/interpreter';
import { firstProblem } from '../runtime/problem';
import { emptyGamepad, normalizeDeg, Simulation, type SimFrame } from '../sim/simulation';
import { chooseHelp, fill, holds, measure, type Seen } from './facts';
import type { Activity, ClubRun, Facts, MotorView, Scene, Step, Trial, Verdict } from './types';

/* Runs a program once at full speed and keeps a recording: the robot 25 times a second, and every
   line as it was about to run. The page plays the recording back, which is what lets slow motion
   go backwards. Free of any worker or page, so tests use it directly. */

const FRAME_EVERY = 2;
/** Enough for a 30-second loop. Past this, slow motion says where it stopped keeping notes. */
export const MAX_STEPS = 6000;

const LONGEST_WAIT_MS = 10_000;

export function buildScene(scene: Scene, trial?: Trial): Simulation {
  return new Simulation({
    robot: scene.robot,
    start: trial?.start ?? scene.start,
    withElements: false,
    weight: scene.weight === true,
    corners: scene.period === 'driver',
    ...(scene.zone ? { paint: scene.zone } : {}),
    ...(scene.field === 'biobuzz' ? { game: { name: 'biobuzz' as const, alliance: 'red' as const, period: scene.period ?? 'auto' as const, ...(scene.preload !== undefined ? { preload: scene.preload } : {}), ...(scene.loose ? { loose: scene.loose } : {}) } } : {}),
    ...(trial?.battery !== undefined ? { battery: trial.battery } : {}),
  });
}

export function runClub(source: string, scene: Scene, starter = source, trial?: Trial): ClubRun {
  const sim = buildScene(scene, trial);
  const at = trial?.start ? { ...scene, start: trial.start } : scene;
  const periodMs = trial?.seconds ? trial.seconds * 1000 : scene.periodMs;
  const pad = trial?.pad ?? scene.pad;
  const snap = (): SimFrame => (pad ? { ...sim.frame(), pad: { ...sim.gamepad1 } } : sim.frame());
  const frames: SimFrame[] = [snap()];
  const steps: Step[] = [];
  const seen: Seen = { left: 0, right: 0, farthestCm: 0, widestCm: 0, firstTurn: 'none', stillMs: 0, intakeRan: false, intakeOut: false, startMs: 0, ran: [], atOnce: 0 };
  const facing = (at.start.headingDeg * Math.PI) / 180;
  let rest = 0;
  let moved = false;
  const LEFT = scene.robot === 'tank' ? 'leftDrive' : 'frontLeft';
  const RIGHT = scene.robot === 'tank' ? 'rightDrive' : 'frontRight';
  let ticks = 0;
  let stepsCut = false;
  let motors: Record<string, MotorView> = {};
  const asking = new Map<number, Step>();
  let motorsKey = '';

  const run = runJava(source, {
    sim,
    periodMs,
    // A wait longer than the whole period can only be a slip, so nobody sits through it.
    maxWaitMs: Math.max(LONGEST_WAIT_MS, periodMs),
    // A program built from init() and loop() runs until the period ends too.
    teleOpForMs: periodMs,
    onTick: (s) => {
      if (pad) Object.assign(s.gamepad1, emptyGamepad(), ...pad.filter((m) => s.timeMs >= m.from * 1000 && s.timeMs < m.to * 1000).map((m) => m.hold));
      seen.left ||= s.motor(LEFT)?.power ?? 0;
      seen.right ||= s.motor(RIGHT)?.power ?? 0;
      seen.farthestCm = Math.max(seen.farthestCm, (at.start.x - s.pose.x) * Math.sin(facing) + (s.pose.y - at.start.y) * Math.cos(facing));
      seen.widestCm = Math.max(seen.widestCm, Math.abs((s.pose.x - at.start.x) * Math.cos(facing) + (s.pose.y - at.start.y) * Math.sin(facing)));
      if (seen.firstTurn === 'none') { const turned = normalizeDeg(s.pose.headingDeg - at.start.headingDeg); if (Math.abs(turned) > 30) seen.firstTurn = turned > 0 ? 'left' : 'right'; }
      seen.intakeRan ||= Math.abs(s.motor('intake')?.shaftTicksS ?? 0) > 200;
      seen.intakeOut ||= (s.motor('intake')?.shaftTicksS ?? 0) < -200;
      const on = [...s.motors].filter(([, m]) => m.power !== 0).map(([n]) => n);
      for (const n of on) if (!seen.ran.includes(n)) seen.ran.push(n);
      seen.atOnce = Math.max(seen.atOnce, on.length);
      if (!moved && s.isMoving()) seen.startMs = s.timeMs;
      if (s.isMoving()) { if (moved) seen.stillMs = Math.max(seen.stillMs, rest); moved = true; rest = 0; } else rest += 20;
      if (++ticks % FRAME_EVERY === 0) frames.push(snap());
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
  frames.push(snap());

  // Reaching the end of the period is how a match ends, not a loop that got stuck.
  const error = firstProblem(run, sim, source);
  const facts = measure(run, sim, at, source, starter, seen);
  // The words name the same line that is marked in the code.
  if (error?.line) facts.errorLine = error.line;
  // A missing import is found by us, before the program is read.
  if (error && error.kind !== 'limit') facts.error ||= 'cant.resolve';
  const shown = new Set(frames.filter((f) => f.telemetry.length).map((f) => JSON.stringify(f.telemetry)));
  return {
    error, frames, steps, stepsCut,
    endedAtMs: sim.atProgramEnd?.timeMs ?? sim.timeMs,
    // What the driver's screen did: showed nothing, one message that stayed the same, or a live one.
    facts: { ...facts, screen: shown.size === 0 ? 'nothing' : shown.size === 1 ? 'still' : 'live', screenText: frames.at(-1)!.telemetry.map((l) => JSON.stringify(l)).join(' '), /** Everything it ever showed, in order. */ screenSaid: [...shown].join(' ') },
  };
}

export function judge(source: string, scene: Scene, activity: Activity, starter: string): Verdict {
  const trials: (Trial | undefined)[] = activity.trials ?? [undefined];
  const runs = trials.map((trial) => ({ trial, run: runClub(source, scene, starter, trial) }));
  const met = (facts: Facts, trial?: Trial) => activity.goals.map((g) => (g.trial !== undefined && g.trial !== trial?.name) || holds(g.when, facts));
  const failed = runs.find(({ run, trial }) => run.error || met(run.facts, trial).includes(false));
  const shown = failed ?? runs[0]!;
  const all = runs.map(({ run, trial }) => (run.error ? activity.goals.map(() => false) : met(run.facts, trial)));
  let help = failed ? chooseHelp(activity.goals, activity.help, shown.run.facts, shown.trial?.name) : null;
  // A far too long wait or a loop that never ends hides everything after it. Other errors fall back to their own fix.
  const problem = shown.run.error;
  const ours = help && activity.help.find((h) => h.id === help!.id);
  if (help && problem?.fix && !(ours && 'waitSeconds' in ours.when) && (problem.kind === 'limit' || help.id === 'goal')) help = { id: problem.kind === 'limit' ? 'limit' : 'error', say: problem.headline, attempt: problem.fix, idea: null };
  return {
    passed: !failed,
    goals: activity.goals.map((g, i) => ({ label: g.label, met: all.every((m) => m[i]) })),
    help,
    done: fill(activity.done, shown.run.facts),
    run: shown.run,
    trial: shown.trial?.name ?? null,
  };
}
