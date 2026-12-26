import * as THREE from 'three';
import type { SimFrame } from '../../sim/simulation';
import { FLAP_MAX_TICKS } from '../../sim/simulation';
import type { PieceKind } from '../../sim/biobuzz';
import type { Scene as ClubScene } from '../../club/types';
import type { StageView, ViewName } from '../club/stage';
import { prefersReducedMotion } from '../dom';
import { contactShadow, createPainter, dispose, fit, makeRenderer, model, studio, sun } from './base';
import { makePlace } from '../arena/place';
import { dress, loadGrain } from './materials';
import { makeNebula } from './nebula';

/* The practice field in 3D. It draws only when something changed, so it costs nothing while
   someone reads or types. Metres; the simulator's centimetres go through at(). */

const HALF = 182.88;
const at = (x: number, y: number, z = 0) => new THREE.Vector3((x - HALF) / 100, z / 100, -(y - HALF) / 100);
const token = (name: string) => new THREE.Color(getComputedStyle(document.documentElement).getPropertyValue(name).trim());
const TICKS_PER_TURN = 537.7;

export async function createField3d(host: HTMLElement, scene: ClubScene, onGiveUp: () => void): Promise<StageView> {
  const biobuzz = scene.field === 'biobuzz';
  const robotName = scene.robot === 'club' || scene.look === 'club' ? 'robot-club' : 'robot-tank';
  const fieldName = `field-${scene.field}`;
  const renderer = makeRenderer(host);
  // Out of sight until stage.ts fades it in over the flat field.
  renderer.domElement.dataset.live = '';
  renderer.domElement.style.opacity = '0';
  renderer.toneMappingExposure = 1.1;
  let loaded;
  try {
    const grain = await loadGrain(renderer);
    loaded = await Promise.all([
      model(fieldName).then((g) => dress(g, fieldName, renderer, grain, `floor-${scene.field}`)),
      model(robotName).then((g) => dress(g, robotName, renderer, grain)),
      biobuzz ? model('balls').then((g) => dress(g, 'balls', renderer, grain)) : null,
      studio(renderer),
    ]);
  } catch (e) {
    renderer.dispose();
    renderer.domElement.remove();
    throw e;
  }
  const [field, robot, ballModel, light] = loaded;
  const world = new THREE.Scene();
  // The arena's sky, floor and colored light, turned down so the robot and its path are what you notice.
  const sky = makeNebula(renderer, { size: 512, glow: 0.6 });
  world.background = sky.texture;
  const haze = new THREE.Fog(token('--sky-2'), 7, 15);
  world.environment = light;
  world.environmentIntensity = 0.5;
  const key = sun(3.3, 2.9, 0xfff3e4);
  const glow = ([[0xff3d7f, 6, -3.4, 1.8, 0.6], [0x3f7dff, 6, 3.4, 1.8, -0.6], [0x8a5cff, 9, 0, 2.4, -4]] as const).map(([color, power, x, y, z]) => {
    const lamp = new THREE.PointLight(color, power, 8, 1.8);
    lamp.position.set(x, y, z);
    return lamp;
  });
  const hall = makePlace(true, true).group;
  // Everything but the wheels rides on the springs.
  const sprung = new THREE.Group();
  sprung.add(...[...robot.scene.children].filter((o) => !o.name.startsWith('wheel')));
  const patch = contactShadow(0.42, 0.44);
  patch.position.y = 0.0025;
  robot.scene.add(sprung, patch);
  world.add(new THREE.HemisphereLight(0xcfd8ff, 0x4a3f60, 1.05), key, ...glow, hall, field.scene, robot.scene);

  const part = (name: string) => robot.scene.getObjectByName(name) ?? null;
  const wheels = [['wheel_fl', 'frontLeft', 'leftDrive'], ['wheel_bl', 'backLeft', 'leftDrive'], ['wheel_fr', 'frontRight', 'rightDrive'], ['wheel_br', 'backRight', 'rightDrive']]
    .map(([node, a, b]) => ({ node: part(node!), motor: scene.robot === 'club' ? a! : b!, right: node!.endsWith('r') }));
  const spinners = [['intake', 'intake', 1], ['flywheel_1', 'flywheelPollen', 1], ['flywheel_2', 'flywheelPollen2', 1]] as const;
  const feeder = part('feeder');
  const flap = part('flap');
  const flapRest = flap?.rotation.x ?? 0;
  const hives = biobuzz ? { red: field.scene.getObjectByName('hive_red'), blue: field.scene.getObjectByName('hive_blue') } : null;

  /* Pieces: one instanced ball per colour. */
  const balls = new Map<PieceKind, THREE.InstancedMesh>();
  if (ballModel) {
    // A nectar ball is white in the model and takes its alliance's colour here.
    for (const [kind, tint] of [['pollen', null], ['nectarRed', '--piece-red'], ['nectarBlue', '--piece-blue']] as const) {
      const source = ballModel.scene.getObjectByName(kind === 'pollen' ? 'pollen' : 'nectar') as THREE.Mesh;
      const paint = (source.material as THREE.MeshStandardMaterial).clone();
      if (tint) paint.color = token(tint);
      const mesh = new THREE.InstancedMesh(source.geometry, paint, 48);
      source.updateWorldMatrix(true, false);
      mesh.userData.base = source.matrixWorld.clone();
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      balls.set(kind, mesh);
      world.add(mesh);
    }
  }

  const mark = scene.zone ? zoneMark(scene.zone) : null;
  if (mark) world.add(mark);

  /* The path driven so far: a flat ribbon on the floor. */
  const MAX = 1200;
  const ribbon = new THREE.BufferGeometry();
  const points = new Float32Array(MAX * 6);
  ribbon.setAttribute('position', new THREE.BufferAttribute(points, 3));
  ribbon.setIndex(Array.from({ length: MAX - 1 }, (_, i) => [i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2]).flat());
  const trail = new THREE.Mesh(ribbon, new THREE.MeshBasicMaterial({ color: token('--field-mark'), side: THREE.DoubleSide, transparent: true, opacity: 0.85 }));
  trail.frustumCulled = false;
  world.add(trail);

  const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 40);
  let view: ViewName = 'angled';
  const painter = createPainter(renderer, world, camera, onGiveUp);
  const m = new THREE.Matrix4();
  let gone = false;
  let sized = false;

  function aim(): void {
    const aspect = Math.max(0.5, host.clientWidth / Math.max(1, host.clientHeight));
    camera.aspect = aspect;
    world.fog = view === 'top' ? null : haze;
    if (view === 'chase') { camera.fov = 50; camera.up.set(0, 1, 0); camera.updateProjectionMatrix(); chase.at = 0; return; } // From above the camera is far away, and haze would dim the field.
    if (view === 'top') {
      camera.fov = 20;
      const reach = (biobuzz ? 1.92 : 1.95) / Math.tan(THREE.MathUtils.degToRad(10)) / Math.min(1, aspect);
      camera.position.set(0, reach, 0.001);
      camera.up.set(0, 0, -1);
      camera.lookAt(0, 0, 0);
    } else {
      camera.fov = 36;
      camera.up.set(0, 1, 0);
      const wide = Math.max(1, 1.25 / aspect);
      if (biobuzz && scene.period === 'driver') {
        // Where a driver stands: behind the near wall and high enough to see over it, so "forward" goes up the screen.
        const back = Math.max(1, 1.24 / aspect);
        camera.position.set(-0.95 * back, 4.75 * back, 4.35 * back);
        camera.lookAt(0, 0.1, 0.12);
      } else if (biobuzz) {
        camera.position.set(-3.5 * wide, 2.9 * wide, 4.6 * wide);
        camera.lookAt(-0.15, 0.42, 0.15);
      } else {
        // Early lessons use one corner of the field, so stand closer to where the robot is.
        const near = at(scene.start.x, scene.start.y + 48);
        camera.position.set(near.x - 1.25 * wide, 2.25 * wide, near.z + 1.75 * wide);
        camera.lookAt(near.x + 0.1, 0.02, near.z);
      }
    }
    camera.updateProjectionMatrix();
  }

  /* Behind the robot and a little above. It swings round later than the robot does, so a turn is
     felt, and it lags on speed, so a launch off the line is too. */
  /** Inside face of the field walls, metres from the middle. */
  const WALL = 1.79;
  const cutX = new THREE.Plane(new THREE.Vector3(-1, 0, 0), 9);
  const cutZ = new THREE.Plane(new THREE.Vector3(0, 0, -1), 9);
  renderer.localClippingEnabled = true;
  field.scene.getObjectByName('field')?.traverse((o) => {
    if (o instanceof THREE.Mesh) for (const m of [o.material].flat() as THREE.Material[]) m.clippingPlanes = [cutX, cutZ];
  });
  const chase = { at: 0, turn: 0, eye: new THREE.Vector3(), look: new THREE.Vector3() };
  function follow(frame: SimFrame): void {
    const now = performance.now();
    const dt = Math.min(0.1, (now - chase.at) / 1000);
    const heading = THREE.MathUtils.degToRad(frame.headingDeg);
    const fresh = chase.at === 0;
    chase.at = now;
    const ease = (rate: number) => (fresh || prefersReducedMotion() ? 1 : 1 - Math.exp(-dt * rate));
    chase.turn += Math.atan2(Math.sin(heading - chase.turn), Math.cos(heading - chase.turn)) * ease(5);
    const ahead = new THREE.Vector3(-Math.sin(chase.turn), 0, -Math.cos(chase.turn));
    const robotAt = at(frame.x, frame.y);
    const back = 1.5 * Math.max(1, 1.15 / camera.aspect);
    chase.eye.lerp(robotAt.clone().addScaledVector(ahead, -back).setY(1), ease(9));
    // A wall between the camera and the robot is left out while it is in the way.
    const { x, z } = chase.eye;
    cutX.normal.x = x > 0 ? -1 : 1;
    cutZ.normal.z = z > 0 ? -1 : 1;
    cutX.constant = Math.abs(x) > WALL ? WALL : 9;
    cutZ.constant = Math.abs(z) > WALL ? WALL : 9;
    chase.look.lerp(robotAt.clone().addScaledVector(ahead, 0.6).setY(0.3), ease(14));
    camera.position.copy(chase.eye);
    camera.lookAt(chase.look);
  }

  function draw(): void {
    // In the caller's own frame: waiting for another would halve the rate during playback.
    if (gone || !sized) return;
    painter.draw();
  }

  const unfit = fit(host, (w, h) => { painter.resize(w, h); sized = true; aim(); draw(); });

  /* Springs. The body dips when the robot speeds up, brakes or launches. Only the picture moves: the
     simulator has already decided where the robot is. */
  const lively = !prefersReducedMotion();
  const spring = { tilt: 0, rate: 0, t: 0, x: 0, y: 0, speed: 0, shots: 0, raf: 0 };
  function settle(ms: number): void {
    for (let left = Math.min(60, ms); left > 0; left -= 4) {
      const dt = Math.min(4, left) / 1000;
      spring.rate += (-spring.tilt * 620 - spring.rate * 17) * dt;
      spring.tilt = THREE.MathUtils.clamp(spring.tilt + spring.rate * dt, -0.035, 0.035);
    }
    sprung.rotation.x = spring.tilt;
    sprung.position.y = -Math.abs(spring.tilt) * 0.06;
  }
  function rest(from: number): void {
    // The program has stopped moving things, so finish the last wobble.
    spring.raf = requestAnimationFrame((now) => {
      spring.raf = 0;
      if (gone) return;
      settle(now - from);
      if (Math.abs(spring.tilt) > 0.0004 || Math.abs(spring.rate) > 0.01) rest(now);
      else { spring.tilt = spring.rate = 0; settle(0); }
      draw();
    });
  }
  function ride(frame: SimFrame): void {
    const ms = frame.t - spring.t;
    const h = THREE.MathUtils.degToRad(frame.headingDeg);
    const moved = (frame.x - spring.x) * -Math.sin(h) + (frame.y - spring.y) * Math.cos(h);
    const shots = frame.game?.shots.length ?? 0;
    cancelAnimationFrame(spring.raf);
    spring.raf = 0;
    if (ms > 0 && ms <= 120) {
      const speed = moved / ms;
      spring.rate += THREE.MathUtils.clamp((speed - spring.speed) * 9, -0.5, 0.5);
      if (shots > spring.shots) spring.rate += 0.42;
      spring.speed = speed;
      settle(ms);
      rest(performance.now());
    } else { spring.tilt = spring.rate = spring.speed = 0; settle(0); } // Someone jumped along the timeline.
    Object.assign(spring, { t: frame.t, x: frame.x, y: frame.y, shots });
  }

  return {
    is3d: true,
    show(frame: SimFrame, path) {
      if (lively) ride(frame);
      if (view === 'chase') follow(frame);
      else cutX.constant = cutZ.constant = 9;
      robot.scene.position.copy(at(frame.x, frame.y));
      robot.scene.rotation.y = THREE.MathUtils.degToRad(frame.headingDeg);
      for (const w of wheels) if (w.node) w.node.rotation.x = -((frame.motors[w.motor]?.ticks ?? 0) / TICKS_PER_TURN) * Math.PI * 2 * (scene.robot === 'club' && w.right ? -1 : 1);
      for (const [node, motor, way] of spinners) {
        const o = part(node);
        if (o) o.rotation.x = -((frame.motors[motor]?.ticks ?? 0) / 28) * 0.35 * way;
      }
      if (feeder && frame.servos.pollenServo) feeder.rotation.x -= frame.servos.pollenServo.power * 0.25;
      if (flap) flap.rotation.x = flapRest + ((frame.motors.flap?.ticks ?? 0) / FLAP_MAX_TICKS) * 0.6;

      if (frame.game && hives) {
        for (const who of ['red', 'blue'] as const) if (hives[who]) hives[who].rotation.x = -THREE.MathUtils.degToRad(frame.game.hives[who].angle);
        for (const [kind, mesh] of balls) {
          let n = 0;
          for (const p of frame.game.pieces) if (p.kind === kind && !p.held) mesh.setMatrixAt(n++, m.copy(mesh.userData.base as THREE.Matrix4).setPosition(at(p.x, p.y, p.z)));
          mesh.count = n;
          mesh.instanceMatrix.needsUpdate = true;
        }
      }

      const n = Math.min(path.length, MAX);
      for (let i = 0; i < n; i++) {
        const a = path[Math.max(0, i - 1)]!;
        const b = path[Math.min(n - 1, i + 1)]!;
        const long = Math.hypot(b.x - a.x, b.y - a.y) || 1;
        const [sx, sy] = [(-(b.y - a.y) / long) * 1.4, ((b.x - a.x) / long) * 1.4];
        at(path[i]!.x + sx, path[i]!.y + sy, 0.6).toArray(points, i * 6);
        at(path[i]!.x - sx, path[i]!.y - sy, 0.6).toArray(points, i * 6 + 3);
      }
      ribbon.setDrawRange(0, Math.max(0, n - 1) * 6);
      ribbon.attributes.position!.needsUpdate = true;
      draw();
    },
    showZone(on, far = false) {
      if (mark && scene.zone) { mark.visible = on; mark.position.z = far ? (scene.zone.y0 + scene.zone.y1 - HALF * 2) / 100 : 0; }
      draw();
    },
    setView(next) { view = next; aim(); draw(); },
    destroy() { gone = true; cancelAnimationFrame(spring.raf); unfit(); sky.dispose(); dispose(world, renderer); },
  };
}

function zoneMark(zone: { x0: number; y0: number; x1: number; y1: number }): THREE.Object3D {
  const group = new THREE.Group();
  const paint = new THREE.MeshStandardMaterial({ color: token('--field-mark'), roughness: 0.8 });
  const w = 4;
  const bar = (x0: number, y0: number, x1: number, y1: number) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry((x1 - x0) / 100, 0.004, (y1 - y0) / 100), paint);
    mesh.position.copy(at((x0 + x1) / 2, (y0 + y1) / 2, 0.3));
    mesh.receiveShadow = true;
    group.add(mesh);
  };
  bar(zone.x0, zone.y0, zone.x1, zone.y0 + w);
  bar(zone.x0, zone.y1 - w, zone.x1, zone.y1);
  bar(zone.x0, zone.y0 + w, zone.x0 + w, zone.y1 - w);
  bar(zone.x1 - w, zone.y0 + w, zone.x1, zone.y1 - w);
  return group;
}
