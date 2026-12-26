import lines from '../../../content/learn/nebula.json';
import type { Facts } from '../../club/types';
import { el } from '../dom';

/* Nebula, the helper beside a result. One short line about what this run did, and never a second one. */

export type Moment = keyof typeof lines;

/** What a run that missed the goal looked like, plainest thing first. */
export function missed(facts: Facts, misses: number): Moment {
  if (facts.error === 'crash') return 'crash';
  if (facts.error) return 'unread';
  if (facts.stop === 'steps' || facts.stop === 'time') return 'forever';
  if (facts.hitWall) return 'wall';
  if (misses >= 3) return 'stuck';
  if (facts.movedCm === 0 && facts.turnedDeg === 0 && facts.farthestCm === 0 && facts.shots === 0) return 'still';
  return 'again';
}
export const won = (misses: number): Moment => (misses === 0 ? 'firstTry' : misses < 4 ? 'fixed' : 'longWay');

export function nebula(moment: Moment, facts: Record<string, number | string> = {}): HTMLElement {
  const { pose, says } = lines[moment];
  return el('div', { class: 'helper' }, el('img', { src: `${import.meta.env.BASE_URL}art/m3d-${pose}.webp`, alt: '', width: '56', height: '56' }), el('p', { text: says.replace(/\{(\w+)\}/g, (_, k: string) => String(facts[k] ?? '')) }));
}
