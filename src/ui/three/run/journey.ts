import * as THREE from 'three';
import { posing } from '../capable';
import { contactShadow, createPainter, dispose, drawn, fit, makeRenderer, model, studio, sun } from '../base';
import { dress, loadGrain, loadPicture } from '../materials';
import { makeNebula } from '../nebula';
import { makeActor } from './actor';
import { makeActs, type Clip } from './nebula-acts';
import { DOOR_Z, EDGE_Z, ground } from './land';
import { bay, crater, workshop, type Now, type Place } from './places';
import { arena, control, makePrize, shotAt, yard } from './farther';
import { BAR, BEATS, HALF, LAST, LINES, NEBULA, PRIZE, STEP, storyPose, type Stand } from './story';
import { Kit, clamp, makePaints, motes, puff, ramp } from './kit';

/* Nebula's robot run: the 3D behind the home page. Everything the robot does is worked out from one number,
   `s`, the place in the story, so scrolling up undoes it exactly. 0 to 1 is the workshop, 1 to 2 the launch
   bay, 2 to 3 the crater, 3 to 4 the asteroid yard, 4 to 5 the control room and 5 to 6 the arena. Only small life, like dust, arms and breathing, runs on the clock. */

export interface Told {
  s: number;
  /** Letters of each line Nebula has typed. */
  typed: [number, number];
  power: number; speed: number; volts: number;
  /** What the distance sensor reads, and where on the screen to write it. */
  gap: { cm: number; x: number; y: number; far: boolean } | null;
  /** Where the driver's stick is while the robot crosses the yard, -1 to 1. */
  stick: { x: number; y: number } | null;
}
export interface Journey { goTo(s: number): void; begin(): void; act(clip: Clip): void; destroy(): void }

const WHEEL_R = 0.048;
/** Parts of a place made ready in one frame. */
const WARM_AT_ONCE = 4;
/** Camera places. `on` says what they are measured from: the room, or the robot. */
type V = [number, number, number];
interface Shot { s: number; on: 'room' | 'robot'; eye: V; look: V; lens?: number; /** What a phone looks at instead, so Nebula stays in a narrow picture. */ slim?: V; slimLens?: number; /** And where it stands. */ slimEye?: V }
/** How quickly the robot may gain speed when it follows the scroll: places per second, each second. */
const FASTER = 2.4;
/** The quickest the robot may drive, in metres a second, and turn, in radians a second, to catch up. */
const TOP_SPEED = 11, TOP_TURN = 7;
/** So this is the quickest the story may go here. It looks a little ahead, to slow down before a turn. */
function canGo(s: number, way: number): number {
  let most = Infinity;
  for (let i = 0; i < 4; i++) {
    const a = storyPose(s + way * i * 0.02), b = storyPose(s + way * (i + 1) * 0.02);
    most = Math.min(most, (TOP_SPEED * 0.02) / Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z), (TOP_TURN * 0.02) / Math.abs(b.turn - a.turn));
  }
  return most;
}

