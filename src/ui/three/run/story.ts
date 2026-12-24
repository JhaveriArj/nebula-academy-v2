import { drive, ramp } from './ease';
import { EDGE_Z, TURN_X } from './land';

/* When everything on the robot run happens. The page, the 3D and the tests all read it from here. */

export const HALF = 0.2286;
const LIFT = 0.3;
const START_X = 5.15;
const STOP_Z = EDGE_Z + HALF + 0.17;
/** The step Nebula rides on, measured from the middle of the robot. */
export const STEP = { back: 0.4, high: 0.085 };
export const NEBULA = 0.6;

/** Turns of the story the page also needs, so words and moves cannot drift apart. */
export const BEATS = { line1: [0.2, 0.36], run1: 0.4, line2: [0.44, 0.56], run2: 0.59, hop: [0.64, 0.73], lower: [0.68, 0.79], leave: [0.81, 1.04], ahead: [1.2, 1.56], turn: [1.6, 1.71], stop: 1.735, cross: [2.03, 2.54] } as const;
export const LINES = ['rightDrive.setPower(0.5);', 'leftDrive.setPower(0.5);'];

export interface Stand { x: number; y: number; z: number; turn: number }
export function storyPose(s: number): Stand {
  const x = START_X * drive(s, ...BEATS.leave) + (TURN_X - START_X) * drive(s, ...BEATS.ahead, 0.16);
  const z = STOP_Z * drive(s, ...BEATS.cross, 0.14);
  const y = LIFT * (1 - ramp(s, ...BEATS.lower));
  return { x, y, z, turn: (Math.PI / 2) * drive(s, ...BEATS.turn, 0.3) };
}
