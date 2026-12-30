#!/usr/bin/env node
/* global nebulaArena */
/* Opens every page and every arena menu in real Chrome, at five window sizes, with normal and larger text, and
   fails if words are cut off, stick out of their button, run into each other or go off the side of the page.
   Run `npm run build` first, then `npm run test:words`. Say which with words: `menus`, `pages`, `lessons`, or part of a name.
   SHOTS is a folder for a picture of each one. SITE tests a site that is already running. */
import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import puppeteer from 'puppeteer-core';
import { createServer } from 'vite';
import { chrome, pool, serve } from './lib/site.mjs';

if (!chrome) { console.error('test:words needs Chrome. Set CHROME to where it is.'); process.exit(1); }
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const only = process.argv.slice(2), shots = process.env.SHOTS;
if (shots) mkdirSync(shots, { recursive: true });
const SIZES = (process.env.SIZES ?? '1280x720 1366x768 1920x1080 2576x1312 390x844').split(' ').map((s) => s.split('x').map(Number));
const TEXT = [false, true];

/** Runs in the page. Says what is wrong with the words on it now. */
function look() {
  const bad = new Set(), rects = [], W = document.documentElement.clientWidth;
  const dialog = document.querySelector('dialog[open]'), root = dialog ?? document.body;
  const short = (t) => { const s = t.trim().replace(/\s+/g, ' '); return `"${s.length > 48 ? `${s.slice(0, 48)}...` : s}"`; };
  const hides = (v) => v === 'hidden' || v === 'clip', scrolls = (v) => v === 'auto' || v === 'scroll';
  const BUTTON = 'button, a.btn, [role=button], summary, .tab, .pick, label.toggle';
  // What stays put while the rest scrolls under it is a layer of its own.
  const stays = (e) => { for (let a = e; a && a !== root; a = a.parentElement) if (a.matches('dialog, [popover], .hud > *') || ['fixed', 'sticky'].includes(getComputedStyle(a).position)) return a; return root; };
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    if (!n.data.trim()) continue;
    const p = n.parentElement;
    if (!p || p.closest('script, style, noscript, option, svg, .cm-editor, .hud-tags, .skip-link') || !p.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
    // Words that are only for a screen reader.
    let quiet = false;
    for (let a = p; a && a !== root; a = a.parentElement) { const s = getComputedStyle(a); if (s.clipPath === 'inset(50%)' || s.clip === 'rect(0px, 0px, 0px, 0px)' || (a.offsetWidth <= 1 && hides(s.overflowX))) { quiet = true; break; } }
    if (quiet) continue;
    const range = document.createRange(); range.selectNodeContents(n);
    const lines = [...range.getClientRects()].filter((r) => r.width > 1 && r.height > 1);
    if (!lines.length) continue;
    const what = short(n.data), b = p.closest(BUTTON), layer = stays(p);
    let movesX = false;
    for (const r of lines) {
      let x = true, y = true;
      for (let a = p; a && a !== document.documentElement; a = a.parentElement) {
        const s = getComputedStyle(a), box = a.getBoundingClientRect();
        if (scrolls(s.overflowX) && a.scrollWidth > a.clientWidth + 1) { x = false; movesX = true; }
        if (scrolls(s.overflowY)) y = false;
        if (x && hides(s.overflowX) && s.display !== 'inline' && (r.right > box.right + 1.5 || r.left < box.left - 1.5)) bad.add(`${what} is cut off at the side`);
        // A line of text has room above and below its letters, and cutting only that is fine.
        if (y && hides(s.overflowY) && s.display !== 'inline' && (r.bottom > box.bottom + r.height * 0.2 || r.top < box.top - r.height * 0.2)) bad.add(`${what} is cut off at the top or bottom`);
        if (s.position === 'fixed') break;
      }
      if (b && getComputedStyle(b).display !== 'inline') { const box = b.getBoundingClientRect(); if (r.right > box.right + 1 || r.left < box.left - 1 || r.bottom > box.bottom + 2 || r.top < box.top - 2) bad.add(`${what} sticks out of its button`); }
      if (!movesX && (r.right > W + 1 || r.left < -1)) bad.add(`${what} goes off the side of the page`);
      rects.push({ r, p, what, layer, movesX });
    }
  }
  for (let i = 0; i < rects.length; i++) for (let j = i + 1; j < rects.length; j++) {
    const a = rects[i], c = rects[j];
    if (a.p === c.p || a.layer !== c.layer || a.movesX || c.movesX || a.p.contains(c.p) || c.p.contains(a.p)) continue;
    const wide = Math.min(a.r.right, c.r.right) - Math.max(a.r.left, c.r.left), high = Math.min(a.r.bottom, c.r.bottom) - Math.max(a.r.top, c.r.top);
    if (wide > 2 && high > Math.min(a.r.height, c.r.height) * 0.35) bad.add(`${a.what} is on top of ${c.what}`);
  }
  // The words in a closed list are drawn by the browser, so they are measured.
  const pen = document.createElement('canvas').getContext('2d');
  for (const s of root.querySelectorAll('select')) {
    if (!s.checkVisibility()) continue;
    const c = getComputedStyle(s); pen.font = `${c.fontWeight} ${c.fontSize} ${c.fontFamily}`;
    const text = s.selectedOptions[0]?.text ?? '', room = s.clientWidth - parseFloat(c.paddingLeft) - parseFloat(c.paddingRight) - 18;
    if (pen.measureText(text).width > room + 2) bad.add(`the list with ${short(text)} is too narrow for it`);
  }
  // A table or a line of code may move sideways. A whole screen or card may not.
  for (const a of document.querySelectorAll('dialog[open], .sheet, main, [popover]:popover-open')) if (a.checkVisibility() && a.scrollWidth > a.clientWidth + 1) bad.add(`${a.className || a.tagName.toLowerCase()} is ${a.scrollWidth - a.clientWidth} px wider than its room`);
  if (document.documentElement.scrollWidth > W + 1) bad.add(`the page is ${document.documentElement.scrollWidth - W} px wider than the window`);
  return [...bad];
}

