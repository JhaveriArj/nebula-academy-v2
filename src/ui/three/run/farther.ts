import * as THREE from 'three';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { makePlace } from '../../arena/place';
import { weather } from '../weather';
import { DECK, EDGE_Z, HUB, LAUNCH_Z, TURN_X, bumps } from './land';
import { Kit, bar, clamp, css, drawing, ramp, spray, workArm, type At, type Bar, type Paints } from './kit';
import { floorOf, plates, sign, stripes, type Pictures, type Place } from './places';
import { BEATS, PRIZE, ROCKS, rockX } from './story';

/* The far half of the run: a yard of drifting rocks, the control room, and the arena. Metres, y up. The robot
   drives toward -z the whole way. */

const EMERALD = 0x2ee58f, GOLD = 0xffc53d, IVORY = 0xfff0cf;
const dice = (seed: number) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;

const DENTS = [[0.8, 0.4, 0.45, 0.42], [-0.5, 0.3, 0.8, 0.5], [0.1, 0.9, -0.3, 0.36], [0.2, -0.6, 0.75, 0.34], [-0.85, -0.3, -0.35, 0.45], [0.5, 0.1, -0.85, 0.5]] as const;

/** A lumpy stone. Each seed gives a different one. */
function stone(seed: number, detail = 3): THREE.BufferGeometry {
  const plain = new THREE.IcosahedronGeometry(1, detail);
  plain.deleteAttribute('normal'); plain.deleteAttribute('uv');
  const g = mergeVertices(plain), p = g.attributes.position!, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const big = bumps(v.x * 1.1 + seed * 7, v.y * 1.1 + v.z * 1.3 + seed), small = bumps(v.x * 3.4 + seed, v.y * 3.1 - v.z * 2.7);
    // A few round dents, as on a real one.
    let dent = 0;
    for (const [a, b, c, r] of DENTS) { const d = Math.hypot(v.x - a * (seed % 2 ? 1 : -1), v.y - b, v.z - c) / r; if (d < 1.25) dent += r * (d < 1 ? -0.34 * (1 - d * d) : 0.05 * (1.25 - d) * 4); }
    v.multiplyScalar(0.62 + 0.62 * big + 0.18 * small + dent);
    p.setXYZ(i, v.x, v.y * 0.84, v.z);
  }
  g.computeVertexNormals();
  return g;
}

/* ================================================================ 4. the asteroid yard */

