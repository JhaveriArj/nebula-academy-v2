import type { PadButton } from '../ui/club/pad';

/* What the Drive page remembers, in this browser only. It is kept apart from lesson progress, so it
   is never in a saved progress file and never sent to a class. */

export type Stick = 'up' | 'down' | 'left' | 'right';
export type Control = `${'left' | 'right'}_${Stick}` | PadButton;
export type Slot = 'free' | '1' | '2' | '3' | '4' | '5';
interface Saved { code: Partial<Record<Slot, string>>; keys: Partial<Record<Control, string>>; earned: number | null; done: Slot[] }

export const FIRST_KEYS: Readonly<Record<Control, string>> = {
  left_up: 'w', left_down: 's', left_left: 'a', left_right: 'd',
  right_up: 'i', right_down: 'k', right_left: 'j', right_right: 'l',
  a: ' ', b: 'b', x: 'x', y: 'y', left_bumper: 'q', right_bumper: 'e', left_trigger: 'z', right_trigger: 'c',
  dpad_up: '1', dpad_down: '2', dpad_left: '3', dpad_right: '4',
};
const SLOTS: readonly Slot[] = ['free', '1', '2', '3', '4', '5'];
const KEY = 'nebula.drive.v1';
const MAX_CODE = 40_000;

let cache: Saved | null = null;

/** Takes only known fields of the right kind, so an edited or half-written save cannot break the page. */
export function readDrive(raw: unknown): Saved {
  const out: Saved = { code: {}, keys: {}, earned: null, done: [] };
  if (typeof raw !== 'object' || raw === null) return out;
  const { code, keys, earned, done } = raw as Record<string, unknown>;
  for (const slot of SLOTS) {
    const text = (code as Record<string, unknown> | undefined)?.[slot];
    if (typeof text === 'string' && text.length <= MAX_CODE) out.code[slot] = text;
    if (Array.isArray(done) && done.includes(slot)) out.done.push(slot);
  }
  for (const c of Object.keys(FIRST_KEYS) as Control[]) {
    const k = (keys as Record<string, unknown> | undefined)?.[c];
    if (typeof k === 'string' && k.length > 0 && k.length <= 20) out.keys[c] = k;
  }
  // A best saved as `best` counted 10 points the player did not make, so it is not read.
  if (typeof earned === 'number' && Number.isInteger(earned) && earned >= 0) out.earned = earned;
  return out;
}

function load(): Saved {
  if (cache) return cache;
  try { cache = readDrive(JSON.parse(localStorage.getItem(KEY) ?? 'null')); } catch { cache = readDrive(null); }
  return cache;
}
function save(): void {
  try { localStorage.setItem(KEY, JSON.stringify(load())); } catch { /* Full or blocked. This visit still works. */ }
}

export const driveCode = (slot: Slot): string | null => load().code[slot] ?? null;
export function setDriveCode(slot: Slot, text: string): void { if (text.length <= MAX_CODE) { load().code[slot] = text; save(); } }
export const driveKeys = (): Record<Control, string> => ({ ...FIRST_KEYS, ...load().keys });
/** Gives a control a key. The control that had it takes the old one, so no two share. */
export function setDriveKey(control: Control, key: string): void {
  const now = driveKeys();
  const other = (Object.keys(now) as Control[]).find((c) => c !== control && now[c] === key);
  if (other) load().keys[other] = now[control];
  load().keys[control] = key;
  save();
}
export function resetDriveKeys(): void { load().keys = {}; save(); }
export const bestScore = (): number | null => load().earned;
/** True when this is a new best. */
export function offerScore(points: number): boolean {
  const best = load().earned;
  if (best !== null && points <= best) return false;
  load().earned = points;
  save();
  return true;
}
export const challengeDone = (slot: Slot): boolean => load().done.includes(slot);
export function markChallenge(slot: Slot): void { if (!challengeDone(slot)) { load().done.push(slot); save(); } }
export function clearDrive(): void {
  cache = null;
  try { localStorage.removeItem(KEY); } catch { /* Blocked, so there was nothing saved. */ }
}
