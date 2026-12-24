import content from '../../../content/samples/home.json';
import { el, prefersReducedMotion } from '../dom';
import { can3d } from '../three/capable';
import type { Run } from '../three/run3d';

/* The opening of the new home page and two of its six stops. The page scrolls as usual; the robot's
   place on its route is only ever worked out from how far down the page is, so it runs backward too. */

const art = (name: string) => `${import.meta.env.BASE_URL}art/${name}.webp`;
/** Which part of the scroll each stop's words are up for. */
const UP: [number, number][] = [[-1, 0.09], [0.13, 0.56], [0.6, 2]];

export function sampleHome(): HTMLElement {
  const gap = el('span', { class: 'run-gap', text: '' });
  const sky = el('div', { class: 'sky', 'aria-hidden': 'true' }, gap);
  let run: Run | null = null;

  const hero = el('section', { class: 'hero run-place' },
    el('div', { class: 'run-words' },
      el('h1', { text: content.title }), el('p', { class: 'hero-sub', text: content.sub }),
      el('p', { class: 'run-go' }, el('a', { class: 'btn btn-go', href: '#/sample/lesson', text: content.start }), el('span', { class: 'run-hint', text: content.hint }))),
    el('img', { class: 'place-picture', src: art('home-hero'), alt: '', width: '1920', height: '1080' }));
  const stations = content.stations.map((s, i) => {
    const lines = s.lines.map((l) => el('span', { class: 'run-line', text: l.code }));
    const section = el('section', { class: 'stop run-place' },
      el('div', { class: 'run-words' },
        el('p', { class: 'run-part', text: s.part }), el('h2', { text: s.title }), el('p', { class: 'stop-can', text: s.says }),
        el('pre', { class: 'run-code', 'aria-label': 'The Java that does this' }, el('code', {}, ...lines)),
        el('p', { class: 'run-go' }, el('a', { class: 'btn btn-sky', href: i ? '#/sample/drive' : '#/sample/lesson', text: s.link }))),
      el('img', { class: 'place-picture', src: art(i ? 'stop-08' : 'stop-07'), alt: '', loading: 'lazy', width: '1200', height: '750' }));
    return { section, lines };
  });
  const places = [hero, ...stations.map((s) => s.section)];

  const power = el('span', { class: 'run-bar' }, el('span', {}));
  const battery = el('strong', { text: '12.8' });
  const pace = el('strong', { text: '0.0' });
  const dash = el('div', { class: 'run-dash', 'aria-hidden': 'true' }, el('p', {}, el('span', { text: 'Power' }), power), el('p', {}, el('span', { text: 'Speed' }), pace, el('span', { text: 'm/s' })), el('p', {}, el('span', { text: 'Battery' }), battery, el('span', { text: 'V' })));

  const page = el('div', { class: 'home run-home' }, sky, ...places, dash);

  const spot = () => { const room = page.offsetHeight - innerHeight; return room > 0 ? Math.max(0, Math.min(1, (scrollY - page.offsetTop) / room)) : 0; };
  function light(at: number): void {
    content.stations.forEach((s, i) => s.lines.forEach((l, j) => stations[i]!.lines[j]!.classList.toggle('is-on', at >= l.on[0]! && at < l.on[1]!)));
  }
  function follow(): void {
    const p = spot();
    run?.goTo(p);
    places.forEach((s, i) => s.classList.toggle('is-up', p >= UP[i]![0] && p <= UP[i]![1]));
    if (prefersReducedMotion()) light(p);
  }
  addEventListener('scroll', follow, { passive: true });
  addEventListener('resize', follow);
  // Tabbing to a button that is out of sight brings its stop up.
  places.forEach((s, i) => s.addEventListener('focusin', () => {
    if (!page.classList.contains('is-live') || s.classList.contains('is-up')) return;
    const [from, to] = UP[i]!;
    scrollTo({ top: page.offsetTop + (page.offsetHeight - innerHeight) * Math.max(0, Math.min(1, i === 1 ? 0.5 : (from + to) / 2)), behavior: 'instant' });
  }));

  let gone = false;
  const goFlat = () => { run?.destroy(); run = null; page.classList.remove('is-live'); };
  if (can3d()) void import('../three/run3d').then(({ createRun }) => createRun(sky, goFlat, (now) => {
    light(now.at);
    (power.firstElementChild as HTMLElement).style.transform = `scaleX(${now.power})`;
    pace.textContent = now.speed.toFixed(1);
    battery.textContent = now.volts.toFixed(1);
    gap.hidden = now.gap === null;
    if (now.gap) { gap.textContent = `${now.gap.cm} cm`; gap.style.transform = `translate(${now.gap.x}px, ${now.gap.y}px) translate(-50%, -100%)`; }
  })).then((r) => {
    if (gone) { r.destroy(); return; }
    run = r;
    page.classList.add('is-live');
    page.classList.add('is-coming');
    follow();
  }).catch(() => undefined); // The pictures and words are the whole page without it.

  page.addEventListener('nebula:leave', () => { gone = true; removeEventListener('scroll', follow); removeEventListener('resize', follow); run?.destroy(); });
  requestAnimationFrame(follow);
  return page;
}
