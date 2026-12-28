import { GEARS, INTAKES, LAUNCHERS, MAKES, MOST_BALLAST, PAINTS, STOCK, type Make, type Spec } from '../sim/arena/builds';

/* What two browsers may say to each other in an online match, apart from the match itself (see wire.ts).

   Everything here is a choice from a short list or a number with a limit. There is no message that can hold a word
   somebody typed, a name or any Java. The server and both browsers read every message through readTalk, which builds
   a new one from only the parts it knows, so nothing else gets through. */

/** Letters and digits that cannot be mistaken for each other: no 0, O, 1, I or L. */
export const CODE_LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const CODE_LONG = 6;
export function readCode(raw: string): string | null {
  const code = raw.toUpperCase();
  return code.length === CODE_LONG && [...code].every((c) => CODE_LETTERS.includes(c)) ? code : null;
}
/** Why the server closed the connection. A browser is told only this number. */
export const CLOSED = { left: 4000, code: 4001, slow: 4002, full: 4003, time: 4004, rude: 4005, gone: 4006, old: 4007 } as const;
export type Why = keyof typeof CLOSED | 'off';

export const LIMITS = {
  /** The longest text and the biggest piece of a match, in characters and bytes. */
  talk: 1300, wire: 1800,
  /** Messages a second each player may send, and how many may come at once after a slow moment. */
  perSecond: 45, burst: 220,
  /** Milliseconds: how long a code waits for a friend, how long a room may do nothing, the longest any room lives, and how long a dropped player may take to come back. */
  waitMs: 10 * 60_000, idleMs: 10 * 60_000, mostMs: 40 * 60_000, backMs: 15_000,
} as const;

export const AUTO_IDS = ['park', 'one', 'two', 'collect', 'none'] as const;
export const DRIVE_IDS = ['beginner', 'standard', 'pro', 'field'] as const;
/** The robots that may be named beside a Showdown. Which robot plays it is in `drive`: see showdown.ts. */
export const ARCADE = ['quick', 'steady', 'turret'] as const satisfies readonly Make[];
export const REACTIONS = ['thumb', 'star', 'wow', 'smile'] as const;
/** 'arcade' is Showdown. The word is older than the game, and the server passes on only words it knows. */
export type Kind = 'match' | 'arcade';

/** What a player brings: a robot, and which of our own two programs. */
export interface Pick { spec: Spec; auto: (typeof AUTO_IDS)[number]; drive: (typeof DRIVE_IDS)[number] }
/** One game, the same words to both browsers. */
export interface Play { n: number; seed: number; kind: Kind; host: Pick; guest: Pick }
/** Everything one player has to say. It is sent again and again, so a lost one does not matter. */
export interface Say {
  t: 'say'; pick: Pick; /** Ready for this game number, or 0. */ ready: number; /** Their page is hidden, so the match waits. */ hold: boolean;
  /** How many pictures they have sent, and the last one. */ react: [count: number, which: number];
  /** Only from the player whose browser runs the match. */
  host?: { kind: Kind; best: 1 | 3; play: Play | null; wins: [host: number, guest: number] };
}
export type Talk = Say | { t: 'ping' | 'pong'; at: number };

const thing = (v: unknown): Record<string, unknown> | null => (typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : null);
const one = <T>(v: unknown, of: readonly T[]): T | undefined => of.find((o) => o === v);
const whole = (v: unknown, most: number): number | null => (typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= most ? v : null);

