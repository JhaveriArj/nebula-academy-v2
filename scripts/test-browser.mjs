#!/usr/bin/env node
/* Opens the built site in real Chrome and fails if the page shakes, the field goes blank, or
   playback is choppy. Run `npm run build` first, then `npm run test:browser`.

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

await Promise.all([run('scored run', '#/drive/scored-run', 2), run('lesson 1', '#/learn/make-it-move', 2), run('scored run', '#/drive/scored-run', 1)]);
await run('playback', '#/drive/scored-run', 2, true); // Alone, so the others do not slow it down.
await server?.close();
if (problems.length) {
  console.error(`\ntest:browser found ${problems.length} problems:\n${problems.slice(0, 40).map((p) => `  ${p}`).join('\n')}`);
  process.exit(1);
}
console.log(`test:browser: ok. ${REPORTED.length + SWEEP.length} window sizes, three runs, then playback.`);
process.exit(0);
