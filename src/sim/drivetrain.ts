/* Four mecanum or tank wheels with real weight, for free driving. Lessons do not use this: they need the
   round numbers in simulation.ts, and the same answer every time.

   Where the numbers come from:
   - Motor: goBILDA 5203 series, 19.2:1. 312 rpm with no load, 24.3 kg.cm stall torque, 9.2 A stall
     current, all at 12 V. https://www.gobilda.com/5203-series-yellow-jacket-planetary-gear-motor-19-2-1-ratio-24mm-length-8mm-rex-shaft-312-rpm-3-3-5v-encoder/
   - Wheel: 96 mm mecanum. https://www.gobilda.com/96mm-mecanum-wheel-set-70a-durometer-bearing-supported-rollers/
   - Battery: 12 V, 3000 mAh. https://www.revrobotics.com/rev-31-1302
   - Sideways is slower because the rollers rub and slip more. No maker publishes how much.
     https://gm0.org/en/latest/docs/common-mechanisms/drivetrains/holonomic.html
   The rest are round guesses, marked "guess". None of them comes from a team's robot. */

const G = 9.81;
const STALL_A = 9.2;
export interface DriveSpec { freeRpm: number; stallNm: number; wheelR: number; massKg: number; /** Rubber wheels that do not slide sideways. */ tank?: boolean }
const PRACTICE: DriveSpec = { freeRpm: 312, stallNm: 24.3 * 0.0980665, wheelR: 0.048, massKg: 12 }; // The weight is a guess.
/* The quicker robot in the arena. Same motor family, 13.7:1: 435 rpm and 18.7 kg.cm.
   https://www.gobilda.com/5203-series-yellow-jacket-planetary-gear-motor-13-7-1-ratio-24mm-length-8mm-rex-shaft-435-rpm-3-3-5v-encoder/
   The 104 mm wheel and the weight are guesses. */
export const ARENA_DRIVE: DriveSpec = { freeRpm: 435, stallNm: 18.7 * 0.0980665, wheelR: 0.052, massKg: 13 };
/** Encoder ticks for one turn of that wheel's motor. */
export const ARENA_TICKS_PER_REV = 384.5;
/** Rim speed of an unloaded wheel at 12 V, m/s. */
export const freeRim = (s: DriveSpec): number => ((s.freeRpm * 2 * Math.PI) / 60) * s.wheelR;
export const FREE_RIM = freeRim(PRACTICE);
/** An even 18 in square turning about its middle, kg m^2. */
export const spinInertia = (massKg: number): number => (massKg * 2 * 0.4572 ** 2) / 12;
const REACH = 0.34; // guess: half the wheelbase plus half the track, m
const GRIP = 0.8; // guess: rubber rollers on foam
const TANK_GRIP = 0.95; // guess: a rubber tread on foam tiles
const TANK_HALF_TRACK = 0.19, TANK_HALF_BASE = 0.12; // guess: half the space between its wheels, across and along, m
const RIM_MASS = 0.35; // guess: how hard one wheel, gearbox and motor are to spin up, kg at the rim
const RUB_NM = 0.1; // guess: gearbox drag at each wheel
const ROLL_DRAG = 0.03; // guess: part of the weight
const SIDE_DRAG = 0.2; // guess: extra drag from the rollers when sliding sideways, part of the weight
const SIDE_DRAG_BACK = 0.03; // guess: the drag is not dead centre, so a slide slowly turns the robot, m
const FULL_V = 12.8; // guess: a charged battery at rest
const BATTERY_OHM = 0.13; // guess: battery, switch and wires
/** Slip speed at which a roller has nearly run out of grip, m/s. */
const SLIP_SOFT = 0.08;
const SUB_S = 0.001;

/** Front left, front right, back left, back right: what sliding right and turning left ask of each. */
const SIDE = [1, -1, -1, 1] as const;
const TURN = [-1, 1, -1, 1] as const;

export interface WheelAsk {
  /** Forward is a plus, whichever way the motor is bolted on. */
  power: number;
  /** FLOAT at zero power: the motor lets go instead of braking. */
  coast: boolean;
  /** Encoder mode: the hub adds power to hold the speed. */
  steady: boolean;
}

export class Drivetrain {
  /** How fast each wheel's rim is turning, m/s. */
  readonly rims = [0, 0, 0, 0];
  /** How fast each wheel is sliding over the floor, m/s. */
  readonly slip = [0, 0, 0, 0];
  /** How hard each wheel is pressed down, as a part of an even share of the weight. */
  readonly share = [1, 1, 1, 1];
  volts = FULL_V;
  amps = 0;
  /** The robot's own speed: forward, to its right, and turning left. m/s and rad/s. */
  v = { forward: 0, right: 0, turn: 0 };
  private readonly top: number;
  /** Rollers sit at 45 degrees, so this much of their grip pushes along the wheel. */
  private readonly mostPush: number;

  /** `charge` 1 is a full battery. */
  constructor(private readonly charge = 1, private readonly spec: DriveSpec = PRACTICE) {
    this.top = freeRim(spec);
    this.mostPush = (GRIP * spec.massKg * G) / 4 / Math.SQRT2;
  }

