import { createGame, type Game } from '../../src/sim/arena/game';
import { loadPhysics } from '../../src/sim/arena/world';
import { emptyGamepad, type GamepadState } from '../../src/sim/simulation';
import { driveJava, autoJava } from '../../src/ui/arena/presets';
import { createMirror } from '../../src/net/guest';
import { HostSide } from '../../src/net/host';
import { picksOf, roundOf } from '../../src/net/setup';
import type { Play } from '../../src/net/talk';
import { readPads, readShot } from '../../src/net/wire';

/* Both ends of an online match in one place, with a make-believe network between them: each message waits, a little
   more or less than the last, and some never come. The clock is ours, so a match takes seconds. */

export interface Seen { t: number; x: number; z: number; heading: number; hx: number; hz: number; speed: number; pushing: boolean }
export async function match(play: Play, net: { ms: number; rough?: number; lost: number; /** A lost message comes later, and everything after it waits, as on the real internet. */ late?: boolean }, hands: { host(t: number, g: Game): GamepadState; guest(t: number, g: Game): GamepadState }, seconds: number, each?: (t: number, host: Game, guest: Game) => void) {
  const R = await loadPhysics();
  let now = 0, luck = 7, bytes = 0, sent = 0;
  const chance = () => (luck = (luck * 48271) % 2147483647) / 2147483647;
  const air: { at: number; to: 'host' | 'guest'; b: ArrayBuffer }[] = [];
  const last = { host: 0, guest: 0 };
  const put = (to: 'host' | 'guest') => (b: ArrayBuffer) => { bytes = Math.max(bytes, b.byteLength); sent++; const gone = chance() < net.lost; if (gone && !net.late) return; last[to] = Math.max(last[to], now + net.ms + chance() * (net.rough ?? 0) + (gone ? 2 * net.ms + 200 : 0)); air.push({ at: last[to], to, b }); };
  const side = new HostSide(play.n, put('guest'));
  let over = false, guestOver = false;
  const events = { host: 0, guest: 0 };
  const host: Game = createGame(R, { event(e) { if (e.kind !== 'hit') events.host++; }, count() {}, phase() {}, broke(e) { if (e) throw new Error(e.headline); }, tick() { side.after(host); }, over() { if (!over) side.finish(host); over = true; } });
  const p = picksOf(play), java = (who: 'host' | 'guest') => driveJava(play[who].drive, play[who].spec);
  for (const wrong of [host.run(java('host')), host.setAuto(autoJava(play.host.auto)), host.setSecond(java('guest')), host.setAuto2(autoJava(play.guest.auto))]) if (wrong) throw new Error(wrong.headline);
  host.slide(true); host.careful(true); host.help2({ careful: true, slide: true });
  host.begin(roundOf(play), p, undefined, play.seed);
  const guest = createMirror(R, { event(e) { if (e.kind !== 'hit') events.guest++; }, count() {}, phase() {}, broke() {}, over() { guestOver = true; } }, play, { drive: java('guest'), careful: true, slide: true }, put('host'), () => now);
  const seen: Seen[] = [];
  const FRAME = 1000 / 60;
  while (now < seconds * 1000 && !(over && guestOver)) {
    now += FRAME;
    for (let i = 0; i < air.length;) { const m = air[i]!; if (m.at > now) { i++; continue; } air.splice(i, 1); if (m.to === 'host') { const x = readPads(m.b); if (x) side.heard(x); } else { const x = readShot(m.b); if (x) guest.heard(x); } }
    host.advance(FRAME, hands.host(now / 1000, host), () => side.pad(host));
    side.frame(host, now, false);
    const { b } = guest.advance(FRAME, hands.guest(now / 1000, guest)), [me, them] = b.robots, r = host.arena.robots[1]!, o = host.arena.robots[0]!;
    seen.push({ t: now / 1000, x: me!.x, z: me!.z, heading: me!.heading, hx: them?.x ?? 0, hz: them?.z ?? 0, speed: Math.hypot(guest.arena.me.vx, guest.arena.me.vz), pushing: Math.hypot(r.x - o.x, r.z - o.z) < 0.75 });
    each?.(now / 1000, host, guest);
  }
  const score = { host: host.arena.score(), guest: guest.arena.score() };
  const out = { calls: { host: host.arena.referee.calls.map((c) => c.rule), guest: guest.arena.referee.calls.map((c) => c.rule) }, seen, score, over, guestOver, bytes, perSecond: sent / (now / 1000), moved: guest.moved, events, battle: { host: host.arena.battle, guest: guest.arena.battle } };
  return { ...out, free() { guest.free(); host.free(); } };
}
export const rest = emptyGamepad;
