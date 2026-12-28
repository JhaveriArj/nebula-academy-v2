import * as THREE from 'three';
import { RULES, SIDES, type Power, type Side } from '../../../sim/showdown/rules';
import type { Showdown } from '../../../sim/showdown/game';
import type { Party } from '../view';
import { Shots, type Scene } from './camera';

/* Everything Showdown adds to the field: rings and tags, the zone to launch from, power-ups, the golden ball, and what
   flies about in a crash. The colors are in theme.css. */

const css = (name: string) => new THREE.Color(getComputedStyle(document.documentElement).getPropertyValue(name).trim());
export const lit = (s: Side): string => `--showdown-${s}-lit`;

/** A flat thing on the floor drawn by a few lines of shader. `uA` and `uB` are free numbers for each kind. */
function floor(size: number, body: string, color: THREE.Color, add = true): THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial> {
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: add ? THREE.AdditiveBlending : THREE.NormalBlending, uniforms: { uColor: { value: color }, uA: { value: 0 }, uB: { value: 0 }, uTime: { value: 0 }, uShow: { value: 1 } },
    vertexShader: 'varying vec2 vP, vW; void main() { vP = position.xz; vW = (modelMatrix * vec4(position, 1.0)).xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec2 vP, vW; uniform vec3 uColor; uniform float uA, uB, uTime, uShow; float band(float d, float r, float w) { return 1.0 - smoothstep(w * 0.6, w, abs(d - r)); } void main() { float d = length(vP), a = 0.0; vec3 c = uColor; ${body} if (a * uShow < 0.004) discard; gl_FragColor = vec4(c, a * uShow); }`,
  });
  const o = new THREE.Mesh(new THREE.PlaneGeometry(size, size).rotateX(-Math.PI / 2), m);
  o.renderOrder = 2; o.frustumCulled = false;
  return o;
}

