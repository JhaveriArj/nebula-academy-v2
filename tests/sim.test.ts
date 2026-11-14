import { describe, it, expect } from 'vitest';
import { Simulation, TICKS_PER_CM, normalizeDeg, MAX_LINES, MAX_LINE, ticksDue } from '../src/sim/simulation';
import { FIELD_CM, ROBOT_HALF, TILE_CM } from '../src/sim/field';
import { playWatch } from '../src/sim/watch';

/* The robot has weight (RESPONSE_MS), so it rolls on briefly after the power is cut. On BRAKE,
   speeding up and slowing down take the same time, so distances are exact once it has come to
   rest. (Motors start on FLOAT, as on a real REV hub, and FLOAT rolls a little further.) */
const rest = (s: Simulation) => {
  for (const m of s.motors.values()) {
    m.zeroPower = 'BRAKE';
    m.power = 0;
  }
  s.advance(600);
};

const tank = () => new Simulation({ robot: 'tank', start: { x: 182.88, y: 30.48, headingDeg: 0 } });
/* The mecanum robot's right-hand motors are mounted mirrored, exactly as on a real
   robot, so every test that drives it reverses that side first — which is precisely
   what the two setDirection(REVERSE) lines in Tier 3 lesson 05 are for. */
const mec = () => {
  const s = new Simulation({ robot: 'mecanum', start: { x: 182.88, y: 182.88, headingDeg: 0 } });
  s.motor('frontRight')!.reversed = true;
  s.motor('backRight')!.reversed = true;
  return s;
};

describe('tank drivetrain', () => {
  it('drives 100 cm in one second at full power, which is the number lessons quote', () => {
    const s = tank();
    s.setMotorPower('leftDrive', 1);
    s.setMotorPower('rightDrive', 1);
    s.advance(1000);
    rest(s);
    expect(s.pose.y).toBeCloseTo(130.48, 1);
    expect(s.pose.x).toBeCloseTo(182.88, 6);
    expect(s.distanceTravelledCm).toBeCloseTo(100, 1);
    expect(s.pose.headingDeg).toBeCloseTo(0, 6);
  });

  it('halves the distance at half power', () => {
    const s = tank();
    s.setMotorPower('leftDrive', 0.5);
    s.setMotorPower('rightDrive', 0.5);
    s.advance(1000);
    rest(s);
    expect(s.distanceTravelledCm).toBeCloseTo(50, 1);
  });

  it('turns counter-clockwise when the right wheel is faster, like the IMU reports it', () => {
    const s = tank();
    s.setMotorPower('leftDrive', -1);
    s.setMotorPower('rightDrive', 1);
    s.advance(200);
    expect(s.pose.headingDeg).toBeGreaterThan(0);
    expect(s.yawDeg()).toBeGreaterThan(0);
    // Spinning in place does not move the centre.
    expect(s.pose.x).toBeCloseTo(182.88, 1);
    expect(s.pose.y).toBeCloseTo(30.48, 1);
  });

  it('reverses direction when setDirection(REVERSE) is applied', () => {
    const s = tank();
    s.motor('leftDrive')!.reversed = true;
    s.motor('rightDrive')!.reversed = true;
    s.setMotorPower('leftDrive', 1);
    s.setMotorPower('rightDrive', 1);
    s.advance(500);
    expect(s.pose.y).toBeLessThan(30.48);
  });
});