const press = (t) => `press:${t}`;
/** The arena menus: the section, then what to press. */
const MENUS = [
  ['hub', 'hub'], ['play match', 'play', press('Set up a match')], ['play match, two people', 'play', press('Second player'), press('Two, same side')], ['play match, two against', 'play', press('Second player'), press('Two, against')],
  ['play event', 'play', press('Event')], ['play arcade', 'play', press('Arcade')], ['play arcade, how it works', 'play', press('Arcade'), press('How it works')],
  ['1v1 computer', 'play', press('Set up a match'), press('Computer')], ['1v1 computer arcade', 'play', press('Computer'), press('Arcade')],
  ['1v1 same', 'play', press('Same computer'), press('BIOBUZZ match')], ['1v1 same arcade', 'play', press('Same computer'), press('Arcade'), press('How it works')], ['1v1 online', 'play', press('Online friend')],
  ['practice', 'practice'], ['auto path', 'practice', press('Auto path')], ['garage', 'garage'], ['code lab', 'lab'],
  ['settings picture', 'hub', press('Settings')], ['settings keyboard', 'hub', press('Settings'), press('Keyboard')], ['settings controller', 'hub', press('Settings'), press('Controller')],
  ['event, first match', 'play', 'event:0', press('Event')], ['event, rankings', 'play', 'event:3', press('Event')], ['event, picking', 'play', 'event:pick', press('Event')], ['event, playoffs', 'play', 'event:playoffs', press('Event')], ['event, over', 'play', 'event:done', press('Event')],
  ['match', 'play', press('Set up a match'), press('Start match'), 'wait'], ['match, split', 'play', press('Same computer'), press('BIOBUZZ match'), press('Start'), 'wait'], ['arcade, split', 'play', press('Same computer'), press('Arcade'), press('Start'), 'wait'], ['match paused', 'play', press('Set up a match'), press('Start match'), 'wait', 'pause'],
  ['match results', 'play', press('Set up a match'), press('Start match'), 'end'], ['1v1 results', 'play', press('Same computer'), press('BIOBUZZ match'), press('Start'), 'end'], ['arcade results', 'play', press('Same computer'), press('Arcade'), press('Start'), 'end'],
  ['drill', 'practice', press('Cycle time'), 'wait'], ['drill results', 'practice', press('FLOWER endgame'), 'end'], ['rush results', 'practice', press('TIP rush'), 'end'], ['auto results', 'practice', press('Auto path'), press('Run it'), 'end'],
];
const course = JSON.parse(readFileSync('content/learn/course.json', 'utf8')).lessons;
const PAGES = [['home', ''], ['course', '#/learn'], ...['scored-run'].map((x) => [x, `#/drive/${x}`]), ['mentor', '#/mentor'], ...['club', 'check', 'watch'].map((x) => [`mentor ${x}`, `#/mentor/${x}`]), ...['about', 'jobs', 'join', 'teams', 'workshop', 'booth', 'privacy', 'glossary', 'what-i-can-do', 'progress', 'no-such-page'].map((x) => [x, `#/${x}`])];
const STEPS = ['Try it', 'Guess', 'Change', 'Build', 'Done'];