  step(wheels: readonly WheelAsk[], dt: number): { forward: number; right: number; turn: number } {
    const sum = { forward: 0, right: 0, turn: 0 };
    const n = Math.round(dt / SUB_S);
    for (let i = 0; i < n; i++) {
      this.sub(wheels, SUB_S);
      sum.forward += this.v.forward / n;
      sum.right += this.v.right / n;
      sum.turn += this.v.turn / n;
    }
    return sum;
  }

  /** Something solid took away part of the robot's speed. */
  bumped(forward: number, right: number): void { this.v.forward = forward; this.v.right = right; }

  private sub(wheels: readonly WheelAsk[], dt: number): void {
    if (this.spec.tank) { this.subTank(wheels, dt); return; }
    const { v } = this;
    const { massKg: MASS, stallNm, wheelR } = this.spec;
    const rest = FULL_V - (1 - this.charge) * 3;
    let draw = 0;
    let push = 0;
    let slide = 0;
    let twist = 0;
    for (let i = 0; i < 4; i++) {
      const { power, coast, steady } = wheels[i]!;
      const rim = this.rims[i]!;
      const speed = rim / this.top;
      const p = steady && power !== 0 ? clamp(power + 2 * (power - speed), -1, 1) : power;
      // Torque falls in a straight line from stall to top speed. At zero power on BRAKE the motor fights its own turning.
      const effort = p === 0 && coast ? 0 : (p * this.volts) / 12 - speed;
      draw += Math.max(0, effort * p) * STALL_A;

      const slip = rim - (v.forward + SIDE[i]! * v.right + TURN[i]! * REACH * v.turn);
      const grip = this.mostPush * this.share[i]! * Math.tanh(slip / SLIP_SOFT);
      this.slip[i] = slip;
      push += grip;
      slide += SIDE[i]! * grip;
      twist += TURN[i]! * REACH * grip;
      this.rims[i] = rim + ((effort * stallNm - RUB_NM * Math.tanh(rim / 0.02)) / wheelR - grip) * (dt / RIM_MASS);
    }
    this.amps = draw;
    // Eased, so the battery and the motors do not argue inside one step.
    this.volts += (rest - draw * BATTERY_OHM - this.volts) * 0.2;

    const drag = SIDE_DRAG * MASS * G * Math.tanh(v.right / 0.05);
    v.forward += ((push - ROLL_DRAG * MASS * G * Math.tanh(v.forward / 0.02)) / MASS) * dt;
    v.right += ((slide - drag) / MASS) * dt;
    v.turn += ((twist - drag * SIDE_DRAG_BACK) / spinInertia(MASS)) * dt;

    if (wheels.every((w) => w.power === 0) && Math.hypot(v.forward, v.right) < 0.004 && Math.abs(v.turn) < 0.01) {
      v.forward = v.right = v.turn = 0;
      this.rims.fill(0);
      this.slip.fill(0);
    }
  }

  /** Four rubber wheels in two rows. They hold on sideways as well, so it has to scrub to turn. A wheel has one
      amount of grip, shared between pushing and holding. */
  private subTank(wheels: readonly WheelAsk[], dt: number): void {
    const { v } = this, { massKg: MASS, stallNm, wheelR } = this.spec, rest = FULL_V - (1 - this.charge) * 3;
    let draw = 0, push = 0, slide = 0, twist = 0;
    for (let i = 0; i < 4; i++) {
      const { power, coast, steady } = wheels[i]!, rim = this.rims[i]!, speed = rim / this.top;
      const p = steady && power !== 0 ? clamp(power + 2 * (power - speed), -1, 1) : power;
      const effort = p === 0 && coast ? 0 : (p * this.volts) / 12 - speed;
      draw += Math.max(0, effort * p) * STALL_A;
      const along = i < 2 ? TANK_HALF_BASE : -TANK_HALF_BASE;
      const slip = rim - (v.forward + TURN[i]! * TANK_HALF_TRACK * v.turn), aside = v.right - along * v.turn, all = Math.hypot(slip, aside);
      const hold = (TANK_GRIP * MASS * G * this.share[i]! / 4) * Math.tanh(all / SLIP_SOFT) / (all || 1), grip = hold * slip, side = -hold * aside;
      this.slip[i] = slip;
      push += grip; slide += side;
      twist += TURN[i]! * TANK_HALF_TRACK * grip - along * side;
      this.rims[i] = rim + ((effort * stallNm - RUB_NM * Math.tanh(rim / 0.02)) / wheelR - grip) * (dt / RIM_MASS);
    }
    this.amps = draw;
    this.volts += (rest - draw * BATTERY_OHM - this.volts) * 0.2;
    v.forward += ((push - ROLL_DRAG * MASS * G * Math.tanh(v.forward / 0.02)) / MASS) * dt;
    v.right += (slide / MASS) * dt;
    v.turn += (twist / spinInertia(MASS)) * dt;
    if (wheels.every((w) => w.power === 0) && Math.hypot(v.forward, v.right) < 0.004 && Math.abs(v.turn) < 0.01) {
      v.forward = v.right = v.turn = 0;
      this.rims.fill(0);
      this.slip.fill(0);
    }
  }
}

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));
