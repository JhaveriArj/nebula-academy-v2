import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { MeshoptDecoder } from 'meshoptimizer/meshopt_decoder_reference.js';
import { getDetail } from '../../progress/store';
import { SoftFar } from './soft-far';
import { currentLevel, giveUpOn3d, lowerLevel, posing, saved } from './capable';

/* What both 3D scenes share: a renderer, studio light, model loading, sizing, drawing quality, and a
   watch on how long drawing takes. */

const loader = new GLTFLoader();
// The plain JavaScript decoder. The usual one is WebAssembly, which the security policy would have to allow.
loader.setMeshoptDecoder({ supported: true, ready: Promise.resolve(), decodeGltfBufferAsync: MeshoptDecoder.decodeGltfBufferAsync } as unknown as Parameters<GLTFLoader['setMeshoptDecoder']>[0]);
export const model = (name: string): Promise<GLTF> => loader.loadAsync(`${import.meta.env.BASE_URL}3d/${name}.glb`);

/** `smooth`: smooth edges on the screen itself, which a scene drawn with bloom does for itself. */
/* The curve of a video camera: bright things roll off softly, as with AgX, with the contrast and colour put back
   that a camera's own picture has. */
THREE.ShaderChunk.tonemapping_pars_fragment = THREE.ShaderChunk.tonemapping_pars_fragment.replace('vec3 CustomToneMapping( vec3 color ) { return color; }', `vec3 CustomToneMapping( vec3 color ) {
  vec3 c = pow(AgXToneMapping(color), vec3(1.0 / 2.2));
  c = mix(vec3(dot(c, vec3(0.2126, 0.7152, 0.0722))), c, 1.28);
  // Dark cloth and rubber stay a little above black, as they do in any real picture.
  c = clamp((c - 0.46) * 1.13 + 0.475, 0.0, 1.0);
  c = max(c, vec3(0.0)) + 0.022 * (1.0 - c) * (1.0 - c);
  return pow(c, vec3(2.2));
}`);

export function makeRenderer(host: HTMLElement, smooth = true): THREE.WebGLRenderer {
  const renderer = new THREE.WebGLRenderer({ antialias: smooth, powerPreference: 'high-performance' });
  // The same colour curve the Blender pictures use, so stills and live scenes match.
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.domElement.setAttribute('aria-hidden', 'true');
  host.append(renderer.domElement);
  return renderer;
}

/** The soft boxes that metal and clear plastic reflect. art/scenes/light_room.py makes the picture. */
export async function studio(renderer: THREE.WebGLRenderer): Promise<THREE.Texture> {
  const picture = await new HDRLoader().loadAsync(`${import.meta.env.BASE_URL}3d/studio.hdr`);
  picture.mapping = THREE.EquirectangularReflectionMapping;
  const maker = new THREE.PMREMGenerator(renderer);
  const map = maker.fromEquirectangular(picture).texture;
  picture.dispose();
  maker.dispose();
  return map;
}

export function sun(size: number, strength: number, color = 0xffffff): THREE.DirectionalLight {
  const light = new THREE.DirectionalLight(color, strength);
  light.position.set(-size * 0.8, size * 1.5, size * 0.7);
  light.castShadow = true;
  light.shadow.mapSize.set(2048, 2048);
  light.shadow.bias = -0.0003;
  light.shadow.normalBias = 0.012;
  light.shadow.radius = 5;
  Object.assign(light.shadow.camera, { left: -size, right: size, top: size, bottom: -size, near: 0.1, far: size * 5 });
  return light;
}

/** A soft dark patch, so a thing standing on the floor looks like it touches it. */
export function contactShadow(width: number, depth: number, strength = 0.75): THREE.Mesh {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  g.filter = 'blur(9px)';
  g.fillStyle = '#000';
  g.fillRect(24, 24, 80, 80);
  const m = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, opacity: strength, depthWrite: false });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width * 1.6, depth * 1.6), m);
  mesh.rotation.x = -Math.PI / 2;
  mesh.renderOrder = 1;
  return mesh;
}

