import { mentorClassPanel } from '../classViews';
import { el } from '../dom';

/* The mentor page: one place to start, then everything else a mentor can print or open. */

const SHEETS = [
  ['#/mentor/check', 'Before-and-after check', 'A short quiz in two versions, with answers'],
  ['#/mentor/watch', 'Watch a beginner', 'One page: five tasks, and what to write down'],
  ['#/jobs', 'Team jobs', 'Six real jobs, with checklists to print'],
  ['#/workshop', 'Workshop kit', 'For an event with people who have never coded'],
  ['#/booth', 'Booth mode', 'Three minutes with a robot, for a table at an event'],
  ['#/teams', 'For other teams', 'Train new programmers in two meetings'],
] as const;

export function mentorPage(): HTMLElement {
  return el('div', { class: 'doc-page' },
    el('header', { class: 'doc-head' },
      el('h1', { text: 'For mentors' }),
      el('p', { text: 'You do not need to know Java to run a session. Start with the plan for the hour. It also lists what goes wrong in each lesson.' }),
      el('p', {}, el('a', { class: 'btn btn-go', href: '#/mentor/club', text: 'Run a 60-minute session' }))),
    el('ul', { class: 'sheets' }, ...SHEETS.map(([href, name, says]) => el('li', {}, el('a', { href }, el('strong', { text: name }), el('span', { text: says }))))),
    mentorClassPanel());
}
