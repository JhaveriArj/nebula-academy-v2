import season from '../../../content/season/biobuzz.json';
import type { Alliance } from '../biobuzz';
import { GARDENS, INNER, PARKING, touches, type Ball, type Physics, type Robot } from './physics';

/* Points, worked out from where the balls, HIVES and robots are. It changes nothing on the field. */

export interface AutoPoints { leave: number; tips: number; park: number; total: number }
export interface Points { tips: number; tipPoints: number; cell: number; garden: number; park: number; auto: AutoPoints; total: number }
type Both<T> = Record<Alliance, T>;

/** Where this ball would earn points now. */
export function scoresNow(a: Physics, b: Ball): { who: Alliance; for: 'cell' | 'garden' } | null {
  if (b.at !== 'free') return null;
  for (const who of ['red', 'blue'] as const) {
    if (a.hives[who].holds(b.p, 0)) return { who, for: 'cell' };
    if (b.p.y < b.radius + 0.03 && touches(b.p.x, b.p.z, b.radius, GARDENS[who])) return { who, for: 'garden' };
  }
  return null;
}

/** What each side has earned since the round began, by the driver period's points. `banked` is the autonomous part. */
export function scoreOf(a: Physics, banked: Both<AutoPoints> | null): Both<Points> {
  const pts = season.points.driver;
  const out = {} as Both<Points>;
  for (const who of ['red', 'blue'] as const) {
    const auto = banked?.[who] ?? { leave: 0, tips: 0, park: 0, total: 0 };
    const tips = a.hives[who].tips - auto.tips;
    out[who] = { tips, tipPoints: tips * pts.hiveTip, cell: 0, garden: 0, park: parked(a, who).length * pts.park, auto, total: 0 };
  }
  for (const b of a.balls) {
    const s = b.already ? null : scoresNow(a, b);
    if (s) out[s.who][s.for] += s.for === 'cell' ? pts.leftInRaisedCell : pts.pieceInGarden;
  }
  for (const p of Object.values(out)) p.total = p.auto.total + p.tipPoints + p.cell + p.garden + p.park;
  return out;
}

const parked = (a: Physics, who: Alliance): Robot[] => a.robots.filter((r) => r.who === who && touches(r.x, r.z, r.build.half, PARKING[who]));

/** Points for the autonomous part so far. */
export function autoOf(a: Physics): Both<AutoPoints> {
  const pts = season.points.auto;
  const side = (who: Alliance): AutoPoints => {
    const leave = pts.leave * a.robots.filter((r) => r.who === who && r.atWall && Math.max(Math.abs(r.x), Math.abs(r.z)) + r.build.half < INNER - 0.02).length;
    const { tips } = a.hives[who], park = parked(a, who).length * pts.park;
    return { leave, tips, park, total: leave + park + tips * pts.hiveTip };
  };
  return { red: side('red'), blue: side('blue') };
}
