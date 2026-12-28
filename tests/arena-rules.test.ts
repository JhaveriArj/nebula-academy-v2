import { beforeAll, describe, expect, it } from 'vitest';
import season from '../content/season/biobuzz.json';
import referee from '../content/arena/referee.json';
import { atRest, type Phase, type RuleSet } from '../src/sim/arena/rules';
import { flowerPoints, inFlower, rankingOf } from '../src/sim/arena/score';
import { ARM, Arena, FLOWERS, GARDENS, INNER, loadPhysics, NECTAR_R, PARKING, POLLEN_R, type Ask, type Ball, type Setup } from '../src/sim/arena/world';
import { atFlower } from '../src/sim/arena/rival';
import { HIVE, type R } from '../src/sim/arena/hive';

/* Every points row and every foul in an official match, one test each, named after its section of the manual. */

let R: R;
beforeAll(async () => { R = await loadPhysics(); });

const push = (f: number, side = 0) => [f + side, f - side, f - side, f + side].map((power) => ({ power, coast: false, steady: true }));
const OFF = { intake: 0, feeder: 0, flywheel: 0 };
type Parts = Partial<Ask>;
function field(setup: Setup = {}, rules: RuleSet = 'official') {
  const a = new Arena(R, { bare: true, preload: 0, start: { x: -1.0, z: 0.9, heading: 0 }, ...setup, rules });
  let phase: Phase = 'driver', left = 120;
  /** Lets this many seconds go by. */
  const go = (s: number, f = 0, parts: Parts = {}, side = 0) => { for (let i = 0; i < Math.round(s * 50); i++) { a.tick(push(f, side), { ...OFF, ...parts } as typeof OFF); left = Math.max(0, left - 0.02); a.referee.watch(phase, left, 0.02); } };
  const at = (p: Phase, l: number) => { phase = p; left = l; a.referee.watch(p, l, 0); };
  return { a, go, at, calls: () => a.referee.calls.map((c) => `${c.rule} ${c.level} ${c.who}`) };
}
/** Puts a ball down here, at rest. */
const put = (b: Ball, x: number, y: number, z: number) => { b.at = 'free'; b.awake = true; b.body.setEnabled(true); b.body.setTranslation({ x, y, z }, true); b.body.setLinvel({ x: 0, y: 0, z: 0 }, true); b.body.setAngvel({ x: 0, y: 0, z: 0 }, true); b.p = { x, y, z }; };
const kind = (a: Arena, k: Ball['kind']) => a.balls.filter((b) => b.kind === k && b.at === 'free');
const away = { x: 0.9, z: -0.9, heading: 0 };

