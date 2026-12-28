import type RAPIER from '@dimforge/rapier3d-compat';
import type { Alliance, Side } from '../biobuzz';

/* A HIVE that tips because of what is in it. It is one heavy piece on a pin, with its weight a little above
   the pin, so it leans on one end stop until the balls in the raised CELL pull it over.

   This file is adapted from hive.ts and config.ts in https://github.com/caryden/ftc-biobuzz-sim
   Copyright (c) 2026 Carl Ryden and the students and mentors of NCSSM FTC teams 5064, 8569, and 22377
   MIT license. The full text is in public/licenses.txt.

   Their sources: sizes from the official field drawings, ball weights from AndyMark's product pages
   (am-5851 and am-5852), and a tipping point set so that every row of section 12.3 of the Event Field
   Setup Guide comes out right. tests/arena.test.ts checks all six rows, each
   with several slightly different throws. We moved the weight 2 mm up and made the damper stronger, so
   that no throw changes a row. Pin friction and the
   end-stop damper are their estimates. */

export type R = typeof RAPIER;
export type V3 = { x: number; y: number; z: number };

export const HIVE = {
  pivotY: 1.11655, pivotX: { red: -0.3237, blue: 0.3241 }, tilt: Math.PI / 6,
  back: 0.2396, mouth: 0.545, halfWidth: 0.2565, floorY: -0.036, sideTop: 0.1605, peak: 0.3224, wall: 0.012,
  foot: { x: 0.603, halfX: 0.025, halfZ: 0.495, height: 0.055 },
  leg: { from: { x: 0.598, y: 0.03, z: 0.46 }, to: { x: 0.325, y: 1.05, z: 0 }, size: 0.0254 },
} as const;
const DYN = { mass: 1.4, inertia: 0.16, comHeight: 0.065, friction: 0.012, damperZone: 0.14, damper: 1.5 };

export const GROUP = { fixed: 1, ball: 4, robot: 8, hive: 16 };
export const groups = (member: number, filter: number): number => (member << 16) | filter;

export class Hive {
  readonly body: RAPIER.RigidBody;
  tips = 0;
  phi: number;
  omega = 0;
  private stable: 1 | -1;

  constructor(rapier: R, world: RAPIER.World, readonly who: Alliance, up: Side) {
    // Positive leans the far end up.
    this.stable = up === 'far' ? 1 : -1;
    this.phi = this.stable * HIVE.tilt;
    const x = HIVE.pivotX[who];
    this.body = world.createRigidBody(rapier.RigidBodyDesc.dynamic().setTranslation(x, HIVE.pivotY, 0)
      .setRotation({ x: Math.sin(this.phi / 2), y: 0, z: 0, w: Math.cos(this.phi / 2) }).setCanSleep(false)
      .setAdditionalMassProperties(DYN.mass, { x: 0, y: DYN.comHeight, z: 0 }, { x: DYN.inertia, y: DYN.inertia, z: DYN.inertia }, { x: 0, y: 0, z: 0, w: 1 }));
    const pin = world.createRigidBody(rapier.RigidBodyDesc.fixed().setTranslation(x, HIVE.pivotY, 0));
    const zero = { x: 0, y: 0, z: 0 };
    const joint = world.createImpulseJoint(rapier.JointData.revolute(zero, zero, { x: 1, y: 0, z: 0 }), pin, this.body, true) as RAPIER.RevoluteImpulseJoint;
    joint.setLimits(-HIVE.tilt, HIVE.tilt);

    const add = (hx: number, hy: number, hz: number, px: number, py: number, pz: number, turn = 0) => {
      world.createCollider(rapier.ColliderDesc.cuboid(hx, hy, hz).setTranslation(px, py, pz).setDensity(0).setFriction(0.5).setRestitution(0.25)
        .setRotation({ x: 0, y: 0, z: Math.sin(turn / 2), w: Math.cos(turn / 2) }).setCollisionGroups(groups(GROUP.hive, GROUP.ball)), this.body);
    };
    const t = HIVE.wall / 2, hw = HIVE.halfWidth, deep = (HIVE.mouth - HIVE.back) / 2;
    const rise = HIVE.peak - HIVE.sideTop;
    for (const s of [-1, 1]) {
      const z = s * (HIVE.back + deep);
      add(hw, t, deep, 0, HIVE.floorY - t, z);
      add(hw, (HIVE.peak - HIVE.floorY) / 2, t, 0, (HIVE.peak + HIVE.floorY) / 2, s * (HIVE.back - t));
      for (const sx of [-1, 1]) {
        add(t, (HIVE.sideTop - HIVE.floorY) / 2, deep, sx * (hw + t), (HIVE.sideTop + HIVE.floorY) / 2, z);
        add(Math.hypot(hw, rise) / 2, t, deep, (sx * hw) / 2, (HIVE.peak + HIVE.sideTop) / 2 + t, z, -sx * Math.atan2(rise, hw));
      }
    }
  }

