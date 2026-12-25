import * as THREE from 'three';
import { contactShadow } from '../base';
import { Kit, drawing, type At, type Paints } from './kit';

/* The things that make the workshop look used: a shelf of parts, a tool cart, a bench with a test screen, a
   printer at work and a small sweeper. They stand behind Nebula and the robot, in quieter colors, and only a
   few of them move. None of them throws a sharp shadow: they stand far back, and each has a soft one under it. */

const HALF = Math.PI / 2;

export interface Things { group: THREE.Group; tick(t: number, right: number, left: number): void }

export function shopThings(paints: Paints): Things {
  const group = new THREE.Group(), k = new Kit(paints);
  const red = paints.glow(0xff4030, 1.6), green = paints.glow(0x4dff9c, 1.5), warm = paints.glow(0xffc98a, 1.9);

  /** A mecanum wheel standing on its rim, facing +x. */
  const wheel = (at: At, r: number) => {
    k.tube('dark', r * 0.62, r * 0.7, at, [0, 0, HALF]).tube('steel', r * 0.2, r * 0.86, at, [0, 0, HALF]).ring('steel', r * 0.78, r * 0.06, [at[0] + r * 0.34, at[1], at[2]], [0, HALF, 0]);
    for (let i = 0; i < 9; i++) { const a = (i / 9) * Math.PI * 2; k.tube('dark', r * 0.17, r * 0.72, [at[0], at[1] + Math.cos(a) * r * 0.82, at[2] + Math.sin(a) * r * 0.82], [a, 0, HALF - 0.75], 8); }
  };
  /** A spool of wire on its side, facing +x. */
  const spool = (at: At, r: number, paint: 'orange' | 'violet' | 'yellow' | 'red') => k.tube('dark', r, 0.012, [at[0] + 0.05, at[1], at[2]], [0, 0, HALF]).tube('dark', r, 0.012, [at[0] - 0.05, at[1], at[2]], [0, 0, HALF]).tube(paint, r * 0.76, 0.09, at, [0, 0, HALF]).tube('steel', r * 0.2, 0.12, at, [0, 0, HALF]);
  /** An open bin with a sloped front and something in it. */
  const bin = (at: At, paint: 'orange' | 'violet' | 'panel') => { const [x, y, z] = at; k.box(paint, [0.3, 0.012, 0.2], [x, y + 0.006, z]).box(paint, [0.012, 0.15, 0.2], [x - 0.144, y + 0.075, z]).box(paint, [0.3, 0.13, 0.01], [x, y + 0.065, z - 0.095]).box(paint, [0.3, 0.13, 0.01], [x, y + 0.065, z + 0.095]).box(paint, [0.012, 0.075, 0.2], [x + 0.146, y + 0.045, z], [0, 0, -0.25]).box('white', [0.004, 0.028, 0.09], [x + 0.158, y + 0.05, z], [0, 0, -0.25]); };
  const box = (at: At, size: At, paint: 'red' | 'panel' | 'violet' | 'hull', way = 0) => k.box(paint, size, [at[0], at[1] + size[1] / 2, at[2]], [0, way, 0], 0.02).box('dark', [size[0] * 1.02, 0.012, size[2] * 1.02], [at[0], at[1] + size[1] * 0.68, at[2]], [0, way, 0]).box('steel', [0.02, 0.02, size[2] * 0.4], [at[0], at[1] + size[1] + 0.022, at[2]], [0, way, 0]);

  /* The shelf in the corner. */
  const [sx, sz] = [-4.12, -1.55];
  for (const z of [-0.88, 0, 0.88]) for (const x of [-0.24, 0.24]) k.box('steel', [0.035, 1.84, 0.035], [sx + x, 0.92, sz + z], undefined, 0.006);
  for (const y of [0.1, 0.54, 0.98, 1.42, 1.82]) k.box('hull', [0.54, 0.026, 1.8], [sx, y, sz], undefined, 0.006).box('orange', [0.012, 0.045, 1.8], [sx + 0.272, y, sz]);
  box([sx, 0.115, sz - 0.62], [0.34, 0.24, 0.42], 'red'); box([sx + 0.02, 0.115, sz - 0.12], [0.36, 0.2, 0.36], 'panel'); box([sx, 0.115, sz + 0.52], [0.36, 0.28, 0.44], 'hull');
  wheel([sx + 0.05, 0.69, sz - 0.62], 0.13); wheel([sx + 0.05, 0.69, sz - 0.3], 0.13); wheel([sx + 0.05, 0.69, sz + 0.62], 0.13);
  spool([sx + 0.04, 0.65, sz + 0.02], 0.095, 'orange'); spool([sx + 0.04, 0.65, sz + 0.24], 0.095, 'violet'); spool([sx + 0.04, 0.63, sz + 0.42], 0.075, 'yellow');
  (['orange', 'panel', 'violet', 'panel', 'orange', 'violet', 'panel'] as const).forEach((p, i) => bin([sx + 0.05, 0.995, sz - 0.74 + i * 0.245], p));
  box([sx, 1.435, sz - 0.5], [0.34, 0.2, 0.5], 'violet'); wheel([sx, 1.57, sz + 0.1], 0.13); spool([sx, 1.55, sz + 0.5], 0.11, 'orange');
  /* Tools on the end of the shelf. */
  const end = sz + 0.905;
  k.box('dark', [0.5, 1.2, 0.012], [sx, 1.1, end - 0.012]);
  for (let i = 0; i < 4; i++) { const x = sx - 0.17 + i * 0.1, long = 0.3 - i * 0.04; k.box('steel', [0.02, long, 0.01], [x, 1.42 - long / 2, end]).ring('steel', 0.022, 0.007, [x, 1.44, end], undefined, 5).ring('steel', 0.016, 0.006, [x, 1.4 - long, end]); }
  for (let i = 0; i < 3; i++) k.tube((['orange', 'yellow', 'red'] as const)[i]!, 0.016, 0.09, [sx - 0.12 + i * 0.11, 0.9, end + 0.01]).tube('steel', 0.005, 0.14, [sx - 0.12 + i * 0.11, 0.79, end + 0.01]);

  /* A cart with drawers, a drill lying on it and a coil of cable on its side. */
  const [cx, cz] = [-3.1, -0.5];
  k.box('panel', [0.36, 0.52, 0.6], [cx, 0.36, cz], [0, 0.35, 0], 0.02).box('orange', [0.38, 0.02, 0.62], [cx, 0.628, cz], [0, 0.35, 0], 0.008).box('dark', [0.4, 0.022, 0.64], [cx, 0.645, cz], [0, 0.35, 0], 0.01);
  const cart = new THREE.Matrix4().makeRotationY(0.35).setPosition(cx, 0, cz), v = new THREE.Vector3();
  const onCart = (x: number, y: number, z: number): At => { v.set(x, y, z).applyMatrix4(cart); return [v.x, v.y, v.z]; };
  for (const y of [0.2, 0.34, 0.46, 0.55]) k.box('steel', [0.016, 0.016, 0.42], onCart(0.192, y, 0), [0, 0.35, 0], 0.005).box('dark', [0.004, 0.005, 0.58], onCart(0.181, y + 0.045, 0), [0, 0.35, 0]);
  for (const [x, z] of [[-0.14, -0.25], [0.14, -0.25], [-0.14, 0.25], [0.14, 0.25]] as const) k.tube('dark', 0.042, 0.03, onCart(x, 0.042, z), [HALF, 0, 0.35]);
  k.tube('orange', 0.034, 0.15, onCart(0.02, 0.685, -0.12), [HALF, 0, 0.6]).box('dark', [0.04, 0.12, 0.05], onCart(-0.05, 0.672, -0.16), [0, 0.2, 1.4]).tube('steel', 0.007, 0.1, onCart(0.07, 0.685, 0.0), [HALF, 0, 0.6]).tube('white', 0.036, 0.085, onCart(0.02, 0.69, 0.2)).tube('yellow', 0.006, 0.17, onCart(0.03, 0.76, 0.2), [0.2, 0, 0.12]).tube('red', 0.006, 0.17, onCart(0.01, 0.76, 0.205), [-0.12, 0, -0.16]);

  /* On and under the welding bench. */
  k.box('orange', [0.09, 0.07, 0.12], [-2.6, 0.665, -1.66], undefined, 0.012).box('steel', [0.05, 0.05, 0.12], [-2.52, 0.7, -1.66]).tube('steel', 0.007, 0.16, [-2.66, 0.67, -1.66], [HALF, 0, 0]);
  box([-2.36, 0, -1.72], [0.34, 0.22, 0.26], 'red', 0.12); k.tube('dark', 0.15, 0.03, [-1.98, 0.15, -1.62], [HALF, 0, 0]).tube('dark', 0.15, 0.03, [-1.98, 0.15, -1.8], [HALF, 0, 0]).tube('orange', 0.11, 0.16, [-1.98, 0.15, -1.71], [HALF, 0, 0]);
  /* The test screen, next to the printer: the robot from above, and which of its wheels turn. */
  const [mx, mz] = [-0.93, -2.13];
  const stand = new THREE.Group();
  stand.position.set(mx, 0.53, mz); stand.rotation.y = 0.42;
  const view = drawing(256, 192, (g) => { g.fillStyle = 'rgb(12 14 30)'; g.fillRect(0, 0, 256, 192); });
  const show = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.3), new THREE.MeshBasicMaterial({ map: view.map, color: new THREE.Color(1.15, 1.15, 1.15) }));
  show.position.set(0, 0.24, 0.018); show.rotation.x = -0.06;
  stand.add(new Kit(paints).box('dark', [0.2, 0.014, 0.13], [0, 0.007, -0.02], undefined, 0.005).box('dark', [0.03, 0.12, 0.02], [0, 0.07, -0.03]).box('dark', [0.436, 0.336, 0.026], [0, 0.24, 0], [-0.06, 0, 0], 0.012).done(false), show);
  group.add(stand);

  /* A printer building a part, layer by layer. */
  const [px, pz] = [-0.62, -2.2];
  k.box('hull', [1.0, 0.5, 0.5], [px, 0.25, pz], undefined, 0.02).box('dark', [1.04, 0.03, 0.54], [px, 0.515, pz], undefined, 0.01).box('steel', [0.18, 0.014, 0.012], [px - 0.24, 0.42, pz + 0.258]).box('steel', [0.18, 0.014, 0.012], [px + 0.24, 0.42, pz + 0.258]).box('dark', [0.006, 0.42, 0.004], [px, 0.26, pz + 0.252]);
  const [qx, qy] = [px + 0.24, 0.53];
  for (const x of [-0.17, 0.17]) for (const z of [-0.15, 0.15]) k.box('dark', [0.026, 0.42, 0.026], [qx + x, qy + 0.21, pz + z], undefined, 0.004);
  k.box('dark', [0.37, 0.05, 0.33], [qx, qy + 0.025, pz], undefined, 0.01).box('dark', [0.37, 0.03, 0.33], [qx, qy + 0.42, pz], undefined, 0.008).box(warm, [0.26, 0.004, 0.012], [qx, qy + 0.402, pz + 0.13]).box('steel', [0.24, 0.006, 0.22], [qx, qy + 0.06, pz]);
  spool([px + 0.66, 0.1, pz + 0.02], 0.1, 'orange');
  const rail = new Kit(paints).tube('steel', 0.006, 0.33, [0, 0, 0], [0, 0, HALF]).done(false), head = new Kit(paints).box('orange', [0.05, 0.05, 0.05], [0, 0, 0.01], undefined, 0.008).tube('steel', 0.006, 0.03, [0, -0.036, 0.01]).done(false);
  const part = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.062, 1, 7).translate(0, 0.5, 0), paints.get('orange'));
  part.position.set(qx, qy + 0.063, pz);
  group.add(rail, head, part);

  /* Cables that go somewhere: from the lift to a power box, and a coil left on the floor. */
  k.box('panel', [0.24, 0.2, 0.16], [0.95, 0.1, -1.2], [0, -0.25, 0], 0.02).box('yellow', [0.244, 0.02, 0.164], [0.95, 0.16, -1.2], [0, -0.25, 0]);
  k.line('cable', 0.012, [[0.2, 0.014, -0.2], [0.42, 0.014, -0.42], [0.4, 0.014, -0.8], [0.72, 0.014, -0.92], [0.9, 0.06, -1.1]]).line('cable', 0.009, [[0.86, 0.06, -1.22], [0.3, 0.012, -1.5], [-0.3, 0.012, -1.85], [-0.4, 0.02, -2.0]]);
  for (let i = 0; i < 4; i++) k.ring('cable', 0.125 - i * 0.006, 0.0085, [-1.62 + i * 0.006, 0.01 + i * 0.013, -0.92 + i * 0.004], [HALF, 0, 0]);
  k.line('cable', 0.0085, [[-1.5, 0.01, -0.94], [-1.32, 0.01, -1.1], [-1.4, 0.01, -1.4], [-1.7, 0.02, -1.52]]);
  group.add(k.done(false));

  /* A soft dark patch under each heavy thing, so it stands on the floor. */
  for (const [x, z, w, d, way] of [[cx, cz, 0.36, 0.5, 0.35], [sx, sz, 0.5, 1.2, 0], [px, pz, 0.72, 0.42, 0], [-2.15, -1.75, 0.8, 0.45, 0], [0.95, -1.2, 0.2, 0.15, -0.25], [0, 0, 0.42, 0.4, 0], [-0.7, 0.42, 0.2, 0.18, 0.42]] as const) {
    const m = contactShadow(w, d, 0.85); m.position.set(x, 0.0035, z); m.rotation.y = way; group.add(m);
  }

  /* The charger's lamps. Two are full, and one is still filling. */
  const lamps = new Kit(paints).box('dark', [0.3, 0.09, 0.14], [0, 0.045, 0], undefined, 0.012).box(green, [0.022, 0.014, 0.004], [-0.09, 0.05, 0.072]).box(green, [0.022, 0.014, 0.004], [-0.03, 0.05, 0.072]).box('orange', [0.08, 0.05, 0.1], [0.08, 0.115, 0], undefined, 0.01).done(false);
  lamps.position.set(-2.32, 0.63, -1.58); lamps.rotation.y = 0.3;
  const filling = new Kit(paints).box(red, [0.022, 0.014, 0.004], [0.03, 0.05, 0.072]).done(false);
  lamps.add(filling);
  group.add(lamps);

  /* A small sweeper that minds its own business along the back. */
  const sweeper = new Kit(paints).tube('panel', 0.1, 0.05, [0, 0.042, 0], undefined, 28, 0.092).tube('dark', 0.103, 0.022, [0, 0.022, 0], undefined, 28).tube('orange', 0.03, 0.012, [0, 0.072, 0]).box(paints.glow(0x7fe6ff, 1.8), [0.004, 0.012, 0.05], [0.099, 0.045, 0]).done(false);
  group.add(sweeper);

  let drawn = '';
  const paint = (t: number, right: number, left: number) => {
    const key = `${Math.floor(t * 10)}/${right > 0.05}/${left > 0.05}`;
    if (key === drawn) return;
    drawn = key;
    view.again((g) => {
      g.fillStyle = 'rgb(12 14 30)'; g.fillRect(0, 0, 256, 192);
      g.strokeStyle = 'rgb(44 50 88)'; g.lineWidth = 1; g.beginPath(); for (let i = 16; i < 256; i += 32) { g.moveTo(i, 0); g.lineTo(i, 192); } for (let i = 16; i < 192; i += 32) { g.moveTo(0, i); g.lineTo(256, i); } g.stroke();
      g.fillStyle = 'rgb(38 44 78)'; g.strokeStyle = 'rgb(150 160 220)'; g.lineWidth = 3; g.beginPath(); g.roundRect(86, 38, 84, 116, 10); g.fill(); g.stroke();
      g.fillStyle = 'rgb(150 160 220)'; g.beginPath(); g.moveTo(128, 50); g.lineTo(140, 68); g.lineTo(116, 68); g.fill();
      for (const [x, on] of [[60, left], [178, right]] as const) for (const y of [40, 112]) {
        g.fillStyle = on > 0.05 ? 'rgb(255 122 60)' : 'rgb(64 70 104)'; g.beginPath(); g.roundRect(x, y, 18, 40, 5); g.fill();
        g.fillStyle = 'rgb(12 14 30 / 0.55)'; const off = on > 0.05 ? (t * 46) % 13 : 0; for (let j = -1; j < 4; j++) { const yy = y + 40 - ((j * 13 + off) % 52); if (yy > y + 2 && yy < y + 37) g.fillRect(x, yy, 18, 3); }
      }
    });
  };
  paint(0, 0, 0);

  return {
    group,
    tick(t, right, left) {
      paint(t, right, left);
      // One layer takes about two seconds, and then the head steps up.
      const layer = Math.floor((t * 0.5) % 34), high = 0.03 + layer * 0.004, a = t * 3.1;
      part.scale.y = high;
      rail.position.set(qx, qy + 0.115 + high, pz + 0.032 * Math.sin(a));
      head.position.set(qx + 0.045 * Math.cos(a), qy + 0.117 + high, pz + 0.032 * Math.sin(a) - 0.01);
      filling.visible = t % 1.6 < 1.1;
      // Along the back, a stop to think, a turn, and home again.
      const lap = (t / 34) % 1, go = lap < 0.42 ? lap / 0.42 : lap < 0.5 ? 1 : lap < 0.92 ? 1 - (lap - 0.5) / 0.42 : 0, ease = go * go * (3 - 2 * go);
      const round = lap < 0.42 ? 0 : lap < 0.5 ? (lap - 0.42) / 0.08 : lap < 0.92 ? 1 : 1 + (lap - 0.92) / 0.08;
      sweeper.position.set(-1.25 + 1.9 * ease, 0, -1.36 + 0.1 * Math.sin(ease * 9)); sweeper.rotation.y = round * Math.PI;
    },
  };
}
