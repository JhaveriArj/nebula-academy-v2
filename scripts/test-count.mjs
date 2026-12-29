#!/usr/bin/env node
/* Finishes lessons in real Chromes with the real counter program running on this computer, and checks that every total
   is exactly right: refresh, two finishes at once, no connection, the switch, a counter that is down, and what is
   refused. Run `npm install` in counter/ once, then `npm run test:count`. No account is needed, and nothing leaves
   this computer. SHOTS=folder keeps pictures. */
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import puppeteer from 'puppeteer-core';
import { build, createServer, preview } from 'vite';
import { hands } from './lib/hands.mjs';
import { chrome } from './lib/site.mjs';

const wait = (ms) => new Promise((r) => setTimeout(r, ms)), port = 20_000 + Math.floor(Math.random() * 9000), counter = `http://localhost:${port}`;
const vite = await createServer({ server: { middlewareMode: true, ws: false }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true } });
const { readAnswers } = await vite.ssrLoadModule('/tests/helpers/answers.ts');
const lesson = (dir) => { const l = JSON.parse(readFileSync(`content/learn/${dir}/lesson.json`, 'utf8')); return { ...l, answers: readAnswers(dir, { change: l.change.code, build: l.build.code }) }; };
const L = Object.fromEntries(['01-make-it-move', '02-read-it-like-a-story', '03-when-it-breaks', '04-turn-and-stop', '05-name-your-numbers'].map((d) => [Number(d.slice(0, 2)), lesson(d)]));
await vite.close();
process.env.VITE_COUNT = counter;
const outDir = mkdtempSync(join(tmpdir(), 'nebula-count-'));
await build({ logLevel: 'error', build: { outDir, emptyOutDir: true } });
const web = await preview({ logLevel: 'error', build: { outDir }, preview: { port: port + 10_000, strictPort: true } }), site = web.resolvedUrls.local[0], { origin } = new URL(site);
const KEY = `test-${crypto.randomUUID()}`; // For this run only.
let server;
async function up() {
  server = spawn('npx', ['wrangler', 'dev', '--local', '--port', String(port), '--inspector-port', String(port + 20_000), '--persist-to', join(outDir, 'counter'), '--var', `SITE:${origin}`, '--var', `NUMBERS_KEY:${KEY}`], { cwd: 'counter', stdio: ['ignore', 'pipe', 'pipe'], detached: true });
  let log = '';
  await new Promise((ok, no) => { const hear = (d) => { log += d; if (/Ready on/.test(log)) ok(); }; server.stdout.on('data', hear); server.stderr.on('data', hear); server.on('exit', () => no(new Error(log))); setTimeout(() => no(new Error(`The counter did not start.\n${log}`)), 40_000).unref(); });
}
const down = async () => { const gone = new Promise((ok) => server.on('exit', ok)); try { process.kill(-server.pid, 'SIGINT'); await Promise.race([gone, wait(8000)]); } catch { /* It has stopped. */ } };

