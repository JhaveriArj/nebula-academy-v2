import { describe, expect, it } from 'vitest';
import { Brain, type Skill } from '../src/sim/showdown/brain';
import { REST, Showdown, TICK, type Ev, type Hands, type Setup } from '../src/sim/showdown/game';
import { FEEL_IDS, FEELS, FIELD, FIGHTERS, ROSTER, RULES, SIDES, type FeelId, type FighterId } from '../src/sim/showdown/rules';

/* The rules of Showdown, and what the computer players make of them. scripts/showdown-balance.ts plays many more. */
const game = (more: Partial<Setup> = {}): Showdown => new Showdown({ feel: 'C', red: 'fast', blue: 'fast', seed: 5, ...more });
const hands = (more: Partial<Hands> = {}): Hands => ({ ...REST, ...more });
/** Runs to the start of play. */
const playing = (g: Showdown): Showdown => { while (g.phase === 'ready') g.step(REST, REST); for (const q of g.balls) if (q.at === 'floor') q.at = 'off'; return g; };
const run = (g: Showdown, s: number, red: Hands = REST, blue: Hands = REST): Ev[] => { const all: Ev[] = []; for (let i = 0; i < s * 60; i++) { g.step(red, blue); all.push(...g.events); } return all; };
const kinds = (all: Ev[]) => new Set(all.map((e) => e.k));
function whole(feel: FeelId, red: FighterId, blue: FighterId, seed: number, skill: Skill = 'medium') {
  const g = new Showdown({ feel, red, blue, seed }), a = new Brain('red', skill, seed), b = new Brain('blue', skill, seed), rounds: number[] = [], all: Ev[] = [];
  const LIVE = new Set<Ev['k']>(['fire', 'hit', 'steal', 'pick', 'took', 'power', 'gold', 'clash', 'guard', 'blocked', 'in']);
  let quiet = 0, last = 0, tip = 0;
  for (let i = 0; i < 60 * 600 && g.phase !== 'done'; i++) {
    g.step(a.read(g), b.read(g));
    for (const e of g.events) { all.push(e); if (LIVE.has(e.k) && g.phase === 'play') { quiet = Math.max(quiet, g.clock - last); last = g.clock; } if (e.k === 'round') { rounds.push(g.clock); last = 0; } if (e.k === 'tip' && !tip) tip = g.clock; if (e.k === 'go') last = 0; }
  }
  return { g, rounds, all, quiet, tip };
}

