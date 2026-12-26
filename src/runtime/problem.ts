import type { RunResult } from './java/interpreter';
import type { Simulation } from '../sim/simulation';
import { missingImports } from './java/imports';
import { translateDiagnostic, translateLimit, translateMissingImport, translateThrow, type FriendlyError } from './errorTranslator';

/** What went wrong with a run, in the order a learner should hear it: a compile error, then an import
    that Android Studio would ask for, then a crash, then a wait that is far too long or a loop that never ended. Null when the
    program ran to its end. */
export function firstProblem(run: RunResult, sim: Simulation, source: string): FriendlyError | null {
  const firstError = run.diagnostics.find((d) => d.severity === 'error');
  if (firstError) return translateDiagnostic(firstError, source);
  const missing = missingImports(source)[0];
  if (missing) return translateMissingImport(missing, source);
  if (run.thrown) return translateThrow(run.thrown, source);
  if (run.stopReason === 'wait') return translateLimit('wait', run.waitMs!, run.stopLine);
  if (run.stopReason === 'steps' || run.stopReason === 'time' || run.stopReason === 'simTime') {
    return translateLimit(run.stopReason, sim.timeMs, run.stopLine);
  }
  return null;
}