export function yard(paints: Paints, pics: Pictures): Place {
  const group = new THREE.Group(), deck = new THREE.Group();
  const long = DECK.near - DECK.far, mid = (DECK.near + DECK.far) / 2, half = DECK.wide / 2;
  const edge = [-1, 1].map((s) => bar([TURN_X + s * (half - 0.09), 0.04, DECK.near], [TURN_X + s * (half - 0.09), 0.04, DECK.far], EMERALD, 0.05, 0.9));
  const gate = [-1, 1].map((s) => bar([TURN_X + s * 0.98, 0.05, DECK.far + 0.12], [TURN_X + s * 0.98, 2.3, DECK.far + 0.12], GOLD, 0.05, 0.8));
  const bars: Bar[] = [...edge, ...gate];
  const map = plates(DECK.wide, long, 0.74, (g, k) => {
    const X = (x: number) => (x + half) * k, Z = (z: number) => (z + long / 2) * k;
    // Three lanes, and a target where the ball waits.
    g.setLineDash([0.3 * k, 0.22 * k]); g.strokeStyle = 'rgb(208 255 230)'; g.lineWidth = 0.03 * k;
    for (const x of [-0.5, 0.5]) { g.beginPath(); g.moveTo(X(x), Z(-long / 2 + 1.4)); g.lineTo(X(x), Z(long / 2 - 0.4)); g.stroke(); }
    g.setLineDash([]);
    g.strokeStyle = 'rgb(255 214 92)'; g.lineWidth = 0.04 * k;
    for (const r of [0.2, 0.32]) { g.beginPath(); g.arc(X(PRIZE.x - TURN_X), Z(PRIZE.z - mid), r * k, 0, 7); g.stroke(); }
    stripes(g, X(-half + 0.2), Z(long / 2 - 0.2), (DECK.wide - 0.4) * k, 0.16 * k, 0.12 * k);
    stripes(g, X(-0.95), Z(-long / 2 + 0.1), 1.9 * k, 0.26 * k, 0.12 * k);
  });
  const floor = floorOf(DECK.wide, long, [TURN_X, 0, mid], map, pics.worn, bars);
  deck.add(floor.mesh);
  const k = new Kit(paints), glow = paints.glow(EMERALD, 2.2);
  k.box('dark', [DECK.wide + 0.06, 0.2, long + 0.04], [TURN_X, -0.115, mid], undefined, 0.03);
  for (const s of [-1, 1]) {
    k.box(glow, [0.035, 0.02, long - 0.1], [TURN_X + s * (half - 0.09), 0.012, mid]).box('hull', [0.13, 0.13, long], [TURN_X + s * (half + 0.04), 0.0, mid], undefined, 0.03);
    k.line('steel', 0.05, [[TURN_X + s * 1.1, -0.35, DECK.near - 0.3], [TURN_X + s * 1.1, -0.5, mid], [TURN_X + s * 1.1, -0.35, DECK.far + 0.3]], false);
    // Engines that hold the deck up.
    for (const z of [DECK.near - 0.9, mid, DECK.far + 1.4]) k.tube('hull', 0.34, 0.5, [TURN_X + s * (half - 0.1), -0.42, z], undefined, 28, 0.24).ring('orange', 0.3, 0.025, [TURN_X + s * (half - 0.1), -0.36, z], [Math.PI / 2, 0, 0]).tube(paints.glow(0x7dffd0, 2.6), 0.24, 0.03, [TURN_X + s * (half - 0.1), -0.68, z], undefined, 28);
    // Low lamps along the side, so the edge is easy to read.
    for (let z = DECK.near - 0.5; z > DECK.far + 0.6; z -= 1.35) k.tube('dark', 0.03, 0.16, [TURN_X + s * (half + 0.04), 0.13, z]).tube(glow, 0.022, 0.045, [TURN_X + s * (half + 0.04), 0.23, z]);
  }
  for (let z = DECK.near - 0.8; z > DECK.far; z -= 1.1) k.box('hull', [DECK.wide - 0.4, 0.1, 0.12], [TURN_X, -0.26, z], undefined, 0.02);

  /* The front of the control room, with the door in it. */
  const face = DECK.far - 0.1;
  for (const s of [-1, 1]) {
    k.box('white', [3.1, 3.5, 0.34], [TURN_X + s * 2.5, 1.55, face], undefined, 0.05).box('panel', [2.3, 0.9, 0.06], [TURN_X + s * 2.5, 0.75, face + 0.19], undefined, 0.03).box('hull', [2.3, 0.08, 0.05], [TURN_X + s * 2.5, 1.5, face + 0.19]).box('dark', [0.2, 2.7, 0.5], [TURN_X + s * 1.07, 1.3, face + 0.06], undefined, 0.04).box(paints.glow(GOLD, 2.3), [0.035, 2.25, 0.02], [TURN_X + s * 0.98, 1.17, face + 0.32]);
    k.box('white', [2.4, 2.9, 0.3], [TURN_X + s * 5, 1.1, face - 0.7], [0, -s * 0.5, 0], 0.05);
    for (let i = 0; i < 3; i++) k.box(paints.glow(IVORY, 1.7), [0.34, 0.2, 0.02], [TURN_X + s * (1.75 + i * 0.52), 2.25, face + 0.18]);
  }
  k.box('white', [8.1, 0.95, 0.4], [TURN_X, 2.95, face], undefined, 0.06).box('dark', [2.4, 0.22, 0.52], [TURN_X, 2.5, face + 0.05], undefined, 0.04).box('orange', [8.12, 0.07, 0.42], [TURN_X, 3.36, face]);
  /* One mast on the far side of the bridge, with the name hung out over the way in. */
  const mast = DECK.near - 0.2;
  k.box('hull', [0.1, 2.3, 0.1], [TURN_X - 1.12, 1.15, mast], undefined, 0.02).box(glow, [0.02, 1.9, 0.02], [TURN_X - 1.12, 1.1, mast + 0.055]).box('hull', [2.2, 0.07, 0.07], [TURN_X - 0.1, 2.22, mast], undefined, 0.02).line('cable', 0.01, [[TURN_X - 1.12, 2.3, mast], [TURN_X - 0.1, 2.42, mast], [TURN_X + 0.95, 2.25, mast]], false);
  k.box('panel', [1.8, 0.34, 0.08], [TURN_X, 1.97, mast], undefined, 0.03).box('orange', [1.8, 0.04, 0.09], [TURN_X, 2.12, mast]);
  for (const s of [-1, 1]) { const n = sign('4 Asteroid yard', 0.19, 'rgb(226 255 240)'); n.position.set(TURN_X, 1.95, mast + s * 0.045); if (s < 0) n.rotation.y = Math.PI; deck.add(n); }
  deck.add(k.done());
  const name = sign('Control room', 0.3, 'rgb(28 34 52)');
  name.position.set(TURN_X, 2.96, face + 0.206);
  deck.add(name);
  const leaves = [-1, 1].map((s) => { const d = new Kit(paints).box('panel', [0.98, 2.4, 0.1], [0, 1.2, 0], undefined, 0.03).box('orange', [0.98, 0.1, 0.11], [0, 0.7, 0]).box('dark', [0.06, 1.0, 0.12], [-s * 0.36, 1.35, 0], undefined, 0.02).done(); d.position.set(TURN_X + s * 0.49, 0, face - 0.02); deck.add(d); return { d, s }; });

  /* The bridge: planks fly out from the deck and lock down one by one, toward the edge. */
  const count = 9, step = (EDGE_Z - DECK.near + 0.02) / count;
  const plank = new Kit(paints).box('panel', [1.24, 0.07, step - 0.025], [0, -0.036, 0], undefined, 0.015).box('orange', [0.06, 0.075, step - 0.025], [-0.59, -0.034, 0]).box('orange', [0.06, 0.075, step - 0.025], [0.59, -0.034, 0]).box(glow, [0.9, 0.006, 0.018], [0, 0.002, 0]).box('dark', [0.5, 0.08, step * 0.6], [0, -0.1, 0]).done();
  const planks = Array.from({ length: count }, (_, i) => { const p = plank.clone(); group.add(p); return { p, z: DECK.near + step * (i + 0.5), i }; });

  /* Rocks. Two cross the deck in front of the robot. The rest hang all round it. */
  const next = dice(23);
  const skin = (color: number) => { const m = new THREE.MeshStandardMaterial({ color, roughness: 0.92 }); weather(m, { map: pics.ground, size: 0.9, bump: 0.7, tone: 0.9, rough: 0.1 }); return m; };
  const grey = skin(0x6e7a78), dark = skin(0x4a5560);
  const crystal = new THREE.MeshStandardMaterial({ color: 0x0f8a58, emissive: 0x1fe08a, emissiveIntensity: 1.5, roughness: 0.18, flatShading: true });
  const shapes = [1, 2, 3, 4].map((n) => stone(n, pics.lite ? 9 : 16));
  const spikes = (n: number) => { const c = new Kit(paints); for (let i = 0; i < n; i++) { const a = next() * 6.3, b = next() * 2 - 1, h = 0.35 + next() * 0.4; const way = new THREE.Vector3(Math.cos(a) * Math.sqrt(1 - b * b), b, Math.sin(a) * Math.sqrt(1 - b * b)), turn = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), way)); way.multiplyScalar(0.92); c.shape(crystal, new THREE.ConeGeometry(0.13, h * 1.7, 6), [way.x, way.y * 0.84, way.z], [turn.x, turn.y, turn.z]); } return c.done(); };
  const crossing = ROCKS.map((r, i) => {
    const rock = new THREE.Group(), body = new THREE.Mesh(shapes[i], i ? dark : grey);
    body.castShadow = body.receiveShadow = true;
    rock.add(body, spikes(5));
    rock.scale.setScalar(r.r);
    group.add(rock);
    const dust = spray(pics.lite ? 14 : 30, pics.dots, { color: 0x7fae9a, speed: 0.35, fall: 0.2, life: 1.2, size: 30, up: 0.4, soft: true });
    group.add(dust.points);
    return { rock, dust, r };
  });
  const drift = Array.from({ length: pics.lite ? 16 : 30 }, (_, i) => {
    const side = i % 2 ? 1 : -1, far = next() ** 1.5, size = 0.14 + next() * 0.4 + far * 1.4;
    const rock = new THREE.Group(), body = new THREE.Mesh(shapes[i % 4], i % 3 ? grey : dark);
    rock.add(body);
    if (i % 3 === 0) rock.add(spikes(4));
    rock.scale.setScalar(size);
    group.add(rock);
    return { rock, x: TURN_X + side * (half + 1.1 + size + next() * 3 + far * 14), y: -1.6 + next() * 3.4 + far * (next() * 5 - 1.5), z: DECK.near + 2 - next() * (long + 1) - far * 5, spin: (next() - 0.5) * 0.5, k: next() * 6.3 };
  });
  group.add(deck);

  return {
    group,
    tick({ s, t }) {
      const up = ramp(s, ...BEATS.rise), low = (up - 1) * 7.5;
      deck.position.y = low + (1 - up) * 0.05 * Math.sin(t * 2);
      const [from, to] = BEATS.planks, each = (to - from) * 0.4;
      for (const { p, z, i } of planks) {
        const at = from + ((to - from - each) * i) / (count - 1), go = ramp(s, at, at + each);
        p.visible = go > 0.002;
        p.position.set(TURN_X, Math.sin(go * Math.PI) * 0.7 - (1 - go) * 0.3, THREE.MathUtils.lerp(DECK.near - 0.2, z, go));
        p.rotation.set((1 - go) * -2.6, 0, (1 - go) * (i % 2 ? 0.7 : -0.7));
      }
      const open = ramp(s, ...BEATS.door);
      for (const { d, s: side } of leaves) d.position.x = TURN_X + side * (0.49 + open * 0.94);
      gate.forEach((b) => { b.on = 0.5 + open * 0.8; });
      floor.refresh();
      crossing.forEach(({ rock, dust, r }, i) => {
        const x = rockX(i as 0 | 1, s);
        rock.position.set(x, 0.5 + low + 0.04 * Math.sin(t * 1.1 + i * 2) + Math.max(0, Math.abs(x - TURN_X) - half) * 0.24, r.z);
        rock.rotation.set(t * 0.12 + s * 5, t * 0.17, s * 7 * (i ? -1 : 1));
        rock.visible = Math.abs(x - TURN_X) < 9;
        dust.from.set(x, 0.05, r.z);
        dust.tick(t, Math.abs(x - TURN_X) < half ? 0.7 : 0);
      });
      for (const d of drift) { d.rock.position.set(d.x + Math.sin(t * 0.13 + d.k) * 0.25, d.y + low * 1.3 + Math.sin(t * 0.2 + d.k * 2) * 0.18, d.z); d.rock.rotation.set(t * d.spin, t * d.spin * 0.7 + d.k, d.k); }
    },
  };
}

