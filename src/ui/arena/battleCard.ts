import words from '../../../content/arena/arena.json';
import { BATTLE, type Battle, type Fighter, type Power } from '../../sim/arena/battle';
import type { Alliance } from '../../sim/biobuzz';
import { el } from '../dom';

/* The words of Battle: its rules, what happens as it plays, and the results. */

const say = words.battle;
export const numbers = (t: string, more: Record<string, string | number> = {}): string =>
  Object.entries({ ball: BATTLE.ball, tip: BATTLE.tip, stun: BATTLE.stunS, safe: BATTLE.safeS, every: BATTLE.everyS, last: BATTLE.lastS, ...more }).reduce((s, [k, v]) => s.replaceAll(`{${k}}`, String(v)), t);
export const powerWords = (p: Power) => say.powers.find((x) => x.id === p)!;
export const isFun = (): HTMLElement => el('p', { class: 'arena-fun', text: say.fun });

/** Before the first round: the rules, and each power-up with the way to beat it. */
/** `rounds` is false where the screen says by itself how many matches there are. */
export function battleIntro(picks: HTMLElement, rounds = true): HTMLElement {
  return el('div', {}, isFun(), el('ul', { class: 'battle-rules' }, ...(rounds ? say.rules : say.rules.slice(0, -1)).map((t) => el('li', { text: numbers(t) }))), picks,
    el('h3', { text: 'Power-ups, and how to beat them' }), el('dl', { class: 'battle-powers' }, ...say.powers.map((p) => el('div', {}, el('dt', { 'data-power': p.id, text: p.name }), el('dd', {}, `${p.does} `, el('span', { text: p.counter }))))));
}

export function battleTable(b: Battle): HTMLElement {
  const row = (name: string, of: (f: Fighter) => number, cls = '') => el('tr', cls ? { class: cls } : {}, el('th', { scope: 'row', text: name }), el('td', { text: String(of(b.red)) }), el('td', { text: String(of(b.blue)) }));
  return el('table', { class: 'arena-points' }, el('thead', {}, el('tr', {}, el('th'), el('th', { scope: 'col', text: 'Red' }), el('th', { scope: 'col', text: 'Blue' }))),
    el('tbody', {}, row('Balls in the HIVE', (f) => f.balls), row('HIVE TIPS', (f) => f.tips), row('Hard hits', (f) => f.hits), row('Power-ups', (f) => f.took), row('Points', (f) => f.points, 'is-total')));
}
const other = (w: Alliance): Alliance => (w === 'red' ? 'blue' : 'red');

/** What to say about something that happened, and how it feels to player 1. Online, `us` is your own side. */
export function battleSays(e: Battle['now'][number], two: boolean, us: Alliance = 'red', them = 'Blue'): { text: string; tone: 'good' | 'bad' | ''; shout?: string } | null {
  const p = e.power ? powerWords(e.power).name : '', mine = e.who === us, name = (w: Alliance) => (w === us ? (two ? 'Player 1' : 'You') : two ? 'Player 2' : them), n = e.balls === 1 ? '1 ball' : `${e.balls ?? 0} balls`;
  if (e.kind === 'power') return { text: numbers(say.say.power, { power: p }), tone: '' };
  if (e.kind === 'took') return { text: numbers(say.say.tookRed, { who: name(e.who!), power: p }), tone: mine ? 'good' : 'bad' };
  if (e.kind === 'last') return { text: say.say.last, tone: 'good', shout: 'DOUBLE' };
  if (e.kind === 'blocked') return { text: say.say.blocked, tone: mine ? 'good' : 'bad' };
  if (two) return e.kind === 'stun' ? { text: `${name(other(e.who!))} stunned ${name(e.who!)}`, tone: '', shout: 'CRASH' } : e.balls ? { text: `${name(other(e.who!))} knocked ${n} out`, tone: '' } : null;
  if (e.kind === 'stun') return { text: mine ? say.say.stunYou : say.say.stunThem, tone: mine ? 'bad' : 'good', shout: 'CRASH' };
  return e.balls ? { text: numbers(mine ? say.say.hitYou : say.say.hitThem, { n }), tone: mine ? 'bad' : 'good' } : null;
}

/** The line under the hint: what you have, what they have and how to beat it, or why the hint is right. */
export function battleWhy(b: Battle, best: string, who: Alliance = 'red'): string {
  const me = b[who], them = b[other(who)];
  if (b.double) return say.why.double;
  if (me.power) { const w = powerWords(me.power); return `${w.name}${me.power === 'mega' ? `: ${me.mega} left` : `: ${Math.ceil(me.powerS)} s`}. ${w.does}`; }
  if (them.power) { const w = powerWords(them.power); return `They have ${w.name}. ${w.counter}`; }
  return numbers((say.why as Record<string, string>)[best] ?? '');
}
