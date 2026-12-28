import * as THREE from 'three';
import DATA from '../../../content/arena/station.json';
import { prefersReducedMotion } from '../dom';
import { model, softDot } from '../three/base';
import { loadPicture } from '../three/materials';
import { makeActor, STILL, type Actor, type Hold, type Stage } from '../three/run/actor';
import { LOOKS } from '../three/run/face';
import { sunWay } from './space';
import { gather, metal, MIRRORED, type Side, type Station } from './station';

/* Who is in the dome besides the robots: Nebula, who floats beside the field on a small hover plate and is the
   referee, and three camera drones. They load after the field is ready, so nobody waits for them. */

export interface Guests {
  /** A foul on this side. Nebula holds up a sign in its color and points at that end. */
  foul(who: Side): void;
  tip(who: Side): void;
  over(winner: Side | null): void;
  tick(dt: number, time: number, look: { x: number; z: number }, camera: THREE.Camera, own: THREE.Vector3 | null, /** The HIVE being aimed at. */ aim?: THREE.Vector3 | null): void;
  calm(on: boolean): void;
}

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
/** Off the far corner on the blue side, clear of the HIVES from every camera. */
const POST = V(2.5, 0.3, -2.8), SIZE = 0.86;

/** The mark on the sign: a six-sided CELL, as on a HIVE. */
function hive(): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d')!;
  g.fillStyle = 'white'; g.fillRect(0, 0, 128, 128);
  g.strokeStyle = 'rgb(24 27 38)'; g.lineWidth = 13; g.lineJoin = 'round'; g.beginPath();
  for (let i = 0; i < 6; i++) g.lineTo(64 + 34 * Math.cos((i * Math.PI) / 3), 64 + 34 * Math.sin((i * Math.PI) / 3));
  g.closePath(); g.stroke();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

