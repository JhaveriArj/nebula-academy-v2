import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { weather } from '../weather';
import { ARCH_X, CRATER, CRATER_Z, DOOR_Z, EDGE_Z, TURN_X, bumps, ground } from './land';
import { BACK, COLS, ENTER, ROWS } from './typing';
import { BEATS, SPOT } from './story';
import { bayThings } from './bay-things';
import { shopThings } from './shop-things';
import { Kit, bar, beam, clamp, css, drawing, gloss, ramp, spray, workArm, type At, type Bar, type Paints } from './kit';

/* The places on the run. Metres, y up. The robot drives along +x through the workshop and the launch bay,
   turns left, and leaves through the big door toward -z, out to the crater. */


export interface Now { s: number; t: number; dt: number; robot: THREE.Vector3; turn: number; speed: number; power: number }
export interface Place { group: THREE.Group; tick(now: Now): void }
export interface Pictures { worn: THREE.Texture; ground: THREE.Texture; dots: number; lite: boolean }

const VIOLET = 0x8a5cff, FLARE = 0xff6b2c, TEAL = 0x35d3e6, WARM = 0xffc58a, GREEN = 0x4df09a;

/** Floor plates with seams, screws and paint. */
export function plates(w: number, d: number, per: number, extra: (g: CanvasRenderingContext2D, k: number) => void): THREE.CanvasTexture {
  const k = Math.min(200, 2048 / Math.max(w, d));
  return drawing(Math.round(w * k), Math.round(d * k), (g) => {
    g.fillStyle = 'rgb(150 156 172)'; g.fillRect(0, 0, w * k, d * k);
    let seed = 11;
    const next = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let x = 0; x < w; x += per) for (let y = 0; y < d; y += per) {
      const v = 132 + next() * 34;
      g.fillStyle = `rgb(${v} ${v + 4} ${v + 14})`;
      g.fillRect(x * k + 1.5, y * k + 1.5, per * k - 3, per * k - 3);
      g.fillStyle = 'rgb(70 76 92)';
      for (const [a, b] of [[0.07, 0.07], [0.93, 0.07], [0.07, 0.93], [0.93, 0.93]] as const) { g.beginPath(); g.arc((x + a * per) * k, (y + b * per) * k, 0.012 * k, 0, 7); g.fill(); }
    }
    extra(g, k);
    g.globalAlpha = 0.5;
    for (let i = 0; i < 130; i++) { g.strokeStyle = next() > 0.5 ? 'rgb(90 96 110)' : 'rgb(190 196 208)'; g.lineWidth = 0.5 + next(); const x = next() * w * k, y = next() * d * k, a = next() * 6.3, l = next() * 0.5 * k; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke(); }
  }).map;
}
export const stripes = (g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, step: number) => {
  g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.fillStyle = 'rgb(28 30 38)'; g.fillRect(x, y, w, h); g.fillStyle = 'rgb(236 172 44)';
  for (let i = -h; i < w + h; i += step * 2) { g.beginPath(); g.moveTo(x + i, y + h); g.lineTo(x + i + step, y + h); g.lineTo(x + i + step + h, y); g.lineTo(x + i + h, y); g.fill(); }
  g.restore();
};
export const floorOf = (w: number, d: number, at: At, map: THREE.Texture, worn: THREE.Texture, bars: Bar[]) => {
  const m = new THREE.MeshStandardMaterial({ color: 0x5b6379, map, roughness: 0.42, metalness: 0.35, envMapIntensity: 0.7 });
  weather(m, { map: worn, size: 1.6, bump: 0.16, tone: 0.25, rough: 0.5 }, false, true);
  const refresh = gloss(m, bars, 1.5);
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, d), m);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set(...at);
  mesh.receiveShadow = true;
  return { mesh, refresh };
};
/** Painted words on a wall. */
export function sign(text: string, high: number, color = 'rgb(225 230 245)'): THREE.Mesh {
  const size = 150;
  const measure = document.createElement('canvas').getContext('2d')!;
  const font = `850 ${size}px ${css('--face')}`;
  measure.font = font;
  const w = Math.ceil(measure.measureText(text).width) + 20;
  const { map } = drawing(w, size * 1.15, (g) => { g.font = font; g.fillStyle = color; g.textBaseline = 'middle'; g.fillText(text, 10, size * 0.62); });
  return new THREE.Mesh(new THREE.PlaneGeometry((high * w) / (size * 1.15), high), new THREE.MeshStandardMaterial({ map, transparent: true, roughness: 0.6, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 0.12 }));
}
/** A cage lamp that turns, as on a fork lift. */
function warner(paints: Paints, color: number): { group: THREE.Group; tick(t: number, on: number): void } {
  const group = new Kit(paints).tube('dark', 0.06, 0.05, [0, 0.025, 0]).done();
  const cap = new THREE.Mesh(new THREE.CapsuleGeometry(0.04, 0.04, 6, 16), new THREE.MeshBasicMaterial({ color }));
  cap.position.y = 0.09;
  const ray = beam(color, 0.34, 1.1, 0.5);
  ray.rotation.x = Math.PI / 2;
  const spin = new THREE.Group();
  spin.position.y = 0.09;
  spin.add(ray);
  group.add(cap, spin);
  const base = new THREE.Color(color);
  return { group, tick(t, on) { spin.rotation.y = t * 4; spin.visible = on > 0.02; ray.material.uniforms.uPower!.value = 0.5 * on; (cap.material as THREE.MeshBasicMaterial).color.copy(base).multiplyScalar(0.25 + 2.6 * on); } };
}

/* ================================================================ 1. the workshop */

export interface Workshop extends Place { board(col: number, row: number, high: number, to: THREE.Vector3): THREE.Vector3; press(down: (key: number) => number): void; glowAt: THREE.Vector3; type(lines: string[], shown: number, on: number, t: number): void; lift(y: number): void; /** Shows how fast the wheels turn on the test screen. */ wheels(right: number, left: number): void }

