import { el, mount } from './dom';
import { applyMode, createHeader } from './header';
import { siteFooter } from './footer';
import { classPage } from './pages/classPage';
import { refreshMembership, syncPasses } from '../classes/membership';
import { prefersReducedMotion } from './dom';
import { parseHash, startRouter, type Route } from './router';
import { homePage } from './pages/home';
import { chartPage } from './pages/chart';
// The lesson page carries CodeMirror and the Java runtime, which no other page needs, so it
// is loaded on first use. That keeps them off the home page's first load.
let lessonModule: Promise<typeof LessonPageModule> | null = null;
const loadLesson = (): Promise<typeof LessonPageModule> =>
  // A failed download (flaky wifi, or a deploy that renamed the file) is forgotten, so the next
  // try fetches again instead of failing forever.
  (lessonModule ??= import('./pages/lesson').catch((error: unknown) => { lessonModule = null; throw error; }));
import { mentorPage } from './pages/mentor';
import { docPage } from './pages/doc';
import { jobsPage } from './pages/jobs';
import { joinPage } from './pages/join';
import { glossaryPage } from './pages/glossary';
import { progressPage } from './pages/progress';
import { pathway } from '../content/loader';
import { stopFor } from '../club/loader';
import type * as LessonPageModule from './pages/lesson';

/* The shell. A header, one outlet, and a route handler. No framework, per
   docs/ARCHITECTURE.md: there are six pages and each builds itself once. */

