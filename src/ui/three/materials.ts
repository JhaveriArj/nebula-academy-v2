import * as THREE from 'three';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';

/* Puts the baked textures on a model. art/scenes/bake.py makes them: one sheet of colour, one of
   shadow + roughness + metal, and a small repeating grain. They are files beside the model because
   loading them from inside it would need a looser security policy. */

const files = new THREE.TextureLoader();
/** `across`: makes a square picture smaller, for a computer with little memory. */
/** Unpacked away from the page: a big picture unpacked while it is sent to the graphics chip stops everything
    for a tenth of a second. `flip` is which way up the shape it goes on expects it. */
export async function loadPicture(name: string, flip = true, across = 0): Promise<THREE.Texture> {
  const url = `${import.meta.env.BASE_URL}3d/${name}.webp`;
  try {
    const file = await (await fetch(url)).blob();
    const map = new THREE.Texture(await createImageBitmap(file, { imageOrientation: flip ? 'flipY' : 'from-image', premultiplyAlpha: 'none', colorSpaceConversion: 'none', ...(across ? { resizeWidth: across, resizeHeight: across, resizeQuality: 'high' as const } : {}) }) as unknown as HTMLImageElement);
    map.flipY = false;
    map.needsUpdate = true;
    return map;
  } catch {
    const map = await files.loadAsync(url);
    map.flipY = flip;
    return map;
  }
}

const GRAINS = ['brushed', 'plastic', 'rubber'] as const;
/** The models store 64 tiles of grain across 0 to 1, 40 mm each. */
const GRAIN_TILES = 64;
const GRAIN_DEPTH = { brushed: 0.35, plastic: 0.45, rubber: 0.8 } as const;

export type Grain = Record<(typeof GRAINS)[number], THREE.Texture>;

export async function loadGrain(renderer: THREE.WebGLRenderer): Promise<Grain> {
  const maps = await Promise.all(GRAINS.map((g) => loadPicture(`grain-${g}`)));
  for (const t of maps) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(GRAIN_TILES, GRAIN_TILES);
    t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  }
  return { brushed: maps[0]!, plastic: maps[1]!, rubber: maps[2]! };
}

async function sheet(name: string, renderer: THREE.WebGLRenderer, across: number): Promise<{ color: THREE.Texture; orm: THREE.Texture }> {
  const [color, orm] = await Promise.all([loadPicture(`${name}-color`, false, across), loadPicture(`${name}-orm`, false, across)]);
  color.colorSpace = THREE.SRGBColorSpace;
  for (const t of [color, orm]) {
    t.channel = 1;
    t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  }
  return { color, orm };
}

const GLASS: Record<string, [color: number, opacity: number, rough: number]> = {
  clear: [0xe4eef4, 0.16, 0.05], smoke: [0x56616c, 0.42, 0.08], edge: [0xcfe6f2, 0.6, 0.2], skin: [0xe9eff3, 0.34, 0.22],
};
const GLOW: Record<string, [color: number, strength: number]> = {
  led_warm: [0xffb27a, 6], led_team: [0xffffff, 3], led_green: [0x49f08b, 5], led_blue: [0x5ab4ff, 5], led_flare: [0xff7a3c, 6],
};

/** Replaces the plain materials in a model with the baked ones. `name` is the texture sheet's. */
export async function dress(gltf: GLTF, name: string, renderer: THREE.WebGLRenderer, grain: Grain, floorName?: string, across = 0): Promise<GLTF> {
  const [{ color, orm }, floorMap] = await Promise.all([sheet(name, renderer, across), floorName ? loadPicture(floorName, false, across ? 2048 : 0) : null]);
  const made = new Map<string, THREE.Material>();
  const material = (kind: string): THREE.Material => {
    const glass = GLASS[kind];
    if (glass) return new THREE.MeshPhysicalMaterial({ color: glass[0], opacity: glass[1], roughness: glass[2], metalness: 0, transparent: true, depthWrite: false, side: THREE.DoubleSide, envMapIntensity: 1.4 });
    const glow = GLOW[kind];
    if (glow) return new THREE.MeshStandardMaterial({ color: 0x000000, emissive: glow[0], emissiveIntensity: glow[1] });
    if (kind === 'lens') return new THREE.MeshPhysicalMaterial({ color: 0x0a0f18, roughness: 0.08, clearcoat: 1 });
    if (kind === 'floor' && floorMap) {
      floorMap.colorSpace = THREE.SRGBColorSpace;
      floorMap.channel = 1;
      floorMap.anisotropy = renderer.capabilities.getMaxAnisotropy();
      return new THREE.MeshStandardMaterial({ map: floorMap, roughness: 0.92, normalMap: grain.rubber, normalScale: new THREE.Vector2(0.5, 0.5) });
    }
    const [base, coat] = kind.split('-');
    const bumps = base === 'brushed' || base === 'plastic' || base === 'rubber' ? base : null;
    const look: THREE.MeshStandardMaterialParameters = {
      map: color, aoMap: orm, roughnessMap: orm, metalnessMap: orm, roughness: 1, metalness: 1,
      ...(bumps ? { normalMap: grain[bumps], normalScale: new THREE.Vector2(GRAIN_DEPTH[bumps], GRAIN_DEPTH[bumps]) } : {}),
    };
    return coat ? new THREE.MeshPhysicalMaterial({ ...look, clearcoat: 0.6, clearcoatRoughness: 0.14 }) : new THREE.MeshStandardMaterial(look);
  };
  gltf.scene.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const kind = (o.material as THREE.Material).name;
    let m = made.get(kind);
    if (!m) { made.set(kind, (m = material(kind))); m.name = kind; }
    (o.material as THREE.Material).dispose();
    o.material = m;
    const clear = kind in GLASS;
    o.castShadow = !clear && !(kind in GLOW) && kind !== 'floor';
    o.receiveShadow = !clear;
    if (clear) o.renderOrder = 2;
  });
  return gltf;
}
