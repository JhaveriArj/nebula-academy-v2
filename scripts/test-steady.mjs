#!/usr/bin/env node
/* Opens the built site in real Chrome and tries everything that could make Learn stop: an update while a
   lesson is open, Run pressed many times, a lost connection, a lost 3D picture, full storage, and more.
   Run `npm run build` first, then `npm run test:steady`. Add words to run only the tests that have them in their name. */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import puppeteer from 'puppeteer-core';
import { chrome, nextVersion, pool, serve } from './lib/site.mjs';

if (!chrome) { console.error('test:steady needs Chrome. Set CHROME to where it is.'); process.exit(1); }
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const temp = mkdtempSync(join(tmpdir(), 'nebula-steady-')), next = join(temp, 'next');
nextVersion('dist', next);
const browser = await puppeteer.launch({ executablePath: chrome, headless: true, args: ['--mute-audio', '--use-angle=metal', '--enable-gpu'] });

const LOOP = 'while (true) { }';
const said = (page) => page.$eval('.message', (o) => o.innerText).catch(() => '');
const press = async (page, text, within = 'main') => {
  const b = await page.waitForFunction((t, w) => [...document.querySelectorAll(`${w} button`)].find((x) => x.textContent === t && !x.disabled && x.offsetParent), { timeout: 8000 }, text, within);
  await b.evaluate((x) => x.scrollIntoView({ block: 'nearest' }));
  await b.click();
};
const step = (page, name) => page.evaluate((n) => [...document.querySelectorAll('.steps button')].find((b) => b.textContent.startsWith(n)).click(), name);
const code = (page) => page.evaluate(() => document.querySelector('.cm-content').cmTile?.view?.state.doc.toString() ?? document.querySelector('.cm-content').cmView?.view?.state.doc.toString());
/** Replaces the program by pasting, as a person would. */
async function paste(page, text) {
  await page.click('.cm-content .cm-line:last-child');
  await page.keyboard.down('Meta'); await page.keyboard.press('a'); await page.keyboard.up('Meta');
  await page.evaluate((t) => { const data = new DataTransfer(); data.setData('text/plain', t); document.querySelector('.cm-content').dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true })); }, text);
  await wait(60);
}
const change = async (page, f) => { const now = await code(page), then = f(now); if (then === now) throw new Error('the edit changed nothing'); await paste(page, then); if (await code(page) !== then) throw new Error('the paste did not arrive'); return then; };
/** Waits for a result, skipping the drive. */
async function result(page, ms = 9000) {
  const from = Date.now();
  await page.waitForFunction(() => { const skip = [...document.querySelectorAll('.to-end')].find((b) => !b.hidden && b.offsetParent); if (skip) skip.click(); return document.querySelector('.message .told, .task .told'); }, { timeout: ms, polling: 100 }).catch(() => { throw new Error(`no result after ${ms} ms`); });
  return Date.now() - from;
}
const has = (text, words) => { if (!text.includes(words)) throw new Error(`expected "${words}" in "${text.replace(/\s+/g, ' ').slice(0, 260)}"`); };
const BUILD = (c) => c.replace(/waitForStart\(\);[\s\S]*$/, 'waitForStart();\n        leftDrive.setPower(0.5);\n        rightDrive.setPower(0.5);\n        sleep(2000);\n        leftDrive.setPower(0);\n        rightDrive.setPower(0);\n    }\n}\n');

