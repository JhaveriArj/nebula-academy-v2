import words from '../../../content/arena/arena.json';
import season from '../../../content/season/biobuzz.json';
import type { Make } from '../../sim/arena/builds';
import type { Level } from '../../sim/arena/rival';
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
function pick<T extends string>(label: string, from: readonly { id: string; name: string }[], now: () => string, set: (id: T) => void): HTMLElement {
  const all = from.map((o) => el('button', { type: 'button', class: 'btn', text: o.name, 'aria-pressed': String(o.id === now()), onclick: () => { set(o.id as T); all.forEach((b, i) => b.setAttribute('aria-pressed', String(from[i]!.id === now()))); } }));
  return el('div', { class: 'arena-pick', role: 'group', 'aria-label': label }, el('span', { text: label }), ...all);
}

export function menuBody(on: { round: RoundId; which: Which; begin(id: RoundId): void; openFix(n: number): void; robot(): void; level(): void }): { play: HTMLElement[]; picks: HTMLElement } {
  const row = (r: RoundWords) => {
    const best = arenaSaved().best[r.id], medal = best === undefined ? null : medalFor(r, best);
    const mark = r.id === 'cup' ? `${arenaSaved().cups ? `Won: ${arenaSaved().cups}. ` : ''}Next: ${words.cup[arenaSaved().cup]}` : r.id === 'rush' && best !== undefined ? `Best: ${tipsWords(best)}` : r.medals ? (best === undefined ? `Gold: ${r.medals.gold} s` : `${medal ? cap(medal) + ', ' : ''}${secs(best)}`) : best === undefined ? null : `Best: ${best} points`;
    return el('li', {}, el('button', { type: 'button', onclick: () => on.begin(r.id), ...(r.id === on.round ? { 'aria-current': 'true' } : {}) }, el('strong', { text: r.name }), el('span', { text: r.says }), mark ? el('span', { class: medal ? `arena-best is-${medal}` : best === undefined ? 'arena-goal' : 'arena-best', text: mark }) : null));
  };
  const gold = DRILL_WORDS.filter((r) => { const t = arenaSaved().best[r.id]; return t !== undefined && medalFor(r, t) === 'gold'; }).length;
  const robotSays = el('p', { class: 'arena-robot-says' });
  const saySo = () => { robotSays.textContent = words.robots.find((r) => r.id === arenaSaved().make)!.says; };
  saySo();
  /** A row that opens. Only one is open at a time, so the menu stays short. */
  const fold = (title: string, says: string, open: boolean, ...inside: (HTMLElement | null)[]) => el('details', { class: 'arena-fold', name: 'arena-fold', ...(open ? { open: true } : {}) }, el('summary', {}, el('strong', { text: title }), el('span', { text: says })), ...inside);
  const more = MODES.filter((r) => !r.front), fixing = typeof on.which === 'number';
  return { play: [
    el('ul', { class: 'arena-rounds' }, ...MODES.filter((r) => r.front).map(row)),
    fold('Drills', `Ten short ones. Each is timed, and your best run comes back as a ghost to race.${gold ? ` Gold medals: ${gold} of ${DRILL_WORDS.length}.` : ''}`, isDrill(on.round) && !fixing,
      el('ul', { class: 'arena-rounds is-drills' }, ...DRILL_WORDS.map(row))),
    fold('More ways to play', 'Longer matches, the Cup, two players, and code to fix.', fixing || more.some((r) => r.id === on.round),
      el('ul', { class: 'arena-rounds' }, ...more.map(row)),
      el('h3', { text: 'Fix the code' }), el('p', { text: 'Five programs with one thing wrong in each. Drive it, find it, fix it.' }),
      el('ol', { class: 'arena-fixes' }, ...FIXES.map((f, i) => el('li', {}, el('button', { type: 'button', onclick: () => on.openFix(i), ...(i === on.which ? { 'aria-current': 'true' } : {}) }, el('strong', { text: `${i + 1}. ${f.title}` }), fixDone(i) ? el('span', { class: 'arena-best', text: 'Fixed' }) : null))))),
  ], picks: el('div', { class: 'arena-picks' },
      pick<Make>('Your robot', words.robots, () => arenaSaved().make, (make) => { saveArena({ make }); saySo(); on.robot(); }), robotSays,
      pick<Make>('Player 2’s robot', words.robots, () => arenaSaved().make2, (make2) => { saveArena({ make2 }); if (hasTwo(on.round)) on.level(); }),
      pick<Level>('The computer', words.levels, () => arenaSaved().level, (level) => { saveArena({ level }); if (isMatch(on.round)) on.level(); })) };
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
    ['HIVE tips', (p) => p.tipPoints], ['Balls left in the HIVE', (p) => p.cell], ['Balls in the GARDEN', (p) => p.garden], ['Parked at the end', (p) => p.park]];
  const won = rows.map(([name, of]) => [name, of(s.red)] as const).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]);
  const says = !won.length ? 'Red did not score this time. A HIVE tip is ' + season.points.driver.hiveTip + ' points, so start there.'
    : `Most of red’s points came from: ${won[0]![0]} (${won[0]![1]}).${s.red.park === 0 ? ` Parking at the end would add ${season.points.driver.park} for each robot.` : ''}`;
  return el('div', {},
    el('table', { class: 'arena-points' }, el('thead', {}, el('tr', {}, el('td'), el('th', { scope: 'col', text: 'Red' }), el('th', { scope: 'col', text: 'Blue' }))),
      el('tbody', {}, ...rows.map(([name, of]) => el('tr', {}, el('th', { scope: 'row', text: name }), el('td', { text: String(of(s.red)) }), el('td', { text: String(of(s.blue)) }))),
        el('tr', { class: 'is-total' }, el('th', { scope: 'row', text: 'Total' }), el('td', { text: String(s.red.total) }), el('td', { text: String(s.blue.total) })))),
    el('p', { text: says }));
}
export const medalWords = (r: RoundWords, time: number): { medal: Medal | null; says: string } => {
  const medal = medalFor(r, time), better = medal === 'gold' ? null : medal === 'silver' ? 'gold' : medal === 'bronze' ? 'silver' : 'bronze';
  return { medal, says: better ? `${cap(better)} is ${secs(r.medals![better])}.` : '' };
};
export const medalName = cap;
