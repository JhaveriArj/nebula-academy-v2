import { loadContentFile } from '../../content/loader';
import { classesEnabled } from '../../classes/api';
import { team } from '../team';
import { el, mount } from '../dom';
import { renderMarkdown } from '../markdown';

/* Pages of words: About, Privacy, the mentor sheets, the workshop kit. The words live in content/,
   one Markdown file a sheet, and each sheet prints on its own page. */

export interface DocOptions {
  /** One file is a plain page. Several are a kit, and then a title and an opening line come first. */
  files: string[];
  title?: string;
  lede?: string;
  print?: boolean;
  /** A sheet people write on, so its table rows print tall. */
  form?: boolean;
  back?: { text: string; href: string };
}

const BLANKS: Record<string, () => string> = {
  credit: () => team.credit,
  about: () => {
    const facts = [['Name', team.teamName], ['FTC team number', team.teamNumber], ['School', team.school]].filter(([, v]) => v).map(([k, v]) => `- **${k}:** ${v}`);
    return facts.length ? ['## Our team', '', ...facts].join('\n') : '';
  },
  team: () => {
    const facts = [['Name', [team.teamName, team.teamNumber].filter(Boolean).join(', ')], ['Where', team.school], ['When', team.whenWeMeet], ['Contact', team.contact]];
    const list = facts.filter(([, v]) => v).map(([k, v]) => `- **${k}:** ${v}`);
    return list.length ? ['## Our team', '', ...list].join('\n') : '';
  },
};

/** Words between `<!-- if classes -->` or `<!-- if no classes -->` and `<!-- end -->` show only when that is so. */
const forClasses = (text: string): string => text.replace(/<!-- if (no )?classes -->\n?([\s\S]*?)<!-- end -->\n?/g, (_m, no: string | undefined, inside: string) => (classesEnabled() === !no ? inside : ''));

export function docPage(options: DocOptions): HTMLElement {
  const page = el('div', { class: 'doc-page' });
  const print = (sheet?: HTMLElement) => {
    page.querySelectorAll('.doc').forEach((d) => d.classList.toggle('is-skipped', sheet !== undefined && d !== sheet));
    window.print();
    page.querySelectorAll('.is-skipped').forEach((d) => d.classList.remove('is-skipped'));
  };
  const kit = options.files.length > 1;
  const sheets = options.files.map(() => el('article', { class: options.form ? 'doc is-form' : 'doc' }, el('p', { class: 'quiet', role: 'status', text: 'Opening the page.' })));
  mount(page,
    options.title || options.back || options.print ? el('header', { class: 'doc-head no-print' },
      options.back ? el('a', { class: 'doc-back', href: options.back.href, text: options.back.text }) : null,
      options.title ? el('h1', { text: options.title }) : null,
      options.lede ? el('p', { text: options.lede }) : null,
      options.print ? el('p', {}, el('button', { type: 'button', class: 'btn', text: kit ? `Print all ${sheets.length} sheets` : 'Print this page', onclick: () => print() })) : null) : null,
    ...sheets);

  options.files.forEach((file, i) => {
    const sheet = sheets[i]!;
    loadContentFile(file)
      .then((text) => {
        const filled = forClasses(text).replace(/<!-- (\w+) -->/g, (_m, name: string) => BLANKS[name]?.() ?? '');
        mount(sheet, kit ? el('button', { type: 'button', class: 'btn doc-print no-print', text: 'Print this sheet', onclick: () => print(sheet) }) : null,
          renderMarkdown(filled, { headingOffset: kit ? 1 : 0 }));
      })
      .catch(() => mount(sheet, el('p', { text: 'This page did not load. Your connection may have dropped. Reload to try again.' })));
  });
  return page;
}