describe('mecanum drivetrain', () => {
  it('spins instead of driving when the right side is not reversed, as a real robot does', () => {
    const raw = new Simulation({ robot: 'mecanum', start: { x: 182.88, y: 182.88, headingDeg: 0 } });
    for (const m of ['frontLeft', 'frontRight', 'backLeft', 'backRight']) raw.setMotorPower(m, 1);
    raw.advance(300);
    expect(Math.abs(raw.headingChangeDeg)).toBeGreaterThan(10);
    expect(raw.distanceTravelledCm).toBeLessThan(2);
  });

  it('drives forward with all four wheels positive', () => {
    const s = mec();
    for (const m of ['frontLeft', 'frontRight', 'backLeft', 'backRight']) s.setMotorPower(m, 1);
    s.advance(1000);
    rest(s);
    expect(s.pose.y).toBeCloseTo(182.88 + 120, 1);
    expect(s.pose.x).toBeCloseTo(182.88, 6);
  });

  it('strafes right without changing heading', () => {
    const s = mec();
    // The mixing from Tier 3 lesson 08 with drive = 0, strafe = 1, turn = 0.
    s.setMotorPower('frontLeft', 1);
    s.setMotorPower('frontRight', -1);
    s.setMotorPower('backLeft', -1);
    s.setMotorPower('backRight', 1);
    s.advance(1000);
    rest(s);
    expect(s.pose.x).toBeCloseTo(182.88 + 102, 1); // 120 * 0.85 strafe efficiency
    expect(s.pose.y).toBeCloseTo(182.88, 1);
    expect(Math.abs(s.pose.headingDeg)).toBeLessThan(0.001);
  });

  it('rotates in place with turn only', () => {
    const s = mec();
    s.setMotorPower('frontLeft', 1);
    s.setMotorPower('frontRight', -1);
    s.setMotorPower('backLeft', 1);
    s.setMotorPower('backRight', -1);
    s.advance(100);
    expect(s.pose.headingDeg).toBeLessThan(0); // positive turn stick = clockwise
    expect(s.pose.x).toBeCloseTo(182.88, 1);
    expect(s.pose.y).toBeCloseTo(182.88, 1);
  });
});

describe('encoders', () => {
  it('counts ticks that match the distance driven', () => {
    const s = tank();
    s.setMotorPower('leftDrive', 1);
    s.setMotorPower('rightDrive', 1);
    s.advance(1000);
    rest(s);
    const expected = 100 * TICKS_PER_CM;
    expect(s.motor('leftDrive')!.ticks).toBeCloseTo(expected, 0);
  });

  it('STOP_AND_RESET_ENCODER zeroes the count', () => {
    const s = tank();
    s.setMotorPower('leftDrive', 1);
    s.advance(500);
    expect(s.motor('leftDrive')!.ticks).toBeGreaterThan(0);
    s.setMotorMode('leftDrive', 'STOP_AND_RESET_ENCODER');
    expect(s.motor('leftDrive')!.ticks).toBe(0);
  });

  it('RUN_TO_POSITION drives to the target and stops being busy', () => {
    const s = tank();
    for (const m of ['leftDrive', 'rightDrive']) {
      s.setMotorMode(m, 'RUN_TO_POSITION');
      s.motor(m)!.targetTicks = 1000;
      s.setMotorPower(m, 0.5);
    }
    expect(s.isBusy('leftDrive')).toBe(true);
    s.advance(5000);
    expect(s.isBusy('leftDrive')).toBe(false);
    // The hub eases off near the target, so the robot's weight carries it at most a few ticks past.
    expect(Math.abs(s.motor('leftDrive')!.ticks - 1000)).toBeLessThan(15);
  });

  it('clamps the arm between its encoder limits', () => {
    const s = mec();
    s.setMotorPower('armMotor', 1);
    s.advance(5000);
    expect(s.motor('armMotor')!.ticks).toBe(1200);
    s.setMotorPower('armMotor', -1);
    s.advance(5000);
    expect(s.motor('armMotor')!.ticks).toBe(0);
  });
});