export function workshop(paints: Paints, pics: Pictures): Workshop {
  const group = new THREE.Group();
  const ceiling = [-2.6, -0.6, 1.4, 3.1].map((x, i) => bar([x, 3.15, -1.9], [x, 3.15, 1.6], i % 2 ? 0xb8a2ff : 0xffcf9e, 0.07, i % 2 ? 0.8 : 1.1));
  const window1 = [bar([-3.3, 0.95, -2.55], [2.9, 0.95, -2.55], 0xa060ff, 0.05, 0.5), bar([-3.3, 2.5, -4], [2.9, 2.5, -4], 0xc0406a, 0.5, 0.35)];
  const doorBars = [bar([3.72, 0.05, -0.85], [3.72, 2.1, -0.85], FLARE, 0.05, 1), bar([3.72, 0.05, 0.85], [3.72, 2.1, 0.85], FLARE, 0.05, 1)];
  const liftBar = bar([-0.34, 0.05, 0.42], [0.34, 0.05, 0.42], TEAL, 0.03, 0.8);
  const bars = [...ceiling, ...window1, ...doorBars, liftBar];
  const map = plates(8.4, 6.4, 0.7, (g, k) => {
    const [cx, cy] = [4.6 * k, 2.9 * k];
    g.strokeStyle = 'rgb(240 120 60)'; g.lineWidth = 0.05 * k; g.beginPath(); g.arc(cx, cy, 0.86 * k, 0, 7); g.stroke();
    g.setLineDash([0.12 * k, 0.08 * k]); g.lineWidth = 0.025 * k; g.beginPath(); g.arc(cx, cy, 0.98 * k, 0, 7); g.stroke(); g.setLineDash([]);
    stripes(g, 7.85 * k, 1.9 * k, 0.45 * k, 2 * k, 0.12 * k);
    g.strokeStyle = 'rgb(236 238 245)'; g.lineWidth = 0.03 * k; for (const y of [2.42, 3.38]) { g.beginPath(); g.moveTo(5.8 * k, y * k); g.lineTo(7.8 * k, y * k); g.stroke(); }
    for (let i = 0; i < 3; i++) { const x = (6.1 + i * 0.6) * k; g.lineWidth = 0.06 * k; g.beginPath(); g.moveTo(x, 2.72 * k); g.lineTo(x + 0.18 * k, 2.9 * k); g.lineTo(x, 3.08 * k); g.stroke(); }
  });
  const floor = floorOf(8.4, 6.4, [-0.4, 0, 0.3], map, pics.worn, bars);
  group.add(floor.mesh);

  /* The back wall is mostly window. */
  const k = new Kit(paints);
  k.box('hull', [8.4, 0.9, 0.2], [-0.4, 0.45, -2.7]).box('hull', [8.4, 0.9, 0.2], [-0.4, 3.35, -2.7]).box('hull', [0.9, 2.2, 0.2], [-4.1, 1.95, -2.7]).box('hull', [1, 2.2, 0.2], [3.35, 1.95, -2.7]);
  for (const x of [-3.62, -1.58, 0.68, 2.82]) k.box('dark', [0.11, 2.1, 0.26], [x, 1.92, -2.66], undefined, 0.03);
  k.box('dark', [6.6, 0.09, 0.3], [-0.4, 0.93, -2.62], undefined, 0.03).box('dark', [6.6, 0.09, 0.3], [-0.4, 2.92, -2.62], undefined, 0.03);
  for (let x = -4.2; x < 3.6; x += 0.62) k.box(Math.round(x * 10) % 3 ? 'panel' : 'hull', [0.56, 0.66, 0.05], [x + 0.3, 0.46, -2.59], undefined, 0.02);
  k.box(paints.glow(0x9a66ff, 1.5), [6.4, 0.018, 0.02], [-0.4, 0.84, -2.54]);
  /* Right wall with the way out. The door is wide, so the camera goes through it beside Nebula. In front of it the wall is left out, as on a film set. */
  k.box('hull', [0.2, 3.8, 1.65], [3.85, 1.9, -1.78]).box('hull', [0.2, 1.65, 3.55], [3.85, 2.98, 0.825]);
  for (const z of [-0.95, 2.6]) k.box('dark', [0.34, 2.24, 0.12], [3.82, 1.12, z], undefined, 0.03).box(paints.glow(FLARE, 2.6), [0.02, 2, 0.028], [3.64, 1.1, z < 0 ? z + 0.043 : z - 0.043]);
  k.box('dark', [0.34, 0.14, 3.67], [3.82, 2.2, 0.825], undefined, 0.03);
  /* Left wall, with pipes along it. The words are in front of it. */
  k.box('hull', [0.2, 3.8, 6.4], [-4.55, 1.9, 0.3]);
  for (let z = -2.6; z < 3; z += 0.8) k.box('panel', [0.04, 0.9, 0.74], [-4.44, 0.47, z + 0.4], undefined, 0.02);
  k.box(paints.glow(0x9a66ff, 1.1), [0.02, 0.016, 5.4], [-4.42, 0.96, 0.3]);
  /* Roof beams, lamps, pipes and hanging cable. */
  for (const x of [-3.6, -1.6, 0.4, 2.3]) k.box('dark', [0.14, 0.24, 5.4], [x, 3.45, -0.1], undefined, 0.02).box('hull', [0.3, 0.04, 5.4], [x, 3.33, -0.1]);
  for (const b of ceiling) k.box('dark', [0.2, 0.08, 3.6], [b.a.x, 3.22, -0.15], undefined, 0.02).box(paints.glow(b.color.getHex(), 2.4), [0.09, 0.02, 3.5], [b.a.x, 3.175, -0.15]);
  k.line('steel', 0.05, [[-4.4, 3.05, -2.2], [-1, 3.05, -2.2], [3.7, 3.05, -2.2]], false).line('orange', 0.035, [[-4.4, 2.92, -2.35], [0, 2.92, -2.35], [3.7, 2.92, -2.35]], false).line('steel', 0.035, [[-4.4, 3.12, -2.02], [0, 3.12, -2.02], [3.7, 3.12, -2.02]], false);
  for (const [x, z] of [[-1.6, -1.4], [0.45, -1.7], [1.7, -1.1]] as const) k.line('cable', 0.014, [[x, 3.3, z], [x + 0.35, 2.55, z + 0.1], [x + 0.85, 2.75, z], [x + 1.2, 3.3, z - 0.1]]);

  /* The desk Nebula types at: a slim post and a small tray, close enough for bent elbows. Its far edge is a
     strip of light, which shows on Nebula's face and hands. */
  const desk = new THREE.Group();
  desk.position.set(SPOT.x, 0, SPOT.z);
  desk.rotation.y = SPOT.face;
  const HIGH = 0.262, MID = 0.176, GAP = 0.0176, SLOPE = -0.04;
  const tray = new THREE.Group();
  tray.position.set(0, HIGH, MID); tray.rotation.x = SLOPE;
  const dk = new Kit(paints);
  dk.box('dark', [0.24, 0.022, 0.2], [0, 0.011, MID + 0.07], undefined, 0.008).box('hull', [0.05, 0.225, 0.045], [0, 0.125, MID + 0.045], undefined, 0.014).tube('orange', 0.031, 0.02, [0, 0.03, MID + 0.045]).tube('steel', 0.018, 0.05, [0, 0.215, MID + 0.045])
    .line('cable', 0.007, [[0.03, 0.215, MID + 0.07], [0.09, 0.12, MID + 0.11], [0.06, 0.02, MID + 0.15], [0.24, 0.009, MID + 0.12], [0.48, 0.009, 0.02], [0.62, 0.02, -0.28]]);
  const tk = new Kit(paints);
  tk.box('panel', [0.272, 0.016, 0.118], [0, -0.0165, 0.006], undefined, 0.006).box('dark', [0.226, 0.006, 0.081], [0, -0.0065, 0], undefined, 0.003).box('hull', [0.272, 0.020, 0.018], [0, -0.004, 0.060], undefined, 0.006)
    .box(paints.glow(0x7fe6ff, 1.9), [0.2, 0.0022, 0.004], [0, 0.0068, 0.0555]).box('orange', [0.012, 0.014, 0.1], [0.1405, -0.0145, 0.004], undefined, 0.004).box('orange', [0.012, 0.014, 0.1], [-0.1405, -0.0145, 0.004], undefined, 0.004)
    .tube('orange', 0.0075, 0.007, [0.123, -0.005, 0.030]).tube('yellow', 0.0055, 0.006, [0.123, -0.005, 0.008]);
  const caps = new THREE.InstancedMesh(new RoundedBoxGeometry(1, 1, 1, 2, 0.16), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5, emissive: 0x6d58ff, emissiveIntensity: 0.1 }), COLS * ROWS);
  caps.castShadow = false; caps.receiveShadow = true;
  const m4 = new THREE.Matrix4(), flat = new THREE.Quaternion(), capAt = new THREE.Vector3(), capSize = new THREE.Vector3(GAP * 0.86, 0.0095, GAP * 0.86);
  const plain = new THREE.Color(0xa9b0c6), dim = new THREE.Color(0x646d88), hot = new THREE.Color(0xff6b2c), tint = new THREE.Color();
  /** Column 0 is at Nebula's left hand, and row 0 is the far one. Height 0 is the top of a key. */
  const spotOf = (col: number, row: number, high: number, to: THREE.Vector3) => to.set((5.5 - col) * GAP, high, (1.5 - row) * GAP);
  const downs = new Float32Array(COLS * ROWS).fill(-1);
  const press = (down: (key: number) => number): void => {
    let moved = false;
    for (let i = 0; i < downs.length; i++) {
      const d = down(i);
      if (Math.abs(d - downs[i]!) < 1e-5) continue;
      downs[i] = d; moved = true;
      spotOf(i % COLS, Math.floor(i / COLS), -0.00475 - d, capAt);
      caps.setMatrixAt(i, m4.compose(capAt, flat, capSize));
      caps.setColorAt(i, tint.copy(i === ENTER ? hot : i === BACK || i % COLS === 0 && i > COLS ? dim : plain).lerp(hot, i === ENTER ? 0 : Math.min(1, d / 0.004) * 0.75));
    }
    if (moved) { caps.instanceMatrix.needsUpdate = true; caps.instanceColor!.needsUpdate = true; }
  };
  press(() => 0);
  tray.add(tk.done(), caps);
  desk.add(dk.done(), tray);
  group.add(desk);
  desk.updateMatrixWorld(true);
  const board = (col: number, row: number, high: number, to: THREE.Vector3): THREE.Vector3 => tray.localToWorld(spotOf(col, row, high, to));
  const glowAt = tray.localToWorld(new THREE.Vector3(0, 0.03, 0.05));

  /* A scissor lift holds the robot up, so its wheels can turn before it goes anywhere. */
  const top = new THREE.Group();
  top.add(new Kit(paints).box('dark', [0.27, 0.035, 0.4], [0, 0, 0], undefined, 0.012).box('orange', [0.2, 0.02, 0.3], [0, 0.022, 0]).box('yellow', [0.012, 0.03, 0.4], [0.136, 0, 0]).box('yellow', [0.012, 0.03, 0.4], [-0.136, 0, 0]).done());
  const legs: THREE.Mesh[] = [];
  for (const z of [-0.13, 0.13]) for (const way of [-1, 1]) { const leg = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.024, 0.018), paints.get('steel')); leg.position.z = z + way * 0.011; leg.userData.way = way; leg.castShadow = true; legs.push(leg); }
  const base = new Kit(paints).box('dark', [0.5, 0.045, 0.44], [0, 0.022, 0], undefined, 0.015).box(paints.glow(TEAL, 2), [0.4, 0.008, 0.008], [0, 0.03, 0.222]).box(paints.glow(TEAL, 2), [0.4, 0.008, 0.008], [0, 0.03, -0.222]).done();
  group.add(base, top, ...legs);

  /* The big screen shows what Nebula types. */
  const screenAt = new THREE.Vector3(1.0, 1.28, -1.55);
  const face = drawing(1400, 560, (g) => { g.fillStyle = 'rgb(10 12 24)'; g.fillRect(0, 0, 1400, 560); });
  const screen = new THREE.Group();
  screen.position.copy(screenAt);
  screen.rotation.set(0.02, -0.1, 0);
  const glassy = new THREE.Mesh(new THREE.PlaneGeometry(2.3, 0.92), new THREE.MeshBasicMaterial({ map: face.map, color: new THREE.Color(1.25, 1.25, 1.25) }));
  screen.add(new Kit(paints).box('dark', [2.42, 1.04, 0.07], [0, 0, -0.045], undefined, 0.03).box('steel', [0.03, 1.4, 0.03], [-0.8, 1.15, -0.06]).box('steel', [0.03, 1.4, 0.03], [0.8, 1.15, -0.06]).box(paints.glow(VIOLET, 2), [2.3, 0.012, 0.02], [0, -0.5, 0]).done(), glassy);
  group.add(screen);
  let typedKey = '';
  const type: Workshop['type'] = (lines, shown, on, t) => {
    const key = `${shown}/${on}/${Math.floor(t * 2) % 2}`;
    if (key === typedKey) return;
    typedKey = key;
    face.again((g) => {
      g.fillStyle = 'rgb(12 13 27)'; g.fillRect(0, 0, 1400, 560);
      g.fillStyle = 'rgb(28 28 52)'; g.fillRect(0, 0, 1400, 74);
      g.font = `700 34px ${css('--face')}`; g.fillStyle = 'rgb(176 170 220)'; g.textBaseline = 'middle'; g.fillText('MyFirstProgram.java', 44, 40);
      g.fillStyle = on ? 'rgb(77 240 154)' : 'rgb(110 108 150)'; g.beginPath(); g.arc(1340, 38, 13, 0, 7); g.fill();
      let left = shown;
      g.font = `600 66px ${css('--mono')}`;
      lines.forEach((l, i) => {
        const y = 190 + i * 130, said = l.slice(0, Math.max(0, left));
        const here = left >= 0 && left <= l.length && (i === lines.length - 1 || left < l.length || !on);
        if (on > i) { g.fillStyle = 'rgb(255 107 44 / 0.28)'; g.fillRect(0, y - 58, 1400, 116); g.fillStyle = 'rgb(255 122 60)'; g.fillRect(0, y - 58, 12, 116); }
        g.fillStyle = 'rgb(104 102 140)'; g.fillText(String(i + 1), 44, y);
        const dot = said.indexOf('.'), par = said.indexOf('(');
        let x = 124;
        for (const [part, color] of [[said.slice(0, dot < 0 ? undefined : dot), 'rgb(160 205 255)'], [dot < 0 ? '' : said.slice(dot, par < 0 ? undefined : par), 'rgb(240 242 250)'], [par < 0 ? '' : said.slice(par), 'rgb(255 190 140)']] as const) { g.fillStyle = color; g.fillText(part, x, y); x += g.measureText(part).width; }
        if (here && Math.floor(t * 2) % 2 === 0) { g.fillStyle = 'rgb(255 140 80)'; g.fillRect(x + 6, y - 36, 8, 72); }
        left -= l.length;
      });
    });
  };

  /* Two arms at work, with sparks. */
  const left = workArm(paints, 'orange', 1.05), right = workArm(paints, 'violet', 1.1);
  left.group.position.set(-2.95, 0, -1.6);
  right.group.position.set(2.75, 0, -1.75);
  const bench = new Kit(paints).box('dark', [1.1, 0.06, 0.6], [-2.15, 0.6, -1.8], undefined, 0.015).box('hull', [0.08, 0.6, 0.5], [-2.55, 0.3, -1.8]).box('hull', [0.08, 0.6, 0.5], [-1.75, 0.3, -1.8]).box('steel', [0.44, 0.05, 0.3], [-2.15, 0.67, -1.8], undefined, 0.01).box('steel', [0.05, 0.16, 0.3], [-2.35, 0.74, -1.8])
    .box('violet', [0.42, 0.34, 0.42], [3.2, 0.17, -0.98], undefined, 0.03).box('panel', [0.36, 0.28, 0.34], [3.24, 0.48, -1.0], [0, 0.2, 0], 0.03).done();
  const weld = spray(pics.lite ? 70 : 150, pics.dots, { speed: 1.25, life: 0.62, size: 20 });
  group.add(k.done(), left.group, right.group, bench, weld.points);
  group.add(new THREE.Mesh(new THREE.PlaneGeometry(6.4, 2), paints.glass).translateX(-0.4).translateY(1.93).translateZ(-2.66));

  /* The door out. */
  const slab = new Kit(paints).box('panel', [0.1, 2.1, 1.8], [0, 1.05, 0], undefined, 0.02).box('dark', [0.12, 0.1, 1.8], [0, 0.7, 0]).box('dark', [0.12, 0.1, 1.8], [0, 1.4, 0]).box('yellow', [0.12, 0.09, 1.8], [0, 0.05, 0]).done();
  slab.position.x = 3.86;
  const lamp = warner(paints, FLARE);
  lamp.group.position.set(3.62, 2.36, 0);
  const no = sign('1 Workshop', 0.3);
  no.position.set(3.735, 1.62, -1.72); no.rotation.y = -Math.PI / 2;
  group.add(slab, lamp.group, no);

  /* Light through the window and from the lamps. */
  const shafts = [[-2.2, 0x7b4dff], [0.4, 0xff4f86], [2.2, 0x6a5cff]].map(([x, c]) => { const b = beam(c!, 0.95, 4.6, 0.1); b.position.set(x!, 3.1, -3.2); b.rotation.x = -0.85; return b; });
  const down = beam(0xffd9ae, 0.95, 3.2, 0.13);
  down.position.set(0, 3.2, 0.1);
  group.add(...shafts, down);

  const things = shopThings(paints);
  group.add(things.group);
  let turning: [number, number] = [0, 0];
  const tip = new THREE.Vector3();
  return {
    wheels(right, left) { turning = [right, left]; },
    group, board, press, glowAt, type,
    lift(y) {
      top.position.y = y;
      const h = Math.max(0.02, y - 0.06), a = Math.asin(clamp(h / 0.42, 0, 1));
      for (const l of legs) { l.position.y = 0.045 + h / 2; l.rotation.z = a * (l.userData.way as number); }
    },
    tick({ s, t }) {
      left.pose(1.62 + 0.12 * Math.sin(t * 0.7), 0.42 + 0.04 * Math.sin(t * 0.9), 1.72 + 0.05 * Math.sin(t * 1.3), 0.95);
      right.pose(-1.1 + 0.7 * Math.sin(t * 0.32), 0.25 + 0.3 * Math.sin(t * 0.41), 1.3 + 0.35 * Math.sin(t * 0.53 + 1), 0.9 + 0.3 * Math.sin(t * 0.6));
      const arc = Math.sin(t * 0.9) > -0.25 ? 0.7 + 0.3 * Math.sin(t * 43) : 0;
      left.tip.getWorldPosition(tip);
      weld.from.copy(tip);
      weld.tick(t, arc);
      things.tick(t, ...turning);
      const open = ramp(s, 0.78, 0.88);
      slab.position.y = open * 2.02;
      lamp.tick(t, ramp(s, 0.72, 0.77) * (1 - ramp(s, 1.02, 1.08)));
      for (const b of doorBars) b.on = 0.5 + 0.9 * open;
      floor.refresh();
    },
  };
}

