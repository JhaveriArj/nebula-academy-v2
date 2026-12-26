import {
  FIELD_CM,
  ROBOT_HALF,
  DEFAULT_START,
  startingElements,
  tileColorAt,
  TILE_RGB,
  type FieldElement,
} from './field';
import { Drivetrain, type WheelAsk } from './drivetrain';
import { BioBuzz, INSIDE, pushOutOfObstacles, type Alliance, type GameFrame, type Period } from './biobuzz';

/* A deterministic 2D sim. It steps at a fixed 20 ms and never reads wall-clock time,
   so the same Java source produces bit-identical robot state on a Chromebook and in CI.
   That is what lets tests use a 2 cm tolerance instead of a 20 cm one. */

export const TICK_MS = 20;

/** How many TICK_MS steps a live TeleOp owes after elapsedMs of real time, plus the leftover
    to carry into the next frame, so the robot runs at 50 Hz whatever the screen's refresh
    rate. At most `max` a frame, so a stalled tab does not try to catch up all at once. */
export function ticksDue(carryMs: number, elapsedMs: number, max = 5): { ticks: number; carryMs: number } {
  const total = carryMs + Math.max(0, elapsedMs);
  const ticks = Math.min(max, Math.floor(total / TICK_MS));
  return { ticks, carryMs: ticks === max ? 0 : total - ticks * TICK_MS };
}
/** System.out limits: lessons check a few lines; a runaway loop must not freeze the tab. */
export const MAX_LINES = 2_000;
export const MAX_LINE = 1_000;
export const TICKS_PER_REV = 537.7; // goBILDA 5203 312 rpm, the common FTC choice
export const WHEEL_CIRC_CM = 30.16; // 96 mm wheel
/** Measured in the arena with the quick robot: at these gears it covers the same floor in a second as a lesson's robot. */
const GENTLE = { pairs: { forward: 0.475, sideways: 0, turn: 0.64 }, four: { forward: 0.56, sideways: 0.56, turn: 0.5 } };
export const TICKS_PER_CM = TICKS_PER_REV / WHEEL_CIRC_CM;

/** `club` is the team-style robot: mecanum drive plus an intake, a two-wheel launcher, a feeder
    and a flap, with the names the team's own code uses. */
export type RobotKind = 'tank' | 'mecanum' | 'club';

/* Round, teachable numbers. A kid should be able to predict that half power for two
   seconds is about a metre. */
const TUNING = {
  tank: { maxWheelCmS: 100, trackCm: 50, strafeEff: 0 },
  mecanum: { maxWheelCmS: 120, trackCm: 40, strafeEff: 0.85 },
  club: { maxWheelCmS: 120, trackCm: 40, strafeEff: 0.85 },
} as const;

export const TANK_MOTORS = ['leftDrive', 'rightDrive'] as const;
export const MECANUM_MOTORS = ['frontLeft', 'frontRight', 'backLeft', 'backRight'] as const;

/* The robot has weight. A wheel does not jump to the speed you ask for: it gets there
   over about RESPONSE_MS, and slows to a stop over the same time when the motor brakes,
   or over COAST_MS when it is set to FLOAT. That is what makes a robot carry a few
   degrees past the heading where your loop said stop, and why too high a kP makes a
   turn swing past its target and back.

   Speeding up and braking take the same time on purpose: on BRAKE the distance lost
   getting going is exactly the distance gained coming to a stop. Motors start on FLOAT,
   as a REV hub sets them (LynxDcMotorController.initializeHardware calls floatHardware),
   so by default the robot rolls on about 3 cm more per half-power stop: "half power for
   two seconds" is about 103 cm, still about a metre.

   Below STALL_POWER a drive motor cannot overcome friction and the wheel does not turn.
   A real robot hums and sits still there; it is why a proportional turn needs a
   minimum power to finish. */
export const RESPONSE_MS = 60;
export const COAST_MS = 120;
export const STALL_POWER = 0.06;

/* The club robot's mechanisms. A flywheel is heavy: it chases its commanded speed over about
   FLYWHEEL_MS, and each ball that goes through takes a bite out of it. That is the whole reason
   to check the speed before feeding. `battery` below 1 makes it slower to spin up, so code that
   waits a fixed time fails where code that checks the speed does not.
   FREE_SPEED is a bare motor's published top speed: 6000 rpm at 28 ticks a turn. */
export const FREE_SPEED = 2800;
export const FLYWHEEL_MS = 600;
export const FLYWHEEL_LOSS = 0.16;
export const FLAP_MAX_TICKS = 300;
export const CLUB_MOTORS = ['intake', 'flywheelPollen', 'flywheelPollen2', 'flap'] as const;

export const ARM_MIN_TICKS = 0;
export const ARM_MAX_TICKS = 1200;
export const ARM_TICKS_PER_S = 900;

export type RunMode =
  | 'RUN_WITHOUT_ENCODER'
  | 'RUN_USING_ENCODER'
  | 'RUN_TO_POSITION'
  | 'STOP_AND_RESET_ENCODER';

export type ZeroPowerBehavior = 'BRAKE' | 'FLOAT' | 'UNKNOWN';