describe('sensors', () => {
  it('reads the distance to the wall from the front face', () => {
    const s = new Simulation({ robot: 'mecanum', start: { x: 182.88, y: 182.88, headingDeg: 0 }, withElements: false });
    const expected = FIELD_CM - 182.88 - ROBOT_HALF;
    expect(s.distanceCm()).toBeCloseTo(expected, 1);
  });

  it('caps the distance reading like a 2 m sensor', () => {
    const s = new Simulation({ robot: 'mecanum', start: { x: 182.88, y: ROBOT_HALF, headingDeg: 0 }, withElements: false });
    expect(s.distanceCm()).toBe(200);
  });

  it('sees a game element closer than the wall behind it', () => {
    const s = new Simulation({ robot: 'mecanum', start: { x: 121.92, y: 60, headingDeg: 0 } });
    // There is a cube at (121.92, 121.92).
    expect(s.distanceCm()).toBeLessThan(45);
  });

  it('reads the blue tile the Tier 4 checkpoint parks on', () => {
    const s = new Simulation({ start: { x: TILE_CM / 2, y: TILE_CM * 5.5, headingDeg: 0 } });
    expect(s.tileUnderRobot()).toBe('blue');
    const c = s.colorAt();
    expect(c.b).toBeGreaterThan(c.r);
    expect(c.b).toBeGreaterThan(c.g);
  });

  it('resetYaw makes the current heading zero', () => {
    const s = tank();
    s.setMotorPower('leftDrive', -1);
    s.setMotorPower('rightDrive', 1);
    s.advance(200);
    expect(Math.abs(s.yawDeg())).toBeGreaterThan(1);
    s.resetYaw();
    expect(s.yawDeg()).toBeCloseTo(0, 6);
  });
});

describe('the field holds the robot', () => {
  it('stops at the wall instead of driving through it', () => {
    const s = tank();
    s.setMotorPower('leftDrive', 1);
    s.setMotorPower('rightDrive', 1);
    s.advance(20000);
    expect(s.pose.y).toBeCloseTo(FIELD_CM - ROBOT_HALF, 3);
  });

  it('pinned against the wall: the sensor reads the real gap, encoders stop, hitWall is set', () => {
    // Lesson 1 with sleep(10000): half power drives far enough to reach the top wall.
    const s = new Simulation({ robot: 'tank', start: { x: 182.88, y: 30.48, headingDeg: 0 }, withElements: false });
    s.setMotorPower('leftDrive', 0.5);
    s.setMotorPower('rightDrive', 0.5);
    s.advance(2000);
    expect(s.snapshot().hitWall).toBe(false);
    s.advance(8000);
    const travelled = FIELD_CM - ROBOT_HALF - 30.48;
    expect(s.distanceTravelledCm).toBeCloseTo(travelled, 1);
    expect(s.distanceCm()).toBeCloseTo(0, 6);
    expect(s.snapshot().distanceCm).toBeCloseTo(0, 6);
    expect(s.motor('leftDrive')!.ticks).toBeCloseTo(travelled * TICKS_PER_CM, 0);
    expect(s.snapshot().hitWall).toBe(true);

    // Backing off frees it: the notice goes and the encoders count again.
    s.setMotorPower('leftDrive', -0.5);
    s.setMotorPower('rightDrive', -0.5);
    s.advance(1000);
    rest(s);
    expect(s.snapshot().hitWall).toBe(false);
    expect(s.motor('leftDrive')!.ticks).toBeCloseTo((travelled - 50) * TICKS_PER_CM, 0);
    expect(s.distanceCm()).toBeCloseTo(50, 1);
  });

  it('a mecanum robot strafing into a side wall stops counting too', () => {
    const s = new Simulation({ robot: 'mecanum', start: { x: FIELD_CM - ROBOT_HALF - 10, y: 182.88, headingDeg: 0 }, withElements: false });
    s.motor('frontRight')!.reversed = true;
    s.motor('backRight')!.reversed = true;
    // Strafe right: frontLeft and backRight forward, the other two back.
    s.setMotorPower('frontLeft', 1);
    s.setMotorPower('frontRight', -1);
    s.setMotorPower('backLeft', -1);
    s.setMotorPower('backRight', 1);
    s.advance(3000);
    expect(s.pose.x).toBeCloseTo(FIELD_CM - ROBOT_HALF, 6);
    expect(s.snapshot().hitWall).toBe(true);
    const wheelCm = 10 / 0.85; // wheels slip on a strafe, so they turn more than the robot moves
    expect(s.motor('frontLeft')!.ticks).toBeCloseTo(wheelCm * TICKS_PER_CM, -1);
    expect(s.motor('frontRight')!.ticks).toBeCloseTo(-wheelCm * TICKS_PER_CM, -1);
  });

  it('a watch demo can reverse motors, so its readout matches the lesson code', () => {
    const frames = playWatch({
      robot: 'mecanum',
      reverse: ['frontRight', 'backRight'],
      start: { x: 182.88, y: 91.44, headingDeg: 0 },
      withElements: false,
      durationMs: 1000,
      steps: [{ atMs: 0, motors: { frontLeft: 0.4, frontRight: 0.4, backLeft: 0.4, backRight: 0.4 } }],
    });
    const last = frames[frames.length - 1]!.snapshot;
    expect(last.pose.y).toBeGreaterThan(91.44 + 40);
    expect(last.pose.headingDeg).toBeCloseTo(0, 6);
    expect(last.motors['frontRight']!.power).toBe(0.4);
    expect(last.motors['frontRight']!.ticks).toBeGreaterThan(0);
  });

  it('reversed motors report logical power and ticks while the wheels still drive forward', () => {
    const s = mec();
    for (const m of ['frontLeft', 'frontRight', 'backLeft', 'backRight']) s.setMotorPower(m, 0.4);
    s.advance(1000);
    expect(s.pose.y).toBeGreaterThan(182.88 + 40);
    const snap = s.snapshot();
    for (const m of ['frontLeft', 'frontRight', 'backLeft', 'backRight']) {
      expect(snap.motors[m]!.power, m).toBe(0.4);
      expect(snap.motors[m]!.ticks, m).toBeGreaterThan(0);
    }
  });

  it('pushes a game element rather than passing through it', () => {
    const s = new Simulation({ robot: 'mecanum', start: { x: 121.92, y: 60, headingDeg: 0 } });
    s.motor('frontRight')!.reversed = true;
    s.motor('backRight')!.reversed = true;
    const before = s.elements[0]!.y;
    for (const m of ['frontLeft', 'frontRight', 'backLeft', 'backRight']) s.setMotorPower(m, 1);
    s.advance(1000);
    expect(s.elements[0]!.y).toBeGreaterThan(before);
  });
});

