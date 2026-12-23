import { describe, expect, it } from 'vitest';
import { Drivetrain, FREE_RIM } from '../src/sim/drivetrain';
import { Simulation } from '../src/sim/simulation';

/* The robot with weight, used by free driving. Loose bounds: this holds the feel, not exact numbers. */

const ask = (fl: number, fr: number, bl: number, br: number, coast = false) => [fl, fr, bl, br].map((power) => ({ power, coast, steady: false }));
function drive(t: Drivetrain, powers: ReturnType<typeof ask>, seconds: number) {
  let v = { forward: 0, right: 0, turn: 0 };
  const went = { forward: 0, right: 0, turn: 0 };
  for (let i = 0; i < seconds * 50; i++) { v = t.step(powers, 0.02); went.forward += v.forward * 0.02; went.right += v.right * 0.02; went.turn += v.turn * 0.02; }
  return { v, went };
}

describe('the robot with weight', () => {
  it('takes time to reach top speed, and never passes what the motor can do', () => {
    const t = new Drivetrain();
    const early = drive(t, ask(1, 1, 1, 1), 0.1).v.forward;
    const top = drive(t, ask(1, 1, 1, 1), 2).v.forward;
    expect(early).toBeLessThan(top * 0.6);
    expect(top).toBeGreaterThan(1.2);
    expect(top).toBeLessThan(FREE_RIM * (12.8 / 12));
  });

  it('slides sideways more slowly than it drives, and turns a little while it does', () => {
    const top = drive(new Drivetrain(), ask(1, 1, 1, 1), 2).v.forward;
    const side = drive(new Drivetrain(), ask(1, -1, -1, 1), 2);
    expect(side.v.right / top).toBeGreaterThan(0.65);
    expect(side.v.right / top).toBeLessThan(0.92);
    const degrees = Math.abs((side.went.turn * 180) / Math.PI);
    expect(degrees).toBeGreaterThan(0.5);
    expect(degrees).toBeLessThan(25);
  });

  it('spins its wheels when it launches off the line, and the battery sags', () => {
    const t = new Drivetrain();
    drive(t, ask(1, 1, 1, 1), 0.06);
    expect(Math.max(...t.slip)).toBeGreaterThan(0.1);
    expect(t.volts).toBeLessThan(12);
  });

  it('stops sooner on BRAKE than on FLOAT, and does stop', () => {
    const stop = (coast: boolean) => { const t = new Drivetrain(); drive(t, ask(1, 1, 1, 1), 1); const r = drive(t, ask(0, 0, 0, 0, coast), 6); return [r.went.forward, r.v.forward] as const; };
    const [brake, brakeEnd] = stop(false);
    const [float, floatEnd] = stop(true);
    expect(brake).toBeLessThan(float);
    expect(brake).toBeGreaterThan(0.05);
    expect([brakeEnd, floatEnd]).toEqual([0, 0]);
  });

  it('slides along a wall instead of sticking to it, and never goes through', () => {
    const sim = new Simulation({ robot: 'club', weight: true, corners: true, game: { name: 'biobuzz', period: 'driver' }, start: { x: 40, y: 150, headingDeg: 30 } });
    // The right-hand motors are bolted on mirrored, so forward is a minus there.
    for (const [n, p] of [['frontLeft', 0.8], ['backLeft', 0.8], ['frontRight', -0.8], ['backRight', -0.8]] as const) sim.setMotorPower(n, p);
    let least = Infinity;
    for (let i = 0; i < 100; i++) { sim.step(); least = Math.min(least, sim.pose.x); }
    expect(least).toBeGreaterThan(3 + 22.8);
    expect(sim.pose.y).toBeGreaterThan(200);
  });

  it('gives the same drive every time', () => {
    const run = () => { const t = new Drivetrain(); drive(t, ask(0.7, -0.2, 0.3, 0.9), 1); return [...t.rims, t.volts]; };
    expect(run()).toEqual(run());
  });
});