export interface MotorState {
  power: number;
  /** setDirection(REVERSE) flips both the commanded power and the encoder. */
  reversed: boolean;
  /** True for the mecanum robot's right-hand motors, which are bolted on mirrored.

      This is why setDirection(REVERSE) exists on a real robot, and the lesson on four motors
      is about it: without reversing the right side, four positive powers make the
      robot spin rather than drive. The two-motor robot is deliberately
      left un-mirrored, because its drivetrain wiring is locked boilerplate there and
      is not the subject. See docs/ARCHITECTURE.md. */
  mountInverted: boolean;
  mode: RunMode;
  zeroPower: ZeroPowerBehavior;
  ticks: number;
  targetTicks: number;
  /** For DcMotorEx.setVelocity, in ticks per second. */
  velocity: number | null;
  /** Highest |power| ever commanded, for the motorPowerEverExceeded check. */
  peakAbsPower: number;
  /** How fast this wheel's rim is actually moving, cm/s in the robot's frame. It chases
      the commanded speed; see RESPONSE_MS. */
  wheelCmS: number;
  /** Mechanism motors only: how fast the shaft is really turning, in ticks per second. */
  shaftTicksS: number;
  peakShaft: number;
}

export interface ServoState {
  position: number;
  min: number;
  max: number;
  /** For CRServo. */
  continuousPower: number;
}

export interface GamepadState {
  left_stick_x: number;
  left_stick_y: number;
  right_stick_x: number;
  right_stick_y: number;
  left_trigger: number;
  right_trigger: number;
  a: boolean;
  b: boolean;
  x: boolean;
  y: boolean;
  left_bumper: boolean;
  right_bumper: boolean;
  dpad_up: boolean;
  dpad_down: boolean;
  dpad_left: boolean;
  dpad_right: boolean;
  start: boolean;
  back: boolean;
}

/** Buttons whose press an OpMode can ask about once, with aWasPressed() and friends. */
export type ButtonName = { [K in keyof GamepadState]: GamepadState[K] extends boolean ? K : never }[keyof GamepadState];

export function emptyGamepad(): GamepadState {
  return {
    left_stick_x: 0, left_stick_y: 0, right_stick_x: 0, right_stick_y: 0,
    left_trigger: 0, right_trigger: 0,
    a: false, b: false, x: false, y: false,
    left_bumper: false, right_bumper: false,
    dpad_up: false, dpad_down: false, dpad_left: false, dpad_right: false,
    start: false, back: false,
  };
}

export interface RobotPose {
  x: number;
  y: number;
  /** Degrees, 0 = facing +y, counter-clockwise positive, matching IMU yaw. */
  headingDeg: number;
}

/** Something else moves the robot: the arena's 3D physics. It takes what the motors were asked to do for
    one TICK_MS, and says where the robot ended up. */
export interface Plant {
  readonly pose: RobotPose;
  readonly ticksPerCm: number;
  readonly flywheel: { spinMs: number; loss: number };
  tick(wheels: WheelAsk[], parts: { intake: number; feeder: number; flywheel: number; turret?: number; arm?: number; open?: boolean }): { rimsCmS: readonly number[]; launched: boolean; hitWall: boolean };
  /** Centimetres and degrees, and how fast each changes in a second, on the field's own axes. */
  position(): { x: number; y: number; vx: number; vy: number; turning: number };
}

export interface SimOptions {
  plant?: Plant;
  /** A lesson's program in the arena. `pairs` lets leftDrive and rightDrive work two wheels each, and `gentle` gears
      the arena's faster robot down, so a program that waits goes as far as it did in the lesson. */
  lesson?: { pairs: boolean; gentle: boolean };
  robot?: RobotKind;
  start?: RobotPose;
  /** Elements can be left out for lessons that do not need them. */
  withElements?: boolean;
  /** Puts the BIOBUZZ field, pieces and scoring around the robot. */
  game?: { name: 'biobuzz'; alliance?: Alliance; period?: Period; preload?: number; loose?: readonly { x: number; y: number }[] };
  /** Walls stop a turned robot by its corners. For driving by hand, where people turn next to walls. */
  corners?: boolean;
  /** A box painted orange on the floor, which the color sensor sees. */
  paint?: { x0: number; y0: number; x1: number; y1: number };
  /** Real weight, grip and battery sag, for the club robot in free driving. Lessons leave it off. */
  weight?: boolean;
  /** 1 is a fresh battery. Lower spins the flywheels up more slowly. */
  battery?: number;
}

export interface TelemetryLine {
  key: string;
  value: string;
}

export class Simulation {
  readonly kind: RobotKind;
  private readonly corners: boolean;
  private readonly paint: SimOptions['paint'];
  /** Set when this robot has weight. The page reads its battery and wheel slip. */
  readonly heavy: Drivetrain | null;
  readonly motors = new Map<string, MotorState>();
  readonly servos = new Map<string, ServoState>();
  elements: FieldElement[];

  pose: RobotPose;
  /** Sim time in ms, in whole 20 ms ticks. Backs sleep(); never Date.now(). */
  timeMs = 0;
  /** Robot time spent inside the current tick by hardware reads and loop checks, which
      cost a few ms each (see NativeMethod.tick). Always under TICK_MS. */
  subTickMs = 0;
  /** The clock the code reads: ElapsedTime, getRuntime(), System.currentTimeMillis(). */
  get clockMs(): number {
    return this.timeMs + this.subTickMs;
  }
  /** Path length travelled, for robotMovedAtLeastCm. */
  distanceTravelledCm = 0;
  /** Net heading change, signed, for robotHeadingWithin on a turn. */
  headingChangeDeg = 0;
  /** True when the last step drove the robot into the field edge and the edge held it. */
  hitWall = false;

