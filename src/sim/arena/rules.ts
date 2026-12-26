import season from '../../../content/season/biobuzz.json';

/* The rules of a match: the clock, and what is allowed when. It decides nothing about physics. */

const { autoSeconds: AUTO_S, gapSeconds: GAP_S, driverSeconds: DRIVER_S, flowerOpensAtSecondsLeft: FLOWER_S } = season.match;

export type Phase = 'auto' | 'gap' | 'driver';
/** Which part of a match it is, and how long is left of it, this many seconds in. */
export function matchClock(s: number, parts: 'auto' | 'driver' | 'both'): { phase: Phase; left: number } {
  if (parts === 'auto') return { phase: 'auto', left: Math.max(0, AUTO_S - s) };
  const before = parts === 'both' ? AUTO_S + GAP_S : 0;
  if (s < before) return s < AUTO_S ? { phase: 'auto', left: AUTO_S - s } : { phase: 'gap', left: before - s };
  return { phase: 'driver', left: Math.max(0, before + DRIVER_S - s) };
}
export const flowersOpenAt = (phase: Phase, left: number): boolean => phase === 'driver' && left <= FLOWER_S;
