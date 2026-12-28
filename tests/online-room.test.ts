import { describe, expect, it } from 'vitest';
import { Door, home } from '../server/src/door';
import { Room, type Wire } from '../server/src/room';
import { STOCK } from '../src/sim/arena/builds';
import { CLOSED, CODE_LETTERS, LIMITS, readCode, readTalk, readTold, TAG, type Say } from '../src/net/talk';

/* The server's room and the messages it lets through. The clock and the wires are ours. */

const pick = { spec: STOCK.quick, auto: 'one', drive: 'standard' } as const;
const say: Say = { t: 'say', pick, ready: 0, hold: false, react: [0, 0] };
const hostSay: Say = { ...say, host: { kind: 'match', best: 1, play: null, wins: [0, 0] } };

function world() {
  let now = 0, keys = 0, ended = 0;
  let timers: { at: number; f: () => void }[] = [];
  const room = new Room({ now: () => now, after(ms, f) { const t = { at: now + ms, f }; timers.push(t); return () => { timers = timers.filter((x) => x !== t); }; } }, () => (++keys).toString(16).padStart(32, '0'), () => { ended++; });
  const wire = () => { const w = { got: [] as (string | ArrayBuffer)[], closed: 0, send(d: string | ArrayBuffer) { w.got.push(d); }, close(c: number) { w.closed ||= c; } }; return w satisfies Wire; };
  return { room, wire, pass(ms: number) { const to = now + ms; for (;;) { const next = timers.filter((t) => t.at <= to).sort((a, b) => a.at - b.at)[0]; if (!next) break; now = next.at; timers = timers.filter((t) => t !== next); next.f(); } now = to; }, get ended() { return ended; }, get timers() { return timers.length; } };
}
const told = (w: { got: (string | ArrayBuffer)[] }) => w.got.map(readTold).filter(Boolean);
const keyOf = (w: { got: (string | ArrayBuffer)[] }) => (told(w).find((t) => t!.s === 'in') as { key: string }).key;
const piece = (tag: number, long = 20) => { const b = new Uint8Array(long); b[0] = tag; return b.buffer; };
function pair() { const w = world(), a = w.wire(), b = w.wire(); w.room.open('ABC234', a); w.room.join(b); return { w, a, b }; }

describe('a room for two', () => {
  it('gives the host a code, lets in one friend, and then the code stops working', () => {
    const { w, a, b } = pair(), third = w.wire();
    expect(told(a)[0]).toMatchObject({ s: 'in', role: 'host', code: 'ABC234' });
    expect(told(b)[0]).toMatchObject({ s: 'in', role: 'guest', code: 'ABC234' });
    expect(told(a)[1]).toEqual({ s: 'friend', on: true });
    w.room.join(third);
    expect(third.closed).toBe(CLOSED.code);
    expect(third.got).toEqual([]);
    expect(w.room.size).toBe(2);
  });
  it('says the same about a wrong code, a used code and a room that has ended', () => {
    const w = world(), a = w.wire(), b = w.wire();
    w.room.join(a);
    const { w: v, a: host } = pair();
    v.room.dropped(host, true); v.room.join(b);
    expect([a.closed, b.closed]).toEqual([CLOSED.code, CLOSED.code]);
    expect([...a.got, ...b.got]).toEqual([]);
  });
  it('stops a code that nobody used after 10 minutes', () => {
    const w = world(), a = w.wire(), late = w.wire();
    w.room.open('ABC234', a);
    w.pass(LIMITS.waitMs - 1); expect(a.closed).toBe(0);
    w.pass(2); expect(a.closed).toBe(CLOSED.time);
    w.room.join(late); expect(late.closed).toBe(CLOSED.code);
    expect(w.ended).toBe(1); expect(w.room.size).toBe(0); expect(w.timers).toBe(0);
  });
  it('ends a room that does nothing for 10 minutes, and any room in the end', () => {
    const { w, a } = pair();
    w.pass(9 * 60_000); w.room.heard(a, piece(TAG.shown)); w.pass(9 * 60_000); expect(a.closed).toBe(0);
    w.pass(2 * 60_000); expect(a.closed).toBe(CLOSED.time);
    const p = pair();
    for (let i = 0; i < 80; i++) { p.w.room.heard(p.a, piece(TAG.shown)); p.w.pass(30_000); }
    expect(p.a.closed).toBe(CLOSED.time);
  });
  it('waits 15 seconds for a player who dropped, and only their key lets them back', () => {
    const { w, a, b } = pair(), wrong = w.wire(), again = w.wire(), key = keyOf(b);
    w.room.dropped(b, false);
    expect(told(a).at(-1)).toEqual({ s: 'friend', on: false });
    w.pass(9000);
    w.room.back(wrong, 'f'.repeat(32)); expect(wrong.closed).toBe(CLOSED.code);
    w.room.back(again, key); expect(told(a).at(-1)).toEqual({ s: 'friend', on: true });
    w.pass(20_000); expect(a.closed).toBe(0);
    w.room.dropped(again, false); w.pass(LIMITS.backMs + 1);
    expect(a.closed).toBe(CLOSED.gone); expect(w.room.size).toBe(0);
  });
  it('ends for both at once when one presses Leave', () => { const { w, a, b } = pair(); w.room.dropped(a, true); expect(b.closed).toBe(CLOSED.left); expect(w.ended).toBe(1); });
});

