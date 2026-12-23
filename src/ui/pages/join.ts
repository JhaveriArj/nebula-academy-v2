import join from '../../../content/pages/join.json';
import team from '../../../content/pages/team.json';
import { clubHref, clubPath } from '../../club/loader';
import { el } from '../dom';

/* What FIRST Tech Challenge is, and three ways in. Our own details come from
   content/pages/team.json, and any that are empty are left out. There is no form here. */

export function joinPage(): HTMLElement {
  const outside = (href: string, text: string) => el('a', { class: 'btn', href, rel: 'noreferrer', text });
  const contact = /^(https:\/\/|mailto:)/.test(team.contact) ? team.contact : /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(team.contact) ? `mailto:${team.contact}` : '';
  const facts = ([['Team', [team.teamName, team.teamNumber].filter(Boolean).join(', ')], ['Where', team.school], ['When', team.whenWeMeet], ['Contact', contact ? '' : team.contact]] as const).filter(([, v]) => v);
  return el('div', { class: 'join' },
    el('header', { class: 'join-top' },
      el('img', { src: `${import.meta.env.BASE_URL}art/m3d-wave.webp`, alt: '', width: '560', height: '640' }),
      el('div', {}, el('h1', { text: join.title }), el('p', { text: join.lede }))),
    el('div', { class: 'join-ways' }, ...join.choices.map((c) => el('section', { class: 'join-way', 'aria-labelledby': `way-${c.id}` },
      el('p', { class: 'quiet', text: c.for }),
      el('h2', { id: `way-${c.id}`, text: c.title }),
      el('p', { text: c.says }),
      c.id === 'join' && facts.length ? el('dl', { class: 'join-team' }, ...facts.map(([k, v]) => el('div', {}, el('dt', { text: k }), el('dd', { text: v })))) : null,
      c.id === 'join' && !team.contact ? el('p', { text: c.blank! }) : null,
      el('div', { class: 'join-go' },
        c.id === 'join' && contact ? el('a', { class: 'btn btn-go', href: contact, text: 'Contact our team' }) : null,
        outside(c.link.href, c.link.text))))),
    el('section', { class: 'join-asks', 'aria-label': 'Questions' }, ...join.questions.map((q) => el('div', {}, el('h2', { text: q.ask }), el('p', { text: q.says })))),
    el('section', { class: 'join-try' }, el('p', { text: join.try }), el('a', { class: 'btn btn-go', href: clubHref(clubPath.path[0]!.id), text: 'Start lesson 1' })),
    el('p', { class: 'quiet join-note', text: 'Nebula Academy is not affiliated with FIRST. The buttons above that say so open the official FIRST site.' }));
}
