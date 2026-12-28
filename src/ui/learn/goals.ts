import { el } from '../dom';

/** What the run did and did not do yet, as a short checklist. The Code Lab shows the same one. */
export function goalList(goals: readonly { label: string; met?: boolean | null }[]): HTMLElement {
  return el('ul', { class: 'goals', 'aria-label': 'Goals' }, ...goals.map((g) => el('li', { class: g.met ? 'goal is-met' : 'goal' },
    el('span', { class: 'goal-mark', 'aria-hidden': 'true' }), el('span', { text: g.label }), el('small', { text: g.met ? 'done' : 'not yet' }))));
}
