#!/usr/bin/env node
/* global nebulaArena, nebulaView */
/* Opens the built site in real Chrome and fails if the page shakes, the field goes blank, playback is
   choppy, words on the screen cover the HIVE you are aiming at, or a page you have left is still held in memory. Run `npm run build` first, then `npm run test:browser`.

   It needs a true 2x window with scrollbars that take up space. Chrome's emulated screens round
   sizes differently and hide the scrollbars, and both of those hide the bugs this looks for.
   Set CHROME if Chrome is somewhere unusual, or SITE to test a server that is already running. */
import { existsSync } from 'node:fs';
import puppeteer from 'puppeteer-core';
import { preview } from 'vite';

const chrome = process.env.CHROME ?? ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].find(existsSync);
if (!chrome) { console.error('test:browser needs Chrome. Set CHROME to where it is.'); process.exit(1); }

const server = process.env.SITE ? null : await preview({ preview: { port: 4899, strictPort: false }, logLevel: 'error' });
const site = process.env.SITE ?? server.resolvedUrls.local[0];
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const REPORTED = [[2240, 1082], [1920, 969], [1536, 730], [1366, 768]];
const SWEEP = Array.from({ length: 33 }, (_, i) => [1024 + i * 48 + (i % 3), 720 + ((i * 37) % 380)]);
const problems = [];

/** Watches the page for a moment and reports whether its size changes while nobody touches it. */
const watchSize = (ms) => new Promise((done) => {
  const seen = new Set();
  let flips = 0;
  let last = '';
  const from = performance.now();
  const look = () => {
    const now = `${document.documentElement.clientWidth}x${document.documentElement.clientHeight}`;
    if (last && now !== last) flips++;
    last = now;
    seen.add(now);
    if (performance.now() - from < ms) requestAnimationFrame(look);
    else done({ flips, seen: [...seen] });
  };
  requestAnimationFrame(look);
});

async function run(name, hash, scale, visible = false) {
  const browser = await puppeteer.launch({
    executablePath: chrome, headless: !visible, defaultViewport: null, ignoreDefaultArgs: ['--hide-scrollbars'],
    args: ['--use-angle=metal', '--enable-gpu', '-AppleShowScrollBars', 'Always', ...(visible ? [] : [`--force-device-scale-factor=${scale}`])],
  });
  const fail = (what) => { problems.push(`${name} @${scale}x: ${what}`); };
  try {
    const [page] = await browser.pages();
    const judge = await browser.newPage(); // Reads screenshots, away from the site's own page.
    await page.bringToFront();
    const cdp = await page.createCDPSession();
    const { windowId } = await cdp.send('Browser.getWindowForTarget');
    page.on('pageerror', (e) => fail(`error: ${e.message}`));
    page.on('console', (m) => { if (m.type() === 'error') fail(`console: ${m.text()}`); });
    await page.evaluateOnNewDocument(() => {
      globalThis.loopErrors = 0;
      addEventListener('error', (e) => { if (/ResizeObserver loop/.test(e.message)) globalThis.loopErrors++; });
      // Counts the frames in which anything was drawn.
      globalThis.drawnFrames = 0;
      let drew = false;
      const { clear } = WebGL2RenderingContext.prototype;
      WebGL2RenderingContext.prototype.clear = function (...a) { drew = true; return clear.apply(this, a); };
      const tick = () => { if (drew) globalThis.drawnFrames++; drew = false; requestAnimationFrame(tick); };
      requestAnimationFrame(tick);
    });

    // Sizes here are the page's, so allow for the browser's own bars.
    let extra = null;
    const size = async (w, h) => {
      if (!extra) {
        await cdp.send('Browser.setWindowBounds', { windowId, bounds: { width: 1400, height: 900 } });
        await wait(300);
        const [iw, ih] = await page.evaluate(() => [innerWidth, innerHeight]);
        extra = [1400 - iw, 900 - ih];
      }
      await cdp.send('Browser.setWindowBounds', { windowId, bounds: { width: w + extra[0], height: h + extra[1] } });
      // On a busy computer the window gets there late, and that is not the page shaking.
      await page.waitForFunction((a, b) => Math.abs(innerWidth - a) < 2 && Math.abs(innerHeight - b) < 2, { timeout: 5000 }, w, h);
      await wait(140);
    };
    const open = async () => {
      await page.goto('about:blank');
      await page.goto(site + hash, { waitUntil: 'networkidle0' });
      await page.waitForSelector('.stage-angles:not([hidden])', { timeout: 15000 });
      await wait(250);
    };
    const check = async (label, ms) => {
      const r = await page.evaluate(watchSize, ms);
      if (r.flips) fail(`${label}: the page changed size ${r.flips} times on its own (${r.seen.join(' and ')})`);
      const box = await page.evaluate(() => { const b = document.querySelector('.stage-view').getBoundingClientRect(); return { x: b.x + 170, y: b.y, width: Math.max(60, b.width - 170), height: Math.max(60, b.height - 60) }; });
      const png = await page.screenshot({ encoding: 'base64', clip: box });
      const colors = await judge.evaluate(async (data) => {
        const bmp = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob());
        const c = new OffscreenCanvas(48, 48).getContext('2d');
        c.drawImage(bmp, 0, 0, 48, 48);
        const px = c.getImageData(0, 0, 48, 48).data;
        const seen = new Set();
        for (let i = 0; i < px.length; i += 4) seen.add(`${px[i] >> 4},${px[i + 1] >> 4},${px[i + 2] >> 4}`);
        return seen.size;
      }, png);
      if (colors < 12) fail(`${label}: the field looks blank (${colors} colors)`);
    };

    // The sizes people reported, opened fresh, then a sweep with the page left open.
    if (!visible) {
      for (const [w, h] of REPORTED) { await size(w, h); await open(); await check(`${w}x${h}`, 500); }
      for (const [w, h] of SWEEP) { await size(w, h); await check(`${w}x${h}`, 250); }
    } else {
      // Speed needs a window on the screen: hidden Chrome hands out far fewer frames, even when idle.
      scale = await page.evaluate(() => devicePixelRatio);
      await size(1366, 768);
      await open();
      await page.evaluate(() => [...document.querySelectorAll('.runbar button')].find((b) => b.textContent === 'Run the auto').click());
      await wait(800);
      const a = await page.evaluate(() => [globalThis.drawnFrames, performance.now()]);
      await check('while playing', 3000);
      const b = await page.evaluate(() => [globalThis.drawnFrames, performance.now(), globalThis.nebulaDrawMs, document.querySelector('.stage-view canvas')?.width / document.querySelector('.stage-view').clientWidth]);
      const fps = Math.round(((b[0] - a[0]) * 1000) / (b[1] - a[1]));
      console.log(`${name} @${scale}x: playback draws ${fps} frames a second, ${b[2] ?? '?'} ms each, sharpness ${b[3]?.toFixed(2)}x`);
      if (!(fps >= 50)) fail(`playback drew only ${fps} frames a second`);
      if (!(b[3] >= Math.min(2, scale) * 0.97)) fail(`sharpness fell to ${b[3]?.toFixed(2)}x`);
    }
    const loops = await page.evaluate(() => globalThis.loopErrors);
    if (loops) fail(`${loops} "ResizeObserver loop" errors`);
  } catch (e) { fail(e.message.split('\n')[0]); } finally { await browser.close(); }
}

