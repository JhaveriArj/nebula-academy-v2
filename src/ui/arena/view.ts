import * as THREE from 'three';
import type { Alliance, PieceKind } from '../../sim/biobuzz';
import type { V3 } from '../../sim/arena/hive';
import { STOCK, type Make, type Spec } from '../../sim/arena/builds';
import { wrap, type ArenaEvent, type Shown } from '../../sim/arena/world';
import { prefersReducedMotion } from '../dom';
import { contactShadow, createPainter, dispose, drawn, fit, makeRenderer, model, softDot } from '../three/base';
import { dress, loadGrain } from '../three/materials';
import { makeBot, type Bot } from './bots';
import { blocked, chaseShot, driverShot, onScreen, raisedCell, robotSpace, under, type Shot, type Taste } from './frame';
import { makeGuests, type Guests } from './guests';
import { planetWay } from './space';
import { makeStation, MIRRORED, type Mood, type ScreenFacts, type Side } from './station';

/* Draws the arena. The game says where things are, 50 times a second, and this draws the moment between two
   of those, so motion is smooth on any screen.

   The field, the robots and the balls look real, and are always the clearest things in the picture. Round them
   is a station in space (station.ts), whose lights follow the match. */

export type CameraName = 'driver' | 'chase' | 'eye' | 'top' | 'wide' | 'free' | 'film' | 'garage' | 'show' | 'party';
export const CAMERAS: readonly CameraName[] = ['driver', 'chase', 'eye', 'top', 'wide', 'free'];

/** Who and what is on the field. A match has this, and so has Showdown. */
export interface Cast {
  robots: readonly { who: Alliance; spec: Spec; /** A paint of its own, as a CSS color name from theme.css. */ tint?: string }[];
  me: { who: Alliance };
  balls: readonly { kind: PieceKind; radius: number }[];
  /** How many times their real size the balls are drawn. */
  big?: number;
}
/** What Showdown adds to the picture: its own things on the field, its own camera, and its own light. */
export interface Party {
  group: THREE.Object3D;
  tick(m: { at: readonly { x: number; z: number; heading: number; speed: number }[]; bodies: readonly Bot[]; dt: number; time: number; calm: boolean }): void;
  shot(person: 0 | 1, aspect: number, dt: number, jump: boolean): { eye: V3; look: V3; fov: number; fade?: number };
  /** How bright the lamps are, and the color they turn to. */
  light: { dim: number; color: THREE.Color; mix: number };
}

export interface Extras {
  /** The path a ball would take, for each person driving. Only when it would go in. */
  aim: readonly (V3[] | null)[];
  /** A square of tape on the floor to drive to, or null. */
  spot: { x: number; z: number; on: boolean } | null;
  /** Pairs of cones to drive between. */
  gates: readonly { x: number; z: number; turn: number; state: 'next' | 'later' | 'done' }[];
  /** A tall cone to turn to or go to. */
  post: { x: number; z: number } | null;
  ghost: { make: Make; x: number; z: number; heading: number } | null;
  /** For each person: they hold a ball or are launching, so their raised HIVE has to be in the picture. */
  aiming: readonly boolean[];
  /** Two people, each with a camera. */
  split: boolean;
}