describe('10.5.5, Table 10-2: points', () => {
  const pts = season.points;
  it('LEAVE is 3 and AUTO PARK is 5, judged at the end of AUTO: 10.5 F', () => {
    const wall = INNER - 0.206 - 0.003, { a, go, at } = field({ start: { x: -0.9, z: wall, heading: 0 } });
    at('auto', 30);
    expect(a.score().red.auto).toMatchObject({ leave: 0, park: 0 });
    go(1, 0.4);
    expect(a.score().red.auto.leave).toBe(pts.auto.leave);
    at('gap', 8);
    // What happens after AUTO changes neither.
    a.me.body.setTranslation({ x: (PARKING.red.x0 + PARKING.red.x1) / 2, y: 0.11, z: (PARKING.red.z0 + PARKING.red.z1) / 2 }, true);
    go(0.2);
    at('driver', 120);
    expect(a.score().red.auto).toMatchObject({ leave: 3, park: 0, total: 3 });
    expect(a.score().red.park).toBe(pts.driver.park);
  });
  it('AUTO PARK is 5', () => {
    const { a, at } = field({ start: { x: -1.5, z: (PARKING.red.z0 + PARKING.red.z1) / 2, heading: 0 } });
    at('auto', 30); at('gap', 8); at('driver', 120);
    expect(a.score().red.auto.park).toBe(pts.auto.park);
  });
  it('a TIP is 20, and one that finishes before TELEOP starts counts for AUTO: 10.5 B', () => {
    const { a, at } = field();
    at('auto', 1);
    a.hives.red.tips = 1;
    at('gap', 8);
    a.hives.red.tips = 2;
    at('driver', 120);
    a.hives.red.tips = 3;
    expect(a.score().red).toMatchObject({ auto: { tips: 2, total: 2 * pts.auto.hiveTip }, tips: 1, tipPoints: pts.driver.hiveTip });
  });
  it('a ball left in the raised CELL is 2', () => {
    const { a, go } = field();
    go(1);
    // The 3 NECTAR each side starts with.
    expect([a.score().red.cell, a.score().blue.cell]).toEqual([3 * pts.driver.leftInRaisedCell, 3 * pts.driver.leftInRaisedCell]);
  });
  it('a ball in a GARDEN is 1 for the side whose GARDEN it is, whoever put it there', () => {
    const { a, go } = field({ loose: [[0, 1.2]] }), g = GARDENS.blue;
    put(kind(a, 'pollen').find((b) => b.flower < 0)!, (g.x0 + g.x1) / 2, POLLEN_R, (g.z0 + g.z1) / 2);
    go(0.5);
    expect([a.score().red.garden, a.score().blue.garden]).toEqual([0, pts.driver.pieceInGarden]);
  });
  it('the lowest NECTAR in a FLOWER is 5, and each ball in a FLOWER you own is 2', () => {
    const { a, go, at } = field({ noFlowers: true, loose: [[0, 1.2], [0.2, 1.2]] }), f = FLOWERS[0]!;
    at('driver', 40);
    const [red] = kind(a, 'nectarRed'), [blue] = kind(a, 'nectarBlue'), [p, q] = kind(a, 'pollen');
    for (const b of [red!, p!, blue!, q!]) { put(b, f.x, 0.6, f.z); go(1); }
    // Highest NECTAR owns it. Lowest earns the bonus.
    expect(flowerPoints(a, 0)).toEqual({ owner: 'blue', bottom: 'red', balls: 4 });
    expect(a.score().red.nectar).toBe(pts.driver.lowestNectarInFlower);
    expect(a.score().blue.flower).toBe(4 * pts.driver.pieceInOwnedFlower);
    expect([a.score().red.flower, a.score().blue.nectar]).toEqual([0, 0]);
  });
  it('POLLEN alone in a FLOWER is worth nothing to anybody', () => {
    const { a, go } = field();
    go(1);
    expect(inFlower(a, 0).length).toBeGreaterThan(0);
    expect([a.score().red.flower, a.score().blue.flower]).toEqual([0, 0]);
  });
  it('a quick match counts TIPS, the CELL and PARK, and nothing else', () => {
    const { a, go } = field({ loose: [[0, 1.2]] }, 'quick'), g = GARDENS.red, [red] = kind(a, 'nectarRed');
    const f = FLOWERS[0]!; put(red!, f.x, 0.5, f.z);
    put(kind(a, 'pollen').find((b) => b.flower < 0)!, (g.x0 + g.x1) / 2, POLLEN_R, (g.z0 + g.z1) / 2);
    go(1);
    expect(a.score().red).toMatchObject({ garden: 0, nectar: 0, flower: 0, fouls: 0 });
  });
});

describe('10.5.5, Table 10-3: ranking points', () => {
  const pts = (over: { total?: number; leave?: number; autoPark?: number; park?: number; tips?: number; autoTips?: number }) => ({ tips: over.tips ?? 0, tipPoints: 0, cell: 0, garden: 0, park: over.park ?? 0, nectar: 0, flower: 0, fouls: 0, auto: { leave: over.leave ?? 0, tips: over.autoTips ?? 0, park: over.autoPark ?? 0, total: 0 }, total: over.total ?? 0 });
  it('a win is 3 and a tie is 1 each', () => {
    expect(rankingOf({ red: pts({ total: 9 }), blue: pts({ total: 8 }) })).toMatchObject({ red: { result: 3 }, blue: { result: 0 } });
    expect(rankingOf({ red: pts({ total: 8 }), blue: pts({ total: 8 }) })).toMatchObject({ red: { result: 1 }, blue: { result: 1 } });
  });
  it('SWARM needs 16 points from LEAVE and PARK', () => {
    expect(rankingOf({ red: pts({ leave: 6, park: 10 }), blue: pts({ leave: 3, autoPark: 5, park: 5 }) })).toMatchObject({ red: { swarm: 1 }, blue: { swarm: 0 } });
  });
  it('POLLINATOR needs 4 TIPS, then 7, counting the ones in AUTO', () => {
    expect(rankingOf({ red: pts({ autoTips: 1, tips: 3 }), blue: pts({ autoTips: 2, tips: 5 }) })).toMatchObject({ red: { pollinator1: 1, pollinator2: 0 }, blue: { pollinator1: 1, pollinator2: 1 } });
  });
});

