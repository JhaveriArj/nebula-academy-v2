import { ARENA_DRIVE, ARENA_TICKS_PER_REV, type DriveSpec } from '../drivetrain';

/* The three robots in the arena. All are our own designs, and each really drives differently: the motors,
   weight and size below go into the physics.

   Motors are the goBILDA 5203 series, from the maker's pages (see drivetrain.ts):
   13.7:1 is 435 rpm, 18.7 kg.cm and 384.5 ticks a turn. 19.2:1 is 312 rpm, 24.3 kg.cm and 537.7 ticks.
   Weights, sizes and how fast each feeds a ball are guesses, picked so each robot is good at something. */

export type Make = 'quick' | 'steady' | 'turret';
export interface Build {
  drive: DriveSpec;
  ticksPerRev: number;
  /** Half its width and length, metres. */
  half: number;
  /** Half the width of its pick-up, metres. */
  pickHalf: number;
  /** Seconds to feed one ball. */
  feedS: number;
  /** How high its weight sits, metres. */
  weightUp: number;
  /** Its launcher turns by itself. */
  turret: boolean;
}

export const BUILDS: Record<Make, Build> = {
  quick: { drive: { ...ARENA_DRIVE, massKg: 11 }, ticksPerRev: ARENA_TICKS_PER_REV, half: 0.206, pickHalf: 0.18, feedS: 0.26, weightUp: 0.11, turret: false },
  steady: { drive: { freeRpm: 312, stallNm: 24.3 * 0.0980665, wheelR: 0.052, massKg: 18 }, ticksPerRev: 537.7, half: 0.2286, pickHalf: 0.215, feedS: 0.2, weightUp: 0.095, turret: false },
  turret: { drive: { ...ARENA_DRIVE, wheelR: 0.048, massKg: 14 }, ticksPerRev: ARENA_TICKS_PER_REV, half: 0.2286, pickHalf: 0.19, feedS: 0.3, weightUp: 0.125, turret: true },
};
export const MAKES = Object.keys(BUILDS) as Make[];

/** The turret's servo goes from 0 to 1. Halfway is straight ahead, and a bigger number turns it left. */
export const TURRET = { rangeRad: (300 * Math.PI) / 180, radS: (400 * Math.PI) / 180 } as const;
export const turretAngle = (position: number): number => (Math.max(0, Math.min(1, position)) - 0.5) * TURRET.rangeRad;
