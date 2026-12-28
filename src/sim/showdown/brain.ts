import { FIELD, other, RULES, type Side } from './rules';
import { POSTS, type Hands, type Showdown } from './game';

/* The computer's hands. They push the same stick and the same three buttons as a person, and see only what is on the
   screen. Skill changes how fast they drive, how long they take to notice, and how good their timing is. */

const len = (x: number, z: number): number => Math.sqrt(x * x + z * z);
export type Skill = 'easy' | 'medium' | 'hard';
export const SKILLS: readonly Skill[] = ['easy', 'medium', 'hard'];
export interface Mind { /** Part of full stick. */ push: number; /** Seconds between two looks at the game. */ look: number; /** Seconds it waits before a good hit, and how often it goes for one. */ wait: number; mean: number; /** How far off its timing is, as part of the ring. */ late: number; /** How many balls it wants before it launches. */ load: number; guard: number; /** Seconds it stands still at the start of a round. */ start: number }
const MINDS: Readonly<Record<Skill, Mind>> = {
  easy: { push: 0.35, look: 1, wait: 5, mean: 0.08, late: 1, load: 2, guard: 0, start: 3.5 },
  medium: { push: 0.8, look: 0.24, wait: 0.7, mean: 0.5, late: 0.26, load: 3, guard: 0.25, start: 0.4 },
  hard: { push: 1, look: 0.1, wait: 0.12, mean: 0.9, late: 0.1, load: 3, guard: 0.5, start: 0 },
};

type Spot = { x: number; z: number };
const { rail: RAIL, robot: BODY, half: HALF } = FIELD;
const gap = (a: Spot, b: Spot) => len(a.x - b.x, a.z - b.z);

/** Where to head for next to get to `to`, going round the ends of the rails. */
export function way(from: Spot, to: Spot): Spot {
  const end = RAIL.half + BODY + 0.1;
  let best = to, near = 99;
  for (const s of [-1, 1]) {
    const x = s * RAIL.x, a = from.x - x, b = to.x - x;
    if (a * b >= 0 && Math.abs(a) > 0.02) continue;
    const k = Math.abs(a - b) < 1e-6 ? 0 : a / (a - b), z = from.z + (to.z - from.z) * k;
    if (Math.abs(z) > end - 0.02) continue;
    // Around whichever end is shorter.
    const by = [1, -1].map((e) => ({ x: x + Math.sign(a) * 0.1, z: e * end })).sort((p, q) => gap(from, p) + gap(p, to) - gap(from, q) - gap(q, to))[0]!;
    if (Math.abs(a) < near) { near = Math.abs(a); best = Math.abs(from.z) > end - 0.06 && Math.sign(from.z) === Math.sign(by.z) ? { x: x - Math.sign(a) * 0.42, z: by.z } : by; }
  }
  return best;
}

type Job = 'balls' | 'launch' | 'power' | 'ram' | 'gold' | 'rest' | 'bump' | 'flee';

export class Brain {
  private job: Job = 'rest';
  private to: Spot = { x: 0, z: 0 };
  private next = 0;
  private since = 0;
  private hold = -1;
  private armed = 0;
  private stuck = 0;
  private side = 1;
  private was: Spot = { x: 9, z: 9 };
  private luck: number;
  private readonly mind: Mind;
  constructor(readonly who: Side, skill: Skill | Mind, seed = 1) { this.mind = typeof skill === 'string' ? MINDS[skill] : skill; this.luck = 1 + (seed * 6151 + (who === 'red' ? 17 : 91)) % 2147483646; for (let i = 0; i < 4; i++) this.chance(); }
  private chance(): number { return (this.luck = (this.luck * 48271) % 2147483647) / 2147483647; }

