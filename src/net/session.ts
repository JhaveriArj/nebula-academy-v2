import { Link, type Quality, type Socket } from './link';
import { fair, LIMITS, type Kind, type Pick, type Play, type Say, type Why } from './talk';
import { readPads, readShot, type Pads, type Shot } from './wire';

/* Two people in one room, from "Ready" to the last rematch. Each browser says all of its own side again every half
   second, and whenever it changes, so nothing depends on one message getting through. */

export interface Heard { shot?: (s: Shot) => void; /** A moment of Showdown, still as bytes. */ moment?: (b: ArrayBuffer) => void; pads?: (p: Pads) => void }
const AGAIN_MS = 500, COUNT_S = 3;
/** Nothing from the friend for this long, and the match waits for them. Milliseconds. */
const QUIET = 2600;

export class Session {
  readonly link: Link;
  /** The other player's side of it, once it has come. */
  friend: Say | null = null;
  kind: Kind = 'match';
  best: 1 | 3 = 1;
  wins: [number, number] = [0, 0];
  /** The game that is on, or was last. */
  play: Play | null = null;
  playing = false;
  ready = 0;
  hold = false;
  heard: Heard = {};
  why: Why | null = null;
  private react: [number, number] = [0, 0];
  private reactAt = -1e9;
  private friendReact = -1;
  private stopped = 0;
  private resume = 0;
  private readonly timer: ReturnType<typeof setInterval>;

  constructor(server: string, code: string | null, private mine: Pick, private readonly on: { changed(): void; start(p: Play): void; react(which: number): void; over(why: Why): void }, make?: (url: string) => Socket, private readonly now: () => number = () => performance.now(), private readonly luck: () => number = Math.random) {
    this.link = new Link(server, code, {
      changed: () => { if (this.link.state === 'over') { this.end(this.link.why ?? 'gone'); return; } if (this.link.friend) this.say(); on.changed(); },
      talk: (t) => { if (t.t === 'say') this.told(t); },
      piece: (b) => { if (this.link.role === 'host') { const p = readPads(b); if (p) this.heard.pads?.(p); } else if (this.kind === 'arcade') this.heard.moment?.(b); else { const s = readShot(b); if (s) this.heard.shot?.(s); } },
    }, make, now);
    this.timer = setInterval(() => { this.say(); on.changed(); }, AGAIN_MS);
  }
  get host(): boolean { return this.link.role === 'host'; }
  get pick(): Pick { return fair(this.kind, this.mine); }
  /** The number of the game that both are getting ready for. */
  get next(): number { return (this.play?.n ?? 0) + 1; }
  /** Somebody has won the best of three, or the one match has been played. */
  get settled(): boolean { return this.best === 1 ? !!this.play : Math.max(...this.wins) >= 2; }

  choose(p: Pick): void { this.mine = p; this.ready = 0; this.say(); this.on.changed(); }
  rules(kind: Kind, best: 1 | 3): void { if (!this.host || this.playing) return; if (kind !== this.kind) this.ready = 0; if (best !== this.best) this.wins = [0, 0]; this.kind = kind; this.best = best; this.say(); this.on.changed(); }
  setReady(yes: boolean): void { this.ready = yes ? this.next : 0; this.say(); this.on.changed(); this.go(); }
  /** One picture, and not more than one each second and a half. */
  sendReact(which: number): boolean {
    if (this.now() - this.reactAt < 1500) return false;
    this.reactAt = this.now(); this.react = [(this.react[0] + 1) % 10000, which]; this.say();
    return true;
  }
  hide(yes: boolean): void { if (this.hold !== yes) { this.hold = yes; this.say(); } }
  /** The match is over on this screen. Only the host counts who won. */
  finished(points: { red: number; blue: number }): void {
    this.playing = false;
    if (this.host && points.red !== points.blue) this.wins[points.red > points.blue ? 0 : 1]++;
    this.say(); this.on.changed();
  }
  leave(): void { this.link.leave(); }

  /** Why the match is standing still, in words, or null. Call it every picture. */
  waiting(shot: { held: boolean; quiet: number } | null = null): string | null {
    if (!this.playing) return null;
    const now = this.now(), { link } = this, away = link.state !== 'in' ? 'Your connection dropped. Trying again.' : !link.friend ? 'Your friend’s connection dropped. Waiting for them.' : this.hold ? 'Paused' : this.friend?.hold ? 'Your friend is looking at another page. Waiting for them.' : now - link.heardAt > QUIET || (shot?.quiet ?? 0) > QUIET ? 'Nothing is coming from your friend. Waiting for them.' : null;
    if (away) {
      this.stopped ||= now;
      this.resume = now + COUNT_S * 1000;
      const left = Math.ceil((LIMITS.backMs - (now - this.stopped)) / 1000);
      if (left <= 0) { this.end('gone'); return away; }
      return `${away} ${left} s`;
    }
    this.stopped = 0;
    // The host counts down before it goes on, and the friend's screen follows the host.
    if (now < this.resume && this.host) return `Get ready. ${Math.ceil((this.resume - now) / 1000)}`;
    return shot?.held ? 'Get ready' : null;
  }
  get quality(): Quality { return this.link.quality; }

  private say(): void {
    if (this.link.state !== 'in' || !this.link.role) return;
    this.link.talk({ t: 'say', pick: this.pick, ready: this.ready, hold: this.hold, react: this.react, ...(this.host ? { host: { kind: this.kind, best: this.best, play: this.play, wins: this.wins } } : {}) });
  }
  private told(s: Say): void {
    const first = !this.friend;
    this.friend = { ...s, pick: fair(this.kind, s.pick) };
    if (this.friendReact >= 0 && s.react[0] !== this.friendReact) this.on.react(s.react[1]);
    this.friendReact = s.react[0];
    if (!this.host && s.host) {
      if (s.host.kind !== this.kind) this.ready = 0;
      this.kind = s.host.kind; this.best = s.host.best; this.wins = s.host.wins;
      const p = s.host.play;
      if (p && p.n > (this.play?.n ?? 0)) this.begin(p);
    }
    if (first) this.say();
    this.on.changed();
    this.go();
  }
  /** Both are ready for the same game, so the host starts it. */
  private go(): void {
    if (!this.host || this.playing || !this.friend || !this.link.friend || this.ready !== this.next || this.friend.ready !== this.next) return;
    if (this.settled) this.wins = [0, 0];
    this.begin({ n: this.next, seed: 1 + Math.floor(this.luck() * 999_998), kind: this.kind, host: this.pick, guest: fair(this.kind, this.friend.pick) });
    this.say();
  }
  private begin(p: Play): void { this.play = p; this.playing = true; this.ready = 0; this.stopped = this.resume = 0; this.on.start(p); }
  private end(why: Why): void {
    if (this.why) return;
    this.why = why; this.playing = false;
    clearInterval(this.timer);
    this.link.leave();
    this.on.over(why);
  }
}
