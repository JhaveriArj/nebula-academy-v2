import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { weather, type Surface } from '../weather';
export { clamp, ramp, drive } from './ease';

/* The parts the places on the home run are built from. Everything here is made from plain shapes when the
   page needs it, so a place costs no download. Shapes that share a paint are joined, so it is cheap to draw. */

export type At = [number, number, number];
export type Paint = 'hull' | 'panel' | 'dark' | 'steel' | 'orange' | 'violet' | 'cable' | 'red' | 'yellow' | 'white' | 'teal' | 'tealdark' | 'tealslat';

export interface Paints { get(name: Paint): THREE.MeshStandardMaterial; glow(color: number, strength?: number): THREE.MeshBasicMaterial; glass: THREE.Material }

export function makePaints(worn: THREE.Texture): Paints {
  const made = new Map<string, THREE.Material>();
  const looks: Record<Paint, [color: number, rough: number, metal: number]> = {
    hull: [0x39435a, 0.52, 0.55], panel: [0x59647d, 0.5, 0.4], dark: [0x171c29, 0.5, 0.6], steel: [0xa4aebc, 0.32, 0.95],
    orange: [0xf0692c, 0.45, 0.15], violet: [0x5b43b8, 0.45, 0.25], cable: [0x0d1018, 0.6, 0], red: [0xc9343f, 0.5, 0.1], yellow: [0xe9b02c, 0.5, 0.1], white: [0xd4dae3, 0.42, 0.15],
    teal: [0x6fa3b4, 0.6, 0.12], tealdark: [0x31596b, 0.5, 0.3], tealslat: [0x5b8fa2, 0.55, 0.2],
  };
  const surface: Surface = { map: worn, size: 1.1, bump: 0.2, tone: 0.34, rough: 0.4 };
  return {
    get(name) {
      let m = made.get(name) as THREE.MeshStandardMaterial | undefined;
      if (!m) {
        const [color, roughness, metalness] = looks[name];
        m = new THREE.MeshStandardMaterial({ color, roughness, metalness });
        if (name !== 'cable') weather(m, surface, false, true);
        made.set(name, m);
      }
      return m;
    },
    glow(color, strength = 2.2) {
      const key = `${color}/${strength}`;
      let m = made.get(key) as THREE.MeshBasicMaterial | undefined;
      if (!m) made.set(key, (m = new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(strength) })));
      return m;
    },
    glass: new THREE.MeshPhysicalMaterial({ color: 0xbfd8ff, transparent: true, opacity: 0.08, roughness: 0.05, metalness: 0, depthWrite: false, envMapIntensity: 1.6, side: THREE.DoubleSide }),
  };
}

