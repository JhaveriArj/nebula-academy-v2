import { CLOSED, LIMITS, readTalk, readTold, type Talk, type Why } from './talk';

/* One browser's connection to the server. It checks everything that comes in, comes back by itself when it drops, and
   says how good the connection is. Only the Online friend screen makes one. */

export interface Socket { binaryType: BinaryType; readyState: number; send(d: string | ArrayBuffer): void; close(code?: number, why?: string): void; onopen: ((e: Event) => void) | null; onmessage: ((e: MessageEvent) => void) | null; onclose: ((e: CloseEvent) => void) | null }
export type Quality = 'good' | 'ok' | 'poor';
const PING_MS = 1000, KEPT = 10;

export class Link {
  /** `opening`, then `in` the room. `lost` while it tries to come back. */
  state: 'opening' | 'in' | 'lost' | 'over' = 'opening';
  why: Why | null = null;
  role: 'host' | 'guest' | null = null;
  code = '';
  /** The friend is connected to the server. */
  friend = false;
  /** When anything last came from them. */
  heardAt = 0;
  private key = '';
  private socket: Socket | null = null;
  private lostAt = 0;
  private readonly timers: ReturnType<typeof setInterval>[] = [];
  private pings: { at: number; sent: number; took: number | null }[] = [];

  constructor(private readonly server: string, code: string | null, private readonly on: { changed(): void; talk(t: Talk): void; piece(b: ArrayBuffer): void }, private readonly make: (url: string) => Socket = (url) => new WebSocket(url), private readonly now: () => number = () => performance.now()) {
    this.dial(code === null ? 'new' : `join/${code}`);
    this.timers.push(setInterval(() => this.ping(), PING_MS));
  }

  private dial(path: string): void {
    let s: Socket;
    try { s = this.make(`${this.server}/v1/${path}`); } catch { this.end('off'); return; }
    this.socket = s;
    s.binaryType = 'arraybuffer';
    let opened = false;
    s.onopen = () => { opened = true; if (path.startsWith('back')) s.send(this.key); };
    s.onmessage = (e) => { if (this.socket === s) this.heard(e.data); };
    s.onclose = (e) => {
      if (this.socket !== s) return;
      this.socket = null;
      const why = (Object.keys(CLOSED) as (keyof typeof CLOSED)[]).find((k) => CLOSED[k] === e.code);
      // The server said why, or it was never reached at all. Anything else is a connection that broke.
      if (why || !this.key) { this.end(why ?? (opened ? 'gone' : 'off')); return; }
      if (this.state !== 'lost') { this.state = 'lost'; this.lostAt = this.now(); this.friend = false; this.on.changed(); }
      if (this.now() - this.lostAt > LIMITS.backMs) { this.end('gone'); return; }
      this.timers.push(setTimeout(() => { if (this.state === 'lost') this.dial(`back/${this.code}`); }, 700));
    };
  }
  private heard(data: unknown): void {
    if (data instanceof ArrayBuffer) { if (data.byteLength <= LIMITS.wire) { this.heardAt = this.now(); this.on.piece(data); } return; }
    const told = readTold(data);
    if (told) {
      if (told.s === 'in') { this.role = told.role; this.code = told.code; this.key = told.key; this.state = 'in'; } else { this.friend = told.on; if (told.on) this.heardAt = this.now(); }
      this.on.changed();
      return;
    }
    const talk = readTalk(data);
    if (!talk) return;
    this.heardAt = this.now();
    if (talk.t === 'ping') this.talk({ t: 'pong', at: talk.at });
    else if (talk.t === 'pong') { const p = this.pings.find((x) => x.at === talk.at); if (p) p.took ??= this.now() - p.sent; } else this.on.talk(talk);
  }
  private ping(): void {
    if (this.state !== 'in' || !this.friend) return;
    // Only this browser reads the number again, so it may start over. That keeps it small on a page left open for days.
    const now = this.now(), at = Math.round(now) % 1e6;
    this.pings.push({ at, sent: now, took: null });
    if (this.pings.length > KEPT) this.pings.shift();
    this.talk({ t: 'ping', at });
  }
  talk(t: Talk): void { this.send(JSON.stringify(t)); }
  /** A piece of the match. Dropped when the line is choked, because a newer one is on its way. */
  piece(b: ArrayBuffer): void { const s = this.socket as (Socket & { bufferedAmount?: number }) | null; if ((s?.bufferedAmount ?? 0) < 40_000) this.send(b); }
  private send(d: string | ArrayBuffer): void { if (this.state === 'in' && this.socket?.readyState === 1) this.socket.send(d); }

  /** Milliseconds to the friend and back: the middle one of the last few. */
  get trip(): number { const all = this.pings.flatMap((p) => (p.took === null ? [] : [p.took])).sort((a, b) => a - b); return all[all.length >> 1] ?? 0; }
  get quality(): Quality {
    const now = this.now(), old = this.pings.filter((p) => p.took !== null || now - p.sent > 1500), lost = old.filter((p) => p.took === null).length, { trip } = this;
    if (!old.length) return 'good';
    return this.state !== 'in' || !this.friend || trip > 300 || lost > 3 ? 'poor' : trip > 150 || lost > 1 ? 'ok' : 'good';
  }
  leave(): void { if (this.state !== 'over') { this.socket?.close(CLOSED.left, 'left'); this.end('left'); } }
  private end(why: Why): void {
    if (this.state === 'over') return;
    this.state = 'over'; this.why = why; this.friend = false;
    for (const t of this.timers) clearInterval(t);
    this.socket?.close(CLOSED.left, 'left');
    this.socket = null; this.key = '';
    this.on.changed();
  }
}
