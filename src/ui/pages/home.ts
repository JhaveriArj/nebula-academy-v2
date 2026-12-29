import content from '../../../content/home/home.json';
import { course, learnHref, lessonFor } from '../../learn/course';
import { nextLearn } from '../../progress/store';
import { el, prefersReducedMotion } from '../dom';
import { can3d, posing } from '../three/capable';
import type { Journey, Told } from '../three/run/journey';
import { startPanel } from './start';
import './home.css';

/* The home page: Nebula's robot run. The page scrolls as usual, and the robot's place in the story is
   only ever worked out from how far down the page is, so it runs backward too. Every word and button is
   ordinary page content, so it works before the 3D arrives and without it. */

const art = (name: string) => `${import.meta.env.BASE_URL}art/${name}`;
const set = (name: string, widths: number[]) => widths.map((w) => `${art(name)}-${w}.avif ${w}w`).join(', ');
/** home.css fades the 3D in over the same time. */
const FADE_MS = 500;
/** Which part of the story each block of words is up for: the opening, the six places, the end. */
const UP: [number, number][] = [[-1, 0.15], [0.17, 0.99], [1.02, 1.93], [1.98, 2.7], [3.04, 3.92], [4.04, 4.92], [5.06, 5.6], [5.66, 9]];
const END = UP.length - 1;

/** The same picture cut for a wide window, a squarish one and a phone. The 3D frames itself the same way. */
function still(name: string, first: boolean): HTMLElement {
  return el('picture', { class: 'trip-still' },
    el('source', { type: 'image/avif', media: '(max-aspect-ratio: 85/100)', srcset: set(`${name}-tall`, [800, 1400]), sizes: '100vw' }),
    el('source', { type: 'image/avif', media: '(max-aspect-ratio: 15/10)', srcset: set(`${name}-mid`, [1200, 2000]), sizes: '100vw' }),
    el('source', { type: 'image/avif', srcset: set(`${name}-wide`, [1900, 2800, 4200]), sizes: 'max(100vw, 260vh)' }),
    el('img', { src: `${art(name)}-wide.webp`, alt: '', ...(first ? { fetchpriority: 'high' } : { loading: 'lazy' }) }));
}