const problems = [], expected = {}, browsers = [];
const check = (name, ok, more = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${ok ? '' : ` ${more}`}`); if (!ok) problems.push(name); };
const plus = (what, n = 1) => { expected[what] = (expected[what] ?? 0) + n; };
const auth = (key) => ({ headers: { Authorization: `Basic ${btoa(`me:${key}`)}` } });
async function totals() {
  const text = await (await fetch(`${counter}/numbers.csv`, auth(KEY))).text(), all = {};
  for (const row of text.trim().split('\r\n').slice(1)) { const c = row.split(','); const what = `${c[2]} ${c[3]} ${c[6] ? `${c[5]} ${c[6]}` : c[5].replace('lessons ', '')}`; all[what] = (all[what] ?? 0) + Number(c[7]); }
  return all;
}
async function exact(name) {
  const same = () => JSON.stringify(Object.entries(expected).sort()) === JSON.stringify(Object.entries(now).sort());
  let now = {};
  for (let i = 0; i < 20; i++) { now = await totals(); if (same()) break; await wait(150); }
  await wait(600); now = await totals(); // Long enough for one too many to show up.
  check(name, same(), `\n     wanted ${JSON.stringify(expected)}\n     got    ${JSON.stringify(now)}`);
}
/** A browser as people have it. Chrome run by a program says so, and then the site counts nothing. */
async function open(name, { robot = false, gpc = false } = {}) {
  const browser = await puppeteer.launch({ executablePath: chrome, headless: true, args: ['--mute-audio', '--use-angle=metal', ...(robot ? [] : ['--disable-blink-features=AutomationControlled'])] });
  browsers.push(browser);
  const page = (await browser.pages())[0], out = [], errors = [];
  await page.setViewport({ width: 1366, height: 768 });
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('request', (r) => { if (/^https?:/.test(r.url()) && !r.url().startsWith(origin)) out.push({ url: r.url(), method: r.method(), body: r.postData() ?? '', headers: r.headers() }); });
  await page.evaluateOnNewDocument((gpc) => { if (gpc) Object.defineProperty(Navigator.prototype, 'globalPrivacyControl', { get: () => true }); }, gpc);
  await page.goto(`${site}#/privacy`);
  await page.evaluate(() => localStorage.setItem('nebula.progress.v2', JSON.stringify({ version: 2, still: true })));
  await page.reload();
  const b = { name, page, out, errors, h: hands(page), go: async (n) => { await page.evaluate((id) => { location.hash = `#/learn/${id}`; }, L[n].id); await page.waitForFunction((n) => document.querySelector('.lesson-number')?.textContent === String(n), { timeout: 15_000 }, n); await wait(200); } };
  return b;
}
const right = (n, part) => L[n].answers.find((a) => a.part === part && a.kind === 'right').source;
/** Everything up to the last Run. */
async function almost(b, n) {
  await b.go(n);
  await b.h.run(); await b.h.press('Next', '.task');
  await b.h.option(L[n].guess.options.find((o) => o.correct).text); await b.h.press('Lock in'); await b.h.result(); await b.h.press('Next: change it');
  await b.h.write(right(n, 'change')); await b.h.run(); await b.h.press('Next: write it yourself');
  await b.h.write(right(n, 'build'));
}
const finish = async (b) => { const said = await b.h.run(); if (!said.includes('It works!')) throw new Error(`${b.name}: ${said}`); await b.h.press('Finish the lesson'); };
const record = (b) => b.page.evaluate(() => JSON.parse(localStorage.getItem('nebula.count.v1') ?? '{}'));
const send = (line, more = {}) => fetch(`${counter}/v1/count`, { method: 'POST', body: line, headers: { Origin: origin, ...more } }).then((r) => r.status);

