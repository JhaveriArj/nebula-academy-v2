import { course } from '../../learn/course';
import { learnPassed } from '../../progress/store';
import { el } from '../dom';

/* One page to print: what this person can do now, with a line for their name to write by hand. The name is
   never typed, so the site never has it. */

export function canDoPage(): HTMLElement {
  const parts = course.parts.map((p) => ({ p, done: course.lessons.filter((l) => l.part === p.n && learnPassed(l.id)) })).filter((x) => x.done.length);
  const n = parts.reduce((sum, x) => sum + x.done.length, 0);
  if (!n) return el('div', { class: 'doc-page' }, el('header', { class: 'doc-head' }, el('h1', { text: 'What I can do' }), el('p', { text: 'Finish a lesson and it shows up here, ready to print.' }), el('p', {}, el('a', { class: 'btn btn-go', href: '#/learn', text: 'Go to the lessons' }))));
  return el('div', { class: 'doc-page can-do' },
    el('header', { class: 'doc-head no-print' }, el('p', { text: 'Print this page, then write your name on it by hand.' }), el('p', { class: 'task-next' }, el('button', { type: 'button', class: 'btn btn-go', text: 'Print this page', onclick: () => window.print() }), el('a', { class: 'btn', href: '#/jobs', text: 'See the team jobs' }))),
    el('article', { class: 'can-do-sheet' },
      el('div', { class: 'can-do-top' }, el('div', {}, el('h1', { text: 'What I can do' }), el('p', { text: 'Robot code in Java' })), el('img', { src: `${import.meta.env.BASE_URL}art/m3d-celebrate.webp`, alt: '', width: '120', height: '120' })),
      el('p', { class: 'can-do-name' }, el('span', { text: 'Name' }), el('i', { 'aria-hidden': 'true' }), el('span', { text: 'Date' }), el('i', { class: 'is-short', 'aria-hidden': 'true' })),
      el('div', { class: 'can-do-parts' }, ...parts.map(({ p, done }) => el('section', {}, el('h2', { text: p.name }), el('ul', {}, ...done.map((l) => el('li', { text: l.can })))))),
      el('p', { class: 'can-do-foot', text: `${n} of ${course.lessons.length} lessons finished on Nebula Academy. This is not a certificate. Nebula Academy is not affiliated with FIRST.` })));
}
