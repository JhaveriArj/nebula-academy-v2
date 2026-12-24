import * as THREE from 'three';

/* Gives the home world's plain materials a real surface: dust and small craters on the ground,
   scratches and smudges on metal. The picture is laid on from three sides by where a point is, so
   the models need no texture coordinates. art/scenes/world_textures.py makes the pictures. */

export interface Surface { map: THREE.Texture; /** Size of one repeat, in metres. */ size: number; bump: number; tone: number; rough: number }

const HEAD = /* glsl */ `
uniform sampler2D surfaceMap; uniform vec4 surfaceLook; varying vec3 vSurfaceAt; varying vec3 vSurfaceUp;
vec4 surfaceRead(vec3 p, vec3 w, out vec3 tilt) {
  vec3 x = texture2D(surfaceMap, p.zy).xyz, y = texture2D(surfaceMap, p.xz).xyz, z = texture2D(surfaceMap, p.xy).xyz;
  vec2 a = x.xy * 2.0 - 1.0, b = y.xy * 2.0 - 1.0, c = z.xy * 2.0 - 1.0;
  tilt = vec3(0.0, a.y, a.x) * w.x + vec3(b.x, 0.0, b.y) * w.y + vec3(c.x, c.y, 0.0) * w.z;
  return vec4(x.z * w.x + y.z * w.y + z.z * w.z);
}`;

const ONE = HEAD.slice(0, HEAD.indexOf('vec4 surfaceRead')) + /* glsl */ `
vec4 surfaceRead(vec3 p, vec3 w, out vec3 tilt) {
  vec3 dx = dFdx(p), dy = dFdy(p), t;
  if (w.y > w.x && w.y > w.z) { t = textureGrad(surfaceMap, p.xz, dx.xz, dy.xz).xyz; tilt = vec3(t.x * 2.0 - 1.0, 0.0, t.y * 2.0 - 1.0); }
  else if (w.x > w.z) { t = textureGrad(surfaceMap, p.zy, dx.zy, dy.zy).xyz; tilt = vec3(0.0, t.y * 2.0 - 1.0, t.x * 2.0 - 1.0); }
  else { t = textureGrad(surfaceMap, p.xy, dx.xy, dy.xy).xyz; tilt = vec3(t.xy * 2.0 - 1.0, 0.0); }
  return vec4(t.z);
}`;

/** `body`: a model that bends. Its surface is laid on in its resting shape, so it moves with it.
    `flat`: made of flat sides, so one side's picture is enough. It costs a third as much to draw. */
export function weather(material: THREE.MeshStandardMaterial, s: Surface, body = false, flat = false): void {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.surfaceMap = { value: s.map };
    shader.uniforms.surfaceLook = { value: new THREE.Vector4(1 / s.size, s.bump, s.tone, s.rough) };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vSurfaceAt; varying vec3 vSurfaceUp;')
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>\nvSurfaceUp = ${body ? 'normal' : 'mat3(modelMatrix) * objectNormal'};`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvSurfaceAt = ${body ? 'position' : '(modelMatrix * vec4(transformed, 1.0)).xyz'};`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${flat ? ONE : HEAD}`)
      .replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
        vec3 sW = pow(abs(normalize(vSurfaceUp)), vec3(4.0)); sW /= sW.x + sW.y + sW.z;
        vec3 sTilt, sFine;
        float sTone = surfaceRead(vSurfaceAt * surfaceLook.x, sW, sTilt).x;
        // A second, smaller helping up close, turned so the repeats do not line up.
        float sTone2 = surfaceRead(vSurfaceAt.zyx * surfaceLook.x * 4.3 + 0.37, sW.zyx, sFine).x;
        float sNear = 1.0 - smoothstep(6.0, 26.0, length(vViewPosition));
        sTilt += sFine.zyx * 0.55 * sNear;
        float sMix = (sTone - 0.5) + (sTone2 - 0.5) * 0.7 * sNear;
        diffuseColor.rgb *= 1.0 + sMix * surfaceLook.z;`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = clamp(roughnessFactor + sMix * surfaceLook.w, 0.05, 1.0);')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize(normal + (viewMatrix * vec4(sTilt * surfaceLook.y, 0.0)).xyz);');
  };
  material.customProgramCacheKey = () => `weather-${body}-${flat}`;
}

