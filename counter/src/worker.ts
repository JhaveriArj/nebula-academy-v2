import { DurableObject } from 'cloudflare:workers';
import { home } from '../../server/src/door';
import { MOST, readLine } from '../../src/count/lines';
import { csv, page, type Row } from './numbers';
import { KEYS, Repeats, SAME } from './repeats';

/* The lesson counter. It takes one short line at a time from our own site, adds 1 to today's total of that line, and
   forgets the rest. It writes no log, sets no cookie and never stores an internet address. docs/COUNTING.md */

interface Env {
  TOTALS: DurableObjectNamespace<Totals>;
  /** Cloudflare's own loose limit. It costs nothing, and stops a flood before it reaches the totals. */
  FLOOD: RateLimit;
  SITE: string;
  /** The password for My numbers. Set with `wrangler secret put`, and in no file. */
  NUMBERS_KEY?: string;
}

const QUIET = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' };
const say = (status: number, more: Record<string, string> = {}, text: string | null = null) => new Response(text, { status, headers: { ...QUIET, ...more } });

/** Both are hashed, so the time this takes says nothing about the key or how long it is. */
async function same(a: string, b: string): Promise<boolean> {
  const [x, y] = await Promise.all([a, b].map((s) => crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))));
  return crypto.subtle.timingSafeEqual(x!, y!);
}
/** The password box of the browser itself: any name, and the key as the password. */
function given(request: Request): string {
  const [, code] = /^Basic ([A-Za-z0-9+/=]+)$/.exec(request.headers.get('Authorization') ?? '') ?? [];
  try { const text = atob(code ?? ''); return text.slice(text.indexOf(':') + 1); } catch { return ''; }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const { pathname } = new URL(request.url), { method } = request;
    // Used only as a name to count under, in memory. It is never written down.
    const place = home(request.headers.get('CF-Connecting-IP') ?? 'none'), totals = env.TOTALS.get(env.TOTALS.idFromName('all'));
    if (!(await env.FLOOD.limit({ key: place })).success) return say(429, { 'Access-Control-Allow-Origin': env.SITE });

    if (pathname === '/numbers' || pathname === '/numbers.csv') {
      if (method !== 'GET') return say(405);
      const key = env.NUMBERS_KEY ?? '';
      if (key.length < 20) return say(503, {}, 'My numbers has no key yet, or it is shorter than 20 letters. docs/COUNTING.md says how to set one.');
      const mine = given(request), ask = { 'WWW-Authenticate': 'Basic realm="My numbers", charset="UTF-8"' };
      if (!mine) return say(401, ask, 'This page is private.');
      if (!await same(mine, key)) return await totals.mayGuess(place) ? say(401, ask, 'This page is private.') : say(429, {}, 'Too many tries. Wait an hour.');
      const rows = await totals.all(), today = new Date().toISOString().slice(0, 10);
      if (pathname === '/numbers.csv') return say(200, { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="nebula-numbers-${today}.csv"` }, csv(rows));
      return say(200, { 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'" }, page(rows, today));
    }

    const ours = { 'Access-Control-Allow-Origin': env.SITE, Vary: 'Origin' };
    if (request.headers.get('Origin') !== env.SITE) return say(403);
    if (method === 'GET' && pathname === '/v1/ready') return say(204, ours);
    if (method !== 'POST' || pathname !== '/v1/count') return say(404, ours);
    // The site checks these before it sends anything. This is the second lock on the same door.
    if (request.headers.get('Sec-GPC') === '1' || request.headers.get('DNT') === '1') return say(204, ours);
    if (Number(request.headers.get('Content-Length') ?? Infinity) > MOST) return say(400, ours);
    const line = await request.text(), adds = readLine(line);
    if (!adds) return say(400, ours);
    return say(await totals.add(place, line, adds) ? 204 : 429, ours);
  },
} satisfies ExportedHandler<Env>;

/** All the totals. There is one of these, and it does one thing at a time, so two finishes at the same moment both count. */
export class Totals extends DurableObject<Env> {
  private readonly repeats = new Repeats();
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.storage.sql.exec('CREATE TABLE IF NOT EXISTS totals (day TEXT NOT NULL, what TEXT NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (day, what)) WITHOUT ROWID');
  }
  /** Adds 1 to today's total of each of these, all together. False when this place has sent the line too often. */
  add(place: string, line: string, adds: string[]): boolean {
    const now = Date.now(), day = new Date(now).toISOString().slice(0, 10);
    // The answers of one part share a limit, whatever was tapped.
    if (!this.repeats.allow(now, place, line.startsWith('part') ? line.slice(0, 6) : line, SAME)) return false;
    this.ctx.storage.transactionSync(() => { for (const what of adds) this.ctx.storage.sql.exec('INSERT INTO totals (day, what, n) VALUES (?, ?, 1) ON CONFLICT (day, what) DO UPDATE SET n = n + 1', day, what); });
    return true;
  }
  mayGuess(place: string): boolean { return this.repeats.allow(Date.now(), place, 'key', KEYS); }
  all(): Row[] { return this.ctx.storage.sql.exec('SELECT day, what, n FROM totals ORDER BY day, what').toArray() as unknown as Row[]; }
}
