/* The built site, served the way Vercel serves it: a missing file is a 404 with the same cache rule as a
   real one. `dir` can change while pages are open, which is what an update of the site looks like. */
import { cpSync, existsSync, readdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import { extname, join } from 'node:path';

export const chrome = process.env.CHROME ?? ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].find(existsSync);
const TYPE = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.wasm': 'application/wasm', '.webp': 'image/webp', '.avif': 'image/avif', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.glb': 'model/gltf-binary', '.jpg': 'image/jpeg', '.png': 'image/png' };
const rules = JSON.parse(readFileSync('vercel.json', 'utf8')).headers;
const all = Object.fromEntries(rules[0].headers.map((h) => [h.key, h.value]));
const assets = rules[1].headers[0].value;

/** The folder the build expects to be served from: `/` or `/nebula-academy-v2/`. */
export const base = (dir) => /src="([^"]*?)assets\//.exec(readFileSync(join(dir, 'index.html'), 'utf8'))[1];

export async function serve(dir) {
  const s = { dir, home: dir, base: base(dir), slow: () => 0, drop: () => false, log: [] };
  const server = http.createServer(async (q, r) => {
    const path = decodeURIComponent(new URL(q.url, 'http://x').pathname), name = path.startsWith(s.base) ? path.slice(s.base.length) : null;
    // `home` is the page itself, so a test can hand out an old page with new files.
    const file = name === null ? '' : name === '' ? join(s.home, 'index.html') : join(s.dir, name), ok = existsSync(file) && statSync(file).isFile();
    s.log.push([ok ? 200 : 404, name]);
    const slow = s.slow(name);
    if (slow) await new Promise((o) => setTimeout(o, slow));
    if (s.drop(name)) { q.socket.destroy(); return; }
    r.writeHead(ok ? 200 : 404, { ...all, 'content-type': ok ? TYPE[extname(file)] ?? 'application/octet-stream' : 'text/plain', 'cache-control': name?.startsWith('assets/') ? assets : 'public, max-age=0, must-revalidate' });
    r.end(ok ? readFileSync(file) : 'not found');
  });
  await new Promise((o) => server.listen(0, o));
  s.url = `http://localhost:${server.address().port}${s.base}`;
  s.close = () => server.close();
  return s;
}

/** A copy of a build in which every script, style and lesson has a new name, as after an update. */
export function nextVersion(from, to) {
  cpSync(from, to, { recursive: true });
  const names = readdirSync(join(to, 'assets')).filter((f) => /-[\w-]{8}\.(js|css)$/.test(f));
  const swap = new Map(names.map((f) => [f, f.replace(/([\w-]{8})\.(js|css)$/, (_, h, x) => `${[...h].reverse().join('').replace(/^-/, '_')}z.${x}`)]));
  const pattern = /[\w.-]+-[\w-]{8}\.(?:js|css)/g;
  for (const f of ['index.html', 'offline.json', ...names.map((n) => `assets/${n}`)]) {
    const path = join(to, f);
    if (existsSync(path)) writeFileSync(path, readFileSync(path, 'utf8').replace(pattern, (m) => swap.get(m) ?? m));
  }
  for (const [a, b] of swap) renameSync(join(to, 'assets', a), join(to, 'assets', b));
}

/** Runs jobs a few at a time. */
export async function pool(jobs, size) {
  const left = [...jobs];
  await Promise.all(Array.from({ length: size }, async () => { for (let job = left.shift(); job; job = left.shift()) await job(); }));
}
