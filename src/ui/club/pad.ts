import { emptyGamepad, type ButtonName, type GamepadState } from '../../sim/simulation';
import { el } from '../dom';

/* A controller on the screen, worked by touch, mouse, keyboard or a real gamepad. Pushing a stick
   forward gives -1, as on the real one, so the code a learner writes here is the code they need. */

type Stick = 'left' | 'right';
export type PadButton = Exclude<ButtonName, 'start' | 'back'> | 'left_trigger' | 'right_trigger';
/** One key, or a few that do the same. */
type Key = string | readonly string[];
export interface PadOptions {
  sticks: { side: Stick; label: string; sideways?: boolean; keys: { up: Key; down: Key; left?: Key; right?: Key }; hint: string }[];
  buttons: { key: PadButton; label: string; code: string; hint: string }[];
  /** Every button on a real controller is itself. Without this, any of its main buttons works the one on the screen. */
  exact?: boolean;
  /** Driver help: keys build up to full push instead of jumping there, and a real stick is gentler near the middle. */
  soft?: () => boolean;
  /** Something was pushed that was at rest a moment ago. */
  onPush?: (input: keyof GamepadState) => void;
}
export interface Pad {
  element: HTMLElement;
  read(): GamepadState;
  /** True while anything is being pushed. */
  busy(): boolean;
  destroy(): void;
}

/** How far the thumb slides: this part of the base's width, or this percent of its own. */
const REACH_PART = 0.3;
const THUMB_TRAVEL = 65;
const pushed = (v: number | boolean): boolean => (typeof v === 'number' ? Math.abs(v) > 0.4 : v);

/** Where each button is on a standard gamepad, as browsers number them. */
const PLACES: Record<PadButton, number> = {
  a: 0, b: 1, x: 2, y: 3, left_bumper: 4, right_bumper: 5, left_trigger: 6, right_trigger: 7,
  dpad_up: 12, dpad_down: 13, dpad_left: 14, dpad_right: 15,
};
/** For lessons, where one button on the screen should answer to whatever the learner finds first. */
const LENIENT: Partial<Record<PadButton, number[]>> = { right_bumper: [5, 7], left_bumper: [4, 6], a: [0, 1, 2, 3] };

