/* Keeps a copy of the site for events with bad Wi-Fi. Only the booth page turns this on. With a
   connection the site always comes from the network, so nobody is stuck on an old version. */
const CACHE = 'nebula-offline';
const scope = self.registration.scope;
const HOME = new URL('index.html', scope).href;

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('message', (e) => { if (e.data === 'save') e.waitUntil(save(e.source)); });

async function save(page) {
  try {
    const list = await (await fetch(new URL('offline.json', scope), { cache: 'no-store' })).json();
    const files = list.map((f) => new URL(f, scope).href);
    const cache = await caches.open(CACHE);
    const have = new Set((await cache.keys()).map((r) => r.url));
    // Names in assets/ change with their contents, so one we have is still right.
    const wanted = files.filter((f) => f !== HOME && !(f.includes('/assets/') && have.has(f)));
    for (let i = 0; i < wanted.length; i += 8) await cache.addAll(wanted.slice(i, i + 8).map((f) => new Request(f, { cache: 'no-cache' })));
    // Asked for by the folder's address. Vercel redirects index.html there, and a browser will not open
    // a saved page that came through a redirect.
    const home = await fetch(scope, { cache: 'no-cache' });
    if (!home.ok || home.redirected) throw new Error('no page');
    await cache.put(HOME, home);
    // Old files go only once every new one has arrived.
    for (const url of have) if (!files.includes(url)) await cache.delete(url);
    page?.postMessage('saved');
  } catch {
    page?.postMessage((await caches.match(HOME)) ? 'saved' : 'not-saved');
  }
}

self.addEventListener('fetch', (e) => {
  const { request } = e;
  if (request.method !== 'GET' || !request.url.startsWith(scope)) return;
  e.respondWith(answer(request));
});

async function answer(request) {
  const key = request.mode === 'navigate' ? HOME : request.url.split('?')[0];
  const kept = await caches.match(key);
  if (kept && key.includes('/assets/')) return kept;
  if (!kept) return fetch(request);
  try {
    return await Promise.race([fetch(request), new Promise((_, no) => setTimeout(() => no(new Error('slow')), 3000))]);
  } catch {
    return kept;
  }
}
