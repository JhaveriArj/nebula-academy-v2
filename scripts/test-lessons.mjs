#!/usr/bin/env node
/* Goes through the lessons in real Chrome with real clicks and typing: once with right answers, and once
   making the mistakes in tests/answers, asking for hints, and looking at the answer.
   Run `npm run build` first, then `npm run test:lessons`. Say which with words: `5 9`, `right`, `mistakes`, `phone`, `row`, `lab`.
   SITE tests a site that is already running, such as the live one. */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import puppeteer from 'puppeteer-core';
import { createServer } from 'vite';
import { chrome, pool, serve } from './lib/site.mjs';

if (!chrome) { console.error('test:lessons needs Chrome. Set CHROME to where it is.'); process.exit(1); }
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const vite = await createServer({ server: { middlewareMode: true, ws: false }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true } });
const { readAnswers } = await vite.ssrLoadModule('/tests/helpers/answers.ts');
const ROOT = 'content/learn/', dirs = readdirSync(ROOT).filter((d) => /^\d\d-/.test(d)).sort();
const lessons = dirs.map((dir) => { const lesson = JSON.parse(readFileSync(`${ROOT}${dir}/lesson.json`, 'utf8')); return { dir, n: Number(dir.slice(0, 2)), lesson, answers: readAnswers(dir, { change: lesson.change.code, build: lesson.build.code }) }; });
await vite.close();

const site = process.env.SITE ? { url: process.env.SITE, close() {} } : await serve('dist'), problems = [];
const browser = await puppeteer.launch({ executablePath: chrome, headless: true, args: ['--mute-audio', '--use-angle=metal'] });
const loose = (t) => t.split('\n').map((l) => l.trim()).filter(Boolean).join('\n');

function hands(page) {
  const code = () => page.evaluate(() => { const c = document.querySelector('.cm-content'); return (c.cmTile ?? c.cmView).view.state.doc.toString(); });
  const press = async (text, within = 'main') => {
    const b = await page.waitForFunction((t, w) => [...document.querySelectorAll(`${w} button, ${w} a.btn`)].find((x) => x.textContent.startsWith(t) && !x.disabled && x.offsetParent), { timeout: 9000 }, text, within).catch(() => { throw new Error(`there is no "${text}" to press`); });
    await b.evaluate((x) => x.scrollIntoView({ block: 'center' }));
    await b.click().catch(async (e) => { throw new Error(`"${text}" cannot be clicked: ${e.message}, ${await b.evaluate((x) => JSON.stringify([x.isConnected, x.getBoundingClientRect(), x.className]))}`); });
  };
  const said = () => page.$eval('main', (o) => (o.querySelector('.message') ?? o).innerText);
  const result = async () => {
    await page.waitForFunction(() => {
      const skip = [...document.querySelectorAll('.to-end')].find((b) => !b.hidden && b.offsetParent);
      if (skip) skip.click();
      return document.querySelector('.message .told:not([data-old]), .task > .told:not([data-old])') && !document.querySelector('.cheer');
    }, { timeout: 12_000, polling: 80 }).catch(() => { throw new Error('no result after 12 seconds'); });
    return said();
  };
  const run = async () => { await page.evaluate(() => document.querySelectorAll('.told').forEach((x) => { x.dataset.old = ''; })); await press('Run', '.runbar'); await wait(120); return result(); };
  /** Clicks in the code and types the part that is different, the way a person edits. */
  const write = async (want) => {
    const now = (await code()).split('\n'), then = want.split('\n');
    let a = 0, b = 0;
    while (a < now.length && a < then.length && now[a] === then[a]) a++;
    while (b < now.length - a && b < then.length - a && now.at(-1 - b) === then.at(-1 - b)) b++;
    if (a === now.length && a === then.length) return;
    const tab = await page.evaluateHandle(() => [...document.querySelectorAll('.tab')].find((x) => x.textContent === 'Code' && x.offsetParent));
    if (await tab.evaluate((x) => !!x)) await tab.click();
    const show = await page.evaluateHandle(() => [...document.querySelectorAll('.code-panel button')].find((x) => /Show set-up/.test(x.textContent) && x.offsetParent));
    if (await show.evaluate((x) => !!x)) await show.click();
    // A long file only draws the lines in view, so click one that is really there.
    await (await page.waitForSelector('.cm-editor')).evaluate((x) => x.scrollIntoView({ block: 'center' }));
    await wait(80);
    const line = await page.waitForFunction(() => [...document.querySelectorAll('.cm-content .cm-line')].find((x) => { const r = x.getBoundingClientRect(), y = r.y + r.height / 2; return r.height && x.contains(document.elementFromPoint(r.x + r.width / 2, y)); }), { timeout: 9000 });
    await line.click();
    // The click above is real. The mouse cannot drag over lines that wrap in the same way at every size, so the part to replace is marked for it.
    await page.evaluate((from, count, rest) => {
      const { view } = (document.querySelector('.cm-content').cmTile ?? document.querySelector('.cm-content').cmView), { doc } = view.state;
      const anchor = from < doc.lines ? doc.line(from + 1).from : doc.length, head = count === 0 ? anchor : rest ? doc.line(from + count + 1).from : doc.length;
      view.dispatch({ selection: { anchor, head }, scrollIntoView: true });
      view.focus();
    }, a, now.length - b - a, b > 0);
    if (now.length - b - a) await page.keyboard.press('Backspace');
    const typed = then.slice(a, then.length - b).map((l) => l.trim());
    await page.keyboard.type(typed.join('\n') + (b && typed.length ? '\n' : ''));
    if (loose(await code()) !== loose(want)) throw new Error('what was typed did not arrive');
  };
  return { page, code, press, said, result, run, write, option: async (right) => { const all = await page.$$('.task .option'); for (const o of all) if ((await o.evaluate((x) => x.textContent)) === right) { await o.click(); return; } throw new Error(`no option "${right}"`); } };
}
const need = (text, words, where) => { if (!text.replace(/\s+/g, ' ').includes(words.replace(/\s+/g, ' '))) throw new Error(`${where}: expected "${words}" in "${text.replace(/\s+/g, ' ').slice(0, 400)}"`); };
const pick = (l, part, kind, i) => { const all = l.answers.filter((a) => a.part === part && a.kind === kind); return all[i % all.length]; };

