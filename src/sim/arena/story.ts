import season from '../../../content/season/biobuzz.json';
import type { Alliance } from '../biobuzz';
import { FLOWERS, type Ball } from './physics';
import type { Call } from './rules';
import { flowerPoints, inFlower, parked, rankingOf, scoresNow } from './score';
import type { Arena } from './world';

/* Where every point came from and when, so the results screen can show the moment again. It only watches. */

export type Kind = 'leave' | 'autoTip' | 'autoPark' | 'tip' | 'cell' | 'garden' | 'nectar' | 'flower' | 'park' | 'foul' | 'win' | 'tie' | 'swarm' | 'pollinator1' | 'pollinator2';
export interface Item { kind: Kind; who: Alliance; points: number; /** Seconds in. */ t: number; /** Ranking points, not match points. */ rank?: true; call?: Call; /** How many balls. */ balls?: number }

const SIDES = ['red', 'blue'] as const;

export class Story {
  /** When each ball began to count where it is now, and what for. */
  private readonly since = new Map<Ball, { where: string; t: number }>();
  private readonly tips: Record<Alliance, number[]> = { red: [], blue: [] };
  private readonly parkedAt = new Map<number, number>();
  private readonly leftAt = new Map<number, number>();
  private autoEnd = 0;
  private n = 0;

  /** After every tick. */
  watch(a: Arena): void {
    for (const e of a.events) if (e.kind === 'tip') this.tips[e.who!].push(a.timeS);
    if (a.referee.phase === 'auto') this.autoEnd = a.timeS;
    // Ten times a second is often enough to look at every ball.
    if (this.n++ % 5) return;
    for (const b of a.balls) {
      const s = b.at !== 'free' ? null : b.flower >= 0 ? `flower ${b.flower}` : scoresNow(a, b);
      const where = !s ? '' : typeof s === 'string' ? s : `${s.for} ${s.who}`;
      if (this.since.get(b)?.where !== where) this.since.set(b, { where, t: a.timeS });
    }
    for (const who of SIDES) {
      const on = new Set(parked(a, who).map((r) => r.n));
      for (const r of a.robots) if (r.who === who) { if (!on.has(r.n)) this.parkedAt.delete(r.n); else if (!this.parkedAt.has(r.n)) this.parkedAt.set(r.n, a.timeS); }
    }
    for (const r of a.robots) if (r.atWall && !this.leftAt.has(r.n) && Math.hypot(r.vx, r.vz) > 0.2) this.leftAt.set(r.n, a.timeS);
  }

  /** Everything that gave points, in the order it happened. The points add up to the score. */
  items(a: Arena): Item[] {
    const { points, fouls } = season, ref = a.referee, s = a.score(), out: Item[] = [], { rules } = ref;
    for (const who of SIDES) {
      const p = s[who], mine = a.robots.filter((r) => r.who === who);
      if (p.auto.leave) out.push({ kind: 'leave', who, points: p.auto.leave, t: Math.min(...mine.map((r) => this.leftAt.get(r.n) ?? this.autoEnd)) });
      if (p.auto.park) out.push({ kind: 'autoPark', who, points: p.auto.park, t: this.autoEnd });
      this.tips[who].forEach((t, i) => out.push({ kind: i < p.auto.tips ? 'autoTip' : 'tip', who, points: i < p.auto.tips ? points.auto.hiveTip : points.driver.hiveTip, t }));
      if (p.park) out.push({ kind: 'park', who, points: p.park, t: Math.max(...parked(a, who).map((r) => this.parkedAt.get(r.n) ?? a.timeS)) });
      for (const kind of ['cell', 'garden'] as const) {
        const balls = a.balls.filter((b) => { const at = scoresNow(a, b); return at?.who === who && at.for === kind && (rules === 'official' || !b.already); });
        if (p[kind]) out.push({ kind, who, points: p[kind], balls: balls.length, t: Math.max(...balls.map((b) => this.since.get(b)?.t ?? 0)) });
      }
      if (rules === 'official') FLOWERS.forEach((_, n) => {
        const { owner, bottom, balls } = flowerPoints(a, n), inside = inFlower(a, n), at = (b: Ball | undefined) => (b ? this.since.get(b)?.t ?? 0 : 0);
        const nectar = inside.filter((b) => b.kind !== 'pollen');
        if (bottom === who) out.push({ kind: 'nectar', who, points: points.driver.lowestNectarInFlower, t: at(nectar[0]) });
        if (owner === who) out.push({ kind: 'flower', who, points: balls * points.driver.pieceInOwnedFlower, balls, t: at(nectar.at(-1)) });
      });
      if (rules === 'official') {
        const r = rankingOf(s)[who], at = (n: number) => this.tips[who][n - 1] ?? a.timeS;
        if (r.result) out.push({ kind: r.result === season.ranking.win ? 'win' : 'tie', who, points: r.result, t: a.timeS, rank: true });
        if (r.swarm) out.push({ kind: 'swarm', who, points: r.swarm, t: Math.max(0, ...parked(a, who).map((x) => this.parkedAt.get(x.n) ?? 0)) || this.autoEnd, rank: true });
        if (r.pollinator1) out.push({ kind: 'pollinator1', who, points: r.pollinator1, t: at(season.ranking.pollinator1.tips), rank: true });
        if (r.pollinator2) out.push({ kind: 'pollinator2', who, points: r.pollinator2, t: at(season.ranking.pollinator2.tips), rank: true });
      }
    }
    // Fouls give points to the other side. Warnings give none, and are listed too.
    for (const call of ref.calls) out.push({ kind: 'foul', who: call.who === 'red' ? 'blue' : 'red', points: ref.soft ? 0 : call.level === 'minor' ? fouls.minor : call.level === 'major' ? fouls.major : 0, t: call.t, call });
    return out.sort((x, y) => x.t - y.t);
  }
}
