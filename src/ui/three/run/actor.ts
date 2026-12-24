import * as THREE from 'three';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { visorGlass, weather } from '../weather';
import { clamp } from './kit';

/* Nebula, as an actor. The model's own clips give the breathing and the big gestures, and this adds what
   depends on the scene: looking at something, reaching for it, holding on, ducking and leaning. */

export type Clip = 'idle' | 'point' | 'think' | 'confused' | 'wave' | 'celebrate';
export interface Pose {
  /** Where the feet are, and which way the body faces. 0 faces +z. */
  at: THREE.Vector3; face: number; tip?: number;
  /** What the eyes are on. */
  look?: THREE.Vector3 | null;
  /** Hands go here. The number is how much, 0 to 1. */
  left?: [THREE.Vector3, number] | null; right?: [THREE.Vector3, number] | null;
  /** 0 stands up straight and 1 is right down. */
  duck?: number; lean?: number; side?: number;
}
export interface Actor { group: THREE.Group; act(clip: Clip): void; tick(dt: number, pose: Pose): void; head: THREE.Vector3 }

const UP = new THREE.Vector3(0, 1, 0);

export function makeActor(gltf: GLTF, cloth: THREE.Texture, size: number): Actor {
  const root = gltf.scene;
  root.scale.setScalar(size);
  const group = new THREE.Group();
  group.add(root);
  root.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    o.castShadow = o.receiveShadow = true;
    o.frustumCulled = false;
    const m = o.material as THREE.MeshStandardMaterial;
    if (m.name === 'glass') o.material = visorGlass();
    if (['violet', 'navy', 'joint', 'pink'].includes(m.name)) weather(m, { map: cloth, size: 0.075, bump: 0.42, tone: 0.5, rough: 0.2 }, true);
  });
  const bone = (n: string) => { const b = root.getObjectByName(n); if (!b) throw new Error(`mascot.glb has no ${n}`); return b; };
  const all = ['hips', 'chest', 'head', 'antenna_l', 'antenna_r', ...['l', 'r'].flatMap((s) => [`upper_${s}`, `fore_${s}`, `hand_${s}`, `thigh_${s}`, `shin_${s}`, `foot_${s}`])].map(bone);
  const rest = all.map((b) => [b.position.clone(), b.quaternion.clone()] as const);
  const [hips, chest, head, antL, antR] = all as [THREE.Object3D, THREE.Object3D, THREE.Object3D, THREE.Object3D, THREE.Object3D];

  const mixer = new THREE.AnimationMixer(root);
  const clips = new Map(gltf.animations.map((c) => [c.name, mixer.clipAction(c)]));
  let playing = clips.get('idle')!;
  playing.play();
  const act = (name: Clip): void => {
    const next = clips.get(name);
    if (!next || (next === playing && name === 'idle')) return;
    next.reset().play();
    if (name !== 'idle') { next.setLoop(name === 'celebrate' ? THREE.LoopRepeat : THREE.LoopOnce, name === 'celebrate' ? 2 : 1); next.clampWhenFinished = true; }
    if (playing !== next) next.crossFadeFrom(playing, 0.25, false);
    playing = next;
  };
  mixer.addEventListener('finished', () => act('idle'));

  const [q, w, pw] = [new THREE.Quaternion(), new THREE.Quaternion(), new THREE.Quaternion()];
  /** Turns a bone, in the world, so a direction becomes another one. Keeps its twist. */
  function turn(b: THREE.Object3D, from: THREE.Vector3, to: THREE.Vector3, much: number): void {
    q.identity().slerp(w.setFromUnitVectors(from.normalize(), to.normalize()), much);
    b.getWorldQuaternion(w);
    b.parent!.getWorldQuaternion(pw).invert();
    b.quaternion.copy(pw.multiply(q).multiply(w));
    b.updateWorldMatrix(false, true);
  }
  const at = (b: THREE.Object3D) => new THREE.Vector3().setFromMatrixPosition(b.matrixWorld);
  /** Puts the end of an arm or leg somewhere, bending toward `pole`. */
  function reach(upper: THREE.Object3D, fore: THREE.Object3D, end: THREE.Object3D, target: THREE.Vector3, pole: THREE.Vector3, much: number): void {
    if (much <= 0.001) return;
    const a = at(upper), b = at(fore), c = at(end);
    const la = a.distanceTo(b), lb = b.distanceTo(c);
    const to = target.clone().sub(a);
    const far = clamp(to.length(), 0.02, (la + lb) * 0.998);
    to.normalize();
    const cos = clamp((la * la + far * far - lb * lb) / (2 * la * far), -1, 1);
    const bend = pole.clone().addScaledVector(to, -pole.dot(to)).normalize();
    const elbow = to.clone().multiplyScalar(la * cos).addScaledVector(bend, la * Math.sqrt(1 - cos * cos));
    turn(upper, b.sub(a), elbow.clone(), much);
    const b2 = at(fore);
    turn(fore, at(end).sub(b2), a.clone().addScaledVector(to, far).sub(b2), much);
  }

  const facing = new THREE.Quaternion();
  const gaze = new THREE.Vector3(0, 0, 1);
  const headAt = new THREE.Vector3();
  const was = new THREE.Vector3(), rate = new THREE.Vector3(), swing = new THREE.Vector3(), swingRate = new THREE.Vector3();
  let fresh = true;
  return {
    group, act, head: headAt,
    tick(dt, pose) {
      all.forEach((b, i) => { b.position.copy(rest[i]![0]); b.quaternion.copy(rest[i]![1]); });
      mixer.update(dt);
      group.position.copy(pose.at);
      group.quaternion.setFromAxisAngle(UP, pose.face).multiply(q.setFromEuler(new THREE.Euler(pose.tip ?? 0, 0, 0)));
      group.updateWorldMatrix(true, true);
      facing.copy(group.quaternion);
      const front = new THREE.Vector3(0, 0, 1).applyQuaternion(facing), out = new THREE.Vector3(1, 0, 0).applyQuaternion(facing);
      const duck = pose.duck ?? 0;
      if (duck > 0.001 || pose.lean || pose.side) {
        const feet = [bone('foot_l'), bone('foot_r')].map(at);
        hips.position.y -= duck * 0.13;
        hips.position.z -= duck * 0.05;
        chest.quaternion.multiply(q.setFromEuler(new THREE.Euler((pose.lean ?? 0) + duck * 0.5, 0, pose.side ?? 0)));
        hips.updateWorldMatrix(false, true);
        for (const [i, s] of (['l', 'r'] as const).entries()) reach(bone(`thigh_${s}`), bone(`shin_${s}`), bone(`foot_${s}`), feet[i]!, front.clone().addScaledVector(out, i ? -0.5 : 0.5), 1);
      }
      for (const [s, hand, side] of [['l', pose.left, 1], ['r', pose.right, -1]] as const) if (hand) reach(bone(`upper_${s}`), bone(`fore_${s}`), bone(`hand_${s}`), hand[0], out.clone().multiplyScalar(side).addScaledVector(UP, -0.9).addScaledVector(front, -0.3), hand[1]);

      // The head turns toward what it looks at, a little late, and never further than a neck can.
      headAt.copy(at(head)).addScaledVector(UP, 0.16 * size);
      const want = pose.look ? pose.look.clone().sub(headAt).normalize() : front.clone();
      const yaw = clamp(Math.atan2(want.dot(out), want.dot(front)), -1.15, 1.15), pitch = clamp(Math.asin(clamp(want.y, -1, 1)), -0.6, 0.55);
      const aim = front.clone().multiplyScalar(Math.cos(yaw)).addScaledVector(out, Math.sin(yaw)).multiplyScalar(Math.cos(pitch)).addScaledVector(UP, Math.sin(pitch));
      gaze.lerp(aim, fresh ? 1 : 1 - Math.exp(-dt * 9)).normalize();
      if (pose.look) {
        const now = new THREE.Vector3(0, 0, 1).applyQuaternion(head.getWorldQuaternion(new THREE.Quaternion()));
        turn(head, now, gaze.clone(), 0.85);
      }

      // The antennas are springs: they trail when the body starts, and wobble when it stops.
      const speed = pose.at.clone().sub(was).divideScalar(Math.max(dt, 0.001));
      if (fresh) { speed.set(0, 0, 0); rate.set(0, 0, 0); }
      const jolt = speed.clone().sub(rate).clampLength(0, 1.4).applyQuaternion(facing.clone().invert());
      rate.copy(speed); was.copy(pose.at); fresh = false;
      for (let left = Math.min(dt, 0.05); left > 0; left -= 0.008) {
        const h = Math.min(0.008, left);
        swingRate.addScaledVector(swing, -210 * h).addScaledVector(swingRate, -5.5 * h).addScaledVector(jolt, h * 26);
        swing.addScaledVector(swingRate, h);
      }
      swing.clampLength(0, 0.6);
      for (const a of [antL, antR]) a.quaternion.premultiply(q.setFromEuler(new THREE.Euler(-swing.z - swing.y * 0.6, 0, swing.x)));
    },
  };
}
