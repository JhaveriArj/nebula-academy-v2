import words from '../../../content/arena/arena.json';
import type { Item } from '../../sim/arena/story';
import referee from '../../../content/arena/referee.json';
import { isDrill, isTimed, type DrillId, type RoundId } from '../../sim/arena/rounds';
import { el } from '../dom';

/* The words and small pieces that the arena's screens share. */

export type Medal = 'gold' | 'silver' | 'bronze';
export interface RoundWords { id: RoundId; /** On show when the menu opens. The rest are under "More ways to play". */ front?: true; name: string; says: string; next?: string; medals?: Record<Medal, number> }
const MODES = words.modes as RoundWords[], DRILL_WORDS = words.drills as (RoundWords & { id: DrillId; medals: Record<Medal, number> })[];
export const ROUNDS: readonly RoundWords[] = [...MODES, ...DRILL_WORDS];
const cap = (s: string) => s[0]!.toUpperCase() + s.slice(1);
export const secs = (s: number): string => `${s.toFixed(1)} s`;
/** A best in the right unit: seconds for a race, points for a drill that lasts a set time. */
export const scoreWords = (id: RoundId, v: number): string => (isTimed(id) ? `${v} points` : secs(v));
export const medalFor = (r: RoundWords, time: number): Medal | null => (r.medals ? (['gold', 'silver', 'bronze'] as const).find((m) => (isTimed(r.id) ? time >= r.medals![m] : time <= r.medals![m])) ?? null : null);

export const tipsWords = (n: number): string => (n === 1 ? '1 TIP' : `${n} TIPs`);

/** What the player's robot did in one round. */
export interface Counts { launched: number; went: number; misses: Partial<Record<keyof typeof words.misses, number>>; metres: number; top: number }
export const noCounts = (): Counts => ({ launched: 0, went: 0, misses: {}, metres: 0, top: 0 });
/** A few numbers about the driving, one thing to work on, and the drill for it. */
export function coach(c: Counts): { body: HTMLElement; drill: RoundWords } {
  const most = (Object.entries(c.misses) as [keyof typeof words.misses, number][]).sort((a, b) => b[1] - a[1])[0];
  // One bounce out in ten is luck, and nothing to practice.
  const { says, drill } = words.coach[!c.launched ? 'none' : c.went / c.launched >= 0.8 || !most ? 'good' : most[0]];
  if (!isDrill(drill as RoundId)) throw new Error(drill);
  const facts: [string, string][] = [['Launched', String(c.launched)], ['Went in', c.launched ? `${c.went} (${Math.round((100 * c.went) / c.launched)}%)` : '0'], ['Drove', `${Math.round(c.metres)} m`], ['Top speed', `${c.top.toFixed(1)} m/s`]];
  return { body: el('div', { class: 'arena-coach' }, el('h3', { text: 'Your driving' }), el('dl', {}, ...facts.map(([k, v]) => el('div', {}, el('dt', { text: k }), el('dd', { text: v })))), el('p', { text: says })), drill: ROUNDS.find((r) => r.id === drill)! };
}

export const medalWords = (r: RoundWords, time: number): { medal: Medal | null; says: string } => {
  const medal = medalFor(r, time), better = medal === 'gold' ? null : medal === 'silver' ? 'gold' : medal === 'bronze' ? 'silver' : 'bronze';
  return { medal, says: better ? `${cap(better)} is ${scoreWords(r.id, r.medals![better])}.` : '' };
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
