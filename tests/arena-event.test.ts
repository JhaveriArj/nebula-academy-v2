import { describe, expect, it } from 'vitest';
import { catchUp, crewFor, finishKnockout, finishMatch, lineUp, newEvent, nextKnockout, picking, rankings, readEvent, ROUNDS_EACH, schedule, startPlayoffs, workOut, YOU, yourAlliance, type EventState } from '../src/sim/arena/event';
import { corners } from '../src/sim/arena/record';
import { dailyFor } from '../src/sim/arena/daily';
import { advise, blankStats, HEAT } from '../src/sim/arena/stats';

const side = (points: number) => ({ points, clean: points, tips: 2, auto: 10, rp: 1 });
/** Plays a whole event. `wins` says if you win each match. */
function play(seed: number, wins: boolean): EventState {
  let e = catchUp(newEvent(seed));
  const mine = () => { const l = lineUp(e)!, us = side(wins ? 200 : 1), them = side(wins ? 1 : 200); expect(crewFor(l)).toHaveLength(3); return l.who === 'red' ? { red: us, blue: them } : { red: them, blue: us }; };
  for (let i = 0; e.stage === 'quals'; i++) { expect(i).toBeLessThan(ROUNDS_EACH); e = finishMatch(e, mine()); }
  let p = picking(e, null);
  if (p.captain === YOU) p = picking(e, p.free[0]!);
  expect(p.captain).toBeNull();
  e = startPlayoffs(e, p.alliances);
  for (let i = 0; e.stage === 'playoffs'; i++) { expect(i).toBeLessThan(8); e = finishKnockout(e, mine()); }
  return e;
}

describe('an event', () => {
  it('gives all 12 teams 5 matches, never with or against themselves, and no partner twice', () => {
    for (let seed = 1; seed < 6; seed++) {
      const all = schedule(seed), count = new Map<string, number>(), pairs = new Set<string>();
      for (const m of all) { const four = [...m.red, ...m.blue]; expect(new Set(four).size).toBe(4); for (const t of four) count.set(t, (count.get(t) ?? 0) + 1); for (const p of [m.red, m.blue]) pairs.add([...p].sort().join()); }
      expect([...count.values()]).toEqual(new Array(12).fill(ROUNDS_EACH));
      expect(pairs.size).toBe(all.length * 2);
    }
  });
  it('makes you a captain when you win every match, and a champion when you keep winning', () => {
    for (let seed = 1; seed < 8; seed++) { const e = play(seed, true); expect(yourAlliance(e)).toBeGreaterThanOrEqual(0); expect(e.champion, String(seed)).toBe(yourAlliance(e)); }
  });
  it('finishes when you lose every match, and an ALLIANCE is out after two losses', () => {
    for (let seed = 1; seed < 8; seed++) {
      const e = play(seed, false);
      expect(e.stage).toBe('done');
      expect(nextKnockout(e)).toBeNull();
      e.alliances.forEach((_, n) => { const lost = e.bracket.filter((k) => (k.red === n || k.blue === n) && k.winner !== n).length; expect(lost, `alliance ${n}`).toBe(n === e.champion ? Math.min(lost, 1) : 2); });
    }
  });
  it('plays a tie again', () => {
    let e = catchUp(newEvent(3));
    while (e.stage === 'quals') e = finishMatch(e, lineUp(e)!.who === 'red' ? { red: side(200), blue: side(1) } : { red: side(1), blue: side(200) });
    let p = picking(e, null);
    if (p.captain === YOU) p = picking(e, p.free[0]!);
    e = startPlayoffs(e, p.alliances);
    const before = nextKnockout(e)!.name;
    e = finishKnockout(e, { red: side(50), blue: side(50) });
    expect(nextKnockout(e)!.name).toBe(before);
    expect(nextKnockout(e)!.results).toHaveLength(1);
  });
  it('ranks by ranking score first, and can be saved and read again', () => {
    const e = play(2, true), r = rankings(e);
    for (let i = 1; i < r.length; i++) expect(r[i - 1]!.score).toBeGreaterThanOrEqual(r[i]!.score);
    expect(readEvent(JSON.parse(JSON.stringify(e)))).toEqual(e);
    for (const bad of [null, {}, { ...e, stage: 'x' }, { ...e, quals: [] }, { ...e, alliances: [['a', 'b']] }]) expect(readEvent(bad)).toBeNull();
  });
  it('better teams score more, over many matches', () => {
    let good = 0;
    for (let i = 0; i < 200; i++) { const m = workOut(['t1', 't2'], ['t9', 't10'], i); if (m.red.points > m.blue.points) good++; }
    expect(good).toBeGreaterThan(190);
  });
});

describe('small helpers', () => {
  it('a recorded path keeps its corners and drops the rest', () => {
    const path = [...Array.from({ length: 11 }, (_, i) => ({ up: i / 10, left: 0 })), ...Array.from({ length: 10 }, (_, i) => ({ up: 1, left: (i + 1) / 10 }))];
    expect(corners(path)).toEqual([{ up: 0, left: 0 }, { up: 1, left: 0 }, { up: 1, left: 1 }]);
  });
  it('the challenge is the same all day, and changes the next day', () => {
    expect(dailyFor('2026-12-26')).toEqual(dailyFor('2026-12-26'));
    const days = Array.from({ length: 28 }, (_, i) => dailyFor(`2027-02-${String(i + 1).padStart(2, '0')}`));
    for (let i = 1; i < days.length; i++) expect(days[i]!.drill).not.toBe(days[i - 1]!.drill);
    expect(new Set(days.map((d) => d.make)).size).toBe(8);
  });
  it('the advice is about the biggest loss', () => {
    const s = blankStats(), f = { mine: { nectar: 5, flower: 8, park: 5, tips: 4 }, fouls: 0, size: 2 as const };
    expect(s.heat).toHaveLength(HEAT * HEAT);
    expect(advise(s, f)).toBe('none');
    s.shots = Array.from({ length: 12 }, (_, i) => ({ t: i, x: 0, z: 1, in: i % 3 === 0 }));
    expect(advise(s, f)).toBe('miss');
    expect(advise(s, { ...f, fouls: 1 })).toBe('fouls');
  });
});