describe('Showdown', () => {
  it('ends after two rounds are won, and a round after three tips or one golden ball', () => {
    for (const feel of FEEL_IDS) {
      const { g, all } = whole(feel, 'fast', 'heavy', 3);
      expect(g.phase).toBe('done'); expect(Math.max(g.wins.red, g.wins.blue)).toBe(RULES.rounds);
      let tips = { red: 0, blue: 0 };
      for (const e of all) { if (e.k === 'tip') tips[e.side]++; if (e.k === 'round') { expect(e.gold || tips[e.side] === RULES.tips).toBe(true); tips = { red: 0, blue: 0 }; } }
    }
  });
  it('plays the same match again from the same seed and the same hands', () => {
    const a = whole('B', 'thief', 'long', 9), b = whole('B', 'thief', 'long', 9);
    expect(b.all).toEqual(a.all); expect(b.g.ticks).toBe(a.g.ticks);
  });
  it('drives where the stick points, quickly, and stops quickly', () => {
    for (const feel of FEEL_IDS) {
      const g = playing(game({ feel })), b = g.bots.red;
      Object.assign(b, { x: -1.3, z: 1.2 }); g.bots.blue.x = 1.5; g.bots.blue.z = -1.5;
      run(g, 0.5, hands({ x: 1 }));
      expect(b.vx).toBeGreaterThan(FEELS[feel].top * 0.55); expect(Math.sin(b.heading)).toBeLessThan(-0.9);
      const x = b.x; run(g, 0.7);
      expect(Math.hypot(b.vx, b.vz)).toBeLessThan(feel === 'A' ? 1 : 0.35); expect(b.x - x).toBeLessThan(feel === 'A' ? 1.5 : 0.9);
    }
  });
  it('has three feels that are far apart, and not the same one with other numbers', () => {
    const glide = FEEL_IDS.map((feel) => { const g = playing(game({ feel })), b = g.bots.red; Object.assign(b, { x: -1.4, z: 1.2 }); g.bots.blue.z = -1.5; run(g, 0.45, hands({ x: 1 })); const x = b.x; run(g, 1); return b.x - x; });
    expect(glide[0]!).toBeGreaterThan(glide[1]! * 1.8);
    expect(FEELS.A.boosts).toBe(2); expect(FEELS.B.windS).toBeGreaterThan(0.1); expect(FEELS.B.shock).toBeGreaterThan(0); expect(FEELS.C.shock).toBe(0);
  });
  it('lets go of LAUNCH to fire, but keeps the balls when the shot cannot go in', () => {
    const g = playing(game()), b = g.bots.red;
    const up = g.hives.red.up;
    Object.assign(b, { x: g.hiveX('red'), z: -up * 1.2 });
    const n = b.held.length; let all = run(g, 0.3, hands({ launch: true })); all = [...all, ...run(g, 0.2)];
    expect(all).toContainEqual({ k: 'cant', side: 'red', why: 'side' }); expect(b.held).toHaveLength(n);
    Object.assign(b, { x: g.hiveX('red'), z: up * 1.2, vx: 0, vz: 0 });
    run(g, 0.3, hands({ launch: true })); all = run(g, 0.4);
    expect(kinds(all)).toContain('fire'); expect(b.held).toHaveLength(0);
  });
  it('gives a perfect shot for good timing, and it always goes in', () => {
    const g = playing(game()), b = g.bots.red;
    Object.assign(b, { x: g.hiveX('red'), z: g.hives.red.up * 1.3 });
    const all: Ev[] = [];
    for (let i = 0; i < 120 && !all.some((e) => e.k === 'perfect'); i++) { g.step(hands({ launch: !g.ring(b)?.good }), REST); all.push(...g.events); }
    all.push(...run(g, 1.5));
    expect(kinds(all)).toContain('perfect'); expect(all.filter((e) => e.k === 'in' && e.side === 'red' && e.perfect).length).toBe(all.filter((e) => e.k === 'fire' && e.perfect).length);
  });
  it('knocks the balls out, spins a robot on a wall, and then leaves it alone for two seconds', () => {
    for (const feel of FEEL_IDS) {
      const g = playing(game({ feel, red: 'heavy' })), { red, blue } = g.bots;
      Object.assign(red, { x: 0.6, z: 1.3, held: [] }); Object.assign(blue, { x: 1.2, z: 1.3 });
      const all = [...run(g, 0.05, hands({ x: 1, boost: true })), ...run(g, 0.9, hands({ x: 1 }))];
      expect(all.find((e) => e.k === 'hit')).toMatchObject({ by: 'red', side: 'blue', balls: 2 }); expect(blue.held).toHaveLength(0); expect(kinds(all)).toContain('wall');
      expect(blue.safe).toBeGreaterThan(0.5);
      Object.assign(red, { x: blue.x - 0.6, z: blue.z, energy: 2, dash: 0, stun: 0, vx: 0, vz: 0 });
      expect(kinds([...run(g, 0.03), ...run(g, 0.05, hands({ x: 1, boost: true })), ...run(g, 0.3, hands({ x: 1 }))])).not.toContain('hit');
    }
  });
  it('shakes a ball out of the other HIVE when a robot boosts into its foot', () => {
    const g = playing(game()), b = g.bots.red;
    Object.assign(b, { x: 1.35, z: 0.2, held: [] }); g.bots.blue.z = -1.6; g.hives.blue.load = 3;
    const all = [...run(g, 0.05, hands({ x: -1, boost: true })), ...run(g, 0.4, hands({ x: -1 }))];
    expect(all).toContainEqual({ k: 'bump', side: 'blue', out: true }); expect(g.hives.blue.load).toBe(2);
  });
  it('drops a power-up in the middle every ten seconds, and counts down to it', () => {
    const g = playing(game()); Object.assign(g.bots.red, { x: -1.5, z: 1.5 }); Object.assign(g.bots.blue, { x: 1.5, z: 1.5 });
    const all: [number, Ev][] = []; for (let i = 0; i < 60 * 12; i++) { g.step(REST, REST); for (const e of g.events) all.push([g.clock, e]); }
    expect(all.find(([, e]) => e.k === 'soon')![0]).toBeCloseTo(RULES.powerEveryS - RULES.powerWarnS, 1); expect(all.find(([, e]) => e.k === 'power')![0]).toBeCloseTo(RULES.powerEveryS, 1);
    expect(g.waiting!.x).toBe(0);
  });
  it('lets a shield stop a hit and a freeze', () => {
    const g = playing(game()), { red, blue } = g.bots;
    Object.assign(red, { x: 0.6, z: 1.3, power: 'freeze' }); Object.assign(blue, { x: 1.2, z: 1.3, shield: 3 });
    run(g, 0.05, hands({ power: true })); expect(blue.frozen).toBe(0);
    const all = [...run(g, 0.05), ...run(g, 0.05, hands({ x: 1, boost: true })), ...run(g, 0.4, hands({ x: 1 }))];
    expect(kinds(all)).toContain('guard'); expect(blue.held).toHaveLength(2);
  });
  it('drops one golden ball at 75 seconds, and it ends the round', () => {
    const g = playing(game()), brains = SIDES.map((x) => new Brain(x, 'medium', 4)), all: Ev[] = [];
    g.clock = RULES.overtimeS - 0.1;
    for (let i = 0; i < 60 * 40 && g.phase === 'play'; i++) { g.step(brains[0]!.read(g), brains[1]!.read(g)); all.push(...g.events); expect(g.balls.filter((q) => q.gold && q.at !== 'off').length).toBeLessThanOrEqual(1); }
    expect(all.filter((e) => e.k === 'overtime')).toHaveLength(1); expect(all.filter((e) => e.k === 'gold')).toHaveLength(1);
    expect(all.at(-1)).toMatchObject({ k: 'round', gold: true }); expect(g.clock).toBeLessThan(RULES.overtimeS + RULES.longestS + 1);
  });
  it('gives the one behind a quicker boost', () => {
    const time = (tips: number) => { const g = playing(game()); g.hives.blue.tips = tips; g.bots.red.energy = 0; let n = 0; while (g.bots.red.energy < 1) { g.step(REST, REST); n++; } return n * TICK; };
    expect(time(1)).toBeLessThan(time(0) * 0.85);
  });
  it('keeps everything on the field and every ball in one place', () => {
    const wrong: string[] = [];
    for (const feel of FEEL_IDS) for (const seed of [1, 2, 3]) {
      const g = new Showdown({ feel, red: 'heavy', blue: 'thief', seed }), a = new Brain('red', 'hard', seed), b = new Brain('blue', 'hard', seed);
      for (let i = 0; i < 60 * 80; i++) {
        g.step(a.read(g), b.read(g));
        for (const s of SIDES) { const o = g.bots[s]; if (Math.max(Math.abs(o.x), Math.abs(o.z)) > FIELD.half - FIELD.robot + 0.02 || o.held.length > o.f.carry || o.held.some((k) => g.balls[k]!.at !== 'held')) wrong.push(`${feel} ${seed} ${i} ${s}`); }
        if (g.balls.filter((q) => q.at === 'held').length !== g.bots.red.held.length + g.bots.blue.held.length || g.balls.some((q) => q.at === 'floor' && Math.max(Math.abs(q.x), Math.abs(q.z)) > FIELD.half)) wrong.push(`${feel} ${seed} ${i} balls`);
      }
    }
    expect(wrong).toEqual([]);
  }, 30_000);
  it('gives each robot one strength and one weakness in words', () => { for (const id of FIGHTERS) { expect(ROSTER[id].good.length).toBeGreaterThan(5); expect(ROSTER[id].bad.length).toBeGreaterThan(5); expect(`${ROSTER[id].good} ${ROSTER[id].bad}`).not.toMatch(/simply|just|easy|obviously/i); } });
});

