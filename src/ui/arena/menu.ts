import words from '../../../content/arena/arena.json';
import season from '../../../content/season/biobuzz.json';
import type { Make } from '../../sim/arena/builds';
import type { Level } from '../../sim/arena/rival';
import type { Item } from '../../sim/arena/story';
import { rankingOf } from '../../sim/arena/score';
import referee from '../../../content/arena/referee.json';
import { hasTwo, isDrill, isMatch, type DrillId, type RoundId } from '../../sim/arena/rounds';
import type { Alliance } from '../../sim/biobuzz';
import type { Points } from '../../sim/arena/world';
import { arenaSaved, saveArena } from '../../progress/arenaStore';
import { el } from '../dom';
import { FIXES, fixDone, type Which } from './codePanel';

/* What the arena's menu and results screens are made of. */

export type Medal = 'gold' | 'silver' | 'bronze';
export interface RoundWords { id: RoundId; /** On show when the menu opens. The rest are under "More ways to play". */ front?: true; name: string; says: string; next?: string; medals?: Record<Medal, number> }
const MODES = words.modes as RoundWords[], DRILL_WORDS = words.drills as (RoundWords & { id: DrillId; medals: Record<Medal, number> })[];
export const ROUNDS: readonly RoundWords[] = [...MODES, ...DRILL_WORDS];
const cap = (s: string) => s[0]!.toUpperCase() + s.slice(1);
export const secs = (s: number): string => `${s.toFixed(1)} s`;
export const medalFor = (r: RoundWords, time: number): Medal | null => (r.medals ? (['gold', 'silver', 'bronze'] as const).find((m) => time <= r.medals![m]) ?? null : null);

/** A row of buttons where one is picked. */
export function pick<T extends string>(label: string, from: readonly { id: string; name: string }[], now: () => string, set: (id: T) => void): HTMLElement {
  const all = from.map((o) => el('button', { type: 'button', class: 'btn', text: o.name, 'aria-pressed': String(o.id === now()), onclick: () => { set(o.id as T); all.forEach((b, i) => b.setAttribute('aria-pressed', String(from[i]!.id === now()))); } }));
  return el('div', { class: 'arena-pick', role: 'group', 'aria-label': label }, el('span', { text: label }), ...all);
}

export function menuBody(on: { round: RoundId; which: Which; begin(id: RoundId): void; battle(): void; openFix(n: number): void; openMatch(file: File): void; robot(): void; level(): void }): { play: HTMLElement[]; picks: HTMLElement } {
  const row = (r: RoundWords) => {
    const best = r.id.startsWith('battle') ? undefined : arenaSaved().best[r.id], medal = best === undefined ? null : medalFor(r, best);
    const mark = r.id === 'cup' ? `${arenaSaved().cups ? `Won: ${arenaSaved().cups}. ` : ''}Next: ${words.cup[arenaSaved().cup]}` : r.id === 'rush' && best !== undefined ? `Best: ${tipsWords(best)}` : r.medals ? (best === undefined ? `Gold: ${r.medals.gold} s` : `${medal ? cap(medal) + ', ' : ''}${secs(best)}`) : best === undefined ? null : `Best: ${best} points`;
    return el('li', {}, el('button', { type: 'button', onclick: () => (r.id === 'battle' || r.id === 'battle2' ? on.battle() : on.begin(r.id)), ...(r.id === on.round ? { 'aria-current': 'true' } : {}) }, el('strong', { text: r.name }), el('span', { text: r.says }), mark ? el('span', { class: medal ? `arena-best is-${medal}` : best === undefined ? 'arena-goal' : 'arena-best', text: mark }) : null));
  };
  const gold = DRILL_WORDS.filter((r) => { const t = arenaSaved().best[r.id]; return t !== undefined && medalFor(r, t) === 'gold'; }).length;
  const partnerSays = el('p', { class: 'arena-robot-says' });
  const sayPartner = () => { partnerSays.textContent = words.partners.find((r) => r.id === arenaSaved().partner)!.says; };
  sayPartner();
  const robotSays = el('p', { class: 'arena-robot-says' });
  const saySo = () => { robotSays.textContent = words.robots.find((r) => r.id === arenaSaved().make)!.says; };
  saySo();
  /** A row that opens. Only one is open at a time, so the menu stays short. */
  const fold = (title: string, says: string, open: boolean, ...inside: (HTMLElement | null)[]) => el('details', { class: 'arena-fold', name: 'arena-fold', ...(open ? { open: true } : {}) }, el('summary', {}, el('strong', { text: title }), el('span', { text: says })), ...inside);
  const more = MODES.filter((r) => !r.front), fixing = typeof on.which === 'number';
  return { play: [
    el('ul', { class: 'arena-rounds' }, ...MODES.filter((r) => r.front).map(row)),
    fold('More ways to play', `Free drive, ${DRILL_WORDS.length} drills, the Cup, two players, saved matches, and code to fix.`, fixing || isDrill(on.round) || more.some((r) => r.id === on.round && r.id !== 'free'),
      el('ul', { class: 'arena-rounds' }, ...more.map(row)),
      el('h3', { text: 'Drills' }), el('p', { text: `${DRILL_WORDS.length} short ones. Each is timed, and your best run comes back as a ghost to race.${gold ? ` Gold medals: ${gold} of ${DRILL_WORDS.length}.` : ''}` }),
      el('ul', { class: 'arena-rounds is-drills' }, ...DRILL_WORDS.map(row)),
      el('h3', { text: 'Saved matches' }), el('p', { text: 'You can save a match as a file when it ends. Open one here to watch it again. The file stays on your computer.' }), filePick(on.openMatch),
      el('h3', { text: 'Fix the code' }), el('p', { text: 'Five programs with one thing wrong in each. Drive it, find it, fix it.' }),
      el('ol', { class: 'arena-fixes' }, ...FIXES.map((f, i) => el('li', {}, el('button', { type: 'button', onclick: () => on.openFix(i), ...(i === on.which ? { 'aria-current': 'true' } : {}) }, el('strong', { text: `${i + 1}. ${f.title}` }), fixDone(i) ? el('span', { class: 'arena-best', text: 'Fixed' }) : null))))),
  ], picks: el('div', { class: 'arena-picks' },
      pick<Make>('Your robot', words.robots, () => arenaSaved().make, (make) => { saveArena({ make }); saySo(); on.robot(); }), robotSays,
      pick<Make>('Player 2’s robot', words.robots, () => arenaSaved().make2, (make2) => { saveArena({ make2 }); if (hasTwo(on.round)) on.level(); }),
      pick<Level>('The computer', words.levels, () => arenaSaved().level, (level) => { saveArena({ level }); if (isMatch(on.round)) on.level(); }),
      pick<string>('Your partner in an official match', words.partners, () => arenaSaved().partner, (partner) => { saveArena({ partner }); sayPartner(); if (on.round === 'full') on.level(); }), partnerSays) };
}

