import data from '../../../content/arena/event.json';
import type { Alliance } from '../biobuzz';
import { MAKES, STOCK } from './builds';
import { LEVELS, type Level } from './rival';
import type { Crew, Partner } from './rounds';

/* A whole event with invented teams: 5 qualification matches for each of 12 teams, rankings, ALLIANCE selection
   and a double elimination playoff for 4 ALLIANCES. Sections 13.6 and 13.7 of the manual. You play your own
   matches in the arena. The rest are worked out here from how strong each team is. */

export const YOU = 'you';
export interface Team { id: string; name: string; crew: Crew }
const ROLES: Record<string, Partner | 'guard'> = { own: 'own', collect: 'collect', flowers: 'flowers', guard: 'guard' };
const TEAMS: readonly Team[] = data.teams.map((t) => ({ id: t.id, name: t.name, crew: { spec: STOCK[MAKES.find((m) => m === t.make)!], level: LEVELS.find((l) => l === t.skill)!, role: ROLES[t.job]! } }));
export const teamName = (id: string): string => (id === YOU ? data.you : TEAMS.find((t) => t.id === id)?.name ?? '');
export const teamOf = (id: string): Team | undefined => TEAMS.find((t) => t.id === id);
const ALL: readonly string[] = [YOU, ...TEAMS.map((t) => t.id)];
export const ROUNDS_EACH = 5;

/** What one side did in one match. */
export interface Side { points: number; /** Without the points it was given for fouls. */ clean: number; tips: number; auto: number; rp: number }
export type Result = Record<Alliance, Side>;
export interface Match { n: number; red: [string, string]; blue: [string, string]; result: Result | null }
export type Stage = 'quals' | 'pick' | 'playoffs' | 'done';
/** One match of the bracket. ALLIANCES are counted from 0. */
export interface Knockout { name: string; red: number; blue: number; /** Every time it was played: a tie is played again. */ results: Result[]; winner: number | null }
export interface EventState { v: 1; seed: number; stage: Stage; quals: Match[]; /** Captain, then partner. */ alliances: [string, string][]; bracket: Knockout[]; champion: number | null }

const chancer = (seed: number) => { let s = 1 + (seed * 7919) % 2147483646; for (let i = 0; i < 5; i++) s = (s * 16807) % 2147483647; return () => (s = (s * 16807) % 2147483647) / 2147483647; };

/** Every team plays 5 times. Each round tries many orders and keeps the one where partners, opponents and colours repeat least. */
export function schedule(seed: number): Match[] {
  const chance = chancer(seed), met = new Map<string, number>(), reds = new Map<string, number>(), out: Match[] = [];
  const key = (a: string, b: string, kind: string) => [a, b].sort().join() + kind, had = (k: string) => met.get(k) ?? 0;
  const foes = (m: Match) => m.red.flatMap((r) => m.blue.map((b) => key(r, b, ' v'))), mates = (m: Match) => [m.red, m.blue].map(([a, b]) => key(a, b, ' +'));
  const cost = (m: Match) => mates(m).reduce((n, k) => n + had(k) * 100, 0) + foes(m).reduce((n, k) => n + had(k) ** 2 * 3, 0) + m.red.reduce((n, id) => n + (reds.get(id) ?? 0), 0) - m.blue.reduce((n, id) => n + (reds.get(id) ?? 0), 0);
  for (let r = 0; r < ROUNDS_EACH; r++) {
    let best: Match[] = [], least = Infinity;
    for (let go = 0; go < 400; go++) {
      const bag = [...ALL];
      for (let i = bag.length - 1; i > 0; i--) { const j = Math.floor(chance() * (i + 1)); [bag[i], bag[j]] = [bag[j]!, bag[i]!]; }
      const three = [0, 4, 8].map((i, n): Match => ({ n: r * 3 + n + 1, red: [bag[i]!, bag[i + 1]!], blue: [bag[i + 2]!, bag[i + 3]!], result: null })), c = three.reduce((n, m) => n + cost(m), 0);
      if (c < least) { least = c; best = three; }
    }
    for (const m of best) { for (const k of [...mates(m), ...foes(m)]) met.set(k, had(k) + 1); for (const id of m.red) reds.set(id, (reds.get(id) ?? 0) + 1); }
    out.push(...best);
  }
  return out;
}

