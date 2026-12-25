import { learnHref, loadLearnWords } from '../../learn/course';
import { el, mount } from '../dom';

/* Every word the lessons explain. They come from the lessons themselves, so they cannot drift. */

export function glossaryPage(): HTMLElement {
  const words = el('article', { class: 'doc' }, el('p', { class: 'quiet', role: 'status', text: 'Opening the glossary.' }));
  loadLearnWords()
    .then((lessons) => mount(words,
      el('h1', { text: 'Glossary' }),
      el('p', { text: 'Every new word from the lessons, in the order you meet them.' }),
      ...lessons.filter((l) => Object.keys(l.words).length).map(({ stop, words: list }) => el('section', { class: 'gloss' },
        el('h2', {}, el('a', { href: learnHref(stop.id), text: `${stop.n}. ${stop.title}` })),
        el('dl', {}, ...Object.entries(list).map(([word, means]) => el('div', {}, el('dt', { text: word }), el('dd', { text: means }))))))))
    .catch(() => mount(words, el('h1', { text: 'Glossary' }), el('p', { text: 'The glossary did not load. Reload to try again.' })));
  return el('div', { class: 'doc-page' }, words);
}
