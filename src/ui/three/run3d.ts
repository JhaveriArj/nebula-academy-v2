import * as THREE from 'three';
import { FREE_RIM } from '../../sim/drivetrain';
import { prefersReducedMotion } from '../dom';
import { contactShadow, createPainter, dispose, fit, makeRenderer, model, studio, sun } from './base';
import { dress, loadGrain } from './materials';

/* The robot run behind the home page: one lane of foam tiles, one robot, one route. Where the robot
   is, how far each wheel has turned and which ball it holds are all worked out from one number, the
   place on the route, so scrolling up undoes everything exactly. Metres. The robot drives toward +x. */

export interface RunNow {
  /** Place on the route, 0 to 1. It trails the scroll a little. */
  at: number;
  power: number; speed: number; volts: number;
  /** The measured gap to the wall and where on the screen to write it. */
  gap: { cm: number; x: number; y: number } | null;
}
export interface Run { goTo(place: number): void; destroy(): void }

const WHEEL_R = 0.048;
const TILE = 0.6096;
const HALF = 0.2286;
const WALL_X = 3.6;
/** Where the robot is along the lane and across it, at places on the scroll. It stands still between pairs. */
type Leg = { from: number; to: number; x: [number, number]; z: [number, number] };
const LEGS: Leg[] = [
  { from: 0.05, to: 0.44, x: [0, WALL_X - HALF - 0.3], z: [0, 0] },
  { from: 0.6, to: 0.78, x: [WALL_X - HALF - 0.3, WALL_X - HALF - 0.3], z: [0, 1.3] },
  { from: 0.82, to: 0.95, x: [WALL_X - HALF - 0.3, WALL_X + 1.05], z: [1.3, 1.3] },
];
const BALLS = [[WALL_X + 0.62, 1.3], [WALL_X + 1.15, 1.22], [WALL_X + 1.6, 1.42], [WALL_X + 1.9, 1.1], [WALL_X + 0.9, 0.5]] as const;

/** Speeds up over the first part, holds, and brakes over the last. */
function eased(t: number): number {
  const r = 0.22;
  const top = 1 / (1 - r);
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  if (t < r) return (top * t * t) / (2 * r);
  if (t > 1 - r) return 1 - (top * (1 - t) ** 2) / (2 * r);
  return top * (t - r / 2);
}
function pose(at: number): { x: number; z: number } {
  let x = LEGS[0]!.x[0];
  let z = LEGS[0]!.z[0];
  for (const l of LEGS) {
    const e = eased((at - l.from) / (l.to - l.from));
    if (at < l.from) break;
    x = l.x[0] + (l.x[1] - l.x[0]) * e;
    z = l.z[0] + (l.z[1] - l.z[0]) * e;
  }
  return { x, z };
}

/** Camera places, measured from the robot: where the eye is and what it looks at. */
const SHOTS: { at: number; eye: [number, number, number]; look: [number, number, number] }[] = [
  { at: 0, eye: [1.15, 0.5, 1.3], look: [0.02, 0.16, 0] },
  { at: 0.1, eye: [0.75, 0.52, 1.55], look: [0.05, 0.15, 0] },
  { at: 0.27, eye: [-0.75, 0.72, 1.7], look: [0.3, 0.1, 0] },
  { at: 0.44, eye: [-0.1, 0.5, 1.72], look: [0.24, 0.13, 0] },
  { at: 0.58, eye: [0.05, 0.55, 1.75], look: [0.22, 0.13, 0] },
  { at: 0.7, eye: [1.0, 1.0, 1.75], look: [0.05, 0.08, 0] },
  { at: 0.82, eye: [1.35, 0.75, 1.35], look: [0.18, 0.1, 0] },
  { at: 1, eye: [1.0, 0.55, 1.25], look: [0.1, 0.13, 0] },
];

