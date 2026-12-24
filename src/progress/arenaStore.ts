/* What the arena remembers, in this browser only: the camera, the sound, best times and scores, and the
   player's own driver program. It is never in a progress file and never sent to a class. */

interface Saved { camera: string; muted: boolean; code: string | null; best: Record<string, number> }
const KEY = 'nebula.arena.v1';
const MAX_CODE = 40_000;
let cache: Saved | null = null;

/** Takes only known fields of the right kind, so an edited save cannot break the page. */
export function readArena(raw: unknown): Saved {
  const out: Saved = { camera: 'chase', muted: false, code: null, best: {} };
  if (typeof raw !== 'object' || raw === null) return out;
  const { camera, muted, code, best } = raw as Record<string, unknown>;
  if (typeof camera === 'string' && camera.length < 20) out.camera = camera;
  out.muted = muted === true;
  if (typeof code === 'string' && code.length <= MAX_CODE) out.code = code;
  if (typeof best === 'object' && best !== null) for (const [k, v] of Object.entries(best)) if (typeof v === 'number' && Number.isFinite(v) && v >= 0) out.best[k] = v;
  return out;
}
export function arenaSaved(): Saved {
  if (!cache) try { cache = readArena(JSON.parse(localStorage.getItem(KEY) ?? 'null')); } catch { cache = readArena(null); }
  return cache;
}
export function saveArena(change: Partial<Saved>): void {
  Object.assign(arenaSaved(), change);
  try { localStorage.setItem(KEY, JSON.stringify(arenaSaved())); } catch { /* Full or blocked. This visit still works. */ }
}
/** Keeps the best. `less` is for times, where a smaller number wins. True when this one is a new best. */
export function offerBest(round: string, value: number, less: boolean): boolean {
  const old = arenaSaved().best[round];
  if (old !== undefined && (less ? value >= old : value <= old)) return false;
  saveArena({ best: { ...arenaSaved().best, [round]: value } });
  return true;
}
