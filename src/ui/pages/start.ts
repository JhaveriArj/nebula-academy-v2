import startJson from '../../../content/home/start.json';
import check from '../../../content/learn/check.json';
import { mixed } from '../../club/order';
import { learnHref, lessonFor } from '../../learn/course';
import { el, mount } from '../dom';

/* The one question at the top of the home page. Each answer ends at the lesson that fits it. */

interface StartQuestion { ask: string; code: string; options: { text: string; correct?: boolean }[]; lesson: string; why: string }

export function startPanel(act: (clip: 'point' | 'think' | 'confused' | 'wave') => void, resume: HTMLElement | null): HTMLElement {
  const panel = el('div', { class: 'start' });
  const heading = (text: string) => el('h2', { tabindex: '-1', text });
  const settle = () => panel.querySelector<HTMLElement>('h2')?.focus({ preventScroll: true });

  /** One orange button at a time: the lesson they asked for wins over the one they left. */
  const lead = (mine: boolean) => { resume?.classList.toggle('btn-go', !mine); resume?.classList.toggle('btn-sky', mine); };

  function ask(focus: boolean): void {
    lead(false);
    mount(panel, heading(startJson.ask),
      el('div', { class: 'choices' }, ...startJson.choices.map((c) => el('button', {
        type: 'button', class: 'choice',
        onclick: () => { if (c.lesson) { act('point'); land(c.lesson, c.then, false); } else { act('think'); quiz(0); } },
      }, el('span', { text: c.text })))));
    if (focus) settle();
  }

  function land(id: string, why: string, fromQuiz: boolean): void {
    const s = lessonFor(id)!;
    lead(true);
    mount(panel, heading(`Lesson ${s.n}: ${s.title}`), el('p', { text: fromQuiz ? why : `${why}. ${s.can}.` }),
      el('div', { class: 'start-go' },
        el('a', { class: 'btn btn-go', href: learnHref(id), text: `Start lesson ${s.n}` }),
        el('button', { type: 'button', class: 'btn btn-sky', text: 'Pick a different start', onclick: () => ask(true) })));
    settle();
  }

  /** Stops at the first idea they are unsure of. Nobody is told a score. */
  function quiz(i: number): void {
    const questions = check.questions as StartQuestion[];
    const q = questions[i];
    if (!q) { act('wave'); land(check.allRight.lesson, check.allRight.why, true); return; }
    const answer = (right: boolean) => { if (right) quiz(i + 1); else { act('point'); land(q.lesson, q.why, true); } };
    lead(true);
    mount(panel, heading(q.ask), el('pre', { class: 'snippet' }, el('code', { text: q.code })),
      el('div', { class: 'choices choices-pair' }, ...mixed(q.options, q.code).map(({ option: o }) => el('button', { type: 'button', class: 'choice', onclick: () => answer(o.correct === true) }, el('span', { text: o.text }))),
        el('button', { type: 'button', class: 'choice', onclick: () => answer(false) }, el('span', { text: "I'm not sure" }))));
    settle();
  }

  ask(false);
  return panel;
}