/** A robot with every part from our lists, or nothing. */
function readRobot(raw: unknown): Spec | null {
  const s = thing(raw);
  if (!s) return null;
  const make = one(s.make, MAKES), drive = one(s.drive, ['mecanum', 'tank'] as const), gear = one(s.gear, GEARS), intake = one(s.intake, INTAKES), launcher = one(s.launcher, LAUNCHERS), paint = one(s.paint, PAINTS), trim = one(s.trim, PAINTS), ballast = whole(s.ballast, MOST_BALLAST);
  if (!make || !drive || !gear || !intake || !launcher || !paint || !trim || ballast === null || typeof s.turret !== 'boolean' || typeof s.lift !== 'boolean') return null;
  return { make, drive, gear, ballast, intake, launcher, turret: s.turret, lift: s.lift, paint, trim };
}
function readPick(raw: unknown): Pick | null {
  const p = thing(raw), spec = p && readRobot(p.spec), auto = p && one(p.auto, AUTO_IDS), drive = p && one(p.drive, DRIVE_IDS);
  return spec && auto && drive ? { spec, auto, drive } : null;
}
/** Nobody brings a robot of their own to Showdown. */
export const fair = (kind: Kind, p: Pick): Pick => (kind === 'match' ? p : { ...p, spec: STOCK[one(p.spec.make, ARCADE) ?? 'quick'] });

const SEED = 1_000_000, GAMES = 200;
function readPlay(raw: unknown): Play | null {
  const p = thing(raw), n = p && whole(p.n, GAMES), seed = p && whole(p.seed, SEED), kind = p && one(p.kind, ['match', 'arcade'] as const), host = p && readPick(p.host), guest = p && readPick(p.guest);
  return n && seed && kind && host && guest ? { n, seed, kind, host: fair(kind, host), guest: fair(kind, guest) } : null;
}

/** Reads one message, or says it is not one of ours. */
export function readTalk(raw: unknown): Talk | null {
  if (typeof raw !== 'string' || raw.length > LIMITS.talk) return null;
  let m: Record<string, unknown> | null;
  try { m = thing(JSON.parse(raw)); } catch { return null; }
  if (!m) return null;
  if (m.t === 'ping' || m.t === 'pong') { const at = whole(m.at, 2 ** 31); return at === null ? null : { t: m.t, at }; }
  if (m.t !== 'say') return null;
  const pick = readPick(m.pick), ready = whole(m.ready, GAMES), react = Array.isArray(m.react) && m.react.length === 2 ? [whole(m.react[0], 9999), whole(m.react[1], REACTIONS.length - 1)] as const : null;
  if (!pick || ready === null || typeof m.hold !== 'boolean' || !react || react[0] === null || react[1] === null) return null;
  const say: Say = { t: 'say', pick, ready, hold: m.hold, react: [react[0], react[1]] };
  if (m.host === undefined) return say;
  const h = thing(m.host), kind = h && one(h.kind, ['match', 'arcade'] as const), best = h && one(h.best, [1, 3] as const), play = h && (h.play === null ? null : readPlay(h.play)), wins = h && Array.isArray(h.wins) && h.wins.length === 2 ? [whole(h.wins[0], GAMES), whole(h.wins[1], GAMES)] as const : null;
  if (!kind || !best || !h || (h.play !== null && !play) || !wins || wins[0] === null || wins[1] === null) return null;
  return { ...say, host: { kind, best, play, wins: [wins[0], wins[1]] } };
}

/** What the server itself says. It is kept apart by its first letter, and the server never passes on a player's message that has one. */
export type Told = { s: 'in'; role: 'host' | 'guest'; code: string; key: string } | { s: 'friend'; on: boolean };
export function readTold(raw: unknown): Told | null {
  if (typeof raw !== 'string' || raw.length > 200) return null;
  try {
    const m = thing(JSON.parse(raw));
    if (m?.s === 'friend' && typeof m.on === 'boolean') return { s: 'friend', on: m.on };
    const role = one(m?.role, ['host', 'guest'] as const), code = typeof m?.code === 'string' ? readCode(m.code) : null;
    if (m?.s === 'in' && role && code && typeof m.key === 'string' && /^[0-9a-f]{32}$/.test(m.key)) return { s: 'in', role, code, key: m.key };
  } catch { /* Not ours. */ }
  return null;
}
/** The first byte of a piece of a match says who may send it. */
export const TAG = { shown: 1, pads: 2 } as const;
