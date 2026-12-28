import { beforeAll, describe, expect, it } from 'vitest';
import { MAKES, STOCK, type Make } from '../../src/sim/arena/builds';
import { createGame } from '../../src/sim/arena/game';
import type { R } from '../../src/sim/arena/hive';
import { PLACES, type Place } from '../../src/sim/arena/rounds';
import { loadPhysics } from '../../src/sim/arena/world';
import { emptyGamepad } from '../../src/sim/simulation';
import { AUTOS, autoJava, driveJava, type AutoId } from '../../src/ui/arena/presets';

/* Runs autonomous presets and says what they did. Two test files share the robots between them, so they run at
   the same time. */

const quiet = { event: () => undefined, count: () => undefined, phase: () => undefined, over: () => undefined, broke: () => undefined };

function runAuto(R: R, id: AutoId, make: Make, place: Place, side: 'red' | 'blue'): { tips: number; leave: number; park: number; launches: number; wrong: unknown; fouls: number } {
  let wrong: unknown = null;
  const g = createGame(R, { ...quiet, broke: (e) => { wrong ??= e; } }), preset = AUTOS.find((a) => a.id === id)!;
  wrong ??= g.setAuto(autoJava(id)) ?? g.run(driveJava('standard', STOCK[make]));
  g.begin('full', { make, make2: make, level: 'easy', size: 0, side, place, ...(preset.floor ? { floor: true } : {}) });
  const pad = emptyGamepad();
  while (g.ready > 0) g.advance(100, pad);
  while (g.round.phase !== 'driver') g.advance(100, pad);
  const auto = g.arena.score()[side].auto, launches = g.arena.me.launches, fouls = g.arena.referee.calls.length;
  g.free();
  return { ...auto, launches, wrong, fouls };
}


/** Every preset on these robots, each from two places and on both sides. */
export function autosDoWhatTheySay(robots: readonly Make[]): void {
  let R: R;
  beforeAll(async () => { R = await loadPhysics(); });
  describe('auto presets', { timeout: 60_000 }, () => {
    for (const make of robots) for (const [n, preset] of AUTOS.entries()) it(`${preset.name} on ${make}`, () => {
      for (const side of ['red', 'blue'] as const) {
        const place = PLACES[(MAKES.indexOf(make) + n + (side === 'red' ? 0 : 2)) % 4]!;
        expect(runAuto(R, preset.id, make, place, side), `${place} ${side}`).toMatchObject({ wrong: null, fouls: 0, ...{
          park: { leave: 3, park: 5, tips: 0, launches: 0 }, one: { leave: 3, park: 5, tips: 1, launches: 4 }, collect: { leave: 3, park: 5, tips: 1, launches: 4 },
          two: { leave: 3, tips: 2 }, none: { leave: 0, park: 0, tips: 0, launches: 0 }, mine: {} }[preset.id] });
      }
    });
  });
}
