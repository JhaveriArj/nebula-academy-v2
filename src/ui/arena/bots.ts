import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { Alliance } from '../../sim/biobuzz';
import { BUILDS, type Make } from '../../sim/arena/builds';
import { ARM } from '../../sim/arena/physics';
import { contactShadow } from '../three/base';

/* The three robots you can drive. The quick one is the club robot with its arm off. The other two are built here
   from its wheels, pick-up and launcher wheels plus plain shapes. All are our own designs. */

export interface Bot {
  root: THREE.Group;
  /** Everything that dips and leans on the wheels. */
  sprung: THREE.Group;
  /** The part that turns to face the HIVE, on the turret robot. */
  head: THREE.Object3D | null;
  /** Balls ride under the turret on that robot, side by side, and in an open hopper on the others. */
  tucked: boolean;
  /** Lifts the arm, from 0 down to 1 up. */
  arm(up: number): void;
  part(name: string): THREE.Object3D | null;
}

const RED = 0xff5a2a, BLUE = 0x2f7dff;

export function makeBot(model: GLTF, who: Alliance, make: Make, fade: (m: THREE.Material, swap: boolean) => void): Bot {
  const root = new THREE.Group(), sprung = new THREE.Group();
  const source = model.scene;
  const parts = new Map<string, THREE.Object3D>();
  // The computer's side is blue: the model's red and blue trade places.
  const own = new Map<THREE.Material, THREE.Material>();
  const blue = (o: THREE.Object3D) => {
    if (who === 'red') return;
    o.traverse((x) => {
      if (!(x instanceof THREE.Mesh)) return;
      const from = x.material as THREE.Material;
      let mine = own.get(from);
      if (!mine) {
        mine = from.clone();
        if (/^led_(warm|flare)/.test(from.name) && mine instanceof THREE.MeshStandardMaterial) mine.emissive.set(0x4d8dff);
        fade(mine, true);
        own.set(from, mine);
      }
      x.material = mine;
    });
  };
  const take = (name: string, into: THREE.Object3D): THREE.Object3D => {
    const o = source.getObjectByName(name)!.clone(true);
    blue(o);
    parts.set(name, o);
    into.add(o);
    return o;
  };
  const paint = (color: number, roughness: number, metalness: number, glow = 0) => {
    const m = new THREE.MeshStandardMaterial({ color, roughness, metalness, envMapIntensity: 1.1 });
    if (glow) { m.emissive.set(color); m.emissiveIntensity = glow; }
    if (who === 'blue') fade(m, false);
    return m;
  };
  const team = who === 'red' ? RED : BLUE;
  const coat = paint(team, 0.42, 0.1), dark = paint(0x20242e, 0.62, 0.35), metal = paint(0xb9c0cc, 0.32, 0.9), rubber = paint(0x14161b, 0.9, 0), lamp = paint(team, 0.4, 0, 2.2), gold = paint(0xe0a63a, 0.35, 0.8);
  const put = (into: THREE.Object3D, shape: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) => {
    const o = new THREE.Mesh(shape, m);
    o.position.set(x, y, z); o.rotation.set(rx, ry, rz);
    o.castShadow = o.receiveShadow = true;
    into.add(o);
    return o;
  };
  const box = (w: number, h: number, d: number, r = 0.008) => new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2.1, h / 2.1, d / 2.1));
  const rod = (r: number, long: number, sides = 16) => new THREE.CylinderGeometry(r, r, long, sides);

  root.add(sprung);
  for (const w of ['wheel_fl', 'wheel_fr', 'wheel_bl', 'wheel_br']) take(w, root);
  let head: THREE.Object3D | null = null;

  if (make === 'quick') {
    for (const n of ['body', 'intake', 'feeder', 'flap', 'flywheel_1', 'flywheel_2']) take(n, sprung);
    root.scale.setScalar(BUILDS.quick.half / 0.2286);
  } else {
    take('intake', sprung);
    // Side rails, deck and cross bars.
    for (const s of [-1, 1]) {
      put(sprung, box(0.024, 0.05, 0.42), metal, s * 0.166, 0.075, 0);
      put(sprung, box(0.012, 0.05, 0.42), dark, s * 0.148, 0.115, 0);
    }
    put(sprung, box(0.31, 0.012, 0.3), dark, 0, 0.1, 0.05);
    put(sprung, box(0.3, 0.045, 0.02), metal, 0, 0.075, 0.2);
    // The ramp balls ride up from the pick-up.
    put(sprung, box(0.26, 0.006, 0.17), metal, 0, 0.15, -0.09, 0.72);
    // A motor for each wheel, a battery, and the box of electronics with its two lights.
    for (const x of [-0.105, 0.105]) for (const z of [-0.15, 0.15]) { put(sprung, rod(0.018, 0.075), metal, x, 0.062, z, 0, 0, Math.PI / 2); put(sprung, rod(0.02, 0.022), gold, x * 0.72, 0.062, z, 0, 0, Math.PI / 2); }
    put(sprung, box(0.13, 0.05, 0.065), dark, 0, 0.132, 0.155); put(sprung, box(0.09, 0.052, 0.03, 0.003), coat, 0, 0.132, 0.155);
    for (const x of [-0.03, 0.03]) put(sprung, rod(0.005, 0.004), lamp, x, 0.132, 0.189, Math.PI / 2);
    if (make === 'steady') {
      // Bumpers all round, armour over the wheels, and a big hopper.
      for (const s of [-1, 1]) {
        put(sprung, box(0.034, 0.075, 0.45, 0.016), coat, s * 0.222, 0.115, 0);
        put(sprung, box(0.09, 0.012, 0.44, 0.005), dark, s * 0.2, 0.16, 0);
        put(sprung, box(0.012, 0.012, 0.36, 0.004), lamp, s * 0.236, 0.158, 0);
        put(sprung, box(0.014, 0.19, 0.27), coat, s * 0.128, 0.25, 0.045);
        for (const z of [-0.05, 0.05, 0.14]) put(sprung, rod(0.011, 0.016, 6), metal, s * 0.137, 0.3, z, 0, 0, Math.PI / 2);
        put(sprung, box(0.02, 0.26, 0.02), metal, s * 0.128, 0.24, -0.1);
      }
      put(sprung, box(0.44, 0.075, 0.034, 0.016), coat, 0, 0.115, 0.215);
      put(sprung, box(0.25, 0.18, 0.012), dark, 0, 0.24, 0.175, -0.12);
      put(sprung, box(0.25, 0.012, 0.2), dark, 0, 0.2, 0.07, 0.2);
      for (const n of ['flywheel_1', 'flywheel_2', 'feeder', 'flap']) take(n, sprung);
      put(sprung, box(0.18, 0.05, 0.05), dark, 0, 0.345, 0.15);
      put(sprung, box(0.13, 0.012, 0.006, 0.003), lamp, 0, 0.35, 0.178);
      put(sprung, rod(0.007, 0.16), metal, 0.1, 0.42, 0.14);
      put(sprung, new THREE.SphereGeometry(0.014, 12, 10), lamp, 0.1, 0.505, 0.14);
    } else {
      for (const s of [-1, 1]) {
        put(sprung, box(0.014, 0.05, 0.45, 0.006), coat, s * 0.232, 0.12, 0);
        for (const z of [-0.12, 0.17]) put(sprung, box(0.016, 0.12, 0.016), metal, s * 0.13, 0.165, z);
      }
      put(sprung, box(0.45, 0.05, 0.014, 0.006), coat, 0, 0.12, 0.225);
      put(sprung, box(0.3, 0.01, 0.31), dark, 0, 0.225, 0.02);
      // The ring it turns on, with gear teeth.
      put(sprung, new THREE.TorusGeometry(0.128, 0.011, 10, 48), gold, 0, 0.238, 0, Math.PI / 2);
      const teeth = new THREE.InstancedMesh(new THREE.BoxGeometry(0.008, 0.014, 0.012), gold, 40), at = new THREE.Object3D();
      for (let i = 0; i < 40; i++) { const a = (i / 40) * Math.PI * 2; at.position.set(Math.cos(a) * 0.142, 0.238, Math.sin(a) * 0.142); at.rotation.y = -a; at.updateMatrix(); teeth.setMatrixAt(i, at.matrix); }
      sprung.add(teeth);
      head = new THREE.Group();
      head.position.set(0, 0.246, 0);
      sprung.add(head);
      put(head, rod(0.118, 0.014, 40), dark, 0, 0.004, 0);
      for (const s of [-1, 1]) {
        put(head, box(0.01, 0.15, 0.19), coat, s * 0.084, 0.085, 0.005);
        put(head, box(0.014, 0.014, 0.16, 0.005), lamp, s * 0.084, 0.162, 0.005);
      }
      // The barrel: two wheels squeeze the ball out along a curved hood.
      const wheels = (x: number, name: string) => { const g = new THREE.Group(); g.position.set(x, 0.1, -0.02); put(g, rod(0.042, 0.03, 28), rubber, 0, 0, 0); put(g, rod(0.026, 0.034, 20), metal, 0, 0, 0); for (let i = 0; i < 3; i++) put(g, box(0.06, 0.036, 0.006, 0.002), gold, 0, 0, 0, 0, (i * Math.PI) / 3); g.rotation.z = Math.PI / 2; parts.set(name, g); head!.add(g); };
      wheels(0, 'flywheel_1');
      put(head, new THREE.CylinderGeometry(0.1, 0.1, 0.13, 20, 1, true, Math.PI * 0.62, Math.PI * 0.6), dark, 0, 0.095, 0.01, 0, 0, Math.PI / 2).material = Object.assign(paint(0x20242e, 0.5, 0.4), { side: THREE.DoubleSide });
      put(head, rod(0.02, 0.05, 20), metal, 0, 0.17, 0.06, 0.4);
      put(head, rod(0.014, 0.054, 20), lamp, 0, 0.172, 0.06, 0.4);
    }
  }
  /* The arm: a mast that grows out of the front, and a fork that holds one ball over a FLOWER. */
  const { half } = BUILDS[make], big = root.scale.x;
  const mast = new THREE.Group();
  mast.scale.setScalar(1 / big);
  sprung.add(mast);
  const rails = [-1, 1].map((s) => { put(mast, box(0.02, 0.2, 0.02), dark, s * 0.075, 0.23, -half + 0.05); return put(mast, new THREE.BoxGeometry(0.012, 1, 0.012), metal, s * 0.075, 0.3, -half + 0.05); });
  const fork = new THREE.Group();
  mast.add(fork);
  put(fork, box(0.17, 0.022, 0.02), coat, 0, 0, 0);
  const prongs = [-1, 1].map((s) => put(fork, new THREE.BoxGeometry(0.012, 0.016, 1), metal, s * 0.056, 0, 0));
  const claw = put(fork, new THREE.TorusGeometry(0.052, 0.007, 8, 28, Math.PI * 1.7), lamp, 0, -0.012, 0, -Math.PI / 2, 0, -Math.PI * 0.35);
  const arm = (up: number) => {
    const y = ARM.down + (ARM.up - ARM.down) * up, out = 0.01 + (ARM.out + 0.05) * Math.min(1, up * 1.6);
    mast.visible = up > 0.01;
    for (const r of rails) { r.scale.y = Math.max(0.02, y - 0.2); r.position.y = 0.2 + (y - 0.2) / 2; }
    fork.position.set(0, y, -half + 0.05);
    for (const p of prongs) { p.scale.z = out; p.position.z = -out / 2; }
    claw.position.z = -out;
  };
  arm(0);
  const shade = contactShadow(0.44, 0.46);
  shade.position.y = 0.003;
  root.add(shade);
  return { root, sprung, head, arm, tucked: make === 'turret', part: (n) => parts.get(n) ?? null };
}