function filePick(open: (f: File) => void): HTMLElement {
  const input = el('input', { type: 'file', accept: '.json,application/json', class: 'sr-only', tabindex: '-1', 'aria-hidden': 'true' }) as HTMLInputElement;
  input.addEventListener('change', () => { const f = input.files?.[0]; input.value = ''; if (f) open(f); });
  return el('div', { class: 'arena-buttons' }, el('button', { type: 'button', class: 'btn', text: 'Open a saved match', onclick: () => input.click() }), input);
}

export const tipsWords = (n: number): string => (n === 1 ? '1 TIP' : `${n} TIPs`);
export const CUP_WORDS: readonly string[] = words.cup;

/** What the player's robot did in one round. */
export interface Counts { launched: number; went: number; misses: Partial<Record<keyof typeof words.misses, number>>; metres: number; top: number }
export const noCounts = (): Counts => ({ launched: 0, went: 0, misses: {}, metres: 0, top: 0 });
/** A few numbers about the driving, one thing to work on, and the drill for it. */
export function coach(c: Counts): { body: HTMLElement; drill: RoundWords } {
  const most = (Object.entries(c.misses) as [keyof typeof words.misses, number][]).sort((a, b) => b[1] - a[1])[0];
  // One bounce out in ten is luck, and nothing to practise.
  const { says, drill } = words.coach[!c.launched ? 'none' : c.went / c.launched >= 0.8 || !most ? 'good' : most[0]];
  if (!isDrill(drill as RoundId)) throw new Error(drill);
  const facts: [string, string][] = [['Launched', String(c.launched)], ['Went in', c.launched ? `${c.went} (${Math.round((100 * c.went) / c.launched)}%)` : '0'], ['Drove', `${Math.round(c.metres)} m`], ['Top speed', `${c.top.toFixed(1)} m/s`]];
  return { body: el('div', { class: 'arena-coach' }, el('h3', { text: 'Your driving' }), el('dl', {}, ...facts.map(([k, v]) => el('div', {}, el('dt', { text: k }), el('dd', { text: v })))), el('p', { text: says })), drill: ROUNDS.find((r) => r.id === drill)! };
}