/** The raised HIVE, your robot and the floor round it, from forty places in the two cameras people drive with. Nothing on the
    page may cover them: not the score bar, the buttons, the ball counter or the box of controls. */
async function hives() {
  const browser = await puppeteer.launch({ executablePath: chrome, headless: true, args: ['--use-angle=metal', '--enable-gpu', '--mute-audio'] });
  let looked = 0;
  try {
    const [page] = await browser.pages();
    page.on('pageerror', (e) => problems.push(`hives: error: ${e.message}`));
    await page.setViewport({ width: 1366, height: 768 });
    await page.evaluateOnNewDocument(() => localStorage.setItem('nebula.arena.v1', JSON.stringify({ met: true, picture: 'light' })));
    await page.goto(`${site}?watch#/drive/play`, { waitUntil: 'load' });
    await page.waitForSelector('.arena.is-ready', { timeout: 60_000 });
    for (const [width, height, two] of [[1280, 720], [1366, 768], [1920, 1080], [2240, 1138], [1366, 768, true]]) for (const bar of ['small', 'large']) for (const who of two ? ['red'] : ['red', 'blue']) {
      await page.setViewport({ width, height });
      await page.evaluate(({ who, two, bar }) => {
        const { stage, ctx } = nebulaArena;
        ctx.play({ plan: { mode: 'practice', id: two ? 'versus' : 'free', picks: { make: 'quick', make2: 'steady', level: 'easy' }, drive: '', help: true, slide: true, change: { who, preload: 4 } }, over() {}, quit: { text: '', go() {} } });
        stage.hud.size(bar);
      }, { who, two: !!two, bar });
      await wait(450);
      const r = await page.evaluate(({ two, bar }) => {
        const { stage } = nebulaArena, { hud } = stage, bad = new Set(), most = { small: [56, 60], large: [74, 60] }[bar];
        const boxes = () => [...document.querySelectorAll('.hud-bar, .hud-tools, .hud-foot, .hud-corner > *')].filter((e) => !e.hidden && e.offsetParent && !e.classList.contains('is-off') && e.textContent).map((e) => [e.className, e.getBoundingClientRect()]);
        const c = hud.covers();
        if (c.top * innerHeight > most[0] || c.bottom * innerHeight > most[1]) bad.add(`the page covers ${Math.round(c.top * innerHeight)} px at the top and ${Math.round(c.bottom * innerHeight)} at the bottom. tests/arena-camera.test.ts reckons with ${most}`);
        let n = 0;
        for (const camera of ['driver', 'chase']) for (const end of [1, -1]) for (let i = 0; i < 40; i++) for (const person of two ? [0, 1] : [0]) {
          const x = -1.54 + (i % 8) * 0.44, z = -1.54 + Math.floor(i / 8) * 0.77, blue = nebulaArena.arena.robots[person].who === 'blue', heading = Math.atan2(-((blue ? 0.32 : -0.32) - x), -(end * 0.3 - z));
          const seen = nebulaView.try(camera, person, { x, z, heading, speed: 0 }, (-end * Math.PI) / 6), rect = (p) => ({ x0: Math.min(...p.map((q) => q.x)) / innerWidth, x1: Math.max(...p.map((q) => q.x)) / innerWidth, y0: Math.min(...p.map((q) => q.y)) / innerHeight, y1: Math.max(...p.map((q) => q.y)) / innerHeight });
          hud.dodge([rect(seen.cell), rect(seen.robot)]);
          const from = two && person ? innerWidth / 2 : 0, to = two && !person ? innerWidth / 2 : innerWidth, on = boxes();
          for (const [name, all] of [['HIVE', seen.cell], ['robot', seen.robot]]) for (const p of all) {
            const hit = !p.ahead || p.x < from || p.x > to || p.y < 0 || p.y > innerHeight ? 'the edge of the picture' : on.find(([, b]) => p.x > b.left && p.x < b.right && p.y > b.top && p.y < b.bottom)?.[0];
            if (hit) bad.add(`${camera}: ${hit} is over the ${name}, with the robot at ${x.toFixed(2)}, ${z.toFixed(2)}`);
          }
          n++;
        }
        return { bad: [...bad], n };
      }, { two: !!two, bar });
      looked += r.n;
      problems.push(...r.bad.map((b) => `hives ${width}x${height}${two ? ' split' : ''}, ${who}, ${bar} bar, ${b}`));
    }
    console.log(`hives: ${looked} pictures looked at.`);
  } catch (e) { problems.push(`hives: ${e.message.split('\n')[0]}`); } finally { await browser.close(); }
}

