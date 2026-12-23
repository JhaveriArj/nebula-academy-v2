import * as THREE from 'three';
import type { SimFrame } from '../../sim/simulation';
import { FLAP_MAX_TICKS } from '../../sim/simulation';
import { radiusOf, type PieceKind } from '../../sim/biobuzz';
import type { Scene as ClubScene } from '../../club/types';
import type { StageView, ViewName } from '../club/stage';
import { dispose, makeRenderer, model, reflections, shadows, sun, watchFrameRate } from './base';

/* The practice field in 3D. It draws only when something changed, so it costs nothing while
   someone reads or types. Metres; the simulator's centimetres go through at(). */

const HALF = 182.88;
const at = (x: number, y: number, z = 0) => new THREE.Vector3((x - HALF) / 100, z / 100, -(y - HALF) / 100);
const token = (name: string) => new THREE.Color(getComputedStyle(document.documentElement).getPropertyValue(name).trim());
const TICKS_PER_TURN = 537.7;

export async function createField3d(host: HTMLElement, scene: ClubScene, onGiveUp: () => void): Promise<StageView> {
  const biobuzz = scene.field === 'biobuzz';
  const [field, robot] = await Promise.all([model(`field-${scene.field}`), model(scene.robot === 'club' ? 'robot-club' : 'robot-tank')]);

  const renderer = makeRenderer(host);
  renderer.toneMappingExposure = 1.05;
  const world = new THREE.Scene();
  world.background = token('--sky-2');
  world.environment = reflections(renderer, 0.16, 5);
  world.environmentIntensity = 0.7;
  const key = sun(2.9, 3.1);
  const fill = new THREE.DirectionalLight(0x9fb8dd, 0.7);
  fill.position.set(4, 3, -3);
  world.add(key, fill, field.scene, robot.scene);
  shadows(field.scene);
  shadows(robot.scene);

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
  if (biobuzz) {
    for (const [kind, color] of [['pollen', '--piece-pollen'], ['nectarRed', '--piece-red'], ['nectarBlue', '--piece-blue']] as const) {
      const mesh = new THREE.InstancedMesh(new THREE.SphereGeometry(radiusOf(kind) / 100, 20, 14), new THREE.MeshStandardMaterial({ color: token(color), roughness: 0.55 }), 48);
      mesh.castShadow = true;
      mesh.frustumCulled = false;
      balls.set(kind, mesh);
      world.add(mesh);
    }
  }

  if (scene.zone) world.add(zoneMark(scene.zone));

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
  const watch = watchFrameRate(renderer, onGiveUp);
  const m = new THREE.Matrix4();
  let queued = 0;
  let gone = false;

  function aim(): void {
    const aspect = Math.max(0.5, host.clientWidth / Math.max(1, host.clientHeight));
    camera.aspect = aspect;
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
      if (biobuzz) {
        camera.position.set(-3.5 * wide, 2.9 * wide, 4.6 * wide);
        camera.lookAt(-0.15, 0.42, 0.15);
      } else {
        // Early lessons use one corner of the field, so stand closer to where the robot is.
        const near = at(scene.start.x, scene.start.y + 48);
        camera.position.set(near.x - 1.15 * wide, 1.75 * wide, near.z + 1.95 * wide);
        camera.lookAt(near.x + 0.1, 0.02, near.z);
      }
    }
    camera.updateProjectionMatrix();
  }

  function draw(): void {
    if (queued || gone) return;
    queued = requestAnimationFrame((now) => {
      queued = 0;
      watch(now);
      if (!gone) renderer.render(world, camera);
    });
  }

  const resize = new ResizeObserver(() => {
    if (!host.clientWidth || !host.clientHeight) return;
    renderer.setSize(host.clientWidth, host.clientHeight);
    aim();
    draw();
  });
  resize.observe(host);

  return {
    is3d: true,
    show(frame: SimFrame, path) {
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
          for (const p of frame.game.pieces) if (p.kind === kind && !p.held) mesh.setMatrixAt(n++, m.setPosition(at(p.x, p.y, p.z)));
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
    setView(next) { view = next; aim(); draw(); },
    destroy() { gone = true; cancelAnimationFrame(queued); resize.disconnect(); dispose(world, renderer); },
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