/** What the program scored by itself. */
export function autoTable(p: Points['auto']): HTMLElement {
  const rows: [string, number][] = [['Left the wall', p.leave], ['HIVE tips', p.tips * season.points.auto.hiveTip], ['Parked', p.park]];
  return el('table', { class: 'arena-points' }, el('tbody', {}, ...rows.map(([k, n]) => el('tr', {}, el('th', { scope: 'row', text: k }), el('td', { text: String(n) }))), el('tr', { class: 'is-total' }, el('th', { scope: 'row', text: 'Total' }), el('td', { text: String(p.total) }))));
}

/** The table at the end of a match, and one sentence on where red's points came from. */
export function pointsTable(s: Record<Alliance, Points>, id: RoundId): HTMLElement {
  const rows: [string, (p: Points) => number][] = [
    ...(id === 'full' ? [['Left the wall in Auto', (p) => p.auto.leave], ['HIVE tips in Auto', (p) => p.auto.tips * season.points.auto.hiveTip], ['Parked in Auto', (p) => p.auto.park]] as [string, (p: Points) => number][] : []),
    ['HIVE TIPS', (p) => p.tipPoints], ['Balls left in the raised CELL', (p) => p.cell],
    ...(id === 'full' ? [['Lowest NECTAR in a FLOWER', (p) => p.nectar], ['Balls in FLOWERS it owns', (p) => p.flower], ['Balls in the GARDEN', (p) => p.garden]] as [string, (p: Points) => number][] : []), ['Parked at the end', (p) => p.park],
    ...(id === 'full' ? [['Fouls by the other side', (p) => p.fouls]] as [string, (p: Points) => number][] : [])];
  const rank = id === 'full' ? rankingOf(s) : null;
  const won = rows.map(([name, of]) => [name, of(s.red)] as const).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]);
  const says = !won.length ? 'Red did not score this time. A HIVE tip is ' + season.points.driver.hiveTip + ' points, so start there.'
    : `Most of red’s points came from: ${won[0]![0]} (${won[0]![1]}).${s.red.park === 0 ? ` Parking at the end would add ${season.points.driver.park} for each robot.` : ''}`;
  return el('div', {},
    el('table', { class: 'arena-points' }, el('thead', {}, el('tr', {}, el('td'), el('th', { scope: 'col', text: 'Red' }), el('th', { scope: 'col', text: 'Blue' }))),
      el('tbody', {}, ...rows.map(([name, of]) => el('tr', {}, el('th', { scope: 'row', text: name }), el('td', { text: String(of(s.red)) }), el('td', { text: String(of(s.blue)) }))),
        el('tr', { class: 'is-total' }, el('th', { scope: 'row', text: 'Total' }), el('td', { text: String(s.red.total) }), el('td', { text: String(s.blue.total) })), rank ? el('tr', {}, el('th', { scope: 'row', text: 'Ranking points' }), el('td', { text: String(rank.red.total) }), el('td', { text: String(rank.blue.total) })) : null)),
    el('p', { text: says }));
}
export const medalWords = (r: RoundWords, time: number): { medal: Medal | null; says: string } => {
  const medal = medalFor(r, time), better = medal === 'gold' ? null : medal === 'silver' ? 'gold' : medal === 'bronze' ? 'silver' : 'bronze';
  return { medal, says: better ? `${cap(better)} is ${secs(r.medals![better])}.` : '' };
};
export const medalName = cap;

const clock = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
type RuleWords = { name: string; call: string };
export const ruleWords = (id: string): RuleWords => (referee.rules as Record<string, RuleWords>)[id]!;
/** One line of what the referee called. */
export const callWords = (i: Item): string => `${referee.levels[i.call!.level]}: ${ruleWords(i.call!.rule).name}. Rule ${i.call!.rule}.`;
/** Every point in the order it came. Tapping one plays that moment. */
export function moments(items: readonly Item[], watch: (i: Item) => void): HTMLElement {
  return el('details', { class: 'arena-moments' }, el('summary', { text: `See every point happen (${items.length})` }), el('p', { text: 'Tap one to watch it.' }),
    el('ol', {}, ...items.map((i) => el('li', {}, el('button', { type: 'button', onclick: () => watch(i) }, el('span', { text: clock(i.t) }), el('b', { class: `is-${i.who}`, text: i.who === 'red' ? 'Red' : 'Blue' }),
      el('span', { text: i.call ? callWords(i) : `${words.points[i.kind as 'tip']}${i.balls ? ` (${i.balls})` : ''}` }), el('strong', { text: i.points ? `+${i.points}${i.rank ? ' ranking' : ''}` : '' }))))));
}
/** What our match leaves out, said where the score is. */
export const simplified = (): HTMLElement => el('details', { class: 'arena-moments' }, el('summary', { text: 'What is simpler than a real match' }), el('p', { text: words.official.say }), el('ul', {}, ...[...words.official.more, ...referee.simple].map((t) => el('li', { text: t }))));
