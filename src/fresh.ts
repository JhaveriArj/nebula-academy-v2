/* Keeps an open page working after the site is updated. The files behind a page have names that change
   with every version, so a tab that was open during an update can ask for a file that is gone. Then the
   page saves its place, loads the new version once, and carries on where it was. */

/** Where somebody was in a lesson. It rides along in the tab's own history entry, so it works even when storage is blocked. */
export interface Place { id: string; step: number; part: string | null; code: string | null; guess?: string; misses?: number; run: boolean }
interface Kept { tried?: string; place?: Place }

const PROBE_MS = 3000;
const kept = (): Kept => { const s = (history.state ?? {}) as { nebula?: Kept }; return s.nebula ?? {}; };
const keep = (now: Kept) => history.replaceState({ ...(history.state as object | null), nebula: now }, '');

/** The version this tab has already reloaded for. It never reloads for the same one twice. */
let tried = typeof history === 'undefined' ? undefined : kept().tried;
let where: (() => Place) | null = null;

/** A page says how to describe the learner's place, and calls what it gets back when it closes. */
export function remember(tell: () => Place): () => void { where = tell; return () => { if (where === tell) where = null; }; }

/** The place saved by the last reload, once, if it is this page's. */
export function takePlace(mine: (id: string) => boolean): Place | null {
  const { place } = kept();
  if (!place) return null;
  keep(tried === undefined ? {} : { tried });
  return mine(place.id) ? place : null;
}

const entry = (html: string): string | null => {
  const src = new DOMParser().parseFromString(html, 'text/html').querySelector('script[type="module"][src]')?.getAttribute('src');
  return src ? new URL(src, document.baseURI).href : null;
};

/** What the site is running now. `null` when nobody answered. */
async function live(): Promise<string | null> {
  try {
    const reply = await fetch(location.pathname, { cache: 'no-store', signal: AbortSignal.timeout(PROBE_MS) });
    return reply.ok ? entry(await reply.text()) : null;
  } catch { return null; }
}

/** True when a new version is on its way in, so the caller has nothing more to do. */
export async function goFresh(): Promise<boolean> {
  const now = await live(), mine = document.querySelector<HTMLScriptElement>('script[type="module"][src]')?.src;
  if (!now || !mine || now === mine || now === tried) return false;
  tried = now;
  const place = where?.() ?? null;
  keep({ tried: now, ...(place ? { place } : {}) });
  location.reload();
  return true;
}

/** Loads a part of the site. A file that does not arrive gets one more try, after a check for a new version. */
export async function bring<T>(load: () => Promise<T>): Promise<T> {
  try { return await load(); } catch {
    if (await goFresh()) return new Promise<T>(() => undefined);
    await new Promise((done) => setTimeout(done, 700));
    return load();
  }
}

/** For "Try again": some browsers remember a file that failed, and only a reload makes them ask again. */
export async function tryAgain(otherwise: () => void): Promise<void> {
  if (await goFresh()) return;
  if (await live()) location.reload(); else otherwise();
}
