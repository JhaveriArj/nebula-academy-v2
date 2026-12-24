import * as THREE from 'three';
import { currentLevel, posing } from '../capable';
import { contactShadow, createPainter, dispose, drawn, fit, makeRenderer, model, studio, sun } from '../base';
import { dress, loadGrain, loadPicture } from '../materials';
import { makeNebula } from '../nebula';
import { makeActor, type Clip, type Pose } from './actor';
import { DOOR_Z, ground } from './land';
import { bay, crater, workshop, type Now, type Place } from './places';
import { BEATS, HALF, LINES, NEBULA, STEP, storyPose, type Stand } from './story';
import { Kit, clamp, makePaints, motes, ramp } from './kit';

/* Nebula's robot run: the 3D behind the home page. Everything the robot does is worked out from one number,
   `s`, the place in the story, so scrolling up undoes it exactly. 0 to 1 is the workshop, 1 to 2 the launch
   bay, 2 to 3 the crater. Only small life, like dust, arms and breathing, runs on the clock. */

export interface Told {
  s: number;
  power: number; speed: number; volts: number;
  /** What the distance sensor reads, and where on the screen to write it. */
  gap: { cm: number; x: number; y: number; far: boolean } | null;
}
export interface Journey { goTo(s: number): void; begin(): void; destroy(): void }

const WHEEL_R = 0.048;
/** Camera places. `on` says what they are measured from: the room, or the robot. */
type V = [number, number, number];
interface Shot { s: number; on: 'room' | 'robot'; eye: V; look: V; lens?: number; /** What a phone looks at instead, so Nebula stays in a narrow picture. */ slim?: V; slimLens?: number }
const WIDE: Shot[] = [
  { s: 0, on: 'room', eye: [0.42, 0.86, 2.42], look: [-0.2, 0.68, 0.1], lens: 34, slim: [-0.42, 0.56, 0.1], slimLens: 44 },
  { s: 0.13, on: 'room', eye: [0.32, 0.86, 2.3], look: [-0.22, 0.66, 0.1], lens: 34, slim: [-0.44, 0.55, 0.1], slimLens: 44 },
  { s: 0.24, on: 'room', eye: [0.16, 0.66, 1.42], look: [-0.6, 0.47, 0.2], lens: 32 },
  { s: 0.36, on: 'room', eye: [0.28, 0.6, 1.36], look: [-0.58, 0.46, 0.2], lens: 32 },
  { s: 0.43, on: 'room', eye: [1.22, 0.5, 0.86], look: [-0.06, 0.42, 0.06], lens: 34, slim: [-0.22, 0.4, 0.12], slimLens: 46 },
  { s: 0.6, on: 'room', eye: [1.3, 0.56, 0.98], look: [-0.06, 0.43, 0.06], lens: 34, slim: [-0.22, 0.4, 0.12], slimLens: 46 },
  { s: 0.7, on: 'room', eye: [1.5, 0.95, 2.1], look: [-0.08, 0.5, 0], lens: 36 },
  { s: 0.86, on: 'robot', eye: [1.35, 0.6, 2.05], look: [0.2, 0.42, 0], lens: 36 },
  { s: 1.04, on: 'robot', eye: [2.35, 0.36, 1.25], look: [0.2, 0.5, -0.08], lens: 40, slim: [0.1, 0.28, 0] },
  { s: 1.18, on: 'robot', eye: [2.1, 0.32, 1.25], look: [0.1, 0.5, -0.05], lens: 40, slim: [0, 0.26, 0] },
  { s: 1.32, on: 'robot', eye: [-0.35, 0.6, 2.25], look: [0.35, 0.6, -0.1], lens: 40, slim: [0, 0.3, 0], slimLens: 46 },
  { s: 1.44, on: 'robot', eye: [-2.3, 0.95, 0.75], look: [1.2, 1.0, -0.3], lens: 50, slim: [1.2, 0.2, -0.3], slimLens: 56 },
  { s: 1.57, on: 'robot', eye: [-1.9, 1.35, 1.45], look: [0.2, 0.45, -0.12], lens: 40, slim: [0, 0.12, 0], slimLens: 48 },
  { s: 1.72, on: 'robot', eye: [-0.15, 1.75, 2.55], look: [0.05, 0.5, -0.35], lens: 40, slim: [0, 0.16, 0], slimLens: 46 },
  { s: 1.97, on: 'robot', eye: [0.75, 1.02, 2.95], look: [0.02, 0.82, -1.1], lens: 42 },
  { s: 2.15, on: 'robot', eye: [0.85, 0.72, 2.35], look: [0.03, 0.62, -1], lens: 42 },
  { s: 2.34, on: 'robot', eye: [1.95, 0.55, 0.75], look: [0.02, 0.4, -0.2], lens: 38, slim: [0.02, 0.3, 0.08], slimLens: 48 },
  { s: 2.52, on: 'robot', eye: [1.75, 0.42, -2.5], look: [0.04, 0.0, -0.3], lens: 38 },
  { s: 2.64, on: 'robot', eye: [1.6, 0.34, -2.65], look: [0.04, 0.0, -0.3], lens: 38 },
  { s: 2.74, on: 'robot', eye: [2.6, 1.5, 0.9], look: [0.1, 0.35, -0.9], lens: 42 },
  { s: 2.86, on: 'robot', eye: [1.55, 1.95, 3.5], look: [0.15, 0.42, -2], lens: 44, slim: [0.1, 0, -1.4] },
  { s: 3, on: 'robot', eye: [1.0, 2.2, 4.0], look: [0.15, 0.5, -2.6], lens: 46, slim: [0.1, 0, -1.8] },
];