/** The ball from the yard: it lights up whatever is near it. */
export function makePrize(): THREE.Group {
  const skin = drawing(256, 128, (g) => { g.fillStyle = 'rgb(255 226 120)'; g.fillRect(0, 0, 256, 128); g.fillStyle = 'rgb(214 120 20)'; for (let y = 0; y < 5; y++) for (let x = 0; x < 10; x++) { g.beginPath(); g.ellipse(x * 25.6 + (y % 2) * 12.8 + 6, 14 + y * 25, 6.5, 6, 0, 0, 7); g.fill(); } }).map;
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.048, 28, 20), new THREE.MeshBasicMaterial({ map: skin, color: new THREE.Color(1.7, 1.5, 1.1) }));
  const soft = drawing(128, 128, (g) => { const w = g.createRadialGradient(64, 64, 4, 64, 64, 64); w.addColorStop(0, 'rgb(255 220 130 / 0.75)'); w.addColorStop(0.35, 'rgb(255 190 70 / 0.22)'); w.addColorStop(1, 'rgb(255 170 40 / 0)'); g.fillStyle = w; g.fillRect(0, 0, 128, 128); }).map;
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: soft, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
  halo.scale.setScalar(0.42);
  return new THREE.Group().add(ball, halo);
}

/* ================================================================ 5. the control room */

/** A circle of light grows from the robot. Inside it, this material is gone. */
function openUp(material: THREE.MeshStandardMaterial, reach: { value: number }): void {
  const earlier = material.onBeforeCompile, key = material.customProgramCacheKey();
  material.onBeforeCompile = (shader, renderer) => {
    earlier.call(material, shader, renderer);
    shader.uniforms.uOpen = reach;
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vOpenAt;').replace('#include <project_vertex>', '#include <project_vertex>\nvOpenAt = (modelMatrix * vec4(transformed, 1.0)).xz;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vOpenAt; uniform float uOpen;')
      .replace('#include <opaque_fragment>', `float past = distance(vOpenAt, vec2(${TURN_X.toFixed(3)}, ${LAUNCH_Z.toFixed(3)})) - uOpen;
        if (past < 0.0) discard;
        outgoingLight += vec3(4.0, 2.6, 1.0) * exp(-past * 14.0) * step(0.01, uOpen);
        #include <opaque_fragment>`);
  };
  material.customProgramCacheKey = () => `open-${key}`;
}

