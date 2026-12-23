import { clubHref, clubPath, loadWords } from '../../club/loader';
import { loadContentFile } from '../../content/loader';
import { el, mount } from '../dom';
import { renderMarkdown } from '../markdown';

/* Every word the lessons explain. The Club Path's words come from the lessons themselves, so they
   cannot drift; the rest are content/glossary.md, whose opening note is for whoever edits it. */

export function glossaryPage(): HTMLElement {
  const words = el('article', { class: 'doc' }, el('p', { class: 'quiet', role: 'status', text: 'Opening the glossary.' }));
  Promise.all([loadWords(), loadContentFile('glossary.md')])
    .then(([club, markdown]) => {
      const taught = new Set(club.flatMap((l) => l.words.map((w) => w.word.toLowerCase().replace(/\W+$/, ''))));
      const rest = markdown.split('\n## ').slice(1).filter((t) => !taught.has(t.split('\n')[0]!.trim().toLowerCase()));
      mount(words,
        el('h1', { text: 'Glossary' }),
        el('p', { text: 'Every new word from the lessons, in the order you meet them.' }),
        el('h2', { text: 'In the Club Path' }),
        ...club.map((l) => el('section', { class: 'gloss' },
          el('h3', {}, el('a', { href: clubHref(l.id), text: `${clubPath.path.find((s) => s.id === l.id)!.n}. ${clubPath.path.find((s) => s.id === l.id)!.title}` })),
          el('dl', {}, ...l.words.map((w) => el('div', {}, el('dt', { text: w.word }), el('dd', { text: w.means })))))),
        el('h2', { text: 'More words, from Go deeper' }),
        el('div', { class: 'gloss-more' }, renderMarkdown(rest.map((t) => `### ${t}`).join('\n'))));
    })
    .catch(() => mount(words, el('h1', { text: 'Glossary' }), el('p', { text: 'The glossary did not load. Reload to try again.' })));
  return el('div', { class: 'doc-page' }, words);
}
