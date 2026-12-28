import * as THREE from 'three';
import type { Power } from '../../sim/arena/battle';
import type { Shown } from '../../sim/arena/world';

/* What Battle adds to the picture: the power-up in the middle, what a robot is carrying, and the parts that
   jump off a stunned robot and snap back. Every power-up has its own shape and colour, and its name over it. */

export const POWER_COLOR: Record<Power, number> = { speed: 0xffd24a, shield: 0x6fb8ff, magnet: 0xff6f9c, mega: 0x7dffc0 };

export interface BattleLook {
  /** Draws this moment. `at` is where each robot is now. */
  show(b: Shown, at: readonly { x: number; z: number; heading: number }[], bodies: readonly { root: THREE.Object3D }[], time: number, calm: boolean): void;
}

function shape(p: Power): THREE.Group {
  const g = new THREE.Group(), skin = new THREE.MeshStandardMaterial({ color: POWER_COLOR[p], emissive: POWER_COLOR[p], emissiveIntensity: 0.55, roughness: 0.35 });
  const add = (geo: THREE.BufferGeometry, x = 0, y = 0, rz = 0, m: THREE.Material = skin) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, 0); o.rotation.z = rz; g.add(o); return o; };
  if (p === 'speed') {
    // Two arrow heads, one behind the other.
    for (const x of [-0.05, 0.05]) { const s = new THREE.Shape([[-0.05, -0.09], [0.01, -0.09], [0.07, 0], [0.01, 0.09], [-0.05, 0.09], [0.01, 0]].map(([u, v]) => new THREE.Vector2(u, v))); add(new THREE.ExtrudeGeometry(s, { depth: 0.04, bevelEnabled: false }), x, 0).position.z = -0.02; }
  } else if (p === 'shield') {
    const s = new THREE.Shape(); s.moveTo(0, 0.1); s.lineTo(0.085, 0.07); s.lineTo(0.085, -0.01); s.quadraticCurveTo(0.07, -0.08, 0, -0.115); s.quadraticCurveTo(-0.07, -0.08, -0.085, -0.01); s.lineTo(-0.085, 0.07); s.closePath();
    add(new THREE.ExtrudeGeometry(s, { depth: 0.035, bevelEnabled: true, bevelSize: 0.008, bevelThickness: 0.008, bevelSegments: 2 })).position.z = -0.018;
  } else if (p === 'magnet') {
    add(new THREE.TorusGeometry(0.07, 0.026, 12, 28, Math.PI), 0, 0.0);
    const tip = new THREE.MeshStandardMaterial({ color: 0xf3f5f8, roughness: 0.4 });
    for (const s of [-1, 1]) { add(new THREE.CylinderGeometry(0.026, 0.026, 0.05, 14), s * 0.07, -0.025); add(new THREE.CylinderGeometry(0.027, 0.027, 0.035, 14), s * 0.07, -0.066, 0, tip); }
  } else {
    add(new THREE.IcosahedronGeometry(0.075, 1));
    for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2, c = add(new THREE.ConeGeometry(0.018, 0.05, 8), Math.cos(a) * 0.095, Math.sin(a) * 0.095, a - Math.PI / 2); c.castShadow = false; }
  }
  return g;
}