// Events part of the way through, made by the site's own code.
const vite = await createServer({ server: { middlewareMode: true, ws: false }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true } });
const ev = await vite.ssrLoadModule('/src/sim/arena/event.ts');
await vite.close();
const EVENTS = {};
{
  const won = (who, n = 90) => { const side = (points) => ({ points, clean: points, tips: 5, auto: 25, rp: points > 60 ? 5 : 1 }); return { red: side(who === 'red' ? n : 30), blue: side(who === 'blue' ? n : 30) }; };
  let e = ev.newEvent(7);
  for (let i = 0; e.stage === 'quals'; i++) { EVENTS[i] = e; e = ev.finishMatch(e, won(ev.lineUp(e).who)); }
  EVENTS.pick = e;
  const first = ev.picking(e, null), all = ev.picking(e, first.captain === ev.YOU ? first.free[0] : null);
  e = ev.startPlayoffs(e, all.alliances); EVENTS.playoffs = e;
  for (let i = 0; e.stage === 'playoffs' && i < 20; i++) e = ev.finishKnockout(e, won(ev.lineUp(e).who));
  EVENTS.done = e;
}

const site = process.env.SITE ? { url: process.env.SITE, close() {} } : await serve('dist');
const problems = new Set(), found = new Map();
let looked = 0;
const args = ['--mute-audio', ...(process.platform === 'darwin' ? ['--use-angle=metal'] : ['--no-sandbox', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])];
const wanted = (kind, name) => !only.length || only.some((o) => o === kind || name.includes(o));

