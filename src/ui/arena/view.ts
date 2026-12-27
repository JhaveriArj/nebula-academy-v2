import type { BattleEvent, Power } from '../../sim/arena/battle';
import words from '../../../content/arena/arena.json';
import { createBattleLook, POWER_COLOR } from './battleView';
import * as THREE from 'three';
import type { Alliance, PieceKind } from '../../sim/biobuzz';
import { HIVE, type V3 } from '../../sim/arena/hive';
import type { Make } from '../../sim/arena/builds';
import { POLLEN_R, wrap, type Arena, type ArenaEvent, type Shown } from '../../sim/arena/world';
import { prefersReducedMotion } from '../dom';
import { createPainter, dispose, drawn, fit, makeRenderer, model, studio, sun } from '../three/base';
import { dress, loadGrain } from '../three/materials';
import { makeNebula } from '../three/nebula';
import { makeBot, type Bot } from './bots';
import { makePlace, type Place } from './place';

/* Draws the arena. The game says where things are, 50 times a second, and this draws the moment between two
   of those, so motion is smooth on any screen. */

export type CameraName = 'chase' | 'driver' | 'top' | 'eye' | 'film';
export const CAMERAS: readonly CameraName[] = ['chase', 'eye', 'driver', 'top'];

export interface Extras {
  aim: { points: V3[]; goes: boolean; wide: number } | null;
  /** Where to drive to launch, or null. */
  spot: { x: number; z: number; on: boolean } | null;
  gates: { x: number; z: number; turn: number; state: 'next' | 'later' | 'done' }[];
  /** Points at the nearest ball worth having. */
  arrow: { x: number; z: number } | null;
  /** What a small pointer beside the robot turns to. */
  toward: { x: number; z: number } | null;
  /** A post to turn to, or a FLOWER to go to. */
  post: { x: number; z: number } | null;
  ghost: { make: Make; x: number; z: number; heading: number } | null;
  two: boolean;
  /** The names over the robots. Yours has none. */
  names: readonly string[];
  /** 0 to 1: tips the camera up to show where the ball will go. */
  look: number;
}

export interface View {
  readonly place: Place;
  show(a: Shown, b: Shown, k: number, extras: Extras): void;
  happened(e: ArenaEvent): void;
  /** Something in Battle. */
  fought(e: BattleEvent): void;
  camera(name: CameraName): void;
  /** Less shaking and flashing. */
  calm(on: boolean): void;
  /** The floor just in front of player n's robot, on the screen, in parts of its width and height. */
  where(n: number): { x: number; y: number };
  readonly canvas: HTMLCanvasElement;
  /** Jumps the camera to its place, after the robot was put somewhere else. */
  cut(): void;
  ready(): Promise<void>;
  destroy(): void;
}

const token = (name: string) => new THREE.Color(getComputedStyle(document.documentElement).getPropertyValue(name).trim());
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const turnTo = (a: number, b: number, k: number) => a + wrap(b - a) * k;

/** Anything drawn with this fades where it stands between the camera and the robot. */
const seen = { uRobot: { value: new THREE.Vector3(0, 0, 3) }, uFade: { value: 1 }, uWide: { value: 1 } };
const hidden = seen.uWide;
function seeThrough(material: THREE.Material, wide: number, swap = false): void {
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, seen);
    // Red and blue trade places, which turns the orange robot into a blue one.
    if (swap) shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb = diffuseColor.bgr * vec3(0.8, 1.0, 1.25);');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uRobot; uniform float uFade, uWide;')
      .replace('#include <clipping_planes_fragment>', /* glsl */ `#include <clipping_planes_fragment>
        { float deep = vViewPosition.z; vec2 off = -vViewPosition.xy / deep - uRobot.xy / uRobot.z;
          float hide = (1.0 - smoothstep(${(wide * 0.55).toFixed(2)} * uWide, ${wide.toFixed(2)} * uWide, length(off))) * smoothstep(0.02, 0.3, uRobot.z - 0.22 - deep);
          hide = max(hide, 1.0 - smoothstep(0.55, 1.0, deep)) * uFade;
          float grain = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
          if (hide * 0.93 > grain) discard; }`);
  };
  material.customProgramCacheKey = () => `see-${wide}-${swap}`;
}