export async function createRun(host: HTMLElement, onGiveUp: () => void, tell: (now: RunNow) => void): Promise<Run> {
  const renderer = makeRenderer(host);
  renderer.toneMappingExposure = 1.05;
  const grain = await loadGrain(renderer);
  const [robot, balls, light] = await Promise.all([
    model('robot-hero').then((g) => dress(g, 'robot-hero', renderer, grain)),
    model('balls').then((g) => dress(g, 'balls', renderer, grain)), studio(renderer)]);
  const scene = new THREE.Scene();
  const dark = new THREE.Color(0x0d1119);
  scene.background = dark;
  scene.fog = new THREE.Fog(dark, 4.2, 11);
  scene.environment = light;
  scene.environmentIntensity = 0.4;

  /* The lane. */
  const [across, along] = [7, 18];
  const tiles = new THREE.InstancedMesh(new THREE.BoxGeometry(TILE - 0.004, 0.016, TILE - 0.004), new THREE.MeshStandardMaterial({ color: 0x5a6068, roughness: 0.93, normalMap: grain.rubber, normalScale: new THREE.Vector2(0.55, 0.55) }), across * along);
  const m = new THREE.Matrix4();
  const shade = new THREE.Color();
  for (let i = 0; i < across * along; i++) {
    const [a, b] = [i % along, Math.floor(i / along)];
    tiles.setMatrixAt(i, m.makeTranslation((a - 5) * TILE, -0.008, (b - 2.5) * TILE));
    // Foam from different boxes never quite matches.
    tiles.setColorAt(i, shade.setScalar(0.9 + 0.13 * Math.abs(Math.sin(i * 12.9898) % 1)));
  }
  tiles.receiveShadow = true;
  const under = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.MeshStandardMaterial({ color: 0x10141b, roughness: 0.55, metalness: 0.1 }));
  under.rotation.x = -Math.PI / 2;
  under.position.y = -0.017;
  under.receiveShadow = true;
  scene.add(tiles, under);

  /* The tape it follows, laid where it drives. */
  const tapePaint = new THREE.MeshStandardMaterial({ color: 0xff6b2c, roughness: 0.7 });
  const tape = (x0: number, z0: number, x1: number, z1: number) => {
    const wide = 0.048;
    const t = new THREE.Mesh(new THREE.PlaneGeometry(Math.abs(x1 - x0) + wide, Math.abs(z1 - z0) + wide), tapePaint);
    t.rotation.x = -Math.PI / 2;
    t.position.set((x0 + x1) / 2, 0.0012, (z0 + z1) / 2);
    t.receiveShadow = true;
    scene.add(t);
  };
  const turnX = LEGS[0]!.x[1];
  tape(-3, 0, turnX, 0);
  tape(turnX, 0, turnX, 1.3);
  tape(turnX, 1.3, WALL_X + 5, 1.3);

  /* Field walls: clear panels in metal rails, a foot high. */
  const rail = new THREE.MeshStandardMaterial({ color: 0xb9c0c8, metalness: 0.9, roughness: 0.36 });
  const pane = new THREE.MeshPhysicalMaterial({ color: 0xdfeaf2, transparent: true, opacity: 0.17, roughness: 0.06, depthWrite: false, side: THREE.DoubleSide, envMapIntensity: 1.5 });
  const wall = (x: number, z: number, long: number, alongX: boolean) => {
    const g = new THREE.Group();
    const bar = (l: number, y: number) => { const b = new THREE.Mesh(new THREE.BoxGeometry(l, 0.022, 0.026), rail); b.position.y = y; b.castShadow = b.receiveShadow = true; g.add(b); };
    bar(long, 0.011);
    bar(long, 0.305);
    for (let i = 0; i <= Math.round(long / TILE); i++) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.3, 0.03), rail);
      post.position.set(-long / 2 + (i * long) / Math.round(long / TILE), 0.155, 0);
      post.castShadow = true;
      g.add(post);
    }
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(long, 0.28), pane);
    glass.position.y = 0.155;
    g.add(glass);
    g.position.set(x, 0, z);
    if (!alongX) g.rotation.y = Math.PI / 2;
    scene.add(g);
  };
  wall(WALL_X, -0.61, TILE * 4, false);
  wall(WALL_X / 2 - 1.2, -0.61 - TILE * 2, TILE * 8 + 0.4, true);

  /* Work lights far behind, soft with distance. */
  for (let i = 0; i < 6; i++) {
    const strip = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.05, 0.05), new THREE.MeshBasicMaterial({ color: i % 3 === 1 ? 0xc98a5e : 0x8fa6cf, fog: false }));
    strip.position.set(-6 + i * 3.1, 2.25 + (i % 2) * 0.35, -7);
    scene.add(strip);
  }

  const pollen = balls.scene.getObjectByName('pollen') as THREE.Mesh;
  pollen.updateWorldMatrix(true, false);
  const ballR = 0.5 * new THREE.Box3().setFromObject(pollen).getSize(new THREE.Vector3()).y;
  const ballMeshes = BALLS.map(([x, z]) => {
    const b = new THREE.Mesh(pollen.geometry, pollen.material);
    pollen.matrixWorld.decompose(b.position, b.quaternion, b.scale);
    b.position.set(x, ballR, z);
    b.castShadow = b.receiveShadow = true;
    scene.add(b);
    return b;
  });

  const key = sun(1.9, 3.1, 0xffe9d2);
  const offset = key.position.clone();
  const fill = new THREE.DirectionalLight(0x7fa8ff, 0.7);
  fill.position.set(3, 2, 4);
  const rim = new THREE.DirectionalLight(0xff9a5c, 0.9);
  rim.position.set(2.5, 1.2, -4);
  scene.add(key, key.target, fill, rim, new THREE.HemisphereLight(0x9db6e6, 0x2c2723, 0.55));

  const body = new THREE.Group();
  body.add(...[...robot.scene.children].filter((o) => !o.name.startsWith('wheel')));
  robot.scene.add(body, contactShadow(0.42, 0.44));
  robot.scene.children.at(-1)!.position.y = 0.003;
  robot.scene.rotation.y = -Math.PI / 2; // The model faces -z.
  scene.add(robot.scene);
  const part = (name: string) => robot.scene.getObjectByName(name) ?? null;
  const wheels = [['wheel_fl', 1], ['wheel_fr', -1], ['wheel_bl', -1], ['wheel_br', 1]].map(([n, side]) => ({ node: part(n as string), side: side as number }));
  const intake = part('intake');

  /* What the distance sensor sees. */
  const beam = new THREE.Mesh(new THREE.PlaneGeometry(1, 0.012), new THREE.MeshBasicMaterial({ color: 0xff7a3c, transparent: true, opacity: 0.9, side: THREE.DoubleSide, toneMapped: false }));
  beam.rotation.x = -Math.PI / 2;
  const dot = new THREE.Mesh(new THREE.CircleGeometry(0.016, 24), new THREE.MeshBasicMaterial({ color: 0xffa36b, toneMapped: false }));
  dot.rotation.y = -Math.PI / 2;
  scene.add(beam, dot);

  const camera = new THREE.PerspectiveCamera(34, 1, 0.05, 40);
  const painter = createPainter(renderer, scene, camera, onGiveUp);
  const still = prefersReducedMotion();
  let size = { w: 1, h: 1 };
  let want = 0;
  let now = 0;
  let last = 0;
  let raf = 0;
  let gone = false;
  const sway = { x: 0, z: 0 };
  const swayRate = { x: 0, z: 0 };
  let was = { ...pose(0), vx: 0, vz: 0 };
  let settled = false;
  const eye = new THREE.Vector3();
  const look = new THREE.Vector3();
  const mark = new THREE.Vector3();

  function shoot(at: number, x: number, z: number): void {
    let i = SHOTS.findIndex((s) => s.at > at);
    if (i < 0) i = SHOTS.length;
    const a = SHOTS[Math.max(0, i - 1)]!;
    const b = SHOTS[Math.min(SHOTS.length - 1, i)]!;
    const t = b === a ? 0 : (at - a.at) / (b.at - a.at);
    const k = t * t * (3 - 2 * t);
    const mix = (p: number[], q: number[]) => p.map((v, j) => v + (q[j]! - v) * k) as [number, number, number];
    // A narrow window sees less to each side, so stand back.
    const far = Math.max(1, 1.5 / camera.aspect);
    const [ex, ey, ez] = mix(a.eye, b.eye);
    camera.position.copy(eye.set(x + ex * far, ey * far, z + ez * far));
    camera.lookAt(look.set(x, 0, z).add(new THREE.Vector3(...mix(a.look, b.look))));
  }

  function draw(dt: number): void {
    const p = pose(now);
    const vx = dt > 0 ? (p.x - was.x) / dt : 0;
    const vz = dt > 0 ? (p.z - was.z) / dt : 0;
    robot.scene.position.set(p.x, 0, p.z);
    // Forward adds to all four wheels. A slide to the right adds to two and takes from two.
    for (const w of wheels) if (w.node) w.node.rotation.x = -(p.x + w.side * p.z) / WHEEL_R;

    /* The body leans back when it speeds up and dips when it brakes, then settles. */
    if (dt > 0 && !still) {
      const push = (v: number, before: number) => THREE.MathUtils.clamp(((v - before) / dt) * 0.0052, -0.05, 0.05);
      const aim = { x: push(vx, was.vx), z: push(vz, was.vz) };
      for (const axis of ['x', 'z'] as const) for (let left = dt; left > 0; left -= 0.004) {
        const h = Math.min(0.004, left);
        swayRate[axis] += ((aim[axis] - sway[axis]) * 260 - swayRate[axis] * 15) * h;
        sway[axis] += swayRate[axis] * h;
      }
      body.rotation.x = sway.x;
      body.rotation.z = -sway.z;
      body.position.y = -Math.abs(sway.x) * 0.05;
    }
    was = { ...p, vx, vz };

    /* The intake takes the ball as the robot reaches it, and gives it back on the way up the page. */
    const [bx, bz] = BALLS[0];
    const reach = p.z > 1 ? bx - (p.x + HALF) : 1;
    const taken = THREE.MathUtils.clamp((0.09 - reach) / 0.2, 0, 1);
    const ball = ballMeshes[0]!;
    ball.position.set(taken > 0 ? THREE.MathUtils.lerp(bx, p.x + HALF - 0.1, Math.min(1, taken * 1.4)) : bx, ballR + taken * 0.11, bz);
    ball.scale.setScalar(ball.userData.size ??= ball.scale.x);
    ball.visible = taken < 1;
    if (intake) intake.rotation.x = -Math.max(0, now - 0.8) * 160;

    const front = p.x + HALF;
    const long = WALL_X - 0.013 - front;
    const seeing = p.z < 0.35 && now > 0.03;
    beam.visible = dot.visible = seeing;
    beam.scale.x = long;
    beam.position.set(front + long / 2, 0.12, p.z);
    dot.position.set(WALL_X - 0.016, 0.12, p.z);

    shoot(now, p.x, p.z);
    // The words are on the left, so the robot goes to the right of the middle.
    const shift = size.w > 900 ? -0.2 : 0;
    camera.setViewOffset(size.w, size.h, shift * size.w, 0, size.w, size.h);
    key.target.position.set(p.x + 0.3, 0, p.z);
    key.position.copy(key.target.position).add(offset);
    painter.draw();

    camera.updateMatrixWorld();
    mark.set(front + Math.min(long, 0.9) / 2, 0.15, p.z).project(camera);
    const pace = Math.min(FREE_RIM, Math.hypot(vx, vz));
    const power = pace / FREE_RIM;
    tell({ at: now, power, speed: pace, volts: 12.8 - power * 0.9 - Math.min(0.5, Math.abs(sway.x + sway.z) * 14),
      gap: seeing ? { cm: Math.round(long * 100), x: ((mark.x + 1) / 2) * size.w, y: ((1 - mark.y) / 2) * size.h } : null });
    settled = Math.abs(want - now) < 0.00002 && Math.abs(vx) + Math.abs(vz) < 0.001 && Math.abs(sway.x) + Math.abs(sway.z) + Math.abs(swayRate.x) + Math.abs(swayRate.z) < 0.001;
  }
  function frame(t: number): void {
    raf = 0;
    if (gone || document.hidden) return;
    const dt = Math.min(0.05, Math.max(0.001, (t - last) / 1000));
    last = t;
    if (still) now = want;
    else {
      // Trails the scroll, and never faster than a real robot could: a jump down the page is still a drive.
      const step = (want - now) * (1 - Math.exp(-dt * 6));
      now += THREE.MathUtils.clamp(step, -0.55 * dt, 0.55 * dt);
      if (Math.abs(want - now) < 0.00002) now = want;
    }
    draw(dt);
    if (!settled) raf = requestAnimationFrame(frame);
  }
  const wake = () => { if (!raf && !gone && !document.hidden) { last = performance.now(); raf = requestAnimationFrame(frame); } };
  const unfit = fit(host, (w, h) => { size = { w, h }; painter.resize(w, h); camera.aspect = w / h; camera.updateProjectionMatrix(); draw(0); wake(); });
  document.addEventListener('visibilitychange', wake);
  await renderer.compileAsync(scene, camera);
  wake();

  return {
    goTo(place) { want = Math.max(0, Math.min(1, place)); wake(); },
    destroy() { gone = true; cancelAnimationFrame(raf); unfit(); document.removeEventListener('visibilitychange', wake); dispose(scene, renderer); },
  };
}
