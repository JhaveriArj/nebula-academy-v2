import { DurableObject } from 'cloudflare:workers';
import { CLOSED, CODE_LETTERS, CODE_LONG, readCode } from '../../src/net/talk';
import { Door, home, MINUTE } from './door';
import { Room, type Wire } from './room';

/* The one small server for "Online friend". It pairs two browsers and passes messages between them. It has no
   database, writes no log and keeps nothing on disk. Each player talks only to this server, so neither one is ever
   sent the other's internet address. docs/ONLINE.md explains all of it. */

interface Env {
  ROOMS: DurableObjectNamespace<OneRoom>;
  DOORS: DurableObjectNamespace<OneDoor>;
  /** Cloudflare's own loose limits. They cost nothing, and stop a flood before it reaches the exact ones below. */
  MAKE: RateLimit; TRY: RateLimit; ALL: RateLimit;
  /** The sites that may use it, with commas between. */
  SITES: string;
}

/** New rooms, and tries at a code, for each internet address each minute. Then new rooms for everybody. */
const MOST = { make: 6, try: 12, all: 30 } as const;
async function allowed(env: Env, what: keyof typeof MOST, who: string): Promise<boolean> {
  const loose = { make: env.MAKE, try: env.TRY, all: env.ALL }[what];
  return (await loose.limit({ key: who })).success && await env.DOORS.get(env.DOORS.idFromName(`${what} ${who}`)).knock(MOST[what]);
}

/** Says no in a way a web page can read: a page is never told why a connection was refused, only why it was closed. */
function no(why: keyof typeof CLOSED): Response {
  const { 0: client, 1: server } = new WebSocketPair();
  server.accept();
  server.close(CLOSED[why], why);
  return new Response(null, { status: 101, webSocket: client });
}
/** Six letters nobody can guess ahead of time. A byte that would make some letters likelier is thrown away. */
function newCode(): string {
  let code = '';
  const n = CODE_LETTERS.length, fair = 256 - (256 % n);
  while (code.length < CODE_LONG) for (const b of crypto.getRandomValues(new Uint8Array(16))) if (b < fair && code.length < CODE_LONG) code += CODE_LETTERS[b % n];
  return code;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const { pathname } = new URL(request.url), [, version, what, given = '', more] = pathname.split('/');
    if (request.method !== 'GET' || request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') return new Response('Nebula Academy online play. Open it from the arena.', { status: 426 });
    if (!env.SITES.split(',').includes(request.headers.get('Origin') ?? '')) return new Response('Not from here', { status: 403 });
    if (version !== 'v1' || more !== undefined) return no('code');
    // Used only as a name to count under, for a minute, in memory. It is never written down.
    const who = home(request.headers.get('CF-Connecting-IP') ?? 'none');
    try {
      if (what === 'new' && !given) {
        if (!await allowed(env, 'make', who)) return no('slow');
        if (!await allowed(env, 'all', 'all')) return no('full');
        for (let i = 0; i < 4; i++) {
          const code = newCode(), got = await ask(env, request, code, 'new');
          if (got.status === 101) return got;
        }
        return no('full');
      }
      const code = readCode(given);
      if ((what !== 'join' && what !== 'back') || !await allowed(env, 'try', who)) return no(what === 'join' || what === 'back' ? 'slow' : 'code');
      return code ? await ask(env, request, code, what) : no('code');
    } catch { return no('full'); }
  },
} satisfies ExportedHandler<Env>;

/** The room gets the code and nothing else about the person: not their address, and not their browser. */
const ask = (env: Env, _request: Request, code: string, what: string): Promise<Response> =>
  env.ROOMS.get(env.ROOMS.idFromName(code)).fetch(`https://room/${what}/${code}`, { headers: { Upgrade: 'websocket' } });

export class OneRoom extends DurableObject<Env> {
  private room = this.fresh();
  private fresh(): Room {
    return new Room({
      now: () => Date.now(),
      after: (ms, f) => { const id = setTimeout(f, ms); return () => clearTimeout(id); },
    }, () => [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join(''), () => { this.room = this.fresh(); });
  }

  override async fetch(request: Request): Promise<Response> {
    const [, what, code = ''] = new URL(request.url).pathname.split('/');
    const { 0: client, 1: server } = new WebSocketPair();
    const { room } = this;
    server.binaryType = 'arraybuffer';
    const wire: Wire = { send: (d) => { try { server.send(d); } catch { /* It has just gone. */ } }, close: (c, why) => { try { server.close(c, why); } catch { /* It has just gone. */ } } };
    server.accept();
    if (what === 'new' && !room.open(code, wire)) { server.close(); return new Response(null, { status: 409 }); }
    if (what === 'join') room.join(wire);
    // Somebody coming back says their key first, and has a few seconds to do it.
    let waiting = what === 'back';
    const stop = waiting ? setTimeout(() => { if (waiting) wire.close(CLOSED.code, 'code'); }, 5000) : 0;
    server.addEventListener('message', (e) => {
      if (!waiting) { room.heard(wire, e.data as string | ArrayBuffer); return; }
      waiting = false; clearTimeout(stop);
      room.back(wire, typeof e.data === 'string' && /^[0-9a-f]{32}$/.test(e.data) ? e.data : '');
    });
    const gone = (left: boolean) => { waiting = false; clearTimeout(stop); room.dropped(wire, left); };
    server.addEventListener('close', (e) => gone(e.code === CLOSED.left));
    server.addEventListener('error', () => gone(false));
    return new Response(null, { status: 101, webSocket: client });
  }
}

/** One counter for one address. It lives in memory for a minute after the last try, and then it is gone. */
export class OneDoor extends DurableObject<Env> {
  private readonly door = new Door();
  knock(most: number): boolean {
    // A waiting timer keeps this in memory. Without one, ten quiet seconds would forget the count.
    setTimeout(() => undefined, MINUTE);
    return this.door.knock(Date.now(), most);
  }
}