export const shadows = (root: THREE.Object3D): void => root.traverse((o) => { if (o instanceof THREE.Mesh) { o.castShadow = true; o.receiveShadow = true; } });

export function dispose(scene: THREE.Scene, renderer: THREE.WebGLRenderer): void {
  scene.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    (o.geometry as THREE.BufferGeometry).dispose();
    for (const m of [o.material].flat() as THREE.Material[]) {
      for (const v of Object.values(m)) if (v instanceof THREE.Texture) v.dispose();
      m.dispose();
    }
  });
  scene.environment?.dispose();
  renderer.dispose();
  renderer.forceContextLoss();
  renderer.domElement.remove();
}

/**
 * Keeps the drawing buffer the size of its host. CSS alone sizes the canvas (app.css), and the host
 * clips it: a canvas even a fraction of a pixel too big can add a scrollbar, which resizes the page,
 * which resizes the canvas, for ever. Setting a buffer's size also clears it, so sizes that have not
 * changed are ignored and `resizeAndDraw` must draw before it returns.
 */
export function fit(host: HTMLElement, resizeAndDraw: (width: number, height: number) => void): () => void {
  let width = 0;
  let height = 0;
  const observer = new ResizeObserver(([entry]) => {
    const w = Math.floor(entry!.contentRect.width);
    const h = Math.floor(entry!.contentRect.height);
    if (!w || !h || (w === width && h === height)) return;
    width = w;
    height = h;
    resizeAndDraw(w, h);
  });
  observer.observe(host);
  return () => observer.disconnect();
}

/** Resolves once everything drawn so far is really on the graphics card and finished. */
export function drawn(renderer: THREE.WebGLRenderer): Promise<void> {
  const gl = renderer.getContext() as WebGL2RenderingContext;
  const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
  gl.flush();
  return new Promise((done) => {
    const look = () => { if (!sync || gl.isContextLost() || gl.getSyncParameter(sync, gl.SYNC_STATUS) === gl.SIGNALED) done(); else setTimeout(look, 4); };
    look();
  });
}

/** Longer than this and 60 frames a second is out of reach. */
const SMOOTH_MS = 14;
const SAMPLES = 9;
/** The page's own frames, while something moves. Slower than this is under 30 a second, whatever the cause. */
const SLOW_BEAT_MS = 1000 / 30;
const BEATS = 16;
/** Under 50 a second. */
const LATE_MS = 20;
/** Two frames behind the controls. */
const LAG_MS = 34;
/** Under 8 a second. Taking things away one by one would only make them wait. */
const HOPELESS_MS = 125;
/** Never fewer dots for each CSS pixel than this, on a sharp screen: below it everything turns to mush. */
const LEAST_RATIO = 1.5;
/** The step before giving up: soft, but still 3D that moves. */
const LAST_RATIO = 1;
/** Slow stretches in a row before the last two steps, which are soft dots and then pictures. Another program can be busy for a moment. */
const PATIENCE = 3;
/** More dots than this look no sharper and cost a lot: it is what a 4K-ish window would ask for. */
const MOST_DOTS = 5_600_000;

const BLOOM_LINES = 1000;
/** Only things being warmed up are on this layer, and every lamp. */
const WARM_LAYER = 7;

export interface Painter {
  /** `moving`: the reader is scrolling. A change of quality shows as a jerk then, so it waits for a rest if it can. */
  draw(moving?: boolean): void;
  resize(width: number, height: number): void;
  /** Before anybody sees it: times a few frames, and starts without the glow if it is too much. */
  settle(): Promise<void>;
  /** While something else is being built, frames are late for that reason, so they are not judged. */
  busy(on: boolean): void;
  /** Draws these things once, two dots wide, so their shapes and their looks are on the graphics chip
      before anybody sees them. Call it right before `draw`, which paints over it. */
  warm(things: THREE.Object3D[]): void;
  /** Builds the looks of these things, away from the page, for the kind of picture this painter draws. */
  compile(root: THREE.Object3D): Promise<void>;
  /** Softens what is well behind `focus` metres. 0 turns it off. Only with `depth`, and only on high. */
  soften(amount: number, focus: number): void;
}