/** A page that has been left must be let go, with its 3D. Visits each one three times and counts what is still held. */
async function letGo() {
  const browser = await puppeteer.launch({ executablePath: chrome, headless: true, defaultViewport: { width: 1366, height: 768 }, args: ['--use-angle=metal', '--enable-gpu'] });
  try {
    const [page] = await browser.pages(), cdp = await page.createCDPSession();
    const go = async (hash, ms) => { await page.evaluate((h) => { location.hash = h; }, hash); await wait(ms); };
    // Nothing here may keep a handle on a part of the page: that would hold it too.
    const held = async () => {
      for (let i = 0; i < 3; i++) { await cdp.send('HeapProfiler.collectGarbage'); await wait(100); }
      const { nodes, jsEventListeners } = await cdp.send('Memory.getDOMCounters');
      return { nodes, jsEventListeners };
    };
    await page.goto(`${site}#/privacy`);
    await wait(800);
    for (const [name, hash, ms] of [['home page', '#/', 2500], ['lesson', '#/learn/make-it-move', 1500], ['arena', '#/drive/play', 3000]]) {
      await go(hash, ms); await go('#/privacy', 600);
      const before = await held();
      for (let i = 0; i < 3; i++) { await go(hash, ms); await go('#/privacy', 600); }
      const after = await held();
      if (after.nodes > before.nodes + 60 || after.jsEventListeners > before.jsEventListeners + 10) problems.push(`the ${name} is not let go: ${JSON.stringify(before)}, and after 3 more visits ${JSON.stringify(after)}`);
    }
    console.log('pages let go: 3 looked at.');
  } catch (e) { problems.push(`pages let go: ${e.message.split('\n')[0]}`); } finally { await browser.close(); }
}

if (process.argv[2] === 'hives') await hives(); else if (process.argv[2] === 'memory') await letGo(); else {
await Promise.all([run('scored run', '#/drive/scored-run', 2), run('lesson 1', '#/learn/make-it-move', 2), run('scored run', '#/drive/scored-run', 1), hives()]);
await letGo();
await run('playback', '#/drive/scored-run', 2, true); // Alone, so the others do not slow it down.
}
await server?.close();
if (problems.length) {
  console.error(`\ntest:browser found ${problems.length} problems:\n${problems.slice(0, 40).map((p) => `  ${p}`).join('\n')}`);
  process.exit(1);
}
console.log(`test:browser: ok. ${REPORTED.length + SWEEP.length} window sizes, three runs, then playback.`);
process.exit(0);