/** Each worker has a browser to itself: Chrome gives a tab that is behind another one almost no time to draw. */
async function tab() {
  const browser = await puppeteer.launch({ executablePath: chrome, headless: true, args, protocolTimeout: 120_000 }), [page] = await browser.pages();
  page.on('pageerror', (e) => problems.add(`error: ${e.message}`));
  await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
  return [page, () => browser.close()];
}
async function sizes(page, name) {
  for (const big of TEXT) for (const [width, height] of SIZES) {
    await page.setViewport({ width, height });
    await page.evaluate((on) => document.documentElement.setAttribute('data-bigtype', on ? 'on' : 'off'), big);
    await wait(130);
    const at = `${width}x${height}${big ? ', larger text' : ''}`;
    for (const b of await page.evaluate(look)) { const key = `${name}: ${b}`; found.set(key, [...(found.get(key) ?? []), at]); }
    looked++;
    if (shots) await page.screenshot({ path: join(shots, `${name.replace(/[^\w]+/g, '-')}-${width}${big ? '-big' : ''}.jpg`), type: 'jpeg', quality: 70 });
  }
}
async function step(page, what, name) {
  if (what.startsWith('press:')) {
    const ok = await page.evaluate((t) => { const b = [...(document.querySelector('dialog[open]') ?? document).querySelectorAll('button, summary')].find((o) => !o.disabled && o.checkVisibility() && o.textContent.trim().startsWith(t)); if (b?.tagName === 'SUMMARY') b.parentElement.open = true; else b?.click(); return !!b; }, what.slice(6));
    if (!ok) problems.add(`${name}: there is no "${what.slice(6)}" to press`);
  } else if (what === 'end') {
    // A drill waits for the first push of the controls.
    await wait(3500); await page.keyboard.down('w'); await wait(400); await page.keyboard.up('w');
    await page.evaluate(() => { const { round } = nebulaArena.game; round.clock = 9999; });
  }
  else if (what === 'pause') await page.keyboard.press('Escape');
  else if (what.startsWith('event:')) { await page.evaluate((e) => { const k = 'nebula.arena.v1'; localStorage.setItem(k, JSON.stringify({ ...JSON.parse(localStorage.getItem(k) ?? '{}'), event: e })); }, EVENTS[what.slice(6)]); await page.reload({ waitUntil: 'load' }); await page.waitForSelector('.arena.is-ready', { timeout: 60_000 }); }
  await wait(what === 'wait' ? 5000 : what === 'end' ? 9500 : 500);
}

const jobs = [], shared = (all, n) => Array.from({ length: Math.min(n, all.length) }, (_, k) => all.filter((_x, i) => i % n === k));
for (const some of shared(PAGES.filter(([name]) => wanted('pages', name)), 2)) jobs.push(async () => {
  const [page, close] = await tab();
  for (const [name, hash] of some) { await page.goto('about:blank'); await page.goto(site.url + hash, { waitUntil: 'networkidle0', timeout: 60_000 }); await wait(400); await sizes(page, name); }
  await close();
});
for (const some of shared(course.filter((l) => wanted('lessons', `lesson ${l.n} `)), 8)) jobs.push(async () => {
  const [page, close] = await tab();
  for (const l of some) {
    await page.goto('about:blank'); await page.goto(`${site.url}#/learn/${l.id}`, { waitUntil: 'networkidle0', timeout: 60_000 }); await wait(300);
    for (const s of STEPS) { await page.evaluate((t) => [...document.querySelectorAll('.steps button')].find((b) => b.textContent.startsWith(t)).click(), s); await wait(400); await sizes(page, `lesson ${l.n} ${s}`); }
  }
  await close();
});
const menus = MENUS.filter(([name]) => wanted('menus', `arena ${name}`));
for (const some of shared(menus, 6)) jobs.push(async () => {
  const [page, close] = await tab();
  await page.evaluateOnNewDocument(() => { if (!sessionStorage.x) { sessionStorage.x = 1; localStorage.setItem('nebula.arena.v1', JSON.stringify({ met: true, picture: 'light', muted: true, duel: { who: 'same', kind: 'arcade', best: 3 } })); } });
  await page.goto(`${site.url}?watch#/drive`, { waitUntil: 'load' }); await page.waitForSelector('.arena.is-ready', { timeout: 60_000 });
  for (const [name, to, ...steps] of some) {
    await page.setViewport({ width: 1366, height: 768 });
    await page.evaluate((t) => { document.querySelector('dialog[open]')?.close(); nebulaArena.ctx.go('hub'); if (t !== 'hub') nebulaArena.ctx.go(t); }, to); await wait(400);
    if (to === 'play') await step(page, press('Set up a match'), name);
    for (const s of steps) await step(page, s, name);
    await sizes(page, `arena ${name}`);
  }
  await close();
});
await pool(jobs, 4);
site.close();
for (const [what, at] of found) problems.add(`${what} (${at.length === SIZES.length * 2 ? 'every size' : at.join('; ')})`);
console.log(`test:words: ${looked} looks.`);
if (problems.size) { console.error(`test:words found ${problems.size} problems:\n${[...problems].sort().map((p) => `  ${p}`).join('\n')}`); process.exit(1); }
process.exit(0);
