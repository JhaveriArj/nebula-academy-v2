import { beforeAll, describe, expect, it } from 'vitest';
import words from '../content/arena/arena.json';
import { BATTLE, FIGHTERS, PADS, POWERS, type Power } from '../src/sim/arena/battle';
import { type Make } from '../src/sim/arena/builds';
import type { R } from '../src/sim/arena/hive';
import { battleTip } from '../src/ui/arena/battleCard';
import { makeRival, SKILLS } from '../src/sim/arena/rival';
import { Round, setupFor } from '../src/sim/arena/rounds';
import { Arena, loadPhysics, type Setup } from '../src/sim/arena/world';

/* Battle is our own game. These tests hold its rules, and that no robot is much better than another. */

let R: R;
beforeAll(async () => { R = await loadPhysics(); });
const wheels = (power: number) => [0, 1, 2, 3].map(() => ({ power, coast: false, steady: true }));
const still = { intake: 0, feeder: 0, flywheel: 0 };
const run = (a: Arena, s: number, power = 0) => { for (let i = 0; i < s * 50; i++) a.tick(wheels(power), still); };
/** Red looks at a blue robot that stands still, this far away. */
function face(apart: number, make: Make = 'quick', make2: Make = 'quick', more: Partial<Setup> = {}): Arena {
  return new Arena(R, { battle: true, bare: true, noFlowers: true, make, start: { x: -1.2, z: 1.4, heading: 0 }, preload: 0, others: [{ who: 'blue', make: make2, start: { x: -1.2, z: 1.4 - apart, heading: 0 }, preload: 4 }], ...more });
}
const give = (a: Arena, who: 'red' | 'blue', power: Power) => { Object.assign(a.battle![who], { power, powerS: BATTLE.lastsS, mega: power === 'mega' ? BATTLE.megaBalls : 0 }); };

describe('Battle: hits', () => {
  it('a very hard hit knocks balls out and stuns for 2 seconds, and then nobody can hurt that robot for 3', () => {
    const a = face(1.9);
    run(a, 1.6, 1);
    const hit = a.battle!.all.find((e) => e.kind === 'stun')!;
    expect(hit.who).toBe('blue');
    expect(a.robots[1]!.held.length).toBeLessThan(4);
    const { stunned } = a.battle!.blue;
    expect(stunned).toBe(1);
    run(a, 2.1 - (a.timeS - hit.t));
    expect(a.robots[1]!.perk.stun).toBe(0);
    expect(a.robots[1]!.perk.shield).toBe(true);
    run(a, 3.1);
    expect(a.robots[1]!.perk.shield).toBe(false);
  });
  it('a gentle push does nothing', () => { const a = face(0.6); run(a, 1.5, 0.15); expect(a.battle!.all.filter((e) => e.kind === 'hit' || e.kind === 'stun')).toEqual([]); expect(a.robots[1]!.held.length).toBe(4); });
  it('a shield stops a hit', () => { const a = face(1.9); give(a, 'blue', 'shield'); run(a, 1.6, 1); expect(a.battle!.all.some((e) => e.kind === 'blocked')).toBe(true); expect(a.robots[1]!.held.length).toBe(4); });
  it('a robot with a magnet drops twice as many balls', () => { const a = face(1.9); give(a, 'blue', 'magnet'); run(a, 1.6, 1); expect(a.battle!.all.find((e) => e.balls)!.balls).toBe(4); });
  it('a hit takes the mega launch away', () => { const a = face(1.9); give(a, 'blue', 'mega'); run(a, 1.6, 1); expect(a.battle!.blue.power).toBeNull(); expect(a.battle!.blue.mega).toBe(0); });
  it('a fast robot is hit harder', () => {
    const force = (p: Power | null) => { const a = face(1.2); if (p) give(a, 'blue', p); run(a, 1.4, 0.8); return a.battle!.all.find((e) => e.force)!.force!; };
    expect(force('speed')).toBeGreaterThan(force(null) * 1.15);
  });
});