/** Clear glass that shows only what it reflects, so the face behind it stays bright. */
export function visorGlass(): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color: 0x000000, roughness: 0.04, metalness: 0, envMapIntensity: 3.2, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
}

/** A planet with a thin glowing edge of air on its sunny side. */
export function makePlanet(map: THREE.Texture, radius: number, toSun: THREE.Vector3): THREE.Group {
  const group = new THREE.Group();
  const ball = new THREE.Mesh(new THREE.SphereGeometry(radius, 96, 64), new THREE.ShaderMaterial({
    uniforms: { map: { value: map }, toSun: { value: toSun.clone().normalize() } },
    vertexShader: 'varying vec2 vUv; varying vec3 vN; varying vec3 vV; void main() { vUv = uv; vN = normalize(mat3(modelMatrix) * normal); vec4 w = modelMatrix * vec4(position, 1.0); vV = normalize(cameraPosition - w.xyz); gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: /* glsl */ `uniform sampler2D map; uniform vec3 toSun; varying vec2 vUv; varying vec3 vN; varying vec3 vV;
      void main() {
        float day = smoothstep(-0.12, 0.75, dot(vN, toSun));
        float edge = pow(1.0 - max(dot(vN, vV), 0.0), 3.0);
        vec3 c = texture2D(map, vUv).rgb * (day * 1.15 + 0.006);
        c += vec3(0.95, 0.42, 0.16) * smoothstep(0.0, 0.10, day) * (1.0 - smoothstep(0.10, 0.36, day)) * 0.09;
        c = mix(c, vec3(0.34, 0.66, 0.82) * day, edge * 0.75);
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  const air = new THREE.Mesh(new THREE.SphereGeometry(radius * 1.045, 96, 64), new THREE.ShaderMaterial({
    side: THREE.BackSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { toSun: { value: toSun.clone().normalize() } },
    vertexShader: 'varying vec3 vN; varying vec3 vV; void main() { vN = normalize(mat3(modelMatrix) * normal); vec4 w = modelMatrix * vec4(position, 1.0); vV = normalize(cameraPosition - w.xyz); gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: 'uniform vec3 toSun; varying vec3 vN; varying vec3 vV; void main() { float rim = pow(clamp(-dot(vN, vV) * 3.4, 0.0, 1.0), 2.2); gl_FragColor = vec4(vec3(0.24, 0.52, 0.72) * rim * smoothstep(-0.25, 0.6, dot(vN, toSun)) * 0.55, 1.0); }',
  }));
  group.add(ball, air);
  return group;
}

/** Sharp stars of many sizes and tints, thicker along the river of light in the sky picture. */
export function makeStars(count: number, dpr: number): THREE.Points {
  const at = new Float32Array(count * 3), look = new Float32Array(count * 4);
  let seed = 7;
  const next = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const river = new THREE.Vector3(0.52, 0.80, 0.30).normalize(), v = new THREE.Vector3();
  for (let i = 0; i < count;) {
    const z = next() * 2 - 1, a = next() * Math.PI * 2, r = Math.sqrt(1 - z * z);
    v.set(r * Math.cos(a), z, r * Math.sin(a));
    if (next() > 0.34 + 0.66 * Math.exp(-((v.dot(river) / 0.26) ** 2))) continue;
    v.multiplyScalar(900).toArray(at, i * 3);
    const bright = Math.min(1, 0.17 * next() ** -0.55), hue = next();
    const [red, green, blue] = hue < 0.2 ? [1, 0.8, 0.6] : hue < 0.5 ? [0.7, 0.83, 1] : [1, 0.98, 0.95];
    look.set([red! * bright, green! * bright, blue! * bright, (1.35 + 2.0 * bright ** 2) * dpr], i * 4);
    i++;
  }
  const shape = new THREE.BufferGeometry();
  shape.setAttribute('position', new THREE.BufferAttribute(at, 3));
  shape.setAttribute('look', new THREE.BufferAttribute(look, 4));
  const stars = new THREE.Points(shape, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: 'attribute vec4 look; varying vec3 vC; void main() { vC = look.rgb; gl_PointSize = look.w; gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0); }',
    fragmentShader: 'varying vec3 vC; void main() { float d = length(gl_PointCoord - 0.5) * 2.0; gl_FragColor = vec4(vC * (1.0 - smoothstep(0.35, 1.0, d)), 1.0); }',
  }));
  stars.frustumCulled = false;
  return stars;
}