export function createPad(options: PadOptions): Pad {
  const down = new Set<string>();
  const touch: Record<Stick, { x: number; y: number }> = { left: { x: 0, y: 0 }, right: { x: 0, y: 0 } };
  const held = new Set<PadButton>();
  const thumbs = new Map<Stick, HTMLElement>();
  const pushers = new Map<PadButton, HTMLElement>();

  const sticks = options.sticks.map(({ side, label, hint, sideways }) => {
    const thumb = el('span', { class: 'pad-thumb', 'aria-hidden': 'true' });
    thumbs.set(side, thumb);
    const base = el('div', { class: 'pad-base', role: 'img', 'aria-label': `${label}. Drag it, or hold ${hint}.` }, thumb);
    const move = (e: PointerEvent) => {
      const b = base.getBoundingClientRect();
      const REACH = b.width * REACH_PART;
      const at = (v: number) => Math.max(-1, Math.min(1, v / REACH));
      touch[side] = { x: sideways ? at(e.clientX - b.left - b.width / 2) : 0, y: at(e.clientY - b.top - b.height / 2) };
    };
    const let_go = () => { touch[side] = { x: 0, y: 0 }; };
    base.addEventListener('pointerdown', (e) => { base.setPointerCapture(e.pointerId); move(e); e.preventDefault(); });
    base.addEventListener('pointermove', (e) => { if (base.hasPointerCapture(e.pointerId)) move(e); });
    for (const n of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) base.addEventListener(n, let_go);
    return el('div', { class: 'pad-stick', 'data-input': side }, base, el('p', {}, el('strong', { text: label }), el('span', { class: 'pad-keys', text: hint })));
  });

  const buttons = options.buttons.map(({ key, label, hint }) => {
    const b = el('button', { type: 'button', class: 'pad-press', 'data-input': key, 'aria-pressed': 'false' }, el('strong', { text: label }), el('span', { class: 'pad-keys', text: hint }));
    pushers.set(key, b);
    b.addEventListener('pointerdown', (e) => { b.setPointerCapture(e.pointerId); held.add(key); e.preventDefault(); });
    for (const n of ['pointerup', 'pointercancel', 'lostpointercapture', 'blur'] as const) b.addEventListener(n, () => held.delete(key));
    b.addEventListener('keydown', (e) => { if (e.key === 'Enter') held.add(key); });
    b.addEventListener('keyup', (e) => { if (e.key === 'Enter') held.delete(key); });
    b.addEventListener('contextmenu', (e) => e.preventDefault());
    return b;
  });

  const mine = new Set([...options.sticks.flatMap((s) => Object.values(s.keys).flat()), ...options.buttons.map((b) => b.code)]);
  const name = (e: KeyboardEvent) => (e.key.length === 1 ? e.key.toLowerCase() : e.key);
  const typing = (e: KeyboardEvent) => !!(e.target as HTMLElement).closest?.('.cm-editor, input, textarea, dialog');
  /** Someone moving through the page by keyboard still needs the space bar to press its buttons. */
  const pressing = (e: KeyboardEvent) => e.key === ' ' && (e.target as HTMLElement).matches?.('button:not(.pad-press):focus-visible, summary:focus-visible');
  const press = (e: KeyboardEvent) => {
    if (!mine.has(name(e)) || pressing(e) || e.metaKey || e.ctrlKey || e.altKey) return;
    if (typing(e)) {
      // Held since before they clicked into the code: it still drives, and must not type wwwww.
      if (e.repeat && down.has(name(e))) e.preventDefault();
      return;
    }
    down.add(name(e));
    e.preventDefault();
  };
  const lift = (e: KeyboardEvent) => { if (down.delete(name(e))) e.preventDefault(); };
  const forget = () => { down.clear(); held.clear(); touch.left = { x: 0, y: 0 }; touch.right = { x: 0, y: 0 }; };
  const isDown = (k?: Key) => (k === undefined ? false : typeof k === 'string' ? down.has(k) : k.some((one) => down.has(one)));
  addEventListener('keydown', press);
  addEventListener('keyup', lift);
  addEventListener('blur', forget);
  document.addEventListener('visibilitychange', forget);

  /* How far each key has built up. A quarter of a second to full, and half that to let go. */
  const built = new Map<string, number>();
  let readAt = 0;
  let sinceLast = 0;
  const RISE_MS = 250;
  const FALL_MS = 120;
  function build(axis: string, want: number): number {
    if (!options.soft?.()) { built.delete(axis); return want; }
    const now = built.get(axis) ?? 0;
    // Pushing the other way lets go of the old way first, at the quicker rate.
    const letting = want === 0 || Math.sign(want) === -Math.sign(now);
    const step = sinceLast / (letting ? FALL_MS : RISE_MS);
    const next = now < want ? Math.min(want, now + step) : Math.max(want, now - step);
    built.set(axis, next);
    return next;
  }
  /** Small pushes do less, so slow driving is easy to hold. Full push is still full. */
  const gentle = (v: number): number => (options.soft?.() ? v * (0.4 + 0.6 * Math.abs(v)) : v);

  let state = emptyGamepad();
  function read(): GamepadState {
    const before = state;
    const now = performance.now();
    sinceLast = Math.min(100, now - readAt);
    readAt = now;
    state = emptyGamepad();
    const real = typeof navigator.getGamepads === 'function' ? [...navigator.getGamepads()].find((p) => p?.connected) ?? null : null;
    const dead = (v = 0) => (Math.abs(v) < 0.08 ? 0 : v);
    options.sticks.forEach(({ side, keys, sideways }, i) => {
      const axis = side === 'left' ? 0 : 2;
      let y = touch[side].y || build(`${side}y`, (isDown(keys.down) ? 1 : 0) - (isDown(keys.up) ? 1 : 0)) || gentle(dead(real?.axes[axis + 1]));
      let x = sideways ? touch[side].x || build(`${side}x`, (isDown(keys.right) ? 1 : 0) - (isDown(keys.left) ? 1 : 0)) || gentle(dead(real?.axes[axis])) : 0;
      // The arrow pad on a real controller drives the first stick too.
      if (i === 0 && real && !options.exact) { y ||= (real.buttons[13]?.pressed ? 1 : 0) - (real.buttons[12]?.pressed ? 1 : 0); if (sideways) x ||= (real.buttons[15]?.pressed ? 1 : 0) - (real.buttons[14]?.pressed ? 1 : 0); }
      state[`${side}_stick_y`] = y;
      state[`${side}_stick_x`] = x;
      // Percent of the thumb, which is a fixed part of the base, so any size of stick works.
      thumbs.get(side)!.style.transform = `translate(${x * THUMB_TRAVEL}%, ${y * THUMB_TRAVEL}%)`;
    });
    const onReal = (n: number) => real?.buttons[n]?.pressed === true;
    for (const [key, n] of Object.entries(PLACES) as [PadButton, number][]) {
      const code = options.buttons.find((b) => b.key === key)?.code;
      const on = held.has(key) || isDown(code) || (options.exact ? onReal(n) : code !== undefined && (LENIENT[key] ?? [n]).some(onReal));
      if (key === 'left_trigger' || key === 'right_trigger') state[key] = on ? real?.buttons[n]?.value || 1 : 0;
      else state[key] = on;
      pushers.get(key)?.setAttribute('aria-pressed', String(on));
    }
    if (options.onPush) for (const input of Object.keys(state) as (keyof GamepadState)[]) if (pushed(state[input]) && !pushed(before[input])) options.onPush(input);
    return state;
  }

  return {
    element: el('div', { class: 'pad' }, ...sticks, el('div', { class: 'pad-buttons' }, ...buttons)),
    read,
    busy: () => options.sticks.some((s) => state[`${s.side}_stick_x`] !== 0 || state[`${s.side}_stick_y`] !== 0) || options.buttons.some((b) => pushed(state[b.key])),
    destroy() { removeEventListener('keydown', press); removeEventListener('keyup', lift); removeEventListener('blur', forget); document.removeEventListener('visibilitychange', forget); },
  };
}

/** Two sticks and the right bumper, for lesson 8. */
export const TWO_STICKS: PadOptions = {
  sticks: [
    { side: 'left', label: 'Left stick', keys: { up: 'w', down: 's' }, hint: 'W and S keys' },
    { side: 'right', label: 'Right stick', keys: { up: 'ArrowUp', down: 'ArrowDown' }, hint: 'Up and down keys' },
  ],
  buttons: [{ key: 'right_bumper', label: 'Right bumper', code: ' ', hint: 'Space bar' }],
};
