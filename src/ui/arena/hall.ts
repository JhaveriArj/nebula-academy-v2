import * as THREE from 'three';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import HALL from '../../../content/arena/hall.json';
import type { Alliance } from '../../sim/biobuzz';
import { model, softDot } from '../three/base';
import { loadPicture } from '../three/materials';

/* The school gym round the field. art/scenes/gym.py draws it once, as one picture of everything seen from the
   middle of the field at eye level, with real light. Here that picture is thrown back onto plain shapes: the
   floor, the walls, the roof and the slopes of the stands. So near things pass in front of far ones as the
   camera moves, and it costs next to nothing to draw. People beside the field are models. Metres, with z toward
   the audience. */

export interface ScreenFacts { red: number; blue: number; clock: string; title: string; note: string }
export interface Hall {
  group: THREE.Group;
  /** What shiny things reflect. */
  light: THREE.Texture;
  /** 0 is a quiet crowd and 1 is everyone on their feet. */
  cheer(amount: number): void;
  board(f: ScreenFacts): void;
  tick(seconds: number): void;
  /** Hides anybody this close to the camera, so nobody stands in front of your eyes. */
  clear(eye: THREE.Vector3): void;
}

const { floor: FLOOR, halfWidth: W, near: NEAR, far: FAR, roof: ROOF, eye: EYE, white: WHITE, stands, table, screen } = HALL;
/** How bright the hall is next to the field. */
const GAIN = 0.62;

const vertexShader = /* glsl */ `
  varying vec3 vAt; varying float vSit;
  attribute float sit;
  void main() { vec4 w = modelMatrix * vec4(position, 1.0); vAt = w.xyz; vSit = sit; gl_Position = projectionMatrix * viewMatrix * w; }`;
