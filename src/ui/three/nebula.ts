import * as THREE from 'three';

/* The nebula. A shader paints clouds, dust lanes and stars onto the six sides of a box once, when a scene
   starts, so it costs no download and nothing to draw afterwards. The home page and the arena share it. */

const FRAG = /* glsl */ `
varying vec3 vDir; uniform vec3 uHeart; uniform vec3 uSide; uniform float uGlow; uniform float uFine;
float hash(vec3 p) { p = fract(p * 0.3183099 + vec3(0.71, 0.113, 0.419)); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float noise(vec3 x) {
  vec3 i = floor(x), f = fract(x); f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);
}
float fbm(vec3 p) { float a = 0.5, s = 0.0; for (int i = 0; i < 8; i++) { s += a * noise(p); p = p * 2.03 + vec3(17.1, 9.2, 5.7); a *= 0.52; } return s; }
float ridge(vec3 p) { float a = 0.5, s = 0.0; for (int i = 0; i < 6; i++) { s += a * (1.0 - abs(noise(p) * 2.0 - 1.0)); p = p * 2.1 + vec3(3.1, 7.7, 1.3); a *= 0.5; } return s; }
float stars(vec3 d, float scale, float keep) {
  vec3 p = d * scale, i = floor(p), f = fract(p) - 0.5; float h = hash(i + 0.5);
  if (h > keep) return 0.0;
  vec3 at = (vec3(hash(i + 3.3), hash(i + 7.7), hash(i + 5.1)) - 0.5) * 0.6;
  float r = length(f - at) * uFine; return exp(-r * r) * (0.25 + 0.75 * pow(h / keep, 5.0));
}
void main() {
  vec3 d = normalize(vDir);
  vec3 warp = vec3(fbm(d * 1.6 + 2.0), fbm(d * 1.6 + 9.0), fbm(d * 1.6 + 21.0)) - 0.5;
  vec3 q = d * 1.7 + warp * 1.9;
  float cloud = fbm(q * 1.5 + 4.0), veil = ridge(q * 1.25 + 11.0);
  // A wide river of light, brightest around its heart.
  vec3 heart = normalize(uHeart), across = normalize(uSide);
  float lane = exp(-pow(dot(d, across) * 2.1 + (cloud - 0.5) * 0.9, 2.0));
  float near = exp(-pow(acos(clamp(dot(d, heart), -1.0, 1.0)) * 1.15, 2.0));
  float body = smoothstep(0.30, 0.82, cloud) * (0.22 + 0.95 * lane) * (0.35 + 1.1 * near);
  float wisps = pow(smoothstep(0.42, 0.92, veil), 2.2) * (0.14 + lane) * (0.3 + near);
  float dust = smoothstep(0.50, 0.74, fbm(q * 2.3 + 31.0)) * lane;
  vec3 deep = vec3(0.012, 0.018, 0.045);
  vec3 col = deep + vec3(0.016, 0.02, 0.055) * smoothstep(-0.4, 0.9, d.y);
  float mixer = fbm(d * 2.2 + warp + 50.0);
  vec3 violet = vec3(0.30, 0.13, 0.62), rose = vec3(0.95, 0.20, 0.42), teal = vec3(0.05, 0.46, 0.60), gold = vec3(1.0, 0.52, 0.22);
  vec3 tint = mix(violet, teal, smoothstep(0.50, 0.68, mixer)); tint = mix(tint, rose, smoothstep(0.52, 0.34, mixer) * (0.4 + near));
  col += tint * body * 0.95;
  col += mix(rose, gold, smoothstep(0.35, 0.95, near)) * wisps * 0.85;
  col += gold * pow(near, 5.0) * smoothstep(0.4, 0.8, cloud) * 0.85;
  col *= 1.0 - dust * 0.72;
  float clear = 1.0 - clamp(body * 0.8, 0.0, 0.7);
  col += (vec3(0.85, 0.92, 1.0) * stars(d, 90.0, 0.055) * 0.9 + vec3(1.0, 0.86, 0.72) * stars(d + 0.13, 46.0, 0.03) * 1.8 + vec3(0.8, 0.9, 1.0) * stars(d + 0.4, 170.0, 0.09) * 0.4) * clear;
  gl_FragColor = vec4(col * uGlow, 1.0);
}`;

export interface NebulaLook { size?: number; glow?: number; /** Where the brightest part is. */ heart?: THREE.Vector3; /** The river of light runs square to this. */ side?: THREE.Vector3 }

export function makeNebula(renderer: THREE.WebGLRenderer, { size = 1024, glow = 1, heart = new THREE.Vector3(0.25, 0.5, -1), side = new THREE.Vector3(-0.55, 0.8, 0.28) }: NebulaLook = {}): THREE.WebGLCubeRenderTarget {
  const target = new THREE.WebGLCubeRenderTarget(size, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, toneMapped: false,
    uniforms: { uHeart: { value: heart }, uSide: { value: side }, uGlow: { value: glow }, uFine: { value: size >= 1024 ? 9 : 7 } },
    vertexShader: 'varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: FRAG,
  });
  const box = new THREE.Mesh(new THREE.BoxGeometry(10, 10, 10), material);
  const scene = new THREE.Scene();
  scene.add(box);
  new THREE.CubeCamera(0.1, 20, target).update(renderer, scene);
  box.geometry.dispose();
  material.dispose();
  return target;
}
