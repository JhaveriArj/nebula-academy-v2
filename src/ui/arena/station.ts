import * as THREE from 'three';
import { prefersReducedMotion } from '../dom';
import DATA from '../../../content/arena/station.json';
import { model } from '../three/base';
import { loadPicture } from '../three/materials';
import { makeSpace, type Space } from './space';

/* The arena's station: a round deck in a glass dome. art/scenes/station.py builds it and lights it with real
   light, which is kept in its points as six numbers, one for each kind of lamp. So here every kind of lamp can be
   turned up, down or another color, and it costs next to nothing to draw. Metres, with z toward the wide camera. */

export interface ScreenFacts { red: number; blue: number; clock: string; title: string; note: string }
export type Side = 'red' | 'blue';
/** What the match is doing, for the lights. */
export interface Mood { count: boolean; late: boolean; over: boolean; winner: Side | null }
export interface Station {
  /** What the things that fly about are made of, which come later. */
  kit: { skins: Skins; lights: Levels; env: { value: THREE.Texture } };
  group: THREE.Group;
  space: Space;
  /** What shiny things reflect, in the dome and in the workshop. */
  light: THREE.Texture;
  /** The lights that shine on the field: 1 is usual. The view turns its own lamps by these. */
  level: { rig: number; warm: number };
  mood(m: Mood): void;
  /** A HIVE tipped. */
  pulse(who: Side): void;
  board(f: ScreenFacts): void;
  tick(dt: number, time: number, eye: THREE.Vector3, ahead: THREE.Vector3): void;
  /** Draws what the floor mirrors. Null turns it off. */
  mirror(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera | null, before: () => void, after: () => void): void;
  calm(on: boolean): void;
  /** Swaps the dome for the workshop, with the robot standing here. */
  bay(at: { x: number; z: number; heading: number } | null): THREE.Texture | null;
  destroy(): void;
}

const D = DATA.deck, WHITE = 2, /** The file keeps light in 128 steps of a 256-step byte, and glow in 64. */ PACKED = (255 / 127) ** 2, GLOW = (255 / 63) ** 2, ENV_WHITE = 40, /** How much color the light on the field keeps. */ COLOR = 0.34;
type Row = [number, number, number, number, number, number];
const NAMES = Object.keys(DATA.materials).filter((k) => k !== 'note');
const TABLE = NAMES.map((n) => (DATA.materials as unknown as Record<string, Row>)[n]!);
/** How a thing that gives light behaves: 1 follows the lines of light, 2 the red side, 3 the blue side, 4 the lamps over the field. */
const KIND: Record<string, number> = { strip: 1, red_strip: 2, blue_strip: 3, lens: 4, screen: 5 };
export const MIRRORED = 5;

const f = (n: number) => n.toFixed(4);
const tables = /* glsl */ `
  const vec4 PAINT[${TABLE.length}] = vec4[](${TABLE.map((m) => `vec4(${m.slice(0, 4).map(f).join()})`).join()});
  const vec3 MORE[${TABLE.length}] = vec3[](${TABLE.map((m, i) => `vec3(${f(m[4])},${f(m[5])},${f(KIND[NAMES[i]!] ?? 0)})`).join()});`;

/** Reading the picture of everything round about, which is as sharp as a surface is smooth. */
export const reflecting = /* glsl */ `
  uniform sampler2D uEnv;
  vec3 around(vec3 d, float rough) {
    float u = atan(d.x, -d.z) / 6.2831853 + 0.5;
    vec3 c = textureLod(uEnv, vec2(u, asin(clamp(d.y, -1.0, 1.0)) / 3.1415927 + 0.5), rough * 6.5).rgb;
    return c;
  }`;
const levels = 'uniform vec3 uRig, uSky, uSun, uLine, uTeamRed, uTeamBlue, uAmber; uniform vec4 uSweep;';

