import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Room } from '../server/src/room';
import type { Socket } from '../src/net/link';
import { Session } from '../src/net/session';
import { CLOSED, type Pick, type Play, type Why } from '../src/net/talk';
import { STOCK } from '../src/sim/arena/builds';

/* Two sessions and the real room between them, on a clock that the test turns. */
const pick: Pick = { spec: STOCK.quick, auto: 'one', drive: 'standard' };
type Fake = Socket & { cut(): void };
function world() {
  let keys = 0;
  const room = new Room({ now: () => Date.now(), after(ms, f) { const t = setTimeout(f, ms); return () => clearTimeout(t); } }, () => (++keys).toString(16).padStart(32, '0'), () => undefined);
  let down = false;
  const make = (mine: Fake[]) => (url: string): Socket => {
    const [what, code] = url.split('/v1/')[1]!.split('/');
    let keyed = what !== 'back';
    const end = (code: number) => { if (s.readyState !== 3) { s.readyState = 3; setTimeout(() => s.onclose?.({ code } as CloseEvent), 5); } };
    const wire = { send: (d: string | ArrayBuffer) => { setTimeout(() => { if (s.readyState === 1) s.onmessage?.({ data: d } as MessageEvent); }, 5); }, close: end };
    const s: Fake = { binaryType: 'blob', readyState: 0, onopen: null, onmessage: null, onclose: null,
      send(d) { if (s.readyState !== 1) return; if (keyed) room.heard(wire, d); else { keyed = true; room.back(wire, d as string); } },
      close() { if (s.readyState === 1) room.dropped(wire, true); s.readyState = 3; },
      cut() { room.dropped(wire, false); end(1006); } };
    mine.push(s);
    setTimeout(() => { if (down) { end(1006); return; } s.readyState = 1; s.onopen?.({} as Event); if (what === 'new') room.open('ABC234', wire); else if (what === 'join') { if (code === 'ABC234') room.join(wire); else end(CLOSED.code); } }, 5);
    return s;
  };
  const player = (code: string | null) => {
    const sockets: Fake[] = [], started: Play[] = [], pictures: number[] = [], ended: Why[] = [];
    const s = new Session('ws://test', code, pick, { changed() {}, start: (p) => started.push(p), react: (n) => pictures.push(n), over: (w) => ended.push(w) }, make(sockets), () => Date.now(), () => 0.5);
    return { s, sockets, started, pictures, ended };
  };
  return { player, set down(v: boolean) { down = v; } };
}
const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms);
beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });
async function two() { const w = world(), a = w.player(null); await pass(50); const b = w.player(a.s.link.code); await pass(100); return { w, a, b }; }
async function playing() { const t = await two(); t.a.s.setReady(true); t.b.s.setReady(true); await pass(100); return t; }

describe('two people in a room', () => {
  it('meet, agree what to play, and start only when both are ready', async () => {
    const { a, b } = await two();
    expect([a.s.host, b.s.host, a.s.link.friend, b.s.link.friend]).toEqual([true, false, true, true]);
    a.s.rules('arcade', 3); await pass(50);
    expect([b.s.kind, b.s.best]).toEqual(['arcade', 3]);
    a.s.setReady(true); await pass(600); expect(a.started).toHaveLength(0);
    b.s.setReady(true); await pass(600);
    expect(a.started).toEqual(b.started); expect(a.started).toHaveLength(1);
    expect(a.started[0]).toMatchObject({ n: 1, kind: 'arcade' });
  });
  it('are not ready any more after one changes a robot', async () => { const { a, b } = await two(); a.s.setReady(true); a.s.choose({ ...pick, spec: STOCK.steady }); b.s.setReady(true); await pass(600); expect(a.started).toHaveLength(0); expect(b.s.friend!.pick.spec.make).toBe('steady'); });
  it('count a best of three the same way, and start again after it', async () => {
    const { a, b } = await two();
    a.s.rules('match', 3); await pass(50);
    for (const [n, red] of [[1, 9], [2, 1], [3, 9], [4, 9]] as const) {
      a.s.setReady(true); b.s.setReady(true); await pass(600);
      expect([a.started.at(-1)!.n, b.started.at(-1)!.n]).toEqual([n, n]);
      a.s.finished({ red, blue: 5 }); b.s.finished({ red, blue: 5 }); await pass(600);
      expect(b.s.wins).toEqual(a.s.wins); expect(b.s.settled).toBe(a.s.settled);
    }
    expect(a.s.wins).toEqual([1, 0]);
  });
  it('send pictures, one at a time', async () => { const { a, b } = await two(); expect(b.s.sendReact(2)).toBe(true); expect(b.s.sendReact(3)).toBe(false); await pass(700); expect(a.pictures).toEqual([2]); await pass(1500); b.s.sendReact(2); await pass(700); expect(a.pictures).toEqual([2, 2]); });
});

describe('when a connection breaks', () => {
  it('waits, comes back by itself, counts down and goes on', async () => {
    const { a, b } = await playing();
    expect([a.s.waiting(), b.s.waiting()]).toEqual([null, null]);
    b.sockets.at(-1)!.cut(); await pass(50);
    expect(a.s.waiting()).toMatch(/friend’s connection dropped.*15 s/); expect(b.s.waiting()).toMatch(/^Your connection dropped/);
    for (let i = 0; i < 20; i++) { await pass(100); a.s.waiting(); b.s.waiting(); }
    expect(b.s.link.state).toBe('in'); expect(b.s.link.friend).toBe(true);
    expect(a.s.waiting()).toMatch(/^Get ready/);
    for (let i = 0; i < 40; i++) { await pass(100); a.s.waiting(); }
    expect(a.s.waiting()).toBeNull(); expect([...a.ended, ...b.ended]).toEqual([]);
  });
  it('ends for both after 15 seconds, and says why', async () => {
    const { w, a, b } = await playing();
    w.down = true; b.sockets.at(-1)!.cut();
    for (let i = 0; i < 175; i++) { await pass(100); a.s.waiting(); b.s.waiting(); }
    expect(a.ended).toEqual(['gone']); expect(b.ended).toEqual(['gone']);
  });
  it('waits while a friend looks at another page', async () => { const { a, b } = await playing(); b.s.hide(true); await pass(50); expect(a.s.waiting()).toMatch(/another page/); b.s.hide(false); await pass(50); expect(a.s.waiting()).toMatch(/^Get ready/); });
  it('says it is off when the server never answers, and that a wrong code does not work', async () => {
    const w = world(); w.down = true; const a = w.player(null); await pass(50); expect(a.ended).toEqual(['off']);
    const v = world(), b = v.player('ZZZZZZ'); await pass(50); expect(b.ended).toEqual(['code']);
  });
  it('tells the other one at once when somebody leaves', async () => { const { a, b } = await playing(); a.s.leave(); await pass(50); expect(b.ended).toEqual(['left']); });
});