describe('determinism', () => {
  it('produces identical state for identical input, which the test tolerances rely on', () => {
    const run = () => {
      const s = new Simulation({ robot: 'mecanum', start: { x: 100, y: 100, headingDeg: 15 } });
      s.setMotorPower('frontLeft', 0.7);
      s.setMotorPower('frontRight', 0.3);
      s.setMotorPower('backLeft', -0.2);
      s.setMotorPower('backRight', 0.9);
      s.advance(3000);
      return JSON.stringify(s.snapshot());
    };
    expect(run()).toBe(run());
  });

  it('advances time only in whole 20 ms ticks', () => {
    const s = tank();
    s.advance(1000);
    expect(s.timeMs).toBe(1000);
    s.advance(30);
    expect(s.timeMs).toBe(1040);
  });
});

describe('angle helpers', () => {
  it('keeps angles in (-180, 180] as the IMU does', () => {
    expect(normalizeDeg(190)).toBeCloseTo(-170, 6);
    expect(normalizeDeg(-190)).toBeCloseTo(170, 6);
    expect(normalizeDeg(180)).toBeCloseTo(180, 6);
    expect(normalizeDeg(360)).toBeCloseTo(0, 6);
  });
});

describe('System.out in a runaway loop', () => {
  it('keeps the newest 2,000 lines and says older ones were dropped', () => {
    const sim = new Simulation();
    for (let i = 0; i < 10_000; i++) sim.println(`line ${i}`);
    expect(sim.output.length).toBe(MAX_LINES);
    const text = sim.outputText();
    expect(text.startsWith('(8000 older lines were dropped')).toBe(true);
    expect(text).toContain('line 9999\n');
    expect(text).not.toContain('line 7999\n');
  });

  it('cuts one line that print() grows forever', () => {
    const sim = new Simulation();
    for (let i = 0; i < 50_000; i++) sim.print('x');
    expect(sim.outputText().length).toBe(MAX_LINE);
  });

  it('leaves short output exactly as printed', () => {
    const sim = new Simulation();
    sim.print('Hello, ');
    sim.println('robot');
    expect(sim.outputText()).toBe('Hello, robot\n');
  });
});