describe('Battle: power-ups', () => {
  it('one comes to the middle every 15 seconds, as far from each side, and driving onto it takes it', () => {
    for (const p of PADS) expect(p.x).toBe(0);
    const a = face(2.4);
    run(a, 14.9); expect(a.battle!.waiting).toBeNull();
    run(a, 0.2); expect(POWERS).toContain(a.battle!.waiting!.power);
    a.me.body.setTranslation({ x: a.battle!.waiting!.x, y: a.me.y, z: a.battle!.waiting!.z }, true);
    run(a, 0.1);
    expect(a.battle!.waiting).toBeNull();
    expect(a.battle!.red.power).not.toBeNull();
  });
  it('lasts longer for the robot that is behind', () => {
    const a = face(2.4); run(a, 1); a.battle!.blue.points = 30; a.battle!.waiting = { power: 'speed', x: a.me.x, z: a.me.z, since: 0 }; run(a, 0.02);
    expect(a.battle!.red.powerS).toBeCloseTo(BATTLE.lastsS * BATTLE.longer, 1);
  });
  it('a magnet brings a loose ball to the front, and speed makes a robot faster', () => {
    const near = (p: Power | null) => { const a = face(2.4, 'quick', 'quick', { loose: [[-0.7, 1.0]], bare: false }); const b = a.balls.find((o) => o.at === 'free' && Math.hypot(o.p.x + 0.7, o.p.z - 1) < 0.05)!; if (p) give(a, 'red', p); run(a, 1); return Math.hypot(b.p.x - a.me.x, b.p.z - (a.me.z - 0.2)); };
    expect(near('magnet')).toBeLessThan(near(null) - 0.2);
    const far = (p: Power | null) => { const a = face(2.6, 'steady', 'quick'); if (p) give(a, 'red', p); run(a, 0.9, 0.6); return 1.4 - a.me.z; };
    expect(far('speed')).toBeGreaterThan(far(null) * 1.15);
  });
  it('each has a name, says what it does, and says how to beat it', () => { expect(words.battle.powers.map((p) => p.id)).toEqual(POWERS); for (const p of words.battle.powers) expect(p.does && p.counter).toBeTruthy(); });
});

describe('Battle: points', () => {
  const score = (at: number, power?: Power) => {
    const a = new Arena(R, setupFor('battle', { make: 'quick', make2: 'quick', level: 'easy' })), b = a.battle!;
    b.clock = at; if (power) give(a, 'red', power);
    a.events = [{ kind: 'in', at: { x: 0, y: 1, z: 0 }, who: 'red', by: 0 }, { kind: 'tip', at: { x: 0, y: 1, z: 0 }, who: 'red' }];
    b.after(0.02);
    return b.red.points;
  };
  it('a ball and a TIP count, and count double in the last 20 seconds', () => { expect(score(10)).toBe(BATTLE.ball + BATTLE.tip); expect(score(75)).toBe(2 * (BATTLE.ball + BATTLE.tip)); });
  it('a mega ball is worth three', () => {
    const a = new Arena(R, setupFor('battle', { make: 'quick', make2: 'quick', level: 'easy', seed: 3 }));
    a.me.mind = makeRival(SKILLS.hard, 5, 'battle'); give(a, 'red', 'mega');
    while (a.battle!.red.balls === 0 && a.timeS < 20) a.tick(wheels(0), still);
    expect(a.battle!.red.points).toBe(BATTLE.ball * BATTLE.megaTimes);
  });
  it('says it is not the FTC game', () => { expect(words.battle.fun).toBe('Battle is for fun. These are not FTC rules.'); expect(words.modes.find((m) => m.id === 'battle')!.says).toContain(words.battle.fun); });
});

