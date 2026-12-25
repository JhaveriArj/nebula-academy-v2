import { el, mount } from './dom';
import { applyLook, createHeader } from './header';
import { siteFooter } from './footer';
import { classPage } from './pages/classPage';
import { refreshMembership, syncPasses } from '../classes/membership';
import { prefersReducedMotion } from './dom';
import { parseHash, startRouter, type Route } from './router';
import { homePage } from './pages/home';
import { mentorPage } from './pages/mentor';
import { docPage } from './pages/doc';
import { jobsPage } from './pages/jobs';
import { joinPage } from './pages/join';
import { glossaryPage } from './pages/glossary';
import { progressPage } from './pages/progress';
import { lessonFor } from '../learn/course';
import './learn/learn.css';
import { coursePage } from './learn/coursePage';

/* The shell. A header, one outlet, and a route handler. No framework, per
   docs/ARCHITECTURE.md: each page builds itself once. */

export function startApp(root: HTMLElement): void {
  applyLook();

  const outlet = el('main', { id: 'main', class: 'outlet', tabindex: '-1' });

  const header = createHeader(() => render(parseHash(location.hash)));

  mount(root, header.element, outlet, siteFooter());

  let renderTicket = 0;
  let lastRoute: Route['name'] | null = null;
  /** Where the list of lessons was scrolled to, so coming back to it lands in the same place. */
  let listScroll = 0;
  let onList = false;

  function render(route: Route): void {
    renderTicket++;
    // On the very first page, focus stays at the top of the document, so the first Tab reaches
    // the skip link and the header. Later routes move focus to the new page (WCAG 2.4.3).
    const firstPage = lastRoute === null;
    if (onList) listScroll = scrollY;
    const backToList = lastRoute === 'learn' && !onList;
    onList = route.name === 'learn' && route.param === null;
    // Let the page it replaces release timers, workers and the editor.
    outlet.firstElementChild?.dispatchEvent(new CustomEvent('nebula:leave', { bubbles: false }));

    document.title = titleFor(route);
    document.body.dataset.route = route.name === 'run' ? 'home' : route.name === 'learn' && route.param ? 'lesson' : route.name;
    switch (route.name) {
      case 'learn':
      case 'drive':
      case 'play':
      case 'run':
      case 'match': {
        if (route.name === 'learn' && !lessonFor(route.param ?? '')?.ready) {
          mount(outlet, route.param === null ? coursePage() : plainPage('There is no lesson at this address', 'All the lessons are on one page.', el('a', { class: 'btn btn-go', href: '#/learn', text: 'See the lessons' })));
          break;
        }
        const ticket = ++renderTicket;
        mount(outlet, el('p', { class: 'loading', role: 'status', text: route.name === 'learn' ? 'Opening the lesson' : route.name === 'play' ? 'Opening the arena' : route.name === 'run' ? 'Opening the robot run' : 'Opening the field' }));
        void (route.name === 'learn' ? import('./learn/lessonPage').then((m) => m.learnLessonPage(route.param!))
          : route.name === 'drive' ? import('./drive/drivePage').then((m) => m.drivePage())
          : route.name === 'run' ? import('./pages/run').then((m) => m.runPage())
          : route.name === 'play' ? import('./arena/page').then((m) => m.arenaPage())
          : import('./club/match').then((m) => m.matchPage())
        ).then((page) => {
          if (ticket !== renderTicket) { page.dispatchEvent(new CustomEvent('nebula:leave')); return; }
          mount(outlet, page);
          page.addEventListener('nebula:passed', () => { header.refresh(); void syncPasses(); });
          if (!firstPage) outlet.focus({ preventScroll: true });
        }).catch(() => {
          if (ticket !== renderTicket) return;
          mount(outlet, plainPage('This page did not load', 'The connection may have dropped for a moment. Your progress is safe in this browser.',
            el('button', { type: 'button', class: 'btn btn-go', text: 'Try again', onclick: () => render(parseHash(location.hash)) })));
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
        mount(outlet, mentorPage());
        break;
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
    // Every page starts at the top, except the list of lessons, which you come back to mid-scroll.
    const restore = onList && backToList ? listScroll : 0;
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
  idle(() => void import('./learn/lessonPage').catch(() => undefined));
  // A kid in a class: send any passes made while offline, and notice if they were removed.
  idle(() => { void refreshMembership().then(() => syncPasses()).catch(() => undefined); });
}

function plainPage(title: string, text: string, action: HTMLElement): HTMLElement {
  return el('div', { class: 'plain' }, el('h1', { text: title }), el('p', { text }), el('p', {}, action));
}

function titleFor(route: Route): string {
  const base = 'Nebula Academy';
  switch (route.name) {
    case 'drive': return `Drive your code · ${base}`;
    case 'play': return `The arena · ${base}`;
    case 'run': return `The robot run · ${base}`;
    case 'match': return `Watch a scored run · ${base}`;
    case 'mentor': return `For mentors · ${base}`;
    case 'jobs': return `Team jobs · ${base}`;
    case 'join': return `Join a robot team · ${base}`;
    case 'teams': return `For other teams · ${base}`;
    case 'workshop': return `Workshop kit · ${base}`;
    case 'booth': return `Program a robot · ${base}`;
    case 'about': return `About · ${base}`;
    case 'learn': return `${lessonFor(route.param ?? '')?.title ?? 'Learn'} · ${base}`;
    case 'privacy': return `Privacy · ${base}`;
    case 'glossary': return `Glossary · ${base}`;
    case 'notfound': return `Page not found · ${base}`;
    case 'progress': return `Your progress · ${base}`;
    case 'class': return `Class ${route.param ?? ''} · ${base}`;
    default: return `${base}: learn the code that runs our robot`;
  }
}
