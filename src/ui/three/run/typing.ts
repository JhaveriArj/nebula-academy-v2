import { clamp } from './ease';

/* Typing. One key press is one letter: the finger comes down, the key moves, and the letter appears, in the
   same frame. The page only says which letters should be there by now. If somebody scrolls so fast that no
   hand could keep up, one press brings several letters, as a code editor's suggestion does. */

export const COLS = 12, ROWS = 4;
const ROW_KEYS = ['1234567890-=', "qwertyuiop[]", "asdfghjkl;'\n", 'zxcvbnm,./\b '];
export const ENTER = 2 * COLS + 11, BACK = 3 * COLS + 10;
/** Which key makes this letter. The brackets share a key with 9 and 0. */
export function keyOf(c: string): number {
  const plain = c === '(' ? '9' : c === ')' ? '0' : c.toLowerCase();
  const row = ROW_KEYS.findIndex((r) => r.includes(plain));
  return row < 0 ? 3 * COLS + 11 : row * COLS + ROW_KEYS[row]!.indexOf(plain);
}
/** How far a key goes down, in metres. */
export const TRAVEL = 0.0055;
const HOVER = 0.009, FASTEST = 16, USUAL = 9.5;

interface Press { key: number; from: [number, number, number]; start: number; hit: number; up: number; letters: number; done: boolean }
export interface Finger { /** Column and row, and height over the key tops. */ col: number; row: number; high: number }
export interface Typist {
  fingers: [Finger, Finger];
  /** Letters on the screen. */
  shown: number;
  /** Seconds since a key was last hit. */
  idle: number;
  /** Which hand hit a key in this frame, or -1. */
  struck: number;
  tick(dt: number, text: string, goal: number, inTime: number): void;
  /** Enter, now. */
  enter(): void;
  /** Lifts the first finger of the right hand over Enter, ready. */
  ready: boolean;
  set(shown: number): void;
  down(key: number): number;
}

const HOME: [number, number][] = [[3, 2], [8, 2]];
export function makeTypist(): Typist {
  const fingers: [Finger, Finger] = [{ col: 3, row: 2, high: 0 }, { col: 8, row: 2, high: 0 }];
  const press: (Press | null)[] = [null, null];
  let clock = 0, lastHit = -9, planned = 0, seed = 5;
  const next = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const start = (hand: 0 | 1, key: number, hit: number, letters: number) => {
    const f = fingers[hand];
    press[hand] = { key, from: [f.col, f.row, f.high], start: clock, hit: Math.max(clock + 0.03, hit), up: 0, letters, done: false };
    press[hand]!.up = press[hand]!.hit + 0.045;
    planned += letters;
  };
  const self: Typist = {
    fingers, shown: 0, idle: 9, struck: -1, ready: false,
    set(n) { self.shown = planned = n; press[0] = press[1] = null; lastHit = -9; },
    enter() { press[1] = null; start(1, ENTER, clock + 0.05, 0); },
    down(key) { let deep = 0; press.forEach((p, i) => { if (p?.key === key) deep = Math.max(deep, -fingers[i]!.high); }); return Math.max(0, deep); },
    tick(dt, text, goal, inTime) {
      clock += dt;
      self.struck = -1;
      const left = goal - planned;
      if (left !== 0 && dt > 0) {
        // How many presses fit before the line has to be done.
        const n = Math.abs(left), rate = clamp(n / Math.max(0.01, inTime), USUAL, FASTEST), fit = Math.max(1, inTime * FASTEST);
        const gap = 1 / rate, letter = text[planned] ?? ' ';
        // Uneven, as hands are: a little longer after a dot or a bracket.
        const due = Math.max(clock + 0.03, lastHit + gap * (0.78 + 0.44 * next()) + ('.('.includes(text[planned - 1] ?? 'x') ? gap * 0.9 : 0));
        const key = left > 0 ? keyOf(letter) : BACK, hand = key % COLS <= 5 && left > 0 ? 0 : 1;
        const p = press[hand];
        if ((!p || (p.done && clock > p.up)) && due - clock < 0.11 && !press.some((o) => o && !o.done)) {
          const many = Math.min(n, Math.max(1, Math.ceil(n / fit - 0.35), left < 0 ? 2 : 1));
          start(hand, key, due, left > 0 ? many : -many);
        }
      }
      press.forEach((p, i) => {
        const f = fingers[i]!;
        if (!p || (p.done && clock > p.up)) {
          // Resting: the fingertips come home and lie on the keys.
          press[i] = null;
          const [c, r] = i === 1 && self.ready ? [11, 2] : HOME[i]!, k = 1 - Math.exp(-dt * (self.idle > 0.3 ? 9 : 5));
          f.col += (c - f.col) * k; f.row += (r - f.row) * k;
          const far = Math.hypot(c - f.col, r - f.row);
          f.high += ((i === 1 && self.ready ? 0.016 : self.idle > 0.3 && far < 0.3 ? 0 : HOVER) - f.high) * k;
          return;
        }
        const c = p.key % COLS, r = Math.floor(p.key / COLS), a = clamp((clock - p.start) / (p.hit - p.start), 0, 1), k = a * a * (3 - 2 * a);
        f.col = p.from[0] + (c - p.from[0]) * k; f.row = p.from[1] + (r - p.from[1]) * k;
        const far = Math.min(1, Math.hypot(c - p.from[0], r - p.from[1]) / 3);
        f.high = a < 1 ? p.from[2] + (-TRAVEL - p.from[2]) * a ** 4 + (0.008 + 0.008 * far) * Math.sin(Math.PI * a) : -TRAVEL;
        if (a >= 1 && !p.done) { p.done = true; p.up = clock + 0.045; self.shown = clamp(self.shown + p.letters, 0, text.length); lastHit = clock; self.struck = i; }
      });
      self.idle = clock - lastHit;
    },
  };
  return self;
}
