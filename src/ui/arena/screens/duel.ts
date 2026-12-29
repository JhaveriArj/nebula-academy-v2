import words from '../../../../content/arena/arena.json';
import season from '../../../../content/season/biobuzz.json';
import { SERVER } from '../../../net/address';
import { arenaSaved, saveArena } from '../../../progress/arenaStore';
import type { Battle } from '../../../sim/arena/battle';
import type { Level } from '../../../sim/arena/rival';
import type { Points } from '../../../sim/arena/score';
import type { Alliance } from '../../../sim/biobuzz';
import { el } from '../../dom';
import { battleIntro, battleTable, isFun } from '../battleCard';
import type { Ctx } from '../ctx';
import { button, choice, select, selected, top } from '../parts';
import { choices, FAST, fastNow, matchPlan, picked, programs } from '../setup';
import type { Plan } from '../stage';
import { fastPick, play, robotPick } from './play';
import { matchResults } from './results';

/* 1v1: one robot on each side. Against the computer, against somebody at this computer, or against a friend online. */

export type Kind = 'match' | 'arcade';
export type Best = 1 | 3;
export { FAST };
type Who = 'computer' | 'same';
/** What was picked last time, or a match against the computer. */
const last = () => arenaSaved().duel ?? { who: 'computer' as const, kind: 'match' as const, best: 1 as const };
const begin = (c: Ctx): void => { const { who, kind, best } = last(); round(c, who, { kind, best, red: 0, blue: 0, n: 1 }); };

/** The big choice at the top of Play. */
export function duelBand(c: Ctx): HTMLElement {
  const way = (name: string, says: string, go: () => void) => el('button', { type: 'button', class: 'duel-way', onclick: go }, el('strong', { text: name }), el('span', { text: says }));
  return el('section', { class: 'duel', 'aria-labelledby': 'duel-name' }, el('div', { class: 'duel-name' }, el('h2', { id: 'duel-name', text: '1v1' }), el('p', { text: 'One robot on each side' })),
    el('div', { class: 'duel-ways' },
      way('Computer', 'Pick how good it is', () => duel(c, 'computer')), way('Same computer', 'Two people, one screen', () => duel(c, 'same')),
      // Not shown until there is a server to talk to.
      SERVER ? way('Online friend', 'Send them a code', () => online(c)) : null),
    arenaSaved().duel ? el('button', { type: 'button', class: 'duel-again', onclick: () => begin(c) }, el('strong', { text: 'Start the last one again' }), el('span', { text: `${last().who === 'same' ? 'Same computer' : 'Computer'}, ${last().kind === 'arcade' ? 'Arcade' : 'BIOBUZZ match'}${last().best === 3 ? ', best of three' : ''}` })) : null);
}
/** Only this loads the online part, and nothing connects until a button on that screen is pressed. */
function online(c: Ctx, code: string | null = null): void { void import('./online').then((m) => m.onlineStart(c, code)).catch(() => c.ask('The online part did not load', 'Check your connection and try again. Everything else in the arena still works.', { text: 'OK', main: true })); }
/** Somebody opened a link with a code in it. */
export function invited(c: Ctx, code: string): void {
  play(c);
  history.replaceState(history.state, '', '#/drive/play');
  if (SERVER) online(c, code); else c.ask('Online matches are not open yet', 'You can still play against the computer, or with a friend at this computer.', { text: 'OK', main: true });
}

/** What kind of match, and how many. */
export const kindPick = (now: () => Kind, set: (k: Kind) => void): HTMLElement => choice<Kind>('What to play', [{ id: 'match', name: 'BIOBUZZ match', says: 'The real game: 30 seconds of auto, then 2 minutes of driving, with the real points and fouls.' }, { id: 'arcade', name: 'Arcade', says: '90 seconds of power-ups and crashes. Our own rules, not FTC rules.' }], now, set, { says: true });
export const bestPick = (now: () => Best, set: (b: Best) => void): HTMLElement => choice<'1' | '3'>('How many', [{ id: '1', name: 'One match' }, { id: '3', name: 'Best of three' }], () => String(now()) as '1', (v) => set(Number(v) as Best));
export function programPick(name: 'auto' | 'drive', label: string, now: string, set: (id: string) => void, own = true): HTMLElement {
  const all = choices(name).filter((x) => own || !x.mine), at = all.find((x) => x.id === now) ?? all[0]!, says = el('p', { class: 'pick-says', text: at.says });
  return el('div', { class: 'choose' }, select(label, all.map((x) => ({ id: x.id, name: x.name, ...(all.some((y) => y.mine) ? { group: x.mine ? 'Your presets' : 'Presets' } : {}) })), at.id, (id) => { set(id); says.textContent = all.find((x) => x.id === id)!.says; }), says);
}