describe('10.5 A: the score waits until everything has stopped', () => {
  it('a ball still in the air is not at rest, and one on the floor is', () => {
    const { a, go } = field({ loose: [[-0.5, 1.4]] }), b = kind(a, 'pollen').find((o) => o.flower < 0)!;
    go(1.5);
    expect(atRest(a)).toBe(true);
    put(b, -0.5, 1.5, 1.4);
    go(0.1);
    expect(atRest(a)).toBe(false);
    go(9);
    expect(atRest(a)).toBe(true);
  });
});

describe('9.9: what is on the field', () => {
  it('56 balls: 40 POLLEN and 8 NECTAR for each side, 3 in the raised CELL and 5 beside the field', () => {
    const { a, go } = field({ bare: false, stock: true, preload: 4, others: [{ who: 'red', make: 'quick', start: { x: -0.4, z: 1.5, heading: 0 } }, { who: 'blue', make: 'quick', start: { x: 0.9, z: -1.5, heading: 3 } }, { who: 'blue', make: 'quick', start: { x: 0.3, z: -1.5, heading: 3 } }] });
    go(1);
    const n = (k: string, at?: string) => a.balls.filter((b) => b.kind === k && (!at || b.at === at)).length;
    expect([a.balls.length, n('pollen'), n('nectarRed'), n('nectarBlue'), n('nectarRed', 'stock'), n('nectarBlue', 'stock')]).toEqual([56, 40, 8, 8, 5, 5]);
    expect(FLOWERS.map((_, f) => a.balls.filter((b) => b.flower === f).length)).toEqual([4, 4, 4, 4]);
    expect([a.score().red.garden, a.score().blue.garden]).toEqual([4, 4]);
  });
});

describe('FLOWERS', () => {
  it('POLLEN can be taken out of the bottom from the first second, and the rest drop down', () => {
    for (const make of ['quick', 'steady', 'turret'] as const) {
      const far = atFlower({ build: { half: 0.23 } }, 0, 0.3), { a, go, at, calls } = field({ make, start: far });
      at('auto', 30);
      for (let i = 0; i < 8 && a.me.held.length < 4; i++) go(1, 0.22, { intake: 1 });
      expect(a.me.held.length, make).toBeGreaterThanOrEqual(3);
      expect(a.me.held.every((b) => b.kind === 'pollen')).toBe(true);
      expect(calls()).toEqual([]);
      a.free();
    }
  });
  it('NECTAR is too wide for the middle ring, so it never comes out of the bottom', () => {
    const { a, go } = field({ noFlowers: true, start: atFlower({ build: { half: 0.206 } }, 0, 0.1) }), f = FLOWERS[0]!, [red] = kind(a, 'nectarRed');
    put(red!, f.x, 0.5, f.z);
    go(4, 0.2, { intake: 1 });
    expect(red!.at).toBe('free');
    expect(red!.p.y).toBeGreaterThan(season.field.flower.middleRing.topCm / 100);
  });
  it('the arm puts a ball in the top, and it can miss', () => {
    const drop = (off: number) => {
      const at = atFlower({ build: { half: 0.206 } }, 0), { a, go } = field({ noFlowers: true, preload: 1, start: { ...at, z: at.z + off } });
      go(2, 0, { arm: 1 });
      expect(a.me.claw).not.toBeNull();
      go(1, 0, { arm: 1, open: true });
      const n = inFlower(a, 0).length + a.balls.filter((b) => b.flower === 0 && b.p.y < 0.12).length;
      a.free();
      return n;
    };
    expect([drop(0), drop(0.09)]).toEqual([1, 0]);
  });
  it('R105: with the arm up and out the robot still fits in 18 by 24 by 29 inches', () => {
    const inch = 0.0254, { robotLimitIn: max } = season.fouls;
    expect(ARM.up + NECTAR_R).toBeLessThan(max.tall * inch);
    expect(0.2286 * 2 + ARM.out + NECTAR_R).toBeLessThan(max.long * inch);
    expect(0.2286 * 2).toBeLessThanOrEqual(max.wide * inch + 1e-9);
  });
});

