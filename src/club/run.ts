import { runJava } from '../runtime/java/interpreter';
import { firstProblem } from '../runtime/problem';
import { emptyGamepad, normalizeDeg, Simulation, type SimFrame } from '../sim/simulation';
import { chooseHelp, fill, holds, measure, type Seen } from './facts';
import type { Activity, ClubRun, MotorView, Scene, Step, Trial, Verdict } from './types';

/* Runs a program once at full speed and keeps a recording: the robot 25 times a second, and every
   line as it was about to run. The page plays the recording back, which is what lets slow motion
   go backwards. Free of any worker or page, so tests use it directly. */

const FRAME_EVERY = 2;
/** Enough for a 30-second loop. Past this, slow motion says where it stopped keeping notes. */
export const MAX_STEPS = 6000;

const LONGEST_WAIT_MS = 10_000;
/** Real time, not robot time. A lesson's program needs a small part of this, and nobody should wait longer for an answer. */
const LONGEST_RUN_MS = 2500;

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
  const seen: Seen = { left: 0, right: 0, leftMs: 0, rightMs: 0, farthestCm: 0, widestCm: 0, firstTurn: 'none', stillMs: 0, intakeRan: false, intakeOut: false, startMs: 0, ran: [], atOnce: 0, spun: 0, crookedMs: 0, crooked: [0, 0], screenDistance: false, screenSpeed: false };
  const lines = new Set<number>(), answers = new Map<number, { yes: number; no: number }>(), waits: number[] = [], late: number[] = [];
  const wall = watcher(), wheel = watcher();
  let heading = at.start.headingDeg;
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
    timeLimitMs: LONGEST_RUN_MS,
    // A wait longer than the whole period can only be a slip, so nobody sits through it.
    maxWaitMs: Math.max(LONGEST_WAIT_MS, periodMs),
    // A program built from init() and loop() runs until the period ends too.
    teleOpForMs: periodMs,
    onTick: (s) => {
      if (pad) Object.assign(s.gamepad1, emptyGamepad(), ...pad.filter((m) => s.timeMs >= m.from * 1000 && s.timeMs < m.to * 1000).map((m) => m.hold));
      seen.spun += normalizeDeg(s.pose.headingDeg - heading);
      heading = s.pose.headingDeg;
      const shown = s.telemetry.map((l) => `${l.key} ${l.value}`).join(' ');
      wall.see(s.distanceCm(), shown, [1, 1 / 2.54, 10, 0.01]);
      wheel.see(Math.abs(s.motors.has('flywheelPollen') ? s.motorVelocity('flywheelPollen') : 0), shown, [1]);
      seen.left ||= s.motor(LEFT)?.power ?? 0;
      seen.right ||= s.motor(RIGHT)?.power ?? 0;
      const l = s.motor(LEFT)?.power ?? 0, r = s.motor(RIGHT)?.power ?? 0;
      // Neither straight nor a turn on the spot: one side does more, and nothing has a minus against it.
      if (l * r >= 0 && Math.abs(l - r) > 0.05) { seen.crookedMs += 20; if (seen.crookedMs === 200) seen.crooked = [l, r]; }
      if (s.motor(LEFT)?.power) seen.leftMs += 20;
      if (s.motor(RIGHT)?.power) seen.rightMs += 20;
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
    onWait: (ms) => { waits.push(ms); },
    onAnswer: (line, yes) => { if (!yes && sim.timeMs >= periodMs) late.push(line); const n = answers.get(line) ?? { yes: 0, no: 0 }; n[yes ? 'yes' : 'no']++; answers.set(line, n); const step = asking.get(line); if (step) step.answer = yes; asking.delete(line); },
    onStatement: (line, vars) => {
      lines.add(line);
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
  seen.screenDistance = wall.agrees();
  seen.screenSpeed = wheel.agrees();
  const facts = measure(run, sim, at, source, starter, seen, { lines, answers, waits, late });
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

/** Watches whether the driver's screen keeps up with a real number, in any of these units, whatever words are around it. */
function watcher(): { see(now: number, shown: string, units: number[]): void; agrees(): boolean } {
  const last: number[] = [], values = new Set<number>();
  let moving = 0, right = 0;
  return {
    see(now, shown, units) {
      last.push(now);
      if (last.length > 8) last.shift();
      const low = Math.min(...last), high = Math.max(...last);
      if (high - low < 1) return;
      moving++;
      // (int) drops everything after the point, so a true number can be almost 1 too low.
      const found = [...shown.matchAll(/-?\d+(?:\.\d+)?(?:E-?\d+)?/g)].map((m) => Number(m[0]))
        .find((n) => units.some((u) => n >= low * u - (Number.isInteger(n) ? 1.05 : 0.6 * Math.min(1, Math.max(u, 0.02))) && n <= high * u + 0.6 * Math.min(1, Math.max(u, 0.02))));
      if (found !== undefined) { right++; values.add(found); }
    },
    agrees: () => moving > 5 && right / moving > 0.6 && values.size > 2,
  };
}

export function judge(source: string, scene: Scene, activity: Activity, starter: string): Verdict {
  const trials: (Trial | undefined)[] = activity.trials ?? [undefined];
  const { goals } = activity;
  const runs: { trial: Trial | undefined; run: ClubRun; met: boolean[] }[] = [];
  for (const trial of trials) {
    const run = runClub(source, scene, starter, trial);
    // A goal for another trial has nothing to say here.
    runs.push({ trial, run, met: goals.map((g) => (g.trial !== undefined && g.trial !== trial?.name) || holds(g.when, run.facts)) });
    // A program that Java cannot read, or that never ends, does the same every time.
    if (run.error && run.error.kind !== 'runtime') break;
  }
  const broke = runs.some(({ run }) => run.error);
  const did = (r: (typeof runs)[number]) => !r.run.error && goals.every((g, i) => g.idea !== undefined || r.met[i]);
  const works = !broke && runs.every(did);
  const skipped = works ? goals.find((g, i) => g.idea !== undefined && !runs.every((r) => r.met[i])) : undefined;
  const failed = runs.find((r) => !did(r));
  const shown = failed ?? runs[0]!;
  const problem = shown.run.error;
  let help = failed ? chooseHelp(goals.filter((g) => g.idea === undefined), activity.help, { ...shown.run.facts, trialName: shown.trial?.name ?? 'this run' }, shown.trial?.name) : null;
  // What Java says is always true of this run, so it is what the learner hears. A lesson can say more about a wait that is far too long.
  if (help && !problem && shown.run.facts.notStarted) help = { id: 'no-start', say: `The loop on line ${String(shown.run.facts.notStarted)} never ran.`, why: 'opModeIsActive() says no until waitForStart() has run, and this code has no waitForStart();', attempt: 'Put waitForStart(); back, above the rest of your code.' };
  const ours = help && activity.help.find((h) => h.id === help!.id);
  if (help && problem && !(ours && 'waitSeconds' in ours.when)) help = { id: problem.kind === 'limit' ? 'limit' : 'error', say: problem.kind !== 'limit' && problem.line && !/line \d/i.test(problem.headline) ? `Line ${problem.line}: ${problem.headline}` : problem.headline, why: null, attempt: problem.fix ?? 'Compare that line with one that works.' };
  const list = goals.map((g, i) => ({ label: g.label, met: broke ? null : runs.every((r) => r.met[i]), idea: g.idea !== undefined }));
  return {
    passed: works && !skipped, works, idea: skipped ? fill(skipped.idea!, shown.run.facts) : null,
    goals: list, help, right: right(shown.run, list, runs.find((r) => r !== shown && did(r))?.trial?.name),
    done: fill(activity.done, shown.run.facts),
    run: shown.run,
    trial: shown.trial?.name ?? null,
  };
}

/** The first thing to say is something that is already good, and it is always true of this run. */
function right(run: ClubRun, goals: Verdict['goals'], worked: string | undefined): string {
  if (run.error?.kind === 'compile') return 'Your code is saved, and Java named a line to look at.';
  if (run.error) return 'Java read every line, and your program started.';
  if (worked) return `With ${worked}, it already works.`;
  const count = goals.filter((g) => !g.idea), met = count.filter((g) => g.met).length;
  return met ? `${met} of ${count.length} goals ${met === 1 ? 'is' : 'are'} done.` : 'Java read every line, and the robot ran your code.';
}