  read(g: Showdown, dt = 1 / 60): Hands {
    const me = g.bots[this.who], them = g.bots[other(this.who)], { mind } = this;
    if (g.phase !== 'play') { this.next = 0; this.hold = -1; this.job = 'rest'; return { x: 0, z: 0, launch: false, boost: false, power: false }; }
    this.next -= dt; this.since += dt;
    if (g.clock < mind.start) return { x: 0, z: 0, launch: false, boost: false, power: false };
    if (this.next <= 0) { this.next = mind.look * (0.7 + this.chance() * 0.6); this.think(g); }
    let { to } = this, launch = false, boost = false;
    const power = !!me.power && this.worth(g);

    if (this.job === 'launch' || (this.job === 'gold' && me.held.length > 0)) {
      const sees = g.sees(me), spot = g.spot(me);
      if (this.hold < 0 && sees.ok && (sees.far < g.range(me) * 0.86 || gap(me, spot) < 0.15)) { this.hold = 0; this.plan(g); }
      if (this.hold >= 0) {
        this.hold += dt; launch = this.hold < this.armed && sees.ok;
        if (!launch) { this.hold = -1; this.next = 0; }
        // It keeps moving a little, so it is not a sitting target.
        return { x: 0, z: 0, launch, boost: false, power };
      }
      to = spot;
    } else this.hold = -1;

    const at = way(me, to), dx = at.x - me.x, dz = at.z - me.z, d = len(dx, dz) || 1;
    // On Easy it takes its time while it is ahead.
    const calm = !mind.guard && g.hives[this.who].tips > g.hives[other(this.who)].tips ? 0.6 : 1;
    let x = dx / d, z = dz / d, push = mind.push * calm * (this.job === 'launch' && gap(me, to) < 0.3 ? 0.6 : 1);
    if (d < 0.06) push = 0;
    // Round the posts at the walls.
    for (const p of POSTS) { const px = me.x - p.x, pz = me.z - p.z, q = len(px, pz); if (q < 0.5 && (x * -px + z * -pz) / q > 0.6 && gap(to, p) > 0.4) { const open = Math.abs(p.x) > Math.abs(p.z) ? Math.sign(pz * p.x) || 1 : -Math.sign(px * p.z) || 1; x += (-pz / q) * open; z += (px / q) * open; } }
    // Pushing with nowhere to go: try the other way for a moment.
    if (this.stuck < 0) this.stuck = Math.min(0, this.stuck + dt);
    else if (push > 0.3 && me.stun <= 0 && me.spin <= 0 && me.frozen <= 0) {
      // It looks at how far it got, because wheels that push on a wall still jitter.
      if ((this.stuck += dt) > 0.45) { this.stuck = gap(me, this.was) < 0.09 ? -0.45 : 0; if (this.stuck) this.side = -this.side; this.was = { x: me.x, z: me.z }; }
    } else { this.stuck = 0; this.was = { x: me.x, z: me.z }; }
    if (this.stuck < 0) { [x, z] = [-z * this.side * 0.9 - Math.sign(me.x) * 0.2, x * this.side * 0.9 - Math.sign(me.z) * 0.2]; }

    if (me.energy >= 1 && me.dash <= 0 && this.since > mind.wait) {
      const far = gap(me, them), reach = g.feel.dash * g.feel.dashS * 0.9 + BODY;
      if (them.safe <= 0 && them.shield <= 0 && far < reach + 0.15 && this.job === 'ram') {
        const lead = far / (g.feel.dash * me.f.dash) + g.feel.windS * 0.6, ex = them.x + them.vx * lead - me.x, ez = them.z + them.vz * lead - me.z, e = len(ex, ez) || 1;
        if (gap(way(me, them), them) < 0.01) { x = ex / e; z = ez / e; push = 1; boost = true; }
      } else if (this.job === 'bump' && gap(me, to) < 0.75 && gap(way(me, to), to) < 0.01) { boost = true; push = 1; }
      else if ((this.job === 'power' || this.job === 'gold' || this.job === 'flee') && d > 0.9 && mind.mean > 0.3) boost = true;
      else if (this.job === 'launch' && d > 1.3 && mind.mean > 0.6) boost = true;
      if (boost) { this.since = 0; this.next = Math.min(this.next, 0.35); }
    }
    return { x: x * push, z: z * push, launch, boost, power };
  }

  /** How long to hold LAUNCH this time. */
  private plan(g: Showdown): void {
    const { aimS, perfectS } = g.feel, them = g.bots[other(this.who)], hurry = gap(g.bots[this.who], them) < 0.9 && this.mind.mean > 0.3;
    const off = (this.chance() + this.chance() - 1) * this.mind.late * 2;
    this.armed = hurry && this.chance() < 0.6 ? aimS * 0.35 : Math.max(0.12, aimS + perfectS * 0.35 + off * aimS);
  }
  private worth(g: Showdown): boolean {
    const me = g.bots[this.who], them = g.bots[other(this.who)];
    if (this.chance() > 0.08) return false;
    if (me.power === 'mega') return me.held.length > 0 && this.job === 'launch';
    if (me.power === 'magnet') return me.held.length < 2;
    if (me.power === 'freeze') return gap(me, them) < 1.6 || them.held.length > 1;
    return gap(me, them) < 1.3 || me.held.length >= 2;
  }