  /** The imu's zero point; resetYaw() moves it to the current heading. */
  private yawOffsetDeg = 0;

  gamepad1 = emptyGamepad();
  gamepad2 = emptyGamepad();
  /** Presses each pad has had since the code last asked, for aWasPressed(). The SDK counts a
      press when the button goes down, even if the code asks later. */
  private pressSeen: Record<1 | 2, Partial<Record<ButtonName, boolean>>> = { 1: {}, 2: {} };
  private wasDown: Record<1 | 2, Partial<Record<ButtonName, boolean>>> = { 1: {}, 2: {} };

  private watchButtons(): void {
    for (const id of [1, 2] as const) {
      for (const [b, down] of Object.entries(id === 1 ? this.gamepad1 : this.gamepad2)) {
        if (typeof down !== 'boolean') continue;
        const button = b as ButtonName;
        if (down && !this.wasDown[id][button]) this.pressSeen[id][button] = true;
        this.wasDown[id][button] = down;
      }
    }
  }

  wasPressed(id: 1 | 2, button: ButtonName): boolean {
    this.watchButtons();
    const seen = this.pressSeen[id][button] === true;
    this.pressSeen[id][button] = false;
    return seen;
  }

  /** System.out lines. */
  output: string[] = [];
  private droppedLines = 0;
  /** Current Driver Station panel contents, replaced on each update(). */
  telemetry: TelemetryLine[] = [];
  /** Every key ever shown, for telemetryHasKey. */
  telemetryKeysSeen = new Set<string>();
  /** Everything telemetry has ever displayed, for outputContains over telemetry. */
  telemetryLog: string[] = [];

  /** Breadcrumb trail for drawing the route behind the robot. */
  trail: { x: number; y: number }[] = [];

  readonly startPose: RobotPose;
  readonly game: BioBuzz | null;
  readonly battery: number;
  readonly plant: Plant | null;
  private readonly lesson: SimOptions['lesson'] | null;
  /** What a goBILDA Pinpoint knew the last time the code called update(). It was set on the field before the
      match, and it keeps its place while the robot has power. Distances from the middle of the field, in cm:
      x away from the audience, y toward the red side. */
  pinpoint = { x: 0, y: 0, headingDeg: 0, vx: 0, vy: 0, turning: 0 };
  updatePinpoint(): void {
    const p = this.plant?.position() ?? { ...this.pose, vx: 0, vy: 0, turning: 0 };
    this.pinpoint = { x: p.y - FIELD_CM / 2, y: FIELD_CM / 2 - p.x, headingDeg: this.pose.headingDeg, vx: p.vy, vy: -p.vx, turning: p.turning };
  }
  /** What the robot was doing at the moment the program ended, before the motors were cut. */
  atProgramEnd: { drivePowers: number[]; timeMs: number } | null = null;

  constructor(opts: SimOptions = {}) {
    this.kind = opts.robot ?? 'mecanum';
    this.corners = opts.corners === true;
    this.paint = opts.paint;
    this.plant = opts.plant ?? null;
    this.lesson = opts.lesson ?? null;
    this.startPose = { ...(this.plant?.pose ?? opts.start ?? DEFAULT_START) };
    this.pose = { ...this.startPose };
    this.elements = opts.withElements === false || opts.game || opts.plant ? [] : startingElements();
    this.battery = opts.battery ?? 1;
    this.heavy = opts.weight && this.kind === 'club' ? new Drivetrain(this.battery) : null;
    this.game = opts.game ? new BioBuzz(opts.game.alliance, opts.game.period, opts.game.preload, opts.game.loose) : null;

    const names = this.kind === 'tank' || opts.lesson?.pairs ? TANK_MOTORS : MECANUM_MOTORS;
    for (const n of names) {
      this.motors.set(n, newMotor(n !== 'leftDrive' && n !== 'rightDrive' && (n === 'frontRight' || n === 'backRight')));
    }
    if (this.kind === 'club') {
      for (const n of CLUB_MOTORS) this.motors.set(n, newMotor());
      this.servos.set('pollenServo', { position: 0, min: 0, max: 1, continuousPower: 0 });
      // Only in the arena, for the robot whose launcher turns.
      if (opts.plant) {
        this.servos.set('turretServo', { position: 0.5, min: 0, max: 1, continuousPower: 0 });
        // The arm that reaches over a FLOWER.
        this.motors.set('armMotor', newMotor());
        this.servos.set('clawServo', { position: 0, min: 0, max: 1, continuousPower: 0 });
      }
    } else {
      this.motors.set('armMotor', newMotor());
      this.servos.set('clawServo', { position: 0, min: 0, max: 1, continuousPower: 0 });
    }
    this.trail.push({ x: this.pose.x, y: this.pose.y });
    if (this.game) this.game.startedAtWall = this.touchingWall();
  }

  /* ------------------------------------------------------------ hardware map */

  motor(name: string): MotorState | undefined {
    return this.motors.get(name);
  }

  servo(name: string): ServoState | undefined {
    return this.servos.get(name);
  }

  /** The names a lesson may ask for, fixed by CLAUDE.md. */
  knownMotors(): string[] {
    return [...this.motors.keys()];
  }

