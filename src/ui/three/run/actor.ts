import * as THREE from 'three';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { weather } from '../weather';
import { CALM, paintNebula, visor, type Face } from './face';
import { clamp } from './kit';
import { Springs } from './spring';

/* Nebula's body. Each frame it is told what the feet stand on, what the hands hold, how the body is posed
   and what to look at. What touches something is put exactly there, in the same frame. Only the body's pose,
   the head and the antennas are springs, and they move from where the feet and hands are, so they can arrive
   late without anything coming loose. nebula-acts.ts decides what Nebula does. */

/** The body's pose: metres at full size, and radians. x is to Nebula's left, y up, z forward. */
export interface Shape {
  /** Hips: moved, then turned. `y` below 0 bends the knees. */
  x: number; y: number; z: number; nod: number; twist: number; tip: number;
  /** The chest on the hips, and the head on top of where it looks. */
  bend: number; turn: number; sway: number; chin: number; tilt: number;
  /** Taller and thinner above 0, squashed below. */
  stretch: number;
}
export const STILL: Shape = { x: 0, y: 0, z: 0, nod: 0, twist: 0, tip: 0, bend: 0, turn: 0, sway: 0, chin: 0, tilt: 0, stretch: 0 };
const SHAPE = Object.keys(STILL) as (keyof Shape)[], FACE = Object.keys(CALM) as (keyof Face)[];

/** What a hand does. A new `key` sends it there on a curve. After that it stays exactly on the spot. */
export interface Hold {
  key: string;
  /** The spot in the world, and which part of the hand is on it: a fingertip, the closed hand, or the wrist. */
  at: THREE.Vector3; by: 'tip' | 'grip' | 'wrist';
  /** Which way the fingers point, and which way the palm faces. */
  along: THREE.Vector3; palm: THREE.Vector3;
  curl: number; index?: number; thumb?: number;
  /** Seconds to get there, and how far the curve lifts. */
  time?: number; lift?: number;
  /** Which way the elbow points, in Nebula's own directions. */
  elbow?: [number, number, number];
}
export interface Stand { key: string; at: THREE.Vector3; turn: THREE.Quaternion; time?: number; lift?: number }
export interface Stage {
  /** The floor under Nebula, and which way is up there. */
  at: THREE.Vector3; turn: THREE.Quaternion;
  feet: [Stand, Stand]; hands: [Hold, Hold];
  shape: Shape; face: Face; look: THREE.Vector3;
  /** How quickly the body answers, 1 is usual. */
  quick?: number;
}
export interface Actor {
  group: THREE.Group; head: THREE.Vector3;
  /** Where the soles, fingertips and wrists are, left first. */
  soles: [THREE.Vector3, THREE.Vector3]; tips: [THREE.Vector3, THREE.Vector3]; palms: [THREE.Vector3, THREE.Vector3];
  tick(dt: number, stage: Stage): void;
  /** Puts Nebula straight into the next stage, with nothing left over from before. */
  cut(): void;
  /** A small push on one part of the pose, that settles by itself. */
  nudge(part: keyof Shape, speed: number): void;
  screen(at: THREE.Vector3, color: THREE.Color): void;
}

const [LEFT, UP, AHEAD] = [new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1)];
/** From the wrist to the pad of the first finger, and to the middle of a closed hand. */
const TIP = 0.0885, FIST = 0.05, PALM = 0.02;
export const BAR_R = 0.013;
const ANKLE = 0.046;
export const smooth = (t: number): number => { const x = clamp(t, 0, 1); return x * x * x * (x * (x * 6 - 15) + 10); };