try {
  await up();
  const [a, b] = await Promise.all([open('first'), open('second')]);
  // Three lessons in two browsers. The last Run of lesson 1 is pressed in both at the same moment.
  await Promise.all([almost(a, 1), almost(b, 1)]);
  await Promise.all([finish(a), finish(b)]);
  plus('lesson 1 started', 2); plus('lesson 1 finished', 2);
  await exact('lesson 1 in two browsers, finished at the same moment');
  await Promise.all([a.page.reload(), b.page.reload()]);
  await wait(1200);
  await a.page.evaluate(() => [...document.querySelectorAll('.steps button')].at(-2).click()); await a.h.run();
  await exact('a refresh, and running a finished lesson again, add nothing');

  // Lesson 2: one alone, one with the answer. Lesson 4 ends part 1.
  await Promise.all([almost(a, 2), (async () => {
    await b.go(2); await b.h.press('Build', '.steps');
    for (let i = 0; i < 3; i++) await b.h.run();
    await b.h.press('Show me the answer'); await b.page.waitForSelector('.answer');
    await b.page.reload(); await b.page.waitForSelector('.runbar'); await wait(600); await b.h.press('Build', '.steps');
    await b.h.write(right(2, 'build'));
  })()]);
  await Promise.all([finish(a), finish(b)]);
  plus('lesson 2 started', 2); plus('lesson 2 finished'); plus('lesson 2 finished with the answer shown');
  await exact('finished alone and finished with the answer shown are counted apart');
  await Promise.all([almost(a, 4), almost(b, 4)]);
  await Promise.all([finish(a), finish(b)]);
  plus('lesson 4 started', 2); plus('lesson 4 finished', 2);
  await exact('three lessons in two browsers');

  // The three questions.
  const tap = async (p, text) => { const x = await p.page.waitForFunction((t) => [...document.querySelectorAll('.part-ask button')].find((e) => e.textContent === t && !e.disabled), { timeout: 5000 }, text); await x.evaluate((e) => e.scrollIntoView({ block: 'center' })); await x.click(); };
  if (process.env.SHOTS) { await a.page.$eval('.part-ask', (e) => e.scrollIntoView()); await a.page.screenshot({ path: join(process.env.SHOTS, 'questions.png') }); }
  await tap(a, 'Never'); await tap(a, 'With some help'); await tap(a, 'Just right'); await tap(a, 'Send');
  await tap(b, 'Too hard'); await tap(b, 'No thanks');
  plus('part 1 answers sent'); plus('part 1 Had you coded a robot before this course? Never'); plus('part 1 Could you do this part again without help? With some help'); plus('part 1 How was it? Just right');
  await exact('Send sends the taps, and No thanks sends nothing');
  await Promise.all([a, b].map(async (x) => { await x.page.reload(); await x.page.waitForSelector('.part-end'); await wait(300); check(`${x.name}: the questions do not come back`, !(await x.page.$('.part-ask'))); }));

  // No connection: the lesson works, and it is counted one time when the connection is back.
  await a.go(3); await a.page.setOfflineMode(true); await a.h.run();
  await exact('with no connection the lesson runs, and nothing is counted yet');
  await a.page.setOfflineMode(false); await wait(3200); plus('lesson 3 started');
  await exact('it is counted once when the connection is back');

  // The switch in settings.
  const flip = async (x) => { await x.page.click('[popovertarget=settings]'); await wait(200); await x.page.click('.setting-check'); if (process.env.SHOTS) await x.page.screenshot({ path: join(process.env.SHOTS, 'settings.png') }); await x.page.keyboard.press('Escape'); };
  await flip(b); const before = b.out.length; await b.go(3); await b.h.run(); await b.page.reload(); await wait(800);
  await exact("Don't count my lessons counts nothing"); check('and asks the counter for nothing', b.out.length === before);
  // Clearing everything keeps that one choice.
  await b.page.evaluate(() => { location.hash = '#/progress'; }); await b.h.press('Clear everything'); await b.h.press('Yes, clear everything'); await wait(1200);
  check('Clear everything keeps that choice and nothing else', await b.page.evaluate(() => JSON.stringify({ ...localStorage })) === JSON.stringify({ 'nebula.count.v1': '{"off":true}' }));

  // Browsers that ask not to be counted, browsers run by a program, and booth mode.
  const [c, d, e] = await Promise.all([open('GPC', { gpc: true }), open('robot', { robot: true }), open('booth')]);
  await e.page.evaluate(() => { location.hash = '#/booth'; }); await e.page.waitForSelector('.booth');
  await Promise.all([c, d, e].map(async (x) => { await x.go(1); await x.h.run(); }));
  await exact('Global Privacy Control, a browser run by a program and booth mode count nothing');
  check('and none of them asked the counter for anything', !c.out.length && !d.out.length && !e.out.length);

  // The counter is down: the lesson works, and there is one more try later.
  await down(); await a.go(5); const said = await a.h.run();
  check('with the counter down the lesson runs as normal', said.includes('What happened')); await wait(500);
  check('and it is kept for one more try', (await record(a)).lines['lesson 5 started'] === 'again', JSON.stringify(await record(a)));
  await up(); await exact('the totals are still there after the counter starts again');
  await a.page.evaluate(() => { const k = JSON.parse(localStorage.getItem('nebula.count.v1')); k.tried -= 6 * 60_000; localStorage.setItem('nebula.count.v1', JSON.stringify(k)); });
  await a.page.reload(); plus('lesson 5 started'); await exact('five minutes later it is counted, once');

  // What leaves the browser.
  const lines = [...a.out, ...b.out];
  check('only the counter was asked, for two things', lines.every((o) => o.url === `${counter}/v1/ready` && o.method === 'GET' && !o.body || o.url === `${counter}/v1/count` && o.method === 'POST'), JSON.stringify(lines.map((o) => o.url)));
  check('each message is one short line', lines.filter((o) => o.body).every((o) => /^(lesson \d+ (started|finished|finished with the answer shown)|part 1 coded=never again=some how=right)$/.test(o.body)), JSON.stringify(lines.map((o) => o.body)));
  check('no cookie and no page address go along', lines.every((o) => !o.headers.cookie && !o.headers.referer));
  check('no errors in the page', ![a, b, c, d, e].some((x) => x.errors.length), JSON.stringify([a, b].map((x) => x.errors)));

  // The counter by itself: many at once, too many, bad data, other sites, and the private page.
  const bad = await Promise.all(['lesson 99 started', 'hello', '', 'x'.repeat(5000), 'part 1 name=sam'].map((l) => send(l)));
  check('bad data is refused', bad.every((s) => s === 400), bad.join());
  const others = await Promise.all(['https://example.com', 'http://localhost:1', 'null', `${origin}.example.com`].map((o) => send('lesson 1 started', { Origin: o })));
  check('other sites are refused', others.every((s) => s === 403), others.join());
  check('Do Not Track and Global Privacy Control are respected there too', (await Promise.all([send('lesson 1 started', { DNT: '1' }), send('lesson 1 started', { 'Sec-GPC': '1' })])).every((s) => s === 204));
  await exact('and none of that changed a total');
  const get = (path, o) => fetch(counter + path, o), closed = await Promise.all([get('/numbers'), get('/numbers.csv'), get('/numbers', auth('wrong')), get('/numbers.csv', auth(''))]);
  check('My numbers is closed without the key', closed.every((r) => r.status === 401), closed.map((r) => r.status).join());
  const mine = await get('/numbers', auth(KEY)), html = await mine.text();
  check('and opens with it', mine.status === 200 && html.includes('1. Make it move</th><td>2</td><td>2</td><td>0</td><td>100%') && html.includes('<strong>6</strong> lessons finished') && !/student/i.test(html), html.slice(html.indexOf('<h1>'), html.indexOf('<h1>') + 300));
  if (process.env.SHOTS) { const p = await browsers[0].newPage(); await p.setViewport({ width: 1100, height: 900 }); await p.authenticate({ username: 'me', password: KEY }); await p.goto(`${counter}/numbers`); await p.screenshot({ path: join(process.env.SHOTS, 'numbers.png'), fullPage: true }); }
  let guesses = 0; for (; guesses < 14 && (await get('/numbers', auth(`guess ${guesses}`))).status === 401;) guesses++;
  check('guessing the key is slowed down', guesses <= 10, String(guesses));
  const many = await Promise.all(Array.from({ length: 60 }, () => send('lesson 24 finished'))); plus('lesson 24 finished', 60);
  check('sixty at the same moment are all taken', many.every((s) => s === 204), many.join()); await exact('and all sixty are counted');
  const more = await Promise.all(Array.from({ length: 50 }, () => send('lesson 24 finished'))); plus('lesson 24 finished', 30);
  check('one place can send a line 90 times an hour, and no more', more.filter((s) => s === 204).length === 30 && more.filter((s) => s === 429).length === 20, more.join());
} catch (e) { check('the test ran to the end', false, e.stack); } finally { await Promise.all(browsers.map((x) => x.close())); await down(); await web.close(); }
console.log(problems.length ? `test:count: ${problems.length} failed` : 'test:count ok');
process.exit(problems.length ? 1 : 0);