/* ================================================================ 2. the launch bay */

export function bay(paints: Paints, pics: Pictures): Place {
  const group = new THREE.Group();
  const archBars = ARCH_X.map((x) => [bar([x, 1.86, -1.05], [x, 1.86, 1.05], TEAL, 0.05, 0), bar([x, 0.05, -1.22], [x, 1.7, -1.22], TEAL, 0.04, 0)]);
  const wallBars = [bar([4.6, 2.7, -2.9], [10, 2.7, -2.9], 0x4d6cff, 0.05, 0.6), bar([TURN_X - 1.6, 0.05, -2.95], [TURN_X - 1.6, 2.7, -2.95], GREEN, 0.05, 0), bar([TURN_X + 1.6, 0.05, -2.95], [TURN_X + 1.6, 2.7, -2.95], GREEN, 0.05, 0), bar([TURN_X - 1.3, 1.6, -4.5], [TURN_X + 1.3, 1.6, -4.5], 0xe0508a, 0.6, 0)];
  const bars = [...archBars.flat(), ...wallBars];
  const map = plates(11.2, 6.4, 0.8, (g, k) => {
    const X = (x: number) => (x - 3.9) * k, Z = (z: number) => (z + 2.95) * k;
    g.strokeStyle = 'rgb(236 238 245)'; g.lineWidth = 0.035 * k;
    for (const z of [-0.55, 0.55]) { g.beginPath(); g.moveTo(X(4), Z(z)); g.lineTo(X(TURN_X - 0.8), Z(z)); g.stroke(); }
    for (const [i, x] of ARCH_X.entries()) { stripes(g, X(x) - 0.06 * k, Z(-1.3), 0.12 * k, 0.6 * k, 0.07 * k); stripes(g, X(x) - 0.06 * k, Z(0.7), 0.12 * k, 0.6 * k, 0.07 * k); g.fillStyle = 'rgb(240 242 250)'; g.font = `850 ${0.36 * k}px ${css('--face')}`; g.textAlign = 'center'; g.fillText(String(i + 1), X(x) + 0.42 * k, Z(1.0)); }
    g.strokeStyle = 'rgb(240 120 60)'; g.lineWidth = 0.05 * k; g.beginPath(); g.arc(X(TURN_X), Z(0), 0.78 * k, 0, 7); g.stroke();
    stripes(g, X(TURN_X - 1.6), Z(-2.9), 3.2 * k, 0.34 * k, 0.13 * k);
    g.strokeStyle = 'rgb(236 238 245)'; for (let i = 0; i < 3; i++) { g.lineWidth = 0.06 * k; const z = -1.2 - i * 0.42; g.beginPath(); g.moveTo(X(TURN_X - 0.18), Z(z)); g.lineTo(X(TURN_X), Z(z - 0.18)); g.lineTo(X(TURN_X + 0.18), Z(z)); g.stroke(); }
  });
  const floor = floorOf(11.2, 6.4, [9.5, 0, 0.25], map, pics.worn, bars);
  group.add(floor.mesh);

  const k = new Kit(paints);
  /* Back wall in ribs, with the big door in it. */
  k.box('teal', [6.35, 3.8, 0.2], [7.02, 1.9, -3.05]).box('teal', [1.7, 3.8, 0.2], [14.25, 1.9, -3.05]).box('teal', [3.2, 1.1, 0.2], [TURN_X, 3.25, -3.05]);
  for (let x = 4.2; x < 10.1; x += 0.86) k.box('tealdark', [0.1, 3.6, 0.16], [x, 1.8, -2.9], undefined, 0.03).box(Math.round(x) % 2 ? 'tealslat' : 'tealdark', [0.66, 1.1, 0.05], [x + 0.43, 0.62, -2.93], undefined, 0.025).box('tealslat', [0.66, 1.0, 0.05], [x + 0.43, 1.8, -2.93], undefined, 0.025);
  k.box(paints.glow(0x5a78ff, 1.7), [5.6, 0.02, 0.03], [7.1, 2.7, -2.86]);
  for (const s of [-1, 1]) k.box('dark', [0.22, 2.9, 0.4], [TURN_X + s * 1.72, 1.45, -2.94], undefined, 0.04);
  k.box('dark', [3.7, 0.24, 0.4], [TURN_X, 2.82, -2.94], undefined, 0.04);
  k.box('teal', [0.2, 3.8, 6.6], [15.05, 1.9, 0.3]);
  for (let z = -2.4; z < 3; z += 0.9) k.box('tealdark', [0.16, 3.6, 0.1], [14.9, 1.8, z], undefined, 0.03).box('tealslat', [0.05, 1.3, 0.7], [14.93, 0.8, z + 0.45], undefined, 0.025);
  /* Roof. */
  for (let x = 4.6; x < 15; x += 1.7) k.box('dark', [0.16, 0.26, 6], [x, 3.6, 0], undefined, 0.02);
  k.line('steel', 0.06, [[4, 3.3, -2.5], [9, 3.3, -2.5], [15, 3.3, -2.5]], false).line('orange', 0.04, [[4, 3.15, -2.65], [9, 3.15, -2.65], [15, 3.15, -2.65]], false);
  for (let i = 0; i < 5; i++) k.line('cable', 0.016, [[4.8 + i * 1.7, 3.5, -1.8], [5.3 + i * 1.7, 2.8, -1.9], [5.9 + i * 1.7, 2.95, -1.8], [6.4 + i * 1.7, 3.5, -1.7]]);
  /* The arches the robot drives through. */
  for (const x of ARCH_X) {
    // Held from the back only, so nothing stands between the robot and the person watching.
    k.box('tealdark', [0.16, 1.9, 0.14], [x, 0.95, -1.3], undefined, 0.03).box('dark', [0.32, 0.1, 0.36], [x, 0.05, -1.32], undefined, 0.03).box('orange', [0.17, 0.12, 0.15], [x, 0.42, -1.3], undefined, 0.02).box('tealdark', [0.1, 0.5, 0.1], [x, 1.76, -1.1], [0.75, 0, 0], 0.02);
    k.box('tealdark', [0.16, 0.14, 2.72], [x, 1.96, 0], undefined, 0.03).line('cable', 0.013, [[x + 0.09, 0.2, -1.34], [x + 0.12, 1, -1.38], [x + 0.09, 1.9, -1.34]]);
  }
  /* Crates, drums and a fuel cart along the wall. */
  k.box('orange', [0.5, 0.42, 0.5], [4.75, 0.21, -2.2], [0, 0.15, 0], 0.03).box('panel', [0.4, 0.34, 0.4], [4.8, 0.6, -2.2], [0, -0.2, 0], 0.03).box('violet', [0.46, 0.46, 0.46], [5.4, 0.23, -2.3], [0, -0.1, 0], 0.03);
  for (const [x, z] of [[9.35, -2.35], [9.72, -2.2], [9.5, -1.95]] as const) k.tube('white', 0.15, 0.5, [x, 0.25, z]).tube('orange', 0.153, 0.08, [x, 0.36, z]).tube('dark', 0.12, 0.03, [x, 0.51, z]);

  /* The lander waiting on its pad. */
  const [lx, lz] = [7.35, -2.05];
  k.shape('white', new THREE.LatheGeometry([[0, 0.5], [0.42, 0.5], [0.52, 0.62], [0.56, 1.2], [0.5, 1.8], [0.34, 2.3], [0.13, 2.62], [0, 2.7]].map(([r, y]) => new THREE.Vector2(r, y)), 40), [lx, 0, lz]);
  k.tube('violet', 0.566, 0.2, [lx, 1.1, lz], undefined, 40).tube('orange', 0.49, 0.05, [lx, 1.9, lz], undefined, 40, 0.475).tube('dark', 0.34, 0.24, [lx, 0.4, lz], undefined, 28, 0.2).ring('steel', 0.2, 0.035, [lx, 1.5, lz + 0.53]).tube(paints.glow(0x8fd8ff, 1.4), 0.17, 0.02, [lx, 1.5, lz + 0.54], [Math.PI / 2, 0, 0], 28);
  for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + Math.PI / 4, [c, s] = [Math.cos(a), Math.sin(a)]; k.line('steel', 0.03, [[lx + c * 0.45, 0.75, lz + s * 0.45], [lx + c * 0.62, 0.4, lz + s * 0.62], [lx + c * 0.72, 0.06, lz + s * 0.72]], false).tube('dark', 0.1, 0.04, [lx + c * 0.72, 0.03, lz + s * 0.72]); }
  k.line('orange', 0.03, [[lx + 0.5, 0.9, lz], [lx + 1.0, 0.25, lz + 0.1], [lx + 1.6, 0.05, lz - 0.2], [9.3, 0.25, -2.2]]);
  group.add(k.done());

  /* Each arch has its own lights, off until the robot reaches it. */
  const lights = ARCH_X.map((x) => {
    const m = new THREE.MeshBasicMaterial({ color: 0x223038 });
    const g = new Kit(paints).box(m, [0.05, 0.03, 2.3], [x, 1.875, 0]).box(m, [0.05, 1.5, 0.022], [x, 0.98, -1.232]).done(false);
    const glow = beam(0x5fe6f5, 1.25, 1.9, 0);
    glow.position.set(x, 1.9, 0);
    group.add(g, glow);
    return { m, glow };
  });

  /* A ring in the floor fills up as the robot turns. */
  const ringT = { value: 0 };
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.6, 0.68, 96), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { uTurn: ringT, uOn: { value: 0 } },
    vertexShader: 'varying vec2 vP; void main() { vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'uniform float uTurn, uOn; varying vec2 vP; void main() { float a = atan(vP.y, vP.x) / 6.28318; a = a < 0.0 ? a + 1.0 : a; float on = step(a, uTurn * 0.25) ; float tick = step(0.12, fract(a * 48.0)); gl_FragColor = vec4(mix(vec3(0.10, 0.12, 0.16), vec3(3.2, 1.15, 0.35), on * uOn), 0.95 * tick); }',
  }));
  ring.rotation.x = -Math.PI / 2;
  ring.position.set(TURN_X, 0.004, 0);
  group.add(ring);

  /* The big door: two leaves. */
  const leaf = (side: number) => {
    const g = new Kit(paints).box('tealslat', [1.6, 2.7, 0.1], [0, 1.35, 0], undefined, 0.02).box('dark', [1.6, 0.1, 0.13], [0, 0.9, 0]).box('dark', [1.6, 0.1, 0.13], [0, 1.8, 0]).box('yellow', [0.07, 2.7, 0.125], [-side * 0.765, 1.35, 0]).box('teal', [0.9, 0.55, 0.13], [side * 0.1, 1.35, 0], undefined, 0.03).done();
    g.position.set(TURN_X + side * 0.8, 0, -3.1);
    group.add(g);
    return g;
  };
  const doors = [leaf(-1), leaf(1)] as const;
  const doorLight = new THREE.MeshBasicMaterial({ color: 0x401018 });
  group.add(new Kit(paints).box(doorLight, [0.03, 2.6, 0.02], [TURN_X - 1.6, 1.35, -2.73]).box(doorLight, [0.03, 2.6, 0.02], [TURN_X + 1.6, 1.35, -2.73]).box(doorLight, [3.1, 0.03, 0.02], [TURN_X, 2.68, -2.73]).done(false));
  const lampL = warner(paints, 0xffa02c), lampR = warner(paints, 0xffa02c);
  lampL.group.position.set(TURN_X - 1.7, 2.96, -2.7); lampR.group.position.set(TURN_X + 1.7, 2.96, -2.7);
  const steam = spray(pics.lite ? 40 : 90, pics.dots, { color: 0xb9c8e6, speed: 0.7, fall: -0.4, life: 2.2, size: 90, up: 0.3, soft: true });
  steam.from.set(lx, 0.25, lz);
  const crane = workArm(paints, 'orange', 1.2);
  crane.group.position.set(13.9, 0, -1.6);
  group.add(lampL.group, lampR.group, steam.points, crane.group);

  const things = bayThings(paints, sign('2 Launch bay', 0.23, 'rgb(236 246 250)'));
  group.add(things.group);

  const on = new THREE.Color(0x5fe6f5), off = new THREE.Color(0x1a2a33), red = new THREE.Color(0xd02038), green = new THREE.Color(GREEN);
  return {
    group,
    tick({ s, t, robot, turn }) {
      ARCH_X.forEach((x, i) => {
        // It lights as the nose reaches it, with a flash that settles.
        const past = s < 1.12 ? 0 : clamp((robot.x + 0.35 - x) / 0.22, 0, 1);
        const flash = past * (1 + 1.1 * Math.max(0, 1 - Math.abs(robot.x - x) / 0.5));
        lights[i]!.m.color.copy(off).lerp(on, past).multiplyScalar(1 + 1.6 * flash);
        lights[i]!.glow.material.uniforms.uPower!.value = 0.09 * flash;
        lights[i]!.glow.visible = past > 0.01;
        for (const b of archBars[i]!) b.on = past * 1.3 * (0.7 + flash * 0.3);
      });
      things.tick(s, s < 1.12 ? 0 : ARCH_X.filter((x) => robot.x + 0.3 > x).length);
      ringT.value = turn / (Math.PI / 2);
      ring.material.uniforms.uOn!.value = 1;
      const go = ramp(s, ...BEATS.green), open = ramp(s, ...BEATS.gate);
      doorLight.color.copy(red).lerp(green, go).multiplyScalar(1.4 + go);
      wallBars[1]!.on = wallBars[2]!.on = 0.25 + go;
      for (const b of [wallBars[1]!, wallBars[2]!]) b.color.copy(red).lerp(green, go);
      wallBars[3]!.on = open * 0.9;
      doors[0].position.x = TURN_X - 0.8 - open * 1.5; doors[1].position.x = TURN_X + 0.8 + open * 1.5;
      lampL.tick(t, go * (1 - ramp(s, 2.1, 2.2))); lampR.tick(t + 0.4, go * (1 - ramp(s, 2.1, 2.2)));
      steam.tick(t, 0.8);
      crane.pose(-0.9 + 0.5 * Math.sin(t * 0.3), 0.1 + 0.25 * Math.sin(t * 0.37), 1.25 + 0.3 * Math.sin(t * 0.5), 0.7);
      floor.refresh();
    },
  };
}