/** One camera's part of the picture: from `x` to `x + w` of its width. */
export interface Look { camera: THREE.Camera; x: number; w: number; before(): void }
export interface PainterOptions { strength?: number; radius?: number; above?: number; lines?: number; dots?: number; /** How many times each dot is looked at, for smooth edges. */ samples?: number; light?: boolean; /** A trace of the noise and the darker corners of a real camera. */ film?: boolean; most?: number; shadowsLast?: boolean; depth?: boolean;
  /** Which cameras to draw, side by side. */ looks?: () => readonly Look[] }

/**
 * Draws a scene, and looks after its quality. High adds a gentle bloom on lights and smoother edges;
 * medium draws straight to the screen. It times how long drawing takes, from handing a frame to the
 * graphics chip until it is done, and the page's own frames while something moves. A short wait with
 * frames still on time is another program's work, and changes nothing. Late frames alone are a slow
 * processor, and count when there are under 30 a second. Too slow: first medium, then no shadows and
 * a few less dots, then pictures. A place with a lot to see keeps its shadows longest (`shadowsLast`), and a lesson its sharpness. The dots never go so low that the picture blurs. A quality the
 * person picked in Settings is kept.
 */
export function createPainter(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, onGiveUp: () => void, { strength = 0.06, radius = 0.2, above = 1.6, lines = BLOOM_LINES, dots = MOST_DOTS, samples = 4, light = false, film = false, most = SMOOTH_MS, shadowsLast = false, depth = false, looks }: PainterOptions = {}): Painter {
  const gl = renderer.getContext() as WebGL2RenderingContext;
  const chosen = posing() || getDetail() !== 'auto';
  const grain = { value: 0 };
  let size = { w: 1, h: 1 };
  let scale = chosen ? 1 : saved.scale;
  let shadowed = true;
  if (!chosen && !saved.shadows) dropShadows();
  let composer: EffectComposer | null = null, far: SoftFar | null = null;
  if (currentLevel() === 'high') {
    composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { samples, ...(depth ? { depthTexture: new THREE.DepthTexture(1, 1) } : {}), ...(light ? { type: THREE.UnsignedInt101111Type, format: THREE.RGBFormat } : { type: THREE.HalfFloatType }) }));
    // Only things brighter than white glow, which is lamps and their reflections.
    composer.addPass(new RenderPass(scene, camera));
    if (depth) composer.addPass((far = new SoftFar(camera as THREE.PerspectiveCamera)));
    const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), strength, radius, above);
    // A glint on polished metal can be hundreds of times brighter than white. Without a limit, one
    // such dot fills half the screen with haze.
    const bright = bloom.materialHighPassFilter;
    bright.fragmentShader = bright.fragmentShader.replace('texture2D( tDiffuse, vUv )', 'min( texture2D( tDiffuse, vUv ), vec4( 5.0 ) )');
    // Its blur is so many dots wide, so on a fixed number of dots the glow is the same size on every screen.
    const setSize = bloom.setSize.bind(bloom);
    bloom.setSize = (w, h) => setSize(Math.round((lines * w) / h), lines);
    composer.addPass(bloom);
    const last = new OutputPass();
    if (film) {
      const look = last.material as THREE.RawShaderMaterial;
      look.uniforms.uSeed = grain;
      look.fragmentShader = look.fragmentShader.replace('varying vec2 vUv;', 'varying vec2 vUv; uniform float uSeed; float speck(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }')
        .replace(/}\s*$/, `vec2 mid = vUv - 0.5; gl_FragColor.rgb *= 1.0 - dot(mid, mid) * 0.34;
          float light = dot(gl_FragColor.rgb, vec3(0.333)); gl_FragColor.rgb += (speck(floor(gl_FragCoord.xy / 1.4) + uSeed) - 0.5) * 0.036 * (1.0 - light * 0.6); }`);
    }
    composer.addPass(last);
  }

  /** Dots for each CSS pixel, before anything is taken away. */
  const full = (): number => Math.min(devicePixelRatio, 2, Math.max(1, Math.sqrt(dots / (size.w * size.h))));
  let lowest = false, slowRow = 0;
  // A very big window has a limit on dots of its own, and the floor stays under it, or the limit would do nothing.
  const floor = (): number => Math.min(lowest ? LAST_RATIO : LEAST_RATIO, devicePixelRatio * (lowest ? 0.7 : 0.8), full() * 0.88);
  function applySize(): void {
    const ratio = posing() ? devicePixelRatio : Math.max(floor(), full() * scale);
    renderer.setPixelRatio(ratio);
    renderer.setSize(size.w, size.h, false);
    composer?.setPixelRatio(ratio);
    composer?.setSize(size.w, size.h);
  }
  const paint = () => {
    const each = looks?.();
    if (!each || each.length < 2) { each?.[0]?.before(); if (composer) composer.render(); else renderer.render(scene, camera); return; }
    // Two people share the screen. Each half is drawn straight onto it, without the glow.
    renderer.setScissorTest(true);
    each.forEach((l, i) => {
      l.before();
      renderer.setViewport(l.x * size.w, 0, l.w * size.w, size.h); renderer.setScissor(l.x * size.w, 0, l.w * size.w, size.h);
      // The shadows are the same from both places.
      const again = renderer.shadowMap.autoUpdate;
      if (i > 0) renderer.shadowMap.autoUpdate = false;
      renderer.render(scene, l.camera);
      renderer.shadowMap.autoUpdate = again;
    });
    renderer.setScissorTest(false); renderer.setViewport(0, 0, size.w, size.h); renderer.setScissor(0, 0, size.w, size.h);
  };

  let waiting = false;
  let skip = 3; // The first frames also compile and upload, which happens once.
  let times: number[] = [];
  let slowRounds = 0;
  let onTheMove = false;
  function judge(): void {
    const typical = times.sort((a, b) => a - b)[SAMPLES >> 1]!;
    times = [];
    if (building()) { slowRounds = 0; return; }
    Object.assign(globalThis, { nebulaDrawMs: Math.round(typical * 10) / 10, nebulaQuality: composer ? 'high' : 'medium' });
    // A wait can be another program using the graphics chip. It matters when frames come late too, or when it is long enough to feel.
    if (typical <= most || (pace <= LATE_MS && typical <= LAG_MS)) { slowRounds = 0; return; }
    if (onTheMove && pace <= SLOW_BEAT_MS) return;
    // Late frames are seen right away. A long wait alone gets a second look.
    if (++slowRounds < (pace > LATE_MS ? 1 : 2) || chosen) return;
    slowRounds = 0;
    // This may lower the detail. Only very slow frames may end the 3D.
    lighten(false);
  }
  /** Mid-scroll, leaving shadows out of every look would mean building them all again, a stop of a quarter
      of a second. So there they stay in, unseen, and are no longer drawn. */
  function dropShadows(gently = false): void {
    shadowed = false;
    if (gently) {
      renderer.shadowMap.autoUpdate = false;
      scene.traverse((o) => { if (o instanceof THREE.DirectionalLight) o.shadow.intensity = 0; });
      return;
    }
    renderer.shadowMap.enabled = false;
    scene.traverse((o) => {
      if (o instanceof THREE.Light) o.castShadow = false;
      if (o instanceof THREE.Mesh) for (const m of [o.material].flat() as THREE.Material[]) m.needsUpdate = true;
    });
  }
  /** Takes one thing away. `badly` allows the last step. */
  function lighten(badly: boolean, quiet = false): void {
    if (composer) { composer.dispose(); composer = null; lowerLevel(); }
    else if (shadowed && !shadowsLast) { saved.shadows = false; dropShadows(); }
    else if (full() * scale > floor() * 1.01) saved.scale = scale = Math.max(floor() / full(), scale * 0.75);
    else if (shadowed) { saved.shadows = false; dropShadows(true); }
    else {
      if (!badly || stopped || ++slowRow < PATIENCE) return;
      slowRow = 0;
      if (lowest) { stopped = true; giveUpOn3d(); onGiveUp(); return; }
      lowest = true;
      saved.scale = scale = floor() / full();
    }
    Object.assign(globalThis, { nebulaDetail: `${shadowed ? 'shadows' : 'no shadows'}, dots ${Math.round(scale * 100)}%` });
    applySize();
    if (!quiet) paint();
    skip = 3;
    warmUp = 2;
    beats = [];
  }

  let stopped = false;
  /** When the building ends at the latest, for judging. A computer that is still at it by then is a slow one. */
  let builtBy = 0;
  const building = (): boolean => performance.now() < builtBy;
  let hopeless = 0;
  // The browser can take the graphics chip away. The page shows its pictures instead of a black screen.
  renderer.domElement.addEventListener('webglcontextlost', () => { if (!stopped && renderer.domElement.isConnected) { stopped = true; onGiveUp(); } });
  /** The first beats also load and compile, which happens once. */
  let warmUp = 2;
  let beats: number[] = [];
  let beatAt = 0;
  /** The average time between the page's frames, the last time something moved for long enough to tell. */
  let pace = 0;
  /** Page frames since the scene last drew. */
  let still = 0;
  function beat(now: number): void {
    // Standing still, or away in another tab: nothing to learn.
    if (stopped || ++still > 12 || document.hidden || building()) { beatAt = 0; beats = []; return; }
    if (warmUp > 0) warmUp--;
    else beats.push(now - beatAt);
    beatAt = now;
    // A very slow machine gives few frames, so it is judged on a little over half a second of them.
    if (beats.length >= BEATS || (beats.length >= 4 && beats.reduce((a, b) => a + b, 0) > 600)) {
      beats.sort((a, b) => a - b);
      // Without the two slowest: a single hitch says nothing about how hard the picture is to draw.
      const most = beats.slice(0, Math.max(3, beats.length - 2));
      pace = most.reduce((a, b) => a + b, 0) / most.length;
      const typical = beats[beats.length >> 1]!;
      beats = [];
      if (typical > HOPELESS_MS * 2 || (typical > HOPELESS_MS && ++hopeless >= 2)) { stopped = true; giveUpOn3d(); onGiveUp(); return; }
      if (typical <= HOPELESS_MS) hopeless = 0;
      if (typical <= SLOW_BEAT_MS) slowRow = 0;
      if (typical > SLOW_BEAT_MS) {
        lighten(true);
        // Far too slow: one step at a time would take seconds.
        if (typical > SLOW_BEAT_MS * 1.5 && !stopped) lighten(false);
        if (stopped) return;
      }
    }
    requestAnimationFrame(beat);
  }
  function timeIt(): void {
    if (waiting) return;
    if (skip > 0) { skip--; return; }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    if (!sync) return;
    gl.flush();
    waiting = true;
    const from = performance.now();
    const look = () => {
      if (gl.isContextLost()) return;
      if (gl.getSyncParameter(sync, gl.SYNC_STATUS) !== gl.SIGNALED && performance.now() - from < 500) { setTimeout(look, 1); return; }
      gl.deleteSync(sync);
      waiting = false;
      if (times.push(performance.now() - from) >= SAMPLES) judge();
    };
    setTimeout(look, 0);
  }

  /** As big as a fingernail, and the same kind of picture as the real one, or the chip would start over. */
  let tiny: THREE.WebGLRenderTarget | null = null;
  const known = new Set<object>();
  let rest = 0;
  /** Points the renderer at a small picture of the right kind. With no glow, that is the screen. */
  function aimSmall(): void {
    if (!composer) return;
    if (!tiny) { tiny = composer.renderTarget1.clone(); tiny.setSize(4, 4); }
    renderer.setRenderTarget(tiny);
  }

  return {
    soften(amount, focus) { far?.set(amount, focus); },
    warm(things) {
      const back: (() => void)[] = [];
      const layers = camera.layers.mask;
      scene.traverse((o) => { if (o instanceof THREE.Light) o.layers.enable(WARM_LAYER); });
      for (const t of things) {
        const culled = t.frustumCulled, mask = t.layers.mask;
        t.frustumCulled = false;
        t.layers.set(WARM_LAYER);
        back.push(() => { t.frustumCulled = culled; t.layers.mask = mask; });
        for (let o: THREE.Object3D | null = t; o; o = o.parent) if (!o.visible) { const hidden = o; hidden.visible = true; back.push(() => { hidden.visible = false; }); }
      }
      camera.layers.set(WARM_LAYER);
      if (composer) {
        aimSmall();
        renderer.render(scene, camera);
        renderer.setRenderTarget(null);
      } else {
        renderer.setViewport(0, 0, 2, 2); renderer.setScissor(0, 0, 2, 2); renderer.setScissorTest(true);
        renderer.render(scene, camera);
        renderer.setScissorTest(false); renderer.setViewport(0, 0, size.w, size.h); renderer.setScissor(0, 0, size.w, size.h);
      }
      camera.layers.mask = layers;
      back.reverse().forEach((f) => f());
    },
    async compile(root) {
      aimSmall();
      const ready = renderer.compileAsync(root, camera, scene);
      renderer.setRenderTarget(null);
      await ready.catch(() => undefined);
      // Asking a new look for its settings waits for everything the chip still has to do. So ask while it is idle.
      for (const look of renderer.info.programs ?? []) {
        if (known.has(look)) continue;
        known.add(look);
        if (performance.now() - rest > 8) { await new Promise((r) => setTimeout(r, 0)); rest = performance.now(); }
        look.getUniforms(); look.getAttributes();
      }
    },
    draw(moving = false) {
      grain.value = Math.random() * 60;
      onTheMove = moving;
      paint();
      timeIt();
      still = 0;
      if (!chosen && !beatAt && !stopped) { beatAt = performance.now(); requestAnimationFrame(beat); }
    },
    resize(w, h) { size = { w, h }; applySize(); },
    busy(on) { if (!on) builtBy = 0; else if (!builtBy) builtBy = performance.now() + 6000; else return; beats = []; times = []; pace = 0; warmUp = 4; },
    async settle() {
      const until = performance.now() + 1500;
      while (!chosen && !stopped && (composer || full() * scale > floor() * 1.01) && performance.now() < until) {
        const took: number[] = [];
        for (let i = 0; i < 4; i++) { const from = performance.now(); paint(); await drawn(renderer); if (i) took.push(performance.now() - from); }
        const typical = took.sort((a, b) => a - b)[1]!;
        Object.assign(globalThis, { nebulaDrawMs: Math.round(typical * 10) / 10 });
        if (typical <= most * (composer ? 1.25 : 1.05)) break;
        const glow = composer !== null;
        lighten(false, true);
        if (glow) await this.compile(scene);
      }
    },
  };
}

let dot: THREE.Texture | null = null;
export function softDot(): THREE.Texture {
  if (dot) return dot;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const wash = g.createRadialGradient(64, 64, 18, 64, 64, 64);
  wash.addColorStop(0, 'rgb(255 255 255 / 0.9)');
  wash.addColorStop(1, 'rgb(255 255 255 / 0)');
  g.fillStyle = wash;
  g.fillRect(0, 0, 128, 128);
  return (dot = new THREE.CanvasTexture(c));
}