describe('live TeleOp pacing', () => {
  const run = (frameMs: number, seconds: number) => {
    let carry = 0, ticks = 0;
    for (let t = 0; t < seconds * 1000; t += frameMs) { const d = ticksDue(carry, frameMs); carry = d.carryMs; ticks += d.ticks; }
    return ticks;
  };
  it('runs 50 loops a second on a 60 Hz screen and on a 120 Hz screen', () => {
    expect(run(1000 / 60, 10)).toBeGreaterThanOrEqual(499);
    expect(run(1000 / 60, 10)).toBeLessThanOrEqual(501);
    expect(run(1000 / 120, 10)).toBeGreaterThanOrEqual(499);
    expect(run(1000 / 120, 10)).toBeLessThanOrEqual(501);
  });
  it('does not try to catch up after the tab was hidden', () => {
    expect(ticksDue(0, 5_000).ticks).toBe(5);
    expect(ticksDue(0, 5_000).carryMs).toBe(0);
  });
});

describe('watch.json playback', () => {
  it('stops every motor on a step with "motors": {}', async () => {
    const { playWatch } = await import('../src/sim/watch');
    const frames = playWatch({
      robot: 'tank',
      durationMs: 2500,
      steps: [
        { atMs: 0, motors: { leftDrive: 1, rightDrive: 1 } },
        { atMs: 500, motors: {} },
      ],
    });
    const y = (i: number) => frames[i]!.snapshot.pose.y;
    const n = frames.length;
    expect(y(20)).not.toBeCloseTo(y(0), 1);
    expect(y(n - 1)).toBeCloseTo(y(n - 5), 1);
  });
});

describe('the robot has weight', () => {
  it('takes a moment to get up to speed, and rolls a little after the power is cut', () => {
    const s = tank();
    s.motor('leftDrive')!.zeroPower = 'BRAKE';
    s.motor('rightDrive')!.zeroPower = 'BRAKE';
    s.setMotorPower('leftDrive', 1);
    s.setMotorPower('rightDrive', 1);
    s.step();
    expect(s.distanceTravelledCm).toBeLessThan(2 * 0.5); // well under a full-speed 2 cm tick
    s.advance(1000);
    s.setMotorPower('leftDrive', 0);
    s.setMotorPower('rightDrive', 0);
    const cut = s.distanceTravelledCm;
    s.advance(600);
    expect(s.distanceTravelledCm - cut).toBeGreaterThan(3);
    expect(s.distanceTravelledCm - cut).toBeLessThan(10);
    expect(s.isMoving()).toBe(false);
  });

  it('coasts further on FLOAT than on BRAKE', () => {
    const roll = (zp: 'BRAKE' | 'FLOAT') => {
      const s = tank();
      for (const m of ['leftDrive', 'rightDrive']) {
        s.motor(m)!.zeroPower = zp;
        s.setMotorPower(m, 1);
      }
      s.advance(1000);
      for (const m of ['leftDrive', 'rightDrive']) s.setMotorPower(m, 0);
      const cut = s.distanceTravelledCm;
      s.advance(2000);
      return s.distanceTravelledCm - cut;
    };
    expect(roll('FLOAT')).toBeGreaterThan(roll('BRAKE') * 1.5);
  });

  it('starts every motor on FLOAT, as a REV hub does until the code asks for BRAKE', () => {
    expect(tank().motor('leftDrive')!.zeroPower).toBe('FLOAT');
  });

  it('does not move at all below the stall power, as a real drive motor hums and sits', () => {
    const s = tank();
    s.setMotorPower('leftDrive', 0.04);
    s.setMotorPower('rightDrive', 0.04);
    s.advance(2000);
    expect(s.distanceTravelledCm).toBe(0);
    s.setMotorPower('leftDrive', 0.1);
    s.setMotorPower('rightDrive', 0.1);
    s.advance(1000);
    expect(s.distanceTravelledCm).toBeGreaterThan(5);
  });
});