/** How far apart the three machines stand. */
const GAP = 1.1;
/** Where the last loose line waits, from the robot. */
const STRAY = { x: 0.47, y: 0.565, z: 0.17 };
/** What is on the loose blocks, and which named group each belongs to. */
const GROUPS = [
  { name: 'driveForward()', color: 0xff7a35, ink: '--dark-flare', lines: ['leftDrive.setPower(0.5);', 'rightDrive.setPower(0.5);', 'sleep(1000);'] },
  { name: 'pickUp()', color: 0x35c98a, ink: '--dark-string', lines: ['intake.setPower(1);', 'sleep(800);', 'intake.setPower(0);'] },
  { name: 'launch()', color: 0x9a78ff, ink: '--dark-word', lines: ['flywheelPollen.setVelocity(2000);', 'pollenServo.setPower(1);', 'sleep(600);'] },
] as const;

export function control(paints: Paints, pics: Pictures): Place {
  const group = new THREE.Group(), shell = new THREE.Group(), cx = TURN_X;
  const R = HUB.r, reach = { value: 0 };
  const angle = (i: number) => (i / 14) * Math.PI * 2;
  const posts = Array.from({ length: 7 }, (_, i) => { const a = angle(i * 2 + 1); return bar([HUB.x + Math.sin(a) * (R - 0.16), 0.1, HUB.z + Math.cos(a) * (R - 0.16)], [HUB.x + Math.sin(a) * (R - 0.16), 2.5, HUB.z + Math.cos(a) * (R - 0.16)], IVORY, 0.07, 0.8); });
  const spots = GROUPS.map((g, i) => bar([cx - GAP + i * GAP - 0.5, 0.06, LAUNCH_Z - 1.72], [cx - GAP + i * GAP + 0.5, 0.06, LAUNCH_Z - 1.72], g.color, 0.05, 0));
  const map = plates(R * 2, R * 2, 0.9, (g, k) => {
    const c = R * k;
    g.fillStyle = 'rgb(232 226 208 / 0.42)'; g.fillRect(0, 0, 2 * c, 2 * c);
    for (const [r, w, col] of [[R - 0.5, 0.05, 'rgb(255 190 60)'], [2.3, 0.03, 'rgb(90 80 60)']] as const) { g.strokeStyle = col; g.lineWidth = w * k; g.beginPath(); g.arc(c, c, r * k, 0, 7); g.stroke(); }
    // The three painted ways from the robot to the machines.
    const [rx, rz] = [(cx - HUB.x) * k + c, (LAUNCH_Z - HUB.z) * k + c];
    g.lineWidth = 0.09 * k; g.lineCap = 'round';
    GROUPS.forEach((one, i) => { g.strokeStyle = `#${one.color.toString(16).padStart(6, '0')}`; g.beginPath(); g.moveTo(rx + (i - 1) * 0.16 * k, rz - 0.4 * k); g.lineTo(rx + (i - 1) * 0.16 * k, rz - 0.8 * k); g.lineTo(rx + (i - 1) * GAP * k, rz - 1.3 * k); g.lineTo(rx + (i - 1) * GAP * k, rz - 1.7 * k); g.stroke(); });
  });
  const floor = floorOf(R * 2, R * 2, [HUB.x, 0.006, HUB.z], map, pics.worn, [...posts, ...spots]);
  floor.mesh.geometry.dispose();
  (floor.mesh as THREE.Mesh).geometry = new THREE.CircleGeometry(R, 64);
  // The painted picture fits the square round the circle, as it did the plane.
  openUp(floor.mesh.material as THREE.MeshStandardMaterial, reach);
  group.add(floor.mesh);

  /* Walls, in panels with lights between them. They sink when the arena opens. */
  const k = new Kit(paints), warm = paints.glow(IVORY, 2);
  for (let i = 0; i < 14; i++) {
    const a = angle(i), [sx, cz] = [Math.sin(a), Math.cos(a)];
    const at = (r: number, y: number): At => [HUB.x + sx * r, y, HUB.z + cz * r];
    if (i !== 0) k.box('white', [1.78, 2.9, 0.12], at(R, 1.42), [0, a, 0], 0.04).box('panel', [1.4, 0.7, 0.07], at(R - 0.08, 0.5), [0, a, 0], 0.03).box('orange', [1.5, 0.04, 0.05], at(R - 0.08, 0.95), [0, a, 0]);
    else k.box('white', [1.8, 0.5, 0.12], at(R, 2.65), [0, a, 0], 0.04);
    const b = angle(i + 0.5);
    k.box('hull', [0.16, 3, 0.2], [HUB.x + Math.sin(b) * (R - 0.04), 1.45, HUB.z + Math.cos(b) * (R - 0.04)], [0, b, 0], 0.03);
    if (i % 2 === 0) k.box(warm, [0.05, 2.4, 0.02], [HUB.x + Math.sin(b) * (R - 0.15), 1.3, HUB.z + Math.cos(b) * (R - 0.15)], [0, b, 0]);
  }
  /* Desks along the wall, with keys and little lamps, and crates by the door. */
  for (const [i, tint] of [[3, GOLD], [4, 0x35c98a], [10, 0x9a78ff], [11, GOLD]] as const) {
    const a = angle(i), put = (r: number, y: number, side = 0): At => [HUB.x + Math.sin(a) * r + Math.cos(a) * side, y, HUB.z + Math.cos(a) * r - Math.sin(a) * side];
    k.box('hull', [1.3, 0.62, 0.42], put(R - 0.34, 0.31), [0, a, 0], 0.03).box('panel', [1.36, 0.05, 0.5], put(R - 0.36, 0.64), [0, a, 0], 0.02).box('orange', [1.3, 0.05, 0.03], put(R - 0.56, 0.5), [0, a, 0]);
    for (let n = 0; n < 7; n++) k.box(n % 3 === 1 ? paints.glow(tint, 1.8) : 'white', [0.09, 0.025, 0.09], put(R - 0.42, 0.675, -0.45 + n * 0.15), [0, a, 0]);
  }
  k.ring('hull', R - 0.1, 0.12, [HUB.x, 2.86, HUB.z], [Math.PI / 2, 0, 0]);
  k.ring(paints.glow(GOLD, 2), R - 0.24, 0.025, [HUB.x, 2.76, HUB.z], [Math.PI / 2, 0, 0]);
  shell.add(k.done());
  /* Screens with graphs that draw themselves. */
  const shown = drawing(512, 256, (g) => { g.fillStyle = 'rgb(12 18 30)'; g.fillRect(0, 0, 512, 256); });
  const screenLook = new THREE.MeshBasicMaterial({ map: shown.map, color: new THREE.Color(1.25, 1.25, 1.25) });
  for (const i of [3, 4, 5, 6, 8, 9, 10, 11]) { const a = angle(i), m = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 0.65), screenLook); m.position.set(HUB.x + Math.sin(a) * (R - 0.075), 1.62, HUB.z + Math.cos(a) * (R - 0.075)); m.rotation.y = a + Math.PI; shell.add(m); }
  let drew = -1;
  function graphs(t: number, on: number): void {
    const now = Math.floor(t * 12);
    if (now === drew) return;
    drew = now;
    shown.again((g) => {
      g.fillStyle = 'rgb(12 18 30)'; g.fillRect(0, 0, 512, 256);
      GROUPS.forEach((one, i) => { g.strokeStyle = css(one.ink); g.lineWidth = 6; g.beginPath(); for (let x = 0; x <= 480; x += 12) { const y = 60 + i * 70 - (6 + on * 26) * Math.sin(x * 0.03 * (i + 1) + t * (2 + i) + i) * (0.4 + 0.6 * Math.sin(x * 0.012 + t)); if (x) g.lineTo(16 + x, y); else g.moveTo(16, y); } g.stroke(); });
    });
  }
  /* The roof. */
  const roofLook = new THREE.MeshStandardMaterial({ color: 0xcfc6b2, roughness: 0.6, metalness: 0.1, side: THREE.DoubleSide });
  weather(roofLook, { map: pics.worn, size: 1.4, bump: 0.2, tone: 0.3, rough: 0.3 }, false, true);
  openUp(roofLook, reach);
  const roof = new THREE.Mesh(new THREE.CircleGeometry(R + 0.05, 56), roofLook);
  roof.rotation.x = Math.PI / 2; roof.position.set(HUB.x, 2.92, HUB.z);
  const ring = new Kit(paints).ring(paints.glow(IVORY, 2.4), 1.5, 0.035, [HUB.x, 2.86, HUB.z + 0.2], [Math.PI / 2, 0, 0]).ring('hull', 1.62, 0.07, [HUB.x, 2.88, HUB.z + 0.2], [Math.PI / 2, 0, 0]).done(false);
  group.add(shell, roof, ring);

  /* Three machines, one for each named group. */
  const works = new THREE.Group();
  const spot = (i: number): At => [cx - GAP + i * GAP, 0, LAUNCH_Z - 2.35];
  const stand = new Kit(paints);
  GROUPS.forEach((one, i) => { const [x, , z] = spot(i); stand.tube('hull', 0.56, 0.12, [x, 0.06, z], undefined, 40).tube('dark', 0.5, 0.05, [x, 0.135, z], undefined, 40).ring(paints.glow(one.color, 0.6), 0.53, 0.014, [x, 0.125, z], [Math.PI / 2, 0, 0]); });
  works.add(stand.done());
  const lit = GROUPS.map((one, i) => { const m = new THREE.MeshBasicMaterial({ color: 0x30343c }); const r = new THREE.Mesh(new THREE.TorusGeometry(0.555, 0.02, 8, 56), m); r.rotation.x = Math.PI / 2; r.position.set(spot(i)[0], 0.13, spot(i)[2]); works.add(r); return { m, color: new THREE.Color(one.color) }; });
  // One: a wheel test bench, with two wheels and a belt.
  const wheel = () => { const w = new Kit(paints).tube('dark', 0.21, 0.1, [0, 0, 0], [Math.PI / 2, 0, 0], 40).tube('orange', 0.13, 0.115, [0, 0, 0], [Math.PI / 2, 0, 0], 28); for (let i = 0; i < 6; i++) w.box('steel', [0.03, 0.2, 0.125], [Math.sin(i * 1.047) * 0.06, Math.cos(i * 1.047) * 0.06, 0], [0, 0, -i * 1.047]); for (let i = 0; i < 14; i++) w.box('hull', [0.05, 0.025, 0.106], [Math.sin(i * 0.449) * 0.21, Math.cos(i * 0.449) * 0.21, 0], [0, 0, -i * 0.449]); return w.done(); };
  const [x0, , z0] = spot(0);
  const wheels = [-0.24, 0.24].map((x) => { const w = wheel(); w.position.set(x0 + x, 0.53, z0 + 0.12); works.add(w); return w; });
  works.add(new Kit(paints).box('panel', [0.8, 0.5, 0.16], [x0, 0.42, z0 - 0.08], undefined, 0.04).box('orange', [0.82, 0.06, 0.17], [x0, 0.7, z0 - 0.08]).tube('steel', 0.03, 0.3, [x0 - 0.24, 0.53, z0 + 0.06], [Math.PI / 2, 0, 0]).tube('steel', 0.03, 0.3, [x0 + 0.24, 0.53, z0 + 0.06], [Math.PI / 2, 0, 0]).line('cable', 0.018, [[x0 + 0.3, 0.6, z0 - 0.16], [x0 + 0.45, 0.35, z0 - 0.2], [x0 + 0.4, 0.14, z0 - 0.1]]).done());
  const smoke = spray(pics.lite ? 14 : 30, pics.dots, { color: GROUPS[0].color, speed: 0.7, fall: 2, life: 0.5, size: 4, up: 0.5 });
  smoke.from.set(x0 + 0.24, 0.32, z0 + 0.14); smoke.push.set(0.8, 0.2, 0.2);
  // Two: an arm that lifts a ball and puts it back.
  const [x1, , z1] = spot(1);
  const arm = workArm(paints, 'yellow', 0.52);
  arm.group.position.set(x1, 0.15, z1 - 0.12);
  const balls = new THREE.InstancedMesh(new THREE.SphereGeometry(0.05, 20, 14), new THREE.MeshStandardMaterial({ color: 0xffd23f, roughness: 0.5, emissive: 0x9a6a00, emissiveIntensity: 0.35 }), 7);
  balls.castShadow = true; balls.frustumCulled = false;
  // Three: two spinning wheels that toss balls up through a hoop.
  const [x2, , z2] = spot(2);
  works.add(new Kit(paints).box('violet', [0.5, 0.34, 0.4], [x2, 0.32, z2], undefined, 0.05).tube('dark', 0.1, 0.3, [x2, 0.62, z2], undefined, 28, 0.085).ring('orange', 0.09, 0.015, [x2, 0.77, z2], [Math.PI / 2, 0, 0]).line('steel', 0.016, [[x2 + 0.36, 0.15, z2], [x2 + 0.36, 1.18, z2], [x2 + 0.17, 1.18, z2]], false).ring(paints.glow(GROUPS[2].color, 1.8), 0.16, 0.014, [x2, 1.18, z2], [Math.PI / 2, 0, 0]).done());
  const flies = [-0.17, 0.17].map((x) => { const w = new Kit(paints).tube('dark', 0.09, 0.05, [0, 0, 0], [Math.PI / 2, 0, 0], 28).box('orange', [0.14, 0.025, 0.055], [0, 0, 0]).done(); w.position.set(x2 + x, 0.58, z2 + 0.16); works.add(w); return w; });
  works.add(arm.group, balls);
  group.add(works, smoke.points);

  /* The blocks of code. They start in a muddle, and each one flies to the group it belongs to. */
  const face = () => css('--mono');
  const card = (text: string, back: string, ink: string, wide: number, heavy: boolean) => {
    const w = 720, h = Math.round((w * 0.15) / wide);
    const { map } = drawing(w, h, (g) => {
      g.fillStyle = back; g.beginPath(); g.roundRect(3, 3, w - 6, h - 6, 16); g.fill();
      let size = heavy ? 62 : 44;
      do { g.font = `${heavy ? 750 : 600} ${size}px ${face()}`; size -= 2; } while (g.measureText(text).width > w - 56);
      g.fillStyle = ink; g.textBaseline = 'middle'; g.fillText(text, 28, h * 0.53);
    });
    return map;
  };
  const next = dice(41), wide = 1.02;
  const sheet = new THREE.PlaneGeometry(wide, 0.15);
  const top = 2.08;
  const heads = GROUPS.map((one, i) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(wide, 0.2), new THREE.MeshBasicMaterial({ map: drawing(720, 122, (g) => { g.fillStyle = `#${one.color.toString(16).padStart(6, '0')}`; g.beginPath(); g.roundRect(2, 2, 716, 118, 18); g.fill(); g.fillStyle = 'rgb(14 16 26)'; g.font = `800 66px ${face()}`; g.textBaseline = 'middle'; g.fillText(one.name, 30, 64); }).map, transparent: true, side: THREE.DoubleSide }));
    m.position.set(spot(i)[0], top, spot(i)[2] + 0.25);
    m.rotation.y = 0.2;
    group.add(m);
    return m;
  });
  const blocks = GROUPS.flatMap((one, i) => one.lines.map((line, j) => {
    const loose = card(line, 'rgb(52 58 76)', 'rgb(226 230 240)', wide, false), tidy = card(line, 'rgb(17 23 39)', css(one.ink), wide, false);
    const look = new THREE.MeshBasicMaterial({ map: loose, transparent: true, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(sheet, look);
    group.add(mesh);
    const order = (j * 3 + ((i + j) % 3)) / 9, stray = order > 0.88;
    // The last loose line hangs beside Nebula, small, until a finger sends it off.
    return { mesh, look, loose, tidy, order, stray, small: stray ? 0.56 : 1, home: new THREE.Vector3(spot(i)[0], top - 0.2 - j * 0.165, spot(i)[2] + 0.25), from: stray ? new THREE.Vector3(cx + STRAY.x, STRAY.y, LAUNCH_Z + STRAY.z) : new THREE.Vector3(cx - 1.45 + next() * 2.9, 0.95 + next() * 0.9, LAUNCH_Z - 1.1 - next() * 1.3), turn: stray ? new THREE.Vector3(0, 0.6, 0.1) : new THREE.Vector3((next() - 0.5) * 0.7, 0.3 + (next() - 0.5) * 0.9, (next() - 0.5) * 1.3), k: next() * 6.3, side: next() - 0.5 };
  }));
  const pop = spray(pics.lite ? 20 : 50, pics.dots, { color: GOLD, speed: 1.3, fall: 1.5, life: 0.45, size: 5 });
  group.add(pop.points);

  const m4 = new THREE.Matrix4(), was = { run: 0, t: 0 };
  return {
    group,
    tick({ s, t, dt }) {
      const go = ramp(s, BEATS.start, BEATS.start + 0.06) * (1 - ramp(s, BEATS.open[0] - 0.04, BEATS.open[0] + 0.02));
      was.run += dt * go; was.t = t;
      const run = was.run;
      const [from, to] = BEATS.sort, each = (to - from) * 0.26;
      let snap = 0;
      const gone = 1 - ramp(s, BEATS.open[0] - 0.07, BEATS.open[0] - 0.01);
      for (const b of blocks) {
        const at = from + (to - from - each) * b.order, k1 = ramp(s, at, at + each), left = 1 - k1;
        b.mesh.position.lerpVectors(b.from, b.home, k1);
        const drift = b.stray ? 0.12 : 1;
        b.mesh.position.x += Math.sin(k1 * Math.PI) * b.side * 0.8 + left * Math.sin(t * 0.5 + b.k) * 0.06 * drift;
        b.mesh.position.y += Math.sin(k1 * Math.PI) * 0.25 + left * Math.sin(t * 0.8 + b.k * 2) * 0.05 * drift;
        b.mesh.position.z += Math.sin(k1 * Math.PI) * 0.3;
        b.mesh.rotation.set(b.turn.x * left + left * 0.1 * Math.sin(t * 0.7 + b.k), 0.2 + (b.turn.y - 0.2) * left, b.turn.z * left);
        const map = k1 > 0.97 ? b.tidy : b.loose;
        if (b.look.map !== map) b.look.map = map;
        b.look.opacity = gone;
        b.mesh.visible = gone > 0.01;
        const hit = (s - at - each) / 0.03;
        if (hit > -0.3 && hit < 1) { snap = 1 - Math.max(0, hit); pop.from.copy(b.home); }
        b.mesh.scale.setScalar((b.small + (1 - b.small) * k1) + (hit > 0 && hit < 1 ? 0.09 * (1 - hit) : 0));
      }
      pop.tick(t, snap > 0 ? 0.9 : 0);
      heads.forEach((h, i) => { const seen = ramp(s, BEATS.sort[0] - 0.08 + i * 0.015, BEATS.sort[0] - 0.02 + i * 0.015); h.scale.setScalar(Math.max(0.001, seen) * (1 + go * 0.03 * Math.sin(t * 6))); (h.material as THREE.MeshBasicMaterial).opacity = gone; h.visible = gone > 0.01 && seen > 0.01; });
      lit.forEach(({ m, color }, i) => { m.color.copy(color).multiplyScalar(0.25 + 2.4 * go); spots[i]!.on = 1.5 * go; });
      for (const w of wheels) w.rotation.z = -run * 11;
      smoke.tick(t, go * 0.8);
      const lift = 0.5 - 0.5 * Math.cos(run * 2.6);
      arm.pose(Math.sin(run * 1.3) * 0.7, 0.75 - lift * 0.55, 1.35 - lift * 0.5, 0.75 - lift * 0.3);
      arm.group.updateWorldMatrix(true, true);
      const held = arm.tip.getWorldPosition(new THREE.Vector3()).sub(group.position);
      balls.setMatrixAt(0, m4.makeTranslation(held.x, held.y - 0.03, held.z));
      for (let i = 1; i < 7; i++) {
        const a = ((run * 1.15 + i / 6) % 1), rise = a * 4 * (1 - a);
        // Up through the hoop and down beside it, back into the box.
        balls.setMatrixAt(i, m4.makeScale(1, 1, 1).setPosition(x2 + (a > 0.5 ? -(a - 0.5) * 0.24 : 0), go > 0.02 || run > 0.01 ? 0.5 + rise * 1.05 : 0.42, z2 + (a > 0.5 ? (a - 0.5) * 0.4 : 0)));
      }
      balls.instanceMatrix.needsUpdate = true;
      flies.forEach((f, i) => { f.rotation.z = run * 24 * (i ? 1 : -1); });
      posts.forEach((b, i) => { b.on = 0.55 + 0.6 * go * (0.7 + 0.3 * Math.sin(t * 5 + i)); });
      floor.refresh();
      graphs(t, go);
      /* The arena opens: a circle of light spreads, and the walls and machines go down. */
      const open = ramp(s, ...BEATS.open);
      reach.value = open * 7.2;
      shell.position.y = -3.6 * ramp(s, BEATS.open[0] + 0.03, BEATS.open[1] - 0.01);
      works.position.y = -2.2 * ramp(s, BEATS.open[0] - 0.02, BEATS.open[0] + 0.09);
      ring.visible = open < 0.02;
      shell.visible = open < 0.995;
    },
  };
}

/* ================================================================ 6. the arena */

export interface ArenaModels { field: GLTF; balls: GLTF }

/** Where a launched ball is. The four shots go one after another, and the last one is the ball from the yard. */
export function shotAt(i: number, s: number, out: THREE.Vector3): 'held' | 'air' | 'in' {
  const from = BEATS.shots[i]!, k = clamp((s - from) / BEATS.flight, 0, 1);
  const [x, y, z] = [TURN_X, 0.38, LAUNCH_Z - 0.12], [tx, ty, tz] = [TURN_X + (i - 1.5) * 0.05, 1.47, HUB.z + 0.36];
  out.set(x + (tx - x) * k, y + (ty - y) * k + 1.15 * 4 * k * (1 - k) * 0.55, z + (tz - z) * k);
  return s < from ? 'held' : k < 1 ? 'air' : 'in';
}

export function arena(paints: Paints, pics: Pictures, { field, balls }: ArenaModels): Place {
  const group = new THREE.Group();
  const hall = makePlace(pics.lite);
  hall.group.position.set(HUB.x, 0, HUB.z);
  const desks = hall.group.children.filter((c) => c.name === 'desk');
  const up = new THREE.Group();
  const floor = field.scene.getObjectByName('floor');
  field.scene.position.set(HUB.x, 0, HUB.z);
  up.add(...field.scene.children.filter((c) => c !== floor));
  field.scene.add(up);
  const hives = { red: up.getObjectByName('hive_red'), blue: up.getObjectByName('hive_blue') };
  group.add(hall.group, field.scene);

  /* The balls: four the robot launches, a heap in blue, and rows along the walls. */
  const source = balls.scene.getObjectByName('pollen') as THREE.Mesh;
  source.updateWorldMatrix(true, false);
  const base = source.matrixWorld.clone().setPosition(0, 0, 0), next = dice(9);
  const rest: THREE.Vector3[] = [];
  for (let i = 0; i < 26; i++) { const a = next() * 6.3, r = 0.9 + next() * 0.8; rest.push(new THREE.Vector3(HUB.x + Math.cos(a) * r * 1.0, 0.036, HUB.z - 0.2 + Math.sin(a) * r * 0.9)); }
  const lots = new THREE.InstancedMesh(source.geometry, source.material as THREE.Material, rest.length + 4);
  lots.castShadow = true; lots.frustumCulled = false;
  group.add(lots);

  const color = [0xff5a36, 0xffc53d, 0x3fd0ff, 0xb48cff, 0x46e39a];
  /** Paper from the roof. Each piece tumbles on its own clock. */
  const drop = { uT: { value: 0 }, uOn: { value: 0 } };
  const paperLook = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
  paperLook.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, drop);
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nuniform float uT, uOn;').replace('#include <begin_vertex>', `vec3 seed = instanceMatrix[3].xyz;
      float k = fract(sin(dot(seed.xz, vec2(12.9898, 78.233))) * 43758.5453), a = fract(uT * (0.16 + 0.1 * k) + k * 7.0), turn = uT * (2.0 + 5.0 * k) + k * 40.0, roll = uT * (3.0 + 4.0 * k);
      vec3 transformed = vec3(position.x * cos(turn) - position.y * sin(turn) * cos(roll), position.y * sin(roll), position.x * sin(turn) + position.y * cos(turn) * cos(roll)) * step(k, uOn);
      transformed += vec3(0.22 * sin(uT * 1.3 + k * 50.0), 3.7 * (1.0 - a), 0.22 * cos(uT * 1.1 + k * 30.0));`);
  };
  const paper = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.05, 0.03), paperLook, pics.lite ? 240 : 620);
  { const m = new THREE.Matrix4(), c = new THREE.Color(); for (let i = 0; i < paper.count; i++) { paper.setMatrixAt(i, m.makeTranslation(HUB.x + (next() - 0.5) * 5, 0, HUB.z + (next() - 0.5) * 6.4)); paper.setColorAt(i, c.set(color[i % 5]!).multiplyScalar(1.25)); } }
  paper.frustumCulled = false;
  group.add(paper);
  const jets = [-1, 1].map((x) => { const p = spray(pics.lite ? 60 : 170, pics.dots, { color: 0xffb45c, speed: 1.1, fall: 3.6, life: 1.05, size: 22, up: 1 }); p.from.set(HUB.x + x * 1.95, 0.1, HUB.z - 1.95); p.push.set(-x * 0.2, 4.2, 0); group.add(p.points); return p; });
  const burst = spray(pics.lite ? 60 : 160, pics.dots, { color: 0xffd06a, speed: 3.2, fall: 3, life: 0.7, size: 9, up: 0.9 });
  group.add(burst.points);

  const m = new THREE.Matrix4(), at = new THREE.Vector3(), tint = new THREE.Color(0xffb27a);
  return {
    group,
    tick({ s, t }) {
      const rise = ramp(s, BEATS.open[0] + 0.05, BEATS.open[1]);
      up.position.y = -2.5 * (1 - rise);
      /* The full side drops, bounces on its stop and settles. */
      const since = (s - BEATS.tip) / 0.07, fall = clamp(since, 0, 1) ** 2, after = Math.max(0, since - 1);
      const lean = -Math.PI / 6 + (Math.PI / 3) * fall - (after > 0 ? 0.13 * Math.exp(-after * 1.6) * Math.abs(Math.sin(after * 2.6)) : 0);
      if (hives.red) hives.red.rotation.x = lean + (s < BEATS.tip ? BEATS.shots.reduce((sum, from) => sum + (s > from + BEATS.flight ? 0.03 : 0) + 0.02 * Math.exp(-Math.max(0, s - from - BEATS.flight) * 60) * (s > from + BEATS.flight ? 1 : 0), 0) : 0.12 * (1 - fall));
      if (hives.blue) hives.blue.rotation.x = Math.PI / 6;
      rest.forEach((p, i) => lots.setMatrixAt(i, m.makeTranslation(p.x, p.y - (rise < 1 ? (1 - rise) * 0.3 : 0), p.z).multiply(base)));
      for (let i = 0; i < 4; i++) {
        const how = shotAt(i, s, at);
        if (how === 'in') { const roll = Math.max(0, since - 0.55 - i * 0.14); at.x += (i - 1.5) * 0.05 * Math.min(3, roll); at.z += Math.min(roll * 0.22, 0.95) + 0.02; at.y = Math.max(0.036, at.y - fall * 0.42 - roll * roll * 0.7); }
        // The last one is drawn as the glowing ball.
        lots.setMatrixAt(rest.length + i, how === 'held' || (i === 3 && s < BEATS.tip + 0.3) ? m.makeTranslation(0, -9, 0) : m.makeTranslation(at.x, at.y, at.z).multiply(base));
      }
      lots.instanceMatrix.needsUpdate = true;
      const wild = ramp(s, BEATS.tip + 0.05, BEATS.tip + 0.1), warm = ramp(s, BEATS.open[0] + 0.1, BEATS.open[1] + 0.05);
      hall.cheer(0.18 * warm + 0.8 * wild, tint);
      hall.tick(t);
      hall.board({ red: wild > 0 ? 20 : 0, blue: 0, clock: wild > 0 ? 'Tip!' : '2:00', title: wild > 0 ? 'The HIVE tips' : 'Nebula Academy', note: 'Tip the HIVE' });
      drop.uT.value = t; drop.uOn.value = wild; paper.visible = wild > 0;
      for (const d of desks) d.position.y = -0.03 - 1.4 * (1 - rise);
      jets.forEach((j) => j.tick(t, Math.max(wild, ramp(s, BEATS.open[1] - 0.05, BEATS.open[1]) * (1 - ramp(s, BEATS.open[1] + 0.02, BEATS.open[1] + 0.08)))));
      burst.from.set(HUB.x - 0.3237, 1.1, HUB.z + 0.5);
      burst.tick(t, since > 0.7 && since < 4 ? 0.95 : 0);
    },
  };
}
