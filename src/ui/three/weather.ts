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

