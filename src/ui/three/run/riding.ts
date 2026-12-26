import * as THREE from 'three';
import type { Actor, Hold, Shape, Stand as Foot } from './actor';
import { LOOKS, type Face } from './face';
import { ramp } from './ease';
import { BAR, BEATS, PRIZE, ROCKS, STEP, rockX } from './story';
import { ARCH_X, DECK } from './land';
import type { Scene } from './nebula-acts';
import { shotAt } from './farther';

/* Nebula on the back step, from the launch bay to the arena. The story's number says which moment it is, and
   each moment then plays in real time: `since` gives the seconds since it began. Whatever a hand or a foot
   is not asked to do, it goes on holding the bar, or standing on the step. */

type Three = [number, number, number];
export type Air = (key: string, out: number, p: Three, along: Three, palm: Three, more?: Partial<Hold>) => Hold;
export interface Pose { shape: Shape; face: Face; look: THREE.Vector3; hands: [Hold, Hold]; quick: number; feet?: [Foot | null, Foot | null] }

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

/** The seconds since each moment began. A moment the reader lands in the middle of counts as long past. */
function stopwatch() {
  const began = new Map<string, number>();
  let clock = 0, fresh = true;
  return {
    fresh() { began.clear(); fresh = true; },
    tick(dt: number) { clock += dt; },
    /** Less than 0 while it is not on. */
    since(name: string, on: boolean): number {
      if (!on) { began.delete(name); return -1; }
      if (!began.has(name)) began.set(name, fresh ? clock - 99 : clock);
      return clock - began.get(name)!;
    },
    done() { fresh = false; },
  };
}

