import { beforeAll, describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { loadPhysics } from '../src/sim/arena/world';
import { emptyGamepad } from '../src/sim/simulation';
import { createGame } from '../src/ui/arena/game';
import type { RoundId } from '../src/sim/arena/rounds';

let R: Awaited<ReturnType<typeof loadPhysics>>;
beforeAll(async () => { R = await loadPhysics(); });
const java = (n: string) => readFileSync(new URL(`../content/arena/${n}.java`, import.meta.url), 'utf8');

/** A whole round with a made-up but repeatable driver. What comes back changes if anything on the field does. */
function play(id: RoundId, seconds: number): string {
  const game = createGame(R, { event: () => undefined, count: () => undefined, phase: () => undefined, over: () => undefined, broke: () => undefined });
  game.setAuto(java('auto'));
  game.run(java('driver'));
  game.begin(id, { make: 'quick', make2: 'steady', level: 'hard' });
  const hash = createHash('sha256');
  for (let i = 0; i < seconds * 50; i++) {
    const t = i / 50;
    const pad = { ...emptyGamepad(), left_stick_y: Math.sin(t * 0.9) * -0.9, left_stick_x: Math.sin(t * 0.37), right_stick_x: Math.sin(t * 0.53) * 0.7, right_trigger: t % 7 > 4 ? 1 : 0 };
    game.advance(20, pad);
    if (i % 50 === 0) { const s = game.arena.show(); hash.update(JSON.stringify([s.robots, s.hives, [...s.balls], game.arena.score()])); }
  }
  game.free();
  return hash.digest('hex').slice(0, 16);
}

describe('the engine', () => {
  it('plays out just as it did before it was split into parts', () => {
    expect({ full: play('full', 60), match: play('match', 40), free: play('free', 20) }).toMatchInlineSnapshot(`
      {
        "free": "cdd5adb812fd1d4e",
        "full": "f1e53fae810cec63",
        "match": "1e64852052302091",
      }
    `);
  });
});
