import * as THREE from 'three';
import { STILL, smooth, type Actor, type Hold, type Shape, type Stage, type Stand as Foot } from './actor';
import { LOOKS, type Face } from './face';
import { clamp, ramp } from './ease';
import { BAR, BEATS, LINES, NEBULA, SPOT, STEP } from './story';
import { makeTypist } from './typing';

/* What Nebula does, and when. The page's scroll says where the story is, and Nebula plays each beat in real
   time: a hop that has begun is finished, wherever the reader stops. The robot is never moved from here. It
   only waits, standing still, until its rider holds on. */

export type Clip = 'wave' | 'point' | 'think' | 'celebrate';
export interface Desk {
  /** A place on the keyboard, in the world: column, row, and height over the key tops. */
  board(col: number, row: number, high: number, to: THREE.Vector3): THREE.Vector3;
  press(down: (key: number) => number): void;
}
export interface Scene {
  dt: number; s: number; want: number; clock: number;
  /** The part of the robot that leans and dips, with the step and the handle on it. */
  body: THREE.Object3D;
  desk: Desk; reader: THREE.Vector3;
  moving: number; roll: number; push: number;
}
export interface Acts {
  /** How far the story may go now, given where it is and where the scroll wants it. */
  allow(now: number, next: number): number;
  /** Straight to this moment, with nothing left over. */
  place(s: number): void;
  play(clip: Clip): void;
  tick(scene: Scene): void;
  typed(): [number, number];
  riding(): boolean;
  /** Seconds since both feet last hit something, and where. */
  landed: { ago: number; at: THREE.Vector3; hard: number };
}

const L1 = LINES[0]!.length, ALL = L1 + LINES[1]!.length, TEXT = LINES.join('');
/** The hop: seconds, and when each part of it ends. */
const HOP = 0.8, CROUCH = 0.3, PUSH = 0.41, LAND = 0.8, HIGH = 0.15;
const ON = 0.788, OFF = 0.784, KEEP_ON = 0.806, KEEP_OFF = 0.782;

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0);
type Part<T> = Partial<T>;
/** Poses at moments, eased from one to the next. What a pose leaves out is as in `base`. */
function keys<T extends object>(t: number, base: T, list: [number, Part<T>][]): T {
  let a = list[0]!, b = list[list.length - 1]!;
  if (t <= a[0]) b = a; else if (t >= b[0]) a = b;
  else for (let i = 1; i < list.length; i++) if (t <= list[i]![0]) { a = list[i - 1]!; b = list[i]!; break; }
  const k = a === b ? 0 : smooth((t - a[0]) / (b[0] - a[0])), out = { ...base } as Record<string, number>;
  for (const n of Object.keys(base)) { const f = base as Record<string, number>, x = (a[1] as Record<string, number>)[n] ?? f[n]!, y = (b[1] as Record<string, number>)[n] ?? f[n]!; out[n] = x + (y - x) * k; }
  return out as T;
}

