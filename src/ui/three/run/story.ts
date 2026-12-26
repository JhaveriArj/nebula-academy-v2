import { drive, ramp } from './ease';
import { DECK, EDGE_Z, LAUNCH_Z, TURN_X } from './land';

/* When everything on the robot run happens. The page, the 3D and the tests all read it from here. */

export const HALF = 0.2286;
const LIFT = 0.3;
const START_X = 5.15;
const STOP_Z = EDGE_Z + HALF + 0.17;
/** The step Nebula rides on, measured from the middle of the robot. */
export const STEP = { back: 0.4, high: 0.085 };
export const NEBULA = 0.6;
/** The handle Nebula holds, on the robot. */
export const BAR = { y: 0.392, z: 0.286 };
/** Where Nebula stands at the keyboard, and which way that faces. */
export const SPOT = { x: -0.8, z: 0.2, face: 0.42 };

/** Turns of the story the page also needs, so words and moves cannot drift apart. */
export const BEATS = { line1: [0.2, 0.36], run1: 0.4, line2: [0.44, 0.56], run2: 0.59, lower: [0.68, 0.79], leave: [0.81, 1.04], ahead: [1.2, 1.56], turn: [1.6, 1.71], stop: 1.735, green: [1.792, 1.8], gate: [1.81, 2.01], cross: [2.03, 2.54],
  rise: [2.7, 2.98], planks: [2.98, 3.13], bridge: [3.12, 3.36], left: 3.66, pick: 3.755, door: [3.85, 3.93], enter: [3.84, 4.12],
  sort: [4.24, 4.54], start: 4.62, open: [4.96, 5.2], shots: [5.24, 5.29, 5.34, 5.4], flight: 0.085, tip: 5.5 } as const;
/** How far the story goes. */
export const LAST = 6;
export const LINES = ['rightDrive.setPower(0.5);', 'leftDrive.setPower(0.5);'];

/* Across the yard: forward moves and slides, each [from, to, metres]. The robot faces the same way throughout. */
const ROW = [DECK.near - 1.6, DECK.near - 4.5, DECK.near - 6.7] as const;
const YARD: [number, number, number][] = [[...BEATS.bridge, ROW[0] - STOP_Z], [3.42, 3.56, ROW[1] - ROW[0]], [3.64, 3.76, ROW[2] - ROW[1]], [...BEATS.enter, LAUNCH_Z - ROW[2]]];
const SIDE = 0.98;
const SLIDES: [number, number, number][] = [[3.34, 3.45, SIDE], [3.54, 3.66, -2 * SIDE], [3.765, 3.85, SIDE]];
/** Where the glowing ball waits. */
export const PRIZE = { x: TURN_X - SIDE, z: ROW[2] - HALF + 0.02 };
/** The two rocks that cross the deck. They go by the story too, so the gap is always there when the robot is. */
export const ROCKS = [{ z: ROW[0] - 1.25, r: 0.56, pass: -0.32, at: 3.475, rate: -11 }, { z: ROW[1] - 0.95, r: 0.6, pass: 0.34, at: 3.68, rate: 11 }] as const;
export const rockX = (i: 0 | 1, s: number): number => TURN_X + ROCKS[i].pass + (s - ROCKS[i].at) * ROCKS[i].rate;

export interface Stand { x: number; y: number; z: number; turn: number }
export function storyPose(s: number): Stand {
  const x = SLIDES.reduce((sum, [from, to, by]) => sum + by * drive(s, from, to, 0.3), 0) + START_X * drive(s, ...BEATS.leave) + (TURN_X - START_X) * drive(s, ...BEATS.ahead, 0.16);
  const z = STOP_Z * drive(s, ...BEATS.cross, 0.14) + YARD.reduce((sum, [from, to, by]) => sum + by * drive(s, from, to), 0);
  const y = LIFT * (1 - ramp(s, ...BEATS.lower));
  return { x, y, z, turn: (Math.PI / 2) * drive(s, ...BEATS.turn, 0.3) };
}