  setMotorPower(name: string, power: number): void {
    const m = this.motors.get(name);
    if (!m) return;
    const clamped = Math.max(-1, Math.min(1, power));
    m.power = clamped;
    m.velocity = null;
    m.peakAbsPower = Math.max(m.peakAbsPower, Math.abs(clamped));
  }

  setMotorVelocity(name: string, ticksPerSecond: number): void {
    const m = this.motors.get(name);
    if (!m) return;
    m.velocity = ticksPerSecond;
    // The real hub switches a motor into encoder mode when it is given a speed.
    if (m.mode === 'RUN_WITHOUT_ENCODER') m.mode = 'RUN_USING_ENCODER';
    const top = this.isMechanism(name) ? FREE_SPEED : TICKS_PER_CM * this.tuning.maxWheelCmS;
    const asPower = ticksPerSecond / top;
    m.power = Math.max(-1, Math.min(1, asPower));
    m.peakAbsPower = Math.max(m.peakAbsPower, Math.abs(m.power));
  }

  private isMechanism(name: string): boolean {
    return this.kind === 'club' && (CLUB_MOTORS as readonly string[]).includes(name);
  }

  /** How fast a motor is really turning, in ticks per second, as getVelocity() reports it. */
  motorVelocity(name: string): number {
    const m = this.motors.get(name);
    if (!m) return 0;
    if (this.isMechanism(name)) return m.shaftTicksS;
    if (name === 'armMotor') return m.power * ARM_TICKS_PER_S * (m.reversed ? -1 : 1);
    return m.wheelCmS * (this.plant?.ticksPerCm ?? TICKS_PER_CM) * (m.reversed ? -1 : 1) * (m.mountInverted ? -1 : 1);
  }

  setMotorMode(name: string, mode: RunMode): void {
    const m = this.motors.get(name);
    if (!m) return;
    if (mode === 'STOP_AND_RESET_ENCODER') {
      m.ticks = 0;
      m.power = 0;
      m.mode = 'RUN_USING_ENCODER';
      return;
    }
    m.mode = mode;
  }

  setServoPosition(name: string, position: number): void {
    const s = this.servos.get(name);
    if (!s) return;
    s.position = Math.max(0, Math.min(1, position));
  }

  setCRServoPower(name: string, power: number): void {
    const s = this.servos.get(name);
    if (!s) return;
    s.continuousPower = Math.max(-1, Math.min(1, power));
  }

  private get tuning() {
    return TUNING[this.kind];
  }

  /* --------------------------------------------------------------- sensors */

  /** IMU yaw in degrees, counter-clockwise positive, relative to the last resetYaw. */
  yawDeg(): number {
    return normalizeDeg(this.pose.headingDeg - this.yawOffsetDeg);
  }

  resetYaw(): void {
    this.yawOffsetDeg = this.pose.headingDeg;
  }

  /** Forward-facing distance sensor, measured from the front face. Capped like a 2M sensor.
      The real gap: pressed against a wall it reads 0, not past the wall. */
  distanceCm(): number {
    const MAX = 200;
    const rad = toRad(this.pose.headingDeg);
    const fx = -Math.sin(rad);
    const fy = Math.cos(rad);
    const ox = this.pose.x + fx * ROBOT_HALF;
    const oy = this.pose.y + fy * ROBOT_HALF;

    let best = MAX;
    const { lo, hi } = this.walls();
    for (const [nx, ny, wall] of [
      [1, 0, hi],
      [-1, 0, lo],
      [0, 1, hi],
      [0, -1, lo],
    ] as const) {
      const denom = fx * nx + fy * ny;
      if (denom <= 1e-9) continue;
      const t = nx !== 0 ? (wall - ox) / fx : (wall - oy) / fy;
      if (t >= -1e-9 && t < best) best = Math.max(0, t);
    }
    // Elements, as circles.
    for (const e of this.elements) {
      const t = rayCircle(ox, oy, fx, fy, e.x, e.y, e.r);
      if (t !== null && t > 0 && t < best) best = t;
    }
    return Math.min(MAX, best);
  }

  /** Downward colour sensor at the robot centre. */
  colorAt(): { r: number; g: number; b: number; alpha: number } {
    const p = this.paint;
    if (p && this.pose.x > p.x0 && this.pose.x < p.x1 && this.pose.y > p.y0 && this.pose.y < p.y1) return { r: 255, g: 107, b: 44, alpha: 406 };
    const tile = tileColorAt(this.pose.x, this.pose.y);
    const rgb = TILE_RGB[tile];
    return { ...rgb, alpha: Math.round((rgb.r + rgb.g + rgb.b) / 3) };
  }

  tileUnderRobot(): string {
    return tileColorAt(this.pose.x, this.pose.y);
  }

  /* ----------------------------------------------------------------- output */

  print(text: string): void {
    const last = this.output.length - 1;
    if (last >= 0 && !this.output[last]!.endsWith('\n')) {
      // A print() in a loop grows one line forever; past MAX_LINE it keeps only its ending.
      const line = this.output[last]! + text;
      this.output[last] = line.length > MAX_LINE ? line.slice(0, MAX_LINE) + (line.endsWith('\n') ? '\n' : '') : line;
    } else {
      this.output.push(text.length > MAX_LINE ? text.slice(0, MAX_LINE) + (text.endsWith('\n') ? '\n' : '') : text);
    }
    // A println() in a runaway loop made 570,000 lines (19 MB) for the console; keep the newest.
    if (this.output.length > MAX_LINES) {
      this.droppedLines += this.output.length - MAX_LINES;
      this.output.splice(0, this.output.length - MAX_LINES);
    }
  }