export function makeRide(actor: Actor, air: Air) {
  const watch = stopwatch();
  let passed = 0;

  /** Both hands on the bar, soft knees, weight over both feet. */
  function base(sc: Scene, shape: Shape): Pose {
    const at = (x: number, y: number, z: number) => sc.body.localToWorld(V(x, y, z));
    const dir = (x: number, y: number, z: number) => V(x, y, z).normalize().transformDirection(sc.body.matrixWorld);
    const grip = (i: 0 | 1): Hold => ({ key: 'bar', at: at(i ? 0.082 : -0.082, BAR.y, BAR.z), by: 'grip', along: dir(i ? -0.1 : 0.1, 0.12, -1), palm: dir(0, -1, -0.12), curl: 0.95, thumb: 0.8, time: 0.18, lift: 0.015, elbow: [0.9, -0.75, -0.3] });
    shape.y -= 0.034 + 0.014 * sc.moving; shape.z -= 0.022;
    shape.bend += 0.13 + 0.06 * sc.moving - sc.push * 2.2; shape.sway += sc.roll * 1.6;
    return { shape, face: sc.moving > 0.5 ? LOOKS.joy : LOOKS.keen, look: at(0, 0.42, -2.5), hands: [grip(0), grip(1)], quick: 1 };
  }

  function bay(sc: Scene, p: Pose): void {
    const { s, clock } = sc, { shape } = p;
    const at = (x: number, y: number, z: number) => sc.body.localToWorld(V(x, y, z));
    /* Counting the gates, one beat for each. */
    const x = sc.body.parent!.position.x, n = ARCH_X.filter((a) => x + 0.3 > a).length;
    if (s > 1.12 && s < 1.6 && n > passed && sc.dt > 0) { actor.nudge('chin', 1.5); actor.nudge('y', -0.16); actor.nudge('tilt', n % 2 ? 0.7 : -0.7); }
    passed = n;
    if (s < 1.17) { p.look = s > 1.05 ? sc.reader : p.look; p.face = LOOKS.joy; return; }
    if (s < 1.585) {
      const to = ARCH_X[Math.min(ARCH_X.length - 1, n)]!, beat = Math.max(0, 1 - Math.abs(x + 0.3 - to) / 0.42);
      p.look = n < ARCH_X.length ? at(0.1, 1.15, -(to - x) - 0.1) : at(0, 0.7, -2);
      p.face = n > 0 ? LOOKS.joy : LOOKS.keen;
      shape.turn += 0.1; shape.sway -= 0.05;
      if (sc.moving > 0.12 && n < ARCH_X.length) p.hands[0] = air('count', 1, [0.268, 0.690 - 0.09 * beat, 0.110 + 0.11 * beat], [0.12, 1 - 0.75 * beat, 0.1 + 0.9 * beat], [-0.5, -0.4 * beat, 0.8 - 0.6 * beat], { curl: 1, index: 0, thumb: 0.8, time: 0.26, lift: 0.02, elbow: [0.9, -0.8, 0] });
      return;
    }
    if (s < 1.742) {
      /* The robot spins on the spot and the step swings round. Nebula leans the wrong way and a foot flies up. */
      const go = ramp(s, 1.6, 1.632) * (1 - ramp(s, 1.695, 1.72)), after = watch.since('spun', s > 1.7);
      shape.x += -0.07 * go; shape.sway += 0.42 * go; shape.tip += 0.2 * go; shape.y -= 0.035 * go; shape.tilt += -0.2 * go;
      p.face = go > 0.25 ? LOOKS.oops : after >= 0 && after < 0.9 ? LOOKS.calm : LOOKS.keen;
      p.look = go > 0.25 ? at(0.7, 0.2, -0.5) : at(0, 0.6, -2.2);
      p.quick = 1.4;
      if (go > 0.35) p.feet = [{ key: 'kick', at: at(-0.158, STEP.high + 0.075, STEP.back + 0.055), turn: sc.body.getWorldQuaternion(new THREE.Quaternion()).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.35, Math.PI - 0.5, 0.5, 'YXZ'))), time: 0.17, lift: 0.01 }, null];
      return;
    }
    /* The robot has stopped, as its last two lines say. One hand up: wait for it. Then the door. */
    const now = watch.since('door', s > BEATS.green[0]), proud = now > 0.42 && now < 1.7;
    if (now < 0) {
      const wait = watch.since('wait', true);
      p.face = { ...LOOKS.keen, brow: 0.5, wide: 0.010, smile: 0.1 };
      p.look = wait < 0.5 || Math.sin(clock * 0.8) < 0.5 ? at(0, 0.75, -3) : sc.reader;
      shape.bend -= 0.05; shape.turn += 0.05;
      p.hands[1] = air('wait', -1, [0.262, 0.545, 0.215], [-0.1, 1, 0.1], [-0.05, 0, 1], { curl: 0.05, thumb: -0.1, time: 0.24, lift: 0.02, elbow: [0.9, -0.9, 0] });
    } else if (s < 1.985) {
      p.face = now < 0.3 ? LOOKS.brave : proud ? LOOKS.proud : LOOKS.wow;
      p.look = proud ? sc.reader : at(0, 0.7, -3);
      if (now < 0.95) p.hands[1] = air('open', -1, [0.255, 0.585, 0.230], [-0.02, 0.14, 1], [-0.4, -1, 0], { curl: 1, index: 0, thumb: 0.8, time: 0.13, lift: 0.01, elbow: [0.9, -0.8, 0] });
      if (now < 0.25) { shape.bend += 0.14; shape.turn -= 0.12; } else if (proud) { shape.bend -= 0.10; shape.tilt += 0.10; shape.y += 0.018; }
      p.quick = now < 0.3 ? 2 : 1;
    } else p.face = LOOKS.wow;
  }

  function crater(sc: Scene, p: Pose): void {
    const { s, clock } = sc, { shape } = p;
    const at = (x: number, y: number, z: number) => sc.body.localToWorld(V(x, y, z));
    const edge = watch.since('edge', s > 2.52), rise = watch.since('rise', s > BEATS.rise[0] + 0.03);
    if (edge < 0) {
      /* Out of the door: a look back at us, then leaning out to one side and the other to see what is coming. */
      const out = watch.since('out', s > 2.12);
      if (out >= 0 && out < 0.9) { p.look = sc.reader; p.face = LOOKS.joy; return; }
      const side = clock % 4.3 < 2.6 ? 1 : -1, near = ramp(s, 2.36, 2.5);
      shape.x += 0.036 * side; shape.sway -= 0.17 * side; shape.tilt -= 0.09 * side; shape.bend += 0.05 + 0.05 * near; shape.y -= 0.015 * near;
      p.look = at(-0.22 * side, 0.02 - 0.05 * near, -1.7 + 0.6 * near);
      p.face = near > 0.5 ? { ...LOOKS.brave, brow: 0.2, pupil: 0.9 } : LOOKS.busy;
      return;
    }
    if (rise < 0 || (edge < 1.1 && s < 2.9)) {
      /* The code stops the robot, and the rider is a little late to stop. Then: how far down is that? */
      p.quick = 1.5;
      if (edge < 0.34) { shape.bend += 0.62; shape.z += 0.05; shape.y -= 0.03; shape.chin += 0.12; p.face = LOOKS.wow; p.look = at(0, 0, -1); }
      else if (edge < 1.55) {
        const k = ramp(edge, 0.34, 0.7);
        shape.bend += 0.3 - 0.36 * k + 0.2 * ramp(edge, 0.8, 1.1); shape.x -= 0.062 * k; shape.sway += 0.4 * k; shape.tilt += 0.2 * k; shape.y -= 0.03; shape.chin += 0.06 * k;
        p.face = LOOKS.oops; p.look = at(0.35, -0.9, -1.0); p.quick = 1.1;
      } else if (edge < 2.15) { shape.y -= 0.05; shape.bend += 0.1; shape.stretch -= 0.05; p.face = { ...LOOKS.calm, up: 0.95, low: 0.1, smile: 0.4 }; p.look = at(0, 0.3, -1.4); }
      else if (edge < 3.5) {
        // Good robot: two pats on the handle.
        const pat = Math.max(0, Math.sin((edge - 2.3) * 9)) * ramp(edge, 2.3, 2.4) * (1 - ramp(edge, 2.98, 3.05));
        p.look = edge < 2.95 ? at(0, 0.3, 0.05) : sc.reader; p.face = edge < 2.95 ? LOOKS.joy : LOOKS.proud; shape.tilt += 0.08;
        const h = p.hands[1]; h.at.y += 0.085 * pat; if (edge > 2.25 && edge < 3.05) { h.curl = 0.25; h.thumb = 0.1; }
      } else { p.face = LOOKS.keen; p.look = Math.sin(clock * 0.7) > 0.2 ? sc.reader : at(0.2, -0.4, -1.6); }
      return;
    }
    /* Something big comes up out of the crater. */
    shape.bend -= 0.14 * Math.min(1, rise * 3); shape.chin -= 0.04;
    p.look = at(0, 0.2 + 0.5 * ramp(s, BEATS.rise[0], BEATS.rise[1]), -3.6); p.face = rise < 1.8 ? LOOKS.wow : LOOKS.joy;
    if (s > 2.9 && rise > 1.2 && rise < 2.4) p.look = sc.reader;
  }

  function yard(sc: Scene, p: Pose): void {
    const { s, clock } = sc, { shape } = p, me = sc.body.parent!.position;
    const at = (x: number, y: number, z: number) => sc.body.localToWorld(V(x, y, z));
    const rock = (i: 0 | 1) => V(rockX(i, s), 0.62, ROCKS[i].z);
    const late = watch.since('late', s > 3.398 && s < 3.53), ready = watch.since('ready', s > 3.578 && s < 3.72), prize = watch.since('prize', s > BEATS.pick);
    if (s < 3.33) {
      /* The bridge has gaps in it. Small, careful, and looking down one side and then the other. */
      const over = ramp(s, 3.13, 3.17) * (1 - ramp(s, 3.27, 3.31)), side = clock % 3.1 < 1.9 ? 1 : -1;
      shape.y -= 0.03 * over; shape.bend += 0.12 * over; shape.sway -= 0.1 * side * over; shape.chin += 0.05 * over;
      p.look = over > 0.4 ? at(0.5 * side, -0.8, -0.7) : s < 3.15 ? at(0, 0, -1.6) : at(0, 0.8, -3);
      p.face = over > 0.4 ? { ...LOOKS.brave, brow: 0.6, pupil: 0.9 } : s < 3.15 ? LOOKS.wow : LOOKS.joy;
      return;
    }
    if (s < 3.545) {
      if (late < 0) {
        /* A rock. A big one. Nebula watches it go by, and forgets to do anything about it. */
        p.look = s < 3.398 ? rock(0) : at(0, 0.5, -2); p.face = s < 3.398 ? LOOKS.wow : LOOKS.keen;
        shape.bend -= 0.13; shape.y += 0.014; shape.chin -= 0.05;
      } else if (late < 0.8) {
        p.quick = 2.2; p.face = LOOKS.oops; p.look = at(0, 0.1, -1);
        shape.y -= 0.125; shape.z -= 0.045; shape.bend += 0.52; shape.stretch -= 0.06;
      } else if (late < 1.15) { p.quick = 1.2; shape.y -= 0.06; shape.bend += 0.2; p.look = rock(0); p.face = { ...LOOKS.oops, brow: 0.9 }; }
      else if (late < 2.5) {
        /* Phew. A hand to the cheek. */
        p.hands[1] = air('phew', -1, [0.176, 0.700, 0.135], [-0.25, 0.95, 0.1], [-0.92, 0, -0.35], { curl: 0.2, thumb: 0.1, time: 0.24, lift: 0.02, elbow: [0.9, -0.7, 0] });
        shape.tilt -= 0.13; shape.bend -= 0.04; p.look = late < 1.9 ? at(0.3, 1.2, -0.9) : sc.reader; p.face = late < 1.9 ? LOOKS.busy : LOOKS.joy;
      } else { p.face = LOOKS.keen; p.look = at(0, 0.5, -2.4); }
      return;
    }
    if (s < 3.7) {
      /* The next one. This time Nebula is ready, and is down before it comes. */
      const under = ready >= 0 && (s < 3.652 || ready < 0.6);
      if (under) { p.quick = 1.9; p.face = LOOKS.brave; p.look = rock(1); shape.y -= 0.12; shape.z -= 0.04; shape.bend += 0.46; shape.turn += 0.1; }
      else if (ready < 0) { p.face = LOOKS.keen; p.look = rock(1); shape.bend += 0.1; shape.y -= 0.03; }
      else { p.face = LOOKS.proud; p.look = sc.reader; shape.bend -= 0.12; shape.y += 0.022; shape.chin -= 0.06; shape.tilt += 0.08; }
      return;
    }
    if (prize < 0) {
      shape.bend += 0.06; p.look = V(PRIZE.x, 0.3, PRIZE.z); p.face = s < 3.72 ? LOOKS.proud : LOOKS.wow; if (s < 3.72) p.look = sc.reader;
      return;
    }
    if (s < BEATS.door[0]) {
      /* The glowing ball rolls in. Over the handle for a better look at it. */
      const lean = Math.min(1, prize * 2.4);
      shape.bend += 0.27 * lean; shape.y -= 0.022 * lean; shape.chin += 0.09 * lean; shape.x -= 0.02 * lean; shape.tilt += 0.09 * Math.sin(Math.min(prize, 3) * 1.4);
      p.look = prize > 1.7 && prize < 2.7 ? sc.reader : at(0, 0.24, -0.02); p.face = prize < 0.8 ? LOOKS.wow : LOOKS.joy; p.quick = 1.1;
      return;
    }
    p.look = at(0, 1.1, me.z > DECK.far + 1 ? -3 : -4); p.face = LOOKS.wow; shape.bend -= 0.06;
  }

  function control(sc: Scene, p: Pose): void {
    const { s, clock } = sc, { shape } = p;
    const hip = () => air('hip', -1, [0.168, 0.402, 0.018], [-0.62, -0.62, 0.42], [-0.55, 0.1, -0.7], { curl: 0.75, time: 0.3, lift: 0.02, elbow: [1, 0.1, -0.55] });
    const at = (x: number, y: number, z: number) => sc.body.localToWorld(V(x, y, z));
    /** Over the shoulder to the reader: hips a little, chest more, the head does the rest. The far hand keeps the bar. */
    const over = (much = 1) => { shape.twist -= 0.14 * much; shape.turn -= 0.44 * much; shape.sway += 0.05 * much; shape.tilt += 0.08 * much; p.look = sc.reader; };
    // Stands a little open to the side the camera is on.
    shape.turn -= 0.2; shape.twist -= 0.1;
    const card = at(0.36, 0.52, 0.06), poke = watch.since('poke', s > 4.44), run = watch.since('run', s > BEATS.start + 0.004), open = watch.since('sink', s > BEATS.open[0] - 0.01);
    if (open >= 0) {
      /* The walls go down, and there is an arena outside. Hands tight, and look all the way round. */
      p.face = LOOKS.wow; shape.bend -= 0.1; shape.y -= 0.02 * Math.max(0, 1 - open);
      p.look = open < 1 ? at(1.6, 1.0, -0.9) : open < 1.9 ? at(-0.6, 1.1, -2) : at(0, 1.5, -2.5);
      return;
    }
    if (run >= 0) {
      /* Three short lines, and everything starts at once. A jump, and then pride. */
      if (run < 0.3) { p.quick = 2.4; shape.y += 0.03; shape.z -= 0.045; shape.bend -= 0.4; shape.stretch += 0.07; p.face = LOOKS.wow; p.look = at(0.9, 0.6, -1.8); }
      else if (run < 0.75) { p.quick = 1.5; shape.y -= 0.05; shape.bend += 0.12; p.face = LOOKS.wow; p.look = at(1.2, 0.5, -1.6); }
      else if (run < 2.3) { p.face = LOOKS.joy; p.look = run < 1.5 ? at(0.3, 0.6, -2.3) : at(1.4, 0.8, -1.7); shape.y -= 0.012 * Math.max(0, Math.sin(run * 8)); }
      else if (run < 4.4 || (run > 98 && run < 103)) { shape.bend -= 0.1; shape.tilt += 0.1; shape.y += 0.012; over(); p.face = LOOKS.proud; p.hands[1] = hip(); }
      else { p.face = LOOKS.joy; const n = Math.floor(clock / 1.7) % 4; p.look = at([1.3, -0.2, 0.9, 0][n]!, 0.7, -2); if (n === 3) over(); }
      return;
    }
    if (poke >= 0 && (poke < 0.5 || s < 4.6)) {
      const push = poke < 0.42;
      if (push) { p.quick = 2.2; shape.turn -= 0.2; shape.sway -= 0.1; shape.bend += 0.1; p.face = LOOKS.brave; p.look = card; p.hands[1] = air('poke', -1, [0.275, 0.665, 0.235], [0.42, 0.05, 1], [-0.2, -1, 0], { curl: 1, index: 0, thumb: 0.8, time: 0.11, lift: 0, elbow: [0.9, -0.7, 0] }); }
      else if (poke < 0.85) { p.face = LOOKS.wow; p.look = at(0.1, 1.3, -2.0); }
      else { shape.bend -= 0.09; shape.tilt += 0.09; p.face = poke < 3 ? LOOKS.proud : LOOKS.keen; if (poke < 3) { over(); p.hands[1] = hip(); } else p.look = at(0, 1.4, -2.2); }
      return;
    }
    if (s > 4.33) {
      /* One line is still loose, right here. Finger out, and a check with us first. */
      const seen = watch.since('stray', true);
      const ask = seen > 0.9 && seen % 4.2 < 2.2;
      p.look = card; if (ask) over();
      p.face = seen < 0.5 ? LOOKS.wow : { ...LOOKS.keen, brow: 0.7 };
      shape.turn -= 0.14; shape.tilt += 0.08; shape.bend += 0.04;
      if (seen > 0.45) p.hands[1] = air('aim', -1, [0.245, 0.655, 0.165], [0.4, 0.15, 1], [-0.2, -1, 0], { curl: 1, index: 0, thumb: 0.8, time: 0.26, lift: 0.02, elbow: [0.9, -0.8, 0] });
      return;
    }
    if (s > BEATS.sort[0] - 0.02) { const n = Math.floor(clock / 0.9) % 3; p.look = at([0.1, 1.4, 0.7][n]!, 1.2, -2); p.face = n === 1 ? LOOKS.wow : LOOKS.joy; return; }
    /* What a muddle. */
    const looked = watch.since('muddle', s > 4.1), n = Math.floor(clock / 1.1) % 3;
    if (looked > 0.9 && looked < 2.4) over(); else p.look = at([1.3, 0.1, 0.8][n]!, [1.5, 1.1, 1.8][n]!, -1.7);
    p.face = looked < 0 ? LOOKS.wow : { ...LOOKS.oops, open: 0.05, smile: -0.35, mouthSide: 0.4 }; shape.tilt += looked > 0 ? 0.13 : 0;
  }

  const ball = V(), landed = BEATS.shots.map((from) => from + BEATS.flight);
  function arena(sc: Scene, p: Pose): void {
    const { s, clock } = sc, { shape } = p;
    const at = (x: number, y: number, z: number) => sc.body.localToWorld(V(x, y, z));
    const facing = (pitch: number, yaw: number, roll: number) => sc.body.getWorldQuaternion(new THREE.Quaternion()).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, Math.PI + yaw, roll, 'YXZ')));
    const over = (much = 1) => { shape.twist -= 0.14 * much; shape.turn -= 0.44 * much; shape.sway += 0.05 * much; shape.tilt += 0.08 * much; p.look = sc.reader; };
    const fist = (out: 1 | -1, y: number, z: number): Hold => air('hope', out, [0.105, y, z], [-0.35, 0.9, 0.1], [-0.9, -0.2, 0], { curl: 0.95, time: 0.2, lift: 0.01, elbow: [0.9, -0.8, 0] });
    shape.turn -= 0.2; shape.twist -= 0.1;
    const press = watch.since('press', s > 5.218), hush = watch.since('hush', s > landed[3]! - 0.02), tip = watch.since('tip', s > BEATS.tip + 0.045);
    if (press < 0) {
      /* A whole crowd. For us? */
      const seen = watch.since('crowd', true);
      p.face = seen < 1 ? LOOKS.wow : LOOKS.joy; p.look = seen < 0.8 ? at(1.7, 1.4, -1.2) : seen < 1.5 ? at(-0.4, 1.6, -2) : at(0.5, 1.5, -1.4);
      if (seen > 1.5 && seen < 3.2) over();
      return;
    }
    if (tip < 0) {
      if (press < 0.42 && hush < 0) {
        /* The button: a hand up, and down flat on the handle. */
        const up = press < 0.17;
        p.quick = 2; p.face = LOOKS.brave; p.look = at(0, BAR.y, BAR.z);
        if (up) p.hands[1] = air('ready', -1, [0.215, 0.700, 0.150], [-0.1, 0.8, 0.6], [0, -0.7, 0.7], { curl: 0.1, time: 0.13, lift: 0, elbow: [0.9, -0.5, 0] });
        else { p.hands[1].curl = 0.15; p.hands[1].thumb = 0; p.hands[1].time = 0.08; shape.bend += 0.2; shape.y -= 0.035; }
        return;
      }
      /* The head goes with whichever ball is in the air. */
      const i = Math.max(0, BEATS.shots.filter((from) => s >= from).length - 1);
      shotAt(i, s, ball); p.look = ball.clone();
      if (passed !== 100 + i && sc.dt > 0) { actor.nudge('bend', -2.4); actor.nudge('tilt', i % 2 ? 0.6 : -0.6); }
      passed = 100 + i;
      if (hush < 0) { shape.bend -= 0.07; p.face = LOOKS.wow; return; }
      /* The last one is in. Will it tip? No breath, fists under the chin, not a move. */
      shape.y += 0.012; shape.bend += 0.1; shape.stretch += 0.03; shape.chin -= 0.05;
      p.face = { ...LOOKS.wow, open: 0.12, smile: -0.1 }; if (hush > 0.55) { over(); shape.tilt -= 0.05; p.face = { ...LOOKS.oops, open: 0.1, smile: -0.35 }; }
      p.hands[1] = fist(-1, 0.560, 0.200); if (hush > 0.12) p.hands[0] = fist(1, 0.540, 0.205);
      return;
    }
    if (tip < 0.16) { p.quick = 2.4; shape.y -= 0.1; shape.bend += 0.25; shape.stretch -= 0.07; p.face = LOOKS.wow; p.look = at(0, 1.35, -1); p.hands = [fist(1, 0.470, 0.190), fist(-1, 0.480, 0.185)]; return; }
    if (tip < 0.62) {
      /* Both feet leave the step. */
      const k = Math.min(1, (tip - 0.16) / 0.4), high = 0.12 * 4 * k * (1 - k);
      p.quick = 2.6; shape.y += 0.03 + high / 0.6; shape.bend -= 0.14; shape.stretch += 0.08; p.face = LOOKS.joy; over(0.8);
      const foot = (i: 0 | 1): Foot => ({ key: 'hop', at: at((i ? 1 : -1) * (0.0624 + 0.03 * (high / 0.12)), STEP.high + high * (i ? 1 : 0.82), STEP.back + (i ? 0.02 : 0.035) * (high / 0.12)), turn: facing(0.5 * (high / 0.12), i ? -0.35 : 0.3, 0), time: 0.05, lift: 0 });
      p.feet = [foot(0), foot(1)];
      p.hands = [air('hooray', 1, [0.250, 0.760 + high / 0.6, 0.060], [0.35, 0.95, 0.1], [-0.3, 0, 1], { curl: 0.12, time: 0.13, lift: 0 }), air('hooray', -1, [0.230, 0.730 + high / 0.6, 0.190], [0.45, 0.85, 0.3], [-0.3, 0, 1], { curl: 0.95, time: 0.16, lift: 0 })];
      return;
    }
    if (tip < 1.65) {
      /* Comes down half off the step. One foot in the air, one arm round and round, one hand just in time. */
      const k = tip - 0.62, round = k * 13, wob = Math.exp(-k * 2.4) * Math.sin(k * 14);
      p.quick = 1.8; p.face = LOOKS.oops; shape.turn -= 0.32; shape.twist -= 0.1; p.look = at(1.0, 0.42, 0.75);
      shape.z -= 0.05; shape.y -= 0.05 + 0.07 * Math.max(0, 1 - k / 0.2); shape.bend += -0.3 + 0.24 * wob; shape.sway += 0.22 + 0.1 * wob; shape.tip += 0.14; shape.tilt -= 0.12;
      p.feet = [{ key: 'slip', at: at(-0.125, STEP.high + 0.05 + 0.02 * wob, STEP.back + 0.115), turn: facing(0.55, 0.45, 0.25), time: 0.12, lift: 0.01 }, null];
      p.hands[1] = air('whirl', -1, [0.285, 0.600 + 0.10 * Math.sin(round), 0.02 + 0.12 * Math.cos(round)], [0.8, 0.4 + 0.4 * Math.sin(round), 0.3 * Math.cos(round)], [-0.2, -0.6, 0.7], { curl: 0.1, time: 0.12, lift: 0, elbow: [1, -0.3, 0] });
      if (k < 0.09) p.hands[0] = air('hooray', 1, [0.250, 0.690, 0.100], [0.35, 0.95, 0.1], [-0.3, 0, 1], { curl: 0.2, time: 0.13, lift: 0 }); else p.hands[0].time = 0.12;
      return;
    }
    if (tip < 2.3) { p.quick = 1.4; shape.y -= 0.03; p.face = { ...LOOKS.oops, open: 0.05, smile: 0.5, blush: 1 }; over(0.9); return; }
    if (tip < 4.8) {
      /* Did you see that? We did that. */
      const swing = Math.sin((tip - 2.3) * 10);
      over(); p.face = LOOKS.joy; shape.sway += 0.03 * swing;
      p.hands[1] = air('wave', -1, [0.165, 0.705, 0.235 + 0.035 * swing], [0, 0.95, 0.12 + 0.42 * swing], [0.8, 0, -0.6], { curl: 0.05, thumb: -0.1, time: 0.2, lift: 0.02, elbow: [0.9, -0.8, 0] });
      return;
    }
    /* Proud, and a small bounce now and then. */
    const beat = clock % 7, hop = beat > 5.4 ? Math.max(0, Math.sin((beat - 5.4) * 7)) : 0;
    shape.y -= 0.035 * hop; shape.bend -= 0.06; p.hands[1] = air('hip', -1, [0.168, 0.402, 0.018], [-0.62, -0.62, 0.42], [-0.55, 0.1, -0.7], { curl: 0.75, time: 0.34, lift: 0.02, elbow: [1, 0.1, -0.55] });
    if (beat < 5.3) { over(); p.face = LOOKS.proud; } else { p.face = LOOKS.joy; p.look = at(0.6, 1.4, -1.2); }
  }

  return {
    fresh() { watch.fresh(); passed = 0; },
    pose(sc: Scene, shape: Shape): Pose {
      watch.tick(sc.dt);
      const p = base(sc, shape);
      if (sc.s > 1.02 && sc.s < 2.03) bay(sc, p);
      if (sc.s >= 2.03 && sc.s < 3.09) crater(sc, p);
      if (sc.s >= 3.09 && sc.s < 4.06) yard(sc, p);
      if (sc.s >= 4.06 && sc.s < 5.08) control(sc, p);
      if (sc.s >= 5.08) arena(sc, p);
      watch.done();
      return p;
    },
  };
}
