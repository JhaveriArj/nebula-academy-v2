import { translateDiagnostic, translateLimit, translateThrow, type FriendlyError } from '../../runtime/errorTranslator';
import { startDriving } from '../../runtime/java/interpreter';
import type { Simulation, SimFrame } from '../../sim/simulation';
import type { Pad } from './pad';

/* Live driving: the learner's own program, one trip round its loop at a time, while they hold the
   controls. The page stays free because each trip is short, and one that never ends is stopped. */

export interface Drive { stop(): void }

export function drive(source: string, sim: Simulation, pad: Pad, on: { frame(f: SimFrame, path: { x: number; y: number }[]): void; line?(n: number): void; end(error: FriendlyError | null): void }): Drive | null {
  let line = 0;
  const session = startDriving(source, { sim, maxSimMs: Number.MAX_SAFE_INTEGER, maxSteps: 200_000, onStatement: (n) => { line = n; } });
  if (!('step' in session)) {
    const first = session.diagnostics.find((d) => d.severity === 'error');
    on.end(first ? translateDiagnostic(first, source) : null);
    return null;
  }
  const path: { x: number; y: number }[] = [{ x: sim.pose.x, y: sim.pose.y }];
  let raf = 0;
  let last: number | null = null;
  let behind = 0;
  const tick = (now: number) => {
    Object.assign(sim.gamepad1, pad.read());
    // A tab that was hidden carries on from where it was instead of racing to catch up.
    behind += last === null ? 20 : Math.min(100, now - last);
    last = now;
    let alive = true;
    const from = sim.timeMs;
    while (alive && sim.timeMs - from + 20 <= behind) alive = session.step();
    behind -= sim.timeMs - from;
    const p = path[path.length - 1]!;
    if (Math.hypot(sim.pose.x - p.x, sim.pose.y - p.y) > 2) { path.push({ x: sim.pose.x, y: sim.pose.y }); if (path.length > 500) path.shift(); }
    on.frame({ ...sim.frame(), pad: { ...sim.gamepad1 } }, path);
    on.line?.(line);
    if (alive) { raf = requestAnimationFrame(tick); return; }
    raf = 0;
    const r = session.finish();
    on.end(r.thrown ? translateThrow(r.thrown, source) : r.stopReason === 'steps' || r.stopReason === 'time' ? translateLimit(r.stopReason, sim.timeMs, r.stopLine) : null);
  };
  raf = requestAnimationFrame(tick);
  return { stop() { cancelAnimationFrame(raf); raf = 0; } };
}