  get raised(): Side { return this.stable > 0 ? 'far' : 'audience'; }
  /** Which way along z the raised end points. */
  get way(): 1 | -1 { return this.stable > 0 ? -1 : 1; }
  /** It can balance part of the way over. Then it is waiting for another ball and is not on the move. */
  get moving(): boolean { return Math.abs(this.omega) > 0.15 || (Math.abs(this.phi) < HIVE.tilt - 0.06 && this.rest < 100); }
  /** Steps in a row it has hardly turned. */
  private rest = 0;

  before(): void {
    const w = this.omega;
    let torque = Math.abs(w) > 1e-3 ? -Math.sign(w) * DYN.friction : 0;
    if (Math.sign(w) === Math.sign(this.phi) && HIVE.tilt - Math.abs(this.phi) < DYN.damperZone) torque -= DYN.damper * w;
    this.body.resetTorques(true);
    this.body.addTorque({ x: torque, y: 0, z: 0 }, true);
  }

  /** Shows what another computer worked out, in an online match. Nothing here is simulated then. */
  told(phi: number, far: boolean, tips: number, moving: boolean): void { this.phi = phi; this.stable = far ? 1 : -1; this.tips = tips; this.omega = moving ? 1 : 0; this.rest = 100; }

  /** Reads the new angle. True when it has just settled on its other side. */
  after(): boolean {
    const q = this.body.rotation();
    this.phi = 2 * Math.atan2(q.x, q.w);
    this.omega = this.body.angvel().x;
    this.rest = Math.abs(this.omega) < 0.05 ? this.rest + 1 : 0;
    if (Math.abs(this.phi) < HIVE.tilt - 0.05 || Math.sign(this.phi) === this.stable || Math.abs(this.omega) > 0.5) return false;
    this.stable = this.phi > 0 ? 1 : -1;
    this.tips++;
    return true;
  }

  /** Seen from the raised CELL: across, up from the pin's line, and out toward the opening. */
  local(p: V3): V3 {
    const c = Math.cos(this.phi), s = Math.sin(this.phi);
    const y = p.y - HIVE.pivotY, z = p.z;
    return { x: p.x - HIVE.pivotX[this.who], y: y * c + z * s, z: this.way * (-y * s + z * c) };
  }

  holds(p: V3, radius: number): boolean {
    const l = this.local(p);
    return Math.abs(l.x) < HIVE.halfWidth && l.y > HIVE.floorY && l.y < HIVE.peak && l.z > HIVE.back && l.z < HIVE.mouth + radius;
  }

  /** Where the path from a to b goes through the plane of the opening, going in. */
  crosses(a: V3, b: V3): V3 | null {
    const p = this.local(a), q = this.local(b);
    if (!(p.z > HIVE.mouth && q.z <= HIVE.mouth)) return null;
    const k = (p.z - HIVE.mouth) / (p.z - q.z);
    return { x: p.x + (q.x - p.x) * k, y: p.y + (q.y - p.y) * k, z: HIVE.mouth };
  }

  /** Whether a ball crossing the opening there fits through it. The opening has a pointed roof. */
  fits(at: V3, radius: number): boolean {
    const roof = HIVE.peak - (Math.abs(at.x) / HIVE.halfWidth) * (HIVE.peak - HIVE.sideTop);
    return Math.abs(at.x) < HIVE.halfWidth - radius && at.y > HIVE.floorY + radius && at.y < roof - radius;
  }

  /** The middle of the opening. */
  middle(): V3 {
    const c = Math.cos(this.phi), s = Math.sin(this.phi);
    const y = (HIVE.floorY + HIVE.peak) / 2 - 0.03, z = this.way * HIVE.mouth;
    return { x: HIVE.pivotX[this.who], y: HIVE.pivotY + y * c - z * s, z: y * s + z * c };
  }
}
