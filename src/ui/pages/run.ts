import content from '../../../content/home/run.json';
import { clubHref, clubPath } from '../../club/loader';
import { clubPassed, clubStep } from '../../progress/store';
import { el, prefersReducedMotion } from '../dom';
import { can3d, posing } from '../three/capable';
import type { Journey, Told } from '../three/run/journey';
import './run.css';

/* The new home page: Nebula's robot run. The page scrolls as usual, and the robot's place in the story is
   only ever worked out from how far down the page is, so it runs backward too. Every word and button is
   ordinary page content, so it works before the 3D arrives and without it. */

const art = (name: string) => `${import.meta.env.BASE_URL}art/${name}`;
const set = (name: string, widths: number[]) => widths.map((w) => `${art(name)}-${w}.avif ${w}w`).join(', ');
/** run.css fades the 3D in over the same time. */
const FADE_MS = 500;
/** Which part of the story each block of words is up for: the opening, the three places, the end. */
const UP: [number, number][] = [[-1, 0.15], [0.17, 0.99], [1.02, 1.93], [1.98, 2.76], [2.8, 9]];

/** The same picture cut for a wide window, a squarish one and a phone. The 3D frames itself the same way. */
function still(name: string, first: boolean): HTMLElement {
  return el('picture', { class: 'trip-still' },
    el('source', { type: 'image/avif', media: '(max-aspect-ratio: 85/100)', srcset: set(`${name}-tall`, [800, 1400]), sizes: '100vw' }),
    el('source', { type: 'image/avif', media: '(max-aspect-ratio: 15/10)', srcset: set(`${name}-mid`, [1200, 2000]), sizes: '100vw' }),
    el('source', { type: 'image/avif', srcset: set(`${name}-wide`, [1900, 2800, 4200]), sizes: 'max(100vw, 260vh)' }),
    el('img', { src: `${art(name)}-wide.webp`, alt: '', ...(first ? { fetchpriority: 'high' } : { loading: 'lazy' }) }));
}

/** A long line may break before a dot on a phone. */
const breakable = (code: string): (string | HTMLElement)[] => (code.length > 44 ? code.split(/(?=\.get)/).flatMap((part, i) => (i ? [el('wbr', {}), part] : [part])) : [code]);