const WIDE: Shot[] = [
  { s: 0, on: 'room', eye: [0.42, 0.92, 2.4], look: [-0.25, 0.66, 0.1], lens: 34, slim: [-0.42, 0.56, 0.1], slimLens: 44 },
  { s: 0.13, on: 'room', eye: [0.32, 0.92, 2.28], look: [-0.27, 0.64, 0.1], lens: 34, slim: [-0.44, 0.55, 0.1], slimLens: 44 },
  // Over the keys, from Nebula's left: the face, both hands and what they touch.
  { s: 0.22, on: 'room', eye: [0.16, 0.8, 1.2], look: [-0.74, 0.42, 0.28], lens: 32 },
  { s: 0.35, on: 'room', eye: [0.3, 0.76, 1.1], look: [-0.72, 0.42, 0.27], lens: 32 },
  { s: 0.415, on: 'room', eye: [1.17, 0.78, 1.2], look: [-0.2, 0.435, 0.02], lens: 38, slim: [-0.28, 0.38, 0.12], slimLens: 48 },
  { s: 0.6, on: 'room', eye: [1.17, 0.84, 1.32], look: [-0.19, 0.42, 0.02], lens: 37, slim: [-0.28, 0.38, 0.12], slimLens: 48 },
  { s: 0.7, on: 'room', eye: [1.2, 0.78, 1.95], look: [-0.28, 0.45, 0.02], lens: 37, slim: [-0.3, 0.38, 0.1], slimLens: 44 },
  { s: 0.8, on: 'room', eye: [1.15, 0.7, 1.95], look: [-0.27, 0.47, 0.02], lens: 36, slim: [-0.3, 0.38, 0.1], slimLens: 42 },
  { s: 0.88, on: 'robot', eye: [1.35, 0.6, 2.05], look: [0.05, 0.42, 0], lens: 36 },
  { s: 1.04, on: 'robot', eye: [2.35, 0.5, 1.45], look: [0.15, 0.5, -0.08], lens: 40, slim: [0.1, 0.28, 0] },
  // Ahead of the robot, looking back: the face, and each gate lighting up behind it.
  { s: 1.2, on: 'robot', eye: [2.25, 0.62, 1.4], look: [0.05, 0.56, -0.1], lens: 38, slim: [0, 0.3, 0] },
  { s: 1.4, on: 'robot', eye: [2.15, 0.6, 1.1], look: [-0.05, 0.56, -0.15], lens: 38, slim: [0, 0.3, 0], slimLens: 44 },
  { s: 1.58, on: 'robot', eye: [2.0, 0.7, 0.95], look: [0, 0.48, -0.05], lens: 36, slim: [0, 0.28, 0], slimLens: 44 },
  { s: 1.74, on: 'robot', eye: [1.82, 0.68, -0.58], look: [0, 0.42, 0.24], lens: 37, slim: [0, 0.28, 0], slimLens: 44 },
  { s: 1.84, on: 'robot', eye: [1.9, 0.74, -0.2], look: [0, 0.45, 0.2], lens: 38, slim: [0, 0.28, 0], slimLens: 44 },
  // A little behind, so the open door and the moon show, then beside the robot all the way through and round
  // to the front. The door is 1.6 m to each side, so the camera keeps nearer than that while it passes.
  { s: 2.01, on: 'robot', eye: [1.7, 0.92, 1.75], look: [0, 0.62, -0.55], lens: 43, slim: [0, 0.4, -0.3], slimLens: 46 },
  { s: 2.12, on: 'robot', eye: [1.22, 0.86, 1.3], look: [-0.1, 0.55, -0.2], lens: 48, slim: [0, 0.32, 0], slimLens: 50 },
  { s: 2.22, on: 'robot', eye: [1.1, 0.8, 0.35], look: [-0.06, 0.46, 0.08], lens: 55, slim: [0, 0.32, 0.12], slimLens: 58 },
  { s: 2.31, on: 'robot', eye: [1.35, 0.72, -0.7], look: [0, 0.42, 0.18], lens: 47, slim: [0, 0.3, 0.12], slimLens: 52 },
  { s: 2.4, on: 'robot', eye: [1.9, 0.64, -1.3], look: [0, 0.42, 0.08], lens: 38, slim: [0, 0.26, 0.05], slimLens: 46 },
  { s: 2.52, on: 'robot', eye: [1.6, 0.56, -1.9], look: [0.02, 0.3, -0.02], lens: 38, slim: [0, 0.2, 0], slimLens: 46 },
  { s: 2.69, on: 'robot', eye: [1.55, 0.6, -1.75], look: [0.02, 0.32, 0], lens: 38, slim: [0, 0.2, 0], slimLens: 46 },
  { s: 2.82, on: 'robot', eye: [2.6, 1.3, 0.3], look: [0.0, 0.35, -0.7], lens: 42 },
  { s: 2.93, on: 'robot', eye: [1.55, 1.95, 3.5], look: [0.15, 0.42, -2], lens: 44, slim: [0.1, 0, -1.4] },
  { s: 3, on: 'robot', eye: [1.0, 2.2, 4.0], look: [0.15, 0.5, -2.6], lens: 46, slim: [0.1, 0, -1.8] },
  { s: 3.1, on: 'robot', eye: [2.3, 1.0, 1.1], look: [-0.1, 0.3, -0.45], lens: 46, slim: [0, 0.22, 0.05], slimLens: 52 },
  { s: 3.24, on: 'robot', eye: [2.5, 0.62, -0.95], look: [0, 0.36, -0.18], lens: 42, slim: [0, 0.24, 0.05], slimLens: 52 },
  // Beside the robot and a little ahead: Nebula on the left, the rock going by on the right.
  { s: 3.36, on: 'robot', eye: [2.45, 1.1, -1.25], look: [0.0, 0.42, -0.5], lens: 42, slim: [0, 0.26, -0.45], slimLens: 58 },
  { s: 3.5, on: 'robot', eye: [2.2, 1.2, -1.45], look: [0, 0.4, -0.35], lens: 42, slim: [0, 0.24, -0.35], slimLens: 58 },
  { s: 3.6, on: 'robot', eye: [2.2, 1.5, -1.5], look: [0, 0.38, -0.35], lens: 42, slim: [0, 0.2, -0.35], slimLens: 58 },
  // Up and over the next rock, which goes by underneath.
  { s: 3.69, on: 'robot', eye: [1.9, 2.0, -1.5], look: [0, 0.36, -0.2], lens: 42, slim: [0, 0.1, -0.2], slimLens: 54 },
  { s: 3.79, on: 'robot', eye: [1.6, 0.64, -0.95], look: [0, 0.35, -0.05], lens: 38, slim: [0, 0.12, -0.1], slimLens: 46 },
  { s: 3.88, on: 'robot', eye: [1.75, 0.92, 0.65], look: [-0.08, 0.5, -0.1], lens: 42, slim: [0, 0.2, 0.05], slimLens: 50 },
  { s: 3.96, on: 'robot', eye: [1.2, 1.12, 2.0], look: [-0.3, 0.72, -0.75], lens: 45, slim: [0, 0.35, -1.2] },
  { s: 4.06, on: 'robot', eye: [0.75, 1.15, 2.3], look: [-0.1, 0.85, -1.3], lens: 47, slim: [0, 0.7, -1.4] },
  // Behind Nebula's shoulder: the face, the loose line of code and the three groups in one picture.
  { s: 4.2, on: 'robot', eye: [1.3, 1.2, 2.2], look: [0.3, 0.86, -1.2], lens: 50, slimEye: [0.3, 1.25, 2.6], slim: [0, 0.62, -1.9], slimLens: 58 },
  { s: 4.36, on: 'robot', eye: [1.4, 1.05, 1.85], look: [0.24, 0.8, -0.9], lens: 49, slimEye: [0.45, 1.15, 2.35], slim: [0, 0.57, -1.6], slimLens: 60 },
  { s: 4.5, on: 'robot', eye: [1.4, 1.1, 1.9], look: [0.27, 0.82, -1.0], lens: 49, slimEye: [0.35, 1.2, 2.5], slim: [0, 0.62, -1.8], slimLens: 60 },
  { s: 4.66, on: 'robot', eye: [1.35, 1.2, 2.1], look: [0.32, 0.84, -1.2], lens: 49, slimEye: [0.3, 1.25, 2.6], slim: [0, 0.59, -1.9], slimLens: 60 },
  { s: 4.88, on: 'robot', eye: [1.3, 1.1, 2.15], look: [0.26, 0.84, -1.2], lens: 49, slimEye: [0.3, 1.2, 2.6], slim: [0, 0.52, -1.8], slimLens: 58 },
  { s: 4.99, on: 'robot', eye: [1.15, 0.95, 2.15], look: [0, 0.9, -1.4], lens: 51, slim: [0, 0.4, -1.5] },
  { s: 5.12, on: 'robot', eye: [1.2, 0.98, 2.0], look: [0.02, 0.9, -1.3], lens: 55, slim: [-0.1, 0.65, -1.4], slimLens: 58 },
  { s: 5.24, on: 'robot', eye: [1.45, 1.0, 1.65], look: [0.05, 0.78, -0.8], lens: 53, slim: [-0.2, 0.42, -0.6], slimLens: 60 },
  { s: 5.44, on: 'robot', eye: [1.4, 1.0, 1.6], look: [0.03, 0.84, -0.85], lens: 55, slim: [-0.2, 0.52, -0.8], slimLens: 62 },
  // Close enough to see the jump, the slip and the wave, with the HIVE over Nebula's shoulder.
  { s: 5.56, on: 'robot', eye: [1.42, 1.08, 1.7], look: [0.0, 0.7, -0.8], lens: 55, slim: [-0.22, 0.42, -0.6], slimLens: 62 },
  { s: 5.8, on: 'robot', eye: [1.42, 1.1, 1.72], look: [0.0, 0.71, -0.8], lens: 55, slim: [-0.22, 0.42, -0.6], slimLens: 62 },
  { s: 6, on: 'robot', eye: [1.45, 1.1, 1.95], look: [0.0, 0.82, -1.0], lens: 55, slim: [-0.15, 0.55, -0.9], slimLens: 62 },
];

