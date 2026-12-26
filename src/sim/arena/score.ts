import season from '../../../content/season/biobuzz.json';
import type { Alliance } from '../biobuzz';
import { cornerReach, FLOWERS, GARDENS, INNER, PARKING, touches, type Ball, type Physics, type Robot } from './physics';
import type { Referee } from './rules';

/* Points, worked out from where the balls, HIVES and robots are. It changes nothing on the field.
   Section 10.5 of the manual says what counts, and content/season/biobuzz.json holds the numbers. */

export interface AutoPoints { leave: number; tips: number; park: number; total: number }
export interface Points { tips: number; tipPoints: number; cell: number; garden: number; park: number; /** The bottom NECTAR in a FLOWER. */ nectar: number; /** Balls in FLOWERS it owns. */ flower: number; fouls: number; auto: AutoPoints; total: number }
type Both<T> = Record<Alliance, T>;
const SIDES = ['red', 'blue'] as const;
const pts = season.points.driver;

/** Where this ball would earn points now, away from the FLOWERS. */
export function scoresNow(a: Physics, b: Ball): { who: Alliance; for: 'cell' | 'garden' } | null {
  if (b.at !== 'free') return null;
  for (const who of SIDES) {
    if (a.hives[who].holds(b.p, 0)) return { who, for: 'cell' };
    if (b.p.y < b.radius + 0.03 && touches(b.p.x, b.p.z, b.radius, GARDENS[who])) return { who, for: 'garden' };
  }
  return null;
}

/** 10.5.2: what counts in a FLOWER is at least partly between its middle ring and its top ring. Lowest first. */
export function inFlower(a: Physics, n: number): Ball[] {
  const { middleRing, topRing } = season.field.flower;
  return a.balls.filter((b) => b.at === 'free' && b.flower === n && b.p.y + b.radius > middleRing.topCm / 100 && b.p.y - b.radius < topRing.bottomCm / 100).sort((p, q) => p.p.y - q.p.y);
}
export interface FlowerPoints { owner: Alliance | null; bottom: Alliance | null; balls: number }
export function flowerPoints(a: Physics, n: number): FlowerPoints {
  const all = inFlower(a, n), nectar = all.filter((b) => b.kind !== 'pollen').map((b): Alliance => (b.kind === 'nectarRed' ? 'red' : 'blue'));
  return { owner: nectar.at(-1) ?? null, bottom: nectar[0] ?? null, balls: all.length };
}

/** What each side has now. An official match counts everything. A first match leaves out GARDENS, FLOWERS and fouls.
    Outside an official match, balls that began in a scoring place do not count until somebody moves them. */
export function scoreOf(a: Physics, ref: Referee): Both<Points> {
  const { rules } = ref, inAuto = !ref.auto && ref.phase !== 'driver', out = {} as Both<Points>;
  for (const who of SIDES) {
    const auto = ref.auto?.[who] ?? (inAuto ? ref.autoNow()[who] : { leave: 0, tips: 0, park: 0, total: 0 });
    const tips = a.hives[who].tips - auto.tips;
    out[who] = { tips, tipPoints: tips * pts.hiveTip, cell: 0, garden: 0, park: inAuto ? 0 : parked(a, who).length * pts.park, nectar: 0, flower: 0, fouls: ref.given(who), auto, total: 0 };
  }
  for (const b of a.balls) {
    const s = b.already && rules !== 'official' ? null : scoresNow(a, b);
    if (s && !(rules === 'quick' && s.for === 'garden')) out[s.who][s.for] += s.for === 'cell' ? pts.leftInRaisedCell : pts.pieceInGarden;
  }
  if (rules === 'official') FLOWERS.forEach((_, n) => {
    const { owner, bottom, balls } = flowerPoints(a, n);
    if (bottom) out[bottom].nectar += pts.lowestNectarInFlower;
    if (owner) out[owner].flower += balls * pts.pieceInOwnedFlower;
  });
  for (const p of Object.values(out)) p.total = p.auto.total + p.tipPoints + p.cell + p.garden + p.park + p.nectar + p.flower + p.fouls;
  return out;
}

export const parked = (a: Physics, who: Alliance): Robot[] => a.robots.filter((r) => r.who === who && touches(r.x, r.z, cornerReach(r), PARKING[who]));
/** 10.5.4: LEAVE is no longer touching the wall. */
const left = (r: Robot): boolean => r.atWall && Math.max(Math.abs(r.x), Math.abs(r.z)) + cornerReach(r) < INNER - 0.01;

/** Points for the autonomous part so far. */
export function autoOf(a: Physics): Both<AutoPoints> {
  const auto = season.points.auto;
  const side = (who: Alliance): AutoPoints => {
    const leave = auto.leave * a.robots.filter((r) => r.who === who && left(r)).length;
    const { tips } = a.hives[who], park = parked(a, who).length * auto.park;
    return { leave, tips, park, total: leave + park + tips * auto.hiveTip };
  };
  return { red: side('red'), blue: side('blue') };
}

export interface Ranking { result: number; swarm: number; pollinator1: number; pollinator2: number; total: number }
/** 10.5.5, Table 10-3: ranking points. */
export function rankingOf(s: Both<Points>): Both<Ranking> {
  const { win, tie, swarm, pollinator1, pollinator2 } = season.ranking;
  const side = (who: Alliance): Ranking => {
    const me = s[who], they = s[who === 'red' ? 'blue' : 'red'], tips = me.tips + me.auto.tips;
    const r = { result: me.total > they.total ? win : me.total === they.total ? tie : 0, swarm: me.auto.leave + me.auto.park + me.park >= swarm.leaveAndPark ? swarm.points : 0, pollinator1: tips >= pollinator1.tips ? pollinator1.points : 0, pollinator2: tips >= pollinator2.tips ? pollinator2.points : 0 };
    return { ...r, total: r.result + r.swarm + r.pollinator1 + r.pollinator2 };
  };
  return { red: side('red'), blue: side('blue') };
}