  println(text: string): void {
    this.print(text + '\n');
  }

  /** The text of everything System.out has produced. */
  outputText(): string {
    if (this.droppedLines) return `(${this.droppedLines} older lines were dropped to keep the console small)\n` + this.output.join('');
    return this.output.join('');
  }

  addTelemetry(key: string, value: string): void {
    this.pendingTelemetry.push({ key, value });
    this.telemetryKeysSeen.add(key);
  }

  private pendingTelemetry: TelemetryLine[] = [];

  updateTelemetry(): void {
    this.telemetry = [...this.pendingTelemetry];
    for (const line of this.telemetry) {
      this.telemetryLog.push(line.key ? `${line.key} : ${line.value}` : line.value);
    }
    this.pendingTelemetry = [];
  }

  /** What the real SDK does after each init()/start()/loop() of an iterative OpMode:
      send telemetry the code added but did not update() itself. */
  updateTelemetryIfDirty(): void {
    if (this.pendingTelemetry.length > 0) this.updateTelemetry();
  }

  clearTelemetry(): void {
    this.pendingTelemetry = [];
  }

  /* ------------------------------------------------------------------ physics */

  /** One fixed 20 ms step. */
  step(): void {
    this.watchButtons();
    const dt = TICK_MS / 1000;
    const { trackCm, strafeEff } = this.tuning;
    // A tired battery turns the wheels more slowly, so a move timed on a fresh one falls short.
    const maxWheelCmS = this.tuning.maxWheelCmS * (0.4 + 0.6 * this.battery);

    const asked = (m: MotorState): number => {
      let p = m.power;
      const toPosition = m.mode === 'RUN_TO_POSITION';
      if (toPosition) {
        // The hub's own position controller: full requested power far away, easing off
        // over the last few hundred ticks so the weight of the robot does not carry it past.
        const error = m.targetTicks - m.ticks;
        p = Math.abs(error) < 10 ? 0 : Math.sign(error) * Math.min(Math.abs(m.power), 0.05 + Math.abs(error) * 0.004);
      }
      if (m.reversed) p = -p;
      if (m.mountInverted) p = -p;
      // The hub's controller pushes through friction near its target; a bare setPower cannot.
      return !toPosition && Math.abs(p) < STALL_POWER ? 0 : p;
    };
    const wheel = (name: string): number => {
      const m = this.motors.get(name);
      if (!m) return 0;
      const p = asked(m);
      const wanted = p * maxWheelCmS;
      const ms = wanted === 0 && m.zeroPower === 'FLOAT' ? COAST_MS : RESPONSE_MS;
      m.wheelCmS += (wanted - m.wheelCmS) * (1 - Math.exp(-TICK_MS / ms));
      if (wanted === 0 && Math.abs(m.wheelCmS) < 0.05) m.wheelCmS = 0;
      return m.wheelCmS;
    };

    if (this.plant) { this.stepPlant(this.plant, asked, dt); return; }

    let vForward = 0;
    let vStrafe = 0;
    let omega = 0;
    const drive = this.kind === 'tank' ? TANK_MOTORS : MECANUM_MOTORS;
    const wheels = Object.fromEntries(drive.map((n) => [n, this.heavy ? 0 : wheel(n)])) as Record<string, number>;

    if (this.heavy) {
      const v = this.heavy.step(this.wheelAsks(asked), dt);
      vForward = v.forward * 100;
      vStrafe = v.right * 100;
      omega = v.turn;
      MECANUM_MOTORS.forEach((n, i) => { wheels[n] = this.motors.get(n)!.wheelCmS = this.heavy!.rims[i]! * 100; });
    } else if (this.kind === 'tank') {
      const l = wheels['leftDrive']!;
      const r = wheels['rightDrive']!;
      vForward = (l + r) / 2;
      omega = (r - l) / trackCm; // rad/s, counter-clockwise positive
    } else {
      const fl = wheels['frontLeft']!;
      const fr = wheels['frontRight']!;
      const bl = wheels['backLeft']!;
      const br = wheels['backRight']!;
      // Inverse of the mecanum mixing taught in the lessons:
      //   frontLeft = drive + strafe + turn   frontRight = drive - strafe - turn
      //   backLeft  = drive - strafe + turn   backRight  = drive + strafe - turn
      vForward = (fl + fr + bl + br) / 4;
      vStrafe = ((fl - fr - bl + br) / 4) * strafeEff;
      const turnCw = (fl - fr + bl - br) / 4;
      omega = -turnCw / trackCm;
    }

    this.stepArm(dt);

    if (this.kind === 'club') this.stepMechanisms(dt);

    const beforeX = this.pose.x;
    const beforeY = this.pose.y;
    const beforeHeading = this.pose.headingDeg;

    // Integrate at the midpoint heading so a turn-and-drive arc is not biased.
    const halfTurn = (omega * dt * 180) / Math.PI / 2;
    const midRad = toRad(this.pose.headingDeg + halfTurn);
    const fx = -Math.sin(midRad);
    const fy = Math.cos(midRad);
    // Robot-relative +strafe is to the robot's right.
    const rx = Math.cos(midRad);
    const ry = Math.sin(midRad);

    this.pose.x += (fx * vForward + rx * vStrafe) * dt;
    this.pose.y += (fy * vForward + ry * vStrafe) * dt;
    this.pose.headingDeg = normalizeDeg(this.pose.headingDeg + (omega * dt * 180) / Math.PI);

    this.pushElements();
    const wantedX = this.pose.x;
    const wantedY = this.pose.y;
    this.clampToField();
    this.hitWall = wantedX !== this.pose.x || wantedY !== this.pose.y;

    // Pressed against the wall, the wheels cannot turn freely, so the encoders count
    // the movement the robot actually made. Whatever the wall took away from the forward
    // and sideways speed is taken back off each wheel; a free robot is untouched.
    if (this.hitWall && this.heavy) {
      // Only the push into the wall is lost, so the robot slides along it. The wheels may keep spinning.
      const [gotX, gotY] = [(this.pose.x - beforeX) / dt, (this.pose.y - beforeY) / dt];
      this.heavy.bumped((gotX * fx + gotY * fy) / 100, (gotX * rx + gotY * ry) / 100);
    } else if (this.hitWall) {
      const lostX = (wantedX - this.pose.x) / dt;
      const lostY = (wantedY - this.pose.y) / dt;
      const lostForward = lostX * fx + lostY * fy;
      const lostStrafe = strafeEff > 0 ? (lostX * rx + lostY * ry) / strafeEff : 0;
      const strafeSign: Record<string, number> = { frontLeft: 1, frontRight: -1, backLeft: -1, backRight: 1 };
      for (const n of drive) {
        wheels[n] = wheels[n]! - lostForward - (strafeSign[n] ?? 0) * lostStrafe;
        // The wall holds the wheel back, so it has to build up speed again from there.
        const m = this.motors.get(n);
        if (m) m.wheelCmS = wheels[n]!;
      }
    }
    for (const n of drive) this.accumulateTicks(n, wheels[n]!, dt);

    this.distanceTravelledCm += Math.hypot(this.pose.x - beforeX, this.pose.y - beforeY);
    this.headingChangeDeg += angleDelta(beforeHeading, this.pose.headingDeg);
    if (this.game) {
      const wheel = (n: string) => this.motors.get(n)?.shaftTicksS ?? 0;
      this.game.step({
        x: this.pose.x, y: this.pose.y, headingDeg: this.pose.headingDeg, half: ROBOT_HALF,
        touchingWall: this.touchingWall(),
        intake: wheel('intake') / FREE_SPEED,
        feeder: this.servos.get('pollenServo')?.continuousPower ?? 0,
        // The two wheels face each other, so the ball only flies when they turn opposite ways.
        flywheel: Math.max(0, (wheel('flywheelPollen') - wheel('flywheelPollen2')) / 2),
      }, dt, this.timeMs);
      if (this.game.launched) {
        for (const n of ['flywheelPollen', 'flywheelPollen2']) this.motors.get(n)!.shaftTicksS *= 1 - FLYWHEEL_LOSS;
      }
    }
    this.timeMs += TICK_MS;

    const tail = this.trail[this.trail.length - 1];
    if (!tail || Math.hypot(this.pose.x - tail.x, this.pose.y - tail.y) > 2) {
      this.trail.push({ x: this.pose.x, y: this.pose.y });
      if (this.trail.length > 2000) this.trail.shift();
    }
  }