/** Collects shapes, then joins the ones that share a paint. */
export class Kit {
  private parts = new Map<THREE.Material, THREE.BufferGeometry[]>();
  constructor(private paints: Paints) {}
  private put(paint: Paint | THREE.Material, g: THREE.BufferGeometry, at: At, turn: At = [0, 0, 0]): this {
    const m = typeof paint === 'string' ? this.paints.get(paint) : paint;
    const flat = g.index ? g.toNonIndexed() : g;
    flat.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(...at), new THREE.Quaternion().setFromEuler(new THREE.Euler(...turn)), new THREE.Vector3(1, 1, 1)));
    for (const name of Object.keys(flat.attributes)) if (!['position', 'normal', 'uv'].includes(name)) flat.deleteAttribute(name);
    this.parts.set(m, [...(this.parts.get(m) ?? []), flat]);
    return this;
  }
  /** A box with softened edges, which is what catches the light. */
  box(paint: Paint | THREE.Material, size: At, at: At, turn?: At, soft = 0.012): this {
    const least = Math.min(...size);
    return this.put(paint, least > 0.03 ? new RoundedBoxGeometry(...size, 2, Math.min(soft, least * 0.3)) : new THREE.BoxGeometry(...size), at, turn);
  }
  tube(paint: Paint | THREE.Material, radius: number, long: number, at: At, turn?: At, sides = 20, end = radius): this { return this.put(paint, new THREE.CylinderGeometry(end, radius, long, sides), at, turn); }
  ring(paint: Paint | THREE.Material, radius: number, thick: number, at: At, turn?: At, arc = Math.PI * 2): this { return this.put(paint, new THREE.TorusGeometry(radius, thick, radius < 0.05 ? 5 : 10, radius < 0.05 ? 14 : radius < 0.2 ? 28 : 56, arc), at, turn); }
  /** A cable or pipe through some points. */
  line(paint: Paint | THREE.Material, radius: number, points: At[], sag = true): this {
    const v = points.map((p) => new THREE.Vector3(...p));
    const curve = sag ? new THREE.CatmullRomCurve3(v, false, 'catmullrom', 0.5) : new THREE.CatmullRomCurve3(v, false, 'catmullrom', 0.02);
    return this.put(paint, new THREE.TubeGeometry(curve, points.length * (sag ? 8 : 14), radius, 8), [0, 0, 0]);
  }
  shape(paint: Paint | THREE.Material, g: THREE.BufferGeometry, at: At = [0, 0, 0], turn?: At): this { return this.put(paint, g, at, turn); }
  done(cast = true): THREE.Group {
    const group = new THREE.Group();
    for (const [m, list] of this.parts) {
      const joined = mergeGeometries(list)!;
      for (const g of list) g.dispose();
      const mesh = new THREE.Mesh(joined, m);
      const lit = m instanceof THREE.MeshStandardMaterial && !m.transparent;
      mesh.castShadow = lit && cast;
      mesh.receiveShadow = lit;
      group.add(mesh);
    }
    this.parts.clear();
    return group;
  }
}

/* ---------------------------------------------------------------- polished floor */

/** A bar of light, and how bright it is right now. The floor mirrors these. */
export interface Bar { a: THREE.Vector3; b: THREE.Vector3; color: THREE.Color; wide: number; on: number }
export const bar = (a: At, b: At, color: number, wide = 0.05, on = 1): Bar => ({ a: new THREE.Vector3(...a), b: new THREE.Vector3(...b), color: new THREE.Color(color), wide, on });

/**
 * A polished floor that mirrors bars of light, softer the further away they are. Drawing the whole room
 * twice for a real mirror would cost too much, and the lights are the part of a reflection people see.
 */
export function gloss(material: THREE.MeshStandardMaterial, bars: Bar[], strength = 1): () => void {
  const n = bars.length;
  const uniforms = {
    barA: { value: bars.map((b) => b.a) }, barB: { value: bars.map((b) => b.b) },
    barC: { value: bars.map(() => new THREE.Vector3()) }, barW: { value: bars.map((b) => b.wide) },
  };
  const earlier = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    earlier.call(material, shader, renderer);
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vFloorAt;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvFloorAt = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vFloorAt; uniform vec3 barA[${n}]; uniform vec3 barB[${n}]; uniform vec3 barC[${n}]; uniform float barW[${n}];`)
      .replace('#include <opaque_fragment>', /* glsl */ `
        vec3 fUp = normalize((vec4(normal, 0.0) * viewMatrix).xyz);
        vec3 fIn = normalize(vFloorAt - cameraPosition);
        vec3 fD = reflect(fIn, normalize(mix(vec3(0.0, 1.0, 0.0), fUp, 0.35)));
        float fEdge = 0.10 + 0.90 * pow(1.0 - max(0.0, -fIn.y), 3.0);
        vec3 fSum = vec3(0.0);
        for (int i = 0; i < ${n}; i++) {
          vec3 e = barB[i] - barA[i], w = vFloorAt - barA[i];
          float ee = dot(e, e), de = dot(fD, e), dw = dot(fD, w), ew = dot(e, w);
          float s = clamp((ew - de * dw) / max(ee - de * de, 1e-4), 0.0, 1.0);
          float t = max(0.0, s * de - dw);
          float off = length(w + fD * t - e * s);
          float wide = barW[i] + t * (0.045 + 0.16 * roughnessFactor);
          fSum += barC[i] * exp(-off * off / (wide * wide)) * (barW[i] / wide);
        }
        outgoingLight += fSum * fEdge * ${strength.toFixed(2)};
        #include <opaque_fragment>`);
  };
  material.customProgramCacheKey = () => `gloss-${n}-${strength}`;
  const update = () => bars.forEach((b, i) => uniforms.barC.value[i]!.set(b.color.r, b.color.g, b.color.b).multiplyScalar(b.on));
  update();
  return update;
}