describe('a night of computer matches', () => {
  for (const feel of FEEL_IDS) it(`is fair and lively in ${feel}`, () => {
    const wins: Record<string, [number, number]> = {}; let red = 0, third = 0, n = 0, quiet = 0; const rounds: number[] = [];
    for (let seed = 1; n < 144; seed++) for (const a of FIGHTERS) for (const b of FIGHTERS) {
      if (a === b || n >= 144) continue;
      const r = whole(feel, a, b, seed * 100 + n); n++;
      if (r.g.winner === 'red') red++; if (r.rounds.length === 3) third++;
      rounds.push(...r.rounds); quiet = Math.max(quiet, r.quiet);
      for (const [who, won] of [[a, r.g.winner === 'red'], [b, r.g.winner === 'blue']] as const) { const w = (wins[who] ??= [0, 0]); w[1]++; if (won) w[0]++; }
    }
    // 144 matches are a sample, so these are wider than the goal. 1,000 a feel are in docs/SHOWDOWN.md.
    for (const [who, [w, all]] of Object.entries(wins)) expect(w / all, who).toBeLessThan(0.68);
    expect(Math.abs(red / n - 0.5)).toBeLessThan(0.14); expect(third / n).toBeGreaterThan(0.25);
    const mean = rounds.reduce((x, y) => x + y, 0) / rounds.length; expect(mean).toBeGreaterThan(45); expect(mean).toBeLessThan(75);
    expect(quiet).toBeLessThan(6);
  }, 60_000);
});
