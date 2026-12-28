import * as THREE from 'three';
import DATA from '../../../content/arena/station.json';
import { prefersReducedMotion } from '../dom';
import { loadPicture } from '../three/materials';

/* What is outside the dome. The nebula is one big picture, so far away that it never shifts. Stars are drawn as
   dots, so they stay sharp on any screen. The planet is a cut-out a long way off, and the rocks, the ship and the
   comet are real things in between, so when the camera moves they all slide past each other as they should. */

export interface Space {
  group: THREE.Group;
  /** Rocks and a ship, once they have loaded: a look for them, and their shapes. */
  fill(rocks: readonly THREE.BufferGeometry[], ship: THREE.BufferGeometry, shipAt: THREE.Matrix4, rock: THREE.ShaderMaterial, metal: THREE.ShaderMaterial): void;
  /** `ahead` is the way the camera looks. */
  tick(dt: number, time: number, eye: THREE.Vector3, ahead: THREE.Vector3): void;
  calm(on: boolean): void;
  destroy(): void;
}
const S = DATA.space, V = (a: readonly number[]) => new THREE.Vector3(...(a as [number, number, number])).normalize();
/** How bright space is next to the field. */
const GAIN = 0.7;
const PLANET_FAR = 320;
export const planetWay = V(S.planet), sunWay = V(S.sun);

const lookup = /* glsl */ `
  uniform sampler2D uSky;
  vec3 space(vec3 d, float blur) { vec3 c = textureLod(uSky, vec2(atan(d.x, -d.z) / 6.2831853 + 0.5, asin(clamp(d.y, -1.0, 1.0)) / 3.1415927 + 0.5), blur).rgb; return c * c * ${S.white.toFixed(1)}; }`;
const finish = '\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n';