/** The light in each place. It blends from one to the next as the robot goes through a door. */
interface Mood { key: number; strength: number; from: V; sky: number; soil: number; hemi: number; room: number; fog: number; thick: number; dust: number; lamps: [V, number, number][] }
const MOODS: Mood[] = [
  { key: 0xffd9ae, strength: 2.5, from: [1.6, 4.4, 2.6], sky: 0x8f86d8, soil: 0x3a2d2a, hemi: 0.55, room: 0.42, fog: 0x1a1430, thick: 0.03, dust: 0x9a7a62, lamps: [[[-1.7, 1.2, -1.2], 0xffa45c, 5], [[1.6, 1.7, -0.7], 0x8f6bff, 5], [[-0.9, 1.25, 1.5], 0xffeedd, 5.5]] },
  { key: 0xcfe4ff, strength: 1.9, from: [-1.6, 4.6, 2.8], sky: 0x6d9be8, soil: 0x1c2738, hemi: 0.55, room: 0.4, fog: 0x0a1a2c, thick: 0.035, dust: 0x4d7f9a, lamps: [[[-1.4, 1.5, 1.7], 0xcfeaff, 4], [[1.3, 1.5, -1], 0x3fd6ea, 5], [[0.5, 0.5, 1.9], 0xff8a52, 1.6]] },
  { key: 0xffb98c, strength: 2.9, from: [-4.2, 2.1, -1.6], sky: 0x6a55d0, soil: 0x30183a, hemi: 0.42, room: 0.4, fog: 0x24103a, thick: 0.024, dust: 0x9c6a8a, lamps: [[[1.5, 1.1, 1.3], 0xffd8c0, 4], [[0.4, -1.4, -3.4], 0xa64dff, 15], [[-1.4, 0.7, -0.6], 0xff5c9a, 3]] },
];