export const newEvent = (seed: number): EventState => ({ v: 1, seed, stage: 'quals', quals: schedule(seed), alliances: [], bracket: [], champion: null });

/** About how many points one robot of each kind makes in a match. Measured from matches the computer played here. */
const MAKES_POINTS: Record<Level, { points: number; tips: number; auto: number }> = {
  easy: { points: 52, tips: 1.7, auto: 17 }, medium: { points: 69, tips: 2.7, auto: 19 }, hard: { points: 84, tips: 3.5, auto: 25 }, expert: { points: 84, tips: 3.5, auto: 27 },
};
const strength = (id: string): (typeof MAKES_POINTS)[Level] => MAKES_POINTS[teamOf(id)?.crew.level ?? 'medium'];
/** A match nobody drives. */
export function workOut(red: readonly string[], blue: readonly string[], seed: number): Result {
  const chance = chancer(seed), swing = () => 0.62 + 0.76 * (chance() + chance()) / 2;
  const side = (ids: readonly string[]) => { const k = swing(), sum = (of: 'points' | 'tips' | 'auto') => ids.reduce((n, id) => n + strength(id)[of], 0); return { points: Math.round(sum('points') * k), tips: Math.round(sum('tips') * k), auto: Math.round((sum('auto') * swing()) / 5) * 5, fouls: chance() < 0.16 ? 5 : chance() < 0.06 ? 15 : 0 }; };
  const r = side(red), b = side(blue);
  const make = (me: typeof r, you: typeof r): Side => ({ points: me.points + you.fouls, clean: me.points, tips: me.tips, auto: me.auto, rp: 0 });
  const out: Result = { red: make(r, b), blue: make(b, r) };
  const rp = (me: Side, you: Side) => (me.points > you.points ? 3 : me.points === you.points ? 1 : 0) + (me.auto >= 20 ? 1 : 0) + (me.tips >= 4 ? 1 : 0) + (me.tips >= 7 ? 1 : 0);
  out.red.rp = rp(out.red, out.blue); out.blue.rp = rp(out.blue, out.red);
  return out;
}

export interface Rank { id: string; rank: number; score: number; clean: number; tips: number; auto: number; played: number; won: number; lost: number; tied: number }
/** Table 13-1: ranking score, then points without fouls, TIPS and AUTO. A draw after that goes by the seed. */
export function rankings(e: EventState): Rank[] {
  const chance = chancer(e.seed + 99), luck = new Map(ALL.map((id) => [id, chance()]));
  const rows = ALL.map((id): Rank => {
    const mine = e.quals.filter((m) => m.result && (m.red.includes(id) || m.blue.includes(id))).map((m) => { const who = m.red.includes(id) ? 'red' as const : 'blue' as const; return { me: m.result![who], you: m.result![who === 'red' ? 'blue' : 'red'] }; });
    const mean = (of: (s: Side) => number) => (mine.length ? mine.reduce((n, m) => n + of(m.me), 0) / mine.length : 0);
    return { id, rank: 0, score: mean((s) => s.rp), clean: mean((s) => s.clean), tips: mean((s) => s.tips), auto: mean((s) => s.auto), played: mine.length, won: mine.filter((m) => m.me.points > m.you.points).length, lost: mine.filter((m) => m.me.points < m.you.points).length, tied: mine.filter((m) => m.me.points === m.you.points).length };
  });
  rows.sort((a, b) => b.score - a.score || b.clean - a.clean || b.tips - a.tips || b.auto - a.auto || luck.get(a.id)! - luck.get(b.id)!);
  return rows.map((r, i) => ({ ...r, rank: i + 1 }));
}