/** The same numbers every time, so the sky is always the same sky. */
function numbers(seed: number): () => number { let a = seed; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

export async function makeSpace(renderer: THREE.WebGLRenderer, light: boolean): Promise<Space> {
  const big = !light && innerWidth >= 900 && renderer.capabilities.maxTextureSize >= 8192;
  const [sky, planet] = await Promise.all([loadPicture('space-small'), loadPicture('planet', true, light ? 1024 : 0)]);
  sky.wrapS = THREE.RepeatWrapping;
  let gone = false;
  for (const t of [sky, planet]) { t.colorSpace = THREE.NoColorSpace; t.anisotropy = 4; }
  const group = new THREE.Group(), uSky = { value: sky }, uGain = { value: GAIN };

  const ball = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, uniforms: { uSky, uGain },
    vertexShader: 'varying vec3 vD; void main() { vD = position; vec4 p = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.0); gl_Position = p.xyww; gl_Position.z *= 0.999999; }',
    fragmentShader: /* glsl */ `
      uniform sampler2D uSky; uniform float uGain; varying vec3 vD;
      void main() {
        vec3 d = normalize(vD); float u = atan(d.x, -d.z) / 6.2831853 + 0.5, w = fract(u + 0.5) - 0.5;
        // The two ends of the picture meet, so the step there is measured the short way round.
        vec3 c = texture2D(uSky, vec2(fwidth(u) < fwidth(w) + 1e-5 ? u : w, asin(clamp(d.y, -1.0, 1.0)) / 3.1415927 + 0.5)).rgb;
        gl_FragColor = vec4(c * c * ${S.white.toFixed(1)} * uGain, 1.0);
        ${finish}
      }`,
  }));
  // After the station, so what the station hides is never drawn.
  ball.renderOrder = 3; ball.frustumCulled = false;
  group.add(ball);

  /* ---- stars. Most are faint. Thick cloud hides them. */
  const roll = numbers(7), COUNT = light ? 2200 : 5200, at = new Float32Array(COUNT * 3), look = new Float32Array(COUNT * 4), p = new THREE.Vector3();
  for (let i = 0; i < COUNT; i++) {
    const y = roll() * 2 - 1, a = roll() * Math.PI * 2, r = Math.sqrt(1 - y * y);
    p.set(r * Math.cos(a), y, r * Math.sin(a)).toArray(at, i * 3);
    const bright = Math.min(5, 0.42 * Math.pow(1 - roll(), -0.72)), tint = roll(), c = tint < 0.22 ? [1, 0.72, 0.5] : tint < 0.5 ? [1, 0.95, 0.88] : [0.72, 0.84, 1];
    look.set([c[0]! * bright, c[1]! * bright, c[2]! * bright, Math.min(2.6, 0.85 + bright * 0.55)], i * 4);
  }
  const dots = new THREE.BufferGeometry();
  dots.setAttribute('position', new THREE.BufferAttribute(at, 3));
  dots.setAttribute('look', new THREE.BufferAttribute(look, 4));
  const uDot = { value: 1 };
  const stars = new THREE.Points(dots, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uSky, uDot, uGain },
    vertexShader: `${lookup} attribute vec4 look; uniform float uDot; varying vec3 vC; void main() {
      vec3 cloud = space(position, 3.0); vC = look.rgb * exp(-dot(cloud, vec3(0.9)) * 1.6);
      vec4 p = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.0); gl_Position = p.xyww; gl_Position.z *= 0.99999; gl_PointSize = look.a * uDot; }`,
    fragmentShader: `uniform float uGain; varying vec3 vC; void main() { float d = length(gl_PointCoord - 0.5) * 2.0; gl_FragColor = vec4(vC * uGain * 1.6 * smoothstep(1.0, 0.1, d), 1.0); ${finish} }`,
  }));
  stars.renderOrder = -12; stars.frustumCulled = false;
  group.add(stars);

  /* ---- the planet and its rings */
  const wide = PLANET_FAR * Math.tan((S.planetWide * Math.PI) / 180) * 2 * 2.42;
  const world = new THREE.Mesh(new THREE.PlaneGeometry(wide, wide), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, uniforms: { uMap: { value: planet }, uGain },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform sampler2D uMap; uniform float uGain; varying vec2 vUv; void main() { vec4 c = texture2D(uMap, vUv); gl_FragColor = vec4(c.rgb * c.rgb * ${S.white.toFixed(1)} * uGain * 0.92, c.a); ${finish} }`,
  }));
  world.position.copy(planetWay).multiplyScalar(PLANET_FAR);
  world.lookAt(0, 0, 0);
  world.renderOrder = -11;
  group.add(world);

  /* ---- a comet: a small bright head, and two tails that thin out */
  const comet = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { uShow: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: /* glsl */ `
      uniform float uShow; varying vec2 vUv;
      void main() {
        float x = vUv.x, y = (vUv.y - 0.5) * 2.0, back = 1.0 - x;
        float gas = exp(-abs(y + back * 0.10) / (0.012 + back * 0.05)) * pow(max(0.0, x), 1.6) * smoothstep(1.0, 0.965, x);
        float dust = exp(-pow((y - back * back * 0.55) / (0.03 + back * 0.22), 2.0)) * pow(max(0.0, x), 2.6) * smoothstep(1.0, 0.95, x);
        float head = exp(-length(vec2((x - 0.965) * 16.0, y * 2.6)) * 9.0);
        gl_FragColor = vec4((vec3(0.35, 0.62, 1.0) * gas * 0.9 + vec3(1.0, 0.78, 0.55) * dust * 0.55 + vec3(0.9, 0.97, 1.0) * head * 5.0) * uShow, 1.0);
        ${finish}
      }`,
  }));
  comet.scale.set(120, 26, 1); comet.visible = false; comet.renderOrder = -10;
  group.add(comet);

  /* ---- rocks and the ship, which come later */
  let rocks: { mesh: THREE.InstancedMesh; list: { r: number; a: number; y: number; bob: number; size: THREE.Vector3; turn: THREE.Quaternion; axis: THREE.Vector3; spin: number; go: number }[] }[] = [], ship: THREE.Group | null = null;
  let calm = prefersReducedMotion(), wait = 14, turn = 0, act: { what: 'comet' | 'ship'; t: number; from: THREE.Vector3; to: THREE.Vector3; time: number } | null = null;
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), dir = new THREE.Vector3(), side = new THREE.Vector3(), up = new THREE.Vector3(), face = new THREE.Vector3();
  /** Rocks go slowly round the station in a wide, thin belt. */
  function place(time: number): void {
    for (const { mesh, list } of rocks) {
      list.forEach((o, i) => {
        const a = o.a + time * o.go;
        q.setFromAxisAngle(o.axis, time * o.spin).multiply(o.turn);
        mesh.setMatrixAt(i, m.compose(p.set(Math.cos(a) * o.r, o.y + Math.sin(a * 2 + o.bob) * 5, Math.sin(a) * o.r), q, o.size));
      });
      mesh.instanceMatrix.needsUpdate = true;
    }
  }

  return {
    group,
    fill(shapes, body, bodyAt, rock, metal) {
      // The sky opens with the smaller picture. The sharp one is the same picture at twice the size, and takes its place now.
      if (big) loadPicture('space').then((t) => {
        if (gone) { t.dispose(); return; }
        t.wrapS = THREE.RepeatWrapping; t.colorSpace = THREE.NoColorSpace; t.anisotropy = 4;
        uSky.value.dispose(); uSky.value = t;
      }).catch(() => undefined);
      const next = numbers(21), many = light ? 14 : 26;
      rocks = shapes.map((g) => {
        const list = Array.from({ length: many }, (_, i) => {
          const near = i < 2, r = near ? 60 + next() * 26 : 95 + next() * 160, size = near ? 0.5 + next() * 1.1 : 0.4 + next() ** 4 * 5;
          return { r, a: next() * Math.PI * 2, y: 14 + (next() - 0.5) * (near ? 26 : 34) + r * 0.05, bob: next() * 6, size: new THREE.Vector3(size, size * (0.7 + next() * 0.4), size), turn: new THREE.Quaternion().setFromEuler(new THREE.Euler(next() * 6, next() * 6, next() * 6)), axis: new THREE.Vector3(next() - 0.5, next() - 0.5, next() - 0.5).normalize(), spin: 0.02 + next() * 0.07, go: 0.0016 + 0.12 / r / 1.6 };
        });
        const mesh = new THREE.InstancedMesh(g, rock, many);
        mesh.frustumCulled = false; mesh.renderOrder = 2;
        group.add(mesh);
        return { mesh, list };
      });
      place(0);
      const hull = new THREE.Mesh(body, metal);
      hull.applyMatrix4(bodyAt); hull.renderOrder = 2;
      ship = new THREE.Group().add(hull);
      ship.visible = false;
      group.add(ship);
    },
    calm(on) { calm = on; },
    tick(dt, time, eye, ahead) {
      ball.position.copy(eye);
      uDot.value = Math.max(1, renderer.getDrawingBufferSize(new THREE.Vector2()).y / 720);
      if (calm) { comet.visible = false; if (ship) ship.visible = false; act = null; return; }
      place(time % 100000);
      if (!act) {
        wait -= dt;
        if (wait > 0) return;
        // By turns: a comet high in the sky, or a freighter going by.
        const what = turn++ % 2 && ship ? 'ship' : 'comet', left = turn % 4 < 2 ? 1 : -1;
        // It crosses the part of the sky the player is looking at, low enough to be seen over the wall.
        const flat = Math.atan2(ahead.x, -ahead.z), way = (deg: number, far: number, y: number) => new THREE.Vector3(Math.sin(flat + (deg * Math.PI) / 180) * far, y, -Math.cos(flat + (deg * Math.PI) / 180) * far);
        act = what === 'comet'
          ? { what, t: 0, time: 15, from: way(-46 * left, 215, 27), to: way(46 * left, 215, 11) }
          : { what, t: 0, time: 26, from: way(-62 * left, 88, 13), to: way(62 * left, 96, 8) };
      }
      act.t += dt / act.time;
      const k = act.t, thing = act.what === 'comet' ? comet : ship!;
      thing.visible = k < 1;
      thing.position.lerpVectors(act.from, act.to, k);
      if (act.what === 'comet') {
        // Flat toward the camera, with its head in front.
        dir.subVectors(act.to, act.from).normalize(); face.subVectors(eye, thing.position).normalize();
        up.crossVectors(face, dir).normalize(); side.crossVectors(dir, up);
        thing.quaternion.setFromRotationMatrix(m.makeBasis(dir, up, side));
        (comet.material as THREE.ShaderMaterial).uniforms.uShow!.value = Math.min(1, k * 6, (1 - k) * 6);
      } else { thing.lookAt(act.from); thing.rotateZ(Math.sin(k * 5) * 0.05); }
      if (k >= 1) { thing.visible = false; act = null; wait = 26 + (turn * 17) % 20; }
    },
    destroy() { gone = true; uSky.value.dispose(); planet.dispose(); },
  };
}
