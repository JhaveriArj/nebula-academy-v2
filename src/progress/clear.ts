import { clearArena } from './arenaStore';
import { forgetProgress } from './store';

/* "Clear everything" on the Progress page, and the promise about it on the Privacy page. */

/** Every name this site has ever saved under starts with one of these. Other sites on the same
    github.io address keep theirs. */
const OURS = /^nebula[.-]/;

/** Older versions had class codes, and left these keys in the browser. Nothing reads them any more. */
export function dropOldKeys(): void {
  try { for (const key of ['nebula-class-v1', 'nebula-mentor-classes-v1']) localStorage.removeItem(key); } catch { /* A browser that blocks storage has none to clear. */ }
}

/** Removes all the site saved in this browser. True when nothing of ours is left. */
export async function clearEverything(): Promise<boolean> {
  forgetProgress();
  clearArena();
  let clean = true;
  try {
    for (const key of Object.keys(localStorage)) if (OURS.test(key)) localStorage.removeItem(key);
  } catch { clean = false; }
  try {
    // The booth page's copy of the site (public/sw.js), and the helper that keeps it.
    if ('caches' in globalThis) for (const name of await caches.keys()) if (OURS.test(name)) await caches.delete(name);
    if ('serviceWorker' in navigator) for (const helper of await navigator.serviceWorker.getRegistrations()) if (helper.scope === new URL(import.meta.env.BASE_URL, location.href).href) await helper.unregister();
  } catch { clean = false; }
  return clean;
}
