import { lessonFor, movedTo } from '../learn/course';

/* A hash router, because GitHub Pages serves no rewrites and `#/learn/make-it-move` is the only
   thing that reliably deep-links. See docs/ARCHITECTURE.md. */

export interface Route {
  name: 'home' | 'match' | 'drive' | 'mentor' | 'about' | 'progress' | 'jobs' | 'join' | 'teams' | 'workshop' | 'booth' | 'privacy' | 'glossary' | 'can-do' | 'learn' | 'notfound';
  /** A lesson, or the name of a mentor sheet. */
  param: string | null;
}

/** The arena's own sections. Any other word after #/drive/ is a lesson. */
const ARENA_PLACES = ['play', 'showdown', 'practice', 'garage', 'lab'];

export function parseHash(hash: string): Route {
  const path = hash.replace(/^#\/?/, '').replace(/\/+$/, '');
  if (!path) return { name: 'home', param: null };
  const [head, tail] = path.split('/');
  // A link that a friend sent to one match. The code is not checked here, and nothing is sent anywhere until a button is pressed.
  if (head === 'drive' && /^join-[A-Za-z0-9]{6}$/.test(tail ?? '')) return { name: 'drive', param: tail! };
  switch (head) {
    // Addresses from before the one course. currentHash gives the new ones.
    case 'club':
    case 'lesson':
      return { name: 'learn', param: tail ? movedTo(tail) ?? tail : null };
    case 'chart':
      return { name: 'learn', param: null };
    case 'play':
    case 'drive':
      return tail === undefined ? { name: 'drive', param: null } : tail === 'scored-run' ? { name: 'match', param: null } : ARENA_PLACES.includes(tail) || lessonFor(tail) ? { name: 'drive', param: tail } : { name: 'notfound', param: null };
    case 'run':
      return { name: 'home', param: null };
    case 'match':
      return { name: 'match', param: null };
    case 'mentor':
      // The guides that used to be numbered 0 to 5 are gone; their addresses open the mentor page.
      if (tail !== undefined && !/^([0-5]|club|check|watch)$/.test(tail)) return { name: 'notfound', param: null };
      return { name: 'mentor', param: tail && !/^\d$/.test(tail) ? tail : null };
    case 'about':
    case 'jobs':
    case 'join':
    case 'teams':
    case 'workshop':
    case 'booth':
      return { name: head, param: null };
    case 'learn':
      return { name: 'learn', param: tail ?? null };
    case 'what-i-can-do':
      return { name: 'can-do', param: null };
    case 'privacy':
      return { name: 'privacy', param: null };
    case 'glossary':
      return { name: 'glossary', param: null };
    case 'progress':
      return { name: 'progress', param: null };
    default:
      return { name: 'notfound', param: null };
  }
}

/** The address a page goes by now, when this one is old. */
export function currentHash(hash: string): string | null {
  const head = hash.replace(/^#\/?/, '').split('/')[0]!;
  const route = parseHash(hash);
  if (['club', 'lesson', 'chart'].includes(head)) return route.param ? `#/learn/${route.param}` : '#/learn';
  if (head === 'run') return '#/';
  if (head === 'play') return '#/drive';
  if (head === 'match') return '#/drive/scored-run';
  if (/^#\/?mentor\/\d$/.test(hash)) return '#/mentor';
  return null;
}

type Handler = (route: Route) => void;

export function startRouter(handler: Handler): void {
  const go = () => {
    const now = currentHash(location.hash);
    if (now) history.replaceState(history.state, '', now);
    handler(parseHash(location.hash));
  };
  addEventListener('hashchange', go);
  go();
}

