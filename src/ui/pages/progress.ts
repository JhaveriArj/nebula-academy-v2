import { course } from '../../learn/course';
import { exportJson, importJson, learnPassedIds } from '../../progress/store';
import { clearEverything } from '../../progress/clear';
import { kidClassPanel } from '../classViews';
import { el, mount } from '../dom';

/* Your work: save it to a file, load it, join a class, or start again. Which lessons are done is
   on the Learn page. There is no account and no server, so a file is how work moves between
   a school Chromebook and home. */

export function progressPage(onChange: () => void): HTMLElement {
  const status = el('p', { class: 'form-status', role: 'status' });
  const count = el('p', {});
  const paint = () => mount(count, `You have done ${learnPassedIds().length} of ${course.lessons.length} lessons. `, el('a', { href: '#/learn', text: 'See them all' }), '.');
  const failed = (text: string) => mount(status, el('span', { class: 'form-wrong', text }));

  const save = () => {
    const url = URL.createObjectURL(new Blob([exportJson()], { type: 'application/json' }));
    const link = el('a', { href: url, download: `nebula-progress-${new Date().toISOString().slice(0, 10)}.json` });
    document.body.append(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    mount(status, 'Saved. Keep that file somewhere you will find it again.');
  };

  const file = el('input', {
    type: 'file', accept: '.json,application/json', class: 'visually-hidden', 'aria-label': 'Progress file to load', tabindex: '-1',
    onchange: () => {
      const chosen = file.files?.[0];
      file.value = '';
      if (!chosen) return;
      // Every lesson's code together is well under 1 MB, so anything far bigger is not one of ours.
      if (chosen.size > 5_000_000) { failed('That file is too big to be one Nebula saved.'); return; }
      chosen.text().then((text) => {
        const result = importJson(text);
        if (!result.ok) { failed(result.reason); return; }
        mount(status, 'Loaded. Your progress is up to date.');
        onChange();
        paint();
      }).catch(() => failed('That file could not be read.'));
    },
  });

  // Clearing cannot be undone, so it asks, and says what is lost.
  const dialog = el('dialog', { class: 'lost', 'aria-labelledby': 'clear-title' },
    el('h2', { id: 'clear-title', text: 'Clear everything?' }),
    el('p', { text: 'Your lessons, code, scores and settings in this browser will be gone, and so will the offline copy the booth page made. A file you have already saved is not affected.' }),
    el('div', { class: 'task-next' },
      el('button', { type: 'button', class: 'btn', autofocus: true, text: 'Keep my progress', onclick: () => dialog.close() }),
      el('button', { type: 'button', class: 'btn btn-danger', text: 'Yes, clear everything', onclick: () => { void clearEverything().then((clean) => { dialog.close(); if (clean) mount(status, 'Cleared. You can start again from lesson 1.'); else failed('This browser did not let the site clear it all. Clear this site\'s data in the browser\'s settings.'); onChange(); paint(); }); } })));

  paint();
  return el('div', { class: 'doc-page' },
    el('header', { class: 'doc-head' }, el('h1', { text: 'Your progress' }), count),
    el('article', { class: 'doc' },
      el('h2', { text: 'Take it with you' }),
      el('p', { text: 'Your work is kept in this browser only. Save it to a file, then load that file on another computer to carry on. The file holds the lessons you passed and the code you wrote.' }),
      el('div', { class: 'task-next' },
        el('button', { type: 'button', class: 'btn btn-go', text: 'Save to a file', onclick: save }),
        el('button', { type: 'button', class: 'btn', text: 'Load from a file', onclick: () => file.click() }), file),
      status),
    kidClassPanel(),
    el('section', { class: 'doc' },
      el('h2', { text: 'Start again' }),
      el('p', { text: 'This clears everything the site saved in this browser: lessons, code, scores, settings and the offline copy the booth page made.' }),
      el('div', { class: 'task-next' }, el('button', { type: 'button', class: 'btn', text: 'Clear everything', onclick: () => dialog.showModal() }))),
    dialog);
}
