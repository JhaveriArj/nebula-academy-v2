import startJson from '../../../content/home/start.json';
import check from '../../../content/learn/check.json';
import { mixed } from '../../club/order';
import { course, learnHref, lessonFor } from '../../learn/course';
import type { CoursePart } from '../../learn/types';
import { learnPassed, nextLearn } from '../../progress/store';
import { el, mount, prefersReducedMotion } from '../dom';
import { can3d, posing } from '../three/capable';
import type { World } from '../three/world3d';

/* The home page is the path map. It opens on one question, and scrolling flies along the six
   parts of the course to the station. Every word and button is ordinary page content over the 3D, so it all
   works before the 3D arrives and without it. */

interface StartQuestion { ask: string; code: string; options: { text: string; correct?: boolean }[]; lesson: string; why: string }

const art = (name: string) => `${import.meta.env.BASE_URL}art/${name}.webp`;
const poster = (name: string, widths: number[]) => widths.map((w) => `${import.meta.env.BASE_URL}art/${name}-${w}.avif ${w}w`).join(', ');
/** app.css fades .sky canvas in over the same time. */
const FADE_MS = 500;
const two = (n: number) => String(n).padStart(2, '0');
/** The 3D world has ten places along its path. These are the ones the parts use, after the opening. */
const PLACES = [0, 1, 3, 5, 7, 9, 10];