export async function makeGuests(renderer: THREE.WebGLRenderer, scene: THREE.Scene, station: Station, light: boolean): Promise<Guests> {
  const [fliers, mascot, cloth, worn] = await Promise.all([model('fliers'), model('mascot'), loadPicture('cloth'), loadPicture('worn')]);
  for (const t of [cloth, worn]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy()); }
  const { skins, lights, env } = station.kit, parts = gather(fliers.scene);

  /* ---- outside: rocks and a freighter, lit by the star on one side and the nebula on the other */
  const outside = (turn: THREE.Matrix4, sun: number) => metal(skins, lights, env, { FAR: '', OWN: '' }, { uTurn: { value: turn }, uFrom: { value: sunWay }, uSunColor: { value: new THREE.Color(1, 0.72, 0.5).multiplyScalar(sun) }, uSkyColor: { value: new THREE.Color(0.05, 0.035, 0.10) } });
  const rockLook = outside(new THREE.Matrix4().makeScale(3.1, 3.1, 3.1), 3.2);
  // Rock, not plates: its own bumps, from the scuffed picture.
  rockLook.uniforms.uHull = rockLook.uniforms.uBumps = { value: worn };
  rockLook.uniforms.uFine = { value: 0 };
  const shipPart = parts.get('ship')!;
  station.space.fill(['rock_0', 'rock_1', 'rock_2'].map((n) => parts.get(n)!.all), shipPart.all, shipPart.at, rockLook, outside(shipPart.at, 2.2));

  /* ---- drones */
  const own = (at: THREE.Matrix4) => metal(skins, lights, env, { OWN: '' }, { uTurn: { value: at }, uFrom: { value: V(0.1, 1, 0.1).normalize() }, uSunColor: { value: new THREE.Color(1.5, 1.42, 1.3) }, uSkyColor: { value: new THREE.Color(0.34, 0.30, 0.46) } });
  const looks = Object.fromEntries(['drone', 'fan'].map((n) => [n, own(parts.get(n)!.at)]));
  const drones = [0, 1, 2].map((i) => {
    const root = new THREE.Group(), add = (name: string, x = 0, y = 0, z = 0) => { const p = parts.get(name)!, g = new THREE.Group(), m = new THREE.Mesh(p.all, looks[name]); m.applyMatrix4(p.at); g.add(m); g.position.set(x, y, z); root.add(g); return g; };
    add('drone');
    const fans = [0, 1, 2].map((n) => { const a = (n / 3) * Math.PI * 2 + Math.PI / 2; return add('fan', Math.cos(a) * 0.185, 0.02, Math.sin(a) * 0.185); });
    root.scale.setScalar(1.15);
    scene.add(root);
    return { root, fans, r: [4.35, 3.95, 4.6][i]!, y: [3.75, 4.05, 3.55][i]!, a: i * 2.1 + 0.5, go: [0.085, -0.066, 0.055][i]!, face: V(0, 0, 0) };
  });

  /* ---- Nebula */
  const actor: Actor = makeActor(mascot, cloth, worn, SIZE);
  if (light) actor.group.traverse((o) => { o.castShadow = false; });
  scene.add(actor.group);
  // Out of the field's own shadow picture, and too far from the floor to need more than a soft patch.
  const patch = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 1.0).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: softDot(), color: 0x000000, transparent: true, opacity: 0.55, depthWrite: false }));
  patch.position.set(POST.x, DATA.deck.floor + 0.004, POST.z); patch.renderOrder = 1;
  scene.add(patch);
  /* The hover plate Nebula stands on. */
  const plate = new THREE.Group(), dark = new THREE.MeshStandardMaterial({ color: 0x2a2d36, metalness: 0.85, roughness: 0.42 }), rim = new THREE.MeshStandardMaterial({ color: 0x8b8f9a, metalness: 1, roughness: 0.3 }), glow = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const shape = new THREE.LatheGeometry([[0, 0], [0.19, 0], [0.205, -0.006], [0.215, -0.018], [0.20, -0.034], [0.13, -0.052], [0.06, -0.058], [0, -0.058]].map(([x, y]) => new THREE.Vector2(x, y)), 48);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.214, 0.0042, 8, 64).rotateX(Math.PI / 2), glow), lip = new THREE.Mesh(new THREE.TorusGeometry(0.196, 0.006, 10, 64).rotateX(Math.PI / 2), rim), jet = new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.008, 8, 40).rotateX(Math.PI / 2), glow);
  ring.position.y = -0.018; jet.position.y = -0.056;
  plate.add(new THREE.Mesh(shape, dark), ring, lip, jet);
  /* The sign: a round paddle, white at rest and in a side's color for a foul. */
  const sign = new THREE.Group(), faceLook = new THREE.MeshStandardMaterial({ color: 0xd8dbe0, map: hive(), roughness: 0.5, emissive: 0x000000 });
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.092, 0.092, 0.010, 40).rotateX(Math.PI / 2), faceLook), edge = new THREE.Mesh(new THREE.TorusGeometry(0.092, 0.0075, 10, 48), dark), grip = new THREE.Mesh(new THREE.CylinderGeometry(0.010, 0.012, 0.15, 14), dark);
  disc.position.y = edge.position.y = 0.185; grip.position.y = 0.02;
  sign.add(disc, edge, grip);
  scene.add(plate, sign);
  for (const o of [plate, sign]) o.traverse((m) => { if (m instanceof THREE.Mesh) { m.castShadow = false; m.receiveShadow = true; } });
  for (const o of [actor.group, plate, sign]) o.traverse((m) => m.layers.enable(MIRRORED));

  const token = (n: string) => new THREE.Color(getComputedStyle(document.documentElement).getPropertyValue(n).trim());
  const SIDE = { red: token('--alliance-red'), blue: token('--alliance-blue') };
  let calm = prefersReducedMotion(), foulLeft = 0, foulWho: Side = 'red', cheer = 0, cheerWho: Side = 'red', won: Side | null = null;
  const at = POST.clone(), turn = new THREE.Quaternion(), up = V(0, 1, 0), eye = V(0, 0, 0), spot = V(0, 0, 0), mine = V(0, 0, 0), q = new THREE.Quaternion(), away = V(0, 0, 0);
  const world = (x: number, y: number, z: number) => V(x, y, z).multiplyScalar(SIZE).applyQuaternion(turn).add(at), way = (x: number, y: number, z: number) => V(x, y, z).normalize().applyQuaternion(turn);
  const air = (key: string, out: number, p: [number, number, number], along: [number, number, number], palm: [number, number, number], more: Partial<Hold> = {}): Hold => ({ key, at: world(p[0] * out, p[1], p[2]), by: 'wrist', along: way(along[0] * out, along[1], along[2]), palm: way(palm[0] * out, palm[1], palm[2]), curl: 0.35, time: 0.35, ...more });

  function nebula(dt: number, time: number, look: { x: number; z: number }, camera: THREE.Camera): void {
    foulLeft = Math.max(0, foulLeft - dt); cheer = Math.max(0, cheer - dt);
    const t = calm ? 0 : time;
    at.set(POST.x + Math.sin(t * 0.37) * 0.05, POST.y + Math.sin(t * 0.9) * 0.022, POST.z + Math.sin(t * 0.51) * 0.02);
    // Faces the play, and never turns its back on the field.
    const face = Math.max(-0.75, Math.min(0.75, Math.atan2(look.x - at.x, look.z - at.z)));
    turn.slerp(q.setFromAxisAngle(up, face), 1 - Math.exp(-dt * 2.2));
    const calling = foulLeft > 0, who: Side = calling ? foulWho : won ?? cheerWho, sideX = who === 'red' ? -1 : 1, happy = !calling && (cheer > 0 || !!won);
    // The arm nearer to that end points at it. The other one always has the sign.
    const point = way(0, 0, 1).cross(up).x * sideX < 0 ? 0 : 1, holds = 1 - point, out = (n: number) => (n ? -1 : 1);
    const target = V(sideX * 1.6, 0.35, 0), aimAt = target.clone().sub(world(0.12 * out(point), 0.42, 0.05)).normalize();
    const hands: Hold[] = [];
    hands[holds] = calling || (won && happy)
      ? air(`up${holds}`, out(holds), [0.17, 0.80, 0.06], [0.05, 1, 0.05], [0, 0, 1], { curl: 0.95, time: 0.3, lift: 0.05, elbow: [0.9, -0.2, 0.2] })
      : air(`rest${holds}`, out(holds), [0.20, 0.36, 0.11], [0.12, 0.75, 0.55], [-0.6, -0.1, 0.6], { curl: 0.95, time: 0.5 });
    hands[point] = calling
      ? { key: `point${who}`, at: world(0.13 * out(point), 0.44, 0.06).addScaledVector(aimAt, 0.26 * SIZE), by: 'wrist', along: aimAt, palm: V(0, -1, 0), curl: 0.95, index: 0, thumb: 0.5, time: 0.35, lift: 0.04, elbow: [0.9, -0.5, 0] }
      : happy ? air(`fist${point}`, out(point), [0.19, 0.70 + (calm ? 0 : Math.abs(Math.sin(time * 5)) * 0.04), 0.09], [0.05, 1, 0.1], [-0.3, 0, 1], { curl: 0.95, time: 0.3, elbow: [0.9, -0.3, 0.2] })
        : air(`hang${point}`, out(point), [0.17, 0.41, 0.03], [-0.5, -0.65, 0.45], [-0.55, 0.1, -0.7], { curl: 0.7, time: 0.5, elbow: [1, 0.1, -0.5] });
    const foot = (n: number) => ({ key: 'plate', at: world(0.062 * out(n), 0, n ? -0.012 : 0.02), turn: turn.clone().multiply(q.setFromAxisAngle(up, out(n) * 0.22)) });
    const lean = calm ? 0 : Math.sin(t * 0.6) * 0.02;
    const act: Stage = {
      at, turn, feet: [foot(0), foot(1)], hands: hands as [Hold, Hold], quick: 0.8,
      shape: { ...STILL, y: -0.012, tip: lean, sway: -lean, bend: calling ? -0.05 : 0.05, chin: calling ? 0.02 : 0.06 },
      face: calling ? LOOKS.keen : happy ? LOOKS.joy : LOOKS.keen, look: calling && foulLeft > 1.5 ? target : foulLeft > 0 ? camera.getWorldPosition(eye) : spot.set(look.x, 0.2, look.z),
    };
    actor.tick(Math.min(dt, 0.05), act);
    plate.position.copy(at); plate.quaternion.copy(turn);
    // The sign sits in the closed hand and faces the field.
    sign.position.copy(actor.palms[holds]!);
    const h = hands[holds]!;
    sign.quaternion.slerp(q.setFromUnitVectors(up, h.along).multiply(turn), 1 - Math.exp(-dt * 12));
    const lit = calling ? 1 : won && happy ? 0.8 : 0;
    faceLook.color.lerp(calling || (won && happy) ? SIDE[who] : WHITE, 1 - Math.exp(-dt * 10));
    faceLook.emissive.copy(SIDE[who]).multiplyScalar(lit * 0.55);
    glow.color.copy(lights.uLine.value).multiplyScalar(2.2);
    actor.screen(target, SIDE[who]);
  }
  const WHITE = new THREE.Color(0xd8dbe0);

  return {
    foul(who) { foulLeft = 3; foulWho = who; },
    tip(who) { cheer = 2.2; cheerWho = who; },
    over(winner) { won = winner; },
    calm(on) { calm = on || prefersReducedMotion(); },
    tick(dt, time, look, camera, robot, aim) {
      nebula(dt, time, look, camera);
      camera.getWorldPosition(eye);
      // Nor does Nebula. A camera that backs into the corner is where Nebula stands.
      const inWay = (at: THREE.Vector3, to: THREE.Vector3 | null | undefined, wide: number) => { if (!to) return false; away.subVectors(to, eye); const far = away.length(), v = mine.subVectors(at, eye), k = v.dot(away) / far; return k > 0 && k < far && Math.sqrt(Math.max(0, v.lengthSq() - k * k)) < wide; };
      spot.set(at.x, at.y + 0.45, at.z);
      const hide = spot.distanceTo(eye) < 0.9 || inWay(spot, robot, 0.5) || inWay(spot, aim, 0.5);
      actor.group.visible = plate.visible = sign.visible = !hide;
      for (const d of drones) {
        d.root.visible = !calm;
        if (calm) continue;
        d.a += d.go * dt;
        d.root.position.set(Math.cos(d.a) * d.r, d.y + Math.sin(time * 0.5 + d.r * 9) * 0.10, Math.sin(d.a) * d.r);
        d.face.lerp(mine.set(look.x * 0.7, 0.25, look.z * 0.7), 1 - Math.exp(-dt * 1.1));
        // Level, with a small lean into its turn. Its eye tips down by itself.
        d.root.rotation.set(0, Math.atan2(d.root.position.x - d.face.x, d.root.position.z - d.face.z), Math.sign(d.go) * 0.07, 'YXZ');
        for (const f of d.fans) f.rotation.y += dt * 23;
        // Never in front of anybody's eyes, or between them and their robot.
        d.root.visible = !(d.root.position.distanceTo(eye) < 1.5 || inWay(d.root.position, robot, 0.75) || inWay(d.root.position, aim, 0.75));
      }
    },
  };
}
