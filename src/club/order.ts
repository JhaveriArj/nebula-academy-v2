/* The order answers are shown in. Lesson files list the right answer first so they are quick to
   check; learners see a mixed order that stays the same every time they come back. */

export function mixed<T>(options: readonly T[], key: string): { option: T; index: number }[] {
  let seed = 2166136261 + 7;
  for (const c of key) seed = Math.imul(seed ^ c.charCodeAt(0), 16777619) >>> 0;
  const next = () => { seed = (seed + 0x6d2b79f5) >>> 0; let t = seed; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const out = options.map((option, index) => ({ option, index }));
  for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(next() * (i + 1)); [out[i], out[j]] = [out[j]!, out[i]!]; }
  return out;
}
