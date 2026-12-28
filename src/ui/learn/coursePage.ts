import check from '../../../content/learn/check.json';
import { course, learnHref, lessonFor } from '../../learn/course';
import type { CourseLesson } from '../../learn/types';
import { learnPassed, learnSkipped, learnStep, nextLearn } from '../../progress/store';
import { mixed } from '../../club/order';
import { el, mount } from '../dom';

/* Learn: the 24 lessons in order, with one orange button for the next one. Nothing is locked. */

export function coursePage(): HTMLElement {
  const next = nextLearn();
  const done = course.lessons.filter((l) => learnPassed(l.id)).length;
  const go = next ? el('a', { class: 'btn btn-go', href: learnHref(next.id), text: next.begun ? `Carry on: ${lessonFor(next.id)!.title}` : `Start lesson ${lessonFor(next.id)!.n}` }) : el('a', { class: 'btn btn-go', href: '#/jobs', text: 'See the team jobs' });

  const row = (l: CourseLesson): HTMLElement => {
    const passed = learnPassed(l.id);
    const state = passed ? 'Done' : l.id === next?.id ? (next.begun ? 'Next' : 'Start here') : learnSkipped(l.id).includes('build') ? 'Skipped' : learnStep(l.id) > 0 ? 'Started' : l.project ? 'Project' : '';
    return el('li', {}, el('a', { class: `course-row${passed ? ' is-passed' : l.id === next?.id ? ' is-next' : ''}`, href: learnHref(l.id) },
      el('b', { text: passed ? '✓' : String(l.n), 'aria-hidden': 'true' }),
      el('span', {}, el('strong', { text: l.title }), el('small', { text: `${l.can}.` })),
      state ? el('em', { text: state }) : null));
  };

  return el('div', { class: 'course' },
    el('header', { class: 'course-top' },
      el('div', {}, el('h1', { text: 'Learn' }), el('p', { text: done ? `You have done ${done} of ${course.lessons.length} lessons.` : `${course.lessons.length} short lessons in 6 parts. Each one gets a robot to do something new.` })), go),
    done ? null : spotCheck(),
    ...course.parts.map((p) => el('section', { class: 'course-part', id: `part-${p.n}`, 'aria-labelledby': `part-${p.n}-name` },
      el('div', {}, el('h2', { id: `part-${p.n}-name` }, el('span', { text: `Part ${p.n}` }), p.name), el('p', { text: p.says })),
      el('ol', {}, ...course.lessons.filter((l) => l.part === p.n && l.ready).map(row)))));
}

/** The short check for somebody who has coded before. It stops at the first thing they are unsure of. */
export function spotCheck(): HTMLElement {
  const box = el('section', { class: 'course-check', 'aria-label': check.title });
  const head = (text: string) => el('h2', { tabindex: '-1', text });
  const settle = () => box.querySelector<HTMLElement>('h2')?.focus({ preventScroll: true });
  const land = (id: string, why: string) => {
    const l = lessonFor(id)!;
    mount(box, head(`Start at lesson ${l.n}: ${l.title}`), el('p', { text: why }), el('div', { class: 'task-next' }, el('a', { class: 'btn btn-go', href: learnHref(id), text: `Start lesson ${l.n}` }), el('button', { type: 'button', class: 'btn', text: 'Start again', onclick: () => { opening(); settle(); } })));
    settle();
  };
  const ask = (i: number): void => {
    const q = check.questions[i];
    if (!q) { land(check.allRight.lesson, check.allRight.why); return; }
    const answer = (right: boolean) => (right ? ask(i + 1) : land(q.lesson, q.why));
    mount(box, head(q.ask), el('pre', { class: 'snippet' }, el('code', { text: q.code })),
      el('div', { class: 'options' }, ...mixed(q.options as { text: string; correct?: boolean }[], q.code).map(({ option: o }) => el('button', { type: 'button', class: 'option', text: o.text, onclick: () => answer(o.correct === true) })),
        el('button', { type: 'button', class: 'option', text: "I'm not sure", onclick: () => answer(false) })));
    settle();
  };
  const opening = () => mount(box, head(check.title), el('p', { text: check.says }), el('button', { type: 'button', class: 'btn', text: 'Find my spot', onclick: () => ask(0) }));
  opening();
  return box;
}
