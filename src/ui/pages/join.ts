import join from '../../../content/pages/join.json';
import { course, learnHref } from '../../learn/course';
import { el } from '../dom';

/* What FIRST Tech Challenge is, and three ways in. There is no form
   here, and no team of our own. */

export function joinPage(): HTMLElement {
  const outside = (href: string, text: string) => el('a', { class: 'btn', href, target: '_blank', rel: 'noopener noreferrer', text });
  return el('div', { class: 'join' },
    el('header', { class: 'join-top' },
      el('img', { src: `${import.meta.env.BASE_URL}art/m3d-wave.webp`, alt: '', width: '560', height: '640' }),
      el('div', {}, el('h1', { text: join.title }), el('p', { text: join.lede }))),
    el('div', { class: 'join-ways' }, ...join.choices.map((c) => el('section', { class: 'join-way', 'aria-labelledby': `way-${c.id}` },
      el('p', { class: 'quiet', text: c.for }),
      el('h2', { id: `way-${c.id}`, text: c.title }),
      el('p', { text: c.says }),
      el('div', { class: 'join-go' }, outside(c.link.href, c.link.text))))),
    el('section', { class: 'join-asks', 'aria-label': 'Questions' }, ...join.questions.map((q) => el('div', {}, el('h2', { text: q.ask }), el('p', { text: q.says })))),
    el('section', { class: 'join-try' }, el('p', { text: join.try }), el('a', { class: 'btn btn-go', href: learnHref(course.lessons[0]!.id), text: 'Start lesson 1' })),
    el('p', { class: 'quiet join-note', text: 'Nebula Academy is an independent project and does not run a team. The three buttons above open the official FIRST site.' }));
}
