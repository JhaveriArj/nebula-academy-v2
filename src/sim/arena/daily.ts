import type { DrillId } from './rounds';
import { MAKES, type Make } from './builds';

/* One challenge a day, the same for everybody, worked out from the date. Nothing is asked of a server. */

const ONES: readonly DrillId[] = ['cycle', 'spots', 'defense', 'endgame', 'gates', 'moving', 'tip', 'twice', 'pickup', 'rings'];
export interface Daily { day: string; drill: DrillId; make: Make; seed: number }
export const dayOf = (d: Date): string => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export function dailyFor(day: string): Daily {
  const n = Math.floor(Date.parse(`${day}T00:00:00Z`) / 86_400_000);
  const drill = ONES[(n * 7) % ONES.length]!;
  // The arm drills need a robot that can do them in time, and every robot can. Only the steps differ.
  return { day, drill, make: MAKES[(n * 5 + Math.floor(n / ONES.length)) % MAKES.length]!, seed: 1 + (n % 1_000_000) };
}
