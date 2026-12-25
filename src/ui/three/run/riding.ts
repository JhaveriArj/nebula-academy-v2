import * as THREE from 'three';
import type { Actor, Hold, Shape, Stand as Foot } from './actor';
import { LOOKS, type Face } from './face';
import { ramp } from './ease';
import { BAR, BEATS, STEP } from './story';
import { ARCH_X } from './land';
import type { Scene } from './nebula-acts';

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

  return {
    fresh() { watch.fresh(); passed = 0; },
    pose(sc: Scene, shape: Shape): Pose {
      watch.tick(sc.dt);
      const p = base(sc, shape);
      if (sc.s > 1.02 && sc.s < 2.03) bay(sc, p);
      watch.done();
      return p;
    },
  };
}