/* ---------------------------------------------------------------- light, dust and sparks */

/** The same scatter every time, so the loading picture and the live scene agree speck for speck. */
function dice(): () => number { let seed = 77; return () => (seed = (seed * 16807) % 2147483647) / 2147483647; }

const PUFF = 'float d = length(gl_PointCoord - 0.5) * 2.0; float k = pow(max(0.0, 1.0 - d), 2.0);';

/** A cone of light in dusty air. */
export function beam(color: number, radius: number, long: number, power = 0.2): THREE.Mesh<THREE.ConeGeometry, THREE.ShaderMaterial> {
  const g = new THREE.ConeGeometry(radius, long, 32, 1, true);
  g.translate(0, -long / 2, 0);
  return new THREE.Mesh(g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    uniforms: { uColor: { value: new THREE.Color(color) }, uPower: { value: power } },
    vertexShader: 'varying float vY; varying vec3 vN; varying vec3 vV; void main() { vY = uv.y; vec4 p = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-p.xyz); gl_Position = projectionMatrix * p; }',
    fragmentShader: 'uniform vec3 uColor; uniform float uPower; varying float vY; varying vec3 vN; varying vec3 vV; void main() { gl_FragColor = vec4(uColor * pow(abs(dot(vN, vV)), 2.5) * vY * uPower, 1.0); }',
  }));
}

/** Specks that hang in the air round the camera wherever it goes. */
export function motes(count: number, dots: number): { points: THREE.Points; tick(t: number, camera: THREE.Vector3, color: THREE.Color): void } {
  const at = new Float32Array(count * 3), look = new Float32Array(count), next = dice();
  for (let i = 0; i < count; i++) { at.set([next() * 7, next() * 4, next() * 7], i * 3); look[i] = next(); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(at, 3));
  g.setAttribute('look', new THREE.BufferAttribute(look, 1));
  const uniforms = { uT: { value: 0 }, uEye: { value: new THREE.Vector3() }, uColor: { value: new THREE.Color() }, uSize: { value: 15 * dots } };
  const points = new THREE.Points(g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms,
    vertexShader: `attribute float look; uniform float uT, uSize; uniform vec3 uEye; varying float vA;
      void main() { vec3 room = vec3(7.0, 4.0, 7.0); vec3 p = position + vec3(uT * 0.05 + sin(uT * 0.3 + look * 40.0) * 0.12, uT * (0.02 + look * 0.03), cos(uT * 0.23 + look * 60.0) * 0.14);
        p = mod(p - uEye + room * 0.5, room) - room * 0.5 + uEye; vec4 v = viewMatrix * vec4(p, 1.0); float far = -v.z;
        vA = smoothstep(0.25, 0.9, far) * smoothstep(3.6, 2.0, far) * (0.25 + 0.75 * look) * (0.6 + 0.4 * sin(uT * 0.8 + look * 90.0)); gl_PointSize = min(uSize * (0.4 + look) / far, 26.0); gl_Position = projectionMatrix * v; }`,
    fragmentShader: `uniform vec3 uColor; varying float vA; void main() { ${PUFF} gl_FragColor = vec4(uColor * k * vA, 1.0); }`,
  }));
  points.frustumCulled = false;
  return { points, tick(t, camera, color) { uniforms.uT.value = t; uniforms.uEye.value.copy(camera); uniforms.uColor.value.copy(color); } };
}

