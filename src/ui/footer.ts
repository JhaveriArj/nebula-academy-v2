import { el } from './dom';

export function siteFooter(): HTMLElement {
  return el('footer', { class: 'site-footer' },
    el('nav', { class: 'foot-links', 'aria-label': 'Footer' },
      ...[['Glossary', '#/glossary'], ['About', '#/about'], ['Privacy', '#/privacy'], ['Your progress', '#/progress']].map(([text, href]) => el('a', { href: href!, text: text! }))),
    el('p', { text: 'No accounts and no tracking. Your progress stays in this browser. If you join a class with a code, your nickname and passed lessons go to the class server.' }),
    el('p', { text: 'Not affiliated with FIRST. FIRST®, FIRST® Tech Challenge and FTC® are trademarks of FIRST (For Inspiration and Recognition of Science and Technology), which is not involved with this site and does not endorse it.' }));
}