const fragmentShader = /* glsl */ `
  uniform sampler2D uHall; uniform float uTime, uCheer, uGain;
  varying vec3 vAt; varying float vSit;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }
  void main() {
    vec3 at = vAt;
    if (vSit > 0.5) {
      // Each seat moves a little by itself, and a lot more when something happens.
      vec2 seat = floor(vec2(at.x / 0.52, at.y / 0.27));
      float r = hash(seat), beat = sin(uTime * (5.0 + r * 4.0) + r * 40.0), idle = sin(uTime * (0.4 + r * 0.5) + r * 60.0);
      at.x += idle * 0.012 + beat * 0.012 * uCheer;
      at.y -= abs(beat) * 0.075 * uCheer * step(0.25, r);
    }
    vec3 d = normalize(at - vec3(0.0, ${EYE.toFixed(3)}, 0.0));
    float u = atan(d.x, -d.z) / 6.2831853 + 0.5;
    // The two ends of the picture meet behind the camera, so the step there is measured the short way round.
    float w = fract(u + 0.5) - 0.5;
    vec2 at2 = vec2(fwidth(u) < fwidth(w) + 1e-5 ? u : w, asin(clamp(d.y, -1.0, 1.0)) / 3.1415927 + 0.5);
    vec3 c = texture2D(uHall, at2).rgb;
    gl_FragColor = vec4(c * c * ${WHITE.toFixed(1)} * uGain, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

/** A flat sheet through four corners, in small squares so nothing bends. */
function sheet(corners: readonly [number, number, number][], nu: number, nv: number, sit = false): THREE.BufferGeometry {
  const [a, b, c, d] = corners.map((p) => new THREE.Vector3(...p)) as [THREE.Vector3, THREE.Vector3, THREE.Vector3, THREE.Vector3];
  const at: number[] = [], index: number[] = [], p = new THREE.Vector3(), q = new THREE.Vector3();
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { p.lerpVectors(a, b, i / nu); q.lerpVectors(d, c, i / nu); p.lerp(q, j / nv); at.push(p.x, p.y, p.z); }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const k = j * (nu + 1) + i; index.push(k, k + 1, k + nu + 2, k, k + nu + 2, k + nu + 1); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  g.setAttribute('sit', new THREE.Float32BufferAttribute(new Array(at.length / 3).fill(sit ? 1 : 0), 1));
  g.setIndex(index);
  return g;
}

/** Where people stand beside the field: the drivers and the person with the NECTAR at each end, and two referees. */
const CAST: readonly { name: string; who: Alliance | null; x: number; z: number; look: readonly [number, number] }[] = [
  { name: 'driver_1', who: 'red', x: -2.52, z: 0.42, look: [0, 0] }, { name: 'driver_2', who: 'red', x: -2.62, z: 0.98, look: [0, 0] },
  { name: 'driver_3', who: 'red', x: -2.95, z: 0.7, look: [0, 0] }, { name: 'player_1', who: 'red', x: -2.35, z: -0.62, look: [-1.4, -0.62] },
  { name: 'driver_2', who: 'blue', x: 2.52, z: -0.42, look: [0, 0] }, { name: 'driver_1', who: 'blue', x: 2.62, z: -0.98, look: [0, 0] },
  { name: 'driver_3', who: 'blue', x: 2.95, z: -0.7, look: [0, 0] }, { name: 'player_1', who: 'blue', x: 2.35, z: 0.62, look: [1.4, 0.62] },
  { name: 'referee_1', who: null, x: 1.15, z: -2.42, look: [0.3, 0] }, { name: 'referee_2', who: null, x: -1.55, z: 2.6, look: [-0.3, 0] },
];
const SHIRT: Record<Alliance, number> = { red: 0x7d1420, blue: 0x173a86 };

export async function makeHall(renderer: THREE.WebGLRenderer, big: boolean): Promise<Hall> {
  const [picture, sky, crew] = await Promise.all([loadPicture(big ? 'gym' : 'gym-small'), new HDRLoader().loadAsync(`${import.meta.env.BASE_URL}3d/gym.hdr`), model('crew')]);
  picture.colorSpace = THREE.NoColorSpace;
  picture.wrapS = THREE.RepeatWrapping;
  picture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  sky.mapping = THREE.EquirectangularReflectionMapping;
  const maker = new THREE.PMREMGenerator(renderer);
  const light = maker.fromEquirectangular(sky).texture;
  sky.dispose(); maker.dispose();

  const group = new THREE.Group();
  const time = { value: 0 }, cheer = { value: 0 };
  const paint = new THREE.ShaderMaterial({ uniforms: { uHall: { value: picture }, uTime: time, uCheer: cheer, uGain: { value: GAIN } }, vertexShader, fragmentShader, side: THREE.DoubleSide });
  const put = (g: THREE.BufferGeometry) => { const m = new THREE.Mesh(g, paint); m.matrixAutoUpdate = false; group.add(m); };
  const zN = -NEAR, zF = -FAR;
  put(sheet([[-W, FLOOR, zN], [W, FLOOR, zN], [W, FLOOR, zF], [-W, FLOOR, zF]], 8, 8));
  put(sheet([[-W, ROOF, zF], [W, ROOF, zF], [W, ROOF, zN], [-W, ROOF, zN]], 4, 4));
  put(sheet([[-W, FLOOR, zF], [W, FLOOR, zF], [W, ROOF, zF], [-W, ROOF, zF]], 4, 2));
  put(sheet([[W, FLOOR, zN], [-W, FLOOR, zN], [-W, ROOF, zN], [W, ROOF, zN]], 4, 2));
  for (const s of [-1, 1]) put(sheet([[s * W, FLOOR, -s * zN], [s * W, FLOOR, -s * zF], [s * W, ROOF, -s * zF], [s * W, ROOF, -s * zN]].map((p) => p as [number, number, number]), 4, 2));
  for (const s of stands) {
    const out = Math.sign(s.front), z0 = -s.front, back = s.rows * s.deep;
    // Through the middle of the people, from the first row to the last one, with their feet below it in front.
    const low = FLOOR + 0.42, up = 0.74;
    put(sheet([[s.x0, FLOOR, z0], [s.x1, FLOOR, z0], [s.x1, low + up, z0 - out * 0.1], [s.x0, low + up, z0 - out * 0.1]], 24, 2, true));
    put(sheet([[s.x0, low + up, z0 - out * 0.1], [s.x1, low + up, z0 - out * 0.1], [s.x1, low + up + s.rows * s.rise, z0 - out * back], [s.x0, low + up + s.rows * s.rise, z0 - out * back]], 24, 6, true));
  }
  // The long table where the scores are kept, with the people who sit at it.
  put(sheet([[-2.6, FLOOR, -table.y], [2.6, FLOOR, -table.y], [2.6, 1.5, -table.y - 0.4], [-2.6, 1.5, -table.y - 0.4]], 6, 2));

  /* The screen on the far wall shows the real score. */
  const c = document.createElement('canvas');
  c.width = 1024; c.height = Math.round((1024 * screen.high) / screen.wide);
  const g = c.getContext('2d')!, H = c.height;
  const shown = new THREE.CanvasTexture(c);
  shown.colorSpace = THREE.SRGBColorSpace;
  shown.anisotropy = 4;
  const wall = new THREE.Mesh(new THREE.PlaneGeometry(screen.wide, screen.high), new THREE.MeshBasicMaterial({ map: shown }));
  wall.position.set(screen.x, screen.z, zF + 0.16);
  (wall.material as THREE.MeshBasicMaterial).color.setScalar(0.85);
  group.add(wall);
  const face = getComputedStyle(document.documentElement).getPropertyValue('--face') || 'sans-serif';
  const token = (n: string) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();

  /* The people. Their shirts take the colour of their side. */
  const people: { root: THREE.Object3D; at: THREE.Vector3; bob: number }[] = [];
  const cloth = Object.fromEntries((['red', 'blue'] as const).map((who) => [who, new THREE.MeshStandardMaterial({ vertexColors: true, color: new THREE.Color(SHIRT[who]).multiplyScalar(2), roughness: 0.9 })])) as Record<Alliance, THREE.MeshStandardMaterial>;
  const body = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82 });
  const under = new THREE.PlaneGeometry(1.0, 1.0).rotateX(-Math.PI / 2), shade = new THREE.MeshBasicMaterial({ map: softDot(), color: 0x000000, transparent: true, opacity: 0.55, depthWrite: false });
  for (const p of CAST) {
    const source = crew.scene.getObjectByName(p.name);
    if (!source) continue;
    // Packing the model moved its middle, so it keeps its own place inside a group.
    const root = new THREE.Group().add(source.clone(true));
    root.traverse((o) => { if (o instanceof THREE.Mesh) { o.material = (o.material as THREE.Material).name === 'shirt' && p.who ? cloth[p.who] : body; o.castShadow = true; o.receiveShadow = false; } });
    root.position.set(p.x, FLOOR, p.z);
    root.rotation.y = Math.atan2(p.look[0] - p.x, p.look[1] - p.z);
    const dark = new THREE.Mesh(under, shade);
    dark.position.y = 0.004; dark.renderOrder = -1;
    root.add(dark);
    group.add(root);
    people.push({ root, at: root.position.clone(), bob: people.length * 1.7 });
  }

  let loud = 0;
  return {
    group, light,
    cheer(amount) { loud = Math.max(loud, amount); },
    board(f) {
      g.fillStyle = token('--night') || 'rgb(16 18 28)'; g.fillRect(0, 0, c.width, H);
      for (const [who, x] of [['red', 0], ['blue', c.width / 2]] as const) {
        g.fillStyle = token(`--alliance-${who}`); g.fillRect(x, H * 0.3, c.width / 2, H * 0.52);
        g.fillStyle = 'rgb(255 255 255)'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `800 ${H * 0.4}px ${face}`;
        g.fillText(String(f[who]), x + c.width / 4, H * 0.57);
      }
      g.font = `700 ${H * 0.18}px ${face}`; g.fillText(f.clock || f.title, c.width / 2, H * 0.16);
      g.font = `600 ${H * 0.09}px ${face}`; g.fillText(f.clock ? `${f.title}  ·  ${f.note}` : f.note, c.width / 2, H * 0.91);
      shown.needsUpdate = true;
    },
    tick(s) {
      time.value = s % 1000;
      loud *= 0.985;
      cheer.value = loud;
      for (const p of people) { p.root.rotation.z = Math.sin(s * 0.7 + p.bob) * 0.008; p.root.rotation.x = Math.sin(s * 0.45 + p.bob * 2) * 0.01; }
    },
    clear(eye) { for (const p of people) p.root.visible = Math.hypot(p.at.x - eye.x, p.at.z - eye.z) > 1.25; },
  };
}