/** Takes something from where it is to where it should be, and then keeps it there. */
class Mover {
  readonly pos = new THREE.Vector3(); readonly turn = new THREE.Quaternion();
  private fromPos = new THREE.Vector3(); private fromTurn = new THREE.Quaternion();
  private key = ''; private t = 1; private time = 1; private lift = 0;
  private a = new THREE.Vector3(); private b = new THREE.Quaternion();
  /** 1 once it is there. */
  get there(): number { return this.t; }
  go(dt: number, key: string, pos: THREE.Vector3, turn: THREE.Quaternion, was: THREE.Matrix4, wasTurn: THREE.Quaternion, now: THREE.Matrix4, nowTurn: THREE.Quaternion, time: number, lift: number, cut: boolean): void {
    if (cut) { this.key = key; this.t = 1; } else if (key !== this.key) {
      this.key = key; this.t = 0; this.time = Math.max(0.01, time); this.lift = lift;
      // Remembered from the body, so a hand on its way moves along with the rest of Nebula.
      this.fromPos.copy(this.pos).applyMatrix4(was.clone().invert());
      this.fromTurn.copy(wasTurn).invert().multiply(this.turn);
    }
    this.t = Math.min(1, this.t + dt / this.time);
    if (this.t >= 1) { this.pos.copy(pos); this.turn.copy(turn); return; }
    const k = smooth(this.t);
    this.pos.copy(this.a.copy(this.fromPos).applyMatrix4(now)).lerp(pos, k);
    this.pos.y += Math.sin(Math.PI * k) * this.lift;
    this.turn.copy(this.b.copy(nowTurn).multiply(this.fromTurn)).slerp(turn, k);
  }
}

