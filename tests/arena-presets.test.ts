import { beforeAll, describe, expect, it } from 'vitest';
import { MAKES, STOCK } from '../src/sim/arena/builds';
import { createGame } from '../src/sim/arena/game';
import type { R } from '../src/sim/arena/hive';
import { loadPhysics } from '../src/sim/arena/world';
import { emptyGamepad, type GamepadState } from '../src/sim/simulation';
import { DRIVING, driveJava, type DriveId } from '../src/ui/arena/presets';

/* Every way of driving has to do what its name says. */

let R: R;
beforeAll(async () => { R = await loadPhysics(); });
const quiet = { event: () => undefined, count: () => undefined, phase: () => undefined, over: () => undefined, broke: () => undefined };

describe('driving presets', () => {
  it('open on every robot', () => {
    for (const make of MAKES) for (const d of DRIVING) {
      const g = createGame(R, quiet);
      expect(g.run(driveJava(d.id, STOCK[make])), `${make} ${d.id}`).toBeNull();
      g.free();
    }
  });
  /** Drives a robot in the middle of nothing and says how it went. */
  function drive(id: DriveId, make: (typeof MAKES)[number], heading: number, pad: Partial<GamepadState>, seconds: number): { up: number; side: number; turned: number; launches: number } {
    const g = createGame(R, quiet);
    expect(g.run(driveJava(id, STOCK[make]))).toBeNull();
    g.careful(DRIVING.find((d) => d.id === id)!.help);
    g.begin('free', { make, make2: make, level: 'easy' }, { bare: true, loose: [], preload: 4, start: { x: -1.2, z: 1.2, heading } });
    const from = { ...g.arena.pose }, hands = { ...emptyGamepad(), ...pad };
    for (let i = 0; i < seconds * 50; i++) g.advance(20, hands);
    const to = g.arena.pose, out = { up: (to.y - from.y) / 100, side: (to.x - from.x) / 100, turned: ((to.headingDeg - from.headingDeg) * Math.PI) / 180, launches: g.arena.me.launches };
    g.free();
    return out;
  }
  it('Beginner is slower than Standard', () => {
    for (const make of MAKES) expect(drive('beginner', make, 0, { left_stick_y: -1 }, 0.8).up, make).toBeLessThan(drive('standard', make, 0, { left_stick_y: -1 }, 0.8).up * 0.85);
  });
  it('Standard and Beginner turn the robot to the HIVE while Launch is held, and Pro does not', () => {
    for (const id of ['standard', 'beginner'] as const) expect(Math.abs(drive(id, 'quick', 0, { right_trigger: 1 }, 1.5).turned), id).toBeGreaterThan(0.4);
    expect(Math.abs(drive('pro', 'quick', 0, { right_trigger: 1 }, 1.5).turned)).toBeLessThan(0.05);
  });
  // This used to expect "up the field", which is only away from you in the chase picture. Drivers stand at the side.
  it('Field-centric goes away from the driver whichever way the robot faces', () => {
    for (const make of MAKES) for (const heading of [0, -Math.PI / 2]) expect(drive('field', make, heading, { left_stick_y: -1 }, 0.8).side, `${make} ${heading}`).toBeGreaterThan(STOCK[make].drive === 'tank' && !heading ? -0.2 : 0.4);
  });
});
