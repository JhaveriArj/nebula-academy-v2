/* What the arena remembers, in this browser only: the camera, the sound, the keys, best times and scores,
   and the player's own programs. It is never in a progress file and never sent to a class. */

type Stick = 'up' | 'down' | 'left' | 'right';
export type PadButton = 'a' | 'b' | 'x' | 'y' | 'left_bumper' | 'right_bumper' | 'left_trigger' | 'right_trigger' | 'dpad_up' | 'dpad_down' | 'dpad_left' | 'dpad_right';
/** Everything on an FTC gamepad that a key can work. */
export type Control = `${'left' | 'right'}_${Stick}` | PadButton;

/** A best run, as x, z and heading ten times a second, in thousandths. */
export interface Ghost { make: string; at: number[] }
interface Saved {
  camera: string; muted: boolean; volume: number; best: Record<string, number>; keys: Partial<Record<Control, string>>; fixes: Record<string, string>; fixed: string[];
  /** The robots for Arcade, which only has three, kept apart from the ones for a match. */
  fast: string; fast2: string;
  /** The last 1v1 on this computer, to start the same one again. */
  duel: { who: 'computer' | 'same'; kind: 'match' | 'arcade'; best: 1 | 3 } | null;
  /** The player's own programs: `code` drives, `auto` runs the first 30 seconds, and `turret` drives the turret robot. */
  code: string | null; auto: string | null; turret: string | null;
  /** Player 2's programs, for each kind of launcher. */
  second: { code: string | null; turret: string | null };
  /** Less shaking and flashing. */
  calm: boolean;
  make: string; make2: string; level: string; partner: string;
  /** Help holds a ball until it can go in. */
  help: boolean;
  /** Help lets a robot slide along a wall. */
  slide: boolean;
  /** The first drive has been offered. */
  met: boolean;
  ghosts: Record<string, Ghost>;
  /** The next match of the Cup, from 0, and how many Cups were won. */
  cup: number; cups: number;
  /** Half speed gives a new driver more time. */
  half: boolean;
  /** A lesson's program after it was changed in here, with the one it began from. The lesson's own copy is never touched. */
  lessons: Record<string, { from: string; now: string }>;

  /* What was picked for the next match. */
  /** The camera in a match. `camera` is the one from before the driver's place was the first choice. */
  view: string;
  side: 'red' | 'blue'; place: string; /** The first balls lie on the floor. */ floor: boolean; size: 0 | 1 | 2; style: string;
  /** You tell your own human player when to send NECTAR. */
  ask: boolean;
  /** Which programs: one of ours, or the id of one in `mine`. */
  autoPick: string; drivePick: string; autoPick2: string; drivePick2: string;
  /** Programs saved from the Code Lab, to pick before a match. */
  mine: Mine[];
  /** The robot that is set up now, player 2's, and the ones saved in the Garage. Read with readSpec. */
  spec: unknown; spec2: unknown; builds: { name: string; spec: unknown }[];
  /** Which button on a controller does each job, by its number, and how the sticks feel. */
  pad: Partial<Record<PadButton, number>>; feel: Feel;
  /** How high and how far away the cameras are. 1 is the usual. */
  camHigh: number; camFar: number;
  /** How big the score bar is. */
  bar: 'small' | 'large';
  /** Show the path of a ball when it would go in. */
  line: boolean;
  /** `light` is for a slower computer. */
  picture: 'auto' | 'full' | 'light';
  /** The event being played. Read with readEvent. */
  event: unknown; /** Events won. */ trophies: number;
  /** The best of each day's challenge. */
  days: Record<string, number>;
}
export interface Mine { id: string; name: string; kind: 'auto' | 'drive'; code: string }
/** `dead` is how far a stick moves before it counts, and `bend` is 0 for straight and 1 for very gentle near the middle. */
export interface Feel { dead: number; bend: number; swap: boolean }
export const FIRST_FEEL: Feel = { dead: 0.09, bend: 0.55, swap: false };
export const MOST_MINE = 12, MOST_BUILDS = 12;
const KEY = 'nebula.arena.v1';
const MAX_CODE = 40_000;
const MAX_GHOST = 3 * 10 * 120;
let cache: Saved | null = null;

/** The keys everybody starts with. The first of each is the one the page names. */
export const FIRST_KEYS: Readonly<Record<Control, readonly string[]>> = {
  left_up: ['w', 'ArrowUp'], left_down: ['s', 'ArrowDown'], left_left: ['a'], left_right: ['d'],
  right_left: ['ArrowLeft', 'q'], right_right: ['ArrowRight', 'e'], right_up: ['i'], right_down: ['k'],
  right_trigger: [' '], left_trigger: ['Shift'], left_bumper: ['x'], right_bumper: ['r'], y: ['f'], x: ['t'], a: ['g'], b: ['b'],
  dpad_up: ['1'], dpad_down: ['2'], dpad_left: ['3'], dpad_right: ['4'],
};
export const CONTROLS = Object.keys(FIRST_KEYS) as Control[];
/** Keys that work the page itself. */
export const PAGE_KEYS: readonly string[] = ['c', 'm', 'v', 'p', 'n', 'h', 'Escape', 'Tab', 'Enter'];

