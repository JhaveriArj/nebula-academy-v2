import { describe, expect, it } from 'vitest';
import { HostSide } from '../src/net/host';
import { picksOf, roundOf } from '../src/net/setup';
import { ARCADE, AUTO_IDS, DRIVE_IDS, fair, type Pick, type Play } from '../src/net/talk';
import { packPads, readPads, readShot } from '../src/net/wire';
import { STOCK } from '../src/sim/arena/builds';
import { createGame } from '../src/sim/arena/game';
import { loadPhysics } from '../src/sim/arena/world';
import { emptyGamepad } from '../src/sim/simulation';
import { AUTOS, DRIVING } from '../src/ui/arena/presets';

/* The two small binary messages of a match. The other player's browser wrote them, so anything can be in them. */
const pick: Pick = { spec: STOCK.quick, auto: 'one', drive: 'standard' }, play: Play = { n: 1, seed: 3, kind: 'match', host: pick, guest: { ...pick, spec: STOCK.steady } };
async function shot(): Promise<ArrayBuffer> {
  let out: ArrayBuffer | null = null;
  const side = new HostSide(1, (b) => { out = b; }), g = createGame(await loadPhysics(), { event() {}, count() {}, phase() {}, over() {}, broke() {}, tick() { side.after(g); } });
  g.begin(roundOf(play), picksOf(play), undefined, 3);
  for (let i = 0; i < 40; i++) { g.advance(100, emptyGamepad()); side.frame(g, i * 100, false); }
  g.free();
  return out!;
}
let seed = 11;
const luck = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
const numbers = (v: unknown): number[] => (typeof v === 'number' ? [v] : typeof v === 'object' && v ? Object.values(v).flatMap(numbers) : []);

describe('messages of a match', () => {
  it('has every preset that the site has, and no other', () => { expect([...AUTO_IDS].sort()).toEqual(AUTOS.map((a) => a.id).sort()); expect([...DRIVE_IDS].sort()).toEqual(DRIVING.map((d) => d.id).sort()); });
  it('plays Arcade with the three robots as they come', () => {
    expect(fair('arcade', { ...pick, spec: { ...STOCK.steady, ballast: 6 } }).spec).toEqual(STOCK.steady);
    for (const make of Object.keys(STOCK) as (keyof typeof STOCK)[]) expect(ARCADE).toContain(fair('arcade', { ...pick, spec: STOCK[make] }).spec.make);
  });
  it('keeps the controls to two decimals', () => {
    const pads = [0, 1, 2].map((i) => ({ ...emptyGamepad(), left_stick_y: i / 2, right_stick_x: 0.37, right_trigger: 1, a: i === 1 }));
    expect(readPads(packPads({ n: 1, last: 7, pads }))).toEqual({ n: 1, last: 7, pads });
  });
  it('takes a whole message or none of it, wherever it is cut', async () => {
    const good = await shot();
    expect(readShot(good)).not.toBeNull();
    for (let i = 0; i < good.byteLength; i++) expect(readShot(good.slice(0, i))).toBeNull();
    const longer = new Uint8Array(good.byteLength + 1); longer.set(new Uint8Array(good)); expect(readShot(longer.buffer)).toBeNull();
  });
  it('never crashes on nonsense, and never lets a number out that is not one', async () => {
    const good = new Uint8Array(await shot()), pads = new Uint8Array(packPads({ n: 1, last: 9, pads: [emptyGamepad(), emptyGamepad()] }));
    for (let i = 0; i < 4000; i++) for (const [from, read] of [[good, readShot], [pads, readPads]] as const) {
      const b = from.slice();
      for (let k = 0; k < 1 + luck() * 6; k++) b[Math.floor(luck() * b.length)] = Math.floor(luck() * 256);
      for (const n of numbers(read(b.buffer))) if (!Number.isFinite(n) || Math.abs(n) > 5e9) throw new Error(`${n} got through`);
    }
  });
  it('keeps sticks and triggers inside their range', () => {
    for (let i = 0; i < 500; i++) { const b = new Uint8Array(packPads({ n: 1, last: 9, pads: [emptyGamepad()] })); for (let k = b.length - 8; k < b.length; k++) b[k] = Math.floor(luck() * 256); for (const p of readPads(b.buffer)?.pads ?? []) for (const n of numbers(p)) expect(Math.abs(n)).toBeLessThanOrEqual(1); }
  });
});
