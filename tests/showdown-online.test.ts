import { describe, expect, it } from 'vitest';
import { fighterOf, feelOf, GuestEnd, HostEnd, packMoment, pickFor, readMoment } from '../src/net/showdown';
import { fair, LIMITS, readTalk, type Play } from '../src/net/talk';
import { readPads } from '../src/net/wire';
import { STOCK } from '../src/sim/arena/builds';
import { Brain } from '../src/sim/showdown/brain';
import { REST, Showdown, type Ev, type Hands } from '../src/sim/showdown/game';
import { FEEL_IDS, FIGHTERS } from '../src/sim/showdown/rules';

const base = { spec: STOCK.quick, auto: 'one', drive: 'standard' } as const;
const play: Play = { n: 1, seed: 77, kind: 'arcade', host: pickFor('heavy', 'C', base), guest: pickFor('thief', 'A', base) };
/** Both ends, with messages that take a while. */
function match(ms: number, rough: number, hands: (t: number, g: Showdown) => Hands, each?: (t: number, h: HostEnd, g: GuestEnd) => void, most = 400) {
  let now = 0, luck = 3; const air: { at: number; to: 'h' | 'g'; b: ArrayBuffer }[] = [], last = { h: 0, g: 0 };
  const chance = () => (luck = (luck * 48271) % 2147483647) / 2147483647, sizes: number[] = [], events: Record<'h' | 'g', Ev[]> = { h: [], g: [] };
  const put = (to: 'h' | 'g') => (b: ArrayBuffer) => { sizes.push(b.byteLength); last[to] = Math.max(last[to], now + ms + chance() * rough); air.push({ at: last[to], to, b }); };
  const h = new HostEnd(play, put('g')), g = new GuestEnd(play, put('h'), () => now), brain = new Brain('red', 'medium', 5);
  while (now < most * 1000 && !(h.game.phase === 'done' && g.game.phase === 'done')) {
    now += 1000 / 60;
    while (air.length && air[0]!.at <= now) { const m = air.shift()!; if (m.to === 'h') h.heard(readPads(m.b)!); else g.heard(m.b); air.sort((a, b) => a.at - b.at); }
    if (h.game.phase !== 'done') { h.step(brain.read(h.game)); events.h.push(...h.game.events); } else h.frame(false, 1e12);
    if (g.game.phase !== 'done') { g.step(hands(now / 1000, g.game)); events.g.push(...g.game.events); }
    each?.(now / 1000, h, g);
  }
  return { h, g, sizes, events, now };
}

describe('Showdown with an online friend', () => {
  it('says the robot and the feel in words the server already knows', () => {
    for (const who of FIGHTERS) for (const feel of FEEL_IDS) {
      const say = readTalk(JSON.stringify({ t: 'say', pick: pickFor(who, feel, base), ready: 0, hold: false, react: [0, 0] }))!, p = fair('arcade', (say as { pick: Play['host'] }).pick);
      expect([fighterOf(p), feelOf(p)]).toEqual([who, feel]);
    }
  });
  it('reads back what it packed, and nothing that was cut, longer or changed', () => {
    const g = new Showdown({ feel: 'A', red: 'fast', blue: 'long', seed: 4 }), a = new Brain('red', 'hard', 1), b = new Brain('blue', 'hard', 2); const all: Ev[] = []; let count = 0;
    for (let i = 0; i < 3000; i++) {
      g.step(a.read(g), b.read(g)); all.push(...g.events); count += g.events.length;
      if (i % 50) continue;
      const raw = packMoment(g, 1, i, Math.max(-1, i - 3), false, { count, last: all }), m = readMoment(raw)!;
      expect(raw.byteLength).toBeLessThan(LIMITS.wire); expect(m).not.toBeNull(); expect(m.ack).toBe(Math.max(-1, i - 3)); expect(m.phase).toBe(g.phase);
      expect(m.bots.red.x).toBeCloseTo(g.bots.red.x, 3); expect(m.bots.blue.held).toEqual(g.bots.blue.held); expect(m.balls.map((q) => q.at)).toEqual(g.balls.map((q) => q.at)); expect(m.events.last.map((e) => e.k)).toEqual(all.slice(-24).map((e) => e.k));
      expect(readMoment(raw.slice(0, raw.byteLength - 1))).toBeNull(); const more = new Uint8Array(raw.byteLength + 1); more.set(new Uint8Array(raw)); expect(readMoment(more.buffer)).toBeNull();
      const bad = new Uint8Array(raw.slice(0)); bad[7] = 9; expect(readMoment(bad.buffer)).toBeNull();
    }
  });
  it('ends the same for both, and the friend hears of everything that counts', () => {
    const brain = new Brain('blue', 'medium', 9), { h, g, sizes, events, now } = match(45, 25, (_, game) => brain.read(game));
    expect(g.game.phase).toBe('done'); expect(g.game.wins).toEqual(h.game.wins); expect(g.game.winner).toBe(h.game.winner);
    for (const k of ['tip', 'round', 'overtime', 'gold', 'hit', 'took', 'match', 'replay', 'go'] as const) expect(events.g.filter((e) => e.k === k).length, k).toBe(events.h.filter((e) => e.k === k).length);
    expect(Math.max(...sizes)).toBeLessThan(LIMITS.wire); expect(sizes.length / 2 / (now / 1000)).toBeLessThan(LIMITS.perSecond - 5);
  });
  it('moves my own robot at once, and rarely has to correct it', () => {
    let moved = -1; const steps: number[] = []; let x = 0, z = 0;
    const { g } = match(60, 30, (t) => (t < 3 ? REST : { ...REST, x: Math.sin(t), z: Math.cos(t * 0.7), boost: t % 4 < 0.1 }), (t, _h, g) => {
      const b = g.game.bots.blue; if (moved < 0 && t > 3 && Math.hypot(b.vx, b.vz) > 0.1) moved = t - 3;
      if (t > 3.5 && g.game.phase === 'play' && b.spin <= 0 && b.stun <= 0) steps.push(Math.hypot(b.x - x, b.z - z)); ({ x, z } = b);
    }, 40);
    expect(moved).toBeLessThan(0.15);
    const sorted = [...g.moved].sort((a, b) => a - b); expect(sorted[Math.floor(sorted.length * 0.8)]!).toBeLessThan(0.05);
    expect([...steps].sort((a, b) => a - b)[Math.floor(steps.length * 0.99)]!).toBeLessThan(0.14);
  });
  it('waits when it is told that the match stands still, and goes on after it', () => {
    let held = false; const at: number[] = [];
    match(30, 5, () => REST, (t, h, g) => { if (t > 6 && t < 6.2 && !held) { held = true; h.frame(true, 1e12); } if (t > 6.3) at.push(g.game.clock); }, 9);
    expect(at.at(-1)!).toBeGreaterThan(at[0]!);
  });
  it('shows the end of a round again, on both sides', () => {
    let seen = 0; match(30, 10, () => REST, (_, h, g) => { for (const e of [h, g]) if (e.game.events.some((v) => v.k === 'replay')) { const again = e.again(); let n = 0; const all: Ev[] = []; while (again.step()) { n++; all.push(...again.game.events); } expect(n).toBeGreaterThan(120); expect(all.some((v) => v.k === 'round')).toBe(true); seen++; } }, 200);
    expect(seen).toBeGreaterThanOrEqual(2);
  });
});
