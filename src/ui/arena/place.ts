import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

/* The home page's small arena: a dark polished floor, walls of station machines with small lights, a ring of light boards,
   big screens, a roof ring with beams, and a desk for each side. All of it is original and is
   made here from plain shapes, so it adds nothing to the download. Metres. */

const css = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
const VIOLET = 0x7a4dff, ROSE = 0xff3d7f, TEAL = 0x22c7d8;
const ink = (color: number, strength = 1) => new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(strength) });

export interface ScreenFacts { red: number; blue: number; clock: string; title: string; note: string }
export interface Place {
  group: THREE.Group;
  /** 0 is quiet lights and 1 is every light at its brightest. */
  cheer(amount: number, color?: THREE.Color): void;
  board(f: ScreenFacts): void;
  tick(seconds: number): void;
}

/** `bare` is only the floor and the plinth, for the lesson field: the same place with nothing around it. */
export function makePlace(quiet: boolean, bare = false): Place {
  const group = new THREE.Group();
  const R = 5.4;

  /* The floor of the hall, with rings of light set into it. */
  const c = document.createElement('canvas');
  c.width = c.height = 1024;
  const g = c.getContext('2d')!;
  g.fillStyle = 'rgb(0 0 0)';
  g.fillRect(0, 0, 1024, 1024);
  const ring = (r: number, width: number, style: string, from = 0, to = Math.PI * 2) => { g.strokeStyle = style; g.lineWidth = width; g.beginPath(); g.arc(512, 512, r, from, to); g.stroke(); };
  const S = 1024 / 14;
  for (let i = 0; i < 36; i++) { const a = (i / 36) * Math.PI * 2; ring(3.55 * S, 5, i % 2 ? 'rgb(74 48 160)' : 'rgb(30 90 120)', a, a + 0.12); }
  ring(4.3 * S, 2, 'rgb(60 40 120)');
  ring(5.1 * S, 7, 'rgb(150 40 90)', 0.25, 1.32); ring(5.1 * S, 7, 'rgb(40 90 190)', Math.PI + 0.25, Math.PI + 1.32);
  const lines = new THREE.CanvasTexture(c);
  lines.colorSpace = THREE.SRGBColorSpace;
  lines.anisotropy = 8;
  const floor = new THREE.Mesh(new THREE.CircleGeometry(7, 72), new THREE.MeshStandardMaterial({ color: 0x141925, roughness: 0.34, metalness: 0.55, emissive: 0xffffff, emissiveMap: lines, emissiveIntensity: 1.5, envMapIntensity: 0.9 }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -0.03;
  floor.receiveShadow = true;
  group.add(floor);

  /* A low plinth, so the field stands on something, with a line of light along its foot. */
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(4.15, 0.05, 4.15), new THREE.MeshStandardMaterial({ color: 0x1b2130, roughness: 0.5, metalness: 0.5 }));
  plinth.position.y = -0.036;
  group.add(plinth);
  for (const [x, z, w, d, color] of [[-2.09, 0, 0.025, 4.2, ROSE], [2.09, 0, 0.025, 4.2, 0x3f7dff], [0, 2.09, 4.2, 0.025, VIOLET], [0, -2.09, 4.2, 0.025, VIOLET]] as const) {
    const strip = new THREE.Mesh(new THREE.BoxGeometry(w, 0.014, d), ink(color, 2.1));
    strip.position.set(x, -0.006, z);
    group.add(strip);
  }

  if (bare) return { group, cheer: () => undefined, board: () => undefined, tick: () => undefined };

  /* The wall of machines: rising ledges with cabinets on them, open at the corners where the ways in are. */
  const step: THREE.Vector2[] = [];
  const ROWS = 9, RISE = 0.27, DEEP = 0.46;
  step.push(new THREE.Vector2(R, -0.03), new THREE.Vector2(R, 0.75));
  for (let i = 0; i < ROWS; i++) step.push(new THREE.Vector2(R + 0.12 + i * DEEP, 0.75 + i * RISE), new THREE.Vector2(R + 0.12 + (i + 1) * DEEP, 0.75 + i * RISE));
  step.push(new THREE.Vector2(R + 0.12 + ROWS * DEEP, 4));
  const steps = new THREE.MeshStandardMaterial({ color: 0x151a28, roughness: 0.6, metalness: 0.5, side: THREE.DoubleSide, flatShading: true });
  const GAP = 0.2;
  const wedges = [0, 1, 2, 3].map((k) => [k * Math.PI / 2 + GAP + Math.PI / 4, Math.PI / 2 - 2 * GAP] as const);
  for (const [from, long] of wedges) group.add(new THREE.Mesh(new THREE.LatheGeometry(step, 28, from, long), steps));

  /* Each cabinet has a few small lights on its front. They blink slowly, and all brighten when something good happens. */
  const lampT = { value: 0 }, lampUp = { value: 0 };
  let seed = 3;
  const next = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const tints = [[1, 0.55, 0.28], [0.62, 0.42, 1], [1, 0.32, 0.55], [0.3, 0.85, 0.95], [1, 0.95, 0.85]] as const;
  const boxes: THREE.Matrix4[] = [], paint: number[] = [], at: number[] = [], look: number[] = [];
  const shells = [0x2a3144, 0x353c52, 0x222838, 0x3d3a5c, 0x2a3144, 0x2c4654, 0x9a4a26], turn = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0);
  for (const [from, long] of wedges) for (let row = 0; row < ROWS; row++) {
    const r = R + 0.12 + (row + 0.55) * DEEP, n = Math.floor((long * r) / 0.52);
    for (let i = 0; i < n; i++) {
      const a = from + ((i + 0.5) / n) * long, tall = 0.15 + Math.floor(next() * 3) * 0.045, wide = ((long * r) / n) * 0.94, y = 0.75 + row * RISE;
      boxes.push(new THREE.Matrix4().compose(new THREE.Vector3(r * Math.sin(a), y + tall / 2, r * Math.cos(a)), turn.setFromAxisAngle(UP, a), new THREE.Vector3(wide, tall, 0.3)));
      paint.push(shells[Math.floor(next() * shells.length)]!);
      const lamps = quiet ? 1 : 1 + Math.floor(next() * 4), start = (next() - 0.5) * 0.4, tint = tints[Math.floor(next() * tints.length)]!;
      for (let j = 0; j < lamps; j++) {
        const b = a + ((start + (j - lamps / 2) * 0.13) * wide) / r, front = r - 0.165;
        at.push(front * Math.sin(b), y + tall * 0.66, front * Math.cos(b)); look.push(...tint, next());
      }
    }
  }
  const cabinets = new THREE.InstancedMesh(new RoundedBoxGeometry(1, 1, 1, 1, 0.05), new THREE.MeshStandardMaterial({ roughness: 0.45, metalness: 0.55 }), boxes.length);
  const shell = new THREE.Color();
  boxes.forEach((m, i) => { cabinets.setMatrixAt(i, m); cabinets.setColorAt(i, shell.set(paint[i]!)); });
  const glints = new THREE.BufferGeometry();
  glints.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  glints.setAttribute('look', new THREE.Float32BufferAttribute(look, 4));
  const lamps = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uT: lampT, uUp: lampUp, uTint: { value: new THREE.Color(1, 1, 1) }, uSize: { value: 62 * Math.min(2, devicePixelRatio) } },
    vertexShader: `attribute vec4 look; uniform float uT, uUp, uSize; uniform vec3 uTint; varying vec3 vC;
      void main() { float k = look.w * 6.2831;
        float tw = 0.5 + 0.3 * sin(uT * (0.6 + look.w) + k * 3.0) + uUp * 1.1;
        vC = mix(look.rgb, uTint, uUp * 0.6) * tw; vec4 v = modelViewMatrix * vec4(position, 1.0); gl_PointSize = uSize * (1.0 + uUp * 0.6) / -v.z; gl_Position = projectionMatrix * v; }`,
    fragmentShader: 'varying vec3 vC; void main() { float d = length(gl_PointCoord - 0.5) * 2.0; gl_FragColor = vec4(vC * (pow(max(0.0, 1.0 - d), 3.0) * 1.5 + smoothstep(0.34, 0.2, d)), 1.0); }',
  });
  group.add(cabinets, new THREE.Points(glints, lamps));

  /* The light board that runs round the front of the machines. */
  const band = document.createElement('canvas');
  band.width = 2048; band.height = 64;
  const b = band.getContext('2d')!;
  const wash = b.createLinearGradient(0, 0, 2048, 0);
  for (const [k, col] of [[0, '--violet'], [0.33, '--flare'], [0.66, '--alliance-blue'], [1, '--violet']] as const) wash.addColorStop(k, css(col) || 'rgb(110 70 230)');
  b.fillStyle = 'rgb(9 11 20)'; b.fillRect(0, 0, 2048, 64);
  b.fillStyle = wash; b.fillRect(0, 0, 2048, 5); b.fillRect(0, 59, 2048, 5);
  b.font = `800 38px ${css('--face')}`;
  b.textBaseline = 'middle';
  ['Nebula Academy', 'Code it. Drive it.', 'Nebula Academy', 'Tip the HIVE'].forEach((words, i) => { b.fillStyle = i % 2 ? 'rgb(255 170 130)' : 'rgb(225 230 255)'; b.fillText(words, 60 + i * 512, 34); });
  const ribbon = new THREE.CanvasTexture(band);
  ribbon.colorSpace = THREE.SRGBColorSpace;
  ribbon.wrapS = THREE.RepeatWrapping;
  ribbon.anisotropy = 8;
  ribbon.repeat.set(-1, 1);
  const boards = new THREE.MeshBasicMaterial({ map: ribbon, side: THREE.BackSide });
  for (const [from, long] of wedges) {
    const strip = new THREE.Mesh(new THREE.CylinderGeometry(R - 0.03, R - 0.03, 0.36, 28, 1, true, from, long), boards);
    strip.position.y = 0.5;
    group.add(strip);
  }

  /* A big screen fills each gap in the wall, low enough that the camera behind the robot sees one whichever way it faces. */
  const face = document.createElement('canvas');
  face.width = 1024; face.height = 512;
  const f = face.getContext('2d')!;
  const facing = new THREE.CanvasTexture(face);
  facing.colorSpace = THREE.SRGBColorSpace;
  facing.anisotropy = 8;
  const glass = new THREE.MeshBasicMaterial({ map: facing });
  const frame = new THREE.MeshStandardMaterial({ color: 0x10141e, roughness: 0.4, metalness: 0.7 });
  for (let k = 0; k < 4; k++) {
    const a = k * Math.PI / 2 + Math.PI / 4;
    const one = new THREE.Group();
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(2.5, 1.25), glass);
    const back = new THREE.Mesh(new THREE.BoxGeometry(2.66, 1.41, 0.12), frame);
    back.position.z = -0.07;
    one.add(screen, back);
    for (const s of [-1, 1]) { const post = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.2, 0.1), frame); post.position.set(s * 1.1, -1.2, -0.12); one.add(post); }
    one.position.set(Math.sin(a) * 6, 1.62, Math.cos(a) * 6);
    one.rotation.y = a + Math.PI;
    group.add(one);
  }

  /* A ring over the field that holds the lamps, and the beams that come down from it. */
  const truss = new THREE.Mesh(new THREE.TorusGeometry(4.6, 0.07, 8, 72), frame);
  truss.rotation.x = Math.PI / 2;
  truss.position.y = 5.6;
  group.add(truss);
  const beams: THREE.Mesh[] = [];
  const cone = new THREE.ConeGeometry(0.75, 6, 24, 1, true);
  cone.translate(0, -3, 0);
  const beamLook = (color: number) => new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { uColor: { value: new THREE.Color(color) }, uPower: { value: 0.16 } },
    vertexShader: 'varying float vY; varying vec3 vN; varying vec3 vV; void main() { vY = uv.y; vec4 p = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-p.xyz); gl_Position = projectionMatrix * p; }',
    fragmentShader: 'uniform vec3 uColor; uniform float uPower; varying float vY; varying vec3 vN; varying vec3 vV; void main() { float edge = pow(abs(dot(vN, vV)), 2.0); gl_FragColor = vec4(uColor * edge * vY * vY * uPower, 1.0); }',
  });
  const looks = [VIOLET, ROSE, TEAL, 0x5f7dff].map(beamLook);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 + 0.13;
    const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.11, 0.2, 12), ink([VIOLET, ROSE, TEAL, 0x5f7dff][i % 4]!, 2.4));
    lamp.position.set(Math.sin(a) * 4.6, 5.45, Math.cos(a) * 4.6);
    const beam = new THREE.Mesh(cone, looks[i % 4]);
    beam.position.copy(lamp.position);
    beam.userData = { a, i };
    beams.push(beam);
    group.add(lamp, beam);
  }

  /* The desks, one on each side. */
  for (const [side, color] of [[-1, 0xff4058], [1, 0x3f7dff]] as const) {
    const desk = new THREE.Group();
    desk.name = 'desk';
    const top = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.05, 2.5), frame), front = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.86, 2.4), new THREE.MeshStandardMaterial({ color: 0x1d2434, roughness: 0.45, metalness: 0.5 }));
    top.position.y = 0.9; front.position.set(-side * 0.14, 0.44, 0);
    const line = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.05, 2.3), ink(color, 2.2));
    line.position.set(-side * 0.172, 0.72, 0);
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 0.42), new THREE.MeshBasicMaterial({ map: word(side < 0 ? 'RED' : 'BLUE', side < 0 ? css('--alliance-red') : css('--alliance-blue')) }));
    sign.position.set(-side * 0.168, 0.42, 0);
    sign.rotation.y = -side * Math.PI / 2;
    desk.add(top, front, line, sign);
    for (const z of [-0.6, 0.6]) {
      const pad = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.2, 0.32), ink(color, 0.55));
      pad.position.set(0, 1.04, z);
      pad.rotation.z = side * 0.3;
      desk.add(pad);
    }
    desk.position.set(side * 3.15, -0.03, 0);
    group.add(desk);
  }

  let excited = 0;
  let boardKey = '';
  return {
    group,
    cheer(amount, color) { excited = Math.max(excited, amount); if (color) lamps.uniforms.uTint!.value.copy(color); },
    board(s) {
      const key = JSON.stringify(s);
      if (key === boardKey) return;
      boardKey = key;
      const sans = css('--face');
      f.fillStyle = 'rgb(7 9 18)'; f.fillRect(0, 0, 1024, 512);
      f.fillStyle = css('--alliance-red'); f.fillRect(0, 96, 330, 416);
      f.fillStyle = css('--alliance-blue'); f.fillRect(694, 96, 330, 416);
      f.textAlign = 'center'; f.textBaseline = 'middle';
      const say = (text: string, x: number, y: number, size: number, most: number, weight = 800, color = 'rgb(245 247 250)') => { f.font = `${weight} ${size}px ${sans}`; f.fillStyle = color; f.fillText(text, x, y, most); };
      say(s.title, 512, 50, 52, 980);
      say(String(s.red), 165, 320, 210, 290); say(String(s.blue), 859, 320, 210, 290);
      say('Red', 165, 150, 46, 290, 700); say('Blue', 859, 150, 46, 290, 700);
      say(s.clock, 512, 270, 150, 340); say(s.note, 512, 415, 40, 340, 650, 'rgb(255 176 138)');
      facing.needsUpdate = true;
    },
    tick(t) {
      lampT.value = t;
      excited *= 0.985;
      lampUp.value = Math.min(1, excited);
      if (quiet) return;
      ribbon.offset.x = -t * 0.012;
      for (const beam of beams) {
        const { a, i } = beam.userData as { a: number; i: number };
        const lean = 0.42 + 0.16 * Math.sin(t * 0.35 + i * 1.7) + excited * 0.3 * Math.sin(t * 5 + i);
        beam.rotation.set(0, 0, 0);
        beam.rotateY(a + 0.25 * Math.sin(t * 0.27 + i));
        beam.rotateX(lean);
      }
      for (const look of looks) look.uniforms.uPower!.value = 0.13 + excited * 0.3;
    },
  };
}

/** One word on a colored board. */
function word(text: string, color: string): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 113;
  const g = c.getContext('2d')!;
  g.fillStyle = color; g.fillRect(0, 0, 512, 113);
  g.fillStyle = 'rgb(245 247 250)'; g.font = `850 84px ${css('--face')}`; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(text, 256, 62);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
