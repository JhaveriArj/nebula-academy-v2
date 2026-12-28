import { expect, it } from 'vitest';
import { LIMITS, type Kind, type Play } from '../../src/net/talk';
import { STOCK } from '../../src/sim/arena/builds';
import { match, rest } from './online';

const play = (kind: Kind, n = 1): Play => ({ n, seed: 5, kind, host: { spec: STOCK.quick, auto: 'one', drive: 'standard' }, guest: { spec: STOCK.steady, auto: 'two', drive: 'standard' } });
/** Hands that change their mind about every half second. */
const hands = (k: number) => (t: number) => { const n = Math.floor(t * 1.6 + k * 3), r = (s: number) => { const v = Math.sin((n + 1) * s * 12.9898 + k * 78.2) * 43758.5; return (v - Math.floor(v)) * 2 - 1; }; return { ...rest(), left_stick_x: r(1) * 0.8, left_stick_y: -r(2), right_stick_x: r(3) * 0.6, right_trigger: r(4) > 0.3 ? 1 : 0 }; };
type Out = Awaited<ReturnType<typeof match>>;
/** Centimetres that each robot moved in one picture beyond what its own speed explains. */
const jumps = (m: Out) => m.seen.slice(1).map((b, i) => { const a = m.seen[i]!; return Math.max(0, Math.hypot(b.x - a.x, b.z - a.z) - Math.max(a.speed, b.speed) / 60) * 100; });
const theirs = (m: Out) => m.seen.slice(1).map((b, i) => { const a = m.seen[i]!; return Math.hypot(b.hx - a.hx, b.hz - a.hz) * 100; });


/** Whole matches on four kinds of bad connection. Each kind of match has its own test file, so they run side by side. */
export function wholeMatches(kind: Kind): void {
  const nets = [{ ms: 50, rough: 15, lost: 0.02 }, { ms: 100, rough: 25, lost: 0.02 }, { ms: 200, rough: 40, lost: 0.02 }, { ms: 60, rough: 20, lost: 0.02, late: true }];
  // The real match is twice as long, so it runs on the middle one and on the roughest. Arcade runs on all four.
  it.each(kind === 'match' ? [nets[1]!, nets[3]!] : nets)(`${kind} ends with one score and no jumps: %o`, async (net) => {
    const m = await match(play(kind), net, { host: hands(1), guest: hands(2) }, 170);
    expect([m.over, m.guestOver]).toEqual([true, true]);
    expect(m.score.guest).toEqual(m.score.host);
    expect(m.calls.guest).toEqual(m.calls.host);
    expect(m.score.host.red.total + m.score.host.blue.total).toBeGreaterThan(0);
    if (kind === 'arcade') for (const w of ['red', 'blue'] as const) for (const k of ['points', 'tips', 'balls', 'hits', 'took'] as const) expect(m.battle.guest![w][k]).toBe(m.battle.host![w][k]);
    expect(Math.max(...jumps(m))).toBeLessThan(5);
    expect(Math.max(...theirs(m))).toBeLessThan(12);
    expect(m.bytes).toBeLessThan(LIMITS.wire);
    expect(m.perSecond / 2).toBeLessThan(LIMITS.perSecond - 5);
    m.free();
  }, 60_000);
}