/* ================================================================ 3. the crater */

export function crater(paints: Paints, pics: Pictures): Place {
  const group = new THREE.Group();
  /* Rings round the crater, close together at the edge, so the edge is sharp. */
  const rings: number[] = [];
  for (let r = 0; r < CRATER.r - 1; r += 0.42) rings.push(r);
  for (let r = CRATER.r - 1; r < CRATER.r - 0.24; r += 0.075) rings.push(r);
  for (let i = 0; i <= 26; i++) rings.push(CRATER.r - 0.23 + (0.24 * i) / 26);
  for (let r = CRATER.r + 0.02, w = 0.07; r < 62; r += w, w = Math.min(2.4, w * 1.09)) rings.push(r);
  const around = pics.lite ? 260 : 420;
  const at: number[] = [], faces: number[] = [], tint: number[] = [];
  const layers = [0xffb48a, 0x6a4a63, 0x9b6a72, 0x4a3452, 0x83566e, 0x3c2a48].map((c) => new THREE.Color(c)), soft = new THREE.Color();
  const turnTo = Math.atan2(TURN_X - CRATER.x, EDGE_Z - CRATER_Z);
  for (const r of rings) for (let i = 0; i < around; i++) {
    // More points toward the road, where the camera is.
    const u = (i / around) * 2 - 1, a = turnTo + Math.PI * (0.35 * u + 0.65 * u ** 3);
    const x = CRATER.x + Math.sin(a) * r, z = CRATER_Z + Math.cos(a) * r;
    const y = r > CRATER.r && z > DOOR_Z - 0.2 ? -0.06 : ground(x, z), into = CRATER.r - r;
    // The cliff shows layers of rock, pale at the lip, and sticks out here and there.
    const cliff = into > 0 && into < 0.232;
    const out = cliff ? (bumps(a * 60, y * 5) - 0.5) * 0.16 * Math.min(1, -y * 2.5) : 0;
    at.push(x - Math.sin(a) * out, y, z - Math.cos(a) * out);
    if (cliff) soft.copy(layers[Math.min(5, Math.floor(-y * 4.2 + bumps(a * 22, 3) * 0.7))]!).multiplyScalar(1.5); else soft.setScalar(1);
    tint.push(soft.r, soft.g, soft.b);
  }
  for (let j = 0; j < rings.length - 1; j++) for (let i = 0; i < around; i++) { const n = (i + 1) % around, [a, b, c, d] = [j * around + i, j * around + n, (j + 1) * around + i, (j + 1) * around + n]; faces.push(a, c, b, b, c, d); }
  const land = new THREE.BufferGeometry();
  land.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  land.setAttribute('color', new THREE.Float32BufferAttribute(tint, 3));
  land.setIndex(faces);
  land.computeVertexNormals();
  const soil = new THREE.MeshStandardMaterial({ color: 0x57495f, vertexColors: true, roughness: 0.95, metalness: 0 });
  weather(soil, { map: pics.ground, size: 2.6, bump: 0.85, tone: 0.95, rough: 0.1 });
  const terrain = new THREE.Mesh(land, soil);
  terrain.receiveShadow = true;
  group.add(terrain);

  /* Rocks, thicker by the rim and never on the road. */
  let seed = 5;
  const next = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (const [count, most] of [[pics.lite ? 260 : 620, 0.1], [90, 0.42]] as const) {
    const g = new THREE.IcosahedronGeometry(1, 2), p = g.attributes.position!;
    for (let i = 0; i < p.count; i++) { const v = new THREE.Vector3().fromBufferAttribute(p, i); v.multiplyScalar(0.72 + 0.5 * bumps(v.x * 1.4 + 7, v.y * 1.4 + v.z * 1.1)); p.setXYZ(i, v.x, v.y * 0.72, v.z); }
    g.computeVertexNormals();
    const rock = new THREE.MeshStandardMaterial({ color: 0x5f5262, roughness: 0.92 });
    const rocks = new THREE.InstancedMesh(g, rock, count);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion();
    for (let i = 0; i < count; i++) {
      let x = 0, z = 0;
      do { x = TURN_X + (next() - 0.5) * 24; z = DOOR_Z - 1.2 - next() * (most > 0.2 ? 24 : 9); } while (Math.abs(x - TURN_X) < 0.75 + most * 2 && z > EDGE_Z - 1);
      const size = most * (0.15 + 0.85 * next() ** 2.4);
      rocks.setMatrixAt(i, m.compose(new THREE.Vector3(x, ground(x, z) + size * 0.1, z), q.setFromEuler(new THREE.Euler(next() * 0.5, next() * 6.3, next() * 0.5)), new THREE.Vector3(size, size * (0.7 + next() * 0.6), size)));
    }
    rocks.castShadow = rocks.receiveShadow = true;
    group.add(rocks);
  }

  const k = new Kit(paints);
  /* The outside of the base, seen when the camera looks back or passes the door. */
  k.box('panel', [4.8, 4.2, 0.4], [TURN_X - 4.2, 2.1, DOOR_Z - 0.35]).box('panel', [4.8, 4.2, 0.4], [TURN_X + 4.2, 2.1, DOOR_Z - 0.35]).box('panel', [3.8, 1.5, 0.4], [TURN_X, 3.6, DOOR_Z - 0.35]);
  for (const side of [-1, 1]) {
    for (const x of [2.5, 3.8, 5.3]) k.box(paints.glow(0xffcf96, 1.5), [0.6, 0.34, 0.03], [TURN_X + side * x, 2.35, DOOR_Z - 0.56]).box('dark', [0.7, 0.44, 0.02], [TURN_X + side * x, 2.35, DOOR_Z - 0.555]);
    k.box('orange', [4.6, 0.1, 0.03], [TURN_X + side * 4.2, 1.5, DOOR_Z - 0.56]).box(paints.glow(GREEN, 1.6), [0.04, 2.5, 0.03], [TURN_X + side * 1.82, 1.3, DOOR_Z - 0.77]);
  }
  for (const x of [-6.2, -4.6, -3, -1.95, 1.95, 3, 4.6, 6.2]) k.box('hull', [0.2, 4.3, 0.3], [TURN_X + x, 2.15, DOOR_Z - 0.6], undefined, 0.04);
  k.box('panel', [3.6, 0.03, 0.9], [TURN_X, 0.002, DOOR_Z - 0.62], undefined, 0.01); for (let x = -1.7; x < 1.75; x += 0.2) k.box('yellow', [0.09, 0.004, 0.12], [TURN_X + x, 0.019, DOOR_Z - 0.98], [0, 0.6, 0]);
  /* Marker lamps along the road, joined by cable. */
  const posts: At[] = [];
  for (let i = 0; i < 5; i++) for (const side of [-1, 1]) {
    const z = DOOR_Z - 1.6 - i * 1.05, x = TURN_X + side * 0.82, y = ground(x, z);
    k.tube('dark', 0.035, 0.05, [x, y + 0.02, z]).tube('steel', 0.012, side < 0 ? 0.2 : 0.05, [x, y + (side < 0 ? 0.13 : 0.06), z]).tube(paints.glow(side < 0 ? 0xffb46b : 0xb18cff, 2.4), 0.022, 0.05, [x, y + (side < 0 ? 0.25 : 0.1), z]);
    if (side > 0) posts.push([x, y + 0.02, z]);
  }
  for (let i = 0; i < posts.length - 1; i++) { const [a, b] = [posts[i]!, posts[i + 1]!]; k.line('cable', 0.009, [a, [a[0] + 0.09, 0.02 + ground(a[0] + 0.09, (a[2] + b[2]) / 2), (a[2] + b[2]) / 2], b]); }
  /* A warning board by the edge, with its words on both sides. */
  const words = drawing(1024, 560, (g) => {
    g.fillStyle = 'rgb(255 200 48)'; g.fillRect(0, 0, 1024, 560); g.strokeStyle = 'rgb(20 16 10)'; g.lineWidth = 22; g.beginPath(); g.roundRect(24, 24, 976, 512, 36); g.stroke();
    stripes(g, 46, 418, 932, 92, 64);
    g.fillStyle = 'rgb(20 16 10)'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `850 168px ${css('--face')}`; g.fillText('Edge ahead', 512, 236, 880);
  }).map;
  const board = new THREE.MeshStandardMaterial({ map: words, roughness: 0.55, emissive: 0xffffff, emissiveMap: words, emissiveIntensity: 0.38 });
  const board0 = new THREE.Group(), [boardX, boardZ, wide, up] = [TURN_X - 1.62, EDGE_Z + 0.95, 0.86, 0.74], high = (wide * 560) / 1024;
  const legs = new Kit(paints).box('dark', [wide + 0.04, high + 0.04, 0.03], [0, up, -0.017]);
  for (const side of [-1, 1]) legs.tube('steel', 0.02, up + 0.1, [side * wide * 0.36, up / 2, -0.03]);
  board0.add(legs.done());
  for (const back of [0, 1]) { const m = new THREE.Mesh(new THREE.PlaneGeometry(wide, high), board); m.position.set(0, up, back * -0.034); m.rotation.y = back * Math.PI; board0.add(m); }
  board0.position.set(boardX, ground(boardX, boardZ), boardZ); board0.rotation.set(0, 2.3, 0, 'YXZ'); group.add(board0);
  /* A mast with a dish. */
  k.tube('steel', 0.05, 3.4, [TURN_X - 4.6, 1.8, -6.6]).ring('steel', 0.3, 0.02, [TURN_X - 4.6, 2.4, -6.6], [Math.PI / 2, 0, 0]).shape('white', new THREE.SphereGeometry(0.75, 32, 12, 0, 7, 0, 0.75), [TURN_X - 4.55, 2.95, -6.5], [2.2, 0.5, 0]).line('cable', 0.012, [[TURN_X - 4.6, 3.3, -6.6], [TURN_X - 3.4, 1.8, -5.4], [TURN_X - 2.4, 2.6, DOOR_Z - 0.6]]);

  /* Across the crater: the lights of the places that come next. */
  const [fx, fz] = [CRATER.x + 2.5, CRATER_Z - CRATER.r - 7];
  const fy = ground(fx, fz);
  k.shape('hull', new THREE.SphereGeometry(4.4, 40, 14, 0, 7, 0, Math.PI / 2), [fx, fy - 0.3, fz]).tube('dark', 4.6, 0.7, [fx, fy + 0.2, fz], undefined, 40).ring(paints.glow(FLARE, 2.6), 4.62, 0.05, [fx, fy + 0.62, fz], [Math.PI / 2, 0, 0]).ring(paints.glow(VIOLET, 2.2), 3.4, 0.05, [fx, fy + 2.55, fz], [Math.PI / 2, 0, 0]);
  for (let i = 0; i < 26; i++) { const x = fx - 13 + next() * 21, z = fz - 2 + next() * 4; if (Math.abs(x - fx) > 5) { const h = 0.7 + next() * 2.1; k.box('hull', [0.8 + next() * 0.9, h, 0.9], [x, ground(x, z) + h / 2, z], undefined, 0.04).box(paints.glow([WARM, VIOLET, TEAL][i % 3]!, 2), [0.5, 0.05, 0.02], [x, ground(x, z) + h * (0.4 + next() * 0.4), z + 0.47]); } }

  /* Crystals on the crater floor glow and light the haze. */
  const crystal = new THREE.MeshStandardMaterial({ color: 0x5a2fc0, emissive: 0x7a3cff, emissiveIntensity: 0.75, roughness: 0.2, metalness: 0.1, flatShading: true });
  const pink = new THREE.MeshStandardMaterial({ color: 0xb03078, emissive: 0xff3d8a, emissiveIntensity: 0.65, roughness: 0.2, flatShading: true });
  for (let i = 0; i < 24; i++) {
    const a = turnTo + (next() - 0.5) * 2.7, r = CRATER.r - 1.6 - next() * 7, cx = CRATER.x + Math.sin(a) * r, cz = CRATER_Z + Math.cos(a) * r, size = 0.7 + next() * 1.1;
    for (let j = 0; j < 5; j++) { const h = size * (0.6 + next()), g = new THREE.ConeGeometry(0.16 * size, h, 6); k.shape(i % 3 ? crystal : pink, g, [cx + (next() - 0.5) * size * 0.8, ground(cx, cz) + h * 0.4, cz + (next() - 0.5) * size * 0.8], [(next() - 0.5) * 0.9, 0, (next() - 0.5) * 0.9]); }
  }
  group.add(k.done());
  /* The base shuts its door behind the robot. */
  const shut = [-1, 1].map((side) => { const d = new Kit(paints).box('tealslat', [1.72, 2.86, 0.08], [0, 1.43, 0], undefined, 0.02).box('hull', [1.72, 0.1, 0.11], [0, 0.95, 0]).box('hull', [1.72, 0.1, 0.11], [0, 1.95, 0]).box('yellow', [0.07, 2.86, 0.1], [-side * 0.82, 1.43, 0]).done(false); d.position.set(TURN_X + side * 2.62, 0, DOOR_Z - 0.62); group.add(d); return { d, side }; });
  const haze = drawing(256, 256, (g) => { const w = g.createRadialGradient(128, 128, 0, 128, 128, 128); w.addColorStop(0, 'rgb(255 255 255 / 0.5)'); w.addColorStop(0.5, 'rgb(255 255 255 / 0.16)'); w.addColorStop(1, 'rgb(255 255 255 / 0)'); g.fillStyle = w; g.fillRect(0, 0, 256, 256); }).map;
  const clouds = [[-3, -3.4, -6, 0x7a3cff, 13], [4, -3.2, -9, 0xff3d8a, 12], [-1, -3.8, -13, 0x4a4dff, 17], [6, -1.4, -24, 0xff7a4a, 15], [-8, -1.2, -26, 0x7a3cff, 18]].map(([x, y, z, c, size]) => {
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: haze, color: c!, transparent: true, opacity: 0.3, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
    sprite.position.set(TURN_X + x!, y!, EDGE_Z + z!); sprite.scale.set(size!, size! * 0.42, 1); sprite.userData.x = sprite.position.x;
    group.add(sprite);
    return sprite;
  });

  /* Tracks the wheels press into the dust, as far back as the robot has come. */
  const trackLook = drawing(32, 64, (g) => { g.clearRect(0, 0, 32, 64); g.fillStyle = 'rgb(20 14 24 / 0.55)'; g.fillRect(2, 0, 28, 64); g.fillStyle = 'rgb(10 6 14 / 0.7)'; for (let y = -16; y < 64; y += 16) { g.beginPath(); g.moveTo(2, y + 16); g.lineTo(30, y); g.lineTo(30, y + 7); g.lineTo(2, y + 23); g.fill(); } }).map;
  trackLook.wrapT = THREE.RepeatWrapping;
  const reach = { value: 0 };
  const press = new THREE.MeshStandardMaterial({ map: trackLook, transparent: true, depthWrite: false, roughness: 1, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
  press.onBeforeCompile = (shader) => {
    shader.uniforms.uReach = reach;
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying float vZ;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvZ = position.z;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vZ; uniform float uReach;').replace('#include <map_fragment>', 'if (vZ < uReach) discard;\n#include <map_fragment>');
  };
  for (const side of [-0.201, 0.201]) {
    const g = new THREE.BufferGeometry(), v: number[] = [], uv: number[] = [], f: number[] = [], n = 90;
    for (let i = 0; i <= n; i++) { const z = DOOR_Z - 1 + (EDGE_Z + 0.2 - DOOR_Z + 1) * (i / n); for (const e of [-0.026, 0.026]) { const x = TURN_X + side + e; v.push(x, ground(x, z) + 0.006, z); uv.push(e < 0 ? 0 : 1, i * 0.55); } if (i < n) { const a = i * 2; f.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } }
    g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(f); g.computeVertexNormals();
    group.add(new THREE.Mesh(g, press));
  }

  const kick = spray(pics.lite ? 40 : 100, pics.dots, { color: 0x9a8590, speed: 0.5, fall: 0.5, life: 0.9, size: 38, up: 0.5, soft: true });
  /* Pebbles the robot nudges over the edge. */
  const pebbles = Array.from({ length: 12 }, (_, i) => { const p = new THREE.Mesh(new THREE.IcosahedronGeometry(0.012 + 0.016 * next(), 0), new THREE.MeshStandardMaterial({ color: 0x8d7d88, roughness: 0.9, flatShading: true })); p.userData = { x: TURN_X + (next() - 0.5) * 0.5, z: EDGE_Z + 0.03 + next() * 0.08, late: i * 0.0035, turn: next() * 8 }; p.castShadow = true; group.add(p); return p; });
  /* A small rover going about its work on the far side. */
  const rover = new Kit(paints).box('white', [0.7, 0.22, 0.42], [0, 0.32, 0], undefined, 0.04).box('orange', [0.24, 0.2, 0.36], [0.2, 0.52, 0], undefined, 0.04).box(paints.glow(WARM, 4), [0.02, 0.05, 0.28], [0.36, 0.34, 0]).tube('dark', 0.13, 0.5, [0.24, 0.13, 0], [Math.PI / 2, 0, 0]).tube('dark', 0.13, 0.5, [-0.24, 0.13, 0], [Math.PI / 2, 0, 0]).done();
  const ray = beam(WARM, 0.8, 3.4, 0.22);
  ray.rotation.z = Math.PI / 2 - 0.05; ray.position.set(0.36, 0.34, 0);
  rover.add(ray);
  group.add(kick.points, rover);

  let fell = 0;
  return {
    group,
    tick({ s, t, dt, robot, speed }) {
      // Nudged loose by the scroll, and then they fall by themselves.
      fell = s > 2.56 ? fell + dt * 0.9 : s < 2.54 ? 0 : fell;
      reach.value = robot.z + 0.14;
      // The bridge is here, so the warning folds down flat.
      board0.rotation.x = -1.5 * ramp(s, 2.97, 3.08);
      const closed = ramp(s, 2.27, 2.42);
      for (const { d, side } of shut) d.position.x = TURN_X + side * (2.62 - 1.76 * closed);
      kick.from.set(robot.x, 0.03, robot.z + 0.16);
      kick.push.set(0, 0, speed * 0.25);
      kick.tick(t, robot.z < DOOR_Z - 1 ? clamp(speed * 0.7, 0, 0.9) : 0);
      for (const p of pebbles) {
        const d = p.userData as { x: number; z: number; late: number; turn: number };
        const go = Math.max(0, (s - 2.535 - d.late) / 0.2, fell - d.late * 12), z = d.z - go * 0.42;
        const drop = Math.max(0, go - 0.25);
        p.position.set(d.x, Math.max(0.012 - drop * drop * 5.2, -1.45), z);
        p.rotation.set(go * d.turn, go * 5, 0);
      }
      const a = t * 0.05;
      rover.position.set(TURN_X + 5.6 + Math.sin(a) * 2.4, 0, -6.4 + Math.cos(a) * 0.5);
      rover.position.y = ground(rover.position.x, rover.position.z) - 0.02;
      rover.rotation.y = Math.cos(a) > 0 ? 0 : Math.PI;
      for (const [i, c] of clouds.entries()) c.position.x = (c.userData.x as number) + Math.sin(t * 0.06 + i * 2) * 1.1;
    },
  };
}
