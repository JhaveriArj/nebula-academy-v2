import { ramp } from './ease';

/* The lie of the land on the robot run. Metres, y up. */

export const TURN_X = 11.8;
/** The gates in the launch bay. */
export const ARCH_X = [6.35, 7.55, 8.75, 9.95, 11.15];
export const DOOR_Z = -3;
export const EDGE_Z = -9.4;
export const CRATER = { x: TURN_X - 1.2, r: 13 };
export const CRATER_Z = EDGE_Z - Math.sqrt(CRATER.r ** 2 - (TURN_X - CRATER.x) ** 2);

/** The yard: a deck that floats over the crater, with a bridge from the edge to it and a door at its far end. */
export const DECK = { near: EDGE_Z - 2.6, far: EDGE_Z - 11.6, wide: 3.7 };
/** The middle of the round control room, which is also the middle of the arena. The robot stops at LAUNCH_Z, a little to the left of it. */
export const HUB = { x: TURN_X + 0.3237, z: DECK.far - 3.9, r: 4.05 };
export const LAUNCH_Z = HUB.z + 1.26;

const lattice = (x: number, y: number) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
function noise(x: number, y: number): number {
  const [i, j] = [Math.floor(x), Math.floor(y)], [u, v] = [x - i, y - j].map((f) => f * f * (3 - 2 * f)) as [number, number];
  return (lattice(i, j) * (1 - u) + lattice(i + 1, j) * u) * (1 - v) + (lattice(i, j + 1) * (1 - u) + lattice(i + 1, j + 1) * u) * v;
}
export const bumps = (x: number, y: number) => noise(x, y) * 0.55 + noise(x * 2.1 + 9, y * 2.1) * 0.28 + noise(x * 4.7, y * 4.7 + 5) * 0.17;

/** How high the ground is. The robot, its sensor and the picture all use this one answer. */
export function ground(x: number, z: number): number {
  if (z > DOOR_Z - 1.1) return 0;
  const d = Math.hypot(x - CRATER.x, z - CRATER_Z), into = CRATER.r - d;
  if (into > 0) return -1.5 * Math.min(1, into / 0.22) - 3.6 * ramp(into, 0.2, 6.5) + 1.5 * (bumps(x * 0.9, z * 0.9) - 0.5) * ramp(into, 0.1, 2) - 1.1 * ramp(into, 6, 13);
  const road = 1 - ramp(Math.abs(x - TURN_X), 0.55, 1.9);
  const rim = 0.55 * Math.exp(-(((into + 0.9) / 0.9) ** 2)) * ramp(Math.abs(x - TURN_X), 1.3, 3.4);
  const wide = (bumps(x * 0.42 + 3, z * 0.42) - 0.45) * 0.9 * ramp(Math.abs(x - TURN_X), 1.2, 5);
  return (wide + rim) * (1 - road) + (bumps(x * 2.4, z * 2.4) - 0.5) * 0.035 * (1 - road * 0.6);
}