/** A fountain of hot specks, or of dust. Each one flies on its own clock, so nothing is kept between frames. */
export function spray(count: number, dots: number, { color = 0xffa24d, speed = 1.6, fall = 3.4, life = 0.7, size = 5, up = 0.8, soft = false } = {}): { points: THREE.Points; from: THREE.Vector3; push: THREE.Vector3; tick(t: number, power: number): void } {
  const seeds = new Float32Array(count * 4), next = dice();
  for (let i = 0; i < seeds.length; i++) seeds[i] = next();
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
  g.setAttribute('seed', new THREE.BufferAttribute(seeds, 4));
  const uniforms = { uT: { value: 0 }, uPower: { value: 0 }, uFrom: { value: new THREE.Vector3() }, uPush: { value: new THREE.Vector3() }, uColor: { value: new THREE.Color(color) } };
  const points = new THREE.Points(g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: soft ? THREE.NormalBlending : THREE.AdditiveBlending, uniforms,
    vertexShader: `attribute vec4 seed; uniform float uT, uPower; uniform vec3 uFrom, uPush; varying float vA;
      void main() { float clock = uT / ${life.toFixed(2)} + seed.w; float a = fract(clock); float round = floor(clock); float t = a * ${life.toFixed(2)};
        float h = fract(sin(round * 12.7 + seed.x * 91.0) * 4375.5);
        float turn = (seed.x + h) * 6.2831; float lift = seed.y; vec3 go = vec3(cos(turn) * (1.0 - lift * 0.6), lift * ${up.toFixed(2)} + 0.1, sin(turn) * (1.0 - lift * 0.6)) * ${speed.toFixed(2)} * (0.35 + 0.65 * seed.z) + uPush;
        vec3 p = uFrom + go * t - vec3(0.0, ${(fall / 2).toFixed(2)} * t * t, 0.0); p.y = max(p.y, ${soft ? '-9.0' : '0.01'});
        vA = step(seed.z, uPower) * (1.0 - a) * ${soft ? 'smoothstep(0.0, 0.15, a)' : '1.0'}; vec4 v = viewMatrix * vec4(p, 1.0);
        gl_PointSize = vA > 0.0 ? ${(size * dots).toFixed(1)} * (${soft ? '0.5 + 2.4 * a' : '1.0 - 0.5 * a'}) / max(0.2, -v.z) : 0.0; gl_Position = projectionMatrix * v; }`,
    fragmentShader: `uniform vec3 uColor; varying float vA; void main() { ${PUFF} gl_FragColor = ${soft ? 'vec4(uColor, k * vA * 0.32)' : 'vec4(uColor * (k * 3.0 + step(0.5, k) * 2.0) * vA, 1.0)'}; }`,
  }));
  points.frustumCulled = false;
  return { points, from: uniforms.uFrom.value, push: uniforms.uPush.value, tick(t, power) { uniforms.uT.value = t; uniforms.uPower.value = power; points.visible = power > 0.001; } };
}

/** One puff of dust, thrown out flat from under a pair of feet. `ago` is the seconds since it started. */
export function puff(count: number, dots: number): { points: THREE.Points; tick(from: THREE.Vector3, ago: number, power: number): void } {
  const seeds = new Float32Array(count * 4), next = dice();
  for (let i = 0; i < seeds.length; i++) seeds[i] = next();
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
  g.setAttribute('seed', new THREE.BufferAttribute(seeds, 4));
  const uniforms = { uAgo: { value: 9 }, uPower: { value: 1 }, uFrom: { value: new THREE.Vector3() } };
  const points = new THREE.Points(g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms,
    vertexShader: `attribute vec4 seed; uniform float uAgo, uPower; uniform vec3 uFrom; varying float vA;
      void main() { float life = 0.45 + 0.4 * seed.w, a = clamp(uAgo / life, 0.0, 1.0), turn = seed.x * 6.2831, out_ = 1.0 - exp(-uAgo * 7.0);
        vec3 p = uFrom + vec3(cos(turn), 0.0, sin(turn)) * (0.045 + (0.08 + 0.14 * seed.z) * out_ * uPower); p.y += 0.008 + 0.05 * seed.y * out_ * uPower;
        vA = smoothstep(0.0, 0.05, uAgo) * (1.0 - a) * uPower; vec4 v = viewMatrix * vec4(p, 1.0);
        gl_PointSize = a < 1.0 ? ${(40 * dots).toFixed(1)} * (0.45 + 1.5 * out_) * (0.6 + 0.6 * seed.y) / max(0.3, -v.z) : 0.0; gl_Position = projectionMatrix * v; }`,
    fragmentShader: `varying float vA; void main() { ${PUFF} gl_FragColor = vec4(vec3(0.86, 0.78, 0.88), k * vA * 0.6); }`,
  }));
  points.frustumCulled = false;
  return { points, tick(from, ago, power) { points.visible = ago < 0.9; uniforms.uFrom.value.copy(from); uniforms.uAgo.value = ago; uniforms.uPower.value = power; } };
}

