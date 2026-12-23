import jobs from '../../../content/club/jobs.json';
import { clubHref, clubPath } from '../../club/loader';
import { clubPassed } from '../../progress/store';
import { el } from '../dom';

/* Real jobs on a team's robot, and the lessons that get you ready. Being ready means you have
   done the lessons. It does not certify anybody, so the card says to work with someone. */

export function jobsPage(): HTMLElement {
  const stop = (n: number) => clubPath.path.find((s) => s.n === n)!;
  const page = el('div', { class: 'jobs' });
  const card = (job: (typeof jobs)[number]): HTMLElement => {
    const left = job.lessons.map(stop).filter((s) => !clubPassed(s.id));
    const ready = left.length === 0;
    const list = el('div', { class: 'job-list', hidden: !ready },
      el('h3', { text: 'Checklist' }),
      el('ol', {}, ...job.steps.map((s) => el('li', {}, el('span', { text: s })))),
      el('p', {}, el('strong', { text: 'It is done when: ' }), job.done),
      el('p', { class: 'quiet', text: 'The first time, do this with somebody who has done it before. A code lead checks the result.' }),
      el('button', { type: 'button', class: 'btn no-print', text: 'Print this checklist', onclick: () => {
        page.querySelectorAll('.job').forEach((j) => j.classList.toggle('is-skipped', j !== element));
        window.print();
        page.querySelectorAll('.is-skipped').forEach((j) => j.classList.remove('is-skipped'));
      } }));
    const element: HTMLElement = el('article', { class: `job${ready ? ' is-ready' : ''}`, 'aria-labelledby': `job-${job.id}` },
      el('div', { class: 'job-top' },
        el('h2', { id: `job-${job.id}`, text: job.title }),
        ready ? el('p', { class: 'job-ready', text: '✓ Ready to try' }) : null),
      el('p', { text: job.why }),
      ready ? null : el('p', { class: 'job-first no-print' }, 'First, do ', ...left.flatMap((s, i) => [i === 0 ? '' : i === left.length - 1 ? ' and ' : ', ', el('a', { href: clubHref(s.id), text: `lesson ${s.n}, ${s.title}` })]), '.'),
      ready ? null : el('button', { type: 'button', class: 'btn no-print', 'aria-expanded': 'false', text: 'Look at the checklist', onclick: (e: Event) => {
        const b = e.currentTarget as HTMLElement;
        list.hidden = !list.hidden;
        b.setAttribute('aria-expanded', String(!list.hidden));
        b.textContent = list.hidden ? 'Look at the checklist' : 'Hide the checklist';
      } }),
      list);
    return element;
  };
  page.append(
    el('header', { class: 'doc-head' }, el('h1', { text: 'Team jobs' }),
      el('p', { text: 'Real jobs a beginner can do on a robot team. The lessons listed get you ready to try each one.' })),
    ...jobs.map(card));
  return page;
}
