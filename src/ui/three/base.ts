import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { giveUpOn3d } from './capable';

/* What both 3D scenes share: a renderer, one hard sun, model loading, sizing, and a watch on how long drawing takes. */

const loader = new GLTFLoader();
export const model = (name: string): Promise<GLTF> => loader.loadAsync(`${import.meta.env.BASE_URL}3d/${name}.glb`);

export function makeRenderer(host: HTMLElement): THREE.WebGLRenderer {
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.domElement.setAttribute('aria-hidden', 'true');
  host.append(renderer.domElement);
  return renderer;
}

/** A small studio for metal to reflect: dark, with one bright panel on the sun's side. */
export function reflections(renderer: THREE.WebGLRenderer, floor: number, panel: number): THREE.Texture {
  const room = new THREE.Scene();
  const box = (w: number, h: number, x: number, y: number, z: number, level: number) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(level, level, level), side: THREE.DoubleSide }));
    m.position.set(x, y, z);
    m.lookAt(0, 0, 0);
    room.add(m);
  };
  room.background = new THREE.Color(floor, floor * 1.05, floor * 1.15);
  box(6, 4, -5, 4, 2, panel);
  box(8, 2, 5, 2, -4, panel * 0.25);
  box(12, 12, 0, 7, 0, panel * 0.12);
  const maker = new THREE.PMREMGenerator(renderer);
  const map = maker.fromScene(room, 0.03).texture;
  maker.dispose();
  return map;
}

export function sun(size: number, strength: number): THREE.DirectionalLight {
  const light = new THREE.DirectionalLight(0xffffff, strength);
  light.position.set(-size * 0.8, size * 1.5, size * 0.7);
  light.castShadow = true;
  light.shadow.mapSize.set(2048, 2048);
  light.shadow.bias = -0.0004;
  light.shadow.normalBias = 0.02;
  Object.assign(light.shadow.camera, { left: -size, right: size, top: size, bottom: -size, near: 0.1, far: size * 5 });
  return light;
}

export const shadows = (root: THREE.Object3D): void => root.traverse((o) => { if (o instanceof THREE.Mesh) { o.castShadow = true; o.receiveShadow = true; } });

export function dispose(scene: THREE.Scene, renderer: THREE.WebGLRenderer): void {
  scene.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    (o.geometry as THREE.BufferGeometry).dispose();
    for (const m of [o.material].flat() as THREE.Material[]) m.dispose();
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
 * changed are ignored and `drawNow` must draw before it returns.
 */
export function fit(host: HTMLElement, renderer: THREE.WebGLRenderer, drawNow: (width: number, height: number) => void): () => void {
  let width = 0;
  let height = 0;
  const observer = new ResizeObserver(([entry]) => {
    const w = Math.floor(entry!.contentRect.width);
    const h = Math.floor(entry!.contentRect.height);
    if (!w || !h || (w === width && h === height)) return;
    width = w;
    height = h;
    renderer.setSize(w, h, false);
    drawNow(w, h);
  });
  observer.observe(host);
  return () => observer.disconnect();
}

/** Longer than this and 60 frames a second is out of reach. */
const SMOOTH_MS = 14;
/** Longer than this and it cannot manage 30, so pictures are better. */
const TOO_SLOW_MS = 30;
const SAMPLES = 9;

/**
 * Times how long drawing takes, from handing a frame to the graphics chip until it is done. How
 * often frames are asked for says nothing: a scene that is standing still is not slow.
 * Call it right after rendering. It lowers the resolution first, then asks for pictures.
 */
export function watchDrawTime(renderer: THREE.WebGLRenderer, redraw: () => void, onGiveUp: () => void): () => void {
  const gl = renderer.getContext() as WebGL2RenderingContext;
  let waiting = false;
  let skip = 3; // The first frames also compile and upload, which happens once.
  let times: number[] = [];
  let slowRounds = 0;

  function judge(): void {
    const typical = times.sort((a, b) => a - b)[SAMPLES >> 1]!;
    times = [];
    (globalThis as { nebulaDrawMs?: number }).nebulaDrawMs = Math.round(typical * 10) / 10;
    if (typical <= SMOOTH_MS) { slowRounds = 0; return; }
    if (++slowRounds < 2) return;
    slowRounds = 0;
    const ratio = renderer.getPixelRatio();
    if (ratio > 1) { renderer.setPixelRatio(Math.max(1, ratio * 0.75)); redraw(); }
    else if (typical > TOO_SLOW_MS) { giveUpOn3d(); onGiveUp(); }
  }

  return () => {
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
  };
}
