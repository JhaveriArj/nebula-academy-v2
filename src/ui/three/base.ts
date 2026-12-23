import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { giveUpOn3d } from './capable';

/* What both 3D scenes share: a renderer, one hard sun, model loading, and a frame-rate watch. */

const loader = new GLTFLoader();
export const model = (name: string): Promise<GLTF> => loader.loadAsync(`${import.meta.env.BASE_URL}3d/${name}.glb`);

export function makeRenderer(host: HTMLElement): THREE.WebGLRenderer {
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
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

/** Counts frames while a scene is moving. Drops the resolution first, then asks for pictures. */
export function watchFrameRate(renderer: THREE.WebGLRenderer, onGiveUp: () => void) {
  let from = 0;
  let frames = 0;
  let slow = 0;
  return (now: number): void => {
    if (now - from > 1200) {
      const fps = from && now - from < 1500 ? (frames * 1000) / (now - from) : 60;
      (globalThis as { nebulaFps?: number }).nebulaFps = Math.round(fps);
      slow = fps < 30 ? slow + 1 : 0;
      if (fps < 45 && renderer.getPixelRatio() > 1) renderer.setPixelRatio(1);
      if (slow >= 3) { giveUpOn3d(); onGiveUp(); }
      from = now;
      frames = 0;
    }
    frames++;
  };
}