const vertexShader = /* glsl */ `
  ${tables}
  attribute float aMat;
  #ifdef LIT
  attribute vec3 _light, _glow; varying vec3 vLight, vGlow;
  #endif
  #ifdef OWN
  // A thing that moves takes its wear with it: uTurn is from the model's own numbers to metres.
  uniform mat4 uTurn; varying vec3 vOwn, vOwnN;
  #endif
  varying vec3 vAt, vN; flat varying vec4 vPaint; flat varying vec3 vMore;
  void main() {
    #ifdef OWN
    vOwn = (uTurn * vec4(position, 1.0)).xyz; vOwnN = normal;
    #endif
    int i = int(aMat + 0.5); vPaint = PAINT[i]; vMore = MORE[i];
    #ifdef LIT
    vLight = _light * _light * ${f(WHITE * PACKED)}; vGlow = _glow * _glow * ${f(WHITE * GLOW)};
    #endif
    #ifdef USE_INSTANCING
    mat4 m = modelMatrix * instanceMatrix;
    #else
    mat4 m = modelMatrix;
    #endif
    vec4 w = m * vec4(position, 1.0); vAt = w.xyz;
    vN = mat3(m) * (normal / vec3(dot(m[0].xyz, m[0].xyz), dot(m[1].xyz, m[1].xyz), dot(m[2].xyz, m[2].xyz)));
    gl_Position = projectionMatrix * viewMatrix * w;
  }`;