function duel(c: Ctx, who: Who): void {
  const { kind } = last(), save = (change: Partial<{ kind: Kind; best: Best }>) => saveArena({ duel: { ...last(), who, ...change } });
  const again = () => duel(c, who), arcade = kind === 'arcade', two = who === 'same';
  const side = (second: boolean, name: string) => el('section', { class: `setup-col is-${second ? 'blue' : 'red'}` }, el('h2', { text: name }), arcade ? fastPick('Robot', second) : robotPick('Robot', second, again),
    arcade || (second && !two) ? null : programPick('auto', 'First 30 seconds', picked('auto', second).id, (id) => saveArena(second ? { autoPick2: id } : { autoPick: id })),
    second && !two ? null : programPick('drive', 'Driving', picked('drive', second).id, (id) => saveArena(second ? { drivePick2: id } : { drivePick: id })),
    second && !two ? choice<Level>('How good it is', words.levels as { id: Level; name: string }[], () => arenaSaved().level as Level, (level) => saveArena({ level })) : null,
    second && !two && !arcade ? el('p', { class: 'pick-says', text: 'It picks its own way to play.' }) : null);
  const start = button('Start', () => { save({}); begin(c); }, true);
  const sheet = c.sheet('wide', '1v1', top(two ? '1v1 at this computer' : '1v1 against the computer', { text: 'Back', go: () => play(c) }),
    el('div', { class: 'pick-pair duel-rules' }, kindPick(() => kind, (k) => { save({ kind: k }); again(); }), bestPick(() => last().best, (b) => save({ best: b }))),
    el('div', { class: 'setup' }, side(false, two ? 'Player 1, red' : 'You, red'), side(true, two ? 'Player 2, blue' : 'The computer, blue')),
    arcade ? battleIntro(false) : null,
    el('div', { class: 'sheet-foot' }, start));
  sheet.classList.add('has-foot');
  // Everything is as it was last time, so the next press can start it.
  start.focus({ preventScroll: true });
}

/** How a best of three stands. */
export interface Series { kind: Kind; best: Best; red: number; blue: number; n: number }
export const settled = (s: Series): boolean => s.best === 1 || Math.max(s.red, s.blue) >= 2;
export function seriesSays(s: Series, names: Record<Alliance, string>): { title: string | null; line: string | null; next: string } {
  if (s.best === 1) return { title: null, line: null, next: 'Rematch' };
  const { red, blue } = s, won = red > blue ? 'red' : 'blue', wins = names[won] === 'You' ? 'You win' : `${names[won]} wins`;
  return settled(s) ? { title: `${wins} the best of three, ${Math.max(red, blue)} to ${Math.min(red, blue)}`, line: null, next: 'Rematch' } : { title: null, line: `Matches won: ${names.red} ${red}, ${names.blue} ${blue}. First to 2 wins.`, next: 'Next match' };
}
export const wonBy = (p: Record<Alliance, number>, names: Record<Alliance, string>): string => { const w = p.red === p.blue ? null : p.red > p.blue ? 'red' as const : 'blue' as const; return w ? (names[w] === 'You' ? 'You win' : `${names[w]} wins`) : 'A tie'; };