export async function createView(host: HTMLElement, arena: () => Arena, onGiveUp: () => void): Promise<View> {
  let calm = prefersReducedMotion();
  const renderer = makeRenderer(host);
  renderer.toneMappingExposure = 1.16;
  let loaded;
  try {
    const grain = await loadGrain(renderer);
    loaded = await Promise.all([
      model('field-biobuzz').then((g) => dress(g, 'field-biobuzz', renderer, grain, 'floor-biobuzz')),
      model('robot-club').then((g) => dress(g, 'robot-club', renderer, grain)),
      model('balls').then((g) => dress(g, 'balls', renderer, grain)),
      studio(renderer),
    ]);
  } catch (e) { renderer.dispose(); renderer.domElement.remove(); throw e; }
  const [field, robotModel, ballModel, light] = loaded;

  const world = new THREE.Scene();
  const sky = makeNebula(renderer, { size: innerWidth < 900 ? 768 : 1024, glow: 0.95 });
  world.background = sky.texture;
  world.environment = light;
  world.environmentIntensity = 0.55;
  // Pools of coloured light on the floor and robots, one from each side, with the field itself kept bright and white.
  const key = sun(3.4, 2.7, 0xfff3e4);
  key.position.set(-1.8, 5, 2.2);
  const left = new THREE.PointLight(0xff3d7f, 9, 7, 1.8), right = new THREE.PointLight(0x3f7dff, 9, 7, 1.8), back = new THREE.PointLight(0x8a5cff, 12, 9, 1.8);
  left.position.set(-3.4, 1.8, 0.6); right.position.set(3.4, 1.8, -0.6); back.position.set(0, 2.4, -4);
  world.add(new THREE.HemisphereLight(0xcfd8ff, 0x3a2f55, 1.0), key, left, right, back);
  const flash = new THREE.PointLight(0xffb27a, 0, 5, 1.6);
  world.add(flash);
  const place = makePlace(calm || innerWidth < 900);
  world.add(place.group, field.scene);
  const battle = createBattleLook(world, (text) => nameTag(text, 'red', true), Object.fromEntries(words.battle.powers.map((p) => [p.id, p.name])) as Record<Power, string>);

  const hives: Record<Alliance, THREE.Object3D | undefined> = { red: field.scene.getObjectByName('hive_red'), blue: field.scene.getObjectByName('hive_blue') };
  const mats = new Set<THREE.Material>();
  field.scene.traverse((o) => { if (o instanceof THREE.Mesh && (o.material as THREE.Material).name !== 'floor') mats.add(o.material as THREE.Material); });
  for (const m of mats) seeThrough(m, 0.85);

  /* ---- robots. Built when somebody new comes onto the field, and kept for the next round. */
  interface Body extends Bot { under: THREE.Mesh; label: THREE.Sprite | null; flapRest: number }
  const built: { key: string; body: Body }[] = [];
  let bodies: Body[] = [], cast = '';
  const names = new Map<string, THREE.Texture>();
  function makeBody(who: Alliance, make: Make): Body {
    const bot = makeBot(robotModel, who, make, (m, swap) => seeThrough(m, 0.4, swap));
    // A wash of the alliance's colour under the robot, so you can tell them apart at a glance.
    const under = new THREE.Mesh(new THREE.PlaneGeometry(0.95, 0.95), new THREE.MeshBasicMaterial({ map: softDot(), color: new THREE.Color(who === 'red' ? 0xff4a5e : 0x3f86ff).multiplyScalar(0.38), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    under.rotation.x = -Math.PI / 2;
    under.position.y = 0.004;
    bot.root.add(under);
    world.add(bot.root);
    return { ...bot, under, label: null, flapRest: bot.part('flap')?.rotation.x ?? 0 };
  }
  /** Puts the right robots on the field, with a name over each one that is not yours. */
  function castRobots(labels: readonly string[]): void {
    const { robots } = arena(), key = robots.map((r) => r.who + r.make).join() + labels.join();
    if (key === cast) return;
    cast = key;
    for (const b of built) b.body.root.visible = false;
    const used = new Set<Body>();
    bodies = robots.map((r, i) => {
      const k = `${r.who}-${r.make}`;
      let found = built.find((b) => b.key === k && !used.has(b.body));
      if (!found) built.push(found = { key: k, body: makeBody(r.who, r.make) });
      const { body } = found, text = labels[i];
      used.add(body);
      body.root.visible = true;
      if (body.label) { body.label.removeFromParent(); body.label.material.dispose(); body.label = null; }
      if (text) {
        const id = `${text}-${r.who}`;
        if (!names.has(id)) names.set(id, nameTag(text, r.who));
        body.label = new THREE.Sprite(new THREE.SpriteMaterial({ map: names.get(id)!, transparent: true, depthWrite: false, sizeAttenuation: false }));
        body.label.scale.set(0.16, 0.04, 1); // The same size on screen however near it is.
        body.label.position.y = 0.6;
        body.root.add(body.label);
      }
      return body;
    });
  }

  /* ---- the ghost of your best run */
  let ghost: { make: Make; root: THREE.Group } | null = null;
  function showGhost(g: Extras['ghost']): void {
    if (ghost && (!g || g.make !== ghost.make)) { ghost.root.removeFromParent(); ghost = null; }
    if (!g) return;
    if (!ghost) {
      const { root } = makeBot(robotModel, 'red', g.make, () => undefined);
      const mist = new THREE.MeshBasicMaterial({ color: new THREE.Color(0x7fd6ff).multiplyScalar(0.55), transparent: true, opacity: 0.2, depthWrite: false, blending: THREE.AdditiveBlending });
      root.traverse((o) => { if (o instanceof THREE.Mesh) { o.material = mist; o.castShadow = o.receiveShadow = false; } });
      world.add(root);
      ghost = { make: g.make, root };
    }
    ghost.root.position.set(g.x, 0, g.z);
    ghost.root.rotation.y = g.heading;
  }

  /* ---- balls */
  const balls = new Map<PieceKind, { mesh: THREE.InstancedMesh; base: THREE.Matrix4 }>();
  for (const [kind, tint] of [['pollen', null], ['nectarRed', '--piece-red'], ['nectarBlue', '--piece-blue']] as const) {
    const source = ballModel.scene.getObjectByName(kind === 'pollen' ? 'pollen' : 'nectar') as THREE.Mesh;
    const paint = (source.material as THREE.MeshStandardMaterial).clone();
    if (tint) paint.color = token(tint);
    const mesh = new THREE.InstancedMesh(source.geometry, paint, 64);
    source.updateWorldMatrix(true, false);
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    balls.set(kind, { mesh, base: source.matrixWorld.clone().setPosition(0, 0, 0) });
    world.add(mesh);
  }
  /** Streaks behind balls in the air. */
  const TAIL = 14, FLIERS = 16;
  const streakAt = new Float32Array(TAIL * FLIERS * 3), streakLook = new Float32Array(TAIL * FLIERS);
  const streakShape = new THREE.BufferGeometry();
  streakShape.setAttribute('position', new THREE.BufferAttribute(streakAt, 3));
  streakShape.setAttribute('look', new THREE.BufferAttribute(streakLook, 1));
  const dotSize = { value: 100 };
  const streaks = new THREE.Points(streakShape, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uSize: dotSize },
    vertexShader: 'attribute float look; uniform float uSize; varying float vL; void main() { vL = look; vec4 v = modelViewMatrix * vec4(position, 1.0); gl_PointSize = look > 0.0 ? uSize * 0.075 * (0.35 + look * 0.65) / -v.z : 0.0; gl_Position = projectionMatrix * v; }',
    fragmentShader: 'varying float vL; void main() { float d = length(gl_PointCoord - 0.5) * 2.0; gl_FragColor = vec4(vec3(1.0, 0.62, 0.22) * pow(max(0.0, 1.0 - d), 1.6) * vL * 0.7, 1.0); }',
  }));
  streaks.frustumCulled = false;
  world.add(streaks);
  const tails = new Map<number, V3[]>();

  /* ---- sparks */
  const SPARKS = 320;
  const sparkAt = new Float32Array(SPARKS * 3), sparkLook = new Float32Array(SPARKS * 4);
  const sparkRun = Array.from({ length: SPARKS }, () => ({ v: new THREE.Vector3(), left: 0, life: 1 }));
  const sparkShape = new THREE.BufferGeometry();
  sparkShape.setAttribute('position', new THREE.BufferAttribute(sparkAt, 3));
  sparkShape.setAttribute('look', new THREE.BufferAttribute(sparkLook, 4));
  const sparks = new THREE.Points(sparkShape, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uSize: dotSize },
    vertexShader: 'attribute vec4 look; uniform float uSize; varying vec4 vL; void main() { vL = look; vec4 v = modelViewMatrix * vec4(position, 1.0); gl_PointSize = look.a > 0.0 ? uSize * 0.045 / -v.z : 0.0; gl_Position = projectionMatrix * v; }',
    fragmentShader: 'varying vec4 vL; void main() { float d = length(gl_PointCoord - 0.5) * 2.0; gl_FragColor = vec4(vL.rgb * pow(max(0.0, 1.0 - d), 1.8) * vL.a * 1.8, 1.0); }',
  }));
  sparks.frustumCulled = false;
  world.add(sparks);
  let sparkNext = 0;
  function burst(p: V3, n: number, speed: number, color: THREE.Color, up = 0.5): void {
    if (calm) n = Math.ceil(n / 5);
    for (let i = 0; i < n; i++) {
      const s = sparkRun[sparkNext]!;
      const a = Math.random() * Math.PI * 2, h = Math.random() * 2 - 1 + up, q = speed * (0.3 + Math.random() * 0.7);
      s.v.set(Math.cos(a) * q, h * q, Math.sin(a) * q);
      s.life = s.left = 0.35 + Math.random() * 0.5;
      sparkAt.set([p.x, p.y, p.z], sparkNext * 3);
      sparkLook.set([color.r, color.g, color.b, 1], sparkNext * 4);
      sparkNext = (sparkNext + 1) % SPARKS;
    }
  }

  /* ---- the aiming line, the ring to launch from, the arrow and the gates */
  const good = new THREE.Color(0x3dffa2), poor = new THREE.Color(0xff8a4a);
  const aimLine = new THREE.InstancedMesh(new THREE.SphereGeometry(0.017, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.95 }), 64);
  const aimEnd = new THREE.Mesh(new THREE.TorusGeometry(0.085, 0.011, 8, 32), new THREE.MeshBasicMaterial({ color: good, transparent: true }));
  aimLine.frustumCulled = false;
  aimLine.renderOrder = 4; aimEnd.renderOrder = 4;
  const spot = new THREE.Mesh(new THREE.RingGeometry(0.31, 0.345, 48), new THREE.MeshBasicMaterial({ color: good.clone().multiplyScalar(1.2), transparent: true, opacity: 0.8, depthWrite: false }));
  spot.rotation.x = -Math.PI / 2;
  spot.position.y = 0.006;
  const arrowShape = new THREE.Shape([[0, 0.11], [0.085, -0.03], [0.03, -0.03], [0.03, -0.1], [-0.03, -0.1], [-0.03, -0.03], [-0.085, -0.03]].map(([x, y]) => new THREE.Vector2(x, y)));
  const arrow = new THREE.Mesh(new THREE.ShapeGeometry(arrowShape), new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffc93c), transparent: true, opacity: 0.9, depthWrite: false, side: THREE.DoubleSide }));
  arrow.rotation.order = 'YXZ';
  const pointer = new THREE.Mesh(new THREE.ShapeGeometry(new THREE.Shape([[0, 0.075], [0.1, -0.045], [0, -0.01], [-0.1, -0.045]].map(([x, y]) => new THREE.Vector2(x, y)))), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, depthWrite: false, side: THREE.DoubleSide }));
  pointer.rotation.order = 'YXZ';
  const post = new THREE.Group(), postPaint = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xff8a4a).multiplyScalar(1.7) });
  { const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.03, 0.75, 14), postPaint), ball = new THREE.Mesh(new THREE.SphereGeometry(0.06, 20, 14), postPaint); pole.position.y = 0.375; ball.position.y = 0.8; post.add(pole, ball); }
  world.add(post, aimLine, aimEnd, spot, arrow, pointer);
  const gates: { root: THREE.Group; look: THREE.MeshBasicMaterial }[] = [];
  const gateColor = { next: new THREE.Color(0xff8a4a).multiplyScalar(1.6), later: new THREE.Color(0x5a6480), done: new THREE.Color(0x2bb673) };
  function gate(i: number): { root: THREE.Group; look: THREE.MeshBasicMaterial } {
    if (gates[i]) return gates[i];
    const look = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const root = new THREE.Group();
    for (const s of [-1, 1]) { const post = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.03, 0.5, 14), look); post.position.set(s * 0.42, 0.25, 0); root.add(post); }
    const line = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.004, 0.035), look);
    line.position.y = 0.004;
    root.add(line);
    world.add(root);
    return (gates[i] = { root, look });
  }

  /* ---- camera */
  const camera = new THREE.PerspectiveCamera(52, 1, 0.05, 60);
  const painter = createPainter(renderer, world, camera, onGiveUp, { strength: 0.06, radius: 0.25, above: 1.35, lines: 300, dots: 4_200_000, light: true, most: 16, shadowsLast: true });
  let name: CameraName = 'chase';
  let fresh = true;
  /** Two people share this picture. */
  let extrasTwo = false;
  const rig = { turn: 0, up: 0, near: 0, eye: new THREE.Vector3(), look: new THREE.Vector3(), fov: 52, kick: 0, spin: 0 };
  function aimCamera(at: { x: number; z: number; heading: number; speed: number }[], look: number, dt: number): void {
    const { x, z, heading, speed } = at[0]!;
    const jump = fresh;
    fresh = false;
    const ease = (rate: number) => (jump ? 1 : 1 - Math.exp(-dt * rate));
    const narrow = Math.max(1, 1.25 / camera.aspect);
    camera.up.set(0, 1, 0);
    seen.uFade.value = 1;
    if (name === 'chase') {
      rig.turn = turnTo(rig.turn, heading, ease(calm ? 14 : 6.5));
      const fx = -Math.sin(rig.turn), fz = -Math.cos(rig.turn);
      rig.up = lerp(rig.up, look, ease(4.5));
      // Near the HIVE the camera goes up and looks down, so the HIVE is not in the way of the robot or the floor.
      const deep = Math.max(0, 1 - Math.max(Math.abs(x) - 0.6, Math.abs(z) - 0.55, 0) / 0.75);
      rig.near = lerp(rig.near, deep * (1 - look), ease(3));
      const n = rig.near;
      const far = (1.42 + rig.up * 0.5 - n * 0.34) * narrow;
      const eye = new THREE.Vector3(x - fx * far, (1.12 - rig.up * 0.12 + n * 0.75) * Math.sqrt(narrow), z - fz * far);
      rig.eye.lerp(eye, ease(13));
      rig.look.lerp(new THREE.Vector3(x + fx * (0.72 - n * 0.35), 0.3 + rig.up * 0.42 - n * 0.22, z + fz * (0.72 - n * 0.35)), ease(16));
      rig.fov = lerp(rig.fov, 54 + (calm ? 0 : Math.min(1, speed / 2.2) * 5), ease(4));
      hidden.value = lerp(1, 1.7, n);
    } else if (name === 'eye') {
      // Fixed to the front of the robot, so it turns when the robot does.
      const fx = -Math.sin(heading), fz = -Math.cos(heading);
      rig.eye.set(x + fx * 0.17, 0.44, z + fz * 0.17);
      rig.look.set(x + fx * 1.6, 0.44 + look * 0.42, z + fz * 1.6);
      rig.turn = heading;
      rig.fov = lerp(rig.fov, 68, ease(8));
      seen.uFade.value = 0;
      hidden.value = 1;
    } else if (name === 'driver') {
      const both = at.length > 1 && extrasTwo ? { x: (x + at[1]!.x) / 2, z: (z + at[1]!.z) / 2 } : { x, z };
      // Two players need every corner of the floor in the picture, so it looks down from higher up.
      if (extrasTwo) rig.eye.set(-0.2 * narrow, 3.7 * narrow, 3.1 * narrow); else rig.eye.set(-0.5 * narrow, 2.25 * narrow, 3.35 * narrow);
      rig.look.lerp(extrasTwo ? new THREE.Vector3(both.x * 0.08, 0, 0.22) : new THREE.Vector3(both.x * 0.25, 0.2, both.z * 0.2 - 0.1), ease(3));
      rig.fov = extrasTwo ? 46 : 50;
      seen.uFade.value = 0.75;
      hidden.value = 1;
    } else if (name === 'film') {
      // A slow walk round, low, with the robot and the HIVE both in the picture.
      if (jump) { rig.spin = Math.atan2(x + 0.32, z) + 0.9; rig.look.set((x - 0.32) / 2, 0.55, z / 2); }
      rig.spin -= dt * (calm ? 0 : 0.14);
      rig.look.lerp(new THREE.Vector3((x - 0.32) / 2, 0.62, z / 2), ease(2));
      rig.eye.set(rig.look.x + Math.sin(rig.spin) * 2.25 * narrow, 1.05, rig.look.z + Math.cos(rig.spin) * 2.25 * narrow);
      rig.fov = 48;
      seen.uFade.value = 0.5;
      hidden.value = 1;
    } else {
      rig.eye.set(0, 5.3 * Math.max(1, 1.02 / camera.aspect), 0.001);
      rig.look.set(0, 0, 0);
      rig.fov = 42;
      camera.up.set(0, 0, -1);
      hidden.value = 1;
    }
    camera.position.copy(rig.eye);
    if (rig.kick > 0.001 && !calm) {
      rig.kick *= Math.exp(-dt * 7);
      const t = performance.now() / 1000;
      camera.position.x += Math.sin(t * 61) * 0.02 * rig.kick;
      camera.position.y += Math.sin(t * 73 + 1) * 0.024 * rig.kick;
    }
    camera.lookAt(rig.look);
    if (Math.abs(camera.fov - rig.fov) > 0.02) { camera.fov = rig.fov; camera.updateProjectionMatrix(); }
    camera.updateMatrixWorld();
    const seenAt = new THREE.Vector3(x, 0.18, z).applyMatrix4(camera.matrixWorldInverse);
    // The shader works in the camera's own view, with depth counted forward.
    seen.uRobot.value.set(seenAt.x, seenAt.y, -seenAt.z);
  }

  let places: { x: number; z: number; heading: number; speed: number }[] = [{ x: 0, z: 0, heading: 0, speed: 0 }];
  let sized = false, gone = false;
  const unfit = fit(host, (w, h) => {
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    painter.resize(w, h);
    dotSize.value = h * renderer.getPixelRatio();
    sized = true;
    painter.draw();
  });

  let last = performance.now();
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p3 = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
  const taken = new Map<number, number>();

  function pose(body: Body, r: Shown['robots'][number], s: Shown['robots'][number], k: number, dt: number, gap: number): { x: number; z: number; heading: number; speed: number } {
    const x = lerp(r.x, s.x, k), z = lerp(r.z, s.z, k), heading = turnTo(r.heading, s.heading, k);
    // It leans and rises on its wheels just as it does in the physics.
    body.root.position.set(x, lerp(r.y, s.y, k), z);
    body.root.quaternion.set(r.q.x, r.q.y, r.q.z, r.q.w).slerp(q.set(s.q.x, s.q.y, s.q.z, s.q.w), k);
    body.arm(lerp(r.arm, s.arm, k));
    const vx = (s.x - r.x) / gap, vz = (s.z - r.z) / gap;
    ['wheel_fl', 'wheel_fr', 'wheel_bl', 'wheel_br'].forEach((n, i) => { const w = body.part(n); if (w) w.rotation.x = -lerp(r.wheels[i]!, s.wheels[i]!, k); });
    if (body.head) body.head.rotation.y = turnTo(r.turret, s.turret, k);
    const spin = body.part('intake');
    if (spin) spin.rotation.x -= s.intake * 26 * dt;
    for (const n of ['flywheel_1', 'flywheel_2']) { const w = body.part(n); if (w) w.rotation.x -= Math.min(24, s.flywheel * 0.02) * dt; }
    const flap = body.part('flap');
    if (flap) flap.rotation.x = body.flapRest;
    return { x, z, heading, speed: Math.hypot(vx, vz) };
  }

  return {
    place,
    show(a, b, k, extras) {
      if (gone) return;
      const now = performance.now();
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const time = now / 1000, gap = Math.max(0.001, b.t - a.t);
      castRobots(extras.names);
      extrasTwo = extras.two;
      const at = b.robots.map((r, i) => pose(bodies[i]!, a.robots[i] ?? r, r, k, dt, gap)), me = at[0]!;
      places = at;
      for (const who of ['red', 'blue'] as const) if (hives[who]) hives[who].rotation.x = lerp(a.hives[who], b.hives[who], k);

      /* Balls. One that was just picked up shrinks into the robot instead of vanishing. */
      const list = arena().balls;
      const n: Record<PieceKind, number> = { pollen: 0, nectarRed: 0, nectarBlue: 0 };
      let fliers = 0;
      streakLook.fill(0);
      for (let i = 0; i < list.length; i++) {
        const ball = list[i]!, B = b.balls, A = a.balls.length === B.length ? a.balls : B, o = i * 7;
        const { mesh, base } = balls.get(ball.kind)!;
        const inside = B[o + 1]! < -0.5;
        one.setScalar(1);
        if (inside) {
          if (A[o + 1]! > -0.5) taken.set(i, time);
          const since = (time - (taken.get(i) ?? -9)) / 0.16;
          const n = b.inside[i]!;
          if (n < 0) continue;
          const { root, tucked } = bodies[n >> 3]!, slot = n & 7;
          // In the hopper, two by two.
          if (tucked) p3.set((slot % 2 ? 1 : -1) * 0.041, 0.168, slot > 1 ? -0.01 : 0.075);
          else p3.set((slot % 2 ? 1 : -1) * 0.041, 0.262 + (slot > 1 ? 0.062 : 0), 0.045 + (slot > 1 ? -0.02 : 0.03));
          if (since < 1) p3.lerp(new THREE.Vector3(0, 0.06, -0.27), (1 - since) ** 2);
          p3.applyMatrix4(root.matrixWorld);
          q.copy(root.quaternion);
        } else {
          const from = A[o + 1]! < -0.5 ? B : A;
          p3.set(lerp(from[o]!, B[o]!, k), lerp(from[o + 1]!, B[o + 1]!, k), lerp(from[o + 2]!, B[o + 2]!, k));
          q.set(B[o + 3]!, B[o + 4]!, B[o + 5]!, B[o + 6]!);
        }
        mesh.setMatrixAt(n[ball.kind]++, m.compose(p3, q, one).multiply(base));
        if (!inside && b.flying[i] && fliers < FLIERS) {
          const tail = tails.get(i) ?? [];
          if (!tails.has(i)) tails.set(i, tail);
          tail.unshift({ x: p3.x, y: p3.y, z: p3.z });
          if (tail.length > TAIL) tail.pop();
          tail.forEach((t, j) => { streakAt.set([t.x, t.y, t.z], (fliers * TAIL + j) * 3); streakLook[fliers * TAIL + j] = 1 - j / TAIL; });
          fliers++;
        } else tails.delete(i);
      }
      for (const [kind, { mesh }] of balls) { mesh.count = n[kind]; mesh.instanceMatrix.needsUpdate = true; }
      streakShape.attributes.position!.needsUpdate = streakShape.attributes.look!.needsUpdate = true;

      for (let i = 0; i < SPARKS; i++) {
        const s = sparkRun[i]!;
        if (s.left <= 0) continue;
        s.left -= dt;
        s.v.y -= 5 * dt;
        for (const [j, v] of [s.v.x, s.v.y, s.v.z].entries()) sparkAt[i * 3 + j]! += v * dt;
        if (sparkAt[i * 3 + 1]! < 0.01) { sparkAt[i * 3 + 1] = 0.01; s.v.y *= -0.4; }
        sparkLook[i * 4 + 3] = Math.max(0, s.left / s.life);
      }
      sparkShape.attributes.position!.needsUpdate = sparkShape.attributes.look!.needsUpdate = true;
      flash.intensity *= Math.exp(-dt * 6);

      /* Aiming line: beads that run along the path the ball would take. */
      const aim = extras.aim;
      aimLine.visible = aimEnd.visible = !!aim;
      if (aim) {
        const color = aim.goes ? good : poor;
        (aimLine.material as THREE.MeshBasicMaterial).color.copy(color);
        (aimEnd.material as THREE.MeshBasicMaterial).color.copy(color);
        const run = calm ? 0 : (time * 5) % 1;
        const count = Math.min(63, aim.points.length - 1);
        for (let i = 0; i < count; i++) {
          const s = aim.points[i]!, t = aim.points[i + 1]!;
          p3.set(lerp(s.x, t.x, run), lerp(s.y, t.y, run), lerp(s.z, t.z, run));
          one.setScalar((aim.goes ? 1.15 : 0.8) * Math.min(1, (i + run) / 3));
          aimLine.setMatrixAt(i, m.compose(p3, q.identity(), one));
        }
        aimLine.count = count;
        aimLine.instanceMatrix.needsUpdate = true;
        const end = aim.points[aim.points.length - 1]!;
        aimEnd.position.set(end.x, Math.max(0.012, end.y), end.z);
        if (end.y < POLLEN_R + 0.03) aimEnd.rotation.set(-Math.PI / 2, 0, 0); else aimEnd.lookAt(camera.position);
        // The ring is as wide as the place a throw can land.
        aimEnd.scale.setScalar(Math.max(0.6, aim.wide / 0.085) * (aim.goes && !calm ? 1 + 0.08 * Math.sin(time * 9) : 1));
      }
      spot.visible = !!extras.spot;
      if (extras.spot) {
        spot.position.x = extras.spot.x; spot.position.z = extras.spot.z;
        spot.scale.setScalar(extras.spot.on || calm ? 1 : 1 + 0.05 * Math.sin(time * 4));
        (spot.material as THREE.MeshBasicMaterial).opacity = extras.spot.on ? 0.35 : 0.85;
      }
      post.visible = !!extras.post;
      if (extras.post) post.position.set(extras.post.x, 0, extras.post.z);
      showGhost(extras.ghost);
      arrow.visible = !!extras.arrow;
      if (extras.arrow) {
        arrow.scale.setScalar(0.6);
        arrow.position.set(extras.arrow.x, 0.2 + (calm ? 0 : 0.03 * Math.sin(time * 5)), extras.arrow.z);
        arrow.rotation.set(0, Math.atan2(camera.position.x - extras.arrow.x, camera.position.z - extras.arrow.z), Math.PI);
      }
      const way = extras.toward, away = way ? Math.hypot(way.x - me.x, way.z - me.z) : 0;
      pointer.visible = !!way && away > 0.62;
      if (way) {
        pointer.position.set(me.x + ((way.x - me.x) / away) * 0.44, 0.02, me.z + ((way.z - me.z) / away) * 0.44);
        pointer.rotation.set(-Math.PI / 2, Math.atan2(-(way.x - me.x), -(way.z - me.z)), 0);
        (pointer.material as THREE.MeshBasicMaterial).color.copy(extras.gates.length || extras.post ? poor : extras.arrow ? (arrow.material as THREE.MeshBasicMaterial).color : good);
      }
      extras.gates.forEach((g, i) => {
        const { root, look } = gate(i);
        root.visible = true;
        root.position.set(g.x, 0, g.z);
        root.rotation.y = g.turn;
        look.color.copy(gateColor[g.state]);
      });
      for (let i = extras.gates.length; i < gates.length; i++) gates[i]!.root.visible = false;

      battle.show(b, at, bodies, time, calm);
      aimCamera(at, extras.look, dt);
      place.tick(time);
      if (sized) painter.draw();
    },
    fought(e) {
      const c = new THREE.Color(e.power ? POWER_COLOR[e.power] : 0xffc890), at = { x: e.at.x, y: 0.25, z: e.at.z };
      if (e.kind === 'took') burst(at, 34, 1.4, c);
      if (e.kind === 'blocked') burst(at, 24, 1.6, new THREE.Color(POWER_COLOR.shield));
      if (e.kind !== 'hit' && e.kind !== 'stun') return;
      const big = e.kind === 'stun';
      burst(at, big ? 90 : 36, big ? 2.6 : 1.8, c);
      rig.kick = Math.max(rig.kick, big ? 2.2 : 1.1);
      if (calm) return;
      flash.color.setHex(0xffe0b0); flash.position.set(at.x, 0.7, at.z); flash.intensity = big ? 18 : 8;
    },
    happened(e) {
      if (e.kind === 'tip') {
        const color = new THREE.Color(e.who === 'red' ? 0xff5a4a : 0x4d8dff);
        place.cheer(1, color);
        burst({ x: HIVE.pivotX[e.who!], y: HIVE.pivotY + 0.2, z: 0 }, 130, 3.2, color.clone().lerp(new THREE.Color(0xffd9a0), 0.4));
        flash.color.copy(color);
        flash.position.set(HIVE.pivotX[e.who!], 1.6, 0);
        flash.intensity = 26;
        rig.kick = e.who === 'red' ? 1 : 0.45;
      } else if (e.kind === 'in') {
        burst(e.at, 26, 1.5, e.who === 'red' ? new THREE.Color(0x7dffc0) : new THREE.Color(0x7fb0ff));
        if (e.by === 0) place.cheer(0.35, new THREE.Color(0x7dffc0));
      } else if (e.kind === 'launch') burst(e.at, 7, 0.9, new THREE.Color(0xffb070), 1);
      else if (e.kind === 'pickup') burst({ ...e.at, y: 0.08 }, 7, 0.8, new THREE.Color(0xffd24a), 0.9);
      else if (e.kind === 'bump') burst({ ...e.at, y: 0.1 }, Math.ceil(10 * (e.force ?? 0)), 1.4, new THREE.Color(0xffc890));
      else if (e.kind === 'back') burst(e.at, 12, 0.6, new THREE.Color(0x9ab6ff));
    },
    camera(next) { name = next; fresh = true; },
    calm(on) { calm = on || prefersReducedMotion(); },
    where(n) { if (name === 'eye') return { x: 0.5, y: 0.86 }; const p = places[n] ?? places[0]!; const dx = camera.position.x - p.x, dz = camera.position.z - p.z, d = Math.hypot(dx, dz) || 1; p3.set(p.x + (dx / d) * 0.36, 0.02, p.z + (dz / d) * 0.36).project(camera); return { x: (p3.x + 1) / 2, y: (1 - p3.y) / 2 }; },
    canvas: renderer.domElement,
    cut() { fresh = true; tails.clear(); },
    ready: () => { painter.draw(); return drawn(renderer); },
    destroy() { gone = true; unfit(); sky.dispose(); dispose(world, renderer); },
  };
}

function nameTag(text: string, who: Alliance, plain = false): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 64;
  const g = c.getContext('2d')!;
  g.fillStyle = getComputedStyle(document.documentElement).getPropertyValue(plain ? '--sky' : `--alliance-${who}`).trim();
  g.beginPath(); g.roundRect(8, 6, 240, 52, 10); g.fill();
  g.fillStyle = 'rgb(255 255 255)'; g.font = `750 36px ${getComputedStyle(document.documentElement).getPropertyValue('--face')}`; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(text, 128, 34);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

let dot: THREE.Texture | null = null;
function softDot(): THREE.Texture {
  if (dot) return dot;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const wash = g.createRadialGradient(64, 64, 18, 64, 64, 64);
  wash.addColorStop(0, 'rgb(255 255 255 / 0.9)');
  wash.addColorStop(1, 'rgb(255 255 255 / 0)');
  g.fillStyle = wash;
  g.fillRect(0, 0, 128, 128);
  return (dot = new THREE.CanvasTexture(c));
}
