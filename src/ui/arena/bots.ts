import * as THREE from 'three';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { Alliance } from '../../sim/biobuzz';
import { BUILDS, type Paint, type Spec } from '../../sim/arena/builds';
import { ARM } from '../../sim/arena/physics';
import { contactShadow } from '../three/base';

/* Puts a robot together from the kit of parts in robot-arena.glb, as picked in the Garage. The parts are our own
   designs: art/scenes/robot_arena.py draws them. Paint and trim are grey in the picture and coloured here. */

export interface Bot {
  root: THREE.Group;
  /** The part that turns to face the HIVE, on a robot with a turret. */
  head: THREE.Object3D | null;
  /** Where the balls it holds sit, in the order they came in. */
  seats: readonly THREE.Vector3[];
  /** Lifts the arm, from 0 down to 1 up. */
  arm(up: number): void;
  wheels: readonly THREE.Object3D[];
  roller: THREE.Object3D;
  /** What spins to launch, and what feeds it. */
  fly: THREE.Object3D; feeder: THREE.Object3D | null;
}

/** The grey the paint was baked in, as light. A picked colour is divided by it. */
const GREY = 0.323;
const paintOf = (name: Paint) => new THREE.Color(getComputedStyle(document.documentElement).getPropertyValue(`--paint-${name}`).trim()).multiplyScalar(1 / GREY);
const seat = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
/** On the clear ramp, two by two, under the launcher. The turret's sit in a tray under its ring. */
const RAMP = [seat(-0.037, 0.197, -0.097), seat(0.037, 0.197, -0.097), seat(-0.037, 0.147, -0.147), seat(0.037, 0.147, -0.147)];
const TRAY = [seat(-0.041, 0.166, 0.062), seat(0.041, 0.166, 0.062), seat(-0.041, 0.166, -0.02), seat(0.041, 0.166, -0.02)];
/** Where the arm's cross bar rests in the model, metres. */
const REST = 0.3;

export function makeBot(model: GLTF, who: Alliance, spec: Spec, fade: (m: THREE.Material) => void, tint?: string): Bot {
  const root = new THREE.Group(), own = new Map<THREE.Material, THREE.Material>();
  const team = new THREE.Color(getComputedStyle(document.documentElement).getPropertyValue(who === 'red' ? '--sign-red' : '--sign-blue').trim());
  const dress = (from: THREE.Material): THREE.Material => {
    let m = own.get(from);
    if (m) return m;
    own.set(from, (m = from.clone()));
    if (m instanceof THREE.MeshStandardMaterial) {
      if (m.name.endsWith('-paint')) m.color.copy(tint ? new THREE.Color(getComputedStyle(document.documentElement).getPropertyValue(tint).trim()).multiplyScalar(1 / GREY) : paintOf(spec.paint));
      if (m.name.endsWith('-trim')) m.color.copy(tint ? new THREE.Color(getComputedStyle(document.documentElement).getPropertyValue(`${tint}-lit`).trim()).multiplyScalar(1 / GREY) : paintOf(spec.trim));
      if (m.name.endsWith('-sign')) m.color.copy(team).multiplyScalar(1 / GREY);
      if (m.name === 'led_team') { m.emissive.copy(team); m.emissiveIntensity = 3; }
    }
    fade(m);
    return m;
  };
  const take = (name: string, into: THREE.Object3D = root): THREE.Object3D => {
    const o = model.scene.getObjectByName(name)!.clone(true);
    o.traverse((x) => { if (x instanceof THREE.Mesh) x.material = dress(x.material as THREE.Material); });
    into.add(o);
    return o;
  };
  /** A part that turns about a point that is not its middle. Packing the model moves each part's own zero to its middle. */
  const hinge = (y: number, z: number, into: THREE.Object3D, ...parts: string[]) => {
    const g = new THREE.Group();
    g.position.set(0, y, z);
    into.add(g);
    return { g, parts: parts.map((n) => { const p = take(n, g); p.position.y -= y; p.position.z -= z; return p; }) };
  };

  const wheels = ['fl', 'fr', 'bl', 'br'].map((w) => take(`${spec.drive === 'tank' ? 'grip' : 'mec'}_${w}`));
  for (const n of ['core', `body_${spec.make}`, `frame_${spec.intake}`, 'mast']) take(n);
  const roller = take(`roll_${spec.intake}`);
  let head: THREE.Object3D | null = null, fly: THREE.Object3D, feeder: THREE.Object3D | null = null;
  if (spec.turret) { take('ring'); const h = hinge(0.238, 0, root, 'head', 'fly_head'); head = h.g; fly = h.parts[1]!; }
  else { take(`tower_${spec.launcher}`); fly = take(`fly_${spec.launcher}`); feeder = take('feeder'); }

  // Two pairs of rails slide up, one inside the other, and the claw folds down from them to hold a ball out in front.
  const big = BUILDS[spec.make].half / 0.2286;
  root.scale.setScalar(big);
  const low = take('stage'), high = take('stage'), bar = take('carriage'), claw = hinge(REST, -0.198, root, 'claw').g;
  high.scale.x *= 0.985;
  const lowY = low.position.y, barY = bar.position.y;
  const arm = (up: number) => {
    const rise = (ARM.down + (ARM.up - ARM.down) * up) / big - REST;
    low.position.y = lowY + rise * 0.5;
    high.position.y = lowY + rise;
    bar.position.y = barY + rise;
    claw.position.y = REST + rise;
    claw.rotation.x = (1 - Math.min(1, up * 1.6)) * 1.47;
  };
  arm(0);
  const shade = contactShadow(0.44, 0.46);
  shade.position.y = 0.003;
  root.add(shade);
  return { root, head, seats: spec.turret ? TRAY : RAMP, arm, wheels, roller, fly, feeder };
}
