import * as THREE from 'three';

/* Nebula's face and suit. The model has two plain domes for eyes and a plain face, and this paints on them:
   irises that look about, lids that shut, brows and a small mouth. Painted, a face costs nothing to move and
   stays sharp close up. Places are in the drawing's own metres, as in art/scenes/mascot.py. */

export interface Face {
  /** 0 open, 1 shut: the upper lids, and the lower ones. A smile lifts the lower ones. */
  up: number; low: number;
  /** One eye more shut than the other. */
  wink: number;
  /** Lids that slope: more than 0 is determined, less than 0 is worried. */
  slope: number;
  /** Shut eyes curve down when calm (0) and up when happy (1). */
  arc: number;
  pupil: number;
  brow: number; frown: number; browTilt: number;
  wide: number; smile: number; open: number; mouthSide: number;
  blush: number;
}
export const CALM: Face = { up: 0.1, low: 0.02, wink: 0, slope: 0, arc: 0, pupil: 1, brow: 0, frown: 0, browTilt: 0, wide: 0.015, smile: 0.5, open: 0, mouthSide: 0, blush: 0.25 };
export const LOOKS = {
  calm: CALM,
  keen: { ...CALM, up: 0.02, brow: 0.45, smile: 0.7, wide: 0.017, pupil: 1.08 },
  busy: { ...CALM, up: 0.14, low: 0.1, brow: -0.1, frown: 0.12, wide: 0.009, smile: 0.1, mouthSide: 0.35, blush: 0.15 },
  wow: { ...CALM, up: -0.04, brow: 1, wide: 0.0105, smile: 0, open: 0.75, pupil: 0.8 },
  joy: { ...CALM, up: 0.04, low: 0.4, arc: 1, brow: 0.8, wide: 0.024, smile: 1, open: 0.8, blush: 1 },
  proud: { ...CALM, up: 0.24, low: 0.24, arc: 0.6, brow: 0.3, browTilt: 0.35, wide: 0.022, smile: 1, mouthSide: 0.25, blush: 0.8 },
  brave: { ...CALM, up: 0.2, low: 0.2, brow: -0.4, frown: 0.7, slope: 0.5, wide: 0.013, smile: -0.1 },
  oops: { ...CALM, up: -0.02, brow: 0.75, frown: -0.8, slope: -0.4, wide: 0.014, smile: -0.7, open: 0.3, pupil: 0.78 },
} satisfies Record<string, Face>;

/** What every part of Nebula shares: the light of a screen on the face and hands, and the soft edge of light. */
const lit = { uScreenAt: { value: new THREE.Vector3() }, uScreen: { value: new THREE.Color(0, 0, 0) }, uEdge: { value: new THREE.Color(0x9f8cff) } };

const PLACE = /* glsl */ `
  varying vec3 vFaceAt;
  vec2 onFace() { vec3 d = normalize(vFaceAt - vec3(0.0, 0.8547, 0.0)); return vec2(atan(d.x, d.z), asin(clamp(d.y, -1.0, 1.0))) * 0.186; }
  float cover(float d) { float w = max(fwidth(d), 1e-5); return smoothstep(w, -w, d); }`;

