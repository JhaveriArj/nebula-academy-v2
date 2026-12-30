import { el } from './dom';

export function siteFooter(): HTMLElement {
  return el('footer', { class: 'site-footer' },
    el('nav', { class: 'foot-links', 'aria-label': 'Footer' },
      ...[['Team jobs', '#/jobs'], ['Join a team', '#/join'], ['For other teams', '#/teams'], ['Workshop kit', '#/workshop'], ['Glossary', '#/glossary'], ['About', '#/about'], ['Privacy', '#/privacy']].map(([text, href]) => el('a', { href: href!, text: text! }))),
    el('p', { text: 'No accounts, names or cookies. Your progress stays in this browser. We count how often lessons are started and finished, and you can turn that off in settings.' }),
    el('p', { text: 'Nebula Academy is an independent student project. It is not run by, or officially connected to, any school or robotics team.' }),
    el('p', { text: 'Not affiliated with FIRST. FIRST®, FIRST® Tech Challenge and FTC® are trademarks of FIRST (For Inspiration and Recognition of Science and Technology), which is not involved with this site and does not endorse it.' }));
}