  private think(g: Showdown): void {
    const me = g.bots[this.who], them = g.bots[other(this.who)], { mind } = this, mine = g.hives[this.who], theirs = g.hives[other(this.who)];
    if (this.hold >= 0) return;
    if (g.overtime) {
      const gold = g.golden();
      if (!gold) { this.go('power', { x: (this.who === 'red' ? -1 : 1) * 0.35, z: g.soon?.z ?? 0 }); return; }
      if (me.held.length) { this.go('gold', g.spot(me)); return; }
      if (gold.at === 'held' && them.held.length) { this.go('ram', { x: them.x, z: them.z }); return; }
      this.go('gold', gold.at === 'fly' ? { x: g.hiveX(this.who) * 0.3, z: Math.sign(gold.z || 1) * 0.95 } : { x: gold.x + gold.vx * 0.2, z: gold.z + gold.vz * 0.2 });
      return;
    }
    const need = Math.min(me.f.carry, mind.load, Math.max(1, g.need(this.who) - mine.load)), full = me.held.length >= need;
    const near = gap(me, them), tense = theirs.tips >= RULES.tips - 1 || theirs.tips > mine.tips;
    // A good hit comes first: they carry balls, they are aiming, or they are close.
    if (me.energy >= 1 && them.safe <= 0.1 && them.shield <= 0 && this.since > mind.wait) {
      const prize = them.held.length + (them.aim >= 0 ? 2 : 0) + (tense ? 1 : 0) + me.f.weight - 1;
      if (near < 0.7 + prize * 0.35 && this.chance() < mind.mean * (0.3 + prize * 0.2) * (full ? 0.5 : 1)) { this.go('ram', { x: them.x + them.vx * 0.15, z: them.z + them.vz * 0.15 }); return; }
    }
    if (this.job === 'ram' && this.chance() < 0.5 && them.safe <= 0 && near < 1.6 && me.energy >= 1) { this.go('ram', { x: them.x, z: them.z }); return; }
    const drop = g.waiting ?? (g.soon && g.soon.at - g.clock < 1.6 ? g.soon : null);
    if (drop && !me.power) { const mineFar = gap(me, drop), theirsFar = gap(them, drop); if (mineFar < theirsFar + 0.5 && this.chance() < 0.35 + mind.push * 0.6) { this.go('power', drop); return; } }
    // Their HIVE is nearly over, so knock a ball out of it.
    if (mind.guard && me.energy >= 1 && theirs.bump <= 0 && (theirs.tipping >= 0 || theirs.load >= g.need(other(this.who)) - 2.5) && !full && this.chance() < mind.guard) { const x = (this.who === 'red' ? 1 : -1) * RAIL.x, z = Math.max(-0.4, Math.min(0.4, me.z)); this.go('bump', { x, z }); return; }
    if (full && mine.tipping < 0) { this.go('launch', g.spot(me)); return; }
    let best: Spot | null = null, cost = 99;
    for (const b of g.balls) {
      if (b.at !== 'floor' || (b.barS > 0.4 && b.bar === this.who) || b.y > 1.2) continue;
      const p = { x: b.x + b.vx * 0.3, z: b.z + b.vz * 0.3 }, hop = way(me, p), c = gap(me, hop) + (hop === p ? 0 : gap(hop, p) + 0.2) + (Math.abs(p.x) > HALF - 0.2 || Math.abs(p.z) > HALF - 0.2 ? 0.15 : 0) + (gap(them, p) < gap(me, p) ? 0.35 : 0) + (b.from === other(this.who) && b.fromS > 0 ? -0.4 : 0);
      if (c < cost) { cost = c; best = p; }
    }
    if (me.held.length >= me.f.carry) best = null;
    if (best && (me.held.length === 0 || cost < 1.5)) this.go('balls', best);
    else if (me.held.length) this.go('launch', g.spot(me));
    else this.go('rest', { x: (this.who === 'red' ? -1 : 1) * 0.3, z: 1 });
  }
  private go(job: Job, to: Spot): void { this.job = job; this.to = { x: to.x, z: to.z }; }
}