  private wheelAsks(asked: (m: MotorState) => number): WheelAsk[] {
    const asks = MECANUM_MOTORS.map((n) => {
      const m = this.motors.get(this.lesson?.pairs ? (n.endsWith('Left') ? 'leftDrive' : 'rightDrive') : n)!;
      return { power: asked(m), coast: m.zeroPower === 'FLOAT', steady: m.mode !== 'RUN_WITHOUT_ENCODER' };
    });
    if (this.lesson?.gentle) {
      const gear = this.lesson.pairs ? GENTLE.pairs : GENTLE.four, [fl, fr, bl, br] = asks.map((a) => a.power / 4) as [number, number, number, number];
      const f = (fl + fr + bl + br) * gear.forward, s = (fl - fr - bl + br) * gear.sideways, t = (fl - fr + bl - br) * gear.turn;
      return [f + s + t, f - s - t, f - s + t, f + s - t].map((power) => ({ power, coast: false, steady: true }));
    }
    return asks;
  }

  /** The arm, with the encoder limits a real arm has. */
  private stepArm(dt: number): void {
    const arm = this.motors.get('armMotor');
    if (arm) {
      let p = arm.power;
      if (arm.mode === 'RUN_TO_POSITION') {
        const error = arm.targetTicks - arm.ticks;
        p = Math.abs(error) < 10 ? 0 : Math.sign(error) * Math.abs(arm.power);
      }
      if (arm.reversed) p = -p;
      arm.ticks = clamp(arm.ticks + p * ARM_TICKS_PER_S * dt, ARM_MIN_TICKS, ARM_MAX_TICKS);
    }
  }

