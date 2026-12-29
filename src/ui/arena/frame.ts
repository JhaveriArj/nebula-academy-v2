import { FLOWERS } from '../../sim/arena/physics';
import { HIVE, type V3 } from '../../sim/arena/hive';
import type { Alliance } from '../../sim/biobuzz';

/* Where a camera stands and which way it looks, worked out from what has to be in the picture. It draws nothing and
   keeps nothing between pictures, so a test can ask it about any place on the field. view.ts moves the real camera
   there smoothly.

   A turn is like a robot's heading: 0 looks along -z, and more turns left. A tilt is up from level. */

/** The picture, and the parts of it that the score bar and the ball counter cover, as parts of its height. */
export interface Lens { aspect: number; top: number; bottom: number; /** The nearest your raised HIVE may come while you aim, metres, so it never fills a small picture. */ clear?: number }
/** How high and how far away the player likes the camera. 1 is where it starts. */
export interface Taste { high: number; far: number }
export interface Shot { eye: V3; turn: number; tilt: number; fov: number; /** Everything asked for is in the picture. */ fits: boolean }
export interface Subject { x: number; z: number; heading: number; who: Alliance; /** How far the HIVE leans: the angle it is drawn at. */ lean: number }

const rad = Math.PI / 180;
/** Part of the width left clear at each side, and a little more height than the bar covers. */
const EDGE = 0.03, GAP = 0.012;
/** The painted HIVE is a little bigger than the one the balls meet. */
const PAINT = 0.035;

/** The corners of the CELL that is up, wherever the HIVE is in its swing. */
export function raisedCell(who: Alliance, lean: number): V3[] {
  const way = lean > 0 ? -1 : 1, c = Math.cos(lean), s = Math.sin(lean), all: V3[] = [];
  const put = (x: number, y: number, out: number) => { const z = way * out; all.push({ x: HIVE.pivotX[who] + x, y: HIVE.pivotY + y * c - z * s, z: y * s + z * c }); };
  for (const out of [HIVE.back, HIVE.mouth + PAINT]) {
    for (const x of [-HIVE.halfWidth - PAINT, HIVE.halfWidth + PAINT]) { put(x, HIVE.floorY - PAINT, out); put(x, HIVE.sideTop + PAINT, out); }
    put(0, HIVE.peak + PAINT, out);
  }
  return all;
}
/** The robot, and the floor just round it where the next balls lie. */
export function robotSpace(x: number, z: number, heading: number): V3[] {
  const all: V3[] = [], c = Math.cos(heading), s = Math.sin(heading);
  for (const a of [-1, 1]) for (const b of [-1, 1]) {
    all.push({ x: x + (a * c + b * s) * 0.23, y: 0.42, z: z + (-a * s + b * c) * 0.23 });
    all.push({ x: x + (a * c + b * s) * 0.3, y: 0, z: z + (-a * s + b * c) * 0.3 });
  }
  return all;
}

/** A place as this shot sees it: across and up from the middle, as slopes, and how deep. */
function slopes(eye: V3, turn: number, tilt: number, p: V3): { x: number; y: number; deep: number } {
  const dx = p.x - eye.x, dy = p.y - eye.y, dz = p.z - eye.z, st = Math.sin(turn), ct = Math.cos(turn), sp = Math.sin(tilt), cp = Math.cos(tilt);
  const flat = -dx * st - dz * ct, deep = flat * cp + dy * sp;
  return { x: (dx * ct - dz * st) / Math.max(0.02, deep), y: (dy * cp - flat * sp) / Math.max(0.02, deep), deep };
}
/** Where a place is in the picture: 0 to 1 from the left and from the top. */
export function onScreen(s: Shot, aspect: number, p: V3): { x: number; y: number; deep: number } {
  const q = slopes(s.eye, s.turn, s.tilt, p), t = Math.tan((s.fov * rad) / 2);
  return { x: 0.5 + q.x / t / aspect / 2, y: 0.5 - q.y / t / 2, deep: q.deep };
}

