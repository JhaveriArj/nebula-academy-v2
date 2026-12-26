import { translateDiagnostic, translateLimit, translateThrow, type FriendlyError } from '../../runtime/errorTranslator';
import { startDriving, startTeleOp } from '../../runtime/java/interpreter';
import { normalizeDeg, TICK_MS, type Simulation, type SimFrame } from '../../sim/simulation';
import type { Pad } from './pad';

/* Live driving: the learner's own program, one trip round its loop at a time, while they hold the
   controls. The page stays free because each trip is short, and one that never ends is stopped. */

export interface Drive {
  /** Drops the program and stops drawing. */
  stop(): void;
  /** Ends the program the way a match ends: motors off, then roll to a stop. */
  finish(): void;
  pause(on: boolean): void;
}
type Path = { x: number; y: number }[];

/** After this long without reading the controls, the page says why nothing answers. */
const DEAF_MS = 400;
const LONGEST_COAST_MS = 4000;
/** With hands on the controls, a program that waits longer than this looks broken. */
const LONGEST_WAIT_MS = 10_000;

export function drive(source: string, sim: Simulation, pad: Pad, on: {
  frame(f: SimFrame, path: Path): void;
  line?(n: number): void;
  /** The program has stopped. No error means that it ran out of lines, or out of time. */
  end(error: FriendlyError | null): void;
  /** Everything has stopped moving after the end. */
  rest?(f: SimFrame): void;
  /** The code is in a sleep, or a loop of its own, and is not reading the controls. */
  deaf?(on: boolean): void;
}, limitMs = Infinity): Drive | null {
  let line = 0;
  /** Every tick since the last picture. A sleep(1000) runs at once and is then shown over a second. */
  let ticks: SimFrame[] = [];
  const snap = (): SimFrame => ({ ...sim.frame(), pad: { ...sim.gamepad1 } });
  const options = { sim, maxSimMs: Number.MAX_SAFE_INTEGER, maxSteps: 200_000, maxWaitMs: LONGEST_WAIT_MS, teleOpForMs: Number.MAX_SAFE_INTEGER, onStatement: (n: number) => { line = n; }, onTick: () => { ticks.push(snap()); } };
  const session = startTeleOp(source, options) ?? startDriving(source, options);
  if (!('step' in session)) {
    const first = session.diagnostics.find((d) => d.severity === 'error');
    on.end(first ? translateDiagnostic(first, source) : session.thrown ? translateThrow(session.thrown, source) : null);
    return null;
  }
  const path: Path = [{ x: sim.pose.x, y: sim.pose.y }];
  let raf = 0;
  let last: number | null = null;
  /** The robot time that should be on the screen now. */
  let now = sim.timeMs;
  let phase: 'running' | 'coasting' | 'over' = 'running';
  let coastFrom = 0;
  let deaf = false;
  let ending = false;

  function show(): void {
    // Between two ticks, so the robot glides on a 60 Hz screen instead of stepping at 50.
    let i = ticks.findIndex((f) => f.t > now);
    if (i < 0) i = ticks.length;
    const a = ticks[i - 1] ?? ticks[0] ?? snap();
    const b = ticks[i] ?? (sim.timeMs > a.t ? snap() : a);
    ticks = ticks.slice(Math.max(0, i - 1));
    const k = b.t > a.t ? Math.min(1, Math.max(0, (now - a.t) / (b.t - a.t))) : 1;
    const f: SimFrame = { ...b, t: a.t + (b.t - a.t) * k, x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, headingDeg: a.headingDeg + normalizeDeg(b.headingDeg - a.headingDeg) * k };
    const p = path[path.length - 1]!;
    if (Math.hypot(f.x - p.x, f.y - p.y) > 2) { path.push({ x: f.x, y: f.y }); if (path.length > 500) path.shift(); }
    on.frame(f, path);
    on.line?.(line);
  }

  function over(): void {
    phase = 'coasting';
    if (deaf) { deaf = false; on.deaf?.(false); }
    const r = session && 'finish' in session ? session.finish() : null;
    sim.markProgramEnd();
    for (const m of sim.motors.values()) { m.power = 0; m.velocity = null; }
    for (const s of sim.servos.values()) s.continuousPower = 0;
    now = Math.min(now, sim.timeMs);
    coastFrom = sim.timeMs;
    on.end(!r ? null : r.thrown ? translateThrow(r.thrown, source) : !ending && (r.stopReason === 'steps' || r.stopReason === 'time' || r.stopReason === 'wait') ? translateLimit(r.stopReason, r.waitMs ?? sim.timeMs, r.stopLine) : null);
  }

  const tick = (at: number) => {
    raf = 0;
    Object.assign(sim.gamepad1, pad.read());
    // A tab that was hidden carries on from where it was instead of racing to catch up.
    now += last === null ? TICK_MS : Math.min(100, at - last);
    last = at;
    if (phase === 'running') {
      let alive = !ending;
      while (alive && sim.timeMs < now && sim.timeMs < limitMs) alive = ('step' in session) && session.step();
      const ahead = sim.timeMs - now > DEAF_MS;
      if (ahead !== deaf) { deaf = ahead; on.deaf?.(deaf); }
      show();
      if (!alive || now >= limitMs) over();
    } else {
      while (sim.timeMs < now) { ticks.push(snap()); sim.step(); }
      show();
      if ((sim.timeMs <= now && !sim.isMoving() && !sim.game?.isBusy()) || sim.timeMs - coastFrom > LONGEST_COAST_MS) { phase = 'over'; on.rest?.(snap()); }
    }
    // `end` may have called stop().
    if (phase !== 'over' && !raf) raf = requestAnimationFrame(tick);
  };
  raf = requestAnimationFrame(tick);
  return {
    stop() { phase = 'over'; cancelAnimationFrame(raf); raf = 0; },
    finish() { ending = true; },
    pause(on) { cancelAnimationFrame(raf); raf = 0; last = null; if (!on && phase !== 'over') raf = requestAnimationFrame(tick); },
  };
}