describe('what a room lets through', () => {
  it('passes on what it knows, rebuilt from only the known parts', () => {
    const { w, a, b } = pair(), before = b.got.length;
    w.room.heard(a, JSON.stringify({ ...hostSay, name: 'Sam', pick: { ...pick, java: 'class X {}', spec: { ...STOCK.quick, note: 'hi' } } }));
    expect(b.got).toHaveLength(before + 1);
    expect(JSON.parse(b.got.at(-1) as string)).toEqual(JSON.parse(JSON.stringify(hostSay)));
  });
  const bad: [string, string | ArrayBuffer][] = [
    ['words', 'hello'], ['words in JSON', JSON.stringify({ t: 'chat', text: 'hello' })], ['a message from the server', JSON.stringify({ s: 'friend', on: false })], ['a long one', JSON.stringify({ ...hostSay, x: 'y'.repeat(LIMITS.talk) })],
    ['a robot part we do not have', JSON.stringify({ ...hostSay, pick: { ...pick, spec: { ...STOCK.quick, gear: 'warp' } } })], ['too much weight', JSON.stringify({ ...hostSay, pick: { ...pick, spec: { ...STOCK.quick, ballast: 900 } } })], ['a program instead of a preset', JSON.stringify({ ...hostSay, pick: { ...pick, auto: 'public class A {}' } })],
    ['no number', JSON.stringify({ t: 'ping', at: 'now' })], ['a list', '[]'], ['nothing', ''], ['a huge piece', piece(TAG.shown, LIMITS.wire + 1)], ['an empty piece', new ArrayBuffer(0)], ['a piece only the friend may send', piece(TAG.pads)], ['speaking as nobody', JSON.stringify(say)],
  ];
  it.each(bad)('ends the room on %s, and passes nothing on', (_, message) => {
    const { w, a, b } = pair(), before = b.got.length;
    w.room.heard(a, message);
    expect(a.closed).toBe(CLOSED.rude); expect(b.closed).toBe(CLOSED.gone); expect(b.got).toHaveLength(before);
  });
  it('does not let the friend speak as the host', () => { const { w, b } = pair(); w.room.heard(b, JSON.stringify(hostSay)); expect(b.closed).toBe(CLOSED.rude); const p = pair(); p.w.room.heard(p.b, piece(TAG.shown)); expect(p.b.closed).toBe(CLOSED.rude); });
  it('allows a match and a slow moment, and stops a flood', () => {
    const { w, a } = pair();
    for (let i = 0; i < 30 * 120; i++) { w.room.heard(a, piece(TAG.shown)); w.pass(1000 / 30); }
    for (let i = 0; i < 90; i++) w.room.heard(a, piece(TAG.shown));
    expect(a.closed).toBe(0);
    for (let i = 0; i < LIMITS.burst; i++) w.room.heard(a, piece(TAG.shown));
    expect(a.closed).toBe(CLOSED.rude);
  });
});

describe('too many tries', () => {
  it('stops at exactly the limit, and opens again as the minute passes', () => {
    const d = new Door(), tries = (now: number, n: number) => Array.from({ length: n }, () => d.knock(now, 12)).filter(Boolean).length;
    expect(tries(0, 8)).toBe(8); expect(tries(30_000, 90)).toBe(4); expect(tries(59_999, 5)).toBe(0);
    expect(tries(60_000, 90)).toBe(8); expect(tries(500_000, 90)).toBe(12);
  });
});

describe('one home', () => {
  it('counts as one, however many addresses it has', () => {
    for (const a of ['2001:db8:1:2:aaaa:bbbb:cccc:dddd', '2001:0db8:0001:0002::7', '2001:DB8:1:2:1::']) expect(home(a), a).toBe('2001:db8:1:2');
    expect(home('2001:db8::7')).toBe('2001:db8:0:0'); expect(home('::1')).toBe('0:0:0:0');
    expect(home('2001:db8:1:3::7')).not.toBe(home('2001:db8:1:2::7'));
    expect([home('203.0.113.9'), home('203.0.113.10'), home('::ffff:203.0.113.9'), home('none')]).toEqual(['203.0.113.9', '203.0.113.10', '::ffff:203.0.113.9', 'none']);
  });
});

describe('codes and messages', () => {
  it('reads a code in either case, and nothing else', () => {
    expect(readCode('abc234')).toBe('ABC234');
    for (const c of ['ABC23', 'ABC2345', 'ABC10O', 'ABC 23', '../../', '']) expect(readCode(c)).toBeNull();
    expect(CODE_LETTERS.length ** 6).toBeGreaterThan(800_000_000);
  });
  it('has no place for text in any message', () => {
    const strings = (v: unknown): string[] => (typeof v === 'string' ? [v] : typeof v === 'object' && v ? Object.values(v).flatMap(strings) : []);
    const play = { n: 1, seed: 4, kind: 'match', host: pick, guest: pick }, read = readTalk(JSON.stringify({ ...hostSay, host: { ...hostSay.host, play, wins: [1, 0] } }))!;
    for (const s of strings(read)) expect(s).toMatch(/^[a-z]{2,9}$/);
  });
  it('does not mind keys that reach into objects', () => { expect(readTalk('{"t":"say","__proto__":{"pick":1},"constructor":2}')).toBeNull(); expect(({} as { pick?: number }).pick).toBeUndefined(); });
});