const tests = {
  async 'an update while a lesson is open: Run keeps the code, the step and the result'({ page, site }) {
    await step(page, 'Build');
    const mine = await change(page, (c) => BUILD(c).replace('0.5);', '0.5); // my own note'));
    let loads = 0;
    page.on('load', () => loads++);
    // A tab whose runner was put to sleep has to load it again.
    site.dir = site.home = next;
    await page.evaluate(() => { Worker.prototype.postMessage = function () { this.dispatchEvent(new Event('error')); }; });
    await press(page, 'Run');
    await wait(1200);
    await result(page);
    has(await said(page), 'It works!');
    if (loads !== 1) throw new Error(`the page loaded ${loads} times`);
    if (await code(page) !== mine) throw new Error('the code changed');
    has(await page.$eval('.steps [aria-current]', (b) => b.textContent), 'Build');
    if (site.log.at(-1) === undefined || !(await page.evaluate(() => document.querySelector('script[type=module]').src)).includes('z.js')) throw new Error('still the old version');
  },
  async 'an update, then another lesson: it opens by itself'({ page, site }) {
    let loads = 0;
    page.on('load', () => loads++);
    site.dir = site.home = next;
    await page.evaluate(() => { location.hash = '#/learn/name-your-numbers'; });
    await page.waitForFunction(() => /Name your numbers/i.test(document.querySelector('.lesson-title')?.textContent ?? ''), { timeout: 8000 });
    if (loads !== 1) throw new Error(`the page loaded ${loads} times`);
    await press(page, 'Run'); await result(page);
  },
  async 'an update that never arrives: no endless reloading, and Run still works'({ page, site }) {
    // The files are gone and the page keeps naming ones that do not exist here.
    let loads = 0;
    page.on('load', () => loads++);
    await page.evaluate(() => { Worker.prototype.postMessage = function () { this.dispatchEvent(new Event('error')); }; });
    site.drop = (f) => f?.includes('worker-');
    const real = await page.evaluate(() => document.querySelector('script[type=module]').src);
    await page.evaluate(() => { const old = fetch; globalThis.fetch = (u, o) => (o?.cache === 'no-store' ? Promise.resolve(new Response('<script type="module" src="/assets/never.js"></script>')) : old(u, o)); });
    await press(page, 'Run'); await wait(1500);
    for (let i = 0; i < 3; i++) { await press(page, 'Run'); await result(page); has(await said(page), 'What happened'); }
    if (loads > 1) throw new Error(`the page loaded ${loads} times`);
    if (!real) throw new Error('no script');
  },
  async 'the runner file is missing: the program runs on the page'({ page, site }) {
    site.drop = (f) => f?.includes('worker-');
    await page.setCacheEnabled(false); await page.reload(); await page.waitForSelector('.runbar');
    await press(page, 'Run'); const ms = await result(page);
    if (ms > 7000) throw new Error(`it took ${ms} ms`);
  },
  async 'Run pressed 25 times fast'({ page }) {
    await page.evaluate(() => { const b = [...document.querySelectorAll('.runbar button')].find((x) => x.textContent === 'Run'); for (let i = 0; i < 25; i++) setTimeout(() => b.click(), i * 40); });
    await wait(1100); await result(page); has(await said(page), 'What happened');
  },
  async 'leaving in the middle of a run, ten times'({ page }) {
    for (let i = 0; i < 10; i++) {
      await press(page, 'Run'); await wait(i * 30);
      await page.evaluate((n) => { location.hash = n % 2 ? '#/learn/make-it-move' : '#/learn/turn-and-stop'; }, i);
      await page.waitForFunction((n) => (document.querySelector('.lesson-title')?.textContent ?? '').includes(n % 2 ? 'Make it move' : 'Turn and stop'), { timeout: 8000 }, i);
      await page.waitForSelector('.runbar');
    }
    await press(page, 'Run'); await result(page);
  },
  async 'switching to another browser tab in the middle of a run'({ page, context }) {
    await press(page, 'Run'); await wait(500);
    const other = await context.newPage(); await other.bringToFront(); await wait(2500);
    await page.bringToFront(); await result(page);
  },
  async 'twenty trips between the Arena and Learn'({ page }) {
    for (let i = 0; i < 20; i++) {
      await page.evaluate(() => { location.hash = '#/drive'; });
      await page.waitForSelector('.arena', { timeout: 20_000 });
      await page.evaluate(() => { location.hash = '#/learn/make-it-move'; });
      await page.waitForSelector('.runbar', { timeout: 8000 });
    }
    await press(page, 'Run'); await result(page);
    await step(page, 'Build'); await change(page, BUILD); await press(page, 'Run'); await wait(300); await result(page); has(await said(page), 'It works!');
  },
  async 'losing the 3D picture in the middle of a run'({ page }) {
    await page.waitForSelector('canvas[data-live]', { timeout: 15_000 }); await wait(1500);
    await press(page, 'Run'); await wait(600);
    await page.evaluate(() => { const c = document.querySelector('canvas[data-live]'); c.getContext('webgl2').getExtension('WEBGL_lose_context').loseContext(); });
    await result(page);
    if (await page.$('canvas[data-live]')) throw new Error('the broken picture is still there');
    if (!(await page.$('.stage-view > *'))) throw new Error('there is no flat field');
    await press(page, 'Run'); await wait(200); await result(page);
  },
  async 'a 3D picture that breaks while drawing'({ page }) {
    await page.waitForSelector('canvas[data-live]', { timeout: 15_000 }); await wait(1500);
    await page.evaluate(() => { WebGL2RenderingContext.prototype.drawElements = () => { throw new Error('test: the graphics chip gave up'); }; WebGL2RenderingContext.prototype.clear = () => { throw new Error('test: the graphics chip gave up'); }; });
    await press(page, 'Run'); await result(page);
  },
  async 'the computer going to sleep in the middle of a run'({ page, context }) {
    const cdp = await page.createCDPSession();
    await press(page, 'Run'); await wait(400);
    await cdp.send('Page.setWebLifecycleState', { state: 'frozen' }); await wait(4000);
    await cdp.send('Page.setWebLifecycleState', { state: 'active' });
    
    // Chrome keeps a page it woke like this hidden until it is brought to the front, as opening the lid does.
    const other = await context.newPage(); await other.bringToFront(); await page.bringToFront();
    await result(page); await press(page, 'Run'); await wait(200); await result(page);
  },
  async 'no internet: Run works, and a new lesson says what to do'({ page }) {
    await page.setOfflineMode(true);
    await press(page, 'Run'); await result(page);
    await page.evaluate(() => { location.hash = '#/learn/take-this-away'; location.hash = '#/learn/drive-it-yourself'; });
    await page.waitForFunction(() => /did not load/.test(document.querySelector('main').innerText), { timeout: 8000 });
    await page.setOfflineMode(false); await press(page, 'Try again');
    await page.waitForFunction(() => /Drive it yourself/.test(document.querySelector('.lesson-title')?.textContent ?? ''), { timeout: 8000 });
    await press(page, 'Run'); await result(page, 16_000);
  },
  async 'very slow internet: a run still ends'({ page, site }) {
    site.slow = (f) => (f?.includes('worker-') ? 20_000 : 0);
    await page.setCacheEnabled(false); await page.reload(); await page.waitForSelector('.runbar');
    await press(page, 'Run'); const ms = await result(page, 9000);
    if (ms > 8500) throw new Error(`it took ${ms} ms`);
  },
  async 'full storage: the lesson says so and goes on'({ page }) {
    await page.evaluate(() => { let n = 0; try { for (;;) localStorage.setItem(`other-${n++}`, 'x'.repeat(200_000)); } catch { /* Full. */ } try { for (;;) localStorage.setItem(`more-${n++}`, 'x'.repeat(500)); } catch { /* Really full. */ } });
    await step(page, 'Build'); await change(page, (c) => `${BUILD(c)}// ${'long note '.repeat(400)}\n`);
    has(await page.$eval('.unsaved', (o) => (o.hidden ? '' : o.innerText)), 'not saving');
    await press(page, 'Run'); await result(page); has(await said(page), 'It works!');
  },
  async 'blocked storage: the lesson works in this tab'({ page }) {
    await page.evaluateOnNewDocument(() => { Object.defineProperty(globalThis, 'localStorage', { get() { throw new DOMException('blocked', 'SecurityError'); } }); });
    await page.reload(); await page.waitForSelector('.runbar');
    has(await page.$eval('.unsaved', (o) => (o.hidden ? '' : o.innerText)), 'not saving');
    await step(page, 'Build'); await change(page, BUILD); await press(page, 'Run'); await result(page); has(await said(page), 'It works!');
  },
  async 'odd saved progress: every shape still opens the lesson'({ page }) {
    const odd = ['{"version":2,"learn":', 'null', '7', '"text"', '[]', '{"version":2,"learn":{"steps":{"make-it-move":99},"drafts":{"make-it-move/build":7},"passed":[],"skipped":{"make-it-move":"x"}}}', '{"version":2,"learn":{"steps":{"make-it-move":3},"drafts":{"make-it-move/build":""}}}', '{"version":2,"lessons":null,"drafts":4,"club":"x","learn":[null]}'];
    for (const text of odd) {
      await page.evaluate((t) => localStorage.setItem('nebula.progress.v2', t), text);
      await page.reload(); await page.waitForSelector('.runbar', { timeout: 8000 });
      await press(page, 'Run'); await result(page);
    }
    await page.evaluate(() => localStorage.setItem('nebula.progress.v2', '{"version":2,"learn":')); await page.reload(); await page.waitForSelector('.runbar');
    if (await page.evaluate(() => localStorage.getItem('nebula.progress.unread')) !== '{"version":2,"learn":') throw new Error('a save that could not be read was not put aside');
  },
  async 'loops that never end'({ page }) {
    await step(page, 'Build');
    for (const loop of [LOOP, 'int n = 0; while (true) { n = n + 1; }', 'while (opModeIsActive()) { leftDrive.setPower(0.5); }', 'for (int i = 0; i < 10; i = i - 1) { sleep(1); }']) {
      await change(page, (c) => BUILD(c).replace('leftDrive.setPower(0.5);', loop));
      await press(page, 'Run'); await wait(150); const ms = await result(page);
      if (ms > 6000) throw new Error(`${loop} took ${ms} ms`);
      has(await said(page), 'Try this');
    }
  },
  async 'very long code'({ page }) {
    await step(page, 'Build');
    const long = await change(page, (c) => BUILD(c).replace('sleep(2000);', `sleep(2000);\n${'        telemetry.addData("a note", 1);\n'.repeat(3500)}`));
    await press(page, 'Run'); await wait(200); await result(page); has(await said(page), 'It works!');
    await page.reload(); await page.waitForSelector('.runbar'); await step(page, 'Build');
    if (await code(page) !== long) throw new Error('the long program was not kept');
  },
  async 'code stays exactly as typed, after a run, an error and a refresh'({ page }) {
    await step(page, 'Build');
    const odd = await change(page, (c) => BUILD(c).replace('sleep(2000);', 'sleep( 2000 )   // no semicolon,  two  spaces\n\n\n\t'));
    await press(page, 'Run'); await result(page); has(await said(page), 'semicolon');
    if (await code(page) !== odd) throw new Error('changed by the run');
    await page.reload(); await page.waitForSelector('.runbar');
    if (await code(page) !== odd) throw new Error('changed by the refresh');
  },
  async 'two tabs keep each other’s work'({ page, context, site }) {
    const two = await context.newPage(); await two.setViewport({ width: 1366, height: 768 });
    await two.goto(`${site.url}#/learn/turn-and-stop`); await two.waitForSelector('.runbar');
    await page.bringToFront(); await step(page, 'Build'); await change(page, (c) => `${c}// from tab one\n`);
    await two.bringToFront(); await step(two, 'Build'); await change(two, (c) => `${c}// from tab two\n`);
    await page.bringToFront(); await change(page, (c) => `${c}// again\n`);
    const kept = await page.evaluate(() => JSON.parse(localStorage.getItem('nebula.progress.v2')).learn.drafts);
    has(kept['make-it-move/build'], '// again'); has(kept['turn-and-stop/build'], 'from tab two');
  },
};

