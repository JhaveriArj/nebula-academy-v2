import { CLOSED, LIMITS, readTalk, TAG, type Told } from '../../src/net/talk';

/* One room for two players. It checks what each one sends, passes it to the other, and keeps nothing: no message, no
   score, no address. When the room ends, this object is thrown away and its code stops working.

   It knows nothing about Cloudflare, so tests can run it with a clock and wires of their own. */

export interface Wire { send(data: string | ArrayBuffer): void; close(code: number, why: string): void }
export interface Clock { now(): number; after(ms: number, f: () => void): () => void }
type Role = 'host' | 'guest';
interface Seat { role: Role; key: string; wire: Wire | null; /** Messages it may still send at once. */ room: number; at: number; stopWait: (() => void) | null }

const same = (a: string, b: string): boolean => { let off = a.length ^ b.length; for (let i = 0; i < b.length; i++) off |= a.charCodeAt(i) ^ b.charCodeAt(i); return off === 0; };

export class Room {
  private host: Seat | null = null;
  private guest: Seat | null = null;
  private code = '';
  private over = false;
  private stops: (() => void)[] = [];
  private stopIdle: (() => void) | null = null;

  constructor(private readonly clock: Clock, private readonly key: () => string, /** The room has ended, and can be forgotten. */ private readonly ended: () => void) {}

  /** Somebody asked for a code. False when it is taken. */
  open(code: string, wire: Wire): boolean {
    if (this.host || this.over) return false;
    this.code = code;
    this.host = this.sit('host', wire);
    this.stops.push(this.clock.after(LIMITS.mostMs, () => this.end('time')));
    this.busy(LIMITS.waitMs);
    return true;
  }
  /** Somebody has the code. It lets in one friend, one time. Every reason to say no looks the same from outside. */
  join(wire: Wire): void {
    if (!this.host || this.guest || this.over) { wire.close(CLOSED.code, 'code'); return; }
    this.guest = this.sit('guest', wire);
    this.busy(LIMITS.idleMs);
    this.tell(this.host, { s: 'friend', on: true });
    this.tell(this.guest, { s: 'friend', on: this.host.wire !== null });
  }
  /** A player whose connection dropped. Their key proves who they are, and the code alone does not. */
  back(wire: Wire, key: string): void {
    const seat = this.over ? undefined : [this.host, this.guest].find((s) => s && same(s.key, key));
    if (!seat) { wire.close(CLOSED.code, 'code'); return; }
    const old = seat.wire;
    seat.wire = wire; seat.stopWait?.(); seat.stopWait = null;
    old?.close(CLOSED.old, 'old');
    this.tell(seat, { s: 'in', role: seat.role, code: this.code, key: seat.key });
    const friend = this.friend(seat);
    if (friend) { this.tell(seat, { s: 'friend', on: friend.wire !== null }); this.tell(friend, { s: 'friend', on: true }); }
  }

  heard(wire: Wire, data: string | ArrayBuffer): void {
    const seat = this.at(wire);
    if (!seat || this.over) return;
    const now = this.clock.now();
    seat.room = Math.min(LIMITS.burst, seat.room + ((now - seat.at) / 1000) * LIMITS.perSecond) - 1;
    seat.at = now;
    if (seat.room < 0) { this.rude(seat); return; }
    const to = this.friend(seat)?.wire;
    if (typeof data === 'string') {
      const talk = readTalk(data);
      // The guest never speaks as the host.
      if (!talk || (talk.t === 'say' && !!talk.host !== (seat.role === 'host'))) { this.rude(seat); return; }
      to?.send(JSON.stringify(talk));
      return;
    }
    const first = data.byteLength ? new Uint8Array(data, 0, 1)[0] : 0;
    if (data.byteLength > LIMITS.wire || first !== (seat.role === 'host' ? TAG.shown : TAG.pads)) { this.rude(seat); return; }
    // Only a match sends these, so the room is in use.
    this.busy(LIMITS.idleMs);
    to?.send(data);
  }

  /** `left` is true when they pressed Leave, and not when the connection broke. */
  dropped(wire: Wire, left: boolean): void {
    const seat = this.at(wire);
    if (!seat || this.over) return;
    seat.wire = null;
    if (left) { this.end('left'); return; }
    // Nobody to wait for yet, so a host who drops before that takes the code with them after the same 15 seconds.
    const friend = this.friend(seat);
    if (friend) this.tell(friend, { s: 'friend', on: false });
    if (!this.host?.wire && !this.guest?.wire && this.guest) { this.end('gone'); return; }
    seat.stopWait = this.clock.after(LIMITS.backMs, () => this.end('gone'));
  }

  /** For tests: how much it holds. */
  get size(): number { return Number(!!this.host) + Number(!!this.guest); }

  private sit(role: Role, wire: Wire): Seat {
    const seat: Seat = { role, key: this.key(), wire, room: LIMITS.burst, at: this.clock.now(), stopWait: null };
    this.tell(seat, { s: 'in', role, code: this.code, key: seat.key });
    return seat;
  }
  private at(wire: Wire): Seat | null { return this.host?.wire === wire ? this.host : this.guest?.wire === wire ? this.guest : null; }
  private friend(seat: Seat): Seat | null { return seat.role === 'host' ? this.guest : this.host; }
  private tell(seat: Seat, told: Told): void { seat.wire?.send(JSON.stringify(told)); }
  private lastBusy = -Infinity;
  private busy(ms: number): void {
    // Moving the timer on once a second is enough.
    const now = this.clock.now();
    if (this.stopIdle && now - this.lastBusy < 1000 && ms === LIMITS.idleMs && this.guest) return;
    this.lastBusy = now;
    this.stopIdle?.();
    this.stopIdle = this.clock.after(ms, () => this.end('time'));
  }
  /** Our own pages never send this, so whoever did is not playing. */
  private rude(seat: Seat): void { const { wire } = seat; seat.wire = null; wire?.close(CLOSED.rude, 'rude'); this.end('gone'); }
  private end(why: keyof typeof CLOSED): void {
    if (this.over) return;
    this.over = true;
    this.stopIdle?.();
    for (const f of this.stops) f();
    for (const s of [this.host, this.guest]) { s?.stopWait?.(); s?.wire?.close(CLOSED[why], why); }
    this.host = this.guest = null;
    this.ended();
  }
}