export interface View {
  board(f: ScreenFacts): void;
  /** What the match is doing, for the lights of the station. */
  mood(m: Mood): void;
  /** The referee called something on this side. */
  foul(who: Side): void;
  show(a: Shown, b: Shown, k: number, extras: Extras): void;
  happened(e: ArenaEvent): void;
  /** Lends the picture to Showdown, or takes it back. */
  party(p: Party | null): void;
  /** Sparks at a place on the field. */
  sparks(at: V3, count: number, speed: number, color: THREE.Color, up?: number): void;
  camera(name: CameraName, person?: 0 | 1): void;
  /** Less shaking and flashing. */
  calm(on: boolean): void;
  /** How much of the top and bottom the score bar and the ball counter cover, in parts of the height. */
  clear(top: number, bottom: number): void;
  /** How high and how far away the player likes the cameras. */
  taste(t: Taste): void;
  /** The parts of the screen that nothing should cover: each person's robot with the floor round it, and the raised HIVE while they aim. */
  busy(): { x0: number; y0: number; x1: number; y1: number }[];
  /** Where the top of robot n is on the screen, in parts of its width and height, as this person sees it. */
  above(n: number, person?: 0 | 1): { x: number; y: number; far: number } | null;
  /** How far a place on the field is from the camera, and which side: -1 is left. */
  hear(x: number, z: number): { far: number; side: number };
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

/** How soft the far background is, and from how many metres. Only up close in the workshop, where a real lens would do it. */
const FOCUS: Partial<Record<CameraName, [soft: number, focus: number]>> = { garage: [0.0035, 1.2] };

/** Anything drawn with this fades where it stands between the camera and the robot, or in front of the HIVE being aimed at. */
const seen = { uRobot: { value: new THREE.Vector3(0, 0, 3) }, uFade: { value: 1 }, uWide: { value: 1 }, uHive: { value: new THREE.Vector3(0, 0, 3) }, uClear: { value: 0 }, uNear: { value: 0.55 }, /** A second robot that nothing may hide. Its third number is 0 when there is none. */ uOther: { value: new THREE.Vector3() } };
const hidden = seen.uWide;
/** `past` is how far in front of the robot something is, in meters, before it is quite gone. */
function seeThrough(material: THREE.Material, wide: number, past = 0.3): void {
  material.transparent = true;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, seen);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uRobot, uHive, uOther; uniform float uFade, uWide, uClear, uNear;')
      .replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
        { float deep = vViewPosition.z; vec2 off = -vViewPosition.xy / deep - uRobot.xy / uRobot.z;
          float hide = (1.0 - smoothstep(${(wide * 0.55).toFixed(2)} * uWide, ${wide.toFixed(2)} * uWide, length(off))) * smoothstep(${(past - 0.28).toFixed(2)}, ${past.toFixed(2)}, uRobot.z - 0.22 - deep);
          if (uOther.z > 0.0) { vec2 o = -vViewPosition.xy / deep - uOther.xy / uOther.z; hide = max(hide, (1.0 - smoothstep(${(wide * 0.55).toFixed(2)} * uWide, ${wide.toFixed(2)} * uWide, length(o))) * smoothstep(${(past - 0.28).toFixed(2)}, ${past.toFixed(2)}, uOther.z - 0.22 - deep)); }
          hide = max(hide, 1.0 - smoothstep(uNear, uNear * 1.8, deep)) * uFade;
          // The raised CELL itself keeps most of its paint, even where it stands in front of the robot.
          vec3 on = vec3(-vViewPosition.xy, deep) - uHive;
          hide *= 1.0 - 0.7 * uClear * (1.0 - smoothstep(0.38, 0.5, length(on)));
          vec2 past = -vViewPosition.xy / deep - uHive.xy / uHive.z;
          hide = max(hide, (1.0 - smoothstep(0.34, 0.44, length(past) * uHive.z)) * smoothstep(0.0, 0.25, uHive.z - 0.5 - deep) * uClear);
          diffuseColor.a *= 1.0 - 0.86 * hide;
          if (diffuseColor.a < 0.01) discard; }`);
  };
  material.customProgramCacheKey = () => `see-${wide}-${past}`;
}

export async function createView(host: HTMLElement, arena: () => Cast, onGiveUp: () => void, light = false): Promise<View> {
  let calm = prefersReducedMotion();
  const renderer = makeRenderer(host);
  // The curve a camera uses: bright things roll off softly instead of turning into flat colour.
  renderer.toneMapping = THREE.CustomToneMapping;
  renderer.toneMappingExposure = 1.35;
  let loaded;
  try {
    const grain = await loadGrain(renderer);
    loaded = await Promise.all([
      model('field-biobuzz').then((g) => dress(g, 'field-biobuzz', renderer, grain, 'floor-biobuzz', light ? 2048 : 0)),
      model('robot-arena').then((g) => dress(g, 'robot-arena', renderer, grain, undefined, light ? 1536 : 0)),
      model('balls').then((g) => dress(g, 'balls', renderer, grain)),
      makeStation(renderer, light),
    ]);
  } catch (e) { renderer.dispose(); renderer.domElement.remove(); throw e; }
  const [field, robotModel, ballModel, station] = loaded;

  // The real panels are so clear that you mostly see their frames, and the tape is duller than fresh paint.
  field.scene.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const m = o.material as THREE.MeshPhysicalMaterial;
    if (m.name !== 'clear' && m.name !== 'skin') return;
    const seenThrough = m.name === 'clear' ? 0.06 : 0.15;
    m.envMapIntensity = m.name === 'clear' ? 1 : 1.1;
    // High detail mixes light before the camera curve, where the same number hides more. So it gets less there, and both look alike.
    o.onBeforeRender = (r) => { m.opacity = seenThrough * (r.getRenderTarget() ? 0.4 : 1); };
  });

  const world = new THREE.Scene();
  world.background = new THREE.Color(0x020207);
  world.environment = station.light;
  // The ring of lamps over the field, as one light from above. The rest comes from the picture of the station.
  const KEY = 3.1, ROOM = 0.85, WHITE = new THREE.Color(0xfff6e8), WARM = new THREE.Color(0xffd3a0);
  const key = new THREE.DirectionalLight(WHITE, KEY);
  key.position.set(-1.1, 7, 1.6);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.bias = -0.0004; key.shadow.normalBias = 0.014; key.shadow.radius = 11; key.shadow.intensity = 0.4;
  Object.assign(key.shadow.camera, { left: -2.9, right: 2.9, top: 2.9, bottom: -2.9, near: 2, far: 11 });
  // Edges of light: cool from the nebula on one side, warm from the planet on the other. They come in low, so they catch robots and hardly touch the floor.
  const cool = new THREE.DirectionalLight(0xa9b4ff, 1.7), warm = new THREE.DirectionalLight(0xffcfae, 1.35);
  cool.position.set(-planetWay.x, 0.34, -planetWay.z); warm.position.set(planetWay.x, 0.26, planetWay.z);
  world.add(key, cool, warm, station.group, field.scene);
  for (const l of [key, cool, warm]) l.layers.enable(MIRRORED);
  let guests: Guests | null = null;
  let party: Party | null = null;

  const hives: Record<Alliance, THREE.Object3D | undefined> = { red: field.scene.getObjectByName('hive_red'), blue: field.scene.getObjectByName('hive_blue') };
  const mats = new Set<THREE.Material>();
  field.scene.traverse((o) => { if (o instanceof THREE.Mesh && (o.material as THREE.Material).name !== 'floor') mats.add(o.material as THREE.Material); });
  for (const m of mats) seeThrough(m, 0.85);
  field.scene.traverse((o) => { if (o instanceof THREE.Mesh && !o.renderOrder) o.renderOrder = mats.has(o.material as THREE.Material) ? -1 : -4; if (o instanceof THREE.Mesh && mats.has(o.material as THREE.Material)) o.layers.enable(MIRRORED); });

  /* ---- robots. Built when somebody new comes onto the field, and kept for the next round. */
  const built: { key: string; body: Bot }[] = [];
  let bodies: Bot[] = [], cast = '';
  /** Puts the right robots on the field. */
  function castRobots(): void {
    const { robots } = arena(), key = robots.map((r) => r.who + (r.tint ?? '') + JSON.stringify(r.spec)).join();
    if (key === cast) return;
    cast = key;
    for (const b of built) b.body.root.visible = false;
    const used = new Set<Bot>();
    bodies = robots.map((r) => {
      const k = r.who + (r.tint ?? '') + JSON.stringify(r.spec);
      let found = built.find((b) => b.key === k && !used.has(b.body));
      if (!found) {
        const bot = makeBot(robotModel, r.who, r.spec, (m) => seeThrough(m, 0.4), r.tint);
        world.add(bot.root);
        // The dark under it, which is what makes it stand on the floor.
        const under = contactShadow(0.4, 0.42, 0.85);
        under.position.y = 0.004;
        bot.root.add(under);
        // Robots before the field, and yours before the rest, so what fades in front of yours shows it.
        bot.root.traverse((o) => {
          if (!(o instanceof THREE.Mesh)) return;
          if (!o.renderOrder) o.renderOrder = r === robots[0] ? -3 : -2;
          // Small parts add nothing to a soft shadow.
          const g = o.geometry as THREE.BufferGeometry;
          if (!g.boundingSphere) g.computeBoundingSphere();
          if (g.boundingSphere!.radius * o.getWorldScale(new THREE.Vector3()).x < 0.06) o.castShadow = false; else o.layers.enable(MIRRORED);
        });
        built.push(found = { key: k, body: bot });
      }
      used.add(found.body);
      found.body.root.visible = true;
      return found.body;
    });
  }

  /* ---- the ghost of your best run */
  let ghost: { make: Make; root: THREE.Group } | null = null;
  function showGhost(g: Extras['ghost']): void {
    if (ghost && (!g || g.make !== ghost.make)) { ghost.root.removeFromParent(); ghost = null; }
    if (!g) return;
    if (!ghost) {
      const { root } = makeBot(robotModel, 'red', STOCK[g.make], () => undefined);
      const mist = new THREE.MeshStandardMaterial({ color: 0xd8e4ec, transparent: true, opacity: 0.22, depthWrite: false, roughness: 0.6 });
      root.traverse((o) => { if (o instanceof THREE.Mesh) { o.material = mist; o.castShadow = o.receiveShadow = false; } });
      world.add(root);
      ghost = { make: g.make, root };
    }
    ghost.root.position.set(g.x, 0, g.z);
    ghost.root.rotation.y = g.heading;
  }

  /* ---- balls */
  const balls = new Map<PieceKind, { mesh: THREE.InstancedMesh; base: THREE.Matrix4; solid: THREE.Material | THREE.Material[]; clear?: THREE.Material }>();
  for (const [kind, tint] of [['pollen', null], ['nectarRed', '--piece-red'], ['nectarBlue', '--piece-blue']] as const) {
    const source = ballModel.scene.getObjectByName(kind === 'pollen' ? 'pollen' : 'nectar') as THREE.Mesh;
    const paint = (source.material as THREE.MeshStandardMaterial).clone();
    if (tint) paint.color = token(tint);
    const mesh = new THREE.InstancedMesh(source.geometry, paint, 64);
    source.updateWorldMatrix(true, false);
    // Its own dark patch stands for its shadow, which costs far less.
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    balls.set(kind, { mesh, solid: mesh.material, base: source.matrixWorld.clone().setPosition(0, 0, 0) });
    world.add(mesh);
  }
  /** The soft dark patch under each ball, which is what makes it sit on the floor. */
  const blobs = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: softDot(), color: 0x000000, transparent: true, opacity: 0.62, depthWrite: false }), 128);
  blobs.frustumCulled = false;
  blobs.renderOrder = 1;
  world.add(blobs);
  const dotSize = { value: 100 };

  /* ---- sparks, in Showdown */
  const SPARKS = 320;
  const sparkAt = new Float32Array(SPARKS * 3), sparkLook = new Float32Array(SPARKS * 4);
  const sparkRun = Array.from({ length: SPARKS }, () => ({ v: new THREE.Vector3(), left: 0, life: 1 }));
  const sparkShape = new THREE.BufferGeometry();
  sparkShape.setAttribute('position', new THREE.BufferAttribute(sparkAt, 3));
  sparkShape.setAttribute('look', new THREE.BufferAttribute(sparkLook, 4));
  const sparks = new THREE.Points(sparkShape, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uSize: dotSize },
    vertexShader: 'attribute vec4 look; uniform float uSize; varying vec4 vL; void main() { vL = look; vec4 v = modelViewMatrix * vec4(position, 1.0); gl_PointSize = look.a > 0.0 ? uSize * 0.045 / -v.z : 0.0; gl_Position = projectionMatrix * v; }',
    fragmentShader: 'varying vec4 vL; void main() { float d = length(gl_PointCoord - 0.5) * 2.0; gl_FragColor = vec4(vL.rgb * pow(max(0.0, 1.0 - d), 1.8) * vL.a * 1.2, 1.0); }',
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

  /* ---- the aiming line, tape on the floor, and cones */
  const aims = [0, 1].map(() => {
    const line = new THREE.InstancedMesh(new THREE.SphereGeometry(0.009, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.75, depthWrite: false }), 64);
    line.frustumCulled = false; line.renderOrder = 4; line.visible = false;
    world.add(line);
    return line;
  });
  const tapePaint = new THREE.MeshStandardMaterial({ color: 0x2f8f5b, roughness: 0.75, polygonOffset: true, polygonOffsetFactor: -2 });
  const spot = new THREE.Group();
  for (let i = 0; i < 4; i++) { const t = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.0012, 0.048), tapePaint); const a = (i * Math.PI) / 2; t.position.set(Math.sin(a) * 0.286, 0.002, Math.cos(a) * 0.286); t.rotation.y = a; t.receiveShadow = true; spot.add(t); }
  const conePaint = (color: number) => new THREE.MeshStandardMaterial({ color, roughness: 0.55 }), CONE = { next: conePaint(0xf0500f), later: conePaint(0x8d949c), done: conePaint(0x2f8f5b) }, bandPaint = new THREE.MeshStandardMaterial({ color: 0xe9ebec, roughness: 0.35 });
  /** A sports cone, 30 cm tall, or a taller one with a pole in it. */
  function cone(tall = false): { root: THREE.Group; look(m: THREE.Material): void } {
    const root = new THREE.Group(), add = (g: THREE.BufferGeometry, y: number, m: THREE.Material) => { const o = new THREE.Mesh(g, m); o.position.y = y; o.castShadow = o.receiveShadow = true; root.add(o); return o; };
    const parts = [add(new THREE.CylinderGeometry(0.018, 0.075, 0.29, 28, 1, true), 0.155, CONE.next), add(new THREE.BoxGeometry(0.2, 0.014, 0.2), 0.007, CONE.next)];
    add(new THREE.CylinderGeometry(0.0375, 0.0515, 0.07, 28, 1, true), 0.185, bandPaint).scale.setScalar(1.012);
    if (tall) add(new THREE.CylinderGeometry(0.011, 0.011, 0.8, 14), 0.6, bandPaint);
    return { root, look: (m) => { for (const p of parts) p.material = m; } };
  }
  const post = cone(true).root;
  world.add(post, spot);
  const gates: { root: THREE.Group; look(m: THREE.Material): void }[] = [];
  function gate(i: number): (typeof gates)[number] {
    if (gates[i]) return gates[i];
    const root = new THREE.Group(), pair = [-1, 1].map((s) => { const c = cone(); c.root.position.x = s * 0.46; root.add(c.root); return c; });
    world.add(root);
    return (gates[i] = { root, look: (m) => pair.forEach((c) => c.look(m)) });
  }

  /* ---- cameras. Each person has one. */
  type At = { x: number; z: number; heading: number; speed: number };
  interface Rig { person: 0 | 1; name: CameraName; camera: THREE.PerspectiveCamera; fresh: boolean; turn: number; up: number; near: number; /** What is moving smoothly to where the shot wants it, and how fast it moves. */ soft: Record<'far' | 'high' | 'turn' | 'tilt' | 'fov', [at: number, speed: number]>; hive: THREE.Vector3; clear: number; block: number; eye: THREE.Vector3; look: THREE.Vector3; other: THREE.Vector3; fov: number; robot: THREE.Vector3; /** Where the robot is, a moment late. */ robotAt: THREE.Vector3; fade: number; wide: number }
  const rigs = ([0, 1] as const).map((person): Rig => ({ person, name: person ? 'chase' : 'driver', camera: new THREE.PerspectiveCamera(52, 1, 0.06, 700), fresh: true, turn: 0, up: 0, near: 0, soft: { far: [1.4, 0], high: [1.1, 0], turn: [0, 0], tilt: [0, 0], fov: [55, 0] }, hive: new THREE.Vector3(0, 0, 3), clear: 0, block: 0, eye: new THREE.Vector3(), look: new THREE.Vector3(), other: new THREE.Vector3(), fov: 52, robot: new THREE.Vector3(0, 0, 3), robotAt: new THREE.Vector3(), fade: 1, wide: 1 })) as [Rig, Rig];
  const camera = rigs[0].camera;
  let split = false, kick = 0, spin = 0;
  /** The free camera: how far round, how high, how far away, and what it looks at. */
  const loose = { round: 0.7, high: 0.42, far: 3.4 };
  const looks = () => rigs.slice(0, split ? 2 : 1).map((r, i) => ({ camera: r.camera, x: split ? i / 2 : 0, w: split ? 0.5 : 1, before: () => { seen.uRobot.value.copy(r.robot); seen.uOther.value.copy(r.other); seen.uFade.value = r.fade; hidden.value = r.wide; seen.uHive.value.copy(r.hive); seen.uClear.value = r.clear; seen.uNear.value = r.name === 'eye' ? 0.2 : 0.55; } }));
  /** Draws the floor's mirror before the picture. What is see-through for the player is solid in there. */
  const mirror = () => { const one = split || away ? null : rigs[0].camera, was = seen.uFade.value, wasClear = seen.uClear.value; station.mirror(renderer, world, one, () => { seen.uFade.value = seen.uClear.value = 0; }, () => { seen.uFade.value = was; seen.uClear.value = wasClear; }); };
  const painter = createPainter(renderer, world, camera, onGiveUp, { strength: 0.03, radius: 0.2, above: 1.6, lines: 300, dots: 2_600_000, /* On a sharp screen a dot is too small for its steps to show. */ samples: devicePixelRatio >= 1.5 ? 2 : 4, light: true, film: true, depth: true, most: 16, shadowsLast: true, looks });
  /** How each HIVE leans in the picture now, and who is aiming at theirs. */
  const lean = { red: Math.PI / 6, blue: -Math.PI / 6 };
  let aimed: readonly boolean[] = [];
  let rigSize = { w: 1, h: 1 }, safe = { top: 0, bottom: 0 }, taste: Taste = { high: 1, far: 1 };
  if (new URLSearchParams(location.search).has('watch')) Object.assign(globalThis, { nebulaView: {
    /** For the browser test: a camera set down for a robot in this place, and where that puts the corners of the raised CELL and the robot. */
    try(name: CameraName, person: 0 | 1, me: At, tilt: number) {
      const rig = rigs[person], who = (arena().robots[person] ?? arena().me).who, spread = [me, me] as const, spot = (v: V3) => { p3.set(v.x, v.y, v.z).project(rig.camera); return { x: ((split ? person / 2 : 0) + ((p3.x + 1) / 2) * (split ? 0.5 : 1)) * rigSize.w, y: ((1 - p3.y) / 2) * rigSize.h, ahead: p3.z < 1 }; };
      rig.name = name; rig.fresh = true;
      aimCamera(rig, spread, true, { red: tilt, blue: tilt }, 0.02);
      return { cell: raisedCell(who, tilt).map(spot), robot: robotSpace(me.x, me.z, me.heading).map(spot) };
    },
    renderer, world, camera, painter, THREE, foul: (who: 'red' | 'blue') => guests?.foul(who) } });

  /** Moves one number toward where it should be like a weight on a soft spring: no jolt at the start and no bounce at the end. */
  function settle(one: [number, number], to: number, rate: number, dt: number, jump: boolean): number {
    if (jump) { one[0] = to; one[1] = 0; return to; }
    const x = one[0] - to, push = (one[1] + rate * x) * dt, k = Math.exp(-rate * dt);
    one[1] = (one[1] - rate * push) * k; one[0] = to + (x + push) * k;
    return one[0];
  }
  /** Moves the rig toward a shot. `back` is how far behind the robot the camera is, along `along`. */
  function follow(rig: Rig, shot: Shot, own: number, far: number, dt: number, jump: boolean): { far: number; high: number } {
    const { soft } = rig, rate = calm ? 3.5 : 5.5, turn = own + wrap(shot.turn - own), was = soft.turn[0];
    soft.turn[0] = turn + wrap(was - turn);
    rig.fov = settle(soft.fov, shot.fov, rate, dt, jump);
    settle(soft.turn, turn, rate, dt, jump); settle(soft.tilt, shot.tilt, rate + 1.5, dt, jump);
    return { far: settle(soft.far, far, rate, dt, jump), high: settle(soft.high, shot.eye.y, rate, dt, jump) };
  }
  const facing = (rig: Rig, turn: number, tilt: number) => rig.look.set(rig.eye.x - Math.sin(turn) * Math.cos(tilt), rig.eye.y + Math.sin(tilt), rig.eye.z - Math.cos(turn) * Math.cos(tilt));

  function aimCamera(rig: Rig, at: readonly At[], aiming: boolean, lean: Record<Alliance, number>, dt: number): void {
    const { camera } = rig, me = at[rig.person] ?? at[0]!, { x, z, heading, speed } = me;
    const who = (arena().robots[rig.person] ?? arena().me).who, side = who === 'red' ? -1 : 1;
    const jump = rig.fresh;
    rig.fresh = false;
    const ease = (rate: number) => (jump ? 1 : 1 - Math.exp(-dt * rate));
    const wide = rigSize.w * (split ? 0.5 : 1) / rigSize.h, narrow = Math.max(1, 1.25 / wide), lens = { aspect: wide, ...safe };
    if (Math.abs(camera.aspect - wide) > 0.001) { camera.aspect = wide; camera.updateProjectionMatrix(); }
    camera.up.set(0, 1, 0);
    rig.fade = 1; rig.wide = 1;
    rig.up = lerp(rig.up, aiming ? 1 : 0, ease(4.5));
    /** The shots under the score bar look up a little, so the middle of what you can see is the middle of the picture. */
    let lift = safe.top - safe.bottom * 0.5;
    rig.other.set(0, 0, 0);
    if (rig.name === 'party' && party) {
      const shot = party.shot(rig.person, wide, dt, jump);
      rig.fade = shot.fade ?? 1;
      rig.eye.set(shot.eye.x, shot.eye.y, shot.eye.z); rig.look.set(shot.look.x, shot.look.y, shot.look.z);
      rig.fov = shot.fov; lift = 0;
      rig.wide = 0.62 / Math.max(1, Math.hypot(shot.eye.x - x, shot.eye.y, shot.eye.z - z));
    } else if (rig.name === 'driver') {
      // Between the field and the desks at the end, a little lower than a grown-up's eyes. The head follows the robot.
      const shot = driverShot({ x, z, heading, who, lean: lean[who] }, lens, taste, aiming), here = follow(rig, shot, shot.turn, Math.abs(shot.eye.x), dt, jump);
      rig.eye.set(side * here.far, here.high, shot.eye.z);
      facing(rig, rig.soft.turn[0], rig.soft.tilt[0]);
      rig.fade = 0.8; rig.wide = 0.62; lift = 0;
    } else if (rig.name === 'chase') {
      const was = rig.turn;
      rig.turn = turnTo(rig.turn, heading, ease(calm ? 14 : 6.5));
      rig.soft.turn[0] += wrap(rig.turn - was);
      // Near the HIVE the camera goes up and looks down, so the HIVE is not in the way of the robot or the floor.
      const deep = under(x, z);
      rig.near = lerp(rig.near, deep, ease(3));
      const shot = chaseShot({ x, z, heading, who, lean: lean[who], turn: rig.turn, near: rig.near, speed: calm ? 0 : Math.min(1, speed / 2.2) }, lens, taste, aiming || deep > 0.35);
      const here = follow(rig, shot, rig.turn, Math.hypot(shot.eye.x - x, shot.eye.z - z), dt, jump);
      rig.robotAt.lerp(p3.set(x, 0, z), ease(15));
      rig.eye.set(rig.robotAt.x + Math.sin(rig.turn) * here.far, here.high, rig.robotAt.z + Math.cos(rig.turn) * here.far);
      facing(rig, rig.soft.turn[0], rig.soft.tilt[0]);
      rig.wide = lerp(1, 1.5, rig.near); lift = 0;
    } else if (rig.name === 'eye') {
      // Fixed to the front of the robot, so it turns when the robot does. With a FLOWER or the wall right ahead it backs off and rises.
      const fx = -Math.sin(heading), fz = -Math.cos(heading);
      const n = rig.block = lerp(rig.block, blocked(x, z, heading), ease(5)), on = 0.17 - n * 0.95, up = 0.44 + n * 0.62;
      rig.eye.set(x + fx * on, up, z + fz * on);
      rig.look.set(x + fx * (on + 1.43), up + rig.up * 0.42 * (1 - n * 0.5) - n * 0.42, z + fz * (on + 1.43));
      rig.turn = heading;
      rig.fov = lerp(rig.fov, 68, ease(8));
      rig.fade = Math.min(1, n * 2);
    } else if (rig.name === 'wide') {
      // On the walkway round the deck, with a long lens that follows play.
      rig.eye.set(-1.45, 2.2, 6.2);
      rig.look.lerp(new THREE.Vector3(x * 0.28 + 0.45, 1.0, z * 0.2), ease(1.6));
      rig.fov = lerp(rig.fov, 41 * Math.min(1.5, narrow), ease(4));
      rig.fade = 0.2;
    } else if (rig.name === 'garage') {
      // Close to the robot, turning slowly, with the robot to the right of the menu.
      // It swings to and fro on the open side, so no FLOWER comes in front.
      spin = heading + Math.PI - 1.45 + (calm ? 0 : Math.sin(performance.now() / 4200) * 0.42);
      const far = 1.0 * narrow, off = wide > 1.2 ? 0.25 : 0;
      rig.eye.set(x + Math.sin(spin) * far, wide > 1.2 ? 0.42 : 0.55, z + Math.cos(spin) * far);
      rig.look.set(x - Math.cos(spin) * off, wide > 1.2 ? 0.27 : 0.1, z + Math.sin(spin) * off);
      rig.fov = 50;
      rig.fade = 0; lift = 0;
    } else if (rig.name === 'show') {
      // Behind the menus: a slow look across the whole field.
      if (jump) spin = -0.42;
      spin += dt * (calm ? 0 : 0.012);
      rig.eye.set(Math.sin(spin) * 4.3, 1.75, Math.cos(spin) * 4.3);
      rig.look.lerp(new THREE.Vector3(wide > 1.2 ? -0.75 : 0, 0.45, 0), ease(2));
      rig.fov = 40 * Math.min(1.6, narrow);
      rig.fade = 0; lift = 0;
    } else if (rig.name === 'free') {
      rig.look.lerp(new THREE.Vector3(x * 0.6, 0.3, z * 0.6), ease(3));
      const flat = Math.cos(loose.high) * loose.far * narrow;
      rig.eye.set(rig.look.x + Math.sin(loose.round) * flat, Math.max(0.06, rig.look.y + Math.sin(loose.high) * loose.far * narrow), rig.look.z + Math.cos(loose.round) * flat);
      rig.fov = 50;
      rig.fade = 0;
    } else if (rig.name === 'film') {
      // A slow walk round, low, with the robot and the HIVE both in the picture.
      if (jump) { spin = Math.atan2(x + 0.32, z) + 0.9; rig.look.set((x - 0.32) / 2, 0.55, z / 2); }
      spin -= dt * (calm ? 0 : 0.14);
      rig.look.lerp(new THREE.Vector3((x - 0.32) / 2, 0.62, z / 2), ease(2));
      rig.eye.set(rig.look.x + Math.sin(spin) * 2.25 * narrow, 1.05, rig.look.z + Math.cos(spin) * 2.25 * narrow);
      rig.fov = 48;
      rig.fade = 0.5;
    } else {
      // From the roof, with your own end at the bottom of the picture.
      // The whole field, between the score bar and the ball counter.
      const tall = Math.max(3.95 / Math.max(0.5, 1 - safe.top - safe.bottom), 4.1 / wide), off = -side * ((safe.top - safe.bottom) / 2) * tall;
      rig.eye.set(off + side * -0.001, tall / 2 / Math.tan(0.3665) + 0.1, 0);
      rig.look.set(off, 0, 0);
      rig.fov = 42; lift = 0;
      camera.up.set(-side, 0, 0);
    }
    camera.position.copy(rig.eye);
    if (kick > 0.001 && !calm && (rig.name === 'chase' || rig.name === 'eye')) {
      const t = performance.now() / 1000;
      camera.position.x += Math.sin(t * 61) * 0.012 * kick;
      camera.position.y += Math.sin(t * 73 + 1) * 0.014 * kick;
    }
    camera.lookAt(rig.look);
    if (lift) camera.rotateX(Math.atan(lift * Math.tan((rig.fov * Math.PI) / 360)));
    if (Math.abs(camera.fov - rig.fov) > 0.02) { camera.fov = rig.fov; camera.updateProjectionMatrix(); }
    camera.updateMatrixWorld();
    // The shader works in the camera's own view, with depth counted forward.
    const seenAt = new THREE.Vector3(x, 0.18, z).applyMatrix4(camera.matrixWorldInverse);
    rig.robot.set(seenAt.x, seenAt.y, -seenAt.z);
    const them = rig.name === 'party' ? at[1 - rig.person] : null;
    if (them) { p3b.set(them.x, 0.18, them.z).applyMatrix4(camera.matrixWorldInverse); rig.other.set(p3b.x, p3b.y, -p3b.z); }
    // What stands in front of the raised CELL fades too, while it is being aimed at.
    const cell = raisedCell(who, lean[who]), mid = seenAt.set(0, 0, 0);
    for (const c of cell) mid.add(p3.set(c.x, c.y, c.z));
    mid.divideScalar(cell.length).applyMatrix4(camera.matrixWorldInverse);
    rig.hive.set(mid.x, mid.y, Math.max(0.6, -mid.z));
    rig.clear = (rig.name === 'driver' || rig.name === 'chase') && mid.z < -0.6 ? rig.up : 0;
  }
  /* Drag to look round with the free camera, and pinch or scroll to go nearer. */
  const fingers = new Map<number, { x: number; y: number }>();
  const canvas = renderer.domElement, isFree = () => rigs.some((r) => r.name === 'free');
  canvas.addEventListener('pointerdown', (e) => { if (!isFree()) return; fingers.set(e.pointerId, { x: e.clientX, y: e.clientY }); canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener('pointermove', (e) => {
    const was = fingers.get(e.pointerId);
    if (!was || !isFree()) return;
    if (fingers.size === 1) { loose.round -= (e.clientX - was.x) * 0.006; loose.high = Math.max(0.02, Math.min(1.5, loose.high + (e.clientY - was.y) * 0.005)); }
    else { const [p, q] = [...fingers.values()] as [typeof was, typeof was], gap = () => Math.hypot(p.x - q.x, p.y - q.y), before = gap(); was.x = e.clientX; was.y = e.clientY; loose.far = Math.max(0.8, Math.min(7, loose.far * (before / Math.max(1, gap())))); }
    was.x = e.clientX; was.y = e.clientY;
  });
  for (const t of ['pointerup', 'pointercancel'] as const) canvas.addEventListener(t, (e) => fingers.delete(e.pointerId));
  canvas.addEventListener('wheel', (e) => { if (!isFree()) return; e.preventDefault(); loose.far = Math.max(0.8, Math.min(7, loose.far * Math.exp(e.deltaY * 0.0012))); }, { passive: false });

  let places: At[] = [{ x: 0, z: 0, heading: 0, speed: 0 }];
  let sized = false, gone = false, away = false, mood: Mood = { count: false, late: false, over: false, winner: null };
  const unfit = fit(host, (w, h) => {
    rigSize = { w, h };
    for (const r of rigs) { r.camera.aspect = (w * (split ? 0.5 : 1)) / h; r.camera.updateProjectionMatrix(); }
    painter.resize(w, h);
    dotSize.value = h * renderer.getPixelRatio();
    sized = true;
    painter.draw();
  });

  let last = performance.now();
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p3 = new THREE.Vector3(), p3b = new THREE.Vector3(), p3c = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
  const taken = new Map<number, number>();

  function pose(body: Bot, r: Shown['robots'][number], s: Shown['robots'][number], k: number, dt: number, gap: number): { x: number; z: number; heading: number; speed: number } {
    const x = lerp(r.x, s.x, k), z = lerp(r.z, s.z, k), heading = turnTo(r.heading, s.heading, k);
    // It leans and rises on its wheels just as it does in the physics.
    body.root.position.set(x, lerp(r.y, s.y, k), z);
    body.root.quaternion.set(r.q.x, r.q.y, r.q.z, r.q.w).slerp(q.set(s.q.x, s.q.y, s.q.z, s.q.w), k);
    body.arm(lerp(r.arm, s.arm, k));
    const vx = (s.x - r.x) / gap, vz = (s.z - r.z) / gap;
    body.wheels.forEach((w, i) => { w.rotation.x = -lerp(r.wheels[i]!, s.wheels[i]!, k); });
    if (body.head) body.head.rotation.y = turnTo(r.turret, s.turret, k);
    body.roller.rotation.x -= s.intake * 26 * dt;
    // Any faster and it looks as if it turns backwards, as on film.
    const whirl = Math.min(24, s.flywheel * 0.02) * dt;
    body.fly.rotation.x -= whirl;
    if (body.feeder) body.feeder.rotation.x += whirl * 0.5;
    return { x, z, heading, speed: Math.hypot(vx, vz) };
  }

  return {
    board: (f) => station.board(f),
    mood(m) { if (m.over !== mood.over) guests?.over(m.over ? m.winner : null); mood = m; station.mood(m); },
    foul(who) { guests?.foul(who); },
    show(a, b, k, extras) {
      if (gone) return;
      const now = performance.now();
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const time = now / 1000, gap = Math.max(0.001, b.t - a.t);
      castRobots();
      if (split !== extras.split) { split = extras.split; for (const r of rigs) r.fresh = true; }
      const at = b.robots.map((r, i) => pose(bodies[i]!, a.robots[i] ?? r, r, k, dt, gap)), me = at[0]!;
      places = at;
      for (const who of ['red', 'blue'] as const) if (hives[who]) hives[who].rotation.x = lerp(a.hives[who], b.hives[who], k);

      /* Balls. One that was just picked up rides the roller into the robot. */
      const list = arena().balls, big = arena().big ?? 1;
      const n: Record<PieceKind, number> = { pollen: 0, nectarRed: 0, nectarBlue: 0 };
      let dark = 0;
      for (let i = 0; i < list.length; i++) {
        const ball = list[i]!, B = b.balls, A = a.balls.length === B.length ? a.balls : B, o = i * 7;
        const { mesh, base } = balls.get(ball.kind)!;
        const inside = B[o + 1]! < -0.5;
        one.setScalar(inside ? 1 : big);
        if (inside) {
          if (A[o + 1]! > -0.5) taken.set(i, time);
          const since = (time - (taken.get(i) ?? -9)) / 0.32;
          const n = b.inside[i]!;
          if (n < 0) continue;
          const { root, seats } = bodies[n >> 3]!;
          p3.copy(seats[n & 3]!);
          if (since < 1) { const s = since < 0.5 ? since * 2 : (since - 0.5) * 2; p3.copy(since < 0.5 ? p3b.set(0, 0.06, -0.25).lerp(p3c.set(p3.x * 0.6, 0.12, -0.13), s) : p3b.set(p3.x * 0.6, 0.12, -0.13).lerp(p3c.copy(p3), s)); }
          p3.applyMatrix4(root.matrixWorld);
          q.copy(root.quaternion);
        } else {
          const from = A[o + 1]! < -0.5 ? B : A;
          p3.set(lerp(from[o]!, B[o]!, k), lerp(from[o + 1]!, B[o + 1]!, k), lerp(from[o + 2]!, B[o + 2]!, k));
          q.set(B[o + 3]!, B[o + 4]!, B[o + 5]!, B[o + 6]!);
          const up = p3.y - ball.radius * big;
          if (up < 0.22 && dark < 128) { const w = ball.radius * big * (2.1 + up * 9) * (1 - up / 0.24); blobs.setMatrixAt(dark++, m.makeScale(w, 1, w).setPosition(p3.x, 0.0035, p3.z)); }
        }
        mesh.setMatrixAt(n[ball.kind]++, m.compose(p3, q, one).multiply(base));
      }
      blobs.count = dark;
      blobs.instanceMatrix.needsUpdate = true;
      for (const [kind, { mesh }] of balls) { mesh.count = n[kind]; mesh.instanceMatrix.needsUpdate = true; }

      let lit = false;
      for (let i = 0; i < SPARKS; i++) {
        const s = sparkRun[i]!;
        if (s.left <= 0) continue;
        lit = true;
        s.left -= dt;
        s.v.y -= 5 * dt;
        for (const [j, v] of [s.v.x, s.v.y, s.v.z].entries()) sparkAt[i * 3 + j]! += v * dt;
        if (sparkAt[i * 3 + 1]! < 0.01) { sparkAt[i * 3 + 1] = 0.01; s.v.y *= -0.4; }
        sparkLook[i * 4 + 3] = Math.max(0, s.left / s.life);
      }
      sparks.visible = lit;
      if (lit) sparkShape.attributes.position!.needsUpdate = sparkShape.attributes.look!.needsUpdate = true;

      /* Aiming line: thin beads along the path the ball would take. */
      aims.forEach((line, person) => {
        const path = extras.aim[person];
        line.visible = !!path && path.length > 3;
        if (!path) return;
        const count = Math.min(63, path.length - 1);
        for (let i = 0; i < count; i++) { one.setScalar(Math.min(1, (i + 1) / 4)); line.setMatrixAt(i, m.compose(p3.copy(path[i]!), q.identity(), one)); }
        line.count = count;
        line.instanceMatrix.needsUpdate = true;
      });
      spot.visible = !!extras.spot;
      if (extras.spot) { spot.position.x = extras.spot.x; spot.position.z = extras.spot.z; tapePaint.color.setHex(extras.spot.on ? 0x2f8f5b : 0xe8dc3a); }
      post.visible = !!extras.post;
      if (extras.post) post.position.set(extras.post.x, 0, extras.post.z);
      showGhost(extras.ghost);
      extras.gates.forEach((g, i) => {
        const { root, look } = gate(i);
        root.visible = true;
        root.position.set(g.x, 0, g.z);
        root.rotation.y = g.turn;
        look(CONE[g.state]);
      });
      for (let i = extras.gates.length; i < gates.length; i++) gates[i]!.root.visible = false;

      party?.tick({ at, bodies, dt, time, calm });
      kick *= Math.exp(-dt * 7);
      for (const who of ['red', 'blue'] as const) lean[who] = lerp(a.hives[who], b.hives[who], k);
      for (const r of split ? rigs : [rigs[0]]) aimCamera(r, at, !!extras.aiming[r.person], lean, dt);
      aimed = extras.aiming;
      const rig = rigs[0], [soft, focus] = FOCUS[rig.name] ?? [0, 4.4];
      station.tick(dt, time, rig.camera.position, rig.camera.getWorldDirection(p3c));
      // The workshop is the same station, one door along. Only the robot goes there.
      const shop = station.bay(rig.name === 'garage' ? me : null), inShop = shop !== null;
      if (inShop !== away) { away = inShop; field.scene.visible = !inShop; for (const { mesh } of balls.values()) mesh.visible = !inShop; blobs.visible = !inShop; world.environment = shop ?? station.light; }
      for (let i = 1; i < bodies.length; i++) bodies[i]!.root.visible = !inShop;
      const { level } = station, dim = inShop ? 1 : level.rig;
      key.intensity = inShop ? 2.6 : KEY * dim; world.environmentIntensity = ROOM * (inShop ? 0.95 : 0.5 + 0.5 * dim);
      key.color.copy(WHITE).lerp(WARM, inShop ? 0 : level.warm * 0.45);
      if (party && !inShop) { const { light: l } = party; key.intensity *= l.dim; world.environmentIntensity *= 0.35 + 0.65 * l.dim; key.color.lerp(l.color, l.mix); }
      if (guests && !inShop) guests.tick(dt, time, { x: me.x, z: me.z }, rig.camera, rig.name === 'show' || rig.name === 'wide' ? null : p3c.set(me.x, 0.2, me.z).clone(), rig.clear > 0.5 ? new THREE.Vector3(arena().me.who === 'red' ? -0.32 : 0.32, 1.45, -Math.sign(lean[arena().me.who]) * 0.27) : null);
      painter.soften(split ? 0 : soft, focus);
      if (sized) { mirror(); painter.draw(); }
    },
    party(p) {
      if (party) party.group.removeFromParent();
      party = p;
      if (p) world.add(p.group);
      // In Showdown a full HIVE often swings in front of a robot, so the balls in it fade as the HIVE does. Balls on the floor do not.
      for (const o of balls.values()) {
        if (p && !o.clear) { o.clear = (o.mesh.material as THREE.Material).clone(); seeThrough(o.clear, 0.5, 0.75); }
        o.mesh.material = p ? o.clear! : o.solid;
      }
    },
    sparks(at, count, speed, color, up) { burst(at, count, speed, color, up); },
    happened(e) {
      if (e.kind === 'tip') { const who = e.who ?? arena().robots[e.by ?? 0]?.who ?? 'red'; station.pulse(who); guests?.tip(who); kick = Math.max(kick, 0.5); }
      else if (e.kind === 'bump') kick = Math.max(kick, (e.force ?? 0) * 0.8);
    },
    camera(next, person = 0) { rigs[person].name = next; rigs[person].fresh = true; canvas.style.touchAction = isFree() ? 'none' : ''; },
    clear(top, bottom) { safe = { top, bottom }; },
    taste(t) { taste = t; },
    busy() {
      return (split ? rigs : [rigs[0]]).flatMap((rig) => {
        const p = places[rig.person], who = (arena().robots[rig.person] ?? arena().me).who, dir = rig.camera.getWorldDirection(p3), from = split ? rig.person / 2 : 0, w = split ? 0.5 : 1;
        if (!p) return [];
        const shot: Shot = { eye: rig.camera.position, turn: Math.atan2(-dir.x, -dir.z), tilt: Math.asin(Math.max(-1, Math.min(1, dir.y))), fov: rig.camera.fov, fits: true };
        return [robotSpace(p.x, p.z, p.heading), ...(aimed[rig.person] ? [raisedCell(who, lean[who])] : [])].map((all) => {
          const q = all.map((v) => onScreen(shot, rig.camera.aspect, v)), xs = q.map((v) => Math.max(0, Math.min(1, v.x))), ys = q.map((v) => Math.max(0, Math.min(1, v.y)));
          return { x0: from + Math.min(...xs) * w, x1: from + Math.max(...xs) * w, y0: Math.min(...ys), y1: Math.max(...ys) };
        });
      });
    },
    calm(on) { calm = on || prefersReducedMotion(); station.calm(calm); guests?.calm(calm); },
    above(n, person = 0) {
      const p = places[n], cam = rigs[person].camera;
      if (!p) return null;
      p3.set(p.x, 0.42, p.z);
      const far = p3.distanceTo(cam.position);
      p3.project(cam);
      return p3.z > 1 || Math.abs(p3.x) > 1.02 || Math.abs(p3.y) > 1.02 ? null : { x: (split ? person / 2 : 0) + ((p3.x + 1) / 2) * (split ? 0.5 : 1), y: (1 - p3.y) / 2, far };
    },
    hear(x, z) { const cam = split ? rigs[0].camera : camera; p3.set(x, 0.1, z); const far = p3.distanceTo(cam.position); p3.applyMatrix4(cam.matrixWorldInverse); return { far, side: p3.x / Math.max(1, far) }; },
    where(n) { if (rigs[0].name === 'eye') return { x: 0.5, y: 0.86 }; const p = places[n] ?? places[0]!; const dx = camera.position.x - p.x, dz = camera.position.z - p.z, d = Math.hypot(dx, dz) || 1; p3.set(p.x + (dx / d) * 0.36, 0.02, p.z + (dz / d) * 0.36).project(camera); return { x: (p3.x + 1) / 2, y: (1 - p3.y) / 2 }; },
    canvas,
    cut() { for (const r of rigs) r.fresh = true; },
    async ready() {
      painter.draw(); await drawn(renderer);
      // Nebula, the drones and what flies outside come once the field can be played on.
      setTimeout(() => { if (!gone) makeGuests(renderer, world, station, light).then((g) => { if (gone) return; guests = g; g.calm(calm); }).catch(() => undefined); }, 350);
    },
    destroy() { gone = true; unfit(); station.destroy(); dispose(world, renderer); },
  };
}
