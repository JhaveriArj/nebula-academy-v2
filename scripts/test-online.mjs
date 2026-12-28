#!/usr/bin/env node
/* Plays online matches between two real Chromes, through the real server program running on this computer, over a
   connection made bad on purpose. Each message waits, and some never come. Both players must end with the same score, and
   no robot may jump. Run `npm install` in server/ once, then `npm run test:online`. No account is needed.

   node scripts/test-online.mjs 100          one delay, in milliseconds each way
   node scripts/test-online.mjs live         one match through the real server, as the real site
   node scripts/test-online.mjs 50 full      the whole match. Without it the clock jumps ahead, to leave 30 seconds.
   node scripts/test-online.mjs 50 match     the real 2:30 match in place of Showdown */
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import puppeteer from 'puppeteer-core';
import { build, preview } from 'vite';

const chrome = process.env.CHROME ?? ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].find(existsSync);
const words = process.argv.slice(2), delays = words.filter((w) => /^\d+$/.test(w)).map(Number), kind = words.includes('match') ? 'match' : 'showdown', full = words.includes('full'), live = words.includes('live'), film = process.env.FILM;
if (!delays.length) delays.push(...(live ? [0] : [50, 100, 200]));
const wait = (ms) => new Promise((r) => setTimeout(r, ms)), port = 20_000 + Math.floor(Math.random() * 9000), sitePort = port + 10_000;
if (live) process.env.NEBULA_BASE = '/'; else process.env.VITE_ONLINE = `ws://localhost:${port}`;
const outDir = mkdtempSync(join(tmpdir(), 'nebula-online-'));
await build({ logLevel: 'error', build: { outDir, emptyOutDir: true } });
const web = await preview({ logLevel: 'error', build: { outDir }, preview: { port: sitePort, strictPort: true } }), local = web.resolvedUrls.local[0], site = live ? 'https://www.nebula-academy.app/' : local;
const server = live ? null : spawn('npx', ['wrangler', 'dev', '--local', '--port', String(port), '--inspector-port', String(port + 20_000), '--persist-to', join(outDir, 'server'), '--var', `SITES:${new URL(site).origin}`], { cwd: 'server', stdio: ['ignore', 'pipe', 'pipe'], detached: true });
let log = '';
if (server) await new Promise((ok, no) => { const hear = (d) => { log += d; if (/Ready on/.test(log)) ok(); }; server.stdout.on('data', hear); server.stderr.on('data', hear); server.on('exit', () => no(new Error(log))); setTimeout(() => no(new Error(`The server did not start.\n${log}`)), 40_000).unref(); });