function words(text: string, back: string | null, ink: string, wide = 256): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = wide; c.height = 128;
  const g = c.getContext('2d')!, face = getComputedStyle(document.documentElement).getPropertyValue('--face');
  if (back) { g.fillStyle = back; g.beginPath(); g.roundRect(10, 10, wide - 20, 92, 22); g.fill(); g.beginPath(); g.moveTo(wide / 2 - 18, 100); g.lineTo(wide / 2 + 18, 100); g.lineTo(wide / 2, 124); g.fill(); }
  g.fillStyle = ink; g.font = `850 ${back ? 78 : 118}px ${face}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, wide / 2, back ? 60 : 68);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
const sprite = (map: THREE.Texture, w: number, h: number) => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map, depthTest: false, depthWrite: false, transparent: true, toneMapped: false })); s.scale.set(w, h, 1); s.renderOrder = 9; return s; };

/** The four power-ups, each with its own shape. */
function shape(p: Power): THREE.Group {
  const g = new THREE.Group(), color = css(`--power-${p}`), skin = new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.7, roughness: 0.35 });
  const add = (geo: THREE.BufferGeometry, x = 0, y = 0, rz = 0, m: THREE.Material = skin) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, 0); o.rotation.z = rz; g.add(o); return o; };
  if (p === 'shield') {
    const s = new THREE.Shape(); s.moveTo(0, 0.1); s.lineTo(0.085, 0.07); s.lineTo(0.085, -0.01); s.quadraticCurveTo(0.07, -0.08, 0, -0.115); s.quadraticCurveTo(-0.07, -0.08, -0.085, -0.01); s.lineTo(-0.085, 0.07); s.closePath();
    add(new THREE.ExtrudeGeometry(s, { depth: 0.035, bevelEnabled: true, bevelSize: 0.008, bevelThickness: 0.008, bevelSegments: 2 })).position.z = -0.018;
  } else if (p === 'magnet') {
    add(new THREE.TorusGeometry(0.07, 0.026, 12, 28, Math.PI));
    const tip = new THREE.MeshStandardMaterial({ color: 0xf3f5f8, roughness: 0.4 });
    for (const s of [-1, 1]) { add(new THREE.CylinderGeometry(0.026, 0.026, 0.05, 14), s * 0.07, -0.025); add(new THREE.CylinderGeometry(0.027, 0.027, 0.035, 14), s * 0.07, -0.066, 0, tip); }
  } else if (p === 'freeze') {
    for (let i = 0; i < 3; i++) add(new THREE.CapsuleGeometry(0.013, 0.2, 4, 8), 0, 0, (i * Math.PI) / 3);
    for (let i = 0; i < 6; i++) { const a = (i * Math.PI) / 3 + Math.PI / 2; for (const s of [-1, 1]) add(new THREE.CapsuleGeometry(0.009, 0.045, 4, 6), Math.cos(a) * 0.075 + Math.cos(a + s * 0.9) * 0.022, Math.sin(a) * 0.075 + Math.sin(a + s * 0.9) * 0.022, a + s * 0.9 - Math.PI / 2); }
  } else {
    add(new THREE.SphereGeometry(0.095, 24, 16));
    for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; add(new THREE.ConeGeometry(0.02, 0.05, 8), Math.cos(a) * 0.125, Math.sin(a) * 0.125, a - Math.PI / 2); }
  }
  g.scale.setScalar(1.5);
  return g;
}

export interface Tags { red: string; blue: string }
export interface Look extends Party {
  /** The game to draw, and which picture of it. */
  use(g: Showdown | null, scene: Scene): void;
  readonly shots: Shots;
  tags(t: Tags): void;
  /** Two pictures side by side, or one own picture: each person has a camera. */
  own(mode: 'shared' | 'split' | Side): void;
  /** A wave over the floor from a crash. */
  wave(x: number, z: number, color: THREE.Color, big: number): void;
  /** Shows the way to a good place to launch from, for this many seconds. */
  guide(s: Side, seconds: number): void;
  /** Flashes the light, 0 to 1. */
  flash(color: THREE.Color, much: number): void;
  readonly color: Record<Side, THREE.Color>;
  readonly gold: THREE.Color;
}

export function createLook(): Look {
  const group = new THREE.Group(), color = { red: css(lit('red')), blue: css(lit('blue')) }, gold = css('--showdown-gold'), white = new THREE.Color(1, 1, 1), shots = new Shots();
  let g: Showdown | null = null, scene: Scene = 'pick', flashed = -999, flashing = 0, dim = 1;
  const flashColor = new THREE.Color(1, 1, 1), light = { dim: 1, color: new THREE.Color(1, 1, 1), mix: 0 }, power = Object.fromEntries((['magnet', 'shield', 'mega', 'freeze'] as const).map((p) => [p, css(`--power-${p}`)])) as Record<Power, THREE.Color>;
  const add = <T extends THREE.Object3D>(o: T): T => { group.add(o); return o; };
  const shell = (c: THREE.Color, opacity: number, r = 0.37) => add(new THREE.Mesh(new THREE.SphereGeometry(r, 28, 18), new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending })));

  const make = (s: Side) => {
    // The ring under a robot is also its boost: a full circle is ready.
    const ring = add(floor(1.1, `
      float turn = fract(atan(vP.x, vP.y) / 6.2831853 + 0.5), full = step(turn, fract(uA) + step(1.0, uA)) , ready = step(1.0, uA);
      float edge = band(d, 0.405, 0.05); a = edge * mix(0.35, 1.0, full); c = mix(uColor * 0.55, uColor * 1.25, full);
      float rim = band(d, 0.452, 0.012) * ready; a = max(a, rim); c = mix(c, vec3(1.0), rim); a = max(a, (1.0 - smoothstep(0.25, 0.42, d)) * 0.45);
      if (uA >= 2.0) a = max(a, band(d, 0.5, 0.025));`, color[s], false));
    // Where this robot's launches go in: half a circle in front of the raised end.
    const zone = add(floor(6.4, `
      float on = step(0.0, vP.y) * step(abs(vW.x), 1.77) * step(abs(vW.y), 1.77); a = on * ((1.0 - step(uA, d)) * (0.16 + 0.1 * smoothstep(uA - 0.9, uA, d)) * (0.8 + 0.2 * sin(d * 9.0 - uTime * 5.0)) + band(d, uA, 0.03) * 0.8);`, color[s], false));
    const aim = add(floor(3, 'float r = 0.36 + uA * 0.62; a = band(d, r, 0.035 + 0.03 * uB) + band(d, 0.36, 0.02) * 0.8; c = mix(vec3(1.0), uColor, uB) * (1.0 + uB);', gold));
    const pad = add(floor(1.2, 'float p = 0.5 + 0.5 * sin(uTime * 7.0); a = band(d, 0.3 + 0.05 * p, 0.05) + (1.0 - smoothstep(0.0, 0.3, d)) * 0.4;', color[s]));
    const steps = add(new THREE.InstancedMesh(new THREE.ShapeGeometry(new THREE.Shape([[-0.1, -0.05], [0, 0.05], [0.1, -0.05], [0.1, 0.01], [0, 0.11], [-0.1, 0.01]].map(([x, y]) => new THREE.Vector2(x, y)))).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: color[s], transparent: true, opacity: 0.95, depthWrite: false, side: THREE.DoubleSide }), 16));
    steps.frustumCulled = false; steps.renderOrder = 3;
    const tag = add(sprite(words('P1', '#000', '#fff'), 0.42, 0.21)), shield = shell(power.shield, 0.28), ice = shell(power.freeze, 0.34), safe = shell(white, 0.1, 0.35);
    const pull = add(floor(3, 'float k = fract(1.0 - uTime * 1.2 + d); a = (1.0 - smoothstep(0.5, 1.4, d)) * smoothstep(0.7, 1.0, k) * 0.7;', power.magnet));
    const stars = add(new THREE.Group());
    for (let i = 0; i < 5; i++) { const o = new THREE.Mesh(new THREE.OctahedronGeometry(0.045), new THREE.MeshBasicMaterial({ color: gold })); o.position.set(Math.cos(i * 1.2566) * 0.26, 0, Math.sin(i * 1.2566) * 0.26); stars.add(o); }
    return { ring, zone, aim, pad, steps, tag, shield, ice, safe, pull, stars, guide: 0 };
  };
  const each = { red: make('red'), blue: make('blue') };

  /* ---- power-ups and the golden ball */
  const shapes = Object.fromEntries((Object.keys(power) as Power[]).map((p) => { const o = add(shape(p)); o.visible = false; return [p, o]; })) as Record<Power, THREE.Group>;
  const beam = add(new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.26, 3.4, 28, 1, true), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { uColor: { value: white.clone() }, uShow: { value: 0 } }, vertexShader: 'varying float vY; void main() { vY = uv.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: 'varying float vY; uniform vec3 uColor; uniform float uShow; void main() { gl_FragColor = vec4(uColor, uShow * (1.0 - vY) * 0.55); }' })));
  beam.renderOrder = 5;
  const landing = add(floor(1.4, 'float turn = fract(atan(vP.x, vP.y) / 6.2831853 + 0.5); a = band(d, 0.42, 0.05) * mix(0.25, 1.0, step(turn, uA)) + band(d, 0.42 * (1.0 - fract(uTime)), 0.03) * 0.5 + (1.0 - smoothstep(0.0, 0.42, d)) * 0.25;', white.clone()));
  const numbers = [1, 2, 3].map((n) => { const s = add(sprite(words(String(n), null, '#fff', 128), 0.55, 0.55)); s.visible = false; return s; });
  const goldBall = add(new THREE.Mesh(new THREE.SphereGeometry(0.1, 28, 20), new THREE.MeshStandardMaterial({ color: gold, emissive: gold, emissiveIntensity: 0.9, roughness: 0.25, metalness: 0.4 })));
  const goldGlow = add(floor(1.6, 'a = (1.0 - smoothstep(0.0, 0.75, d)) * (0.5 + 0.2 * sin(uTime * 6.0));', gold));

  /* ---- big balls, and the light behind a perfect one */
  const mega = add(new THREE.InstancedMesh(new THREE.SphereGeometry(0.13, 20, 14), new THREE.MeshStandardMaterial({ color: power.mega, emissive: power.mega, emissiveIntensity: 0.6, roughness: 0.4 }), 4));
  const TRAIL = 220, trail = add(new THREE.InstancedMesh(new THREE.SphereGeometry(0.05, 10, 8), new THREE.MeshBasicMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }), TRAIL)), puffs = Array.from({ length: TRAIL }, () => ({ x: 0, y: 0, z: 0, left: 0, c: white, size: 1 }));
  let puffNext = 0;
  for (const o of [mega, trail]) o.frustumCulled = false;
  const waves = Array.from({ length: 6 }, () => ({ mesh: add(floor(4.4, 'a = band(d, uA * uB, 0.12 * (1.0 - uA) + 0.02) * (1.0 - uA);', white.clone())), at: 9 }));
  let waveNext = 0;

  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), size = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
  const put = (o: THREE.Object3D, x: number, y: number, z: number) => o.position.set(x, y, z);

  return {
    group, light, shots, color, gold,
    use(game, s) { g = game; scene = s; shots.use(game, s); },
    own(mode) { shots.mode = mode; },
    tags(t) { for (const s of SIDES) { const mat = each[s].tag.material; mat.map?.dispose(); mat.map = words(t[s], getComputedStyle(document.documentElement).getPropertyValue(`--showdown-${s}`), '#fff', t[s].length > 2 ? 384 : 256); each[s].tag.scale.x = t[s].length > 2 ? 0.63 : 0.42; } },
    wave(x, z, c, big) { const w = waves[waveNext]!; waveNext = (waveNext + 1) % waves.length; w.at = 0; w.mesh.material.uniforms.uColor!.value.copy(c); w.mesh.material.uniforms.uB!.value = big; put(w.mesh, x, 0.02, z); },
    guide(s, seconds) { each[s].guide = seconds; },
    // Never more than two in a second, for anybody.
    flash(c, much) { const now = performance.now(); if (now - flashed < 600) return; flashed = now; flashColor.copy(c); flashing = Math.max(flashing, much); },
    shot: (person, aspect, dt, jump) => shots.shot(person, aspect, dt, jump),
    tick({ at, dt, time, calm }) {
      const t = calm ? 0 : time, play = !!g && scene === 'play';
      group.visible = !!g;
      if (!g) return;
      const game = g;
      shots.calm = calm;
      SIDES.forEach((s, n) => {
        const o = each[s], b = game.bots[s], p = at[n]!, { up } = game.hives[s], live = play && game.phase === 'play';
        put(o.ring, p.x, 0.008, p.z); o.ring.material.uniforms.uA!.value = play ? b.energy : 1;
        o.ring.visible = scene !== 'replay';
        const has = b.held.length > 0, sees = game.sees(b);
        o.zone.visible = live && has && !game.overtime;
        const mouth = game.mouth(s, up);
        put(o.zone, mouth.x, 0.006, mouth.z); o.zone.rotation.y = up > 0 ? 0 : Math.PI; o.zone.material.uniforms.uA!.value = game.range(b); o.zone.material.uniforms.uTime!.value = t;
        o.zone.material.uniforms.uShow!.value = sees.ok ? 0.55 : 1;
        const ring = live ? game.ring(b) : null;
        o.aim.visible = !!ring && sees.ok;
        if (ring) { put(o.aim, p.x, 0.012, p.z); o.aim.material.uniforms.uA!.value = ring.open; o.aim.material.uniforms.uB!.value = ring.good ? 1 : 0; }
        o.guide = Math.max(0, o.guide - dt);
        const lost = live && has && !sees.ok && sees.why !== 'tipping' && (o.guide > 0 || b.aim >= 0);
        o.pad.visible = o.steps.visible = lost;
        if (lost) {
          const to = game.spot(b), far = Math.hypot(to.x - p.x, to.z - p.z), dx = (to.x - p.x) / (far || 1), dz = (to.z - p.z) / (far || 1), count = Math.min(16, Math.max(0, Math.floor((far - 0.45) / 0.2)));
          put(o.pad, to.x, 0.014, to.z); o.pad.material.uniforms.uTime!.value = t;
          q.setFromAxisAngle(UP, Math.atan2(-dx, -dz));
          for (let i = 0; i < count; i++) { const k = 0.42 + (i + ((t * 2.5) % 1)) * 0.2; size.setScalar(Math.min(1, (far - k) * 4, 1)); o.steps.setMatrixAt(i, m.compose(v.set(p.x + dx * k, 0.02, p.z + dz * k), q, size)); }
          o.steps.count = count; o.steps.instanceMatrix.needsUpdate = true;
        }
        o.tag.visible = scene === 'play' && game.phase !== 'done';
        put(o.tag, p.x, 0.74, p.z);
        for (const [shell, on, pulse] of [[o.shield, b.shield > 0, 0.24], [o.ice, b.frozen > 0, 0.34], [o.safe, play && b.safe > 0 && b.spin <= 0, 0.1]] as const) { shell.visible = on; if (on) { put(shell, p.x, 0.2, p.z); (shell.material as THREE.MeshBasicMaterial).opacity = pulse * (calm ? 1 : 0.8 + 0.2 * Math.sin(time * 7)); } }
        o.pull.visible = b.magnet > 0; put(o.pull, p.x, 0.016, p.z); o.pull.material.uniforms.uTime!.value = t;
        o.stars.visible = b.spin > 0; put(o.stars, p.x, 0.58, p.z); if (!calm) o.stars.rotation.y = time * 5;
      });

      /* What is waiting, and what is on its way. */
      const soon = play && game.phase === 'play' ? game.soon : null, w = play ? game.waiting : null, spot = soon ?? w, ball = play ? game.golden() : null, c = soon?.gold ? gold : spot ? power[spot.power] : gold;
      const left = soon ? soon.at - game.clock : 0;
      landing.visible = !!spot; beam.visible = !!spot || (!!ball && ball.at === 'floor');
      if (spot) { put(landing, spot.x, 0.01, spot.z); landing.material.uniforms.uColor!.value.copy(c); landing.material.uniforms.uA!.value = soon ? 1 - left / RULES.powerWarnS : 1; landing.material.uniforms.uTime!.value = t; put(beam, spot.x, 1.7, spot.z); }
      else if (ball) put(beam, ball.x, 1.7, ball.z);
      const bm = (beam.material as THREE.ShaderMaterial).uniforms; bm.uColor!.value.copy(c); bm.uShow!.value = soon ? 0.35 + 0.65 * (1 - left / RULES.powerWarnS) : 0.7;
      numbers.forEach((s, i) => { s.visible = !!soon && Math.ceil(left) === i + 1; if (s.visible) { put(s, soon!.x, 0.55, soon!.z); const k = 0.5 + 0.18 * (calm ? 0 : left % 1); s.scale.set(k, k, 1); } });
      for (const p of Object.keys(shapes) as Power[]) {
        const o = shapes[p], falling = soon && !soon.gold && soon.power === p && left < 0.45;
        o.visible = w?.power === p || !!falling;
        if (o.visible) { put(o, spot!.x, falling ? 0.32 + left * 5 : 0.32 + (calm ? 0 : Math.sin(time * 3) * 0.03), spot!.z); o.rotation.y = calm ? 0 : Math.sin(time * 1.8) * 0.7; }
      }
      goldBall.visible = goldGlow.visible = !!ball;
      if (ball) {
        const n = SIDES.findIndex((s) => game.bots[s].held.includes(game.balls.indexOf(ball))), by = n >= 0 ? at[n]! : null;
        put(goldBall, by?.x ?? ball.x, by ? 0.52 : ball.y + 0.05, by?.z ?? ball.z); put(goldGlow, goldBall.position.x, 0.02, goldBall.position.z); goldGlow.material.uniforms.uTime!.value = t;
      }
      let big = 0;
      for (const b of game.balls) {
        if (b.at !== 'fly') continue;
        if (b.mega && big < 4) mega.setMatrixAt(big++, m.makeTranslation(b.x, b.y, b.z));
        if (b.glow || b.mega || b.gold) { const p = puffs[puffNext]!; puffNext = (puffNext + 1) % TRAIL; Object.assign(p, { x: b.x, y: b.y, z: b.z, left: 0.32, c: b.gold ? gold : b.mega ? power.mega : color[b.shot!.side], size: b.mega ? 2.1 : 1.25 }); }
      }
      mega.count = big; mega.instanceMatrix.needsUpdate = true;
      let n = 0;
      for (const p of puffs) { if (p.left <= 0) continue; p.left -= dt; size.setScalar(Math.max(0.01, (p.left / 0.32) * p.size)); trail.setMatrixAt(n, m.compose(v.set(p.x, p.y, p.z), q.identity(), size)); trail.setColorAt(n++, p.c); }
      trail.count = n; trail.instanceMatrix.needsUpdate = true; if (trail.instanceColor) trail.instanceColor.needsUpdate = true;
      for (const w of waves) { w.at += dt / 0.45; w.mesh.visible = w.at < 1; w.mesh.material.uniforms.uA!.value = Math.min(1, w.at); }

      /* The arena darkens when somebody needs one more, and turns their color. */
      const last = play && game.phase === 'play' ? game.lastLight : null, wantDim = scene === 'pick' ? 0.8 : last ? 0.5 : game.phase === 'after' || game.phase === 'replay' ? 0.6 : 1;
      dim += (wantDim - dim) * Math.min(1, dt * 1.6);
      flashing = Math.max(0, flashing - dt * 1.1);
      const f = calm ? 0 : flashing;
      light.dim = dim + f * 0.7;
      if (f > 0.02) { light.color.copy(flashColor); light.mix = Math.min(0.85, f); } else { light.color.copy(last === 'both' ? gold : last ? color[last] : white); light.mix = last ? 0.28 : 0; }
    },
  };
}
