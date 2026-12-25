import { api, classesEnabled, ClassError, type ClassReport } from '../../classes/api';
import { deleteClass, forgetClass, mentorClasses } from '../../classes/membership';
import { course, passedFromClass } from '../../learn/course';
import { el, mount } from '../dom';

/* One class, for its mentor: each nickname, the lessons they have passed, and when they last
   passed one. It opens only with the class's mentor key, which lives in this browser. */

/** The class server has a name for these. The others cannot be counted there yet. */
const COUNTED = course.lessons.filter((l) => l.sendAs);

export function classPage(code: string): HTMLElement {
  const page = el('div', { class: 'doc-page class-page' });
  const mine = mentorClasses().find((c) => c.code === code);
  const back = () => el('a', { class: 'doc-back', href: '#/mentor', text: 'All mentor pages' });

  if (!classesEnabled() || !mine) {
    mount(page, el('header', { class: 'doc-head' }, back(), el('h1', { text: 'Class not found here' }),
      el('p', { text: classesEnabled() ? 'This browser does not have the mentor key for that class. Open it from the mentor page with its code and key.' : 'Classes are not set up on this copy of Nebula.' })));
    return page;
  }

  const status = el('p', { class: 'form-status', role: 'status' });
  const body = el('div', {}, el('p', { class: 'quiet', text: 'Loading the class.' }));
  const wrong = (e: unknown, or: string) => mount(status, el('span', { class: 'form-wrong', text: e instanceof ClassError ? e.message : or }));
  const askFirst = (title: string, text: string, yes: string, action: () => Promise<void>) => {
    const dialog = el('dialog', { class: 'lost', 'aria-labelledby': 'confirm-title' },
      el('h2', { id: 'confirm-title', text: title }), el('p', { text }),
      el('div', { class: 'task-next' },
        el('button', { type: 'button', class: 'btn', autofocus: true, text: 'Cancel', onclick: () => dialog.close() }),
        el('button', { type: 'button', class: 'btn btn-danger', text: yes, onclick: () => { dialog.close(); action().catch((e: unknown) => wrong(e, 'That did not work. Try again.')); } })));
    dialog.addEventListener('close', () => dialog.remove());
    page.append(dialog);
    dialog.showModal();
  };

  const refresh = el('button', { type: 'button', class: 'btn', text: 'Refresh', onclick: () => void load() });
  mount(page,
    el('header', { class: 'doc-head' }, back(), el('h1', { text: mine.name }),
      el('p', {}, 'Class code ', el('strong', { class: 'class-code', text: mine.code }), '. Students join with it from their Progress page.'),
      el('p', {}, refresh)),
    status, body,
    el('section', { class: 'doc' },
      el('h2', { text: 'Close the class' }),
      el('p', { text: 'Deleting the class removes every nickname and pass in it from the server. Students keep their progress in their own browsers.' }),
      el('div', { class: 'task-next' },
        el('button', { type: 'button', class: 'btn', text: 'Forget it on this computer', onclick: () => askFirst('Forget this class here?', `The class stays on the server, but this computer forgets ${mine.name} and its mentor key. Without the key nobody can open it again or delete its nicknames. Copy the key first if you might need it.`, 'Yes, forget it', async () => { forgetClass(mine.code); location.hash = '#/mentor'; }) }),
        el('button', { type: 'button', class: 'btn btn-danger', text: 'Delete the class', onclick: () => askFirst('Delete the class?', `Every nickname and pass in ${mine.name} is deleted. This cannot be undone.`, 'Yes, delete it', async () => { await deleteClass(mine); location.hash = '#/mentor'; }) }))));

  async function load(): Promise<void> {
    refresh.disabled = true;
    try {
      mount(body, table(await api.classReport(mine!.code, mine!.key)));
      mount(status);
    } catch (error) {
      wrong(error, 'The class could not be loaded.');
    } finally {
      refresh.disabled = false;
    }
  }

  function table(report: ClassReport): HTMLElement {
    if (!report.members.length) return el('p', { text: `Nobody has joined yet. Give students the code ${report.code}. They join from their Progress page.` });
    const left = course.lessons.filter((l) => !l.sendAs).map((l) => `${l.n}, ${l.title}`);
    return el('div', {}, left.length ? el('p', { class: 'quiet', text: `Not counted here yet: lesson ${left.join(' and lesson ')}.` }) : null, el('ul', { class: 'members' }, ...report.members.map((m) => {
      const passed = passedFromClass(m.passes.map((p) => p.lesson_id));
      const done = COUNTED.filter((l) => passed.has(l.id)).length;
      const last = m.passes.map((p) => p.passed_at).sort().at(-1);
      const next = COUNTED.find((l) => !passed.has(l.id));
      return el('li', {},
        el('div', { class: 'member-top' }, el('strong', { text: m.nickname }), el('span', { text: `${done} of ${COUNTED.length} lessons` }),
          el('button', { type: 'button', class: 'btn', text: 'Remove', 'aria-label': `Remove ${m.nickname} from the class`, onclick: () => askFirst(`Remove ${m.nickname}?`, `${m.nickname} and their passes are deleted from the class. Their progress in their own browser stays.`, 'Remove', async () => { await api.removeMember(mine!.code, mine!.key, m.id); await load(); }) })),
        el('div', { class: 'member-parts', 'aria-hidden': 'true' }, ...course.parts.map((p) => el('span', {}, ...COUNTED.filter((l) => l.part === p.n).map((l) => el('i', { class: passed.has(l.id) ? 'is-on' : '' }))))),
        el('p', { class: 'quiet', text: `${next ? `Next: lesson ${next.n}, ${next.title}.` : 'Every lesson is done.'} ${last ? `Last pass ${ago(last)}.` : ''}` }));
    })));
  }

  void load();
  return page;
}

function ago(iso: string): string {
  const seconds = Math.round((Date.parse(iso) - Date.now()) / 1000);
  const units: [Intl.RelativeTimeFormatUnit, number][] = [['month', 2592000], ['week', 604800], ['day', 86400], ['hour', 3600], ['minute', 60]];
  const [unit, size] = units.find(([, n]) => Math.abs(seconds) >= n) ?? ['minute', 60];
  return Math.abs(seconds) < 60 ? 'a moment ago' : new Intl.RelativeTimeFormat('en', { numeric: 'auto' }).format(Math.round(seconds / size), unit);
}