async function start(h, l, guess) {
  await h.run();
  await h.press('Next', '.task');
  await h.option(l.lesson.guess.options.filter((o) => !!o.correct === guess)[0].text);
  await h.press('Lock in');
  await h.result();
  await h.press('Next: change it');
}
const right = async (h, l, i = l.n) => {
  await start(h, l, true);
  for (const part of ['change', 'build']) {
    const a = pick(l, part, 'right', i);
    await h.write(a.source);
    const typed = await h.code();
    need(await h.run(), 'It works!', `${part}, ${a.name}`);
    if (await h.code() !== typed) throw new Error('the code changed');
    if (await h.page.$('.goal:not(.is-met)')) throw new Error(`${part}: a goal is not marked done`);
    await h.press(part === 'change' ? 'Next: write it yourself' : 'Finish the lesson');
  }
  const end = await h.page.$eval('main', (o) => o.innerText);
  if (!/You can now|You just learned/.test(end)) throw new Error(`the end: "${end.slice(0, 300)}"`);
};
const mistakes = async (h, l) => {
  await start(h, l, false);
  for (const part of ['change', 'build']) {
    for (let i = 0; i < 3; i++) {
      const a = pick(l, part, 'mistake', l.n + i * 3);
      await h.write(a.source);
      const typed = await h.code(), text = await h.run();
      if (a.says) need(text, a.says, `${part}, ${a.name}`);
      need(text, 'Try this', part);
      if (!(await h.page.$('.goal'))) throw new Error('no checklist');
      if (await h.code() !== typed) throw new Error('the code changed');
      await h.press('Hint', '.runbar');
    }
    if ((await h.page.$$('.hint')).length !== 3) throw new Error('there are not three hints');
    const own = await h.code();
    await h.press('Show me the answer'); await h.page.waitForSelector('.answer');
    await h.press('Put it in my code');
    need(await h.run(), 'It works!', `${part}, the answer`);
    await h.press('Start again', '.runbar'); await h.press('Skip', '.runbar').catch(() => undefined);
    await h.press(part === 'change' ? 'Change' : 'Build', '.steps');
    await h.write(own); // Their own mistake again, to see that it can be put right by hand.
    await h.write(pick(l, part, 'right', l.n + 1).source);
    need(await h.run(), 'It works!', `${part}, after the mistakes`);
    await h.press(part === 'change' ? 'Next: write it yourself' : 'Finish the lesson');
  }
};