/** Plays every match up to your next one. Yours waits for you. */
export function catchUp(e: EventState): EventState {
  const quals = e.quals.map((m) => ({ ...m }));
  for (const m of quals) { if (m.result) continue; if ([...m.red, ...m.blue].includes(YOU)) break; m.result = workOut(m.red, m.blue, e.seed * 31 + m.n); }
  const next = { ...e, quals };
  return e.stage === 'quals' && quals.every((m) => m.result) ? { ...next, stage: 'pick' } : next;
}
/** Your next qualification match. */
export const yourMatch = (e: EventState): Match | null => e.quals.find((m) => !m.result && [...m.red, ...m.blue].includes(YOU)) ?? null;
export function finishMatch(e: EventState, result: Result): EventState { const m = yourMatch(e); return m ? catchUp({ ...e, quals: e.quals.map((q) => (q.n === m.n ? { ...q, result } : q)) }) : e; }

/* ------------------------------------------------------------ ALLIANCE selection */

export interface Picking { /** ALLIANCES so far. */ alliances: [string, string][]; /** Whose turn it is, when somebody must still pick. */ captain: string | null; /** Teams that can still be picked, best first. */ free: string[] }
/** Goes round the captains. The computer picks the best team left. It stops when the captain is you. */
export function picking(e: EventState, yours: string | null): Picking {
  const order = rankings(e).map((r) => r.id), alliances: [string, string][] = [];
  let mine = yours;
  while (alliances.length < 4) {
    const taken = new Set(alliances.flat()), free = order.filter((id) => !taken.has(id)), captain = free[0]!, others = free.slice(1);
    if (captain === YOU && (!mine || !others.includes(mine))) return { alliances, captain, free: others };
    const pick = captain === YOU ? mine! : best(others);
    if (captain === YOU) mine = null;
    alliances.push([captain, pick]);
  }
  const taken = new Set(alliances.flat());
  return { alliances, captain: null, free: order.filter((id) => !taken.has(id)) };
  function best(from: string[]): string { return from.reduce((p, q) => (want(q, from) > want(p, from) ? q : p)); }
  /** A captain looks at how strong a team is and where it is ranked. */
  function want(id: string, from: string[]): number { const r = rankings(e).find((x) => x.id === id)!; return r.clean - from.indexOf(id) * 3; }
}
export function startPlayoffs(e: EventState, alliances: [string, string][]): EventState {
  const first: Knockout[] = [{ name: 'Round 1, match 1', red: 0, blue: 3, results: [], winner: null }, { name: 'Round 1, match 2', red: 1, blue: 2, results: [], winner: null }];
  return bracketOn({ ...e, stage: 'playoffs', alliances, bracket: first });
}
export const yourAlliance = (e: EventState): number => e.alliances.findIndex((a) => a.includes(YOU));
/** The next match in the bracket, or null when it is over. */
export const nextKnockout = (e: EventState): Knockout | null => e.bracket.find((k) => k.winner === null) ?? null;
const winnerOf = (r: Result): Alliance | null => (r.red.points === r.blue.points ? null : r.red.points > r.blue.points ? 'red' : 'blue');

