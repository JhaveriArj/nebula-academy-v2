import { el } from '../dom';
import './samples.css';

/* Three working samples for round 4, to look at before the whole site changes. Nothing links here,
   and this folder goes away once the real pages are built. */

const LIST = [
  ['lesson', 'A lesson', 'Lesson 10, "Turn to an angle". It used to be one of the Go deeper lessons.'],
  ['home', 'The home page', 'The opening and two of the six stops. Scroll to drive the robot, and scroll back to reverse it.'],
  ['drive', 'Driving', 'The robot with weight, a camera behind it, and sideways driving.'],
] as const;

export async function samplePage(which: string | null): Promise<HTMLElement> {
  if (which === 'lesson') return (await import('./lesson')).sampleLesson();
  if (which === 'home') return (await import('./home')).sampleHome();
  if (which === 'drive') return (await import('./drive')).sampleDrive();
  return el('div', { class: 'plain samples' },
    el('h1', { text: 'Round 4 samples' }),
    ...LIST.map(([name, title, says]) => el('section', {}, el('h2', { text: title }), el('p', { text: says }), el('p', {}, el('a', { class: 'btn btn-go', href: `#/sample/${name}`, text: `Open: ${title.toLowerCase()}` })))));
}