export function createBattleLook(world: THREE.Object3D, tag: (text: string) => THREE.Texture, names: Record<Power, string>): BattleLook {
  const root = new THREE.Group();
  root.visible = false;
  world.add(root);
  const kinds = Object.keys(POWER_COLOR) as Power[];
  const shapes = new Map(kinds.map((p) => { const g = shape(p); const label = new THREE.Sprite(new THREE.SpriteMaterial({ map: tag(names[p]), depthWrite: false })); label.scale.set(0.5, 0.125, 1); label.position.y = 0.22; const whole = new THREE.Group(); whole.add(g, label); whole.visible = false; root.add(whole); return [p, { whole, spin: g }]; }));
  const glow = (color: number, opacity: number) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide });
  const pad = new THREE.Mesh(new THREE.RingGeometry(0.17, 0.21, 40), glow(0xffffff, 0.8));
  pad.rotation.x = -Math.PI / 2; pad.position.y = 0.012;
  root.add(pad);
  const worn = [0, 1].map(() => {
    const bubble = new THREE.Mesh(new THREE.SphereGeometry(0.36, 28, 18), glow(POWER_COLOR.shield, 0.2)), ring = new THREE.Mesh(new THREE.RingGeometry(0.33, 0.37, 44), glow(0xffffff, 0.85));
    ring.rotation.x = -Math.PI / 2;
    const stars = new THREE.Group();
    for (let i = 0; i < 4; i++) { const s = new THREE.Mesh(new THREE.OctahedronGeometry(0.03), new THREE.MeshBasicMaterial({ color: 0xffd24a })); s.position.set(Math.cos((i / 4) * 6.28) * 0.2, 0, Math.sin((i / 4) * 6.28) * 0.2); stars.add(s); }
    root.add(bubble, ring, stars);
    return { bubble, ring, stars };
  });
  /** Where each part of a robot belongs, kept while it is apart. */
  const homes = new WeakMap<THREE.Object3D, { part: THREE.Object3D; at: THREE.Vector3; way: THREE.Vector3 }[]>();
  function apart(root: THREE.Object3D, k: number): void {
    let list = homes.get(root);
    if (!list) {
      if (k <= 0) return;
      // Go down until there is a level with enough parts to come apart.
      let from: THREE.Object3D = root;
      while (from.children.length === 1) from = from.children[0]!;
      const box = new THREE.Box3(), mid = new THREE.Vector3();
      list = from.children.filter((c) => c.visible && c.renderOrder !== 1 && c.type !== 'Sprite').slice(0, 40).map((part, i) => { box.setFromObject(part).getCenter(mid); const way = root.worldToLocal(mid.clone()).normalize(); way.y = Math.abs(way.y) + 0.35 + (i % 3) * 0.15; return { part, at: part.position.clone(), way: way.normalize() }; });
      homes.set(root, list);
    }
    for (const { part, at, way } of list) part.position.copy(at).addScaledVector(way, k * 0.13);
    if (k <= 0) homes.delete(root);
  }
  return {
    show(b, at, bodies, time, calm) {
      const f = b.battle;
      root.visible = !!f;
      bodies.forEach((body, i) => {
        const left = f ? b.robots[i]?.stun ?? 0 : 0, since = 2 - left;
        // Out in a tenth of a second, a slow float, then back with a snap.
        apart(body.root, left <= 0 ? 0 : since < 0.1 ? since / 0.1 : left < 0.16 ? left / 0.16 : 1);
      });
      if (!f) return;
      for (const [p, { whole, spin }] of shapes) {
        whole.visible = f.waiting?.power === p;
        if (whole.visible) { whole.position.set(f.waiting!.x, 0.26 + (calm ? 0 : Math.sin(time * 3) * 0.025), f.waiting!.z); spin.rotation.y = calm ? 0 : time * 1.8; pad.position.x = f.waiting!.x; pad.position.z = f.waiting!.z; pad.material.color.setHex(POWER_COLOR[p]); }
      }
      pad.visible = !!f.waiting;
      worn.forEach(({ bubble, ring, stars }, i) => {
        const w = f.worn[i], p = at[i], stunned = (b.robots[i]?.stun ?? 0) > 0;
        bubble.visible = !!w && !!p && (w.power === 'shield' || (w.safe && !stunned));
        ring.visible = !!w?.power && !!p;
        stars.visible = stunned && !!p;
        if (!p || !w) return;
        bubble.position.set(p.x, 0.17, p.z); ring.position.set(p.x, 0.015, p.z); stars.position.set(p.x, 0.52, p.z);
        // A safe robot blinks slowly. A shield is steady.
        bubble.material.opacity = w.power === 'shield' ? 0.17 : calm ? 0.12 : 0.1 + 0.06 * Math.sin(time * 6);
        if (w.power) ring.material.color.setHex(POWER_COLOR[w.power]);
        ring.scale.setScalar(w.power === 'magnet' && !calm ? 1.9 - ((time * 1.4) % 1) * 0.9 : 1);
        if (!calm) stars.rotation.y = time * 4;
      });
    },
  };
}
