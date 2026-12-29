import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import counter from '../src/count/server.json';
import server from '../src/net/server.json';
import { parseHash } from '../src/ui/router';

/* Online play is hidden until its server is running. Turning it on is one line in src/net/server.json, and these are
   the other places that must then agree. docs/ONLINE.md has the steps. */
const { address } = server, read = (f: string) => readFileSync(f, 'utf8');

describe('the address of the online server', () => {
  it('is empty, or one secure address and nothing more', () => { if (address) expect(address).toMatch(/^wss:\/\/[a-z0-9.-]+$/); });
  it('and the address of the lesson counter are the only outside ones in the security policy that Vercel sends', () => {
    const allowed = /connect-src ([^;]+);/.exec(read('vercel.json'))![1]!.trim().split(/\s+/);
    expect(allowed).toEqual(["'self'", ...(address ? [address] : []), ...(counter.address ? [counter.address] : [])]);
  });
  it('and the Privacy page say the same about whether it is open', () => { expect(/not open yet/.test(read('content/privacy.md'))).toBe(!address); });
  it('is asked for in one place, so no other screen can connect', () => {
    for (const f of ['src/ui/arena/screens/play.ts', 'src/ui/arena/stage.ts', 'src/ui/arena/page.ts', 'src/ui/app.ts']) expect(read(f), f).not.toMatch(/net\/(link|session|address|host|guest)'/);
    expect(read('src/ui/arena/screens/duel.ts')).not.toMatch(/^import .*net\/(link|session|host|guest)'/m);
  });
});
describe('a link from a friend', () => {
  it('opens Play with the code, and nothing else gets through', () => {
    expect(parseHash('#/drive/join-ABC234')).toEqual({ name: 'drive', param: 'join-ABC234' });
    for (const bad of ['join-', 'join-ABC23', 'join-ABC2345', 'join-<b>abc', 'join-ABC%20A']) expect(parseHash(`#/drive/${bad}`).name).toBe('notfound');
  });
});