/** Turns, tilts and widens a shot by as little as it takes to get every one of these places in the clear part. */
export function include(shot: Omit<Shot, 'fits'>, points: readonly V3[], lens: Lens, widest: number): Shot {
  let { turn, tilt } = shot;
  const { eye } = shot, least = Math.tan((shot.fov * rad) / 2), most = Math.tan((widest * rad) / 2), side = lens.aspect * (1 - 2 * EDGE), up = 1 - 2 * (lens.top + GAP), down = 1 - 2 * (lens.bottom + GAP);
  const cap = (v: number) => Math.max(-6, Math.min(6, v));
  const edges = () => {
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, behind = false;
    for (const p of points) { const s = slopes(eye, turn, tilt, p); behind ||= s.deep < 0.25 || Math.abs(s.x) > 5 || Math.abs(s.y) > 5; const x = cap(s.x), y = cap(s.y); x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    return { x0, x1, y0, y1, behind };
  };
  // Everything in the middle first. That says how wide the lens has to be, and there is only one answer.
  let t = least;
  for (let i = 0; i < 9; i++) {
    const { x0, x1, y0, y1 } = edges();
    t = Math.max(least, (x1 - x0) / 2 / side, (y1 - y0) / (up + down));
    const aim = Math.min(t, most) * (up - down) / 2;
    turn -= Math.max(-0.7, Math.min(0.7, (Math.atan(x0) + Math.atan(x1)) / 2));
    tilt += Math.max(-0.5, Math.min(0.5, (Math.atan(y0) + Math.atan(y1)) / 2 - Math.atan(aim)));
  }
  // A touch wider than that, then back toward where the player looks for as long as nothing leaves the picture.
  t = Math.min(most, Math.max(least, t * 1.025));
  const right = Math.atan(t * side), over = Math.atan(t * up), below = Math.atan(t * down);
  for (let i = 0; i < 6; i++) {
    const { x0, x1, y0, y1 } = edges(), want = Math.atan2(Math.sin(shot.turn - turn), Math.cos(shot.turn - turn)), rise = shot.tilt - tilt;
    turn += 0.8 * Math.max(Math.min(0, -Math.atan(x0) - right), Math.min(Math.max(0, right - Math.atan(x1)), want));
    tilt += 0.8 * Math.max(Math.min(0, Math.atan(y1) - over), Math.min(Math.max(0, Math.atan(y0) + below), rise));
  }
  const { x0, x1, y0, y1, behind } = edges(), need = Math.max(x1 / side, -x0 / side, y1 / up, -y0 / down);
  return { eye, turn, tilt, fov: (2 * Math.atan(Math.max(least, Math.min(need, most * 1.03)))) / rad, fits: !behind && need <= most * 1.03 };
}

const towards = (eye: V3, at: V3) => ({ turn: Math.atan2(-(at.x - eye.x), -(at.z - eye.z)), tilt: Math.atan2(at.y - eye.y, Math.hypot(at.x - eye.x, at.z - eye.z)) });
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
/** More room is needed in a tall, narrow picture. */
const narrowness = (aspect: number) => Math.max(1, 1.25 / aspect);

/** From the driver station: beside the field at your own end. `aiming` asks for your raised HIVE too. */
export function driverShot(me: Subject, lens: Lens, taste: Taste, aiming: boolean): Shot {
  const side = me.who === 'red' ? -1 : 1, narrow = narrowness(lens.aspect), back = (narrow - 1) + (taste.far - 1) * 1.3;
  const usual = { x: side * (2.74 + back), y: 1.4 * taste.high + (narrow - 1) * 0.6, z: side * -0.1 }, look = { x: lerp(side * 0.25, me.x, 0.42), y: 0.4, z: lerp(0, me.z, 0.45) };
  const fov = 57 + Math.max(0, 0.95 - Math.abs(side * 2.74 - me.x) * 0.5) * 17, robot = robotSpace(me.x, me.z, me.heading);
  if (!aiming) return include({ eye: usual, ...towards(usual, look), fov }, robot, lens, 78);
  const all = [...robot, ...raisedCell(me.who, me.lean)];
  // Back and up a little until it all fits, so the robot at your feet and the HIVE over your head share one picture.
  return least((n) => { const eye = { x: usual.x + side * (0.12 + n * 0.85), y: usual.y + 0.22 + n * 0.5, z: usual.z }; return include({ eye, ...towards(eye, look), fov: Math.min(fov, 60) }, all, lens, 66); }, 0, 2.6);
}

/** Behind the robot, looking the way it looks. `turn` is the robot's heading, smoothed. */
export function chaseShot(me: Subject & { turn: number; /** 0 to 1: how much it is under the HIVES. */ near: number; speed: number }, lens: Lens, taste: Taste, aiming: boolean): Shot {
  const { x, z, turn, near: n } = me, fx = -Math.sin(turn), fz = -Math.cos(turn), narrow = narrowness(lens.aspect);
  const far = (1.42 - n * 0.2) * narrow * taste.far, high = (1.12 + n * 0.55) * Math.sqrt(narrow) * taste.high, fov = 54 + me.speed * 5;
  // Out past the desks it stays high enough to see over them.
  const from = (d: number, h: number) => ({ x: x - fx * d, y: Math.max(h, Math.min(1.1, (Math.abs(x - fx * d) - 2.3) * 1.8)), z: z - fz * d }), ahead = 0.72 - n * 0.35, look = { x: x + fx * ahead, y: 0.3 - n * 0.22, z: z + fz * ahead }, robot = robotSpace(x, z, me.heading);
  if (!aiming) { const eye = from(far, high); return include({ eye, ...towards(eye, look), fov }, robot, lens, 72); }
  const cell = raisedCell(me.who, me.lean), all = [...robot, ...cell], room = lens.clear ?? 0;
  // It backs away along the same line. Even with the HIVE behind the robot it never swings round to the front.
  return least((d) => { const eye = from(d, high + (d - far) * 0.5), s = include({ eye, ...towards(eye, look), fov }, all, lens, 66); return room && s.fits && cell.some((p) => Math.hypot(p.x - eye.x, p.y - eye.y, p.z - eye.z) < room) ? { ...s, fits: false } : s; }, far, far + 5);
}

/** The nearest place where everything fits. It fits everywhere further away, so halving the gap finds it. */
function least(at: (n: number) => Shot, from: number, to: number): Shot {
  const first = at(from);
  if (first.fits) return first;
  let lo = from, hi = to, best = at(to);
  for (let i = 0; i < 11; i++) { const mid = (lo + hi) / 2, s = at(mid); if (s.fits) { hi = mid; best = s; } else lo = mid; }
  return best;
}

/** How deep under the HIVES this place is: 0 is well clear and 1 is right by the frame. */
export const under = (x: number, z: number): number => Math.max(0, 1 - Math.max(Math.abs(x) - 0.6, Math.abs(z) - 0.55, 0) / 0.75);

/** On the robot, how close a FLOWER or the wall ahead is: 0 is far and 1 is touching. The camera backs off and rises by this much. */
export function blocked(x: number, z: number, heading: number): number {
  const fx = -Math.sin(heading), fz = -Math.cos(heading), wall = Math.min(fx > 0.001 ? (1.79 - x) / fx : fx < -0.001 ? (-1.79 - x) / fx : 9, fz > 0.001 ? (1.79 - z) / fz : fz < -0.001 ? (-1.79 - z) / fz : 9);
  let near = Math.max(0, Math.min(1, (0.75 - wall) / 0.45)) * 0.55;
  for (const f of FLOWERS) {
    const dx = f.x - x, dz = f.z - z, far = Math.hypot(dx, dz), on = (dx * fx + dz * fz) / Math.max(0.01, far);
    near = Math.max(near, Math.max(0, Math.min(1, (1.25 - far) / 0.6)) * Math.max(0, Math.min(1, (on - 0.55) / 0.3)));
  }
  return near;
}