  private stepPlant(plant: Plant, asked: (m: MotorState) => number, dt: number): void {
    this.stepMechanisms(dt);
    this.stepArm(dt);
    const shaft = (n: string) => this.motors.get(n)?.shaftTicksS ?? 0;
    const did = plant.tick(this.wheelAsks(asked), {
      intake: shaft('intake') / FREE_SPEED,
      feeder: this.servos.get('pollenServo')?.continuousPower ?? 0,
      flywheel: Math.max(0, (shaft('flywheelPollen') - shaft('flywheelPollen2')) / 2),
      turret: this.servos.get('turretServo')?.position ?? 0.5,
      arm: (this.motors.get('armMotor')?.ticks ?? 0) / ARM_MAX_TICKS,
      open: (this.servos.get('clawServo')?.position ?? 0) > 0.5,
    });
    MECANUM_MOTORS.forEach((n, i) => {
      const m = this.motors.get(this.lesson?.pairs ? (n === 'frontLeft' ? 'leftDrive' : n === 'frontRight' ? 'rightDrive' : '') : n);
      if (!m) return;
      m.wheelCmS = did.rimsCmS[i]!;
      this.accumulateTicks(this.lesson?.pairs ? (n === 'frontLeft' ? 'leftDrive' : 'rightDrive') : n, did.rimsCmS[i]!, dt, this.lesson ? TICKS_PER_CM : plant.ticksPerCm);
    });
    if (did.launched) for (const n of ['flywheelPollen', 'flywheelPollen2']) this.motors.get(n)!.shaftTicksS *= 1 - plant.flywheel.loss;
    this.distanceTravelledCm += Math.hypot(plant.pose.x - this.pose.x, plant.pose.y - this.pose.y);
    this.headingChangeDeg += angleDelta(this.pose.headingDeg, plant.pose.headingDeg);
    this.pose = { ...plant.pose };
    this.hitWall = did.hitWall;
    this.timeMs += TICK_MS;
  }

  /** Moves the club robot's intake, flywheels and flap toward what the code asked for. */
  private stepMechanisms(dt: number): void {
    for (const n of CLUB_MOTORS) {
      const m = this.motors.get(n)!;
      if (n === 'flap') {
        const error = m.targetTicks - m.ticks;
        const p = m.mode === 'RUN_TO_POSITION' ? (Math.abs(error) < 4 ? 0 : Math.sign(error) * Math.abs(m.power)) : m.power;
        const before = m.ticks;
        m.ticks = clamp(m.ticks + p * 1200 * dt, 0, FLAP_MAX_TICKS);
        m.shaftTicksS = (m.ticks - before) / dt;
        continue;
      }
      const top = FREE_SPEED * (0.4 + 0.6 * this.battery);
      const wanted = clamp(m.velocity ?? m.power * top, -top, top);
      const ms = (n === 'intake' ? 90 : this.plant?.flywheel.spinMs ?? FLYWHEEL_MS) / this.battery;
      m.shaftTicksS += (wanted - m.shaftTicksS) * (1 - Math.exp(-TICK_MS / ms));
      m.peakShaft = Math.max(m.peakShaft, Math.abs(m.shaftTicksS));
      m.ticks += m.shaftTicksS * dt;
    }
  }

  /** Where the walls stop a robot. The season's field was measured, so it counts the walls' own
      thickness; the plain practice field is a round 12 ft. */
  private walls(): { lo: number; hi: number } {
    return this.game || this.plant ? INSIDE : { lo: 0, hi: FIELD_CM };
  }

  /** Touching the field's edge, which is where a robot starts a match and what LEAVE is about. */
  touchingWall(): boolean {
    const near = ROBOT_HALF + 0.5;
    const { x, y } = this.pose;
    const { lo, hi } = this.walls();
    return x < lo + near || y < lo + near || x > hi - near || y > hi - near;
  }

  /** Called when the program finishes, before the robot's motors are cut. */
  markProgramEnd(): void {
    const drive = this.kind === 'tank' ? TANK_MOTORS : MECANUM_MOTORS;
    this.atProgramEnd ??= { drivePowers: drive.map((n) => this.motors.get(n)!.power), timeMs: this.timeMs };
  }

  /** True while any drive wheel is still turning, so a run can let the robot come to rest. */
  isMoving(): boolean {
    const drive = this.kind === 'tank' ? TANK_MOTORS : MECANUM_MOTORS;
    return drive.some((n) => Math.abs(this.motors.get(n)?.wheelCmS ?? 0) > 0.2);
  }

  /** Advance by a duration, rounded up to whole ticks. */
  advance(ms: number): void {
    const ticks = Math.max(0, Math.round(ms / TICK_MS));
    for (let i = 0; i < ticks; i++) this.step();
  }

  private accumulateTicks(name: string, wheelCmS: number, dt: number, ticksPerCm = TICKS_PER_CM): void {
    const m = this.motors.get(name);
    if (!m) return;
    const travelled = wheelCmS * dt;
    // getCurrentPosition() reports in the motor's logical direction, as the real SDK does:
    // undo the mirrored mounting to get what the shaft turned, then the REVERSE flag, so a
    // reversed motor driving the robot forward on setPower(0.4) counts up, not down.
    const toMotorFrame = (m.reversed ? -1 : 1) * (m.mountInverted ? -1 : 1);
    m.ticks += travelled * ticksPerCm * toMotorFrame;
  }

  isBusy(name: string): boolean {
    const m = this.motors.get(name);
    if (!m || m.mode !== 'RUN_TO_POSITION') return false;
    return Math.abs(m.targetTicks - m.ticks) >= 10;
  }

