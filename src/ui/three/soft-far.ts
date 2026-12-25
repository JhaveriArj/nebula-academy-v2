import * as THREE from 'three';
import { FullScreenQuad, Pass } from 'three/addons/postprocessing/Pass.js';

/** Softens what is well behind the subject, as a camera lens does up close. The subject and everything
    nearer stay as sharp as they were, and a sharp edge never bleeds into the soft part behind it. */
export class SoftFar extends Pass {
  private readonly quad: FullScreenQuad;
  private readonly look: THREE.ShaderMaterial;
  constructor(private readonly camera: THREE.PerspectiveCamera) {
    super();
    this.look = new THREE.ShaderMaterial({
      depthTest: false, depthWrite: false,
      uniforms: { tColor: { value: null }, tDepth: { value: null }, uNear: { value: 0.1 }, uFar: { value: 100 }, uFocus: { value: 1 }, uWide: { value: 0 }, uDot: { value: new THREE.Vector2() } },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: /* glsl */ `
        uniform sampler2D tColor, tDepth; uniform float uNear, uFar, uFocus, uWide; uniform vec2 uDot; varying vec2 vUv;
        float soft(vec2 at) { float d = texture2D(tDepth, at).x; float z = uNear * uFar / (uFar - d * (uFar - uNear)); return clamp(1.0 - uFocus / z, 0.0, 1.0) * smoothstep(uFocus * 1.25, uFocus * 1.8, z); }
        void main() {
          vec3 own = texture2D(tColor, vUv).rgb; float here = soft(vUv);
          if (here * uWide < 0.4) { gl_FragColor = vec4(own, 1.0); return; }
          vec3 sum = min(own, vec3(4.0)); float all = 1.0;
          for (int i = 1; i < 22; i++) {
            float n = float(i), a = n * 2.39996, r = sqrt(n / 21.0);
            vec2 at = vUv + vec2(cos(a), sin(a)) * r * here * uWide * uDot;
            float k = smoothstep(0.0, 0.2, soft(at)); sum += min(texture2D(tColor, at).rgb, vec3(4.0)) * k; all += k;
          }
          gl_FragColor = vec4(sum / all, 1.0);
        }`,
    });
    this.quad = new FullScreenQuad(this.look);
  }
  /** `amount` is how wide the softness gets, as a part of the shorter side of the picture. */
  set(amount: number, focus: number): void { this.look.userData.amount = amount; this.look.uniforms.uFocus!.value = focus; this.enabled = amount > 0.0003; }
  override render(renderer: THREE.WebGLRenderer, write: THREE.WebGLRenderTarget, read: THREE.WebGLRenderTarget): void {
    const u = this.look.uniforms;
    u.tColor!.value = read.texture; u.tDepth!.value = read.depthTexture;
    u.uNear!.value = this.camera.near; u.uFar!.value = this.camera.far;
    u.uDot!.value.set(1 / read.width, 1 / read.height); u.uWide!.value = ((this.look.userData.amount as number) || 0) * Math.min(read.width, read.height);
    renderer.setRenderTarget(this.renderToScreen ? null : write);
    this.quad.render(renderer);
  }
  override dispose(): void { this.look.dispose(); this.quad.dispose(); }
}