/* The camera's way through the story: the angle round the subject, how far out, how high, where it looks and
   the lens. It flows through each shot instead of stopping at it, and turns round only where the shots do. */
interface Way { s: number[]; at: number[][]; slope: number[][] }
function wayOf(tall: boolean): Way {
  const s = WIDE.map((k) => k.s), at = WIDE.map((k) => {
    const l = (tall && k.slim) || k.look, e = (tall && k.slimEye) || k.eye;
    return [Math.atan2(e[0] - l[0], e[2] - l[2]), Math.hypot(e[0] - l[0], e[2] - l[2]), e[1] - l[1], ...l, (tall && k.slimLens) || k.lens || 36];
  });
  const slope = at.map((v, i) => v.map((x, n) => {
    // In the workshop it comes to rest at every shot: there Nebula works, and the camera waits.
    if (s[i]! < 0.9 || i === at.length - 1) return 0;
    const h = s[i]! - s[i - 1]!, g = s[i + 1]! - s[i]!, a = (x - at[i - 1]![n]!) / h, b = (at[i + 1]![n]! - x) / g;
    return a * b <= 0 ? 0 : (3 * (h + g)) / ((2 * g + h) / a + (g + 2 * h) / b);
  }));
  return { s, at, slope };
}
const WIDE_PATH = wayOf(false), SLIM_PATH = wayOf(true);
function along({ s, at, slope }: Way, now: number): number[] {
  const j = s.findIndex((x) => x > now), b = j < 0 ? s.length - 1 : Math.max(1, j), a = b - 1, h = s[b]! - s[a]!, t = clamp((now - s[a]!) / h, 0, 1), t2 = t * t, t3 = t2 * t;
  return at[a]!.map((x, n) => (2 * t3 - 3 * t2 + 1) * x + (t3 - 2 * t2 + t) * h * slope[a]![n]! + (3 * t2 - 2 * t3) * at[b]![n]! + (t3 - t2) * h * slope[b]![n]!);
}

