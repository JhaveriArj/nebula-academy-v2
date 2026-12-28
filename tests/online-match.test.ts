import { describe, expect, it } from 'vitest';
import { PadLine } from '../src/net/host';
import type { Play } from '../src/net/talk';
import { STOCK } from '../src/sim/arena/builds';
import { emptyGamepad } from '../src/sim/simulation';
import { match, rest } from './helpers/online';

/* A whole online match with both ends here, over a network that is slow, uneven and loses messages.
   scripts/test-online.mjs does the same with two real browsers and the real server. */

const play = (n = 1): Play => ({ n, seed: 5, kind: 'match', host: { spec: STOCK.quick, auto: 'one', drive: 'standard' }, guest: { spec: STOCK.steady, auto: 'two', drive: 'standard' } });

/** Seconds until people drive: the count, 30 of auto and the 8 between. */
const START = 43;

describe('an online match', () => {
  it('moves your own robot at once, however far away the match is', async () => {
    const pushed = { at: 0, moved: 0, x: 0, z: 0 };
    const m = await match(play(), { ms: 200, lost: 0 }, { host: () => rest(), guest: (t) => (t > START ? { ...rest(), left_stick_y: -1 } : rest()) }, START + 0.6, (t, _, g) => { const { x, z } = g.arena.me; if (t <= START) Object.assign(pushed, { at: t, x, z }); else if (!pushed.moved && Math.hypot(x - pushed.x, z - pushed.z) > 0.01) pushed.moved = t; });
    // The way there and back takes 400 ms. The robot has moved a centimetre long before that.
    expect(pushed.moved).toBeGreaterThan(START);
    expect((pushed.moved - pushed.at) * 1000).toBeLessThan(170);
    m.free();
  });
});

describe('the friend’s controls', () => {
  const pad = (y: number) => ({ ...emptyGamepad(), left_stick_y: y });
  it('are used once each and in order, whatever is lost or comes twice', () => {
    const line = new PadLine();
    line.add({ n: 1, last: 2, pads: [pad(0), pad(0.1), pad(0.2)] });
    line.add({ n: 1, last: 4, pads: [pad(0.2), pad(0.3), pad(0.4)] });
    line.add({ n: 1, last: 2, pads: [pad(-1), pad(-1), pad(-1)] });
    expect([0, 1, 2, 3, 4].map(() => line.next().left_stick_y)).toEqual([0, 0.1, 0.2, 0.3, 0.4]);
  });
  it('let go when nothing comes for half a second, and never run ahead of the clock', () => {
    const line = new PadLine();
    line.add({ n: 1, last: 0, pads: [pad(1)] });
    expect(line.next().left_stick_y).toBe(1);
    for (let i = 0; i < 25; i++) expect(line.next().left_stick_y).toBe(1);
    expect(line.next().left_stick_y).toBe(0);
    line.add({ n: 1, last: 4_000_000, pads: [pad(1)] });
    expect(line.next().left_stick_y).toBe(0);
  });
});