const words = process.argv.slice(2), only = words.filter((w) => /^\d+$/.test(w)).map(Number), modes = words.filter((w) => !/^\d+$/.test(w));
const jobs = [];
const job = (name, size, still, id, go) => jobs.push(async () => {
  const context = await browser.createBrowserContext(), page = await context.newPage(), from = Date.now(), errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  try {
    await page.setViewport(size);
    await page.evaluateOnNewDocument((s) => { if (s && !localStorage.getItem('nebula.progress.v2')) localStorage.setItem('nebula.progress.v2', JSON.stringify({ version: 2, still: true })); }, still);
    await page.goto(`${site.url}#/learn/${id}`); await page.waitForSelector('.runbar', { timeout: 15_000 });
    await go(hands(page), page);
    if (errors.length) throw new Error(`page error: ${errors[0]}`);
    console.log(`ok   ${name} (${((Date.now() - from) / 1000).toFixed(0)} s)`);
  } catch (e) {
    problems.push(name); console.log(`FAIL ${name}: ${e.message}`);
    if (process.env.SHOTS) await page.screenshot({ path: join(process.env.SHOTS, `${name.replace(/\W+/g, '-')}.png`) }).catch(() => undefined);
  }
  await context.close();
});
const DESK = { width: 1366, height: 768 }, PHONE = { width: 390, height: 844, hasTouch: true, isMobile: true, deviceScaleFactor: 2 };
const wants = (m) => !modes.length || modes.includes(m);
for (const l of lessons.filter((x) => !only.length || only.includes(x.n))) {
  // The pictures instead of 3D, so that many lessons can run side by side. The row below and the phones use 3D.
  if (wants('right')) job(`lesson ${l.n}, right answers`, DESK, true, l.lesson.id, (h) => right(h, l));
  if (wants('mistakes')) job(`lesson ${l.n}, mistakes`, DESK, true, l.lesson.id, (h) => mistakes(h, l));
  if (wants('phone') && [1, 5, 9, 13, 24].includes(l.n)) { job(`lesson ${l.n} on a phone, right answers`, PHONE, false, l.lesson.id, (h) => right(h, l, l.n + 2)); job(`lesson ${l.n} on a phone, mistakes`, PHONE, false, l.lesson.id, (h) => mistakes(h, l)); }
}
if (wants('row') && !only.length) job('five lessons in a row without a refresh, with trips to the Arena', DESK, false, lessons[0].lesson.id, async (h, page) => {
  let loads = 0;
  page.on('load', () => loads++);
  for (const l of lessons.slice(0, 5)) {
    await page.waitForFunction((n) => document.querySelector('.lesson-number')?.textContent === String(n), { timeout: 9000 }, l.n);
    await right(h, l, 3);
    await page.evaluate(() => { location.hash = '#/drive'; }); await page.waitForSelector('.arena', { timeout: 20_000 }); await wait(700);
    await page.goBack(); await page.waitForSelector('.lesson-number', { timeout: 9000 });
    await h.press('Next: ');
  }
  const kept = await page.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('nebula.progress.v2')).learn.passed).length);
  if (kept !== 5) throw new Error(`${kept} lessons are saved`);
  if (loads) throw new Error('the page loaded again');
  await page.reload(); await page.goto(`${site.url}#/learn`); await page.waitForSelector('.course-row.is-passed');
  if ((await page.$$('.course-row.is-passed')).length !== 5) throw new Error('the list forgot a lesson');
});
if (wants('lab') && !only.length) job('Code Lab: three misses, the answer, my code back, and my own fix', DESK, true, lessons[0].lesson.id, async (h, page) => {
  await page.evaluate(() => { location.hash = '#/drive/lab'; });
  await page.waitForSelector('.arena .cm-content', { timeout: 20_000 });
  const click = async (text) => {
    const b = await page.waitForFunction((t) => [...document.querySelectorAll('.arena button')].find((x) => x.textContent.trim().startsWith(t) && !x.disabled && x.offsetParent), { timeout: 12_000 }, text).catch(() => { throw new Error(`there is no "${text}" to press`); });
    await b.evaluate((x) => x.scrollIntoView({ block: 'center' })); await b.click();
  };
  const says = (words) => page.waitForFunction((w) => document.querySelector('.arena').innerText.includes(w), { timeout: 12_000 }, words).catch(() => { throw new Error(`it never said "${words}"`); });
  await page.select(await page.evaluate(() => { const s = [...document.querySelectorAll('.arena select')].find((x) => [...x.options].some((o) => o.value === 'fix:0')); s.id ||= 'programs'; return `#${s.id}`; }), 'fix:0');
  await page.waitForFunction(() => document.querySelector('.cm-content').innerText.includes('left_stick_y * driveSpeed'));
  const mine = await h.code();
  for (let i = 0; i < 3; i++) { await click('Check my fix'); await wait(150); await says('Forward on a stick gives -1'); await click(i ? 'Next hint' : 'Hint'); }
  if (!(await page.$('.arena .goal.is-met')) || !(await page.$('.arena .goal:not(.is-met)'))) throw new Error('the checklist does not show done and not yet');
  const tall = await page.$eval('.lab .code', (x) => x.clientHeight);
  if (tall < 190) throw new Error(`the code is only ${tall} px high`);
  if (process.env.SHOTS) await page.screenshot({ path: join(process.env.SHOTS, 'code-lab.png') });
  await click('Show me the answer'); await says('This is one way to do it');
  if (await h.code() === mine) throw new Error('the answer did not arrive');
  await click('Get my code back');
  if (await h.code() !== mine) throw new Error('their own code did not come back');
  await h.write(mine.replace('gamepad1.left_stick_y * driveSpeed', 'gamepad1.left_stick_y * -driveSpeed'));
  await click('Check my fix'); await says('Fixed.');
});
if (!jobs.length) { console.error('No lesson matches those words.'); process.exit(1); }
await pool(jobs, Number(process.env.AT_ONCE ?? 4));
await browser.close(); site.close();
console.log(problems.length ? `\n${problems.length} of ${jobs.length} failed` : `\nAll ${jobs.length} passed`);
process.exit(problems.length ? 1 : 0);