export function homePage(): HTMLElement {
  // The loading picture is a photograph of the 3D's own first frame, in the same box, so the one can turn into the other unseen.
  const live = can3d() && !prefersReducedMotion();
  const first = el('picture', { class: live ? 'first-frame' : 'place-picture' },
    ...(live ? [] : [el('source', { media: '(max-width: 1000px)', srcset: art('home-hero-1000') })]),
    el('source', { type: 'image/avif', media: '(max-aspect-ratio: 8/5)', srcset: poster('home-tall', [1000, 1500, 2000]), sizes: 'max(100vw, 67vh)' }),
    el('source', { type: 'image/avif', srcset: poster('home-wide', [1900, 2800, 4200, 5600]), sizes: 'max(100vw, 260vh)' }),
    el('img', { src: art('home-wide'), alt: '', fetchpriority: 'high' }));
  const sky = el('div', { class: 'sky', 'aria-hidden': 'true' }, live ? first : null);
  let world: World | null = null;

  const next = nextLearn();
  const current = next?.begun ? lessonFor(next.id) : undefined;

  const resume = current ? el('a', { class: 'btn btn-go', href: learnHref(current.id), text: `Carry on: ${current.title}` }) : null;
  const hero = el('section', { class: 'hero', 'data-place': '0' },
    live ? null : first,
    el('div', { class: 'hero-words' },
      el('h1', { text: 'Learn the code that runs our robot' }),
      el('p', { class: 'hero-sub', text: `${course.lessons.length} short lessons. You write real Java, and a robot shows you what it does.` }),
      resume ? el('p', { class: 'resume' }, resume) : null,
      startPanel((clip) => world?.act(clip), resume)));

  const stops = course.parts.map((p) => partSection(p, (current ?? course.lessons[0]!).part));
  const rail = el('nav', { class: 'rail', 'aria-label': 'Parts of the course' },
    el('ol', {}, ...course.parts.map((s) => el('li', {}, el('button', {
      type: 'button', class: `rail-stop${partDone(s.n) ? ' is-passed' : ''}`,
      'aria-label': `Part ${s.n}: ${s.name}${partDone(s.n) ? ', done' : ''}`,
      onclick: () => document.getElementById(`stop-${s.n}`)!.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth' }),
    }, el('span', { text: String(s.n) }))))));

  const arrive = el('section', { class: 'arrive' },
    el('div', { class: 'arrive-words' },
      el('h2', { text: 'Then do a real job' }),
      el('p', { text: "After the lessons you can tune a number, find a bug or map the driver's buttons. Each job has a checklist." }),
      el('div', { class: 'arrive-links' },
        el('a', { class: 'btn btn-go', href: '#/jobs', text: 'See the team jobs' }),
        el('a', { class: 'btn btn-sky', href: '#/drive', text: 'Drive the robot' }),
        el('a', { class: 'btn btn-sky', href: '#/learn', text: 'See every lesson' }))));

  const page = el('div', { class: live ? 'home is-coming' : 'home' }, sky, hero, rail, ...stops, arrive);

  /* Where the page is on the flight, from which section is in the middle of the window. */
  const places = [hero, ...stops];
  let queued = 0;
  function follow(): void {
    queued = 0;
    const mid = innerHeight / 2;
    const boxes = places.map((p) => p.getBoundingClientRect());
    const centers = boxes.map((b, i) => (i === 0 ? Math.min(mid, b.bottom - mid) : b.top + b.height / 2));
    let at = centers.findIndex((c) => c > mid);
    if (at === -1) at = places.length;
    const a = Math.max(0, at - 1);
    const gap = at < places.length ? centers[at]! - centers[a]! : 1;
    const place = at === 0 ? 0 : at >= places.length ? places.length - 1 : a + (mid - centers[a]!) / gap;
    // Hold still while a stop is being read, and travel between them.
    const f = place - Math.floor(place);
    const eased = f < 0.2 ? 0 : f > 0.8 ? 1 : ((f - 0.2) / 0.6) ** 2 * (3 - 2 * ((f - 0.2) / 0.6));
    const from = PLACES[Math.floor(place)]!;
    world?.goTo(from + ((PLACES[Math.floor(place) + 1] ?? from) - from) * eased);
    const here = Math.round(place);
    // The list steps aside before the last section reaches it.
    rail.classList.toggle('is-shown', place > 0.4 && arrive.getBoundingClientRect().top > mid + rail.offsetHeight / 2);
    rail.querySelectorAll('button').forEach((b, i) => { if (i + 1 === here) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current'); });
  }
  const onScroll = () => { queued ||= requestAnimationFrame(follow); };
  addEventListener('scroll', onScroll, { passive: true });
  addEventListener('resize', onScroll);
  requestAnimationFrame(follow);

  let gone = false;
  const goFlat = () => { world?.destroy(); world = null; page.classList.remove('is-live', 'is-coming'); first.className = 'place-picture'; hero.prepend(first); };
  if (live) {
    // After the first paint, so the words and buttons never wait for it.
    const begin = () => void import('../three/world3d').then(({ createWorld }) => createWorld(sky, goFlat)).then((w) => {
      if (gone) { w.destroy(); return; }
      world = w;
      page.classList.add('is-live');
      if (posing()) return;
      setTimeout(() => { if (gone || !world) return; world.begin(); follow(); }, FADE_MS);
      setTimeout(() => world?.act('wave'), FADE_MS + 700);
    }).catch(goFlat);
    // Not before the picture is up: the first view gets the whole connection.
    const picture = first.querySelector('img')!;
    void picture.decode().catch(() => undefined).then(() => { if (!gone) requestAnimationFrame(() => setTimeout(begin, 60)); });
  }

  page.addEventListener('nebula:leave', () => {
    gone = true;
    removeEventListener('scroll', onScroll);
    removeEventListener('resize', onScroll);
    cancelAnimationFrame(queued);
    world?.destroy();
  });
  return page;
}

const inPart = (n: number) => course.lessons.filter((l) => l.part === n);
const partDone = (n: number) => inPart(n).every((l) => learnPassed(l.id));

function partSection(p: CoursePart, currentPart: number): HTMLElement {
  const lessons = inPart(p.n);
  const first = lessons.find((l) => !learnPassed(l.id)) ?? lessons[0]!;
  const done = lessons.filter((l) => learnPassed(l.id)).length;
  const go = done === lessons.length ? 'Do it again' : done ? 'Carry on' : 'Start this part';
  return el('section', { class: 'stop', id: `stop-${p.n}`, 'aria-labelledby': `stop-title-${p.n}` },
    el('img', { class: 'place-picture', src: art(`stop-${two(PLACES[p.n]!)}`), alt: '', loading: 'lazy', width: '1200', height: '750' }),
    el('div', { class: 'stop-words' },
      el('p', { class: 'stop-number', 'aria-hidden': 'true', text: String(p.n) }),
      el('h2', { id: `stop-title-${p.n}`, text: p.name }),
      el('p', { class: 'stop-can', text: p.says }),
      el('p', { class: 'stop-mission' }, el('span', { text: `Lessons ${lessons[0]!.n} to ${lessons.at(-1)!.n}. ` }), `It ends with a project: ${lessons.at(-1)!.title}.`),
      el('p', { class: 'stop-go' }, el('a', { class: p.n === currentPart ? 'btn btn-go' : 'btn btn-sky', href: learnHref(first.id), text: go, 'aria-label': `${go}: lesson ${first.n}, ${first.title}` }), done ? el('span', { class: 'stop-done', text: done === lessons.length ? 'Done' : `${done} of ${lessons.length} done` }) : null)));
}

/* ------------------------------------------------------------ the one question */

function startPanel(act: (clip: 'point' | 'think' | 'confused' | 'wave') => void, resume: HTMLElement | null): HTMLElement {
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