export function startApp(root: HTMLElement): void {
  applyMode();

  const outlet = el('main', { id: 'main', class: 'outlet', tabindex: '-1' });
  /** A lesson just passed, so the chart should animate when we land on it. */
  let celebrateOn: string | null = null;

  const header = createHeader(() => {
    // Mode changed. A lesson updates its own locks and keeps the kid on the step they were
    // on; re-rendering it would throw them back to Mission. Other pages re-render.
    const route = parseHash(location.hash);
    if (route.name === 'lesson') {
      outlet.firstElementChild?.dispatchEvent(new CustomEvent('nebula:modechange', { bubbles: false }));
    } else {
      render(route);
    }
  });

  mount(root, header.element, outlet, siteFooter());

  let renderTicket = 0;
  let lastRoute: Route['name'] | null = null;
  /** Where the chart was scrolled to, so coming back to it lands in the same place. */
  let chartScroll = 0;

  function render(route: Route): void {
    renderTicket++;
    // On the very first page, focus stays at the top of the document, so the first Tab reaches
    // the skip link and the header. Later routes move focus to the new page (WCAG 2.4.3).
    const firstPage = lastRoute === null;
    if (lastRoute === 'chart') chartScroll = scrollY;
    // Let the page it replaces release timers, workers and the editor.
    outlet.firstElementChild?.dispatchEvent(new CustomEvent('nebula:leave', { bubbles: false }));

    document.title = titleFor(route);
    document.body.dataset.route = route.name === 'run' ? 'home' : route.name;
    // Pages from before the rebuild keep their own styles, loaded only for them.
    const old = ['chart', 'lesson', 'class', 'progress'].includes(route.name) || (route.name === 'mentor' && !/^(club|check|watch)$/.test(route.param ?? ''));
    outlet.classList.toggle('legacy', old);
    if (old) void import('./legacy.css');

    switch (route.name) {
      case 'chart': {
        const page = chartPage();
        mount(outlet, page.element);
        if (celebrateOn) {
          const lessonId = celebrateOn;
          celebrateOn = null;
          requestAnimationFrame(() => page.celebrate(lessonId));
        }
        break;
      }
      case 'club':
      case 'drive':
      case 'play':
      case 'run':
      case 'match': {
        const ticket = ++renderTicket;
        if (route.name === 'club' && !stopFor(route.param ?? '')?.ready) {
          const stop = stopFor(route.param ?? '');
          mount(outlet, plainPage(stop ? `Lesson ${stop.n} is still being built` : 'There is no lesson at this address', 'The finished lessons are on the path.', el('a', { class: 'btn btn-go', href: '#/', text: 'See the path' })));
          break;
        }
        mount(outlet, el('p', { class: 'loading', role: 'status', text: route.name === 'club' ? 'Opening the lesson' : route.name === 'play' ? 'Opening the arena' : route.name === 'run' ? 'Opening the robot run' : 'Opening the field' }));
        void (route.name === 'club'
          ? import('./club/lesson').then((m) => m.clubLessonPage(route.param!))
          : route.name === 'drive' ? import('./drive/drivePage').then((m) => m.drivePage())
          : route.name === 'run' ? import('./pages/run').then((m) => m.runPage())
          : route.name === 'play' ? import('./arena/page').then((m) => m.arenaPage())
          : import('./club/match').then((m) => m.matchPage())
        ).then((page) => {
          if (ticket !== renderTicket) { page.dispatchEvent(new CustomEvent('nebula:leave')); return; }
          mount(outlet, page);
          page.addEventListener('nebula:passed', () => header.refresh());
          if (!firstPage) outlet.focus({ preventScroll: true });
        }).catch(() => {
          if (ticket !== renderTicket) return;
          mount(outlet, plainPage('This page did not load', 'The connection may have dropped for a moment. Your progress is safe in this browser.',
            el('button', { type: 'button', class: 'btn btn-go', text: 'Try again', onclick: () => render(parseHash(location.hash)) })));
        });
        break;
      }
      case 'lesson': {
        const ticket = ++renderTicket;
        mount(outlet, el('p', { class: 'prose-page muted', role: 'status', text: 'Opening the lesson.' }));
        void loadLesson().then(({ lessonPage }) => {
          // The kid may have gone somewhere else while it loaded.
          if (ticket !== renderTicket) return;
          mount(outlet, lessonPage(route.param ?? '', {
            onPassed: (lessonId) => {
              celebrateOn = lessonId;
              void syncPasses();
              header.refresh();
            },
          }));
          if (!firstPage) outlet.focus({ preventScroll: true });
        }).catch(() => {
          if (ticket !== renderTicket) return;
          mount(outlet, el('div', { class: 'prose-page' },
            el('h1', { text: 'The lesson did not load' }),
            el('p', { text: 'The connection may have dropped for a moment. Your progress is safe in this browser.' }),
            el('p', {}, el('button', { type: 'button', class: 'btn btn-next', onclick: () => render(parseHash(location.hash)), text: 'Try again' })),
          ));
        });
        break;
      }
      case 'mentor':
        if (route.param === 'watch') {
          mount(outlet, docPage({ files: ['pages/watch.md'], print: true, form: true, back: { text: 'All mentor pages', href: '#/mentor' } }));
          break;
        }
        if (route.param === 'club' || route.param === 'check') {
          mount(outlet, docPage({ files: route.param === 'club' ? ['pages/club.md', 'pages/mistakes.md'] : ['pages/check-a.md', 'pages/check-b.md', 'pages/check.md'], print: true, back: { text: 'All mentor pages', href: '#/mentor' }, ...(route.param === 'club' ? { title: 'A club session', lede: 'Two sheets to print: the plan for the hour, and what goes wrong in each lesson.' } : { title: 'Before-and-after check', lede: 'Two short quizzes and a sheet for you, with the answers. It shows what the group can do now that it could not do before.' }) }));
          break;
        }
        mount(outlet, mentorPage(route.param));
        break;
      case 'sample': {
        const ticket = ++renderTicket;
        mount(outlet, el('p', { class: 'loading', role: 'status', text: 'Opening the sample' }));
        document.body.dataset.route = route.param === 'lesson' ? 'club' : route.param === 'drive' ? 'drive' : 'sample';
        void import('./samples/index').then((m) => m.samplePage(route.param)).then((page) => {
          if (ticket !== renderTicket) { page.dispatchEvent(new CustomEvent('nebula:leave')); return; }
          mount(outlet, page);
          if (!firstPage) outlet.focus({ preventScroll: true });
        });
        break;
      }
      case 'about':
        mount(outlet, docPage({ files: ['pages/about.md'] }));
        break;
      case 'privacy':
        mount(outlet, docPage({ files: ['privacy.md'] }));
        break;
      case 'progress':
        mount(outlet, progressPage(() => { header.refresh(); void syncPasses(); }));
        break;
      case 'class':
        mount(outlet, classPage(route.param ?? ''));
        break;
      case 'teams':
        mount(outlet, docPage({ files: ['pages/teams.md'], print: true }));
        break;
      case 'workshop':
        mount(outlet, docPage({ files: ['pages/workshop-plan.md', 'pages/workshop-helper.md', 'pages/workshop-handout.md', 'pages/workshop-next.md'], print: true, title: 'Workshop kit', lede: 'Four sheets for a 60-minute event with people who have never coded: a plan, a helper guide, a handout for each student, and what comes next.' }));
        break;
      case 'jobs':
        mount(outlet, jobsPage());
        break;
      case 'join':
        mount(outlet, joinPage());
        break;
      case 'booth': {
        const ticket = ++renderTicket;
        mount(outlet, el('p', { class: 'loading', role: 'status', text: 'Getting the robot ready' }));
        void import('./booth/booth').then((m) => { if (ticket === renderTicket) mount(outlet, m.boothPage()); }).catch(() => {
          if (ticket === renderTicket) mount(outlet, plainPage('This page did not load', 'The connection may have dropped for a moment.', el('button', { type: 'button', class: 'btn btn-go', text: 'Try again', onclick: () => render(parseHash(location.hash)) })));
        });
        break;
      }
      case 'glossary':
        mount(outlet, glossaryPage());
        break;
      case 'notfound':
        mount(outlet, plainPage('Page not found', 'Nothing lives at this address. The link may have a typo in it, or the page may have moved.', el('a', { class: 'btn btn-go', href: '#/', text: 'Go to the home page' })));
        break;
      default:
        mount(outlet, homePage());
    }

    header.refresh();
    // Moving focus to the outlet is what makes a hash route usable with a keyboard.
    if (!firstPage) outlet.focus({ preventScroll: true });
    // Every page starts at the top, except the chart, which you come back to mid-scroll.
    const restore = route.name === 'chart' && lastRoute !== null ? chartScroll : 0;
    scrollTo({ top: restore, behavior: 'instant' as ScrollBehavior });
    // A 200ms fade between pages (the first page appears as it is).
    if (lastRoute !== null && !prefersReducedMotion()) {
      outlet.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' });
    }
    lastRoute = route.name;
  }

  // A reload starts at the top too. Left on "auto", the browser puts the old scroll position
  // back after the page is built, on top of the scrollTo in render().
  if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
  startRouter(render);

  // Fetch the lesson code once the first page is up and the browser is idle, so opening a
  // lesson later does not wait on it.
  const idle = (globalThis as { requestIdleCallback?: (cb: () => void) => void }).requestIdleCallback
    ?? ((cb: () => void) => setTimeout(cb, 1500));
  idle(() => void import('./club/lesson').catch(() => undefined));
  // A kid in a class: send any passes made while offline, and notice if they were removed.
  idle(() => { void refreshMembership().then(() => syncPasses()).catch(() => undefined); });
}