export async function createJourney(host: HTMLElement, small: boolean, onGiveUp: () => void, tell: (now: Told) => void): Promise<Journey> {
  const renderer = makeRenderer(host, currentLevel() !== 'high');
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
  const places: (Place | null)[] = [shop, null, null];
  scene.add(shop.group);

  /* Lamps. Always the same ones, moved from place to place, so nothing has to be built again. */
  const key = sun(3.4, 2.5);
  key.shadow.mapSize.setScalar(small ? 1024 : 2048);
  const hemi = new THREE.HemisphereLight();
  const rim = new THREE.DirectionalLight(0xb48cff, 1.3);
  const lamps = MOODS[0]!.lamps.map(() => new THREE.PointLight(0xffffff, 1, 7, 1.7));
  scene.add(key, key.target, hemi, rim, rim.target, ...lamps);

  /* The robot, with the step Nebula rides on. */
  const robot = new THREE.Group(), body = new THREE.Group();
  body.add(...[...bot.scene.children].filter((o) => !o.name.startsWith('wheel')));
  const rider = new Kit(paints).box('dark', [0.3, 0.022, 0.2], [0, STEP.high - 0.012, STEP.back], undefined, 0.008).box('orange', [0.3, 0.012, 0.018], [0, STEP.high - 0.004, STEP.back + 0.095])
    .line('steel', 0.009, [[-0.12, STEP.high, 0.31], [-0.12, 0.3, 0.27], [-0.12, 0.44, 0.29]]).line('steel', 0.009, [[0.12, STEP.high, 0.31], [0.12, 0.3, 0.27], [0.12, 0.44, 0.29]]).tube('orange', 0.013, 0.27, [0, 0.445, 0.292], [0, 0, Math.PI / 2]).tube('dark', 0.016, 0.07, [-0.105, 0.445, 0.292], [0, 0, Math.PI / 2]).tube('dark', 0.016, 0.07, [0.105, 0.445, 0.292], [0, 0, Math.PI / 2])
    .tube('dark', 0.026, 0.02, [-0.09, 0.027, STEP.back + 0.06], [0, 0, Math.PI / 2]).tube('dark', 0.026, 0.02, [0.09, 0.027, STEP.back + 0.06], [0, 0, Math.PI / 2]).box('steel', [0.02, 0.04, 0.03], [-0.09, 0.055, STEP.back + 0.06]).box('steel', [0.02, 0.04, 0.03], [0.09, 0.055, STEP.back + 0.06])
    .box(paints.glow(0xff3b30, 2.4), [0.05, 0.012, 0.006], [-0.1, STEP.high - 0.012, STEP.back + 0.103]).box(paints.glow(0xff3b30, 2.4), [0.05, 0.012, 0.006], [0.1, STEP.high - 0.012, STEP.back + 0.103]).done();
  body.add(rider);
  const wheels = bot.scene.children.filter((o) => o.name.startsWith('wheel')).map((node) => ({ node, right: node.name.endsWith('r') }));
  const shade = contactShadow(0.42, 0.6);
  shade.position.set(0, 0.004, 0.06);
  robot.add(body, ...wheels.map((w) => w.node), shade);
  scene.add(robot);

  const nebulaGuy = makeActor(mascot, cloth, NEBULA);
  const foot = contactShadow(0.2, 0.16, 0.6);
  scene.add(nebulaGuy.group, foot);

  /* The sensor's beam, and the dot where it lands. */
  const beamLook = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xff6b2c).multiplyScalar(2.4), transparent: true, opacity: 0.85, depthWrite: false, blending: THREE.AdditiveBlending });
  const ray = new THREE.Mesh(new THREE.CylinderGeometry(0.0035, 0.0035, 1, 8).translate(0, 0.5, 0).rotateX(Math.PI / 2), beamLook);
  const hit = new THREE.Mesh(new THREE.TorusGeometry(0.03, 0.005, 8, 32), beamLook);
  hit.rotation.x = Math.PI / 2;
  scene.add(ray, hit);

  const dust = motes(small ? 160 : 420, pics.dots);
  scene.add(dust.points);

  const camera = new THREE.PerspectiveCamera(36, 1, 0.04, 220);
  const painter = createPainter(renderer, scene, camera, onGiveUp, { strength: 0.34, radius: 0.5, above: 1.0, lines: 300, dots: small ? 1_100_000 : 2_000_000, light: true, most: 16 });

  let size = { w: 1, h: 1 };
  let want = 0, now = 0, last = 0, clock = 0, raf = 0;
  let gone = false, held = true;
  let spinR = 0, spinL = 0, rateR = 0, rateL = 0;
  let was = storyPose(0), pace = 0, sway = 0, swayRate = 0, tapping = 0;
  let before = 0;
  const eye = new THREE.Vector3(), look = new THREE.Vector3(), tmp = new THREE.Vector3(), mark = new THREE.Vector3();
  const reader = new THREE.Vector3();

  function shoot(s: number, at: Stand): void {
    const tall = camera.aspect < 0.85, wide = camera.aspect >= 1.5;
    let i = WIDE.findIndex((k) => k.s > s);
    if (i < 0) i = WIDE.length;
    const a = WIDE[Math.max(0, i - 1)]!, b = WIDE[Math.min(WIDE.length - 1, i)]!;
    const t = a === b ? 0 : (s - a.s) / (b.s - a.s), k = t * t * (3 - 2 * t);
    const solve = (shot: Shot): [THREE.Vector3, THREE.Vector3] => {
      const from = shot.on === 'robot' ? new THREE.Vector3(at.x, 0, at.z) : new THREE.Vector3();
      const to = new THREE.Vector3(...((tall && shot.slim) || shot.look)).add(from), e = new THREE.Vector3(...shot.eye).add(from);
      return [e, to];
    };
    const [ea, la] = solve(a), [eb, lb] = solve(b);
    // Round the subject, not straight through it, when the camera swings a long way.
    eye.lerpVectors(ea, eb, k); look.lerpVectors(la, lb, k);
    const away = THREE.MathUtils.lerp(ea.distanceTo(la), eb.distanceTo(lb), k);
    eye.sub(look).setLength(away).add(look);
    // A person holds this camera: it is never quite still.
    if (!held) eye.add(tmp.set(Math.sin(clock * 0.43) * 0.012, Math.sin(clock * 0.61 + 1) * 0.009, Math.cos(clock * 0.37) * 0.01));
    camera.position.copy(eye);
    camera.lookAt(look);
    /* A wide window always shows the same height, and a narrow one the same width, so a picture cut the
       same way by CSS lines up with it. The words are on the left, or below on a phone, so the subject
       moves the other way. */
    const lens = (shot: Shot) => (tall && shot.slimLens) || shot.lens || 36;
    const half = Math.tan(THREE.MathUtils.degToRad(THREE.MathUtils.lerp(lens(a), lens(b), k) / 2));
    camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(wide ? half : tall ? (half * 0.86) / camera.aspect : (half * 1.5) / camera.aspect));
    if (tall) camera.setViewOffset(size.w, size.h, 0, 0.4 * size.w, size.w, size.h);
    else camera.setViewOffset(size.w, size.h, wide ? -0.33 * size.h : -0.22 * size.w, 0, size.w, size.h);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
  }

  const colorA = new THREE.Color(), colorB = new THREE.Color();
  const mixColor = (to: THREE.Color, a: number, b: number, k: number) => to.copy(colorA.set(a)).lerp(colorB.set(b), k);
  const dustColor = new THREE.Color();
  function lightUp(s: number, at: Stand): void {
    const first = s < 1.5, k = first ? ramp(s, 0.93, 1.06) : ramp(s, 1.86, 2.16);
    const a = MOODS[first ? 0 : 1]!, b = MOODS[first ? 1 : 2]!;
    const mid = (p: V, q: V) => tmp.set(...p).lerp(mark.set(...q), k);
    mixColor(key.color, a.key, b.key, k); key.intensity = THREE.MathUtils.lerp(a.strength, b.strength, k);
    key.target.position.set(at.x, 0.2, at.z);
    key.position.copy(key.target.position).add(mid(a.from, b.from).multiplyScalar(1.4));
    mixColor(hemi.color, a.sky, b.sky, k); mixColor(hemi.groundColor, a.soil, b.soil, k); hemi.intensity = THREE.MathUtils.lerp(a.hemi, b.hemi, k);
    scene.environmentIntensity = THREE.MathUtils.lerp(a.room, b.room, k);
    mixColor(fog.color, a.fog, b.fog, k); fog.density = THREE.MathUtils.lerp(a.thick, b.thick, k);
    mixColor(dustColor, a.dust, b.dust, k);
    rim.target.position.copy(key.target.position); rim.position.copy(key.target.position).add(tmp.set(-1.5, 2.2, -4));
    lamps.forEach((l, i) => { const [p, c, n] = a.lamps[i]!, [q, d, m] = b.lamps[i]!; l.position.copy(mid(p, q)).add(tmp.set(at.x, 0, at.z)); mixColor(l.color, c, d, k); l.intensity = THREE.MathUtils.lerp(n, m, k); });
    // The welding arm throws light too.
    if (s < 1 && lamps[0]) lamps[0]!.intensity *= 0.55 + 0.75 * Math.abs(Math.sin(clock * 31) * Math.sin(clock * 17));
  }

  /** What Nebula is doing at this point in the story. */
  function act(s: number, at: Stand, moving: number): Pose {
    const stand = new THREE.Vector3(-0.8, 0, 0.2);
    const h = body.rotation.x;
    const onStep = robot.localToWorld(new THREE.Vector3(0, STEP.high + h * -0.2, STEP.back + 0.005));
    const hop = ramp(s, ...BEATS.hop);
    const feet = stand.lerp(onStep, hop);
    feet.y += Math.sin(hop * Math.PI) * 0.3;
    const riding = robot.rotation.y + Math.PI;
    const face = THREE.MathUtils.lerp(0.95, riding, hop);
    const pose: Pose = { at: feet, face, look: null };
    if (hop < 0.5) {
      const busy = ramp(s, 0.15, 0.2) * (1 - ramp(s, BEATS.hop[0] - 0.03, BEATS.hop[0])), pressed = s > BEATS.run1 - 0.03 && s < BEATS.run2 + 0.03;
      const tap = (i: number) => tmp.set(0, 0.014 + 0.026 * tapping * Math.max(0, Math.sin(clock * 21 + i * 2.4)), 0).add(shop.keys[i]!).add(new THREE.Vector3(Math.sin(clock * 5 + i) * 0.03 * tapping, 0, 0)).clone();
      pose.left = [tap(0), busy]; pose.right = [tap(1), busy];
      pose.look = s < 0.14 ? reader : s < BEATS.run1 - 0.03 ? (Math.sin(clock * 0.9) > 0.55 ? shop.screen : shop.keys[0]) : pressed ? robot.localToWorld(new THREE.Vector3(0.2, 0.1, 0.1)) : shop.keys[0];
      pose.lean = 0.12 * busy;
    } else {
      const grip = (x: number) => robot.localToWorld(new THREE.Vector3(x, 0.475 - 0.02, 0.3));
      const hold = ramp(s, BEATS.hop[1] - 0.02, BEATS.hop[1] + 0.02);
      // Free hand: points down the bay, then at the far side of the crater.
      const point = ramp(s, 1.77, 1.82) * (1 - ramp(s, 2.0, 2.05)) + ramp(s, 2.7, 2.78);
      const ahead = robot.localToWorld(new THREE.Vector3(-0.35, 0.75, -0.45));
      const free = grip(-0.105).lerp(ahead, Math.min(1, point));
      pose.right = [grip(0.105), hold];
      pose.left = [free, hold];
      if (point > 0.01 && s > 2.6) pose.left = [free, hold];
      const scare = ramp(s, 2.49, 2.53) * (1 - ramp(s, 2.6, 2.68));
      const door = ramp(s, 2.05, 2.1) * (1 - ramp(s, 2.16, 2.22));
      pose.duck = clamp(0.16 * moving + 0.9 * door + 0.95 * scare, 0, 1);
      pose.lean = 0.1 * moving - 0.22 * scare;
      const front = robot.localToWorld(new THREE.Vector3(0, 0.45, -2.5));
      pose.look = s < 0.83 || (s > 1.06 && s < 1.17) || s > 2.88 ? reader
        : s < 1.57 ? (moving > 0.05 ? robot.localToWorld(new THREE.Vector3(0.3, 1.5, -1.1)) : front)
          : s > 2.4 && s < 2.7 ? robot.localToWorld(new THREE.Vector3(0.1, -0.1, -0.7)) : front;
    }
    return pose;
  }

  /** The big gestures, each at its own point, and only on the way forward. */
  const CUES: [number, Clip][] = [[BEATS.run1 + 0.02, 'celebrate'], [BEATS.run2 + 0.015, 'celebrate']];

  function draw(dt: number): void {
    clock += dt;
    const s = now, at = storyPose(s);
    const moved = Math.hypot(at.x - was.x, at.z - was.z) * Math.sign((at.x - was.x) - (at.z - was.z) || 1);
    const speed = dt > 0 ? moved / dt : 0;
    robot.position.set(at.x, at.y, at.z);
    robot.rotation.y = -Math.PI / 2 + at.turn;

    /* Wheels: free on the lift at first, then rolling with the floor. */
    const free = s < BEATS.leave[0] ? 1 : 0;
    const goal = (on: number) => (free && s >= on ? 9.5 : 0);
    rateR += (goal(BEATS.run1) - rateR) * (1 - Math.exp(-dt * 5)); rateL += (goal(BEATS.run2) - rateL) * (1 - Math.exp(-dt * 5));
    const spun = (at.turn - was.turn) * 0.36;
    spinR += rateR * dt * free + (moved + spun) / WHEEL_R; spinL += rateL * dt * free + (moved - spun) / WHEEL_R;
    for (const w of wheels) w.node.rotation.x = -(w.right ? spinR : spinL);

    /* The body leans back as it speeds up and dips as it brakes. */
    if (dt > 0) {
      const push = clamp(((speed - pace) / dt) * 0.0045, -0.055, 0.055);
      pace = speed;
      for (let left = Math.min(dt, 0.05); left > 0; left -= 0.004) { const h = Math.min(0.004, left); swayRate += ((push - sway) * 240 - swayRate * 13) * h; sway += swayRate * h; }
      body.rotation.x = clamp(sway, -0.09, 0.09);
      const buzz = free && s > BEATS.run1 ? 0.0012 : 0;
      body.position.y = Math.sin(clock * 57) * buzz + (at.z < DOOR_Z - 1 ? Math.sin(at.z * 19) * 0.003 : 0);
    }
    was = at;
    robot.updateMatrixWorld(true);
    shade.visible = at.y < 0.05;

    shoot(s, at);
    reader.copy(camera.position);
    lightUp(s, at);

    const step = Math.abs(now - before);
    if (!held && now > before) for (const [when, clip] of CUES) if (before < when && now >= when) nebulaGuy.act(clip);
    before = now;
    const typing = (s > BEATS.line1[0] && s < BEATS.run1) || (s > BEATS.line2[0] && s < BEATS.run2);
    tapping += ((typing ? 0.45 + Math.min(0.55, step * 220) : 0) - tapping) * (1 - Math.exp(-dt * 8));
    const going = clamp(Math.abs(speed) / 1.2, 0, 1);
    const pose = act(s, at, going);
    nebulaGuy.tick(dt, pose);
    foot.position.set(pose.at.x, (s > BEATS.hop[1] ? -9 : 0.004), pose.at.z);

    /* What Nebula typed so far. */
    const [a1, b1] = BEATS.line1, [a2, b2] = BEATS.line2;
    const typed = Math.round(clamp((s - a1) / (b1 - a1), 0, 1) * LINES[0]!.length) + Math.round(clamp((s - a2) / (b2 - a2), 0, 1) * LINES[1]!.length);
    if (s < 1.1) { shop.type(LINES, typed, s >= BEATS.run2 ? 2 : s >= BEATS.run1 ? 1 : 0, clock); shop.lift(at.y); }

    const facts: Now = { s, t: clock, dt, robot: robot.position, turn: at.turn, speed: Math.abs(speed), power: 0.5 };
    const near = [s < 1.4, s > 0.72 && s < 2.45, s > 1.72];
    places.forEach((p, i) => { if (!p) return; p.group.visible = near[i]!; if (near[i]) p.tick(facts); });

    /* The sensor looks down and ahead. While there is ground, the reading stays short. */
    let gap: Told['gap'] = null;
    const seeing = s > 2.02;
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

    dust.tick(clock, camera.position, dustColor);
    painter.draw();
    const spinning = free ? Math.max(rateR, rateL) * WHEEL_R : 0;
    const shown = Math.min(1.5, Math.max(Math.abs(speed), spinning));
    tell({ s, power: shown > 0.03 ? 0.5 : 0, speed: shown, volts: 12.8 - shown * 0.5 - Math.min(0.3, Math.abs(sway) * 6), gap });
  }

  /* Each place is built just before the robot reaches it, and never in the middle of a frame that matters. */
  const makers = [null, () => bay(paints, pics), () => crater(paints, pics)] as const;
  const building = [true, false, false];
  function prepare(i: number): void {
    if (building[i] || gone) return;
    building[i] = true;
    const p = makers[i]!()!;
    p.group.visible = true;
    p.tick({ s: i + 0.5, t: 0, dt: 0, robot: robot.position, turn: 0, speed: 0, power: 0 });
    void renderer.compileAsync(p.group, camera, scene).then(() => { if (gone) return; p.group.visible = false; scene.add(p.group); places[i] = p; }, () => { scene.add(p.group); places[i] = p; });
  }

  function frame(t: number): void {
    raf = 0;
    if (gone || document.hidden) return;
    const dt = Math.min(0.05, Math.max(0.001, (t - last) / 1000));
    last = t;
    // The story trails the scroll a little, and a big jump is crossed quickly but not at once.
    let stop = want;
    if (!places[1]) stop = Math.min(stop, 0.98);
    if (!places[2]) stop = Math.min(stop, 1.78);
    now += clamp((stop - now) * (1 - Math.exp(-dt * 6.5)), -1.1 * dt, 1.1 * dt);
    if (Math.abs(stop - now) < 0.00002) now = stop;
    if (!held) { if (now > 0.12 || want > 0.3) prepare(1); if (now > 0.95 || want > 1.4) prepare(2); }
    draw(held ? 0 : dt);
    if (!held) raf = requestAnimationFrame(frame);
  }
  const wake = () => { if (!raf && !gone && !document.hidden) { last = performance.now(); raf = requestAnimationFrame(frame); } };
  const unfit = fit(host, (w, h) => { size = { w, h }; painter.resize(w, h); camera.aspect = w / h; draw(0); wake(); });
  document.addEventListener('visibilitychange', wake);
  await renderer.compileAsync(scene, camera);
  draw(0);
  await drawn(renderer);

  if (posing()) {
    // For taking the still pictures: any moment of the story, held.
    const pick = Number(new URLSearchParams(location.search).get('still')) || 0;
    if (pick > 0) {
      if (pick > 0.8) prepare(1);
      if (pick > 1.7) prepare(2);
      while ((pick > 0.8 && !places[1]) || (pick > 1.7 && !places[2])) await new Promise((r) => setTimeout(r, 30));
      held = false;
      for (now = Math.max(0, pick - 0.05); now < pick; now += 0.001) { draw(1 / 60); }
      now = want = pick;
      for (let i = 0; i < 40; i++) draw(1 / 60);
      held = true;
    }
  }
  return {
    goTo(s) { want = clamp(s, 0, 3); wake(); },
    begin() { if (!held || posing()) return; held = false; nebulaGuy.act('wave'); wake(); },
    destroy() { gone = true; cancelAnimationFrame(raf); unfit(); document.removeEventListener('visibilitychange', wake); nebula.dispose(); dispose(scene, renderer); },
  };
}