/** The light in each place. It blends from one to the next as the robot goes through a door. */
interface Mood { key: number; strength: number; from: V; sky: number; soil: number; hemi: number; room: number; fog: number; thick: number; dust: number; /** The light from behind, that draws an edge round Nebula and the robot. */ rim: [number, number, V]; lamps: [V, number, number][] }
const MOODS: Mood[] = [
  { key: 0xffdcb4, strength: 3.1, from: [1.7, 4.0, 2.9], sky: 0xa6a8dc, soil: 0x4a3c40, hemi: 0.85, room: 0.55, fog: 0x1a1430, thick: 0.012, dust: 0x9a7a62, rim: [0xb48cff, 2.8, [-1.5, 2.2, -4]], lamps: [[[-1.7, 1.2, -1.2], 0xffa45c, 5.5], [[1.6, 1.7, -0.7], 0x8f6bff, 5], [[-0.25, 1.0, 1.5], 0xffeede, 7.5]] },
  { key: 0xfff0dc, strength: 3.0, from: [2.4, 4.2, 3.0], sky: 0xa9dcf0, soil: 0x36506a, hemi: 1.0, room: 0.55, fog: 0x12384a, thick: 0.016, dust: 0x6fa6bc, rim: [0xc8f6ff, 4.2, [-2.6, 2.6, -2.6]], lamps: [[[0.4, 1.3, 1.9], 0xeaf4ff, 4.5], [[-1.3, 1.25, -0.8], 0x55e4ff, 5], [[1.6, 0.9, -1.2], 0xff9a5c, 3]] },
  { key: 0xffc79a, strength: 3.6, from: [2.7, 2.5, -3.0], sky: 0x8290e8, soil: 0x40284e, hemi: 0.62, room: 0.5, fog: 0x2e1748, thick: 0.017, dust: 0xb07a96, rim: [0xcdb4ff, 5.2, [-2.8, 2.4, 2.4]], lamps: [[[0.9, 1.1, -1.0], 0xfff4ea, 6.5], [[0.4, -1.4, -3.4], 0xa64dff, 15], [[-1.6, 0.9, 0.9], 0xff6aa8, 5]] },
  { key: 0xfff4e4, strength: 2.9, from: [2.5, 3.3, -2.3], sky: 0x8fdcc4, soil: 0x1c4a40, hemi: 0.85, room: 0.5, fog: 0x0b352b, thick: 0.018, dust: 0x4fc08e, rim: [0xc8ffe6, 5.6, [-1.7, 3.8, 1.9]], lamps: [[[0.75, 1.0, -0.25], 0xf6fff6, 2.2], [[-1.4, 0.4, -1.8], 0x2ee58f, 6], [[0.6, 1.2, 2.4], 0xffd36b, 3]] },
  { key: 0xfff2dc, strength: 2.8, from: [2.0, 3.6, 2.4], sky: 0xfff3da, soil: 0xa38f6c, hemi: 1.0, room: 0.6, fog: 0x3a2e18, thick: 0.01, dust: 0xb09a62, rim: [0xffe6b8, 5.6, [-2.4, 2.7, -2.0]], lamps: [[[1.0, 1.0, 1.3], 0xfff2de, 3], [[-1.8, 1.4, -1.0], 0xffc14d, 4], [[1.8, 1.7, -1.4], 0xffe2a8, 5]] },
  { key: 0xfff6ea, strength: 3.2, from: [2.0, 4.2, 2.6], sky: 0xd8dcff, soil: 0x54406e, hemi: 0.95, room: 0.58, fog: 0x1a1236, thick: 0.006, dust: 0xffb48a, rim: [0xd6c2ff, 5.6, [-2.4, 2.7, -2.0]], lamps: [[[1.0, 1.0, 1.2], 0xfff4ec, 2.6], [[2.9, 1.8, -1.6], 0x4a86ff, 8], [[0.3, 2.4, -3.6], 0x9c6bff, 12]] },
];

const DOORS: [number, number][] = [[0.93, 1.06], [1.86, 2.16], [2.98, 3.3], [3.95, 4.08], [4.98, 5.2]];

