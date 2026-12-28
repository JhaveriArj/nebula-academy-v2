/* Plays Showdown matches between two computer players and prints how fair and how lively they are.
   npx vite-node scripts/showdown-balance.ts [matches] [feel] [skill] [part of parts] */
import { Brain, type Skill } from '../src/sim/showdown/brain';
import { Showdown } from '../src/sim/showdown/game';
import { FIGHTERS, type FeelId, type FighterId, type Side } from '../src/sim/showdown/rules';

const [n = '1000', feel = 'C', skill = 'medium', from = '0'] = process.argv.slice(2);
const LIVE = new Set(['fire', 'hit', 'steal', 'pick', 'took', 'power', 'gold', 'clash', 'guard', 'blocked']);
const by: Record<string, [won: number, of: number]> = {}, pair: Record<string, [number, number]> = {}, count: Record<string, number> = {};
let red = 0, third = 0, rounds = 0, total = 0, over = 0, decided = 0, quiet = 0, quietest = 0, perfect = 0, fired = 0, short = 0;
const lens: number[] = [];
for (let i = +from; i < +from + +n; i++) {
  const a = FIGHTERS[i % 4]!, b = FIGHTERS[(i >> 2) % 4]!, g = new Showdown({ feel: feel as FeelId, red: a, blue: b, seed: i + 1 });
  const r = new Brain('red', skill as Skill, i * 2 + 1), u = new Brain('blue', skill as Skill, i * 2 + 2);
  let last = 0, clock = 0;
  for (let t = 0; t < 60 * 600 && g.phase !== 'done'; t++) {
    g.step(r.read(g), u.read(g));
    if (g.phase === 'ready') last = 0;
    for (const e of g.events) {
      count[e.k] = (count[e.k] ?? 0) + 1;
      if (e.k === 'fire') { fired++; if (e.perfect) perfect++; }
      if (LIVE.has(e.k)) { const q = g.clock - last; if (q > 5) quiet++; quietest = Math.max(quietest, q); last = g.clock; }
      if (e.k === 'round') { rounds++; clock = g.clock; total += clock; lens.push(clock); if (g.overtime) over++; if (clock > 104.9) decided++; if (clock < 30) short++; }
    }
  }
  const w = g.winner as Side | null;
  if (!w) { console.log('no winner', i); continue; }
  if (w === 'red') red++;
  if (g.round === 3) third++;
  if (a !== b) for (const [s, f, o] of [['red', a, b], ['blue', b, a]] as [Side, FighterId, FighterId][]) { (by[f] ??= [0, 0])[1]++; (pair[`${f}>${o}`] ??= [0, 0])[1]++; if (w === s) { by[f]![0]++; pair[`${f}>${o}`]![0]++; } }
}
lens.sort((x, y) => x - y);
const pc = (x: number, y: number) => `${((100 * x) / y).toFixed(1)}%`;
console.log(`${n} matches, feel ${feel}, ${skill}: red ${pc(red, +n)}, third round ${pc(third, +n)}, round ${(total / rounds).toFixed(1)} s (10% ${lens[Math.floor(lens.length * 0.1)]!.toFixed(0)}, 90% ${lens[Math.floor(lens.length * 0.9)]!.toFixed(0)}), overtime ${pc(over, rounds)}, decided by time ${decided}, under 30 s ${short}, quiet over 5 s ${quiet}, longest ${quietest.toFixed(1)} s, perfect ${pc(perfect, fired)}`);
console.log(Object.entries(by).map(([f, [w, o]]) => `${f} ${pc(w, o)}`).join('  '), '|', Object.entries(pair).map(([f, [w, o]]) => `${f} ${((100 * w) / o).toFixed(0)}`).join('  '));
console.log(Object.entries(count).map(([k, v]) => `${k} ${(v / rounds).toFixed(1)}`).join('  '));
console.log('RAW', JSON.stringify({ red, third, rounds, total, over, by, quiet }));