  private clampToField(): void {
    const { lo, hi } = this.walls();
    const turned = toRad(this.pose.headingDeg);
    const half = this.corners ? ROBOT_HALF * (Math.abs(Math.cos(turned)) + Math.abs(Math.sin(turned))) : ROBOT_HALF;
    this.pose.x = clamp(this.pose.x, lo + half, hi - half);
    this.pose.y = clamp(this.pose.y, lo + half, hi - half);
    if (this.game) {
      const free = pushOutOfObstacles(this.pose.x, this.pose.y, ROBOT_HALF);
      this.pose.x = free.x;
      this.pose.y = free.y;
    }
  }

  /** Elements are pushable, so a kid who drives into one sees it move. */
  private pushElements(): void {
    for (const e of this.elements) {
      const dx = e.x - this.pose.x;
      const dy = e.y - this.pose.y;
      const reach = ROBOT_HALF + e.r;
      if (Math.abs(dx) > reach || Math.abs(dy) > reach) continue;
      const overlapX = reach - Math.abs(dx);
      const overlapY = reach - Math.abs(dy);
      if (overlapX <= 0 || overlapY <= 0) continue;
      if (overlapX < overlapY) e.x += Math.sign(dx || 1) * overlapX;
      else e.y += Math.sign(dy || 1) * overlapY;
      e.x = clamp(e.x, e.r, FIELD_CM - e.r);
      e.y = clamp(e.y, e.r, FIELD_CM - e.r);
    }
  }

  /** The small per-moment record the club lessons play back. No trail, no history. */
  frame(): SimFrame {
    return {
      t: this.timeMs,
      kind: this.kind,
      x: this.pose.x, y: this.pose.y, headingDeg: this.pose.headingDeg,
      motors: Object.fromEntries([...this.motors].map(([n, m]) => [n, { power: m.power, speed: Math.round(this.motorVelocity(n)), ticks: Math.round(m.ticks) }])),
      servos: Object.fromEntries([...this.servos].map(([n, s]) => [n, { position: s.position, power: s.continuousPower }])),
      telemetry: this.telemetry.map((l) => ({ ...l })),
      hitWall: this.hitWall,
      game: this.game?.frame() ?? null,
    };
  }

  /** A plain snapshot, for tests, the telemetry panel and watch.json playback. */
  snapshot() {
    return {
      kind: this.kind,
      pose: { ...this.pose },
      timeMs: this.timeMs,
      distanceTravelledCm: this.distanceTravelledCm,
      headingChangeDeg: this.headingChangeDeg,
      yawDeg: this.yawDeg(),
      distanceCm: this.distanceCm(),
      /** The robot is pressed against the field edge right now, so the UI can say so. */
      hitWall: this.hitWall,
      tile: this.tileUnderRobot(),
      motors: Object.fromEntries(
        [...this.motors].map(([n, m]) => [
          n,
          {
            power: m.power,
            ticks: Math.round(m.ticks),
            mode: m.mode,
            reversed: m.reversed,
            peakAbsPower: m.peakAbsPower,
            speed: Math.round(this.motorVelocity(n)),
          },
        ]),
      ),
      servos: Object.fromEntries([...this.servos].map(([n, s]) => [n, s.position])),
      elements: this.elements.map((e) => ({ ...e })),
      telemetry: this.telemetry.map((t) => ({ ...t })),
      trail: this.trail.map((p) => ({ ...p })),
      output: this.outputText(),
    };
  }
}

export type SimSnapshot = ReturnType<Simulation['snapshot']>;

export interface SimFrame {
  /** What the driver is holding, in a recorded test drive. */
  pad?: GamepadState;
  t: number;
  kind: RobotKind;
  x: number; y: number; headingDeg: number;
  motors: Record<string, { power: number; speed: number; ticks: number }>;
  servos: Record<string, { position: number; power: number }>;
  telemetry: TelemetryLine[];
  hitWall: boolean;
  game: GameFrame | null;
}

function newMotor(mountInverted = false): MotorState {
  return {
    power: 0,
    reversed: false,
    mountInverted,
    mode: 'RUN_WITHOUT_ENCODER',
    zeroPower: 'FLOAT',
    ticks: 0,
    targetTicks: 0,
    velocity: null,
    peakAbsPower: 0,
    wheelCmS: 0,
    shaftTicksS: 0,
    peakShaft: 0,
  };
}

export const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
export const toRad = (deg: number) => (deg * Math.PI) / 180;

/** Keeps an angle in (-180, 180], as the FTC IMU reports it. */
export function normalizeDeg(deg: number): number {
  let d = deg % 360;
  if (d > 180) d -= 360;
  if (d <= -180) d += 360;
  return d;
}

/** Signed shortest change from a to b. */
export function angleDelta(a: number, b: number): number {
  return normalizeDeg(b - a);
}

function rayCircle(
  ox: number, oy: number, dx: number, dy: number,
  cx: number, cy: number, r: number,
): number | null {
  const fx = ox - cx;
  const fy = oy - cy;
  const b = 2 * (fx * dx + fy * dy);
  const c = fx * fx + fy * fy - r * r;
  const disc = b * b - 4 * c;
  if (disc < 0) return null;
  const s = Math.sqrt(disc);
  const t1 = (-b - s) / 2;
  const t2 = (-b + s) / 2;
  if (t1 > 0) return t1;
  if (t2 > 0) return t2;
  return null;
}