export async function createJourney(host: HTMLElement, small: boolean, onGiveUp: () => void, tell: (now: Told) => void): Promise<Journey> {
  const renderer = makeRenderer(host);
  const grain = await loadGrain(renderer);
  const [bot, mascot, light, worn, cloth, soil] = await Promise.all([
    model('robot-hero').then((g) => dress(g, 'robot-hero', renderer, grain)), model('mascot'), studio(renderer), loadPicture('worn'), loadPicture('cloth'), loadPicture('ground')]);
  for (const t of [worn, cloth, soil]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; }
  renderer.toneMappingExposure = 1.08;
  const scene = new THREE.Scene();
  const nebula = makeNebula(renderer, { size: small ? 512 : 1024, glow: 1.15, heart: new THREE.Vector3(0.12, 0.3, -1), side: new THREE.Vector3(-0.42, 0.86, 0.3) });
  scene.background = nebula.texture;
  scene.environment = light;
  const fog = new THREE.FogExp2(0x1a1430, 0.03);
  scene.fog = fog;

  const paints = makePaints(worn);
  const pics = { worn, ground: soil, dots: Math.min(2, devicePixelRatio), lite: small };
  const shop = workshop(paints, pics);
  const places: (Place | null)[] = [shop, null, null, null, null, null];
  scene.add(shop.group);

  /* Lamps. Always the same ones, moved from place to place, so nothing has to be built again. */
  const key = sun(3.4, 2.5);
  key.shadow.mapSize.setScalar(1024);
  const hemi = new THREE.HemisphereLight();
  const rim = new THREE.DirectionalLight(0xb48cff, 1.3);
  const lamps = MOODS[0]!.lamps.map(() => new THREE.PointLight(0xffffff, 1, 7, 1.7));
  scene.add(key, key.target, hemi, rim, rim.target, ...lamps);

  /* The robot, with the step Nebula rides on. */
  const robot = new THREE.Group(), body = new THREE.Group();
  body.add(...[...bot.scene.children].filter((o) => !o.name.startsWith('wheel')));
  const rider = new Kit(paints).box('dark', [0.3, 0.022, 0.2], [0, STEP.high - 0.012, STEP.back], undefined, 0.008).box('orange', [0.3, 0.012, 0.018], [0, STEP.high - 0.004, STEP.back + 0.095])
    .line('steel', 0.009, [[-0.12, STEP.high, 0.31], [-0.12, 0.25, 0.272], [-0.12, BAR.y - 0.004, BAR.z]]).line('steel', 0.009, [[0.12, STEP.high, 0.31], [0.12, 0.25, 0.272], [0.12, BAR.y - 0.004, BAR.z]]).tube('orange', 0.013, 0.27, [0, BAR.y, BAR.z], [0, 0, Math.PI / 2]).tube('dark', 0.0142, 0.075, [-0.0975, BAR.y, BAR.z], [0, 0, Math.PI / 2]).tube('dark', 0.0142, 0.075, [0.0975, BAR.y, BAR.z], [0, 0, Math.PI / 2])
    .tube('dark', 0.026, 0.02, [-0.09, 0.027, STEP.back + 0.06], [0, 0, Math.PI / 2]).tube('dark', 0.026, 0.02, [0.09, 0.027, STEP.back + 0.06], [0, 0, Math.PI / 2]).box('steel', [0.02, 0.04, 0.03], [-0.09, 0.055, STEP.back + 0.06]).box('steel', [0.02, 0.04, 0.03], [0.09, 0.055, STEP.back + 0.06])
    .box(paints.glow(0xff3b30, 2.4), [0.05, 0.012, 0.006], [-0.1, STEP.high - 0.012, STEP.back + 0.103]).box(paints.glow(0xff3b30, 2.4), [0.05, 0.012, 0.006], [0.1, STEP.high - 0.012, STEP.back + 0.103]).done();
  body.add(rider);
  const wheels = bot.scene.children.filter((o) => o.name.startsWith('wheel')).map((node) => ({ node, right: node.name.endsWith('r'), front: node.name.includes('_f'), spin: 0 }));
  const [carried, roller] = ['ball', 'intake'].map((n) => body.getObjectByName(n));
  const flywheels = ['flywheel_1', 'flywheel_2'].flatMap((n) => body.getObjectByName(n) ?? []);
  const shade = contactShadow(0.42, 0.6);
  shade.position.set(0, 0.004, 0.06);
  robot.add(body, ...wheels.map((w) => w.node), shade);
  scene.add(robot);

  const nebulaGuy = makeActor(mascot, cloth, worn, NEBULA), acts = makeActs(nebulaGuy);
  scene.add(nebulaGuy.group);
  /* A soft dark patch under each foot and hand, on whatever is under it. It fades as the foot lifts. */
  const marks = [0.052, 0.052, 0.030, 0.030].map((r, i) => { const m = contactShadow(r, i < 2 ? r * 1.7 : r, 0.8); (m.material as THREE.MeshBasicMaterial).polygonOffset = true; m.rotation.order = 'YXZ'; scene.add(m); return m; });

  /* The sensor's beam, and the dot where it lands. */
  const beamLook = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xff6b2c).multiplyScalar(2.4), transparent: true, opacity: 0.85, depthWrite: false, blending: THREE.AdditiveBlending });
  const ray = new THREE.Mesh(new THREE.CylinderGeometry(0.0035, 0.0035, 1, 8).translate(0, 0.5, 0).rotateX(Math.PI / 2), beamLook);
  const hit = new THREE.Mesh(new THREE.TorusGeometry(0.03, 0.005, 8, 32), beamLook);
  hit.rotation.x = Math.PI / 2;
  scene.add(ray, hit);

  const prize = makePrize();
  scene.add(prize);

  const dust = motes(small ? 160 : 420, pics.dots);
  scene.add(dust.points);

  const camera = new THREE.PerspectiveCamera(36, 1, 0.04, 220);
  const painter = createPainter(renderer, scene, camera, onGiveUp, { strength: 0.06, radius: 0.25, above: 1.35, lines: 300, dots: small ? 1_600_000 : 4_200_000, light: true, most: 16, shadowsLast: true, depth: true });
  const landing = puff(small ? 14 : 26, pics.dots);
  scene.add(landing.points);

  if (new URLSearchParams(location.search).has('watch')) Object.assign(globalThis, { __trip: { THREE, scene, renderer, camera, places }, __nebula: () => ({ now, typed: acts.typed(), riding: acts.riding(), soles: nebulaGuy.soles.map((v) => v.toArray()), pads: nebulaGuy.tips.map((v) => v.toArray()), palms: nebulaGuy.palms.map((v) => v.toArray()), held: [...nebulaGuy.soles, ...nebulaGuy.palms].map((v) => body.worldToLocal(v.clone()).toArray()) }) });
  let size = { w: 1, h: 1 };
  let want = 0, now = 0, last = 0, clock = 0, raf = 0;
  let gone = false, held = true, ready = false, warmed = false;
  let rateR = 0, rateL = 0;
  let was = storyPose(0), pace = 0, sway = 0, swayRate = 0, roll = 0, rush = 0;
  let before = 0;
  const eye = new THREE.Vector3(), look = new THREE.Vector3(), tmp = new THREE.Vector3(), mark = new THREE.Vector3();
  const reader = new THREE.Vector3();

  function shoot(s: number, at: Stand): void {
    const tall = camera.aspect < 0.85, wide = camera.aspect >= 1.5, path = tall ? SLIM_PATH : WIDE_PATH;
    const [round, out, up, lx, ly, lz, lens] = along(path, s) as [number, number, number, number, number, number, number];
    look.set(lx + at.x, ly, lz + at.z);
    eye.set(Math.sin(round) * out, up, Math.cos(round) * out).add(look);
    // A person holds this camera: it is never quite still.
    if (!held) eye.add(tmp.set(Math.sin(clock * 0.43) * 0.012, Math.sin(clock * 0.61 + 1) * 0.009, Math.cos(clock * 0.37) * 0.01));
    camera.position.copy(eye);
    camera.lookAt(look);
    /* A wide window always shows the same height, and a narrow one the same width, so a picture cut the
       same way by CSS lines up with it. The words are on the left, or below on a phone, so the subject
       moves the other way. */
    const half = Math.tan(THREE.MathUtils.degToRad(lens / 2));
    camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(wide ? half : tall ? (half * 0.86) / camera.aspect : (half * 1.5) / camera.aspect));
    if (tall) camera.setViewOffset(size.w, size.h, 0, 0.4 * size.w, size.w, size.h);
    else camera.setViewOffset(size.w, size.h, wide ? -0.33 * size.h : -0.22 * size.w, 0, size.w, size.h);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
  }

  const colorA = new THREE.Color(), colorB = new THREE.Color();
  const mixColor = (to: THREE.Color, a: number, b: number, k: number) => to.copy(colorA.set(a)).lerp(colorB.set(b), k);
  const dustColor = new THREE.Color(), glowNow = new THREE.Color();
  function lightUp(s: number, at: Stand): void {
    // Which door the robot is nearest, and how far through it the light has changed.
    const i = Math.min(DOORS.length - 1, DOORS.findIndex(([, to], n) => s < to || n === DOORS.length - 1)), k = ramp(s, ...DOORS[i]!);
    const a = MOODS[i]!, b = MOODS[i + 1]!;
    const mid = (p: V, q: V) => tmp.set(...p).lerp(mark.set(...q), k);
    mixColor(key.color, a.key, b.key, k); key.intensity = THREE.MathUtils.lerp(a.strength, b.strength, k);
    key.target.position.set(at.x, 0.2, at.z);
    key.position.copy(key.target.position).add(mid(a.from, b.from).multiplyScalar(1.4));
    mixColor(hemi.color, a.sky, b.sky, k); mixColor(hemi.groundColor, a.soil, b.soil, k); hemi.intensity = THREE.MathUtils.lerp(a.hemi, b.hemi, k);
    scene.environmentIntensity = THREE.MathUtils.lerp(a.room, b.room, k);
    mixColor(fog.color, a.fog, b.fog, k); fog.density = THREE.MathUtils.lerp(a.thick, b.thick, k);
    mixColor(dustColor, a.dust, b.dust, k);
    scene.backgroundIntensity = 1 + 0.4 * ramp(s, 4.9, 5.2);
    renderer.toneMappingExposure = 1.08 + 0.1 * ramp(s, 4.95, 5.2);
    mixColor(rim.color, a.rim[0], b.rim[0], k); rim.intensity = THREE.MathUtils.lerp(a.rim[1], b.rim[1], k);
    rim.target.position.copy(key.target.position); rim.position.copy(key.target.position).add(mid(a.rim[2], b.rim[2]));
    lamps.forEach((l, i) => { const [p, c, n] = a.lamps[i]!, [q, d, m] = b.lamps[i]!; l.position.copy(mid(p, q)).add(tmp.set(at.x, 0, at.z)); mixColor(l.color, c, d, k); l.intensity = THREE.MathUtils.lerp(n, m, k); });
    // The big door's lamp goes from red to green, and the light falls on whoever waits in front of it.
    if (s > 1.66 && s < 2.05 && lamps[2]) { const go = ramp(s, ...BEATS.green), on = ramp(s, 1.66, 1.72) * (1 - ramp(s, 1.84, 1.93)); lamps[2].color.lerp(colorA.set(0xff4a50).lerp(colorB.set(0x5dffa0), go), on); lamps[2].position.lerp(tmp.set(at.x + 0.5, 1.15, at.z - 1.7), on); lamps[2].intensity += on * (2 + 4 * go); }
    // The welding arm throws light too.
    // The green lamp becomes the light of the ball: on the deck, then on Nebula's face.
    if (s > 3.66 && s < 4.2 && lamps[1]) { const on = ramp(s, 3.68, 3.75) * (1 - ramp(s, 4.02, 4.18)); lamps[1].color.lerp(colorA.set(0xffc258), on); lamps[1].position.lerp(tmp.set(prize.position.x, prize.position.y + 0.12, prize.position.z + 0.05), on); lamps[1].intensity += (1.1 - lamps[1].intensity) * on; }
    if (s < 1 && lamps[0]) lamps[0]!.intensity *= 0.55 + 0.75 * Math.abs(Math.sin(clock * 31) * Math.sin(clock * 17));
  }

  /** The big gestures, each at its own point, and only on the way forward. */

  function draw(dt: number): void {
    clock += dt;
    const s = now, at = storyPose(s);
    const [dx, dz] = [at.x - was.x, at.z - was.z], [cos, sin] = [Math.cos(at.turn), Math.sin(at.turn)];
    const moved = dx * cos - dz * sin, slid = dx * sin + dz * cos;
    const speed = dt > 0 ? moved / dt : 0;
    robot.position.set(at.x, at.y, at.z);
    robot.rotation.y = -Math.PI / 2 + at.turn;

    /* Wheels: free on the lift at first, then rolling with the floor. */
    const free = s < BEATS.leave[0] ? 1 : 0;
    const goal = (on: number) => (free && s >= on ? 9.5 : 0);
    rateR += (goal(BEATS.run1) - rateR) * (1 - Math.exp(-dt * 5)); rateL += (goal(BEATS.run2) - rateL) * (1 - Math.exp(-dt * 5));
    const spun = (at.turn - was.turn) * 0.36;
    // Going sideways, the wheels on each corner turn against each other.
    for (const w of wheels) w.spin += (w.right ? rateR : rateL) * dt * free + (moved + (w.right ? spun : -spun) + (w.right === w.front ? -slid : slid)) / WHEEL_R;
    for (const w of wheels) w.node.rotation.x = -w.spin;

    /* The body leans back as it speeds up and dips as it brakes. */
    if (dt > 0) {
      const push = clamp(((speed - pace) / dt) * 0.0045, -0.055, 0.055);
      pace = speed;
      for (let left = Math.min(dt, 0.05); left > 0; left -= 0.004) { const h = Math.min(0.004, left); swayRate += ((push - sway) * 240 - swayRate * 13) * h; sway += swayRate * h; }
      body.rotation.x = clamp(sway, -0.09, 0.09);
      roll += (clamp(-slid / dt * 0.02, -0.05, 0.05) - roll) * (1 - Math.exp(-dt * 8));
      body.rotation.z = roll;
      const buzz = free && s > BEATS.run1 ? 0.0012 : 0;
      body.position.y = Math.sin(clock * 57) * buzz + (at.z < DOOR_Z - 1 && at.z > EDGE_Z ? Math.sin(at.z * 19) * 0.003 : 0);
    }
    was = at;
    robot.updateMatrixWorld(true);
    shade.visible = at.y < 0.05;

    shoot(s, at);
    reader.copy(camera.position);
    lightUp(s, at);

    const step = Math.abs(now - before);
    before = now;
    const going = clamp(Math.abs(speed) / 1.2, 0, 1);
    acts.tick({ dt, s, want, clock, body, desk: shop, reader, moving: going, roll, push: sway });
    const typed = acts.typed();
    const lightOn = s < 0.9 && !acts.riding() ? 1 : 0;
    nebulaGuy.screen(shop.glowAt, glowNow.setRGB(0.42, 0.86, 1).multiplyScalar(lightOn * 0.55));
    marks.forEach((m, i) => {
      const spot = i < 2 ? nebulaGuy.soles[i]! : nebulaGuy.tips[i - 2]!;
      if (i < 2) {
        const base = acts.riding() ? robot.localToWorld(tmp.set(0, STEP.high, 0)).y : 0, up = clamp((spot.y - base) / 0.07, 0, 1);
        m.position.set(spot.x, base + 0.0022, spot.z); m.rotation.y = nebulaGuy.group.rotation.y; m.position.add(mark.set(0, 0, 0.014).applyQuaternion(nebulaGuy.group.quaternion).setY(0));
        (m.material as THREE.MeshBasicMaterial).opacity = 0.8 * (1 - up);
      } else { m.position.copy(spot); m.position.y -= 0.0015; const up = clamp((spot.y - 0.262) / 0.03, 0, 1); (m.material as THREE.MeshBasicMaterial).opacity = s < 0.8 && !acts.riding() ? 0.5 * (1 - up) : 0; }
      m.visible = (m.material as THREE.MeshBasicMaterial).opacity > 0.01;
    });

    if (s < 1.1) { shop.type(LINES, typed[0] + typed[1], s >= BEATS.run2 ? 2 : s >= BEATS.run1 ? 1 : 0, clock); shop.lift(at.y); shop.wheels(s >= BEATS.run1 ? 1 : 0, s >= BEATS.run2 ? 1 : 0); }
    landing.tick(acts.landed.at, acts.landed.ago, acts.landed.hard);
    // Up close, what is far behind goes a little soft. Everywhere else the whole picture is sharp.
    const near1 = ramp(s, 0.17, 0.23) * (1 - ramp(s, 0.36, 0.42)), near2 = ramp(s, 0.37, 0.42) * (1 - ramp(s, 0.62, 0.7));
    painter.soften(warmed ? 0.0075 * near1 + 0.0035 * near2 : 0.001, camera.position.distanceTo(look));

    const facts: Now = { s, t: clock, dt, robot: robot.position, turn: at.turn, speed: Math.abs(speed), power: 0.5 };
    const near = [s < 1.4, s > 0.72 && s < 2.45, s > 1.72 && s < 4.16, s > BEATS.rise[0] - 0.02 && s < 4.16, s > 3.82 && s < BEATS.open[1] + 0.02, s > BEATS.open[0] - 0.01];
    places.forEach((p, i) => { if (!p) return; p.group.visible = near[i]!; if (near[i]) p.tick(facts); });

    /* The sensor looks down and ahead. While there is ground, the reading stays short. */
    let gap: Told['gap'] = null;
    const seeing = s > 2.02 && s < 3.02;
    ray.visible = hit.visible = seeing;
    if (seeing) {
      const nose = robot.localToWorld(new THREE.Vector3(0, 0.17, -HALF - 0.01));
      const way = tmp.set(0, -0.17, -0.29).normalize().clone();
      let long = 0.05;
      for (; long < 4; long += 0.01) { mark.copy(nose).addScaledVector(way, long); if (mark.y <= ground(mark.x, mark.z)) break; }
      ray.position.copy(nose); ray.lookAt(mark); ray.scale.z = long;
      hit.position.copy(mark); hit.scale.setScalar(1 + 0.18 * Math.sin(clock * 9));
      const far = long > 0.5;
      beamLook.color.set(far ? 0xff2f4a : 0xff7a35).multiplyScalar(2.4);
      const label = nose.clone().addScaledVector(way, Math.min(long, 0.42) * 0.62).project(camera);
      if (s > 2.1 && s < 2.8) gap = { cm: Math.round(long * 100), x: ((label.x + 1) / 2) * size.w, y: ((1 - label.y) / 2) * size.h, far };
    }

    /* The glowing ball: on the deck, then in the robot, then up into the HIVE. */
    prize.visible = s > BEATS.rise[1] && s < BEATS.tip + 0.3;
    if (prize.visible) {
      const taken = ramp(s, BEATS.pick - 0.012, BEATS.pick + 0.012);
      mark.copy(robot.localToWorld(tmp.set(0.03, 0.31 - 0.2 * Math.sin(taken * Math.PI), 0.04 - 0.3 * (1 - taken))));
      prize.position.set(PRIZE.x, 0.1 + 0.02 * Math.sin(clock * 2.4), PRIZE.z).lerp(mark, taken);
      if (s > BEATS.shots[3]) { shotAt(3, s, prize.position); const since = clamp((s - BEATS.tip) / 0.07, 0, 9); prize.position.y = Math.max(0.05, prize.position.y - Math.min(1, since) ** 2 * 0.42 - Math.max(0, since - 0.97) ** 2 * 0.7); prize.position.z += Math.min(0.95, Math.max(0, since - 0.97) * 0.22); }
      prize.children[1]!.scale.setScalar(0.42 + 0.05 * Math.sin(clock * 5));
    }
    if (carried) carried.visible = s < BEATS.shots[2];
    const push = s > 5.16 ? 1 : 0;
    for (const f of flywheels) f.rotation.x -= push * 26 * dt;
    if (roller) roller.rotation.x -= (s > 3.6 && s < 3.8 ? 16 : 0) * dt;

    dust.tick(clock, camera.position, dustColor);
    painter.draw(step > 0);
    const spinning = free ? Math.max(rateR, rateL) * WHEEL_R : 0;
    const shown = Math.min(1.5, Math.max(Math.abs(speed), spinning));
    tell({ s, typed, power: shown > 0.03 ? 0.5 : 0, speed: shown, volts: 12.8 - shown * 0.5 - Math.min(0.3, Math.abs(sway) * 6), gap, stick: s > 3.08 && s < 3.98 ? { x: dt > 0 ? clamp(slid / dt / 1.6, -1, 1) : 0, y: dt > 0 ? clamp(moved / dt / 1.6, -1, 1) : 0 } : null });
  }

  /** Draws every part one time, small and unseen, with a breath between so the page can still scroll. */
  async function warmUp(root: THREE.Object3D): Promise<void> {
    const all: THREE.Object3D[] = [];
    root.traverse((o) => { if (o instanceof THREE.Mesh || o instanceof THREE.Points || o instanceof THREE.Line || o instanceof THREE.Sprite) all.push(o); });
    while (all.length && !gone) { painter.warm(all.splice(0, WARM_AT_ONCE)); await drawn(renderer); }
  }
  /** Sends the pictures over a few at a time, with a breath between. */
  async function upload(root: THREE.Object3D): Promise<void> {
    const all = new Set<THREE.Texture>();
    root.traverse((o) => { if (o instanceof THREE.Mesh) for (const m of [o.material].flat() as THREE.Material[]) for (const v of Object.values(m)) if (v instanceof THREE.Texture && !v.isRenderTargetTexture) all.add(v); });
    for (const t of all) { if (gone) return; const from = performance.now(); renderer.initTexture(t); if (performance.now() - from > 3) await new Promise((r) => setTimeout(r, 0)); }
  }
  function frame(t: number): void {
    raf = 0;
    if (gone || document.hidden) return;
    const dt = Math.min(0.05, Math.max(0.001, (t - last) / 1000));
    last = t;
    /* The story follows the scroll closely, with a soft start and a soft stop. After a fast scroll the
       robot does not race: the further behind it is, the quicker it goes, but always easing off as it nears.
       A jump of several places goes quicker still, or the words would wait too long for their picture. */
    const from = now, gap = want - now, most = Math.min(2.6, 0.6 + 0.5 * Math.abs(gap), canGo(now, Math.sign(gap)) * (1 + 0.45 * Math.max(0, Math.abs(gap) - 1)));
    const goal = clamp(gap * 9, -most, most), slower = Math.abs(goal) < Math.abs(rush) && goal * rush > 0;
    rush = slower ? goal : rush + clamp(goal - rush, -FASTER * dt, FASTER * dt);
    now += Math.sign(gap) * Math.min(Math.abs(gap), Math.max(0, rush * Math.sign(gap) * dt));
    if (Math.abs(want - now) < 0.00002) now = want;
    // The robot stands still until its rider holds on, and then picks the reader up again gently.
    const may = acts.allow(from, now);
    if (may !== now) { now = may; rush = 0; }
    draw(held ? 0 : dt);
    if (!held) raf = requestAnimationFrame(frame);
  }
  const wake = () => { if (ready && !raf && !gone && !document.hidden) { last = performance.now(); raf = requestAnimationFrame(frame); } };
  const unfit = fit(host, (w, h) => { size = { w, h }; painter.resize(w, h); camera.aspect = w / h; camera.updateProjectionMatrix(); if (!ready) return; draw(0); wake(); });
  document.addEventListener('visibilitychange', wake);
  /* All six places are made ready here, while the still picture shows. Nothing is left to load in the
     middle of a scroll, where it would show as a jerk. */
  const files = Promise.all([model('field-biobuzz').then((g) => dress(g, 'field-biobuzz', renderer, grain, 'floor-biobuzz')), model('balls').then((g) => dress(g, 'balls', renderer, grain))]);
  const breath = () => new Promise((r) => setTimeout(r, 0));
  for (const [i, make] of [bay, crater, yard, control].entries()) { await breath(); places[i + 1] = make(paints, pics); }
  const [field, balls] = await files;
  await breath();
  places[5] = arena(paints, pics, { field, balls });
  places.forEach((p, i) => { if (!i || !p) return; p.tick({ s: i + 0.5, t: 0, dt: 0, robot: robot.position, turn: 0, speed: 0, power: 0 }); p.group.visible = false; scene.add(p.group); });
  await painter.compile(scene);
  await upload(scene);
  ready = !gone;
  acts.place(0);
  if (ready) { draw(0); await drawn(renderer); await painter.settle(); await warmUp(scene); warmed = true; }

  acts.place(now);
  if (posing()) {
    // For taking the still pictures: any moment of the story, held.
    const pick = Number(new URLSearchParams(location.search).get('still')) || 0;
    if (pick > 0) {
      held = false;
      now = want = Math.max(0, pick - 0.05); acts.place(now);
      for (; now < pick; now += 0.001) { want = now; draw(1 / 60); }
      now = want = pick;
      for (let i = 0; i < 40; i++) draw(1 / 60);
      held = true;
    }
  }
  return {
    // Until it begins, there is nothing to follow: it starts where the reader is.
    goTo(s) { want = clamp(s, 0, LAST); if (held && !posing()) { now = before = want; acts.place(now); } wake(); },
    begin() { if (!held || posing()) return; held = false; acts.place(now); acts.play('wave'); wake(); },
    act(clip) { if (!held && now < 0.15) acts.play(clip); },
    destroy() { gone = true; cancelAnimationFrame(raf); unfit(); document.removeEventListener('visibilitychange', wake); nebula.dispose(); dispose(scene, renderer); },
  };
}