type Extra = 'cloth' | 'rubber' | 'paint' | 'plain';
/** Adds the shared light, after whatever a look already does. */
function share(m: THREE.MeshStandardMaterial, kind: Extra, paint?: { uniforms: Record<string, THREE.IUniform>; head: string; color: string; glow?: string }): void {
  const earlier = m.onBeforeCompile, key = m.customProgramCacheKey?.() ?? '';
  // Cloth is soft at its edge, paint and rubber are not.
  const edge = { cloth: 'pow(nEdge, 2.4) * 0.34', rubber: 'pow(nEdge, 4.0) * 0.16', paint: 'pow(nEdge, 4.5) * 0.3', plain: 'pow(nEdge, 4.0) * 0.12' }[kind];
  m.onBeforeCompile = (shader, renderer) => {
    earlier.call(m, shader, renderer);
    Object.assign(shader.uniforms, lit, paint?.uniforms);
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vFaceAt; varying vec3 vWorldAt;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFaceAt = position;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvWorldAt = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>\nuniform vec3 uScreenAt, uScreen, uEdge; varying vec3 vWorldAt;${PLACE}\n${paint?.head ?? ''}`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n${paint?.color ?? ''}`)
      .replace('#include <opaque_fragment>', /* glsl */ `
        vec3 nTo = (viewMatrix * vec4(uScreenAt, 1.0)).xyz + vViewPosition; float nFar = length(nTo);
        outgoingLight += uScreen * diffuseColor.rgb * max(0.0, dot(normal, nTo / nFar) * 0.8 + 0.2) * 0.02 / (0.012 + nFar * nFar);
        float nEdge = 1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0);
        outgoingLight += uEdge * diffuseColor.rgb * (${edge}) * 3.0;
        ${paint?.glow ?? ''}
        #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => `${key}/nebula-${kind}-${paint?.head.length ?? 0}`;
}

export interface Painted { set(f: Face, lookX: number, lookY: number, blink: number): void; screen(at: THREE.Vector3, color: THREE.Color): void }

/** Dresses the model. Call it after `weather`, which gives the suit its weave. */
export function paintNebula(root: THREE.Object3D): Painted {
  const u = {
    uLids: { value: new THREE.Vector4() }, uShape: { value: new THREE.Vector4() }, uIris: { value: new THREE.Vector3() },
    uBrow: { value: new THREE.Vector3() }, uMouth: { value: new THREE.Vector4() }, uBlush: { value: 0 },
  };
  const eye = {
    uniforms: u,
    head: 'uniform vec4 uLids, uShape; uniform vec3 uIris;\nvec3 nShine;',
    color: /* glsl */ `
      vec2 f = onFace(); float s = sign(vFaceAt.x); vec2 e = vec2((f.x - s * 0.078), f.y + 0.008);
      vec2 r = e / vec2(0.0475, 0.0615);
      float inside = length(r) - 1.0;
      vec2 at = e - uIris.xy;
      // The iris: dark at the top, where the lid shades it, and lit low down.
      vec3 iris = mix(vec3(0.085, 0.035, 0.24), vec3(0.42, 0.20, 0.86), smoothstep(0.05, -0.05, at.y));
      iris += vec3(0.42, 0.25, 0.62) * smoothstep(0.0075, 0.0, abs(length((at - vec2(0.0, 0.002)) / vec2(0.033, 0.045)) - 1.0) * 0.036) * smoothstep(-0.012, -0.036, at.y);
      float spoke = 0.5 + 0.5 * sin(atan(at.y, at.x) * 26.0);
      iris *= 0.92 + 0.14 * spoke * smoothstep(0.9, 0.4, length(at / vec2(0.046, 0.06)));
      iris = mix(iris, vec3(0.010, 0.008, 0.045), cover((length(at / (vec2(0.0245, 0.0335) * uIris.z)) - 1.0) * 0.025));
      vec3 look = mix(iris, vec3(0.009, 0.010, 0.05), cover(-inside * 0.05));
      // Two glints. They belong to the light, so they move less than the eye does.
      vec2 g = e - uIris.xy * 0.45;
      float big = cover((length((g - vec2(-0.0135, 0.0265)) / vec2(0.0155, 0.0165)) - 1.0) * 0.015), small = cover(length(g - vec2(0.0165, -0.0235)) - 0.0062);
      float shine = max(big, small * 0.85) * cover(inside * 0.05);
      // The lids: the same dome, painted as skin, with a dark edge.
      float q = clamp(e.x / 0.0525, -1.0, 1.0), bow = 1.0 - q * q;
      float upper = uLids.x + (s > 0.0 ? uShape.x : 0.0);
      float meet = -0.012 + mix(-0.016, 0.022, uShape.z) * bow;
      float topY = mix(0.050 + 0.022 * bow, meet, upper) + uShape.y * -s * e.x * 0.45 * (1.0 - upper);
      float lowY = mix(-0.074 + 0.012 * (1.0 - bow), meet, uLids.y);
      float skin = max(cover(topY - e.y), cover(e.y - lowY));
      float line = max(cover(abs(e.y - topY) - 0.0032) * smoothstep(-0.02, 0.06, upper), cover(abs(e.y - lowY) - 0.0022) * smoothstep(0.12, 0.4, uLids.y)) * cover((length(e / vec2(0.0525, 0.0668)) - 1.0) * 0.05);
      vec3 lid = diffuse * (e.y > topY ? 0.86 + 0.14 * smoothstep(0.0, 0.03, e.y - topY) : 0.95);
      // Outside the painted rim the dome is skin too, so no edge shows.
      float rim = cover((length(e / vec2(0.0525, 0.0668)) - 1.0) * 0.05);
      look = mix(diffuse, look, rim);
      shine *= 1.0 - skin; look = mix(look, lid, skin); look = mix(look, vec3(0.016, 0.012, 0.06), line);
      nShine = vec3(0.95, 0.92, 1.0) * shine;
      diffuseColor.rgb = look * vColor.rgb;
      roughnessFactor = mix(mix(0.42, 0.12, rim), 0.42, max(skin, line));`,
    glow: 'outgoingLight = mix(outgoingLight, vec3(1.0), nShine.r); outgoingLight += uScreen * 0.05 * (1.0 - roughnessFactor) * step(roughnessFactor, 0.2);',
  };
  const skin = {
    uniforms: u,
    head: 'uniform vec3 uBrow; uniform vec4 uMouth; uniform float uBlush;',
    color: /* glsl */ `
      vec2 f = onFace(); float s = f.x < 0.0 ? -1.0 : 1.0;
      if (vFaceAt.z > 0.0) {
        vec2 b = vec2(f.x * s - 0.076, f.y - (0.0835 + uBrow.x * 0.013 + uBrow.z * s * 0.008));
        float a = -uBrow.y * 0.38; b = mat2(cos(a), sin(a), -sin(a), cos(a)) * b;
        b.y += b.x * b.x * 7.0;
        float brow = length(vec2(max(0.0, abs(b.x) - 0.021), b.y)) - mix(0.0062, 0.0040, smoothstep(-0.02, 0.026, b.x));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.055, 0.032, 0.20), cover(brow));
        vec2 m = f - vec2(uMouth.w * 0.012, -0.071);
        float w = uMouth.x, q = m.x / w, bend = uMouth.y * 0.011;
        float lip = bend * (min(q * q, 1.0) - 0.6) + uMouth.w * m.x * 0.25, depth = uMouth.z * (0.010 + w * 0.75) * sqrt(max(0.0, 1.0 - q * q));
        vec2 end = vec2(max(0.0, abs(m.x) - w), 0.0);
        float gap = max(m.y - lip, lip - depth - m.y), mouth = length(vec2(end.x, max(gap, 0.0))) + min(gap, 0.0) - 0.0027;
        vec3 inside = mix(vec3(0.10, 0.018, 0.11), vec3(0.75, 0.16, 0.36), cover(m.y - (lip - depth * 0.62 + 0.004 * q * q)));
        inside = mix(vec3(0.055, 0.02, 0.13), inside, cover(mouth + 0.0034));
        diffuseColor.rgb = mix(diffuseColor.rgb, inside, cover(mouth));
        vec2 c = (vec2(f.x * s, f.y) - vec2(0.108, -0.079)) / vec2(0.024, 0.015);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.95, 0.30, 0.55), uBlush * 0.36 * exp(-dot(c, c)));
      }`,
  };
  let skinColor = new THREE.Color(0xb09adb);
  root.traverse((o) => { if (o instanceof THREE.Mesh && (o.material as THREE.Material).name === 'face') skinColor = (o.material as THREE.MeshStandardMaterial).color.clone(); });
  root.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const m = o.material as THREE.MeshStandardMaterial;
    if (m.name === 'glass' || m.name === 'glint') return;
    if (m.name === 'eye') { m.color.copy(skinColor); share(m, 'plain', eye); m.envMapIntensity = 1.5; return; }
    if (m.name === 'face') { share(m, 'plain', skin); return; }
    share(m, ['violet', 'navy', 'joint', 'thread'].includes(m.name) ? 'cloth' : ['pink', 'fin', 'groove'].includes(m.name) ? 'rubber' : 'paint');
  });
  return {
    set(f, lookX, lookY, blink) {
      const shut = (v: number) => v + (1 - v) * blink;
      u.uLids.value.set(shut(f.up), shut(f.low), 0, 0);
      u.uShape.value.set(f.wink * (1 - blink), f.slope, f.arc * (1 - blink * 0.7), 0);
      u.uIris.value.set(lookX, lookY, f.pupil);
      u.uBrow.value.set(f.brow - blink * 0.15, f.frown, f.browTilt);
      u.uMouth.value.set(f.wide, f.smile, f.open, f.mouthSide);
      u.uBlush.value = f.blush;
    },
    screen(at, color) { lit.uScreenAt.value.copy(at); lit.uScreen.value.copy(color); },
  };
}

/** Clear glass that shows only what it reflects, with a soft edge of light, so the helmet reads as a ball
    and the face behind it stays bright. */
export function visor(): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ color: 0x000000, roughness: 0.035, metalness: 0, envMapIntensity: 2.8, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, lit);
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWorldAt;').replace('#include <project_vertex>', '#include <project_vertex>\nvWorldAt = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 uScreenAt, uScreen, uEdge; varying vec3 vWorldAt;')
      .replace('#include <opaque_fragment>', /* glsl */ `
        vec3 gView = normalize(vViewPosition); float gEdge = 1.0 - clamp(dot(normal, gView), 0.0, 1.0);
        outgoingLight += uEdge * (pow(gEdge, 3.2) * 0.42 + pow(gEdge, 9.0) * 0.5);
        // The keyboard's light, mirrored as a small bright bar low on the glass.
        vec3 gTo = normalize((viewMatrix * vec4(uScreenAt - vec3(0.0, 0.17, 0.0), 1.0)).xyz + vViewPosition), gBack = reflect(-gView, normal), gOff = gBack - gTo;
        outgoingLight += uScreen * exp(-pow(abs(gOff.x) * 2.1, 4.0) - pow(abs(gOff.y) * 9.0, 2.0)) * step(0.0, dot(gBack, gTo)) * 0.13;
        #include <opaque_fragment>`);
  };
  m.name = 'glass';
  m.customProgramCacheKey = () => 'nebula-visor';
  return m;
}
