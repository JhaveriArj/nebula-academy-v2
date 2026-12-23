import { clubHref, clubPath } from '../../club/loader';
import { el, mount } from '../dom';
import { icon } from '../icons';
import { clubPassed, clubStep, counts, exportJson, importJson, isPassed, load, reset, tierCounts } from '../../progress/store';
import { pathway } from '../../content/loader';
import { tierEmblem } from '../kit';
import { kidClassPanel } from '../classViews';

/* Progress export and import. No account and no server, per CLAUDE.md, so a file is how a
   kid moves their work between a school Chromebook and home. */

export function progressPage(onChange: () => void): HTMLElement {
  const status = el('p', { class: 'progress-status', role: 'status', 'aria-live': 'polite' });
  const clearRow = el('div', { class: 'clear-row' });

  const download = () => {
    const blob = new Blob([exportJson()], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const stamp = new Date().toISOString().slice(0, 10);
    const link = el('a', { href: url, download: `nebula-progress-${stamp}.json` });
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    mount(status, 'Saved. Keep that file somewhere you will find it again.');
  };

  const file = el('input', {
    type: 'file',
    accept: '.json,application/json',
    class: 'visually-hidden',
    // The visible "Load" button opens this; the input itself is not a second tab stop.
    'aria-label': 'Progress file to load',
    tabindex: '-1',
    onchange: () => {
      const chosen = file.files?.[0];
      if (!chosen) return;
      // A saved file with every lesson's code is well under 1 MB; anything far bigger is not one.
      if (chosen.size > 5_000_000) {
        mount(status, el('span', { class: 'fail', text: 'That file is too big to be one Nebula saved.' }));
        file.value = '';
        return;
      }
      chosen
        .text()
        .then((text) => {
          const result = importJson(text);
          if (result.ok) {
            mount(status, 'Loaded. Your progress is up to date.');
            onChange();
            render();
          } else {
            mount(status, el('span', { class: 'fail', text: result.reason }));
          }
        })
        .catch(() => mount(status, el('span', { class: 'fail', text: 'That file could not be read.' })));
      file.value = '';
    },
  });

  const summary = el('div', { class: 'progress-summary' });
  const tiersTable = el('div', { class: 'progress-tiers' });
  const saved = el('div', { class: 'progress-saved' });
  const page = el('article', { class: 'progress-page' },
    el('header', { class: 'progress-head' },
      el('h1', { class: 'display', text: 'Your progress' }),
      el('p', { class: 'progress-lede', text: 'Nebula keeps your work in this browser. There is no account, so if this computer gets wiped, a saved file is the only copy.' }),
    ),
    summary,
    tiersTable,
    kidClassPanel(),
    el('section', { class: 'progress-safe', 'aria-labelledby': 'progress-safe-title' },
      el('div', { class: 'progress-safe-text' },
        el('h2', { id: 'progress-safe-title', class: 'display', text: 'Move it somewhere safe' }),
        el('p', { text: 'Saving gives you one .json file holding which lessons you have passed and the code you have written. Loading it on another computer picks up where you left off.' }),
        el('div', { class: 'button-row' },
          el('button', { type: 'button', class: 'btn btn-quiet', onclick: download }, icon('import', 20), el('span', { text: 'Save to a file' })),
          el('button', { type: 'button', class: 'btn btn-quiet', onclick: () => file.click() }, icon('export', 20), el('span', { text: 'Load from a file' })),
          file,
        ),
        status,
        saved,
      ),
      el('img', { class: 'progress-mascot', src: `${import.meta.env.BASE_URL}art/m3d-point.webp`, alt: '', width: '560', height: '640', loading: 'lazy' }),
    ),
    el('section', { class: 'progress-danger', 'aria-labelledby': 'progress-danger-title' },
      el('h2', { id: 'progress-danger-title', class: 'display', text: 'Start again' }),
      el('p', { text: 'This clears every passed lesson and every piece of code you have written, in this browser only. Save a file first if you might want it back.' }),
      clearRow,
    ),
  );

  // Clearing cannot be undone, so it asks first, in a dialog drawn like the site's own panels
  // rather than the browser's confirm(): the question names what is lost and each button
  // says what it does. Escape and "Keep my progress" both leave everything as it was.
  const dialog = el('dialog', { class: 'panel-dialog', 'aria-labelledby': 'clear-title', 'aria-describedby': 'clear-body' },
    el('h2', { id: 'clear-title', class: 'display', text: 'Clear everything?' }),
    el('p', { id: 'clear-body', text: 'Every passed lesson and all your saved code in this browser will be gone. A file you have already saved is not affected.' }),
    el('div', { class: 'button-row' },
      el('button', { type: 'button', class: 'btn btn-quiet', autofocus: true, onclick: () => dialog.close() }, el('span', { text: 'Keep my progress' })),
      el('button', {
        type: 'button',
        class: 'btn btn-danger',
        onclick: () => {
          reset();
          dialog.close();
          mount(status, 'Cleared. You can start again from lesson 1.');
          onChange();
          render();
        },
      }, el('span', { text: 'Yes, clear everything' })),
    ),
  );
  page.append(dialog);
  mount(clearRow,
    el('div', { class: 'button-row' },
      el('button', { type: 'button', class: 'btn btn-danger', onclick: () => dialog.showModal() }, el('span', { text: 'Clear everything' })),
    ),
  );

  function render(): void {
    const done = clubPath.path.filter((stop) => clubPassed(stop.id)).length;
    const deep = counts();
    mount(summary,
      el('h2', { class: 'display', text: `Club Path: ${done} of ${clubPath.path.length} lessons` }),
      el('ol', { class: 'progress-stops' }, ...clubPath.path.map((stop) => {
        const passed = clubPassed(stop.id);
        const at = clubStep(stop.id);
        return el('li', { class: passed ? 'is-done' : '' },
          el('a', { href: clubHref(stop.id) },
            el('span', { class: 'progress-stop-n', 'aria-hidden': 'true', text: passed ? '✓' : String(stop.n) }),
            el('span', { class: 'progress-stop-name', text: stop.title }),
            el('span', { class: 'progress-stop-state', text: passed ? 'Done' : at > 0 ? 'Started' : 'Not started' })));
      })),
      el('p', {}, el('a', { href: '#/jobs', text: 'See which team jobs you are ready for' })),
      el('h2', { class: 'display', text: `Go deeper: ${deep.passed} of ${deep.total} lessons` }),
      el('p', { text: 'These are optional.' }));

    mount(tiersTable,
      el('h2', { class: 'visually-hidden', text: 'By tier' }),
      el('ol', { class: 'progress-tier-list' },
        ...pathway.tiers.map((t) => {
          const c = tierCounts(t.tier);
          return el('li', { class: `progress-tier${c.passed === c.total ? ' is-done' : ''}` },
            tierEmblem(t.tier, 28),
            el('span', { class: 'progress-tier-label' },
              el('span', { class: 'progress-tier-num', text: `Tier ${t.tier}` }),
              el('span', { class: 'progress-tier-name display', text: t.name }),
            ),
            // One segment per lesson, filled when it has passed.
            el('span', { class: 'progress-segments', 'aria-hidden': 'true' },
              ...t.lessons.map((l) => el('span', { class: `progress-seg${isPassed(l.id) ? ' is-on' : ''}` }))),
            el('span', { class: 'progress-tier-count', text: `${c.passed} of ${c.total}` }),
          );
        }),
      ),
    );
    mount(saved, lastSaved(load().savedAt));
  }

  render();
  return page;
}

/** "Last saved 3 minutes ago", with the exact date and time on the <time> element. */
function lastSaved(savedAt: string | number): HTMLElement {
  const when = new Date(savedAt);
  const seconds = Math.round((when.getTime() - Date.now()) / 1000);
  const rtf = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });
  const steps: [Intl.RelativeTimeFormatUnit, number][] = [['year', 31536000], ['month', 2592000], ['week', 604800], ['day', 86400], ['hour', 3600], ['minute', 60]];
  const [unit, size] = steps.find(([, n]) => Math.abs(seconds) >= n) ?? ['second', 1];
  const relative = Math.abs(seconds) < 30 ? 'a moment ago' : rtf.format(Math.round(seconds / size), unit);
  return el('p', { class: 'progress-when' },
    'Last saved ',
    el('time', { datetime: when.toISOString(), title: when.toLocaleString(), text: relative }),
    '.',
  );
}