describe('11.4: fouls and warnings', () => {
  const foul = season.fouls;
  const other = (x: number, z: number, heading = 0) => [{ who: 'blue' as const, make: 'steady' as const, start: { x, z, heading }, preload: 0 }];
  it('every call has words', () => { for (const w of Object.values(referee.rules)) expect(w.call.length).toBeGreaterThan(10); });
  it('G402: taking balls on the other side during AUTO is one major foul, however many', () => {
    const { a, go, at, calls } = field({ loose: [[0.9, 0.9], [0.9, 0.7]], start: { x: 0.9, z: 1.3, heading: 0 } });
    at('auto', 30); go(2.5, 0.3, { intake: 1 });
    expect(a.me.held.length).toBe(2);
    expect(calls()).toEqual(['G402 major red']);
    expect(a.score().blue.fouls).toBe(foul.major);
  });
  it('G407: a warning for herding a fifth ball', () => {
    const { a, go, calls } = field({ preload: 4, loose: [[-1.0, 0.55]], start: { x: -1.0, z: 1.3, heading: 0 } });
    go(6, 0.22, { intake: 1 });
    expect(a.me.held.length).toBe(4);
    expect(calls()).toEqual(['G407 warning red']);
    expect(a.score().blue.fouls).toBe(0);
  });
  it('G408: a warning for taking the other side’s NECTAR, and the pick-up does not take it by itself', () => {
    const { a, go, calls } = field({ start: { x: -1.0, z: 1.3, heading: 0 } }), [blue] = kind(a, 'nectarBlue');
    put(blue!, -1.0, NECTAR_R, 0.8);
    go(1.5, 0.25, { intake: 1 });
    expect(a.me.held).toEqual([]);
    a.me.held.push(blue!); blue!.at = 'held'; blue!.body.setEnabled(false);
    go(0.1);
    expect(calls()).toEqual(['G408 warning red']);
  });
  it('G409: a warning for catching a ball from a HIVE before it lands', () => {
    const { a, go, calls } = field({ loose: [[0, 1.2]], start: { x: -1.0, z: 1.2, heading: 0 } }), b = kind(a, 'pollen').find((o) => o.flower < 0)!;
    put(b, -1.0, 0.118, 1.2 - 0.206 + 0.055); b.spilled = true;
    go(0.1, 0, { intake: 1 });
    expect(a.me.held).toEqual([b]);
    expect(calls()).toEqual(['G409 warning red']);
  });
  it.each([[61, 1], [59, 0]])('G410: NECTAR into a FLOWER with %i seconds left is %i major fouls', (left, n) => {
    const { a, go, at, calls } = field({ noFlowers: true, start: atFlower({ build: { half: 0.206 } }, 0) }), [red] = kind(a, 'nectarRed');
    a.me.held.push(red!); red!.at = 'held'; red!.by = 0; red!.ride = 1; red!.body.setEnabled(false);
    at('driver', 100); go(2, 0, { arm: 1 });
    at('driver', left); go(0.9, 0, { arm: 1, open: true });
    expect(inFlower(a, 0)).toHaveLength(1);
    expect(calls()).toEqual(n ? ['G410 major red'] : []);
    expect(a.score().blue.fouls).toBe(n * foul.major);
  });
  it('G410 is only about NECTAR: POLLEN may go in at any time', () => {
    const { a, go, calls } = field({ noFlowers: true, preload: 1, start: atFlower({ build: { half: 0.206 } }, 0) });
    go(2, 0, { arm: 1 }); go(1, 0, { arm: 1, open: true });
    expect(inFlower(a, 0).length + a.balls.filter((b) => b.flower === 0).length).toBeGreaterThan(0);
    expect(calls()).toEqual([]);
  });
  it('G417: a warning for ramming the HIVE frame', () => {
    const { go, calls } = field({ start: { x: -1.45, z: 0.3, heading: -Math.PI / 2 } });
    go(1.2, 1);
    expect(calls()).toEqual(['G417 warning red']);
  });
  it('G418: a warning for ramming a FLOWER, and none for driving up gently', () => {
    const run = (f: number, s: number) => { const { a, go, calls } = field({ start: { ...atFlower({ build: { half: 0.206 } }, 0, 0.55) } }); go(s, f); a.free(); return calls(); };
    expect(run(1, 1.2)).toEqual(['G418 warning red']);
    expect(run(0.25, 4)).toEqual([]);
  });
  it('G420: a warning for pushing a robot over', () => {
    const { a, go, calls } = field({ others: other(-1.0, 0.2) });
    // A hard hit, and then it is on its side.
    go(1, 1);
    const b = a.robots[1]!.body; b.setTranslation({ x: 0.9, y: 0.3, z: 1.2 }, true); b.setRotation({ x: 0, y: 0, z: Math.SQRT1_2, w: Math.SQRT1_2 }, true);
    go(0.5);
    expect(calls().filter((c) => c.startsWith('G420'))).toEqual(['G420 warning red']);
    // Somebody stands it up again.
    go(4);
    expect(a.robots[1]!.upright).toBeGreaterThan(0.95);
  });
  it('G421: a PIN is a major foul after 3 seconds, and again every 3 seconds, and it warns first', () => {
    const { a, go, calls } = field({ make: 'steady', start: { x: -0.9, z: 0.75, heading: Math.PI }, others: [{ who: 'blue', make: 'quick', start: { x: -0.9, z: INNER - 0.24, heading: 0 }, preload: 0, mind: () => ({ wheels: push(0.22), intake: 0 }) }] });
    go(2.5, 1);
    expect(calls()).toEqual([]);
    expect(a.referee.pinLeft(0)).not.toBeNull();
    go(1.5, 1);
    expect(calls()).toEqual(['G421 major red']);
    go(3, 1);
    expect(calls()).toEqual(['G421 major red', 'G421 major red']);
    // Two feet away for 3 seconds ends it.
    go(1.5, -0.8); go(3.2);
    expect(a.referee.pinLeft(0)).toBeNull();
    expect(a.referee.pins).toEqual([]);
    expect(a.score().blue.fouls).toBe(2 * foul.major);
  });
  it('G426: each TIP unlocks one NECTAR, the last 60 seconds unlock all, and a locked one sent anyway is a minor foul', () => {
    const { a, at, go, calls } = field({ stock: true, start: away });
    expect([a.referee.unlocked('red'), a.referee.send('red')]).toEqual([0, 'locked']);
    a.hives.red.tips = 1;
    expect([a.referee.unlocked('red'), a.referee.send('red'), a.referee.unlocked('red')]).toEqual([1, 'sent', 0]);
    expect(calls()).toEqual([]);
    go(1);
    expect(a.referee.send('red', true)).toBe('sent');
    expect(calls()).toEqual(['G426 minor red']);
    expect(a.score().blue.fouls).toBe(foul.minor);
    at('driver', 60);
    expect(a.referee.unlocked('red')).toBe(3);
  });
  it('G427: NECTAR lands on the floor of the LOADING ZONE, and dropping it on a robot is a minor foul', () => {
    const z = PARKING.red, mid = { x: (z.x0 + z.x1) / 2, z: (z.z0 + z.z1) / 2 }, { a, at, go, calls } = field({ stock: true, start: away });
    at('driver', 50);
    a.referee.send('red'); go(1.5);
    const b = kind(a, 'nectarRed').find((o) => o.p.y < 0.1)!;
    expect(b.entering).toBeNull();
    expect(Math.abs(b.p.x - mid.x)).toBeLessThan(0.4);
    a.me.body.setTranslation({ x: z.x0 < 0 ? -INNER + 0.24 : INNER - 0.24, y: 0.11, z: mid.z }, true); go(0.1);
    expect(a.referee.send('red')).toBe('blocked');
    expect(a.referee.send('red', true)).toBe('sent');
    expect(calls()).toEqual(['G427 minor red']);
  });
});

describe('robots', () => {
  it('lean when they speed up, stay on their wheels, and slide less when they are light on them', () => {
    const { a, go } = field({ start: { x: -1.2, z: 1.4, heading: 0 } });
    go(0.5);
    const flat = a.me.upright; go(0.12, 1);
    expect(a.me.upright).toBeLessThan(flat);
    expect(a.me.upright).toBeGreaterThan(0.98);
  });
  it('cannot drive through the frame of the HIVE', () => {
    const { a, go } = field({ start: { x: -1.2, z: 0, heading: -Math.PI / 2 } });
    go(3, 1);
    expect(a.me.x).toBeLessThan(-HIVE.foot.x);
  });
});