function plainPage(title: string, text: string, action: HTMLElement): HTMLElement {
  return el('div', { class: 'plain' }, el('h1', { text: title }), el('p', { text }), el('p', {}, action));
}

function titleFor(route: Route): string {
  const base = 'Nebula Academy';
  switch (route.name) {
    case 'club': return `${stopFor(route.param ?? '')?.title ?? 'Lesson'} · ${base}`;
    case 'drive': return `Drive your code · ${base}`;
    case 'play': return `The arena · ${base}`;
    case 'run': return `The robot run · ${base}`;
    case 'match': return `A scored run · ${base}`;
    case 'chart': return `Go deeper · ${base}`;
    case 'lesson': {
      const lesson = pathway.tiers.flatMap((t) => t.lessons).find((l) => l.id === route.param);
      return `${lesson?.title ?? 'Lesson'} · ${base}`;
    }
    case 'mentor': return `Mentor guides · ${base}`;
    case 'jobs': return `Team jobs · ${base}`;
    case 'join': return `Join a robot team · ${base}`;
    case 'teams': return `For other teams · ${base}`;
    case 'workshop': return `Workshop kit · ${base}`;
    case 'booth': return `Program a robot · ${base}`;
    case 'about': return `About · ${base}`;
    case 'sample': return `Sample · ${base}`;
    case 'privacy': return `Privacy · ${base}`;
    case 'glossary': return `Glossary · ${base}`;
    case 'notfound': return `Page not found · ${base}`;
    case 'progress': return `Your progress · ${base}`;
    case 'class': return `Class ${route.param ?? ''} · ${base}`;
    default: return `${base}: learn the code that runs our robot`;
  }
}