export function homePage(): HTMLElement {
  // The words stand still over the 3D, so they have to fit. A phone on its side, or a page zoomed to 200%, gets the plain page.
  const low = matchMedia('(max-height: 479px)');
  const live = can3d(0) && !prefersReducedMotion() && !low.matches;
  const at = nextLearn();
  const next = at?.begun ? lessonFor(at.id) : undefined;
  const start = next ?? course.lessons[0]!;
  const go = (kind: string) => el('a', { class: `btn ${kind}`, href: learnHref(start.id), text: next ? content.resume : content.start, ...(next ? { 'aria-label': `${content.resume}: ${next.title}` } : {}) });

  const gap = el('span', { class: 'trip-gap', hidden: true });
  const first = still('run-0', true);
  const sky = el('div', { class: 'trip-sky', 'aria-hidden': 'true' }, live ? first : null, gap);

  const resume = next ? go('btn-go') : null;
  const hero = el('section', { class: 'trip-place trip-hero' }, live ? null : first,
    el('div', { class: 'trip-words' }, el('h1', { text: content.title }), el('p', { class: 'trip-says', text: content.sub }), next ? el('p', { class: 'trip-go' }, resume) : null, startPanel((clip) => trip?.act(clip), resume), el('p', { class: 'trip-hint', text: content.hint })));
  const stops = content.stops.map((s, i) => {
    const lines = s.lines.map((l) => el('span', { class: 'trip-line', text: l.code }));
    const section = el('section', { class: 'trip-place trip-stop', id: `trip-${i + 1}`, tabindex: '-1' }, live ? null : still(s.picture, false),
      el('div', { class: 'trip-words' },
        el('p', { class: 'trip-part', text: `Part ${i + 1}: ${content.parts[i]}` }), el('h2', { text: s.title }), el('p', { class: 'trip-says', text: s.says }),
        el('pre', { class: 'trip-code', style: `--longest: ${Math.max(...s.lines.map((l) => l.code.length))}`, 'aria-label': 'The Java that does this' }, el('code', {}, ...lines))));
    return { section, lines };
  });
  const end = el('section', { class: 'trip-place trip-end' }, live ? null : still('run-7', false),
    el('div', { class: 'trip-words' }, el('h2', { text: content.end.title }), el('p', { class: 'trip-says', text: content.end.says }), el('p', { class: 'trip-go' }, go('btn-go'), el('a', { class: 'btn btn-sky', href: '#/drive', text: content.end.drive }))));
  const places = [hero, ...stops.map((s) => s.section), end];

  const fills = content.parts.map(() => el('span', { class: 'trip-fill' }));
  const jumps = content.parts.map((name, i) => {
    const inside = [fills[i]!, el('span', { class: 'trip-name' }, el('b', { text: String(i + 1) }), el('span', { text: name }))];
    return el('button', { type: 'button', class: 'trip-jump', 'aria-label': `Go to part ${i + 1}: ${name}`, onclick: () => scrollTo({ top: topOf(i + 1) + innerHeight * 0.12, behavior: prefersReducedMotion() ? 'auto' : 'smooth' }) }, ...inside);
  });
  const startNow = go('btn-go trip-start');
  startNow.replaceChildren(el('span', { class: 'is-long', text: next ? content.resume : content.start }), el('span', { class: 'is-short', 'aria-hidden': 'true', text: next ? content.resume : content.startShort }));
  if (!next) startNow.setAttribute('aria-label', content.start);
  const bar = el('nav', { class: 'trip-bar', 'aria-label': 'The six parts' }, el('ol', {}, ...jumps.map((j) => el('li', {}, j))), startNow);

  const needle = el('span', { class: 'trip-meter' }, el('span', {}));
  const pace = el('strong', { text: '0.0' }), volts = el('strong', { text: '12.8' });
  const dash = el('div', { class: 'trip-dash', 'aria-hidden': 'true' }, el('p', {}, el('span', { text: 'Power' }), needle), el('p', {}, el('span', { text: 'Wheels' }), pace, el('span', { text: 'm/s' })), el('p', {}, el('span', { text: 'Battery' }), volts, el('span', { text: 'V' })));
  const knob = el('span', {}), stick = el('p', { class: 'trip-stick', hidden: true }, el('span', { text: 'Stick' }), el('span', { class: 'trip-ring' }, knob));
  dash.prepend(stick);
  const page = el('div', { class: live ? 'trip is-coming' : 'trip' }, sky, ...places, bar, dash);

  const topOf = (i: number) => places[i]!.getBoundingClientRect().top + scrollY;
  /** Pairs of how far down the page, and where in the story that is. */
  let knots: [number, number][] = [];
  function measure(): void {
    const h = innerHeight, bottom = Math.max(topOf(END) + 1, document.documentElement.scrollHeight - h - (document.querySelector<HTMLElement>('.site-footer')?.offsetHeight ?? 0));
    const from = topOf(1) - h * 0.3, road = topOf(2) - h * 0.35 - from;
    /* The workshop has more page for the typing and for the hop. The lift and the drive away keep the pace of the
       rest, which is about two windows of page for one place. */
    const calm = (h * 2.075) / road, typing = (1 - calm * (0.17 + 0.19)) * 0.86;
    knots = [[0, 0], [from, 0.18], [from + road * typing, 0.62], [from + road * (typing + calm * 0.17), 0.79], [from + road * (1 - calm * 0.19), 0.81], ...[2, 3, 4, 5, 6].map((i): [number, number] => [topOf(i) - h * 0.35, i - 1]), [topOf(END) - h * 0.25, 5.64], [bottom, 6]];
    if (new URLSearchParams(location.search).has('watch')) Object.assign(globalThis, { __knots: knots });
  }
  function story(y: number): number {
    for (let i = 1; i < knots.length; i++) { const [a, s] = knots[i - 1]!, [b, e] = knots[i]!; if (y < b) return s + ((e - s) * Math.max(0, y - a)) / Math.max(1, b - a); }
    return 6;
  }
  function show(s: number, typed?: [number, number]): void {
    places.forEach((p, i) => p.classList.toggle('is-up', s >= UP[i]![0] && s < UP[i]![1]));
    fills.forEach((f, i) => { f.style.transform = `scaleX(${Math.max(0, Math.min(1, s - i))})`; });
    jumps.forEach((j, i) => { if (Math.min(5, Math.floor(s)) === i) j.setAttribute('aria-current', 'step'); else j.removeAttribute('aria-current'); });
    bar.classList.toggle('is-shown', s > 0.15);
    // The last place has its own button.
    bar.classList.toggle('is-end', s >= UP[END]![0]);
    content.stops.forEach((stop, i) => stop.lines.forEach((l, j) => {
      const node = stops[i]!.lines[j]!;
      node.classList.toggle('is-on', s >= l.on[0]! && s < l.on[1]!);
      // In the first place the letters come from Nebula's keyboard, one press at a time.
      if (i === 0 && live) { const n = typed ? typed[j]! : s >= l.on[0]! ? l.code.length : 0; const said = l.code.slice(0, n); if (node.dataset.n !== String(n)) { node.dataset.n = String(n); node.textContent = said || ' '; node.classList.toggle('is-typing', n > 0 && n < l.code.length); } }
    }));
  }

  let trip: Journey | null = null;
  let gone = false;
  const follow = () => { if (!knots.length) measure(); const s = story(scrollY); trip?.goTo(s); if (!trip) show(s); };
  const resized = () => { measure(); follow(); };
  addEventListener('scroll', follow, { passive: true });
  addEventListener('resize', resized);
  // Tabbing to a button that is out of sight brings its place up.
  places.forEach((p, i) => p.addEventListener('focusin', () => { if (page.classList.contains('is-live') && !p.classList.contains('is-up')) scrollTo({ top: i ? topOf(i) + innerHeight * 0.1 : 0, behavior: 'instant' }); }));

  function heard(now: Told): void {
    // Until it is on show, the words follow the page.
    if (!trip) return;
    show(now.s, now.typed);
    (needle.firstElementChild as HTMLElement).style.transform = `scaleX(${now.power})`;
    pace.textContent = now.speed.toFixed(1);
    volts.textContent = now.volts.toFixed(1);
    // The numbers matter while it drives. In the last two places they would cover the picture.
    dash.classList.toggle('is-away', now.s > 4);
    stick.hidden = !now.stick;
    if (now.stick) knob.style.transform = `translate(${now.stick.x * 11}px, ${now.stick.y * -11}px)`;
    gap.hidden = !now.gap;
    if (now.gap) { gap.textContent = `${now.gap.cm} cm`; gap.classList.toggle('is-far', now.gap.far); gap.style.transform = `translate(${now.gap.x + 18}px, ${now.gap.y}px) translateY(-50%)`; }
  }
  const goFlat = () => {
    const at = page.classList.contains('is-live') ? places.findIndex((p) => p.classList.contains('is-up')) : -1;
    trip?.destroy(); trip = null;
    page.classList.remove('is-live', 'is-coming');
    gap.hidden = true;
    hero.prepend(first);
    end.prepend(still('run-7', false));
    stops.forEach((s, i) => { s.section.prepend(still(content.stops[i]!.picture, false)); s.lines.forEach((n, j) => { n.textContent = content.stops[i]!.lines[j]!.code; n.classList.remove('is-typing'); }); });
    // The page is shorter now. Stay at the place that was being read.
    if (at > 0) places[at]!.scrollIntoView({ behavior: 'instant' });
    resized();
  };
  const shorter = () => { if (low.matches && !gone && page.classList.contains('is-coming')) goFlat(); };
  if (live) {
    const begin = () => void import('../three/run/journey').then(({ createJourney }) => createJourney(sky, innerWidth < 700, goFlat, heard)).then((j) => {
      if (gone) { j.destroy(); return; }
      trip = j;
      // Somebody may have scrolled already.
      follow();
      page.classList.add('is-live');
      if (posing()) return;
      setTimeout(() => { if (gone || !trip) return; trip.begin(); resized(); }, FADE_MS);
    }).catch(goFlat);
    low.addEventListener('change', shorter);
    // The picture and the words get the whole connection to themselves at the start.
    void first.querySelector('img')!.decode().catch(() => undefined).then(() => { if (!gone) requestAnimationFrame(() => setTimeout(begin, 60)); });
  }
  requestAnimationFrame(resized);
  void document.fonts.ready.then(() => { if (!gone) resized(); });
  // The browser keeps every listener on the window's size, and with it this page and its 3D, until it is taken off.
  page.addEventListener('nebula:leave', () => { gone = true; removeEventListener('scroll', follow); removeEventListener('resize', resized); low.removeEventListener('change', shorter); trip?.destroy(); trip = null; });
  return page;
}