/** Takes only known fields of the right kind, so an edited save cannot break the page. */
export function readArena(raw: unknown): Saved {
  const out: Saved = { camera: 'chase', muted: false, volume: 0.8, code: null, auto: null, turret: null, second: { code: null, turret: null }, calm: false, best: {}, keys: {}, fixes: {}, fixed: [], make: 'quick', make2: 'steady', fast: 'quick', fast2: 'steady', duel: null, level: 'easy', partner: 'own', slide: true, help: true, met: false, ghosts: {}, lessons: {}, cup: 0, cups: 0, half: false,
    view: 'driver', side: 'red', place: 'corner', floor: false, size: 2, style: 'mixed', ask: false, autoPick: 'one', drivePick: 'standard', autoPick2: 'one', drivePick2: 'standard', mine: [], spec: null, spec2: null, builds: [], pad: {}, feel: { ...FIRST_FEEL }, camHigh: 1, camFar: 1, bar: 'small', line: true, picture: 'auto', event: null, trophies: 0, days: {} };
  if (typeof raw !== 'object' || raw === null) return out;
  const from = raw as Record<string, unknown>, { camera, best, keys, fixes, fixed } = from;
  const each = (of: unknown): [string, unknown][] => (typeof of === 'object' && of !== null ? Object.entries(of) : []);
  if (typeof camera === 'string' && camera.length < 20) out.camera = camera;
  out.muted = from.muted === true;
  out.met = from.met === true;
  out.help = from.help !== false;
  out.slide = from.slide !== false;
  if (['own', 'collect', 'flowers'].includes(from.partner as string)) out.partner = from.partner as string;
  out.half = from.half === true;
  out.calm = from.calm === true;
  for (const [k, v] of each(from.second)) if ((k === 'code' || k === 'turret') && typeof v === 'string' && v.length <= MAX_CODE) out.second[k] = v;
  if ([0, 1, 2].includes(from.cup as number)) out.cup = from.cup as number;
  if (Number.isInteger(from.cups) && (from.cups as number) >= 0) out.cups = from.cups as number;
  if (typeof from.volume === 'number' && from.volume >= 0 && from.volume <= 1) out.volume = from.volume;
  for (const k of ['make', 'make2'] as const) if (['quick', 'steady', 'turret', 'starter', 'dual', 'flower', 'tank', 'round'].includes(from[k] as string)) out[k] = from[k] as string;
  for (const k of ['fast', 'fast2'] as const) if (['quick', 'steady', 'turret'].includes(from[k] as string)) out[k] = from[k] as string;
  const d = from.duel as Saved['duel'] | undefined;
  if (d && (d.who === 'computer' || d.who === 'same') && (d.kind === 'match' || d.kind === 'arcade')) out.duel = { who: d.who, kind: d.kind, best: d.best === 3 ? 3 : 1 };
  const word = (v: unknown, or: string) => (typeof v === 'string' && v.length > 0 && v.length < 40 ? v : or);
  for (const k of ['view', 'place', 'style', 'autoPick', 'drivePick', 'autoPick2', 'drivePick2'] as const) out[k] = word(from[k], out[k]);
  if (from.side === 'blue') out.side = 'blue';
  if (from.size === 0 || from.size === 1) out.size = from.size;
  if (from.picture === 'full' || from.picture === 'light') out.picture = from.picture;
  if (from.bar === 'large') out.bar = 'large';
  for (const k of ['camHigh', 'camFar'] as const) if (typeof from[k] === 'number' && (from[k] as number) >= 0.7 && (from[k] as number) <= 1.5) out[k] = from[k] as number;
  out.line = from.line !== false;
  out.floor = from.floor === true;
  out.ask = from.ask === true;
  if (Array.isArray(from.mine)) out.mine = (from.mine as Mine[]).filter((m) => typeof m?.id === 'string' && typeof m.name === 'string' && m.name.length <= 40 && (m.kind === 'auto' || m.kind === 'drive') && typeof m.code === 'string' && m.code.length <= MAX_CODE).slice(0, MOST_MINE).map(({ id, name, kind, code }) => ({ id, name, kind, code }));
  // The Garage and the event check these again when they are used.
  for (const k of ['spec', 'spec2', 'event'] as const) if (typeof from[k] === 'object') out[k] = from[k];
  if (Array.isArray(from.builds)) out.builds = (from.builds as Saved['builds']).filter((b) => typeof b?.name === 'string' && b.name.length <= 40 && typeof b.spec === 'object').slice(0, MOST_BUILDS);
  for (const [k, v] of each(from.pad)) if (k in FIRST_KEYS && Number.isInteger(v) && (v as number) >= 0 && (v as number) < 32) out.pad[k as PadButton] = v as number;
  const f = (from.feel ?? {}) as Partial<Feel>;
  if (typeof f.dead === 'number' && f.dead >= 0 && f.dead <= 0.4) out.feel.dead = f.dead;
  if (typeof f.bend === 'number' && f.bend >= 0 && f.bend <= 1) out.feel.bend = f.bend;
  out.feel.swap = f.swap === true;
  if (Number.isInteger(from.trophies) && (from.trophies as number) >= 0) out.trophies = from.trophies as number;
  for (const [k, v] of each(from.days)) if (/^\d{4}-\d\d-\d\d$/.test(k) && typeof v === 'number' && Number.isFinite(v)) out.days[k] = v;
  if (['easy', 'medium', 'hard', 'expert'].includes(from.level as string)) out.level = from.level as string;
  for (const k of ['code', 'auto', 'turret'] as const) { const text = from[k]; if (typeof text === 'string' && text.length <= MAX_CODE) out[k] = text; }
  for (const [k, v] of each(from.ghosts)) {
    const g = v as Ghost | null;
    if (typeof g?.make === 'string' && Array.isArray(g.at) && g.at.length <= MAX_GHOST && g.at.every((n) => Number.isFinite(n))) out.ghosts[k] = { make: g.make, at: g.at };
  }
  for (const [k, v] of each(from.lessons)) { const l = v as Saved['lessons'][string] | null; if (typeof l?.from === 'string' && typeof l.now === 'string' && l.from.length <= MAX_CODE && l.now.length <= MAX_CODE) out.lessons[k] = { from: l.from, now: l.now }; }
  for (const [k, v] of each(best)) if (typeof v === 'number' && Number.isFinite(v) && v >= 0) out.best[k] = v;
  for (const [k, v] of each(keys)) if (k in FIRST_KEYS && typeof v === 'string' && v.length > 0 && v.length <= 20) out.keys[k as Control] = v;
  for (const [k, v] of each(fixes)) if (typeof v === 'string' && v.length <= MAX_CODE) out.fixes[k] = v;
  if (Array.isArray(fixed)) out.fixed = fixed.filter((x): x is string => typeof x === 'string');
  return out;
}
export function arenaSaved(): Saved {
  if (!cache) try { cache = readArena(JSON.parse(localStorage.getItem(KEY) ?? 'null')); } catch { cache = readArena(null); }
  return cache;
}
export function saveArena(change: Partial<Saved>): void {
  Object.assign(arenaSaved(), change);
  try { localStorage.setItem(KEY, JSON.stringify(arenaSaved())); } catch { /* Full or blocked. This visit still works. */ }
}
export function clearArena(): void {
  cache = null;
  try { localStorage.removeItem(KEY); } catch { /* Blocked, so there was nothing saved. */ }
}
/** Keeps the best. `less` is for times, where a smaller number wins. True when this one is a new best. */
export function offerBest(round: string, value: number, less: boolean): boolean {
  const old = arenaSaved().best[round];
  if (old !== undefined && (less ? value >= old : value <= old)) return false;
  saveArena({ best: { ...arenaSaved().best, [round]: value } });
  return true;
}