describe('Battle: the tip after a round', () => {
  const me = { stunned: 0 } as Parameters<typeof battleTip>[1], java = 'double driveSpeed = 1.0;\n double turnSpeed = 0.55;\n double slowSpeed = 0.35;\n double extraThrow = 1.07;';
  const tip = (misses: object, launched = 20, more = {}, source = java) => battleTip({ launched, misses } as Parameters<typeof battleTip>[0], { ...me, ...more }, source);
  it('starts from the number that is in the player’s program now', () => {
    expect(tip({ fast: 4 })).toContain('extraThrow is 1.07. Try 1.04');
    expect(tip({ slow: 4 }, 20, {}, java.replace('1.07', '1.01'))).toContain('extraThrow is 1.01. Try 1.04');
    expect(tip({ left: 4 })).toContain('turnSpeed is 0.55. Try 0.45');
    expect(tip({}, 20, { stunned: 2 })).toContain('stunned 2 times');
    expect(tip({}, 20, { stunned: 2 })).toContain('slowSpeed is 0.35. Try 0.5');
    expect(tip({}, 5)).toContain('turnSpeed is 0.55. Try 0.65');
    expect(tip({})).toContain('driveSpeed is 1. Try 0.9');
  });
  it('does not say the same thing twice in a row, or that you drove well when you lost', () => {
    const say = (won: boolean, before = '') => battleTip({ launched: 20, misses: {} } as Parameters<typeof battleTip>[0], me, java, won, before)!;
    expect(say(false)).not.toContain('driving well');
    expect(say(false, say(false))).not.toBe(say(false));
    expect(say(true, say(true))).not.toBe(say(true));
  });
  it('says nothing about a number that is not there', () => { expect(tip({ fast: 4 }, 20, {}, 'double power = 0.5;')).toBeNull(); });
});

/* 300 computer battles are run by hand before a change to TUNE. BATTLES=300 npx vitest run tests/battle.test.ts */
describe('Battle: whole battles', () => {
  const many = Number(process.env.BATTLES ?? 3), from = Number(process.env.BATTLES_FROM ?? 1);
  it(`${many} battles end, no ball is lost, and the same seed gives the same battle`, async () => {
    const pairs = FIGHTERS.flatMap((p) => FIGHTERS.filter((q) => q !== p).map((q) => [p, q] as const)), won: Record<(typeof FIGHTERS)[number], number> = { quick: 0, steady: 0, turret: 0 }, of = { ...won };
    const play = (s: number) => {
      const [make, make2] = pairs[s % pairs.length]!, a = new Arena(R, setupFor('battle', { make, make2, level: 'medium', seed: s })), r = new Round('battle');
      a.me.mind = makeRival(SKILLS.medium, s * 10 + 9, 'battle');
      while (!r.over) { a.tick(wheels(0), still); r.after(a, 0.02, true); }
      const { red, blue } = a.battle!, out = { red: red.points, blue: blue.points, balls: a.balls.length, lost: a.balls.filter((b) => !Number.isFinite(b.p.x) || b.p.y < -0.05).length, clock: r.clock, make, make2 };
      a.free();
      return out;
    };
    for (let s = from; s < from + many; s++) {
      // A breath between battles, so the test runner does not think it has hung.
      await new Promise((r) => setTimeout(r));
      const r = play(s);
      expect(r.clock).toBeCloseTo(BATTLE.lengthS, 0);
      expect(r.lost).toBe(0);
      expect(r.red + r.blue).toBeGreaterThan(0);
      if (s === from) expect(play(s)).toEqual(r);
      of[r.make]++; of[r.make2]++;
      if (r.red === r.blue) { won[r.make] += 0.5; won[r.make2] += 0.5; } else won[r.red > r.blue ? r.make : r.make2]++;
    }
    // Fewer than this is too few to say anything about who is better.
    if (many >= 300) for (const m of FIGHTERS) { expect(won[m] / of[m], m).toBeGreaterThanOrEqual(0.45); expect(won[m] / of[m], m).toBeLessThanOrEqual(0.55); }
  }, 1_200_000);
});