const problems = [], policy = JSON.parse(readFileSync('vercel.json', 'utf8')).headers[0].headers.find((h) => h.key === 'Content-Security-Policy').value;
async function open(list, name, { ms, lost }, x) {
  const browser = await puppeteer.launch({ handleSIGTERM: true, executablePath: chrome, headless: true, args: ['--use-angle=metal', '--enable-gpu', '--mute-audio', '--window-size=960,600'] });
  const [page] = await browser.pages();
  await page.setViewport({ width: 960, height: 600 });
  page.on('pageerror', (e) => problems.push(`${name}: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') problems.push(`${name}: ${m.text()}`); });
  await page.evaluateOnNewDocument((ms, lost) => {
    localStorage.setItem('nebula.arena.v1', JSON.stringify({ met: true }));
    // A bad connection: every message waits, a little more or less, in order, and some never arrive.
    const { send } = WebSocket.prototype;
    let last = 0;
    globalThis.sentAll = 0; globalThis.mostSent = 0; globalThis.sentText = [];
    WebSocket.prototype.send = function (d) {
      globalThis.wire = this;
      globalThis.sentAll++; globalThis.mostSent = Math.max(globalThis.mostSent, d.byteLength ?? d.length);
      if (typeof d === 'string' && globalThis.sentText.length < 400) globalThis.sentText.push(d);
      if (Math.random() < lost) return;
      last = Math.max(last, performance.now() + ms * (0.9 + Math.random() * 0.2));
      setTimeout(() => { if (this.readyState === 1) send.call(this, d); }, last - performance.now());
    };
  }, ms, lost);
  list.push({ browser, page, name });
  if (live) {
    // Every file comes from this folder's build, with the headers of vercel.json. Only the match itself goes out.
    await page.setRequestInterception(true);
    page.on('request', async (q) => {
      if (!q.url().startsWith(site)) { if (/^(data|blob):/.test(q.url())) void q.continue(); else { problems.push(`${name} asked for ${q.url()}`); void q.abort(); } return; }
      const a = await fetch(local + q.url().slice(site.length).split('#')[0]);
      void q.respond({ status: a.status, headers: { 'content-type': a.headers.get('content-type') ?? '', 'content-security-policy': policy }, body: Buffer.from(await a.arrayBuffer()) });
    });
  }
  await page.goto(`${site}?watch${x}`);
  await page.waitForSelector('.arena.is-ready', { timeout: 60_000 });
  return list.at(-1);
}
const press = (page, text) => page.waitForFunction((t) => { const b = [...document.querySelectorAll('.arena button')].find((o) => !o.disabled && o.checkVisibility() && (o.textContent.startsWith(t))); b?.click(); return !!b; }, { timeout: 20_000, polling: 100 }, text);
/** Writes down where both robots are on every picture. */
const watch = (page) => page.evaluate(() => {
  const w = globalThis.nebulaOnline, all = globalThis.seen = [];
  let last = performance.now();
  const look = (now) => {
    const end = globalThis.nebulaEnd, m = w.mirror, a = end ? null : m?.arena;
    if (end) { const { bots: { red, blue }, clock, round, phase } = end.game; all.push(phase === 'play' && red.spin + red.stun + blue.spin + blue.stun === 0 ? [now - last, blue.x, blue.z, Math.hypot(blue.vx, blue.vz), red.x, red.z, Math.hypot(red.vx, red.vz), round * 1000 + clock] : [now - last]); } else
    if (a) { const [me, them] = a.robots; all.push([now - last, me.x, me.z, Math.hypot(me.vx, me.vz), them.x, them.z, Math.hypot(them.vx, them.vz), m.round.clock]); } else all.push([now - last]);
    last = now;
    requestAnimationFrame(look);
  };
  requestAnimationFrame(look);
});
const KEYS = kind === 'match' ? ['w', 'a', 's', 'd', 'ArrowLeft', 'ArrowRight', 'Space', 'e'] : ['w', 'a', 's', 'd', 'w', 's', 'f', 'g', 'h'];
async function hands(page, over) {
  const down = new Set();
  // Everybody starts with balls, so launch those first. A match without points proves little.
  if (kind === 'match') { await page.keyboard.down('Space'); await wait(40_000); await page.keyboard.up('Space'); }
  while (!over()) {
    const k = KEYS[Math.floor(Math.random() * KEYS.length)];
    if (down.has(k)) { await page.keyboard.up(k); down.delete(k); } else if (down.size < 3) { await page.keyboard.down(k); down.add(k); }
    await wait(120 + Math.random() * 300);
  }
  for (const k of down) await page.keyboard.up(k);
}
const totals = (page) => page.evaluate(() => { const g = globalThis.nebulaOnline, end = globalThis.nebulaEnd; if (end) return { score: [end.game.wins.red, end.game.wins.blue], shown: document.querySelector('.sd-menu').innerText, wins: [...g.session.wins], calls: 0 }; const s = (g.mirror ?? globalThis.nebulaArena.game).arena.score(); return { score: [s.red.total, s.blue.total], shown: document.querySelector('.sheet.is-results')?.innerText.replace(/\s+/g, ' ').slice(0, 260), wins: g.session.wins }; });
const at = (list, q) => [...list].sort((a, b) => a - b)[Math.floor(q * (list.length - 1))] ?? 0;

async function match(ms) {
  const all = [];
  try { await play(ms, all); } catch (e) { problems.push(`${ms} ms: ${e.stack}`); for (const p of all) problems.push(`${p.name} showed: ${(await p.page.evaluate(() => document.querySelector('.arena')?.innerText ?? document.body.innerText).catch(String)).slice(0, 300)}`); }
  for (const p of all) await p.browser.close();
}
async function play(ms, all) {
  const net = { ms, lost: live ? 0 : 0.02 }, host = await open(all, 'host', net, '#/drive/play');
  await press(host.page, 'Online friend'); await press(host.page, 'Make a code');
  await host.page.waitForSelector('.code-places.is-big', { timeout: 10_000 });
  const code = await host.page.$eval('.code-places', (o) => o.textContent), guest = await open(all, 'guest', net, `#/drive/join-${code}`);
  await press(guest.page, 'Join');
  if (kind === 'showdown') await press(host.page, 'Showdown'); else await host.page.waitForSelector('.setup');
  await wait(1200);
  if (film) for (const p of all) await p.page.screenshot({ path: `${film}/${ms}-lobby-${p.name}.png` });
  await Promise.all(all.map((p) => press(p.page, 'Ready')));
  await Promise.all(all.map((p) => p.page.waitForFunction(() => globalThis.nebulaOnline?.session.playing, { timeout: 15_000 })));
  await Promise.all(all.map((p) => watch(p.page)));
  let over = false;
  const driving = all.map((p) => hands(p.page, () => over));
  const end = Promise.all(all.map((p) => p.page.waitForSelector(kind === 'match' ? '.sheet.is-results' : '.sd-menu:not([hidden])', { timeout: 220_000 })));
  await wait(kind === 'match' ? 38_000 : 12_000);
  if (film) for (const p of all) await p.page.screenshot({ path: `${film}/${ms}-play-${p.name}.png` });
  if (kind === 'match') { await guest.page.keyboard.press('6'); await wait(ms + 900); }
  if (kind === 'match' && !await host.page.$eval('.hud-shown', (o) => !o.hidden)) problems.push(`${ms} ms: the picture did not arrive`);
  if (film) await host.page.screenshot({ path: `${film}/${ms}-react.png` });
  const quality = await Promise.all(all.map((p) => p.page.evaluate(() => globalThis.nebulaOnline.session.quality)));
  // Two rounds of a few seconds each: one more tip wins, and then one more round.
  if (!full && kind === 'showdown') await host.page.evaluate(() => { const g = globalThis.nebulaEnd.game; g.clock = Math.max(g.clock, 70); g.wins.red = g.wins.blue = 1; });
  else if (!full) await host.page.evaluate(() => { const { round } = globalThis.nebulaArena.game; round.clock = Math.max(round.clock, 128); });
  await end; over = true;
  await Promise.all(driving); await wait(1500);
  const [a, b] = await Promise.all(all.map((p) => totals(p.page))), seen = await guest.page.evaluate(() => globalThis.seen), fps = await Promise.all(all.map((p) => p.page.evaluate(() => 1000 / (globalThis.seen.reduce((n, s) => n + s[0], 0) / globalThis.seen.length))));
  if (film) for (const p of all) await p.page.screenshot({ path: `${film}/${ms}-results-${p.name}.png` });
  /* How much further a robot moved in one picture than its own speed takes it: that is what a jump is. */
  const extra = (i) => seen.slice(1).flatMap((s, n) => { const o = seen[n]; return s.length < 8 || o.length < 8 || s[0] > 60 || s[7] < o[7] || s[7] - o[7] > 500 ? [] : [Math.max(0, Math.hypot(s[i] - o[i], s[i + 1] - o[i + 1]) - (Math.max(s[i + 2], o[i + 2]) * s[0]) / 1000) * 100]; });
  const mine = extra(1), theirs = extra(4), sent = await Promise.all(all.map((p) => p.page.evaluate(() => [globalThis.sentAll, globalThis.mostSent, globalThis.sentText])));
  const line = { delay: live ? 'the real server' : `${ms} ms each way, 2% lost`, quality, fps: fps.map((f) => Math.round(f)), 'your robot, extra cm': [0.99, 0.999, 1].map((q) => +at(mine, q).toFixed(1)), 'friend, extra cm': [0.99, 0.999, 1].map((q) => +at(theirs, q).toFixed(1)), host: a.score, guest: b.score, wins: [a.wins, b.wins], biggest: sent.map((s) => s[1]) };
  console.log(JSON.stringify(line)); if (process.env.SHOW) console.log(a.shown, '\n', b.shown);
  if (a.score.join() !== b.score.join()) problems.push(`${ms} ms: the scores differ, ${a.score} and ${b.score}`);
  if (a.wins.join() !== b.wins.join()) problems.push(`${ms} ms: they do not agree who won`);
  if (Math.min(...fps) < 30) problems.push(`${ms} ms: only ${fps.map(Math.round)} pictures a second, too few to judge`);
  if (seen.filter((s) => s.length === 8).length < 1000) problems.push(`${ms} ms: the friend's screen showed too few pictures to judge`);
  if (Math.max(...mine) > 8 || Math.max(...theirs) > 12) problems.push(`${ms} ms: a robot jumped ${Math.max(...mine, ...theirs).toFixed(1)} cm`);
  if (sent.some(([, , t]) => t.some((m) => /class |import |void /.test(m)))) problems.push('some Java was sent');
  // A rematch, and then one leaves.
  // (The keys pressed by chance may have chosen it already.)
  await Promise.all(all.map((p) => press(p.page, 'Rematch').catch((e) => p.page.evaluate(() => globalThis.nebulaOnline.session.play.n === 2).then((again) => { if (!again) throw e; }))));
  await Promise.all(all.map((p) => p.page.waitForFunction(() => globalThis.nebulaOnline.session.playing && globalThis.nebulaOnline.session.play.n === 2, { timeout: 15_000 }))).catch(() => problems.push(`${ms} ms: the rematch did not start`));
  await wait(5000);
  // The friend's connection breaks in the middle of it. Both wait, it comes back by itself, and the match goes on.
  const clock = () => host.page.evaluate(() => globalThis.nebulaEnd?.game.clock ?? globalThis.nebulaArena.game.round.clock), hint = (p) => p.page.evaluate(() => (document.querySelector('.sd-note') ?? document.querySelector('.hud-hint')).textContent);
  await guest.page.evaluate(() => globalThis.wire.close(3000, 'cut'));
  await wait(400);
  const said = await hint(host), at0 = await clock();
  if (film) await host.page.screenshot({ path: `${film}/${ms}-cut.png` });
  await wait(1500);
  const at1 = await clock();
  await wait(5000);
  if (!/Waiting for them/.test(said) || at1 - at0 > 0.2) problems.push(`${ms} ms: the match did not wait for a lost friend (it said "${said}", and went on ${(at1 - at0).toFixed(1)} s)`);
  if (await clock() - at1 < 1 || /Waiting/.test(await hint(host))) problems.push(`${ms} ms: the match did not go on after the friend came back`);
  await guest.page.evaluate(() => { location.hash = '#/drive'; });
  await host.page.waitForFunction(() => /Your friend left/.test(document.querySelector('.sheet')?.textContent ?? ''), { timeout: 8000 }).catch(() => problems.push(`${ms} ms: the host was not told that the friend left`));
}
/** What the running server says to a page that asks for too much, and what the site says when there is no server. */
async function limits() {
  const all = [], { page, browser } = await open(all, 'limits', { ms: 0, lost: 0 }, '#/drive/play'), url = process.env.VITE_ONLINE;
  try {
    const codes = await page.evaluate((url) => Promise.all(Array.from({ length: 14 }, () => new Promise((ok) => { const w = new WebSocket(`${url}/v1/join/ZZZZZZ`); w.onclose = (e) => ok(e.code); }))), url);
    // Twelve a minute, and the friend in the match before may have used one or two of them.
    const through = codes.filter((c) => c === 4001).length;
    if (through > 12 || through < 10 || !codes.includes(4002)) problems.push(`guessing codes was not slowed down: ${codes}`);
    const elsewhere = await new Promise((ok) => { const w = new WebSocket(`${url}/v1/new`, { headers: { Origin: 'https://example.com' } }); w.onopen = () => ok('open'); w.onerror = () => ok('refused'); });
    if (elsewhere !== 'refused') problems.push('another site was let in');
    try { process.kill(-server.pid, 'SIGINT'); } catch { /* It has stopped. */ }
    await wait(2000);
    await press(page, 'Online friend'); await press(page, 'Make a code');
    await page.waitForFunction(() => /Online play is off/.test(document.querySelector('.sheet')?.textContent ?? ''), { timeout: 10_000 }).catch(() => problems.push('a server that is off was not explained'));
    if (film) await page.screenshot({ path: `${film}/off.png` });
    // Chrome writes its own line about a refused connection. That one is meant to be there.
    for (let i = problems.length; i--;) if (/^limits: (WebSocket connection|Failed to load)/.test(problems[i])) problems.splice(i, 1);
  } finally { await browser.close(); }
}
try { for (const ms of delays) await match(ms); if (!live) await limits(); } catch (e) { problems.push(e.stack); } finally { if (server) try { process.kill(-server.pid, 'SIGINT'); await wait(1500); } catch { /* It has stopped by itself. */ } await web.close(); }
for (const p of [...new Set(problems)]) console.error(`  ✗ ${p}`);
console.log(problems.length ? 'test:online failed' : 'test:online ok');
process.exit(problems.length ? 1 : 0);
