export const clamp = (x: number, least: number, most: number): number => Math.max(least, Math.min(most, x));
/** 0 before `from`, 1 after `to`, and smooth between. */
export const ramp = (x: number, from: number, to: number): number => { const t = clamp((x - from) / (to - from), 0, 1); return t * t * (3 - 2 * t); };
/** Speeds up over the first part, holds, and brakes over the last, as a real drive does. */
export function drive(x: number, from: number, to: number, r = 0.2): number {
  const t = (x - from) / (to - from), top = 1 / (1 - r);
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  if (t < r) return (top * t * t) / (2 * r);
  if (t > 1 - r) return 1 - (top * (1 - t) ** 2) / (2 * r);
  return top * (t - r / 2);
}