export function makeActor(gltf: GLTF, cloth: THREE.Texture, worn: THREE.Texture, size: number): Actor {
  const root = gltf.scene, group = new THREE.Group();
  root.scale.setScalar(size);
  group.add(root);
  root.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const m = o.material as THREE.MeshStandardMaterial;
    o.castShadow = m.name !== 'thread'; o.receiveShadow = true;
    o.frustumCulled = false;
    if (m.name === 'glass') { o.material = visor(); o.castShadow = false; }
    else if (['violet', 'navy', 'joint'].includes(m.name)) { m.roughness = 0.82; weather(m, { map: cloth, size: 0.062, bump: 0.62, tone: 0.55, rough: 0.12 }, true); }
    else if (['pink', 'fin'].includes(m.name)) { m.roughness = m.name === 'pink' ? 0.42 : 0.5; weather(m, { map: worn, size: 0.34, bump: 0.05, tone: 0.16, rough: 0.35 }, true); }
    else if (['helmet', 'yellow'].includes(m.name)) { m.roughness = 0.28; weather(m, { map: worn, size: 0.52, bump: 0.035, tone: 0.2, rough: 0.5 }, true); }
  });
  const paint = paintNebula(root);
  const bone = (n: string) => { const b = root.getObjectByName(n); if (!b) throw new Error(`mascot.glb has no ${n}`); return b; };
  const [hips, chest, head] = ['hips', 'chest', 'head'].map(bone) as [THREE.Object3D, THREE.Object3D, THREE.Object3D];
  const sides = (['l', 'r'] as const).map((s, i) => ({
    out: i ? -1 : 1, upper: bone(`upper_${s}`), fore: bone(`fore_${s}`), hand: bone(`hand_${s}`), thigh: bone(`thigh_${s}`), shin: bone(`shin_${s}`), foot: bone(`foot_${s}`),
    fingers: [bone(`index_a_${s}`), bone(`index_b_${s}`), bone(`rest_a_${s}`), bone(`rest_b_${s}`), bone(`thumb_${s}`)], antenna: bone(`antenna_${s}`),
    arm: new Mover(), leg: new Mover(), footTurn: new THREE.Quaternion(), handTurn: new THREE.Quaternion(), bendOn: new THREE.Vector3(), grip: new Springs(3, 30, 1),
  }));
  const all: THREE.Object3D[] = [];
  root.traverse((o) => { if ((o as THREE.Bone).isBone) all.push(o); });
  const rest = all.map((b) => [b.position.clone(), b.quaternion.clone()] as const);
  root.updateMatrixWorld(true);
  const rootTurn = root.getWorldQuaternion(new THREE.Quaternion());
  for (const s of sides) {
    // How the sole and the palm sit in their bones, read off the model at rest.
    s.footTurn.copy(rootTurn).invert().multiply(s.foot.getWorldQuaternion(new THREE.Quaternion()));
    const across = s.fingers[2]!.position.clone().sub(s.fingers[0]!.position).setY(0).normalize();
    const palm = s.fingers[4]!.position.clone().setY(0); palm.addScaledVector(across, -palm.dot(across)).normalize();
    const along = UP.clone(), side = along.clone().cross(palm);
    s.handTurn.setFromRotationMatrix(new THREE.Matrix4().makeBasis(side, along, palm)).invert();
    s.bendOn.copy(along).cross(palm);
  }

  const [q, w, pw, e] = [new THREE.Quaternion(), new THREE.Quaternion(), new THREE.Quaternion(), new THREE.Euler()];
  const at = (b: THREE.Object3D) => new THREE.Vector3().setFromMatrixPosition(b.matrixWorld);
  /** Turns a bone by a turn given in the world. */
  function spin(b: THREE.Object3D, by: THREE.Quaternion): void {
    b.getWorldQuaternion(w); b.parent!.getWorldQuaternion(pw).invert();
    b.quaternion.copy(pw.multiply(w.premultiply(by)));
    b.updateWorldMatrix(false, true);
  }
  function face(b: THREE.Object3D, turn: THREE.Quaternion): void {
    b.parent!.getWorldQuaternion(pw).invert();
    b.quaternion.copy(pw.multiply(turn));
    b.updateWorldMatrix(false, true);
  }
  const swing = (b: THREE.Object3D, from: THREE.Vector3, to: THREE.Vector3) => spin(b, q.setFromUnitVectors(from.normalize(), to.normalize()));
  /** Puts the end of an arm or leg on a spot, bending toward `pole`. */
  function reach(upper: THREE.Object3D, fore: THREE.Object3D, end: THREE.Object3D, target: THREE.Vector3, pole: THREE.Vector3): void {
    const a = at(upper), b = at(fore), c = at(end), la = a.distanceTo(b), lb = b.distanceTo(c);
    const to = target.clone().sub(a), far = clamp(to.length(), Math.abs(la - lb) + 0.004, (la + lb) * 0.9995);
    to.normalize();
    const cos = clamp((la * la + far * far - lb * lb) / (2 * la * far), -1, 1);
    const bend = pole.clone().addScaledVector(to, -pole.dot(to)).normalize();
    const elbow = to.clone().multiplyScalar(la * cos).addScaledVector(bend, la * Math.sqrt(1 - cos * cos));
    swing(upper, b.sub(a), elbow);
    const b2 = at(fore);
    swing(fore, at(end).sub(b2), a.addScaledVector(to, far).sub(b2));
  }

  const body = new Springs(SHAPE.length, 17, 0.72), mood = new Springs(FACE.length, 24, 0.95), neck = new Springs(2, 12, 0.8), eyes = new Springs(2, 55, 1), whip = new Springs(2, 15, 0.16);
  const was = new THREE.Matrix4(), wasTurn = new THREE.Quaternion(), wasTop = new THREE.Vector3(), wasRate = new THREE.Vector3();
  const headAt = new THREE.Vector3(), shown = { ...CALM }, gaze = new THREE.Vector2();
  const [soles, tips, palms] = [0, 1, 2].map(() => [new THREE.Vector3(), new THREE.Vector3()] as [THREE.Vector3, THREE.Vector3]) as [[THREE.Vector3, THREE.Vector3], [THREE.Vector3, THREE.Vector3], [THREE.Vector3, THREE.Vector3]];
  let fresh = true, clock = 0, blinkAt = 1.6, blinks = 0;

  return {
    group, head: headAt, soles, tips, palms,
    cut() { fresh = true; },
    nudge(part, speed) { body.kick(SHAPE.indexOf(part), speed); },
    screen: paint.screen,
    tick(dt, stage) {
      clock += dt;
      SHAPE.forEach((k, i) => { body.goal[i] = stage.shape[k]; });
      FACE.forEach((k, i) => { mood.goal[i] = stage.face[k]; });
      body.quick = 17 * (stage.quick ?? 1);
      for (const s of [body, mood]) if (fresh) s.jump(); else s.tick(dt);
      const p = (k: keyof Shape) => body.at[SHAPE.indexOf(k)]!;

      all.forEach((b, i) => { b.position.copy(rest[i]![0]); b.quaternion.copy(rest[i]![1]); });
      group.position.copy(stage.at);
      group.quaternion.copy(stage.turn);
      const tall = 1 + clamp(p('stretch'), -0.16, 0.16), thin = 1 / Math.sqrt(tall);
      // The spine and the head squash and stretch. Arms and legs keep their length, or hands and feet would slip.
      chest.position.y *= 1 + (tall - 1) * 1.4; head.position.y *= tall; head.scale.set(thin, tall, thin);
      group.updateMatrixWorld(true);
      if (fresh) { was.copy(group.matrixWorld); wasTurn.copy(group.quaternion); }
      const G = group.quaternion, inner = (v: THREE.Vector3) => v.clone().applyQuaternion(G);
      const turnIn = (x: number, y: number, z: number) => { const r = new THREE.Quaternion().setFromEuler(e.set(x, y, z, 'YXZ')); return G.clone().multiply(r).multiply(G.clone().invert()); };

      /* The body: hips, then chest. */
      hips.position.add(new THREE.Vector3(p('x'), p('y'), p('z')));
      hips.updateWorldMatrix(false, true);
      spin(hips, turnIn(p('nod'), p('twist'), p('tip')));
      spin(chest, turnIn(p('bend'), p('turn'), p('sway')));

      /* The legs: the soles are where they are put. */
      sides.forEach((s, i) => {
        const f = stage.feet[i]!;
        s.leg.go(dt, f.key, f.at, f.turn, was, wasTurn, group.matrixWorld, G, f.time ?? 0.2, f.lift ?? 0.03, fresh);
        const ankle = new THREE.Vector3(0, ANKLE * size, 0).applyQuaternion(s.leg.turn).add(s.leg.pos);
        reach(s.thigh, s.shin, s.foot, ankle, inner(AHEAD).addScaledVector(inner(LEFT), 0.14 * s.out));
        face(s.foot, s.leg.turn.clone().multiply(s.footTurn));
        soles[i]!.copy(at(s.foot)).sub(new THREE.Vector3(0, ANKLE * size, 0).applyQuaternion(s.leg.turn));
      });

      /* The head turns toward what it looks at. The eyes get there first, and the neck does most of the rest. */
      headAt.copy(at(head)).addScaledVector(inner(UP), 0.21 * size);
      const want = stage.look.clone().sub(headAt).normalize().applyQuaternion(G.clone().invert());
      // A chest that is well turned takes the head round further, for a look over the shoulder.
      const round = p('turn') + p('twist'), more = Math.max(0, Math.abs(round) - 0.5) * 1.9;
      const yaw = clamp(Math.atan2(want.x, want.z), -1.35 - (round < 0 ? more : 0), 1.35 + (round > 0 ? more : 0)), pitch = clamp(-Math.asin(clamp(want.y, -1, 1)), -0.6, 0.75);
      if (Math.hypot(yaw - gaze.x, pitch - gaze.y) > 0.45 && clock - blinkAt > 0.7) blinkAt = clock + 0.04;
      gaze.set(yaw, pitch);
      neck.goal.set([yaw * 0.84, pitch * 0.72]);
      if (fresh) neck.jump(); else neck.tick(dt);
      const [hy, hp] = [neck.at[0]!, neck.at[1]!];
      eyes.goal.set([clamp(Math.sin(yaw - hy) * 0.034, -0.0125, 0.0125), clamp(-Math.sin(pitch - hp) * 0.036, -0.013, 0.012)]);
      if (fresh) eyes.jump(); else eyes.tick(dt);
      const level = G.clone().multiply(new THREE.Quaternion().setFromEuler(e.set(hp + p('chin'), hy, p('tilt'), 'YXZ')));
      // A little of the chest's lean stays in the head, so the neck looks like one.
      head.getWorldQuaternion(w);
      face(head, level.slerp(w, 0.16));

      /* The arms: what a hand holds, it holds. */
      sides.forEach((s, i) => {
        const h = stage.hands[i]!;
        const palm = h.palm.clone().addScaledVector(h.along, -h.palm.dot(h.along)).normalize(), side = h.along.clone().cross(palm);
        const turn = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(side, h.along, palm)).multiply(s.handTurn);
        const wrist = h.at.clone();
        if (h.by === 'tip') wrist.addScaledVector(h.along, -TIP * size);
        if (h.by === 'grip') wrist.addScaledVector(h.along, -FIST * size).addScaledVector(palm, -(PALM * size + BAR_R));
        s.arm.go(dt, h.key, wrist, turn, was, wasTurn, group.matrixWorld, G, h.time ?? 0.24, h.lift ?? 0.025, fresh);
        const el = h.elbow ?? [0.75, -0.75, -0.35];
        reach(s.upper, s.fore, s.hand, s.arm.pos, inner(new THREE.Vector3(el[0] * s.out, el[1], el[2])));
        face(s.hand, s.arm.turn);
        s.grip.goal.set([h.index ?? h.curl, h.curl, h.thumb ?? h.curl * 0.6]);
        if (fresh) s.grip.jump(); else s.grip.tick(dt);
        const [ia, ra, th] = s.grip.at as unknown as [number, number, number];
        [ia * 1.15, ia * 1.35, ra * 1.15, ra * 1.35, th * 0.9].forEach((a, n) => { const b = s.fingers[n]!; b.quaternion.premultiply(q.setFromAxisAngle(s.bendOn, a)); });
        s.hand.updateWorldMatrix(false, true);
        tips[i]!.set(0, TIP, 0).applyMatrix4(s.hand.matrixWorld);
        palms[i]!.copy(at(s.hand)).addScaledVector(h.along, FIST * size).addScaledVector(palm, PALM * size + BAR_R);
      });

      /* The antennas trail when the head starts, and wobble when it stops. */
      const top = headAt.clone();
      if (fresh) { wasTop.copy(top); wasRate.set(0, 0, 0); whip.goal.fill(0); whip.jump(); }
      if (dt > 0) {
        const rate = top.clone().sub(wasTop).divideScalar(dt).clampLength(0, 4);
        const jolt = rate.clone().sub(wasRate).clampLength(0, 1.2).applyQuaternion(G.clone().invert());
        wasRate.copy(rate); wasTop.copy(top);
        // The jolt is one push, however many small steps the frame has.
        whip.kick(0, -(jolt.z + jolt.y * 0.6) * 3.4); whip.kick(1, jolt.x * 3.4);
        whip.tick(dt);
      }
      const [wa, wb] = [clamp(whip.at[0]!, -0.6, 0.6), clamp(whip.at[1]!, -0.6, 0.6)];
      sides.forEach((s, i) => s.antenna.quaternion.premultiply(q.setFromEuler(e.set(wa * (i ? 0.86 : 1), 0, wb * (i ? 1 : 0.84), 'XYZ'))));

      /* The face. Blinks come at uneven times, and now and then twice. */
      const since = clock - blinkAt;
      const shut = since < 0 || since > 0.19 ? 0 : since < 0.07 ? smooth(since / 0.07) : 1 - smooth((since - 0.07) / 0.12);
      if (since > 0.19) { blinks++; blinkAt = clock + (blinks % 5 === 3 ? 0.12 : 2.1 + 2.4 * Math.abs(Math.sin(blinks * 12.9898) * 43758.5453 % 1)); }
      FACE.forEach((k, i) => { shown[k] = mood.at[i]!; });
      paint.set(shown, eyes.at[0]!, eyes.at[1]!, shut);

      was.copy(group.matrixWorld); wasTurn.copy(G);
      fresh = false;
    },
  };
}