const wanted = process.argv.slice(2), problems = [];
const HEAVY = /3D|twenty/; // These need the graphics chip to themselves.
const jobs = Object.entries(tests).filter(([name]) => !wanted.length || wanted.some((w) => name.includes(w))).map(([name, test]) => ({ name, run: async () => {
  const site = await serve('dist'), context = await browser.createBrowserContext(), from = Date.now();
  const page = await context.newPage(), errors = [];
  page.on('pageerror', (e) => { if (!/^test:/.test(e.message)) errors.push(e.message); });
  try {
    await page.setViewport({ width: 1366, height: 768 });
    await page.goto(`${site.url}#/learn/make-it-move`);
    await page.waitForSelector('.runbar', { timeout: 15_000 });
    await wait(600);
    await test({ page, site, context });
    if (errors.length) throw new Error(`page error: ${errors[0]}`);
    console.log(`ok   ${name} (${((Date.now() - from) / 1000).toFixed(1)} s)`);
  } catch (e) {
    problems.push(name);
    console.log(`FAIL ${name}: ${e.message}`);
    if (process.env.SHOTS) await page.screenshot({ path: join(process.env.SHOTS, `${name.replace(/\W+/g, '-').slice(0, 40)}.png`) }).catch(() => undefined);
  }
  await context.close(); site.close();
} }));
// A hidden page does not play, and only one tab of a window is in front, so each test has its own window.
await pool(jobs.filter((j) => !HEAVY.test(j.name)).map((j) => j.run), 3);
await pool(jobs.filter((j) => HEAVY.test(j.name)).map((j) => j.run), 1);
await browser.close();
rmSync(temp, { recursive: true, force: true });
console.log(problems.length ? `\n${problems.length} of ${jobs.length} failed` : `\nAll ${jobs.length} passed`);
process.exit(problems.length ? 1 : 0);