/* ------------------------------------------------------------ keys */

/** The keys that work each control now. A key somebody chose is taken away from whatever had it. */
export function arenaKeys(): Record<Control, readonly string[]> {
  const mine = arenaSaved().keys, taken = new Set(Object.values(mine));
  return Object.fromEntries(CONTROLS.map((c) => [c, mine[c] ? [mine[c]] : FIRST_KEYS[c].filter((k) => !taken.has(k))])) as unknown as Record<Control, readonly string[]>;
}
/** Gives a control a key. A control left with none takes the old one, so everything still has a key. */
export function setArenaKey(control: Control, key: string): boolean {
  if (PAGE_KEYS.includes(key)) return false;
  const old = arenaKeys()[control][0]!, keys = { ...arenaSaved().keys };
  for (const c of CONTROLS) if (c !== control && arenaKeys()[c].every((k) => k === key)) keys[c] = old;
  keys[control] = key;
  saveArena({ keys });
  return true;
}
/** With two people at one keyboard the left hand side is player 1's and the right hand side is player 2's.
    Both cases of each key are listed, because player 1 may be holding Shift. */
export const LEFT_KEYS = { ...FIRST_KEYS, left_up: ['w'], left_down: ['s'], right_left: ['q'], right_right: ['e'] } as Readonly<Record<Control, readonly string[]>>;
const none = Object.fromEntries(Object.keys(FIRST_KEYS).map((c) => [c, []])) as unknown as Record<Control, readonly string[]>;
export const RIGHT_KEYS: Readonly<Record<Control, readonly string[]>> = { ...none, left_up: ['ArrowUp'], left_down: ['ArrowDown'], left_left: ['ArrowLeft'], left_right: ['ArrowRight'], right_left: [',', '<'], right_right: ['.', '>'], right_trigger: ['/', '?'], left_trigger: ["'", '"'] };
/** A program that works each side with its own stick has the right stick on the up and down arrows, as in the lessons. */
export const tankKeys = (): Record<Control, readonly string[]> => { const k = arenaKeys(), not = (c: Control) => k[c].filter((x) => x !== 'ArrowUp' && x !== 'ArrowDown'); return { ...k, left_up: not('left_up'), left_down: not('left_down'), right_up: ['ArrowUp'], right_down: ['ArrowDown'] }; };
export const resetArenaKeys = (): void => saveArena({ keys: {} });