export function makeActs(actor: Actor): Acts {
  const typist = makeTypist();
  const spot = V(SPOT.x, 0, SPOT.z), spotTurn = new THREE.Quaternion().setFromAxisAngle(UP, SPOT.face);
  const stepAt = V(), stepTurn = new THREE.Quaternion(), half = new THREE.Quaternion().setFromAxisAngle(UP, Math.PI);
  const root = V(), turn = new THREE.Quaternion();
  let phase: 'desk' | 'on' | 'ride' | 'off' = 'desk', t = 0;
  let pressed = 0, react = 0, reactT = 9;
  let clip: Clip | null = null, clipT = 0;
  let last = 0, pace = 0, waited = 9;
  const landed = { ago: 9, at: V(), hard: 0 };

  /** From Nebula's own space, in full-size metres, to the world. */
  const mine = (x: number, y: number, z: number) => V(x, y, z).multiplyScalar(NEBULA).applyQuaternion(turn).add(root);
  const way = (x: number, y: number, z: number) => V(x, y, z).normalize().applyQuaternion(turn);
  /** A hand in the air. `out` is 1 for the left hand and -1 for the right, so one pose suits both. */
  const air = (key: string, out: number, p: [number, number, number], along: [number, number, number], palm: [number, number, number], more: Partial<Hold> = {}): Hold =>
    ({ key, at: mine(p[0] * out, p[1], p[2]), by: 'wrist', along: way(along[0] * out, along[1], along[2]), palm: way(palm[0] * out, palm[1], palm[2]), curl: 0.35, ...more });
  const hang = (out: number, more: Partial<Hold> = {}) => air('hang', out, [0.196, 0.302, out > 0 ? 0.045 : 0.02], [0.08, -1, 0.16], [-1, -0.05, 0.25], { curl: 0.45, time: 0.32, ...more });
  const hip = (out: number) => air('hip', out, [0.168, 0.402, 0.018], [-0.62, -0.62, 0.42], [-0.55, 0.1, -0.7], { curl: 0.75, time: 0.34, elbow: [1, 0.1, -0.55] });

  function atDesk(sc: Scene, shape: Shape, desk: Desk): { shape: Shape; face: Face; look: THREE.Vector3; hands: [Hold, Hold]; quick: number } {
    const { s, clock } = sc;
    const robotAt = (x: number, y: number, z: number) => sc.body.localToWorld(V(x, y, z));
    let face: Face = LOOKS.keen, look = sc.reader, quick = 1;
    const onKeys = (i: 0 | 1): Hold => {
      const f = typist.fingers[i], out = i ? -1 : 1;
      return { key: 'keys', at: desk.board(f.col, f.row, f.high, V()), by: 'tip', along: way(-0.1 * out, -0.8, 0.72), palm: way(-0.12 * out, -0.72, -0.8), curl: i && typist.ready ? 0.95 : 0.62, index: i && typist.ready ? -0.05 : 0.06, thumb: 0.3, time: 0.3, lift: 0.03, elbow: [0.95, -0.5, -0.5] };
    };
    let hands: [Hold, Hold] = [onKeys(0), onKeys(1)];

    if (s < 0.17 && typist.shown === 0) {
      // Waiting for the reader: weight on one leg, one hand on the desk.
      const side = Math.sin(clock * 0.55) > 0.1 ? 1 : -1;
      shape.x += 0.016 * side; shape.tip += 0.035 * side; shape.sway += -0.05 * side; shape.tilt += 0.07 * side; shape.turn += 0.1;
      hands = [hang(1), onKeys(1)];
      const glance = Math.sin(clock * 0.9 + 0.6) > 0.72;
      if (glance) { look = robotAt(0, 0.25, 0); face = { ...LOOKS.keen, brow: 0.7 }; }
      else face = LOOKS.keen;
    } else if (reactT < (react === 1 ? (typist.idle < 0.2 && reactT > 0.2 ? 0 : 1.0) : 1.05) && react) {
      const r = reactT;
      quick = 1.35;
      if (react === 1) {
        // The first wheel turns. Oh! Then: that was me.
        look = r < 0.74 ? robotAt(0.2, 0.1, 0.1) : sc.reader;
        face = r < 0.12 ? LOOKS.busy : r < 0.46 ? LOOKS.wow : LOOKS.joy;
        shape = keys(r, shape, [[0.1, {}], [0.22, { y: shape.y - 0.016, z: -0.022, bend: -0.16, turn: 0.34, stretch: 0.05, chin: -0.04 }], [0.46, { z: -0.016, bend: -0.1, turn: 0.38 }], [0.6, { y: shape.y - 0.042, bend: 0.1, turn: 0.32, stretch: -0.05, tilt: 0.1 }], [0.74, { y: shape.y - 0.008, bend: -0.05, turn: 0.26, stretch: 0.04, tilt: 0.14 }], [0.95, { turn: 0.1, tilt: 0.06 }]]);
        if (r > 0.13 && r < 0.86) {
          const up = r < 0.5;
          hands = up ? [air('oh', 1, [0.150, 0.500, 0.165], [0.25, 0.95, 0.2], [-0.2, -0.1, 1], { curl: 0.12, time: 0.13, lift: 0.01 }), air('oh', -1, [0.175, 0.455, 0.175], [0.4, 0.85, 0.2], [-0.2, -0.1, 1], { curl: 0.18, time: 0.16, lift: 0.01 })]
            : [air('yes', 1, [0.118, 0.500, 0.180], [-0.35, 0.9, 0.1], [-0.9, -0.2, 0], { curl: 0.95, time: 0.16, lift: 0.01, elbow: [0.8, -0.9, 0] }), air('yes', -1, [0.098, 0.470, 0.190], [-0.35, 0.9, 0.1], [-0.9, -0.2, 0], { curl: 0.95, time: 0.14, lift: 0.01, elbow: [0.9, -0.8, 0] })];
        }
      } else {
        // Both sides turn. A small pull of the fist, a look at the reader, and the feet stay where they are.
        look = r < 0.42 ? robotAt(0, 0.12, 0.1) : sc.reader;
        face = r < 0.12 ? LOOKS.brave : r < 0.62 ? LOOKS.joy : LOOKS.proud;
        shape = keys(r, shape, [[0.08, {}], [0.24, { y: -0.014, bend: -0.12, turn: 0.18, stretch: 0.05, sway: -0.06 }], [0.42, { y: -0.05, bend: 0.13, turn: 0.42, twist: 0.1, sway: 0.12, stretch: -0.06, tilt: 0.12 }], [0.62, { y: -0.012, bend: -0.09, turn: 0.34, sway: 0.05, tilt: 0.12, stretch: 0.02 }], [1.05, { bend: -0.08, turn: 0.3, tilt: 0.1 }]]);
        const pull = r > 0.27;
        hands = [r > 0.12 ? { ...hip(1), time: 0.3 } : onKeys(0), r < 0.1 ? onKeys(1)
          : pull ? air('pull', -1, [0.176, 0.432, 0.075], [-0.1, 0.75, 0.62], [-0.95, 0.1, 0], { curl: 1, time: 0.13, lift: 0, elbow: [0.5, -0.7, -0.7] })
            : air('fist', -1, [0.170, 0.690, 0.150], [-0.05, 1, 0.12], [-0.95, 0.1, 0], { curl: 1, time: 0.16, lift: 0.02, elbow: [0.9, -0.5, 0.2] })];
      }
    } else if (pressed === 2) {
      // The lift comes down. Nebula keeps still, and only the eyes and head follow it.
      const low = 1 - sc.body.parent!.position.y / 0.3;
      look = low < 0.04 && waited < 1.2 ? sc.reader : robotAt(0, STEP.high + 0.06, STEP.back);
      face = low > 0.6 ? LOOKS.keen : LOOKS.proud;
      shape.turn += 0.32; shape.x += 0.014; shape.sway += -0.03; shape.y -= 0.012 * smooth((low - 0.6) / 0.4); shape.bend += 0.08 * smooth((low - 0.6) / 0.4) - 0.04;
      hands = [low > 0.75 ? hang(1, { time: 0.3 }) : hip(1), hang(-1, { time: 0.36 })];
    } else {
      // At the keys. Leaning in while they move, and easing off when they stop.
      const work = typist.idle < 0.35;
      shape.bend += work ? 0.17 : 0.1; shape.z += 0.006; shape.y -= 0.012;
      look = desk.board(5.5, 1.2, 0, V());
      face = work ? LOOKS.busy : LOOKS.calm;
      const done = typist.shown === (pressed ? ALL : L1);
      if (typist.ready) {
        // Finger up over Enter, and a look: shall I?
        const ask = typist.idle > 0.9;
        look = ask && typist.idle % 5 < 2.6 ? sc.reader : robotAt(0.1, 0.15, 0.1);
        face = { ...LOOKS.keen, brow: 0.8 }; shape.tilt += ask ? 0.09 : 0; shape.turn += 0.08; shape.bend -= 0.08;
      } else if (!work && !done && typist.idle > 1.4) { look = typist.idle % 6 < 3.4 ? desk.board(5.5, 0, 0, V()) : robotAt(0, 0.2, 0); }
      if (typist.struck >= 0) {
        const side = typist.struck ? -1 : 1;
        actor.nudge('sway', -0.32 * side); actor.nudge('turn', -0.36 * side); actor.nudge('y', -0.05); actor.nudge('chin', 0.3);
      }
    }
    return { shape, face, look, hands, quick };
  }

  /** On the step, holding on. What the later places ask for is here too. */
  function onBoard(sc: Scene, shape: Shape): { shape: Shape; face: Face; look: THREE.Vector3; hands: [Hold, Hold]; quick: number } {
    const { s, clock, moving } = sc;
    const at = (x: number, y: number, z: number) => sc.body.localToWorld(V(x, y, z));
    const dir = (x: number, y: number, z: number) => V(x, y, z).normalize().transformDirection(sc.body.matrixWorld);
    const grip = (i: 0 | 1, time = 0.16): Hold => ({ key: 'bar', at: at(i ? 0.068 : -0.068, BAR.y, BAR.z), by: 'grip', along: dir(i ? -0.1 : 0.1, 0.12, -1), palm: dir(0, -1, -0.12), curl: 0.92, thumb: 0.75, time, lift: 0.015, elbow: [0.9, -0.75, -0.3] });
    const hands: [Hold, Hold] = [grip(0), grip(1)];
    const wild = ramp(s, BEATS.tip + 0.02, BEATS.tip + 0.05);
    const point = ramp(s, 1.77, 1.82) * (1 - ramp(s, 2.0, 2.05)) + ramp(s, 2.7, 2.78) * (1 - ramp(s, 3.02, 3.08)) + ramp(s, 3.86, 3.9) * (1 - ramp(s, 4.0, 4.05));
    const scare = ramp(s, 2.49, 2.53) * (1 - ramp(s, 2.6, 2.68)), door = ramp(s, 2.05, 2.1) * (1 - ramp(s, 2.16, 2.22));
    const duck = clamp((0.9 * door + 0.95 * scare + 0.7 * (ramp(s, 3.44, 3.48) * (1 - ramp(s, 3.52, 3.56)) + ramp(s, 3.65, 3.68) * (1 - ramp(s, 3.71, 3.74)))) * (1 - wild), 0, 1);
    shape.y -= 0.022 + 0.13 * duck + 0.012 * moving; shape.z += -0.05 * duck - 0.012; shape.bend += 0.12 + 0.5 * duck + 0.07 * moving - 0.22 * scare - sc.push * 2.2; shape.sway += sc.roll * 1.6;
    if (point > 0.5) hands[0] = air('point', 1, [0.250, 0.560, 0.200], [0.15, 0.12, 1], [-0.3, -1, 0.1], { curl: 1, index: 0, time: 0.3, lift: 0.03 });
    let face: Face = scare > 0.4 ? LOOKS.wow : duck > 0.4 ? LOOKS.brave : moving > 0.5 ? LOOKS.joy : LOOKS.keen;
    const front = at(0, 0.45, -2.5);
    let look = s < 0.9 || (s > 1.06 && s < 1.17) || (s > 2.88 && s < 2.97) || (s > 4.8 && s < 4.95) || s > 5.68 ? sc.reader
      : s > 5 ? at(0, 1.5, -1) : s > 4.1 ? at(0.9 * Math.sin(clock * 0.7), 1.9, -2.4)
        : s > 3.42 && s < 3.52 ? at(-1.4, 0.6, -0.6) : s > 3.63 && s < 3.72 ? at(1.4, 0.6, -0.6)
          : s < 1.57 ? (moving > 0.05 ? at(0.3, 1.5, -1.1) : front) : s > 2.4 && s < 2.7 ? at(0.1, -0.1, -0.7) : front;
    if (s < 0.9 && moving > 0.15) look = front;
    // Just landed: nearly tips back off the step, catches it, and hopes nobody saw.
    let quick = 1;
    if (t < 1.4 && s < 1) {
      quick = 1.3;
      face = t < 0.1 ? LOOKS.brave : t < 0.5 ? LOOKS.oops : LOOKS.joy;
      if (t > 0.6 && moving < 0.15) look = sc.reader; else if (t <= 0.6) look = at(0, BAR.y + 0.12, -0.6);
      shape = keys(t, shape, [[0, { y: -0.105, bend: 0.28, stretch: -0.08 }], [0.24, { y: -0.03, z: -0.075, bend: -0.34, stretch: 0.04, tilt: 0.09, chin: -0.12 }], [0.46, { y: -0.06, z: 0.016, bend: 0.27, tilt: -0.07 }], [0.78, {}]]);
    }
    if (wild > 0.5 && clip !== 'wave') {
      const beat = Math.max(0, Math.sin(clock * 7));
      hands[0] = air('cheer', 1, [0.265, 0.720 + 0.03 * beat, 0.080], [0.35, 0.95, 0.1], [-0.3, 0, 1], { curl: 0.15, time: 0.22 });
      hands[1] = air('cheer', -1, [0.250, 0.745 + 0.03 * beat, 0.060], [0.25, 0.97, 0.1], [-0.3, 0, 1], { curl: 0.15, time: 0.26 });
      shape.y -= 0.03 * beat; shape.bend = -0.05; face = LOOKS.joy;
    }
    return { shape, face, look, hands, quick };
  }

  /** From one footing to the other. `k` runs from 0 to 1 over the hop. */
  function hop(sc: Scene, k: number, on: boolean): { shape: Shape; face: Face; look: THREE.Vector3; hands: [Hold, Hold]; quick: number } {
    const at = (x: number, y: number, z: number) => sc.body.localToWorld(V(x, y, z));
    const shape = keys(k, STILL, [[0, { turn: 0.3 }], [CROUCH * 0.82, { y: -0.118, z: -0.03, bend: 0.44, turn: 0.36, stretch: -0.07, chin: -0.1 }], [PUSH, { y: 0.016, z: 0.012, bend: 0.06, turn: 0.1, stretch: 0.12 }], [0.6, { y: -0.012, bend: 0.2, stretch: 0.03 }], [LAND, { y: 0, bend: 0.1, stretch: 0.05 }], [1, { y: -0.11, bend: 0.28, stretch: -0.09 }]]);
    const bar = (i: 0 | 1): Hold => { const d = (x: number, y: number, z: number) => V(x, y, z).normalize().transformDirection(sc.body.matrixWorld); return { key: 'bar', at: at(i ? 0.068 : -0.068, BAR.y, BAR.z), by: 'grip', along: d(i ? -0.1 : 0.1, 0.12, -1), palm: d(0, -1, -0.12), curl: 0.92, thumb: 0.75, time: 0.14, lift: 0.01, elbow: [0.9, -0.75, -0.3] }; };
    const back = (out: number) => air('back', out, [0.200, 0.400, -0.165], [0.1, -0.75, -0.7], [-1, 0, 0], { curl: 0.6, time: CROUCH * HOP * 0.8, lift: 0, elbow: [0.4, 0.1, -1] });
    const throwUp = (out: number) => air('up', out, [0.300, out > 0 ? 0.700 : 0.560, out > 0 ? 0.075 : 0.030], [out > 0 ? 0.25 : 0.8, out > 0 ? 0.9 : 0.5, out > 0 ? 0.4 : 0.15], [-0.3, -0.5, 0.8], { curl: 0.15, time: 0.17, lift: 0, elbow: [1, -0.4, 0.1] });
    const hands: [Hold, Hold] = k < CROUCH ? [back(1), back(-1)] : !on || k < 0.68 ? [k < 0.88 ? throwUp(1) : hang(1), k < 0.88 ? throwUp(-1) : hang(-1)] : [bar(0), k < 0.72 ? throwUp(-1) : bar(1)];
    const face = k < PUSH ? LOOKS.brave : k < LAND ? LOOKS.joy : LOOKS.brave;
    return { shape, face, look: on ? (k < 0.5 ? at(0, STEP.high, STEP.back) : at(0, BAR.y + 0.03, -0.35)) : (k < 0.6 ? spot.clone().add(V(0.05, 0, 0.1)) : sc.desk.board(5.5, 1, 0, V())), hands, quick: 2.3 };
  }

  const footing = (which: 'floor' | 'step', i: 0 | 1): Foot => {
    const out = i ? -1 : 1;
    if (which === 'floor') {
      const local = V((i ? 0.076 : 0.080) * out, 0, i ? -0.022 : 0.030).multiplyScalar(NEBULA).applyQuaternion(spotTurn).add(spot);
      return { key: 'floor', at: local, turn: spotTurn.clone().multiply(new THREE.Quaternion().setFromAxisAngle(UP, (i ? -0.34 : 0.22))) };
    }
    return { key: 'step', at: V((i ? 0.084 : 0.088) * out, 0, i ? -0.030 : 0.026).multiplyScalar(NEBULA).applyQuaternion(stepTurn).add(stepAt), turn: stepTurn.clone().multiply(new THREE.Quaternion().setFromAxisAngle(UP, i ? -0.2 : 0.14)) };
  };

  return {
    landed,
    typed: () => [Math.min(L1, typist.shown), Math.max(0, typist.shown - L1)],
    riding: () => phase === 'ride',
    allow(now, next) {
      if (next > KEEP_ON && phase !== 'ride' && now <= KEEP_ON) return KEEP_ON;
      if (next < KEEP_OFF && phase !== 'desk' && now >= KEEP_OFF) return KEEP_OFF;
      return next;
    },
    place(s) {
      phase = s >= ON ? 'ride' : 'desk'; t = 9; react = 0; reactT = 9; clip = null;
      pressed = s >= BEATS.run2 ? 2 : s >= BEATS.run1 ? 1 : 0;
      typist.set(s >= BEATS.line2[1] ? ALL : s >= BEATS.line2[0] ? L1 + Math.round(((s - BEATS.line2[0]) / (BEATS.line2[1] - BEATS.line2[0])) * (ALL - L1)) : s >= BEATS.line1[1] ? L1 : s <= BEATS.line1[0] ? 0 : Math.round(((s - BEATS.line1[0]) / (BEATS.line1[1] - BEATS.line1[0])) * L1));
      last = s; pace = 0; landed.ago = 9;
      actor.cut();
    },
    play(name) { if (phase === 'desk' ? last < 0.17 : name === 'wave' || name === 'celebrate') { clip = name; clipT = 0; } },
    tick(sc) {
      const { dt, s } = sc;
      t += dt; reactT += dt; clipT += dt; landed.ago += dt;
      if (dt > 0) pace += ((s - last) / dt - pace) * (1 - Math.exp(-dt * 6));
      last = s;
      // Far behind the reader, everything goes a little quicker.
      const hurry = clamp((Math.abs(sc.want - s) - 0.12) / 0.8, 0, 1);

      sc.body.updateWorldMatrix(true, false);
      stepAt.set(0, STEP.high, STEP.back + 0.004); sc.body.localToWorld(stepAt);
      sc.body.getWorldQuaternion(stepTurn).multiply(half);

      /* The keyboard. Two lines, and Enter runs each of them. */
      if (phase === 'desk' && dt > 0) {
        const runs = s >= BEATS.run2 ? 2 : s >= BEATS.run1 ? 1 : 0;
        // The reaction gives way sooner when the reader is quick, so the second line is still typed, not dropped in.
        const reacting = react > 0 && reactT < clamp(((BEATS.run2 - s) / Math.max(0.01, pace)) * 0.32, 0.25, 0.95);
        const goal = s < BEATS.line1[0] ? 0 : s < BEATS.line2[0] || (reacting && s < BEATS.line2[1]) ? L1 : ALL;
        const line = goal > L1 ? BEATS.run2 : BEATS.run1;
        const inTime = runs === 2 || (runs === 1 && goal <= L1) ? 0.01 : pace > 0.004 ? (line - 0.012 - s) / pace : 9;
        typist.ready = goal > 0 && typist.shown === goal && runs < (goal > L1 ? 2 : 1) && typist.idle > 0.25;
        typist.tick(dt, TEXT, Math.max(goal, runs === 2 ? ALL : runs ? L1 : 0), Math.max(0.01, inTime));
        if (runs > pressed && typist.shown >= (runs === 2 ? ALL : L1)) { typist.enter(); pressed = runs; react = runs; reactT = 0; }
        if (runs < pressed) { pressed = runs; react = 0; }
      }
      waited = pressed === 2 ? waited + dt : 0;
      sc.desk.press(typist.down);

      /* On and off the robot. A hop that has begun is finished. */
      const reacted = !react || reactT > (hurry > 0.1 ? 0.12 : 1.0);
      if (phase === 'desk' && s >= ON && pressed === 2 && reacted) { phase = 'on'; t = 0; }
      if (phase === 'ride' && s < OFF) { phase = 'off'; t = 0; }
      const rate = 1 + 0.75 * hurry;
      if (phase === 'on' || phase === 'off') {
        t += dt * (rate - 1);
        if (t >= HOP) { const on = phase === 'on'; phase = on ? 'ride' : 'desk'; t = 0; if (!on) react = 0; }
      }

      const breath = Math.sin(sc.clock * 1.9), shape: Shape = { ...STILL, bend: 0.012 * breath, y: -0.004 + 0.0022 * breath, chin: 0.01 * Math.sin(sc.clock * 1.9 - 0.8) };
      let act: ReturnType<typeof hop>;
      let feet: [Foot, Foot];
      if (phase === 'on' || phase === 'off') {
        const on = phase === 'on', k = clamp(t / HOP, 0, 1), a = clamp((k - PUSH) / (LAND - PUSH), 0, 1);
        const from = on ? spot : stepAt, to = on ? stepAt : spot;
        root.copy(from).lerp(to, a); root.y += 4 * HIGH * a * (1 - a);
        turn.copy(on ? spotTurn : stepTurn).slerp(on ? stepTurn : spotTurn, smooth(a));
        act = hop(sc, k, on);
        const air = (LAND - PUSH) * HOP / rate, gone = k >= PUSH - 0.02;
        feet = ([0, 1] as const).map((i): Foot => ({ ...footing(gone === on ? 'step' : 'floor', i), time: air * (i ? 1.04 : 0.96), lift: i ? 0.115 : 0.085 })) as [Foot, Foot];
        if (a >= 1 && landed.ago > 0.3) { landed.ago = 0; landed.at.copy(to); landed.hard = 1; actor.nudge('stretch', -1.1); }
        if (k >= PUSH && a < 0.1 && landed.ago > 0.3) { landed.ago = 0; landed.at.copy(from); landed.hard = 0.55; }
      } else if (phase === 'ride') {
        root.copy(stepAt); turn.copy(stepTurn);
        act = onBoard(sc, shape);
        feet = [footing('step', 0), footing('step', 1)];
      } else {
        root.copy(spot); turn.copy(spotTurn);
        act = atDesk(sc, shape, sc.desk);
        feet = [footing('floor', 0), footing('floor', 1)];
      }
      if (clip) gesture(sc, act);
      const stage: Stage = { at: root, turn, feet, hands: act.hands, shape: act.shape, face: act.face, look: act.look, quick: act.quick };
      actor.tick(dt, stage);
    },
  };

  /** The small answers to the reader: a wave, a point, a think, a cheer. */
  function gesture(sc: Scene, act: ReturnType<typeof hop>): void {
    const r = clipT, end = clip === 'celebrate' ? 0.9 : clip === 'wave' ? 1.9 : 1.7;
    if (r > end || phase === 'on' || phase === 'off' || (phase === 'desk' && sc.s > 0.17)) { clip = null; return; }
    if (clip === 'wave') {
      const beat = Math.sin((r - 0.28) * 14.5) * smooth((r - 0.2) / 0.2) * smooth((end - 0.25 - r) / 0.2);
      act.look = sc.reader; act.face = LOOKS.joy;
      act.shape.tilt += 0.12; act.shape.sway -= 0.08; act.shape.x -= 0.012;
      if (r < end - 0.35) act.hands[0] = air('wave', 1, [0.300 + 0.026 * beat, 0.740, 0.090], [0.18 + 0.42 * beat, 1, 0.05], [-0.1, 0, 1], { curl: 0.06, thumb: -0.2, time: 0.3, lift: 0.02, elbow: [0.8, -1, -0.1] });
    } else if (clip === 'think') {
      act.look = sc.reader.clone().add(V(0.5, 1.6, 0)); act.face = { ...LOOKS.calm, brow: 0.5, browTilt: 0.6, wide: 0.01, mouthSide: 0.7, smile: 0.2 };
      act.shape.tilt -= 0.13; act.shape.bend += 0.03;
      if (r < end - 0.35) act.hands[0] = air('think', 1, [0.082, 0.560, 0.200], [-0.5, 0.75, -0.25], [-0.4, 0.1, -1], { curl: 0.8, index: 0.15, time: 0.34, elbow: [0.5, -1, 0.1] });
    } else if (clip === 'point') {
      act.look = r < 0.8 ? sc.body.localToWorld(V(0, 0.2, 0)) : sc.reader; act.face = LOOKS.joy; act.shape.turn += 0.2;
      if (r < end - 0.35) act.hands[0] = air('point', 1, [0.300, 0.560, 0.130], [0.85, 0.05, 0.4], [-0.2, -1, 0.1], { curl: 1, index: 0, time: 0.26, lift: 0.03 });
    }
  }
}
