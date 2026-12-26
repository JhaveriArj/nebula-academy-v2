import * as THREE from 'three';

/* The hall around the field: a dark polished floor, stands full of small lights, a ring of light boards,
   big screens, a roof ring with beams, and the desks the drivers stand at. All of it is original and is
   made here from plain shapes, so it adds nothing to the download. Metres. */

const css = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
const VIOLET = 0x7a4dff, ROSE = 0xff3d7f, TEAL = 0x22c7d8;
const ink = (color: number, strength = 1) => new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(strength) });

export interface ScreenFacts { red: number; blue: number; clock: string; title: string; note: string }
export interface Place {
  group: THREE.Group;
  /** 0 is a quiet crowd and 1 is everyone on their feet. */
  cheer(amount: number, color?: THREE.Color): void;
  board(f: ScreenFacts): void;
  tick(seconds: number): void;
}

/** `bare` is only the floor and the plinth, for the lesson field: the same place with nobody in it. */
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

  /* The stands: rising steps, open at the corners where the ways in are. */
  const step: THREE.Vector2[] = [];
  const ROWS = 9, RISE = 0.27, DEEP = 0.46;
  step.push(new THREE.Vector2(R, -0.03), new THREE.Vector2(R, 0.75));
  for (let i = 0; i < ROWS; i++) step.push(new THREE.Vector2(R + 0.12 + i * DEEP, 0.75 + i * RISE), new THREE.Vector2(R + 0.12 + (i + 1) * DEEP, 0.75 + i * RISE));
  step.push(new THREE.Vector2(R + 0.12 + ROWS * DEEP, 4));
  const steps = new THREE.MeshStandardMaterial({ color: 0x151a28, roughness: 0.8, metalness: 0.2, side: THREE.DoubleSide, flatShading: true });
  const GAP = 0.2;
  const wedges = [0, 1, 2, 3].map((k) => [k * Math.PI / 2 + GAP + Math.PI / 4, Math.PI / 2 - 2 * GAP] as const);
  for (const [from, long] of wedges) group.add(new THREE.Mesh(new THREE.LatheGeometry(step, 28, from, long), steps));

  /* The crowd: a dark shape and a small light for each person. The lights twinkle, and jump when something good happens. */
  const people = quiet ? 700 : 1500;
  const at = new Float32Array(people * 3), look = new Float32Array(people * 4);
  let seed = 3;
  const next = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const tints = [[1, 0.55, 0.28], [0.62, 0.42, 1], [1, 0.32, 0.55], [0.3, 0.85, 0.95], [1, 0.95, 0.85]] as const;
  const crowdT = { value: 0 }, crowdUp = { value: 0 };
  const cloth = new THREE.MeshStandardMaterial({ roughness: 0.9, emissive: 0xffffff, emissiveIntensity: 0.05 });
  cloth.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { uT: crowdT, uUp: crowdUp });
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nuniform float uT, uUp;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n{ float k = fract(sin(dot(instanceMatrix[3].xz, vec2(12.9898, 78.233))) * 43758.5453) * 6.2831; transformed.y += 0.012 * sin(uT * 1.3 + k) + uUp * 0.13 * abs(sin(uT * 7.0 + k)); }');
  };
  const bodies = new THREE.InstancedMesh(new THREE.CapsuleGeometry(0.085, 0.17, 3, 8), cloth, people);
  const heads = new THREE.InstancedMesh(new THREE.SphereGeometry(0.062, 8, 6), cloth, people);
  const shirt = new THREE.Color();
  const shirts = [0x8a3a5c, 0x5a49a8, 0x2f6f8f, 0xa8552f, 0x39406a, 0x6d7898, 0x303a5c], faces = [0x7a5240, 0xa87a5c, 0x523628, 0xc29a78];
  const m = new THREE.Matrix4();
  for (let i = 0; i < people; i++) {
    const row = Math.floor(next() * ROWS), [from, long] = wedges[Math.floor(next() * 4)]!;
    const a = from + 0.03 + next() * (long - 0.06), r = R + 0.12 + (row + 0.55) * DEEP;
    const x = r * Math.sin(a), z = r * Math.cos(a), y = 0.75 + row * RISE + 0.16;
    bodies.setMatrixAt(i, m.makeTranslation(x, y, z));
    heads.setMatrixAt(i, m.makeTranslation(x, y + 0.22, z));
    bodies.setColorAt(i, shirt.set(shirts[Math.floor(next() * shirts.length)]!).multiplyScalar(0.9));
    heads.setColorAt(i, shirt.set(faces[Math.floor(next() * faces.length)]!).multiplyScalar(0.7));
    at.set([x, y + 0.14 + next() * 0.12, z], i * 3);
    const t = tints[Math.floor(next() * tints.length)]!;
    look.set([t[0], t[1], t[2], next()], i * 4);
  }
  const glints = new THREE.BufferGeometry();
  glints.setAttribute('position', new THREE.BufferAttribute(at, 3));
  glints.setAttribute('look', new THREE.BufferAttribute(look, 4));
  const crowd = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uT: crowdT, uCheer: crowdUp, uTint: { value: new THREE.Color(1, 1, 1) }, uSize: { value: 62 * Math.min(2, devicePixelRatio) } },
    vertexShader: `attribute vec4 look; uniform float uT, uCheer, uSize; uniform vec3 uTint; varying vec3 vC;
      void main() { float k = look.w * 6.2831; vec3 p = position; p.y += uCheer * 0.12 * abs(sin(uT * 7.0 + k));
        float tw = 0.35 + 0.35 * sin(uT * (0.6 + look.w) + k * 3.0) + uCheer * (0.7 + 0.5 * sin(uT * 16.0 + k * 5.0));
        vC = mix(look.rgb, uTint, uCheer * 0.6) * max(tw, 0.08); vec4 v = modelViewMatrix * vec4(p, 1.0); gl_PointSize = uSize * (1.0 + uCheer * 0.6) / -v.z; gl_Position = projectionMatrix * v; }`,
    fragmentShader: 'varying vec3 vC; void main() { float d = length(gl_PointCoord - 0.5) * 2.0; gl_FragColor = vec4(vC * (pow(max(0.0, 1.0 - d), 3.0) * 1.5 + smoothstep(0.34, 0.2, d)), 1.0); }',
  });
  group.add(bodies, heads, new THREE.Points(glints, crowd));

  /* The light board that runs round the front of the stands. */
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

  /* A big screen fills each gap in the stands, low enough that the camera behind the robot sees one whichever way it faces. */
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

  /* The desks where drivers stand, one on each side. */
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
    cheer(amount, color) { excited = Math.max(excited, amount); if (color) crowd.uniforms.uTint!.value.copy(color); },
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
      crowdT.value = t;
      excited *= 0.985;
      crowdUp.value = Math.min(1, excited);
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