export function runPage(): HTMLElement {
  const live = can3d(0) && !prefersReducedMotion();
  const next = clubPath.path.find((s) => s.ready && !clubPassed(s.id) && clubStep(s.id) > 0) ?? (clubPath.path.some((s) => clubPassed(s.id)) ? clubPath.path.find((s) => s.ready && !clubPassed(s.id)) : undefined);
  const start = next ?? clubPath.path[0]!;
  const go = (kind: string) => el('a', { class: `btn ${kind}`, href: clubHref(start.id), text: next ? content.resume : content.start, ...(next ? { 'aria-label': `${content.resume}: ${next.title}` } : {}) });

  const gap = el('span', { class: 'trip-gap', hidden: true });
  const first = still('run-0', true);
  const sky = el('div', { class: 'trip-sky', 'aria-hidden': 'true' }, live ? first : null, gap);

  const hero = el('section', { class: 'trip-place trip-hero' }, live ? null : first,
    el('div', { class: 'trip-words' }, el('h1', { text: content.title }), el('p', { class: 'trip-says', text: content.sub }), el('p', { class: 'trip-go' }, go('btn-go'), el('span', { class: 'trip-hint', text: content.hint }))));
  const stops = content.stops.map((s, i) => {
    const lines = s.lines.map((l) => el('span', { class: 'trip-line' }, ...breakable(l.code)));
    const section = el('section', { class: 'trip-place trip-stop', id: `trip-${i + 1}`, tabindex: '-1' }, live ? null : still(s.picture, false),
      el('div', { class: 'trip-words' },
        el('p', { class: 'trip-part', text: `Part ${i + 1}: ${content.parts[i]}` }), el('h2', { text: s.title }), el('p', { class: 'trip-says', text: s.says }),
        el('pre', { class: 'trip-code', 'aria-label': 'The Java that does this' }, el('code', {}, ...lines))));
    return { section, lines };
  });
  const end = el('section', { class: 'trip-place trip-end' }, live ? null : still('run-4', false),
    el('div', { class: 'trip-words' }, el('h2', { text: content.end.title }), el('p', { class: 'trip-says', text: content.end.says }), el('p', { class: 'trip-go' }, go('btn-go'))));
  const places = [hero, ...stops.map((s) => s.section), end];

  const fills = content.parts.map(() => el('span', { class: 'trip-fill' }));
  const jumps = content.parts.map((name, i) => {
    const inside = [fills[i]!, el('span', { class: 'trip-name' }, el('b', { text: String(i + 1) }), el('span', { text: name }))];
    return i < stops.length
      ? el('button', { type: 'button', class: 'trip-jump', 'aria-label': `Go to part ${i + 1}: ${name}`, onclick: () => scrollTo({ top: topOf(i + 1) + innerHeight * 0.12, behavior: prefersReducedMotion() ? 'auto' : 'smooth' }) }, ...inside)
      : el('span', { class: 'trip-jump is-soon' }, ...inside, el('span', { class: 'visually-hidden', text: `, ${content.soon}` }));
  });
  const bar = el('nav', { class: 'trip-bar', 'aria-label': 'The six parts' }, el('ol', {}, ...jumps.map((j) => el('li', {}, j))), go('btn-go trip-start'));

  const needle = el('span', { class: 'trip-meter' }, el('span', {}));
  const pace = el('strong', { text: '0.0' }), volts = el('strong', { text: '12.8' });
  const dash = el('div', { class: 'trip-dash', 'aria-hidden': 'true' }, el('p', {}, el('span', { text: 'Power' }), needle), el('p', {}, el('span', { text: 'Wheels' }), pace, el('span', { text: 'm/s' })), el('p', {}, el('span', { text: 'Battery' }), volts, el('span', { text: 'V' })));
  const page = el('div', { class: live ? 'trip is-coming' : 'trip' }, sky, ...places, bar, dash);

  const topOf = (i: number) => places[i]!.getBoundingClientRect().top + scrollY;
  /** Pairs of how far down the page, and where in the story that is. */
  let knots: [number, number][] = [];
  function measure(): void {
    const h = innerHeight, bottom = Math.max(topOf(4) + 1, document.documentElement.scrollHeight - h - (document.querySelector<HTMLElement>('.site-footer')?.offsetHeight ?? 0));
    knots = [[0, 0], [topOf(1) - h * 0.3, 0.18], [topOf(2) - h * 0.35, 1], [topOf(3) - h * 0.35, 2], [topOf(4) - h * 0.25, 2.8], [bottom, 3]];
    if (new URLSearchParams(location.search).has('watch')) Object.assign(globalThis, { __knots: knots });
  }
  function story(y: number): number {
    for (let i = 1; i < knots.length; i++) { const [a, s] = knots[i - 1]!, [b, e] = knots[i]!; if (y < b) return s + ((e - s) * Math.max(0, y - a)) / Math.max(1, b - a); }
    return 3;
  }
  function show(s: number): void {
    places.forEach((p, i) => p.classList.toggle('is-up', s >= UP[i]![0] && s < UP[i]![1]));
    fills.forEach((f, i) => { f.style.transform = `scaleX(${Math.max(0, Math.min(1, s - i))})`; });
    jumps.forEach((j, i) => { if (Math.min(2, Math.floor(s)) === i) j.setAttribute('aria-current', 'step'); else j.removeAttribute('aria-current'); });
    bar.classList.toggle('is-shown', s > 0.15);
    content.stops.forEach((stop, i) => stop.lines.forEach((l, j) => {
      const node = stops[i]!.lines[j]!;
      node.classList.toggle('is-on', s >= l.on[0]! && s < l.on[1]!);
      const typed = (l as { typed?: number[] }).typed;
      if (typed && live) { const n = Math.round(l.code.length * Math.max(0, Math.min(1, (s - typed[0]!) / (typed[1]! - typed[0]!)))); const said = l.code.slice(0, n); if (node.dataset.n !== String(n)) { node.dataset.n = String(n); node.textContent = said || ' '; node.classList.toggle('is-typing', n > 0 && n < l.code.length); } }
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
    show(now.s);
    (needle.firstElementChild as HTMLElement).style.transform = `scaleX(${now.power})`;
    pace.textContent = now.speed.toFixed(1);
    volts.textContent = now.volts.toFixed(1);
    gap.hidden = !now.gap;
    if (now.gap) { gap.textContent = `${now.gap.cm} cm`; gap.classList.toggle('is-far', now.gap.far); gap.style.transform = `translate(${now.gap.x + 18}px, ${now.gap.y}px) translateY(-50%)`; }
  }
  const goFlat = () => {
    trip?.destroy(); trip = null;
    page.classList.remove('is-live', 'is-coming');
    gap.hidden = true;
    hero.prepend(first);
    end.prepend(still('run-4', false));
    stops.forEach((s, i) => { s.section.prepend(still(content.stops[i]!.picture, false)); s.lines.forEach((n, j) => { n.replaceChildren(...breakable(content.stops[i]!.lines[j]!.code)); }); });
  };
  if (live) {
    const begin = () => void import('../three/run/journey').then(({ createJourney }) => createJourney(sky, innerWidth < 700, goFlat, heard)).then((j) => {
      if (gone) { j.destroy(); return; }
      trip = j;
      page.classList.add('is-live');
      if (posing()) return;
      setTimeout(() => { if (gone || !trip) return; trip.begin(); resized(); }, FADE_MS);
    }).catch(goFlat);
    // The picture and the words get the whole connection to themselves at the start.
    void first.querySelector('img')!.decode().catch(() => undefined).then(() => { if (!gone) requestAnimationFrame(() => setTimeout(begin, 60)); });
  }
  requestAnimationFrame(resized);
  void document.fonts.ready.then(() => { if (!gone) resized(); });
  page.addEventListener('nebula:leave', () => { gone = true; removeEventListener('scroll', follow); removeEventListener('resize', resized); trip?.destroy(); });
  return page;
}
