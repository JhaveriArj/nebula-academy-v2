#!/usr/bin/env node
/* Checks the promises on the Privacy page, in real Chrome, on the built site. Run `npm run build` first.

   It opens every page and fails if anything is asked of another address, a cookie appears, something
   unexpected is saved, the security policy blocks something the site needs, a box asks for personal
   details, or a link out would pass on this site's address. Then it shows this build to Chrome as if it were the live
   site, where the lesson counter is on, and allows that one address and one line of text. Then it checks the booth page with no
   connection, and that Clear everything leaves nothing.

   SITE tests a site that is already running, such as the live one. Without it, dist/ is served here
   with the headers from vercel.json. Set CHROME if Chrome is somewhere unusual. */
import { existsSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize } from 'node:path';
import puppeteer from 'puppeteer-core';

const chrome = process.env.CHROME ?? ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].find(existsSync);
if (!chrome) { console.error('test:privacy needs Chrome. Set CHROME to where it is.'); process.exit(1); }

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.txt': 'text/plain', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.avif': 'image/avif', '.woff2': 'font/woff2', '.glb': 'model/gltf-binary', '.wasm': 'application/wasm' };
let server = null;
async function serve() {
  const base = /src="(\/[^"]*?)assets\//.exec(readFileSync('dist/index.html', 'utf8'))[1];
  const headers = Object.fromEntries(JSON.parse(readFileSync('vercel.json', 'utf8')).headers[0].headers.map((h) => [h.key, h.value]));
  delete headers['Strict-Transport-Security']; // For https only.
  server = createServer((req, res) => {
    const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    // Vercel does this too (cleanUrls in vercel.json), and it matters to the booth's offline copy.
    if (path.endsWith('/index.html')) { res.writeHead(308, { ...headers, Location: path.slice(0, -10) }); res.end(); return; }
    const file = join('dist', normalize(path.startsWith(base) ? path.slice(base.length) || 'index.html' : '-'));
    if (!file.startsWith('dist') || !existsSync(file) || !extname(file)) { res.writeHead(404, headers); res.end(); return; }
    res.writeHead(200, { ...headers, 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream' });
    res.end(readFileSync(file));
  });
  await new Promise((ok) => server.listen(0, ok));
  return `http://localhost:${server.address().port}${base}`;
}
const site = process.env.SITE ?? await serve();
const origin = new URL(site).origin;
const lessons = JSON.parse(readFileSync('content/learn/course.json', 'utf8')).lessons.map((l) => l.id);
const PAGES = ['', '#/learn', ...lessons.map((id) => `#/learn/${id}`), '#/drive', '#/drive/play', '#/drive/join-ABC234', '#/drive/practice', '#/drive/garage', '#/drive/lab', '#/drive/scored-run', '#/mentor', '#/mentor/club', '#/mentor/check', '#/mentor/watch', '#/about', '#/jobs', '#/join', '#/teams', '#/workshop', '#/booth', '#/privacy', '#/glossary', '#/what-i-can-do', '#/progress', '#/class/ABC234', '#/no-such-page'];
const MAY_SAVE = ['nebula.progress.v2', 'nebula.arena.v1'];
const COUNTER = JSON.parse(readFileSync('src/count/server.json', 'utf8')).address, LIVE = 'https://www.nebula-academy.app/';
const MAY_ASK = ['range', 'checkbox', 'radio', 'file']; // Nothing you can type into.

const problems = new Set();
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const args = ['--mute-audio', ...(process.platform === 'darwin' ? ['--use-angle=metal'] : ['--no-sandbox', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])];
let requests = 0;

async function start() {
  const browser = await puppeteer.launch({ executablePath: chrome, headless: true, args, protocolTimeout: 120_000 });
  const page = (await browser.pages())[0];
  await page.setViewport({ width: 1366, height: 768 });
  let at = '';
  const asked = (url) => { requests++; if (/^https?:|^wss?:/.test(url) && new URL(url).origin !== origin) problems.add(`${at}: asked ${new URL(url).origin}`); };
  page.on('request', (r) => asked(r.url()));
  // Workers and the booth's helper ask for things on their own.
  browser.on('targetcreated', (t) => { void (async () => {
    if (!['service_worker', 'other', 'shared_worker', 'webworker'].includes(t.type())) return;
    const cdp = await t.createCDPSession(); cdp.on('Network.requestWillBeSent', (e) => asked(e.request.url)); await cdp.send('Network.enable');
  })().catch(() => undefined); });
  page.on('pageerror', (e) => problems.add(`${at}: error ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') problems.add(`${at}: ${m.text().slice(0, 200)}`); });
  await page.evaluateOnNewDocument(() => { globalThis.blocked = []; addEventListener('securitypolicyviolation', (e) => globalThis.blocked.push(`${e.violatedDirective} ${e.blockedURI}`)); });
  const open = async (hash) => {
    at = hash || 'home';
    await page.goto('about:blank');
    await page.goto(site + hash, { waitUntil: 'load', timeout: 60_000 });
    await page.waitForFunction(() => document.querySelector('#main')?.textContent.trim().length > 20 && !document.querySelector('#main .loading'), { timeout: 60_000 });
    await wait(500);
  };
  const look = async () => {
    const seen = await page.evaluate((ok) => ({
      saved: [...Object.keys(localStorage), ...Object.keys(sessionStorage).map((k) => `session ${k}`)],
      boxes: [...document.querySelectorAll('input, textarea, select, [contenteditable=true]')].filter((e) => !(e.matches('input') && ok.includes(e.type)) && !e.closest('.cm-editor') && e.tagName !== 'SELECT').map((e) => e.outerHTML.slice(0, 120)),
      links: [...document.querySelectorAll('a[href]')].filter((a) => /^https?:/.test(a.href) && a.origin !== location.origin && !(a.relList.contains('noreferrer') && a.relList.contains('noopener'))).map((a) => a.href),
      blocked: globalThis.blocked, quiet: document.querySelector('meta[name=referrer]')?.content,
    }), MAY_ASK);
    for (const k of seen.saved) if (!MAY_SAVE.includes(k)) problems.add(`${at}: saved ${k}`);
    for (const b of seen.boxes) problems.add(`${at}: a box to type in: ${b}`);
    for (const l of seen.links) problems.add(`${at}: a link that passes on the address: ${l}`);
    for (const b of seen.blocked) problems.add(`${at}: the security policy blocked ${b}`);
    if (seen.quiet !== 'no-referrer') problems.add(`${at}: no referrer policy`);
    const { cookies } = await (await page.createCDPSession()).send('Storage.getCookies');
    for (const c of cookies) problems.add(`${at}: a cookie, ${c.name}`);
  };
  return { browser, page, open, look };
}
const press = (page, text) => page.evaluate((t) => { const b = [...document.querySelectorAll('button')].find((x) => x.textContent.trim() === t && x.offsetParent); if (!b) throw new Error(`no button called ${t}`); b.click(); }, text);

let arena = 'The arena ran.';
/** The arena is up. GitHub's machines have no graphics chip, so there, and only there, the page that
    says so counts too. */
async function arenaUp(page) {
  const got = await page.waitForFunction((ci) => (document.querySelector('.arena.is-ready') ? 'ran' : ci && /cannot draw the arena/.test(document.querySelector('#main').textContent) ? 'no chip' : null), { timeout: 90_000 }, !!process.env.CI);
  if (await got.jsonValue() === 'no chip') arena = 'No graphics chip here, so the arena showed its message instead of running.';
  await wait(1000);
}

async function pages(list) {
  const { browser, page, open, look } = await start();
  try {
    for (const hash of list) {
      try {
        await open(hash);
        if (hash.startsWith('#/drive') && hash !== '#/drive/scored-run') await arenaUp(page);
        if (hash === '#/learn/make-it-move') { await press(page, 'Run'); await page.waitForSelector('.told', { timeout: 60_000 }); }
        await look();
      } catch (e) { problems.add(`${hash || 'home'}: ${e.message.split('\n')[0]}`); }
    }
  } finally { await browser.close(); }
}

/** The booth with no connection, then Clear everything on a browser that has all of it. */
async function clearing() {
  const { browser, page, open, look } = await start();
  try {
    await open('#/booth');
    const kept = () => page.evaluate(async () => { const c = await caches.open('nebula-offline'); return (await c.keys()).some((r) => r.url.endsWith('index.html')); });
    for (let i = 0; !(await kept()); i++) { if (i > 90) throw new Error('the booth never saved its copy'); await wait(1000); }
    await look();
    await page.setOfflineMode(true);
    const helper = await browser.targets().find((t) => t.type() === 'service_worker')?.createCDPSession();
    await helper?.send('Network.enable'); await helper?.send('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0 });
    const said = [...problems];
    await open('#/booth');
    if (!(await page.evaluate(() => document.querySelector('h1')?.textContent))) problems.add('booth: no page without a connection');
    // The browser reports each file it could not refresh. That is what having no connection looks like.
    for (const p of [...problems]) if (!said.includes(p) && /ERR_INTERNET_DISCONNECTED|ERR_FAILED/.test(p)) problems.delete(p);
    await page.setOfflineMode(false);
    await helper?.send('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });

    // One browser with everything any version has saved.
    await open('#/learn/make-it-move');
    await page.evaluate(() => { for (const k of ['nebula.progress.v1', 'nebula-class-v1', 'nebula-mentor-classes-v1']) localStorage.setItem(k, '{}'); });
    await open('#/drive');
    await arenaUp(page);
    await open('#/progress');
    await press(page, 'Clear everything');
    await press(page, 'Yes, clear everything');
    await wait(1500);
    const left = () => page.evaluate(async () => [...Object.keys(localStorage), ...Object.keys(sessionStorage), ...(await caches.keys()), ...(await navigator.serviceWorker.getRegistrations()).map((r) => r.scope), ...(await indexedDB.databases()).map((d) => d.name)]);
    for (const k of await left()) problems.add(`Clear everything left ${k}`);
    await open('');
    for (const k of await left()) problems.add(`After clearing, the home page saved ${k}`);
  } catch (e) { problems.add(`clearing: ${e.message.split('\n')[0]}`); } finally { await browser.close(); }
}

/** The live address, with this build behind it and the headers Vercel sends. Every request is caught here, so nothing
    goes out. Only the counter may be asked for anything, and only one known line may go to it. */
async function counted() {
  const browser = await puppeteer.launch({ executablePath: chrome, headless: true, args: [...args, '--disable-blink-features=AutomationControlled'], protocolTimeout: 120_000 }), said = (t) => problems.add(`the live site: ${t}`);
  try {
    const files = new Map(), local = async (path) => { if (!files.has(path)) files.set(path, await fetch(site + path)); const r = files.get(path); return { status: r.status, headers: Object.fromEntries(r.headers), body: r.kept ??= Buffer.from(await r.arrayBuffer()) }; };
    // This build may expect a folder in its addresses. The live one has none.
    const folder = new URL(site).pathname, at = (url) => { const { pathname } = new URL(url); return pathname.startsWith(folder) ? pathname.slice(folder.length) : pathname.slice(1); };
    const visit = async (gpc) => {
      const context = await browser.createBrowserContext(), page = await context.newPage(), out = [];
      await page.setViewport({ width: 1366, height: 768 });
      await page.setRequestInterception(true);
      page.on('request', (q) => { void (async () => {
        const url = q.url();
        if (/^(data|blob):/.test(url)) return q.continue();
        if (url.startsWith(LIVE)) { const { status, headers, body } = await local(at(url)); delete headers['content-length']; delete headers['transfer-encoding']; return q.respond({ status, headers, body }); }
        out.push(`${q.method()} ${url}${q.postData() ? ` "${q.postData()}"` : ''}`);
        if (q.headers().cookie || q.headers().referer) said('a cookie or page address went out');
        return q.respond({ status: 204, headers: { 'access-control-allow-origin': LIVE.slice(0, -1) } });
      })().catch((e) => said(e.message)); });
      await page.evaluateOnNewDocument((gpc) => { globalThis.blocked = []; addEventListener('securitypolicyviolation', (e) => globalThis.blocked.push(e.blockedURI)); if (gpc) Object.defineProperty(Navigator.prototype, 'globalPrivacyControl', { get: () => true }); }, gpc);
      await page.goto(LIVE); await wait(1500);
      if (out.length) said(`something was sent before a lesson was run: ${out}`);
      await page.goto(`${LIVE}#/learn/make-it-move`); await page.waitForSelector('.runbar', { timeout: 60_000 });
      await press(page, 'Run'); await page.waitForSelector('.told', { timeout: 60_000 }); await wait(1000);
      for (const b of await page.evaluate(() => globalThis.blocked)) said(`the security policy blocked ${b}`);
      for (const k of await page.evaluate(() => Object.keys(localStorage))) if (![...MAY_SAVE, 'nebula.count.v1'].includes(k)) said(`saved ${k}`);
      if ((await browser.cookies()).length) said('a cookie');
      // Any other address must be refused by the security policy itself.
      if (await page.evaluate(() => fetch('https://example.com/').then(() => true, () => false))) said('the security policy lets the page ask another address');
      await context.close();
      return out;
    };
    const want = COUNTER ? [`GET ${COUNTER}/v1/ready`, `POST ${COUNTER}/v1/count "lesson 1 started"`] : [], got = await visit(false), quiet = await visit(true);
    if (JSON.stringify(got) !== JSON.stringify(want)) said(`it sent ${JSON.stringify(got)}`);
    if (quiet.length) said(`with Global Privacy Control it sent ${quiet}`);
  } catch (e) { said(e.message.split('\n')[0]); } finally { await browser.close(); }
}

const half = Math.ceil(PAGES.length / 2);
if (process.env.CI) { await pages(PAGES); await clearing(); if (!process.env.SITE) await counted(); } else await Promise.all([pages(PAGES.slice(0, half)), pages(PAGES.slice(half)), clearing(), process.env.SITE ? null : counted()]);
server?.close();
if (problems.size) { console.error(`test:privacy found ${problems.size} problems:\n${[...problems].slice(0, 40).map((p) => `  ${p}`).join('\n')}`); process.exit(1); }
console.log(`test:privacy: ok. ${PAGES.length} pages, ${requests} requests, all to ${origin}. No cookies. Clear everything left nothing.${process.env.SITE ? "" : " As the live site, it asked only the lesson counter, for one line."} ${arena}`);
process.exit(0);