/** Adds the matches that can be played now, and plays the ones you are not in. */
function bracketOn(e: EventState): EventState {
  const bracket = e.bracket.map((k) => ({ ...k, results: [...k.results] })), mine = yourAlliance(e);
  let champion: number | null = null;
  const lost = (k: Knockout) => (k.winner === k.red ? k.blue : k.red), add = (name: string, red: number, blue: number) => bracket.push({ name, red, blue, results: [], winner: null });
  for (let guard = 0; guard < 40; guard++) {
    const open = bracket.find((k) => k.winner === null);
    if (open) {
      if (open.red === mine || open.blue === mine) break;
      const r = workOut(e.alliances[open.red]!, e.alliances[open.blue]!, e.seed * 57 + bracket.length * 11 + open.results.length), w = winnerOf(r);
      open.results.push(r);
      if (w) open.winner = open[w];
      continue;
    }
    const [a, b, low, up, lowFinal, final, again] = bracket;
    if (!low) { add('Round 2, lower bracket', lost(a!), lost(b!)); add('Round 2, upper bracket', a!.winner!, b!.winner!); }
    else if (!lowFinal) add('Round 3, lower bracket', lost(up!), low.winner!);
    else if (!final) add('Final', up!.winner!, lowFinal.winner!);
    // The side from the upper bracket has to lose twice.
    else if (!again && final.winner !== up!.winner) add('Final, second match', up!.winner!, lowFinal.winner!);
    else { champion = (again ?? final).winner; break; }
  }
  return { ...e, bracket, champion, stage: champion === null ? 'playoffs' : 'done' };
}
export function finishKnockout(e: EventState, result: Result): EventState {
  const at = e.bracket.findIndex((k) => k.winner === null), k = e.bracket[at];
  if (!k) return e;
  const w = winnerOf(result), next: Knockout = { ...k, results: [...k.results, result], winner: w ? k[w] : null };
  return bracketOn({ ...e, bracket: e.bracket.map((x, i) => (i === at ? next : x)) });
}

/** Who is in your next match, and which side you are on. */
export function lineUp(e: EventState): { name: string; who: Alliance; partner: string; them: [string, string] } | null {
  const seat = (name: string, red: readonly string[], blue: readonly string[]) => { const who = red.includes(YOU) ? 'red' as const : 'blue' as const, us = who === 'red' ? red : blue, them = who === 'red' ? blue : red; return { name, who, partner: us.find((id) => id !== YOU)!, them: [them[0]!, them[1]!] as [string, string] }; };
  if (e.stage === 'quals') { const m = yourMatch(e); return m && seat(`Qualification ${m.n}`, m.red, m.blue); }
  if (e.stage !== 'playoffs') return null;
  const k = nextKnockout(e), mine = yourAlliance(e);
  return k && (k.red === mine || k.blue === mine) ? seat(k.name, e.alliances[k.red]!, e.alliances[k.blue]!) : null;
}
export const crewFor = (l: NonNullable<ReturnType<typeof lineUp>>): [Crew, Crew, Crew] => [teamOf(l.partner)!.crew, teamOf(l.them[0])!.crew, teamOf(l.them[1])!.crew];

/** Reads a saved event, or says it is not one. */
export function readEvent(raw: unknown): EventState | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const e = raw as EventState, num = (n: unknown) => typeof n === 'number' && Number.isFinite(n) && n >= 0, id = (x: unknown) => ALL.includes(x as string), pair = (p: unknown): p is [string, string] => Array.isArray(p) && p.length === 2 && p.every(id);
  const side = (s: unknown) => typeof s === 'object' && s !== null && (['points', 'clean', 'tips', 'auto', 'rp'] as const).every((k) => num((s as Side)[k])), result = (r: unknown) => typeof r === 'object' && r !== null && side((r as Result).red) && side((r as Result).blue);
  if (e.v !== 1 || !num(e.seed) || !['quals', 'pick', 'playoffs', 'done'].includes(e.stage) || !Array.isArray(e.quals) || e.quals.length !== (ALL.length * ROUNDS_EACH) / 4 || !Array.isArray(e.alliances) || !Array.isArray(e.bracket) || e.bracket.length > 7) return null;
  if (!e.quals.every((m) => num(m?.n) && pair(m.red) && pair(m.blue) && (m.result === null || result(m.result))) || !e.alliances.every(pair)) return null;
  const spot = (n: unknown) => Number.isInteger(n) && (n as number) >= 0 && (n as number) < 4;
  if (e.stage !== 'quals' && e.stage !== 'pick' && e.alliances.length !== 4) return null;
  if (!e.bracket.every((k) => typeof k?.name === 'string' && k.name.length < 60 && spot(k.red) && spot(k.blue) && Array.isArray(k.results) && k.results.every(result) && (k.winner === null || spot(k.winner)))) return null;
  return e.champion === null || spot(e.champion) ? e : null;
}