/** One match of a series, and what comes after it. `swap` puts player 1 on the blue side. */
export function round(c: Ctx, who: Who, s: Series, swap = false): void {
  const two = who === 'same', back = () => duel(c, who), first = two ? 'Player 1' : 'You', second = two ? 'Player 2' : 'The computer', side: Alliance = swap ? 'blue' : 'red';
  const names = swap ? { red: second, blue: first } : { red: first, blue: second };
  const plan: Plan = s.kind === 'match' ? ((p) => ({ ...p, picks: { ...p.picks, side, size: 1 as const } }))(matchPlan(two ? 'against' : undefined))
    : { mode: 'arcade', id: two ? 'battle2' : 'battle', picks: { make: fastNow().make, make2: fastNow(true).make, level: arenaSaved().level as Level, side }, ...programs(fastNow(), fastNow(true)), auto: undefined, auto2: undefined };
  if (s.kind === 'match' && !two) plan.picks = { ...plan.picks, crew: undefined };
  if (s.best === 3) plan.says = `Match ${s.n} of the best of three`;
  c.play({ plan, quit: { text: 'Leave this match', go: back }, again: () => round(c, who, s, swap), over() {
    const { game, sound } = c.stage, { arena } = game, score = arena.score(), p = { red: score.red.total, blue: score.blue.total }, now = { ...s };
    if (p.red !== p.blue) now[p.red > p.blue ? 'red' : 'blue']++;
    const says = seriesSays(now, names), after: Series = settled(now) ? { ...now, red: 0, blue: 0, n: 1 } : { ...now, n: now.n + 1 };
    // Wins belong to the players, so they go with them to the other side.
    const next = [selected(says.next, () => round(c, who, after, swap)), button('Swap sides', () => round(c, who, { ...after, red: after.blue, blue: after.red }, !swap)), button('Change robots', back)];
    if (s.kind === 'match') { matchResults(c, { plan, back, next, title: says.title ?? wonBy(p, names), ...(says.line ? { line: says.line } : {}) }); return; }
    sound.play(settled(now) ? 'medal' : 'end');
    const big = arena.battle!.all.filter((e) => e.kind === 'stun' || e.kind === 'hit').sort((x, y) => (y.force ?? 0) - (x.force ?? 0))[0];
    c.sheet('side', 'Arcade results', el('h1', { text: says.title ?? wonBy(p, names) }), el('div', { class: 'row' }, ...next), battleTable(arena.battle!), says.line ? el('p', { text: says.line }) : null, isFun(),
      big ? el('div', { class: 'row' }, button('Watch the biggest hit', () => c.watch(game.past.filter((m) => m.shown.t > big.t - 1.6 && m.shown.t < big.t + 2.2), 0.25))) : null);
    next[0]!.focus({ preventScroll: true });
  } });
}

/** The score of a match, line by line, for a screen that has nothing else. */
export function pointsTable(s: Record<Alliance, Points>, heads: Record<Alliance, string>): HTMLElement {
  const w = words.points, lines: [string, (p: Points) => number][] = [[w.leave, (p) => p.auto.leave], [w.autoTip, (p) => p.auto.tips * season.points.auto.hiveTip], [w.autoPark, (p) => p.auto.park], [w.tip, (p) => p.tipPoints], [w.cell, (p) => p.cell], [w.garden, (p) => p.garden], [w.nectar, (p) => p.nectar], [w.flower, (p) => p.flower], [w.park, (p) => p.park], ['Fouls by the other side', (p) => p.fouls]];
  const row = (name: string, of: (p: Points) => number, cls = '') => el('tr', { class: `is-on ${cls}` }, el('th', { scope: 'row', text: name }), el('td', { class: 'is-red', text: String(of(s.red)) }), el('td', { class: 'is-blue', text: String(of(s.blue)) }));
  return el('table', { class: 'scores' }, el('thead', {}, el('tr', {}, el('th'), el('th', { scope: 'col', class: 'is-red', text: heads.red }), el('th', { scope: 'col', class: 'is-blue', text: heads.blue }))), el('tbody', {}, ...lines.filter(([, of]) => of(s.red) || of(s.blue)).map(([name, of]) => row(name, of)), row('Total', (p) => p.total, 'is-total')));
}
export const arcadeTable = (b: Battle): HTMLElement => battleTable(b);