const fragmentShader = /* glsl */ `
  ${levels} ${reflecting}
  uniform sampler2D uHull, uBumps; uniform float uFine;
  #ifdef OWN
  varying vec3 vOwn, vOwnN;
  #endif
  varying vec3 vAt, vN; flat varying vec4 vPaint; flat varying vec3 vMore;
  #ifdef LIT
  varying vec3 vLight, vGlow;
  #else
  uniform vec3 uFrom, uSunColor, uSkyColor;
  #endif
  #ifdef FLOOR
  uniform sampler2D uMirror; uniform mat4 uMirrorAt; uniform float uMirrorOn;
  #endif
  void main() {
    vec3 n = normalize(vN), v = normalize(cameraPosition - vAt), paint = vPaint.rgb;
    float rough = vPaint.a, metal = vMore.x, glow = vMore.y, kind = vMore.z;
    if (glow > 0.0) {
      // Something that gives light.
      vec3 c = paint * glow;
      float at = atan(vAt.z, vAt.x) / 6.2831853;
      float wave = exp(-pow((fract(at * 2.0 - uSweep.x) - 0.5) * 7.0, 2.0)) * uSweep.y;
      if (kind == 1.0) c = uLine * glow * 0.5 * (1.0 + wave * 2.5);
      else if (kind == 2.0) c = uTeamRed * glow * 0.34; else if (kind == 3.0) c = uTeamBlue * glow * 0.42; else if (kind == 4.0) c = paint * uRig * glow;
      // What gives light looks dimmer from the side.
      gl_FragColor = vec4(c * (0.55 + 0.45 * abs(dot(n, v))), 1.0);
    } else {
      // The worn plates. Each surface takes them from the side it faces, and its slopes are measured before choosing, so no line shows.
      
      #ifdef OWN
      vec3 p = vOwn, a = abs(vOwnN);
      #else
      vec3 p = vAt, a = abs(n);
      #endif
      vec3 dx = dFdx(p), dy = dFdy(p);
      vec2 uv, ux, uy; vec3 s, t;
      if (a.y > a.x && a.y > a.z) { uv = p.xz; ux = dx.xz; uy = dy.xz; s = vec3(1.0, 0.0, 0.0); t = vec3(0.0, 0.0, 1.0); }
      else if (a.x > a.z) { uv = p.zy; ux = dx.zy; uy = dy.zy; s = vec3(0.0, 0.0, 1.0); t = vec3(0.0, 1.0, 0.0); }
      else { uv = p.xy; ux = dx.xy; uy = dy.xy; s = vec3(1.0, 0.0, 0.0); t = vec3(0.0, 1.0, 0.0); }
      const float K = 0.25;
      vec4 skin = textureGrad(uHull, uv * K, ux * K, uy * K);
      float tone = skin.r * 2.0; rough += skin.g - 0.5;
      if (uFine > 0.5) {
        vec2 b = textureGrad(uBumps, uv * K, ux * K, uy * K).xy * 2.0 - 1.0;
        n = normalize(n + (s * b.x + t * b.y) * 0.55);
        // The same wear again, much bigger, so nothing looks like it repeats.
        vec4 big = textureGrad(uHull, uv.yx * 0.043 + 0.37, ux.yx * 0.043, uy.yx * 0.043);
        tone *= 0.72 + big.r * 0.56; rough += (big.g - 0.5) * 0.8;
      }
      paint *= tone; rough = clamp(rough, 0.06, 1.0);
      #ifdef LIT
      vec3 team = vAt.x < 0.0 ? uTeamRed : uTeamBlue;
      vec3 light = vLight.x * uRig + vLight.y * uSky + vLight.z * uSun + vGlow.x * uLine * 1.5 + vGlow.y * team * 1.6 + vGlow.z * uAmber * 2.4;
      float open = clamp(vLight.y * 2.6 + vLight.x * 1.5 + vGlow.x * 2.5 + 0.10, 0.0, 1.0);
      #else
      vec3 light = uSunColor * max(0.0, dot(n, uFrom)) + uSkyColor * (0.65 + 0.35 * n.y);
      float open = 0.8;
      #endif
      // The wall of machines sits back in the dark, so the field stays the brightest thing.
      #ifndef FAR
      light *= mix(1.0, 0.64, smoothstep(7.0, 10.5, length(vAt.xz)) * (1.0 - smoothstep(1.2, 2.4, vAt.y)));
      #endif
      #ifdef FLOOR
      // The dark where the field stands on the deck.
      vec2 q = abs(vAt.xz) - 1.84; float off = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0);
      light *= mix(0.42, 1.0, smoothstep(-0.02, 0.34, off));
      #endif
      vec3 c = paint * light * (1.0 - metal * 0.72);
      // Shine. The picture was taken in the middle, so the ray is followed to the dome before it is looked up.
      vec3 r = reflect(-v, n);
      #ifndef FAR
      vec3 o = vAt - vec3(0.0, 0.6, 0.0); float b2 = dot(o, r), k = b2 * b2 - dot(o, o) + 169.0;
      r = normalize(o + r * (k > 0.0 ? sqrt(k) - b2 : 13.0));
      #endif
      float edge = pow(1.0 - max(0.0, dot(n, v)), 5.0);
      vec3 f0 = mix(vec3(0.04), paint, metal), shine = f0 + (max(vec3(1.0 - rough), f0) - f0) * edge;
      vec3 seen = around(r, rough) * (0.35 + 0.65 * uRig.g);
      #ifdef FLOOR
      if (uMirrorOn > 0.5) {
        vec4 at = uMirrorAt * vec4(vAt, 1.0); vec2 m = at.xy / at.w + n.xz * 0.045;
        // Softer the further it is from what it mirrors.
        float soft = 0.8 + rough * 5.0; vec2 step = vec2(0.0026, 0.0054) * (0.5 + rough * 3.0);
        vec3 sum = textureLod(uMirror, m, soft).rgb * 0.28;
        sum += (textureLod(uMirror, m + step, soft).rgb + textureLod(uMirror, m - step, soft).rgb + textureLod(uMirror, m + vec2(step.x, -step.y), soft).rgb + textureLod(uMirror, m + vec2(-step.x, step.y), soft).rgb) * 0.18;
        seen = min(sum, vec3(2.4)); shine *= 2.6; shine += 0.07;
      } else seen = min(seen, vec3(1.5)) * 0.5;
      #endif
      gl_FragColor = vec4(c + seen * shine * open, 1.0);
    }
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

/** Shapes made alike, joined into one. It copies the stored numbers as they are, which is much quicker than reading each point. */
function join(list: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const out = new THREE.BufferGeometry(), all = list.reduce((n, g) => n + g.attributes.position!.count, 0);
  for (const [name, first] of Object.entries(list[0]!.attributes)) {
    const size = first.itemSize, to = first.array.constructor as new (n: number) => THREE.TypedArray, put = new to(all * size);
    let n = 0;
    for (const g of list) {
      const a = g.attributes[name]!, from = a.array, mixed = a instanceof THREE.InterleavedBufferAttribute, step = mixed ? a.data.stride : size;
      for (let i = 0, at = mixed ? a.offset : 0; i < a.count; i++, at += step) for (let k = 0; k < size; k++) put[n++] = from[at + k]!;
    }
    out.setAttribute(name, new THREE.BufferAttribute(put, size, first.normalized));
  }
  const index = new Uint32Array(list.reduce((n, g) => n + g.index!.count, 0));
  let at = 0, start = 0;
  for (const g of list) {
    const from = g.index!.array;
    for (let i = 0; i < from.length; i++) index[at++] = from[i]! + start;
    start += g.attributes.position!.count;
  }
  return out.setIndex(new THREE.BufferAttribute(index, 1));
}

/** A model's parts, as one shape for each thing in it, with the number of its material in every point. */
export function gather(root: THREE.Object3D): Map<string, { all: THREE.BufferGeometry; floor: THREE.BufferGeometry | null; at: THREE.Matrix4 }> {
  root.updateMatrixWorld(true);
  const parts = new Map<string, THREE.Mesh[]>();
  root.traverse((o) => { if (o instanceof THREE.Mesh) { const own = o.parent === root ? o.name : o.parent!.name || o.name; const name = own.replace(/_\d+$/, (m) => (/^rock/.test(own) ? m : '')); parts.set(name, [...(parts.get(name) ?? []), o]); } });
  const out = new Map<string, { all: THREE.BufferGeometry; floor: THREE.BufferGeometry | null; at: THREE.Matrix4 }>();
  for (const [name, meshes] of parts) {
    const rest: THREE.BufferGeometry[] = [], floor: THREE.BufferGeometry[] = [];
    for (const m of meshes) {
      const g = m.geometry as THREE.BufferGeometry, id = NAMES.indexOf((m.material as THREE.Material).name), n = g.attributes.position!.count;
      g.setAttribute('aMat', new THREE.BufferAttribute(new Uint8Array(n * 4).fill(Math.max(0, id)), 4));
      (NAMES[id] === 'floor' ? floor : rest).push(g);
      (m.material as THREE.Material).dispose();
    }
    const one = (list: THREE.BufferGeometry[]) => (list.length ? join(list) : null);
    const bare = one(rest), below = one(floor);
    out.set(name, { all: (bare ?? below)!, floor: bare ? below : null, at: meshes[0]!.matrixWorld.clone() });
  }
  return out;
}

export interface Skins { uHull: { value: THREE.Texture }; uBumps: { value: THREE.Texture }; uFine: { value: number } }
export type Levels = Record<'uRig' | 'uSky' | 'uSun' | 'uLine' | 'uTeamRed' | 'uTeamBlue' | 'uAmber', { value: THREE.Color }> & { uSweep: { value: THREE.Vector4 } };
/** The look of everything on the station that is not glass. */
export function metal(skins: Skins, lights: Levels, env: { value: THREE.Texture }, defines: Record<string, ''>, more: Record<string, THREE.IUniform> = {}): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({ uniforms: { ...skins, ...lights, uEnv: env, ...more }, defines, vertexShader, fragmentShader });
}

/** The picture of everything round about. The file keeps the fourth root of the light. */
async function loadAround(name: string, renderer: THREE.WebGLRenderer): Promise<{ sharp: THREE.DataTexture; light: THREE.Texture }> {
  const image = await createImageBitmap(await (await fetch(`${import.meta.env.BASE_URL}3d/${name}-env.webp`)).blob(), { imageOrientation: 'flipY', colorSpaceConversion: 'none' });
  const c = document.createElement('canvas');
  c.width = image.width; c.height = image.height;
  const g = c.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(image, 0, 0);
  const from = g.getImageData(0, 0, c.width, c.height).data, to = new Uint16Array(from.length), pale = new Uint16Array(from.length), make = THREE.DataUtils.toHalfFloat, full = make(1);
  const real = Float32Array.from({ length: 256 }, (_, i) => (i / 255) ** 4 * ENV_WHITE), curve = Uint16Array.from(real, (v) => make(v));
  // The field is lit by nearly white light, as in a stadium, so its picture has most of the color taken out. Shine on the station keeps all of it.
  for (let i = 0; i < from.length; i += 4) {
    const r = real[from[i]!]!, h = real[from[i + 1]!]!, b = real[from[i + 2]!]!, grey = (r * 0.3 + h * 0.5 + b * 0.2) * (1 - COLOR);
    to[i] = curve[from[i]!]!; to[i + 1] = curve[from[i + 1]!]!; to[i + 2] = curve[from[i + 2]!]!;
    pale[i] = make(grey + r * COLOR); pale[i + 1] = make(grey + h * COLOR); pale[i + 2] = make(grey + b * COLOR);
    to[i + 3] = pale[i + 3] = full;
  }
  const sharp = new THREE.DataTexture(to, c.width, c.height, THREE.RGBAFormat, THREE.HalfFloatType, THREE.EquirectangularReflectionMapping, THREE.RepeatWrapping, THREE.ClampToEdgeWrapping, THREE.LinearFilter, THREE.LinearMipmapLinearFilter);
  sharp.generateMipmaps = true;
  sharp.needsUpdate = true;
  const soft = new THREE.DataTexture(pale, c.width, c.height, THREE.RGBAFormat, THREE.HalfFloatType, THREE.EquirectangularReflectionMapping, THREE.RepeatWrapping, THREE.ClampToEdgeWrapping, THREE.LinearFilter, THREE.LinearFilter);
  soft.needsUpdate = true;
  const maker = new THREE.PMREMGenerator(renderer), light = maker.fromEquirectangular(soft).texture;
  maker.dispose(); soft.dispose();
  return { sharp, light };
}

const token = (name: string) => new THREE.Color(getComputedStyle(document.documentElement).getPropertyValue(name).trim());
/** Brings a level toward where it should be, in about 1 / rate seconds. */
const ease = (now: number, to: number, dt: number, rate: number) => now + (to - now) * (1 - Math.exp(-dt * rate));

export async function makeStation(renderer: THREE.WebGLRenderer, light: boolean): Promise<Station> {
  const [shape, hull, bumps, env, space] = await Promise.all([model('station'), loadPicture('hull'), loadPicture('hull-bumps'), loadAround('station', renderer), makeSpace(renderer, light)]);
  for (const t of [hull, bumps]) {
    t.colorSpace = THREE.NoColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = Math.min(light ? 2 : 8, renderer.capabilities.getMaxAnisotropy());
  }
  const skins: Skins = { uHull: { value: hull }, uBumps: { value: bumps }, uFine: { value: light ? 0 : 1 } };
  const [paintRed, paintBlue] = [token('--alliance-red'), token('--alliance-blue')];
  const row = (n: string) => { const m = (DATA.materials as unknown as Record<string, Row>)[n]!; return new THREE.Color(m[0], m[1], m[2]); };
  const LINE = row('strip'), WARM = new THREE.Color(1, 0.42, 0.12), TEAM = { red: row('red_strip'), blue: row('blue_strip') };
  const RIG = new THREE.Color(1, 0.96, 0.9), RIG_WARM = new THREE.Color(1, 0.8, 0.56);
  const lights: Levels = {
    uRig: { value: RIG.clone() }, uSky: { value: new THREE.Color(0.9, 0.9, 1.25) }, uSun: { value: new THREE.Color(1.7, 0.92, 0.55) },
    uLine: { value: LINE.clone() }, uTeamRed: { value: TEAM.red.clone() }, uTeamBlue: { value: TEAM.blue.clone() }, uAmber: { value: new THREE.Color(1, 0.6, 0.3) }, uSweep: { value: new THREE.Vector4() },
  };
  const uEnv = { value: env.sharp as THREE.Texture };
  const group = new THREE.Group(), dome = new THREE.Group();
  group.add(space.group, dome);

  /* ---- the floor's mirror */
  const mirrorTo = light ? null : new THREE.WebGLRenderTarget(512, 288, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, samples: 0 });
  const uMirrorAt = { value: new THREE.Matrix4() }, uMirrorOn = { value: 0 };
  const plain = metal(skins, lights, uEnv, { LIT: '' }), far = metal(skins, lights, uEnv, { LIT: '', FAR: '' });
  const floorLook = metal(skins, lights, uEnv, { LIT: '', FLOOR: '' }, { uMirror: { value: mirrorTo?.texture ?? null }, uMirrorAt, uMirrorOn });
  for (const [name, part] of gather(shape.scene)) {
    const put = (g: THREE.BufferGeometry, look: THREE.Material, order: number, mirrored: boolean) => {
      const m = new THREE.Mesh(g, look);
      m.applyMatrix4(part.at); m.updateMatrix(); m.matrixAutoUpdate = false; m.renderOrder = order; m.frustumCulled = false;
      if (mirrored) m.layers.enable(MIRRORED);
      dome.add(m);
    };
    put(part.all, name === 'outside' ? far : plain, name === 'outside' ? 1 : name === 'deck' ? -0.5 : 0, name !== 'deck' && name !== 'outside');
    if (part.floor) put(part.floor, floorLook, 0, false);
  }

  /* ---- the glass. From inside it is nearly nothing: a faint picture of the lamps, more at a slant. */
  const glassAt: number[] = [], glassTo: number[] = [], ROWS = 20, ROUND = 80;
  for (let j = 0; j <= ROWS; j++) for (let i = 0; i <= ROUND; i++) {
    const a = (j / ROWS) * Math.PI / 2, r = D.oculus + (D.wall - D.oculus) * Math.cos(a) ** 0.86 + 0.06, y = D.sill + (D.top - D.sill) * Math.sin(a) ** 0.92 + 0.04, t = (i / ROUND) * Math.PI * 2;
    glassAt.push(r * Math.cos(t), y, r * Math.sin(t));
    if (j < ROWS && i < ROUND) { const k = j * (ROUND + 1) + i; glassTo.push(k, k + 1, k + ROUND + 2, k, k + ROUND + 2, k + ROUND + 1); }
  }
  const pane = new THREE.BufferGeometry();
  pane.setAttribute('position', new THREE.Float32BufferAttribute(glassAt, 3));
  pane.setIndex(glassTo);
  pane.computeVertexNormals();
  const uFill = { value: new THREE.Color(0, 0, 0) }, uWave = { value: 0 };
  const glass = new THREE.Mesh(pane, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    uniforms: { uEnv, uFill, uWave, uRig: lights.uRig },
    vertexShader: 'varying vec3 vAt, vN; void main() { vAt = position; vN = normal; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: /* glsl */ `
      ${reflecting} uniform vec3 uFill, uRig; uniform float uWave; varying vec3 vAt, vN;
      void main() {
        vec3 v = normalize(cameraPosition - vAt), n = normalize(vN); if (dot(n, v) < 0.0) n = -n;
        float edge = 0.02 + 0.98 * pow(1.0 - dot(n, v), 5.0);
        vec3 c = around(reflect(-v, n), 0.12) * edge * 0.5 * uRig.g;
        // The winner's color climbs the dome and stays, thin enough to see space through it.
        float high = (vAt.y - ${f(D.sill)}) / ${f(D.top - D.sill)}, lit = smoothstep(high - 0.02, high + 0.25, uWave), low = 1.0 - high;
        c += uFill * lit * (0.05 + 0.6 * edge + 0.42 * low * low * low);
        gl_FragColor = vec4(c, clamp(0.05 + edge * 0.35, 0.0, 1.0));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  glass.renderOrder = 1.5;
  dome.add(glass);

  /* ---- the two screens that hang over the deck */
  const c = document.createElement('canvas');
  c.width = light ? 512 : 1024; c.height = Math.round((c.width * D.screens[0]![5]!) / D.screens[0]![4]!);
  const g = c.getContext('2d')!, W = c.width, H = c.height;
  const shown = new THREE.CanvasTexture(c);
  shown.colorSpace = THREE.SRGBColorSpace;
  shown.anisotropy = 4;
  const screenLook = new THREE.MeshBasicMaterial({ map: shown, toneMapped: false });
  screenLook.color.setScalar(0.94);
  /* The screens show the page's own red and blue. High detail puts the whole picture through the camera curve at the
     end, which would make them pale, so there they are drawn as the color that the curve turns into the right one. */
  const uCurved = { value: 0 };
  screenLook.onBeforeCompile = (s) => {
    s.uniforms.uCurved = uCurved;
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n#include <tonemapping_pars_fragment>\nuniform float uCurved;').replace('#include <opaque_fragment>', `#include <opaque_fragment>
      if (uCurved > 0.5) {
        vec3 want = gl_FragColor.rgb, give = want;
        for (int i = 0; i < 10; i++) give = clamp(give * pow(want / max(CustomToneMapping(give), vec3(0.0005)), vec3(0.8)), vec3(0.0001), vec3(1.7));
        gl_FragColor.rgb = give;
      }`);
  };
  for (const [x, y, z, turn, w, h] of D.screens as [number, number, number, number, number, number][]) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), screenLook), a = (turn * Math.PI) / 180, tip = (D.screenTip * Math.PI) / 180;
    const look = new THREE.Vector3(Math.cos(a) * Math.cos(tip), -Math.sin(tip), Math.sin(a) * Math.cos(tip));
    m.position.set(x, y, z).addScaledVector(look, -0.035);
    m.lookAt(look.add(m.position));
    m.updateMatrix(); m.matrixAutoUpdate = false;
    m.onBeforeRender = (r) => { uCurved.value = r.getRenderTarget() ? 1 : 0; };
    dome.add(m);
  }
  const css = (n: string) => getComputedStyle(document.documentElement).getPropertyValue(n).trim(), face = css('--face') || 'sans-serif';
  let wrote = '';

  /* ---- moods */
  let calm = prefersReducedMotion(), state: Mood = { count: false, late: false, over: false, winner: null };
  let rig = 1, warm = 0, beat = 0, beatWho: Side = 'red', sweep = 9, fill = 0, wave = 0;
  const level = { rig: 1, warm: 0 }, mix = new THREE.Color();

  /* ---- the workshop */
  let shop: { root: THREE.Object3D; light: THREE.Texture } | null = null, asked = false;
  async function buildShop(): Promise<void> {
    asked = true;
    const [bay, own] = await Promise.all([model('bay'), loadAround('bay', renderer)]), root = new THREE.Group(), e = { value: own.sharp as THREE.Texture };
    const still: Levels = { uRig: { value: RIG.clone().multiplyScalar(1.9) }, uSky: { value: new THREE.Color(1.5, 1.4, 2) }, uSun: { value: new THREE.Color(1.8, 1, 0.6) }, uLine: { value: LINE }, uTeamRed: { value: TEAM.red }, uTeamBlue: { value: TEAM.blue }, uAmber: { value: new THREE.Color(1, 0.6, 0.3) }, uSweep: { value: new THREE.Vector4() } };
    for (const part of gather(bay.scene).values()) for (const shape of [part.all, part.floor]) {
      if (!shape) continue;
      const look = metal(skins, still, e, { LIT: '', OWN: '' }, { uTurn: { value: part.at } }), m = new THREE.Mesh(shape, look);
      m.applyMatrix4(part.at); m.frustumCulled = false;
      root.add(m);
    }
    root.visible = false;
    group.add(root);
    shop = { root, light: own.light };
  }

  const eyeBelow = new THREE.PerspectiveCamera(), size = new THREE.Vector2(), q = new THREE.Vector4(), plane = new THREE.Plane(), clip = new THREE.Vector4();
  eyeBelow.layers.set(MIRRORED);
  const up = new THREE.Vector3(), ahead = new THREE.Vector3();

  return {
    group, space, light: env.light, level, kit: { skins, lights, env: uEnv },
    mood(m) {
      if (state.count && !m.count) sweep = 0;
      if (!state.over && m.over) wave = 0;
      state = m;
    },
    pulse(who) { beat = 1; beatWho = who; },
    calm(on) { calm = on || prefersReducedMotion(); space.calm(calm); },
    board(s) {
      const key = Object.values(s).join('|');
      if (key === wrote) return;
      wrote = key;
      g.fillStyle = css('--night') || 'rgb(16 18 28)'; g.fillRect(0, 0, W, H);
      g.textAlign = 'center'; g.textBaseline = 'middle';
      for (const [who, x] of [['red', 0], ['blue', W / 2]] as const) {
        g.fillStyle = css(`--alliance-${who}`); g.fillRect(x + (who === 'red' ? W * 0.02 : W * 0.005), H * 0.36, W * 0.475, H * 0.5);
        g.fillStyle = 'rgb(255 255 255)'; g.font = `800 ${H * 0.42}px ${face}`; g.fillText(String(s[who]), x + (who === 'red' ? W * 0.2575 : W * 0.2425), H * 0.625);
      }
      g.font = `750 ${H * 0.27}px ${face}`; g.fillText(s.clock || s.title, W / 2, H * 0.185);
      g.font = `600 ${H * 0.085}px ${face}`; if (s.clock) g.fillText(s.title, W / 2, H * 0.935);
      shown.needsUpdate = true;
    },
    tick(dt, time, eye, forward) {
      const quick = calm ? 1.2 : 3.5;
      rig = ease(rig, state.count ? (calm ? 0.85 : 0.42) : state.over ? 0.8 : 1, dt, state.count ? quick : 6);
      warm = ease(warm, state.late && !state.over ? 1 : 0, dt, 0.9);
      fill = ease(fill, state.over && state.winner ? 1 : 0, dt, 1.4);
      wave = state.over ? Math.min(1.4, wave + dt * (calm ? 9 : 0.55)) : 0;
      beat = Math.max(0, beat - dt / 2.1);
      sweep += dt / 1.5;
      const swing = calm || sweep > 1 ? 0 : Math.sin(sweep * Math.PI);
      // Three soft beats in the color of the side whose HIVE tipped. None of it with less motion.
      const thump = calm || beat <= 0 ? 0 : Math.min(1, beat * 2.2) * (0.35 + 0.65 * Math.sin((1 - beat) * Math.PI * 5.5) ** 2);
      const line = lights.uLine.value.copy(LINE).lerp(WARM, warm * 0.85);
      if (thump > 0) line.lerp(mix.copy(TEAM[beatWho]), Math.min(1, thump * 1.6)).multiplyScalar(1 + thump * 1.2);
      if (fill > 0.01) line.lerp(mix.copy(TEAM[state.winner ?? 'red']).multiplyScalar(1.5), fill);
      line.multiplyScalar(state.count ? 0.75 : 1);
      lights.uRig.value.copy(RIG).lerp(RIG_WARM, warm * 0.55).multiplyScalar(rig * (1 + swing * 0.35));
      lights.uTeamRed.value.copy(TEAM.red).multiplyScalar(1 + (beatWho === 'red' ? thump * 1.4 : 0) + (state.winner === 'red' ? fill : -fill * 0.6));
      lights.uTeamBlue.value.copy(TEAM.blue).multiplyScalar(1 + (beatWho === 'blue' ? thump * 1.4 : 0) + (state.winner === 'blue' ? fill : -fill * 0.6));
      lights.uSweep.value.set(sweep * 1.6, swing, 0, 0);
      uFill.value.copy(state.winner === 'blue' ? paintBlue : paintRed).multiplyScalar(fill * 0.34);
      if (state.winner === null) uFill.value.setScalar(0);
      // A TIP lights the foot of the dome too.
      if (thump > 0 && !state.over) uFill.value.copy(beatWho === 'blue' ? paintBlue : paintRed).multiplyScalar(thump * 0.3);
      uWave.value = state.over ? wave : 1.4;
      level.rig = rig * (1 + swing * 0.12); level.warm = warm;
      space.tick(dt, time, eye, forward);
    },
    mirror(gl, scene, camera, before, after) {
      uMirrorOn.value = 0;
      if (!mirrorTo || !camera || !dome.visible) return;
      const y = D.floor;
      if (camera.position.y < y + 0.02) return;
      gl.getDrawingBufferSize(size);
      const w = Math.min(960, Math.round(size.x * 0.38)), h = Math.round((w * size.y) / size.x);
      if (mirrorTo.width !== w || mirrorTo.height !== h) mirrorTo.setSize(w, h);
      // The same camera, as far under the floor as it is over it.
      camera.getWorldDirection(ahead); up.set(0, 1, 0).applyQuaternion(camera.quaternion);
      eyeBelow.position.set(camera.position.x, 2 * y - camera.position.y, camera.position.z);
      eyeBelow.up.set(up.x, -up.y, up.z);
      eyeBelow.lookAt(eyeBelow.position.x + ahead.x, eyeBelow.position.y - ahead.y, eyeBelow.position.z + ahead.z);
      eyeBelow.updateMatrixWorld();
      eyeBelow.projectionMatrix.copy(camera.projectionMatrix);
      uMirrorAt.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(eyeBelow.projectionMatrix).multiply(eyeBelow.matrixWorldInverse);
      // Nothing under the floor may show in it.
      plane.set(up.set(0, 1, 0), -y).applyMatrix4(eyeBelow.matrixWorldInverse);
      clip.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
      const p = eyeBelow.projectionMatrix.elements;
      q.set((Math.sign(clip.x) + p[8]!) / p[0]!, (Math.sign(clip.y) + p[9]!) / p[5]!, -1, (1 + p[10]!) / p[14]!);
      clip.multiplyScalar(2 / clip.dot(q));
      p[2] = clip.x; p[6] = clip.y; p[10] = clip.z + 1; p[14] = clip.w;
      const was = gl.getRenderTarget(), again = gl.shadowMap.autoUpdate;
      gl.shadowMap.autoUpdate = false;
      before();
      gl.setRenderTarget(mirrorTo);
      gl.clear();
      gl.render(scene, eyeBelow);
      after();
      gl.setRenderTarget(was);
      gl.shadowMap.autoUpdate = again;
      uMirrorOn.value = 1;
    },
    bay(at) {
      if (at && !asked) buildShop().catch(() => { asked = false; });
      const on = !!at && !!shop;
      // The workshop has a window of its own, so space stays.
      dome.visible = !on;
      if (shop) shop.root.visible = on;
      if (!on) return null;
      const { root } = shop!;
      root.position.set(at!.x, 0, at!.z); root.rotation.y = at!.heading;
      return shop!.light;
    },
    destroy() { mirrorTo?.dispose(); env.sharp.dispose(); env.light.dispose(); space.destroy(); },
  };
}
