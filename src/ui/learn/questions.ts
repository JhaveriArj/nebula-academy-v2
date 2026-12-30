import { answered, mayAsk } from '../../count/count';
import { QUESTIONS, type Answers } from '../../count/lines';
import { el, mount } from '../dom';

/* Three questions at the end of a part. Taps only, and each one may be left empty. They show once in each browser. */

export function partQuestions(part: number, last: number): HTMLElement | null {
  const may = mayAsk(part, last);
  if (!may) return null;
  const answers: Answers = {};
  const send = el('button', { type: 'button', class: 'btn', text: 'Send', disabled: true, onclick: () => { answered(part, answers); close(may === 'looking' ? 'This is a preview, so nothing was sent.' : 'Thank you. That helps make the lessons better.'); } }) as HTMLButtonElement;
  const box = el('section', { class: 'extra part-ask', 'aria-label': 'Three quick questions' }, el('h3', { tabindex: '-1', text: 'Three quick questions' }),
    el('p', { text: 'You can leave any of them out. We get your taps and the number of this part, and nothing about you.' }),
    ...QUESTIONS.map((q) => {
      const id = `ask-${q.id}`;
      const buttons = q.options.map(([value, text]) => el('button', { type: 'button', class: 'pick', 'aria-pressed': 'false', text, onclick: () => {
        // A second tap takes the answer back.
        if (answers[q.id] === value) delete answers[q.id]; else answers[q.id] = value;
        buttons.forEach((b, i) => b.setAttribute('aria-pressed', String(q.options[i]![0] === answers[q.id])));
        send.disabled = Object.keys(answers).length === 0;
      } }));
      return el('div', { class: 'setting' }, el('p', { id, class: 'setting-name', text: q.ask }), el('div', { class: 'picks', role: 'group', 'aria-labelledby': id }, ...buttons));
    }),
    el('div', { class: 'task-next' }, send, el('button', { type: 'button', class: 'btn', text: 'No thanks', onclick: () => { answered(part, null); close('No problem. Nothing was sent.'); } })));
  function close(text: string): void { const said = el('p', { tabindex: '-1', role: 'status', text }); mount(box, said); said.focus({ preventScroll: true }); }
  return box;
}