/* ---------------------------------------------------------------- pictures */

/** A picture drawn with the 2D canvas, for screens and floor paint. */
export function drawing(w: number, h: number, paint: (g: CanvasRenderingContext2D) => void): { map: THREE.CanvasTexture; again(paint: (g: CanvasRenderingContext2D) => void): void } {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d')!;
  paint(g);
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  return { map, again(next) { next(g); map.needsUpdate = true; } };
}
export const css = (name: string): string => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

/* ---------------------------------------------------------------- a working arm */

/** A factory arm with a base, two links and a tool, that swings on its own. */
export function workArm(paints: Paints, paint: Paint = 'orange', size = 1): { group: THREE.Group; tip: THREE.Object3D; pose(turn: number, shoulder: number, elbow: number, wrist: number): void } {
  const group = new THREE.Group();
  const waist = new THREE.Group(), upper = new THREE.Group(), fore = new THREE.Group(), hand = new THREE.Group(), tip = new THREE.Object3D();
  group.add(new Kit(paints).tube('dark', 0.24, 0.08, [0, 0.04, 0]).tube('hull', 0.19, 0.16, [0, 0.14, 0]).done());
  waist.add(new Kit(paints).tube(paint, 0.17, 0.2, [0, 0.3, 0]).box(paint, [0.2, 0.26, 0.3], [0, 0.46, 0], undefined, 0.04).tube('dark', 0.12, 0.34, [0, 0.52, 0], [0, 0, Math.PI / 2]).done());
  upper.position.y = 0.52;
  upper.add(new Kit(paints).box(paint, [0.15, 0.78, 0.17], [0, 0.4, 0], undefined, 0.05).box('dark', [0.17, 0.3, 0.06], [0, 0.4, 0.075]).tube('dark', 0.1, 0.26, [0, 0.82, 0], [0, 0, Math.PI / 2]).line('cable', 0.018, [[0.1, 0, -0.06], [0.13, 0.3, -0.13], [0.12, 0.6, -0.12], [0.09, 0.85, -0.05]]).done());
  fore.position.y = 0.82;
  fore.add(new Kit(paints).box(paint, [0.12, 0.56, 0.13], [0, 0.3, 0], undefined, 0.04).tube('steel', 0.045, 0.2, [0, 0.66, 0]).line('cable', 0.013, [[-0.08, 0, -0.04], [-0.1, 0.25, -0.11], [-0.05, 0.55, -0.07]]).done());
  hand.position.y = 0.74;
  hand.add(new Kit(paints).tube('dark', 0.06, 0.09, [0, 0.03, 0]).tube('steel', 0.028, 0.16, [0, 0.14, 0], undefined, 12, 0.008).done());
  tip.position.y = 0.23;
  hand.add(tip); fore.add(hand); upper.add(fore); waist.add(upper); group.add(waist);
  group.scale.setScalar(size);
  return { group, tip, pose(turn, shoulder, elbow, wrist) { waist.rotation.y = turn; upper.rotation.x = shoulder; fore.rotation.x = elbow; hand.rotation.x = wrist; } };
}
