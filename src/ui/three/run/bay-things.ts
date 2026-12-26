import * as THREE from 'three';
import { contactShadow } from '../base';
import { ARCH_X } from './land';
import { Kit, drawing, css, ramp, type At, type Paints } from './kit';

/* The side of the launch bay that shows when the camera looks back at Nebula: the shutter that comes down
   behind the robot, a long wall with windows, and the tanks and carts of a place where things get ready to
   fly. Nothing here throws a sharp shadow. */

const HALF = Math.PI / 2, FRONT = 3.6, WEST = 3.96;

export interface BayThings { group: THREE.Group; tick(s: number, lit: number): void }

export function bayThings(paints: Paints, name: THREE.Mesh): BayThings {
  const group = new THREE.Group(), k = new Kit(paints);
  const warm = paints.glow(0xffd9a6, 1.5), cool = paints.glow(0x9fe9ff, 1.3), amber = paints.glow(0xffa02c, 1.7);

  /* The long wall across from the gates, with high windows. */
  k.box('teal', [11.2, 3.8, 0.16], [9.5, 1.9, FRONT + 0.1]);
  for (let x = 4.4; x < 15; x += 1.36) {
    k.box('tealdark', [0.12, 3.7, 0.14], [x, 1.85, FRONT - 0.02], undefined, 0.03).box('tealdark', [1.14, 0.9, 0.05], [x + 0.68, 0.58, FRONT], undefined, 0.02);
    k.box(cool, [0.92, 0.5, 0.03], [x + 0.68, 2.62, FRONT]).box('tealdark', [1.02, 0.05, 0.08], [x + 0.68, 2.34, FRONT - 0.01]).box('tealdark', [0.04, 0.5, 0.06], [x + 0.68, 2.62, FRONT - 0.01]);
  }
  k.box('orange', [11, 0.05, 0.04], [9.5, 1.12, FRONT - 0.02]);
  k.line('steel', 0.05, [[4.1, 1.5, FRONT - 0.1], [9, 1.5, FRONT - 0.1], [14.9, 1.5, FRONT - 0.1]], false).line('orange', 0.03, [[4.1, 1.66, FRONT - 0.08], [9, 1.66, FRONT - 0.08], [14.9, 1.66, FRONT - 0.08]], false);

  /* Fuel tanks on a rack, a cart with a hose, a ladder and a stack of cases. */
  const shadow = (x: number, z: number, w: number, d: number) => { const m = contactShadow(w, d, 0.55); m.position.set(x, 0.012, z); group.add(m); };
  const tank = (at: At, r: number, tall: number, paint: 'white' | 'orange' | 'violet') => { const [x, , z] = at; k.shape(paint, new THREE.CapsuleGeometry(r, tall - 2 * r, 8, 28), [x, tall / 2 + 0.06, z]).ring('steel', r * 1.02, 0.014, [x, tall * 0.32, z], [HALF, 0, 0]).ring('steel', r * 1.02, 0.014, [x, tall * 0.72, z], [HALF, 0, 0]).tube('steel', 0.03, 0.12, [x, tall + 0.08, z]).tube('dark', r * 0.8, 0.06, [x, 0.03, z], undefined, 28); };
  tank([5.3, 0, 2.95], 0.3, 1.55, 'white'); tank([6.02, 0, 2.98], 0.3, 1.55, 'white'); tank([6.7, 0, 3.0], 0.22, 1.05, 'orange');
  k.line('orange', 0.025, [[5.3, 1.66, 2.95], [5.7, 1.86, 2.95], [6.02, 1.66, 2.98]]).line('orange', 0.025, [[6.7, 1.16, 3.0], [7.2, 0.6, 3.1], [7.5, 0.05, 2.9], [8.3, 0.03, 3.0]]);
  shadow(5.65, 2.96, 1.3, 0.62); shadow(6.7, 3, 0.46, 0.46);
  k.box('red', [0.62, 0.3, 0.42], [8.7, 0.3, 2.95], undefined, 0.03).box('dark', [0.64, 0.04, 0.44], [8.7, 0.46, 2.95]).tube('dark', 0.09, 0.06, [8.5, 0.09, 2.73], [HALF, 0, 0]).tube('dark', 0.09, 0.06, [8.9, 0.09, 2.73], [HALF, 0, 0]).ring('orange', 0.12, 0.025, [8.6, 0.62, 2.95], [HALF, 0, 0]).ring('orange', 0.12, 0.025, [8.6, 0.665, 2.95], [HALF, 0, 0]).line('steel', 0.014, [[9.0, 0.4, 2.8], [9.2, 0.82, 2.8], [9.2, 0.82, 3.1], [9.0, 0.4, 3.1]], false);
  shadow(8.7, 2.95, 0.7, 0.5);
  for (const [x, y, w, c] of [[10.2, 0.2, 0.62, 'violet'], [10.9, 0.2, 0.56, 'tealdark'], [10.45, 0.56, 0.5, 'orange']] as const) k.box(c, [w, 0.36, 0.44], [x, y, 3.05], [0, (x - 10.4) * 0.2, 0], 0.03).box('steel', [w * 0.3, 0.03, 0.02], [x, y + 0.03, 2.82], [0, (x - 10.4) * 0.2, 0]);
  shadow(10.55, 3.05, 1.35, 0.5);
  /* Tools and lamps on the wall by the shutter. */
  k.box('teal', [0.14, 3.8, 1.85], [WEST - 0.02, 1.9, -1.98]).box('teal', [0.14, 1.5, 4.6], [WEST - 0.02, 3.03, 1.3]);
  k.box('tealdark', [0.2, 2.3, 0.14], [WEST + 0.06, 1.15, -0.99], undefined, 0.03).box('tealdark', [0.24, 0.2, 4.7], [WEST + 0.06, 2.34, 1.32], undefined, 0.03);
  k.box(warm, [0.02, 0.07, 0.5], [WEST + 0.09, 2.7, -1.9]).box(amber, [0.02, 2.1, 0.026], [WEST + 0.17, 1.1, -0.99]);
  group.add(k.done(false));

  /* The shutter. It comes down once the robot is through, and goes up again on the way back. */
  const shutter = new THREE.Group(), slats = new Kit(paints);
  for (let i = 0; i < 9; i++) slats.box(i % 2 ? 'tealslat' : 'teal', [0.07, 0.262, 4.62], [0, 0.135 + i * 0.262, 1.32], undefined, 0.03);
  slats.box('orange', [0.1, 0.09, 4.62], [0.01, 0.05, 1.32], undefined, 0.02).box('yellow', [0.085, 0.05, 4.62], [0.005, 0.72, 1.32]);
  shutter.add(slats.done(false));
  name.position.set(0.045, 1.55, -0.2); name.rotation.y = HALF; shutter.add(name);
  shutter.position.x = WEST;
  group.add(shutter);

  /* A number on every gate, so their order reads at a glance. */
  const plates = ARCH_X.map((x, i) => {
    const map = drawing(128, 128, (g) => { g.fillStyle = 'rgb(255 255 255)'; g.beginPath(); g.roundRect(4, 4, 120, 120, 26); g.fill(); g.fillStyle = 'rgb(9 24 34)'; g.font = `850 96px ${css('--face')}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(i + 1), 64, 70); }).map;
    const m = new THREE.MeshBasicMaterial({ map, transparent: true });
    const p = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 0.24), m);
    p.position.set(x + 0.115, 1.5, -1.2); p.rotation.y = HALF - 0.35;
    group.add(p);
    return m;
  });
  const dim = new THREE.Color(0x35606e), on = new THREE.Color(1.15, 1.25, 1.3);

  return {
    group,
    tick(s, lit) {
      const down = ramp(s, 1.05, 1.16);
      const after = Math.max(0, s - 1.16) / 0.04;
      shutter.position.y = 2.36 * (1 - down) + 0.05 * Math.abs(Math.sin(after * Math.PI)) * Math.exp(-after * 1.6);
      plates.forEach((m, i) => m.color.copy(i < lit ? on : dim));
    },
  };
}
