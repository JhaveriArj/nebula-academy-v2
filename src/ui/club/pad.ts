import { emptyGamepad, type GamepadState } from '../../sim/simulation';
import { el } from '../dom';

/* A controller on the screen, worked by touch, mouse, keyboard or a real gamepad. Pushing a stick
   forward gives -1, as on the real one, so the code a learner writes here is the code they need. */

type Stick = 'left' | 'right';
type Button = 'right_bumper' | 'left_bumper' | 'a';
export interface PadOptions {
  sticks: { side: Stick; label: string; sideways?: boolean; keys: { up: string; down: string; left?: string; right?: string }; hint: string }[];
  buttons: { key: Button; label: string; code: string; hint: string }[];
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

export function createPad(options: PadOptions): Pad {
  const down = new Set<string>();
  const touch: Record<Stick, { x: number; y: number }> = { left: { x: 0, y: 0 }, right: { x: 0, y: 0 } };
  const held = new Set<Button>();
  const thumbs = new Map<Stick, HTMLElement>();
  const pushers = new Map<Button, HTMLElement>();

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
    return el('div', { class: 'pad-stick' }, base, el('p', {}, el('strong', { text: label }), el('span', { class: 'pad-keys', text: hint })));
  });

  const buttons = options.buttons.map(({ key, label, hint }) => {
    const b = el('button', { type: 'button', class: 'pad-press', 'aria-pressed': 'false' }, el('strong', { text: label }), el('span', { class: 'pad-keys', text: hint }));
    pushers.set(key, b);
    b.addEventListener('pointerdown', (e) => { b.setPointerCapture(e.pointerId); held.add(key); e.preventDefault(); });
    for (const n of ['pointerup', 'pointercancel', 'lostpointercapture', 'blur'] as const) b.addEventListener(n, () => held.delete(key));
    b.addEventListener('keydown', (e) => { if (e.key === 'Enter') held.add(key); });
    b.addEventListener('keyup', (e) => { if (e.key === 'Enter') held.delete(key); });
    b.addEventListener('contextmenu', (e) => e.preventDefault());
    return b;
  });

  const mine = new Set([...options.sticks.flatMap((s) => Object.values(s.keys)), ...options.buttons.map((b) => b.code)]);
  const name = (e: KeyboardEvent) => (e.key.length === 1 ? e.key.toLowerCase() : e.key);
  const typing = (e: KeyboardEvent) => (e.target as HTMLElement).closest?.('.cm-editor, input, textarea, dialog') !== null;
  const press = (e: KeyboardEvent) => { if (!mine.has(name(e)) || typing(e) || e.metaKey || e.ctrlKey || e.altKey) return; down.add(name(e)); e.preventDefault(); };
  const lift = (e: KeyboardEvent) => { if (down.delete(name(e))) e.preventDefault(); };
  const forget = () => { down.clear(); held.clear(); };
  addEventListener('keydown', press);
  addEventListener('keyup', lift);
  addEventListener('blur', forget);

  let state = emptyGamepad();
  function read(): GamepadState {
    state = emptyGamepad();
    const real = typeof navigator.getGamepads === 'function' ? [...navigator.getGamepads()].find((p) => p?.connected) ?? null : null;
    const dead = (v = 0) => (Math.abs(v) < 0.08 ? 0 : v);
    options.sticks.forEach(({ side, keys, sideways }, i) => {
      const axis = side === 'left' ? 0 : 2;
      let y = touch[side].y || (down.has(keys.down) ? 1 : 0) - (down.has(keys.up) ? 1 : 0) || dead(real?.axes[axis + 1]);
      let x = sideways ? touch[side].x || (keys.right && down.has(keys.right) ? 1 : 0) - (keys.left && down.has(keys.left) ? 1 : 0) || dead(real?.axes[axis]) : 0;
      // The arrow pad on a real controller drives the first stick too.
      if (i === 0 && real) { y ||= (real.buttons[13]?.pressed ? 1 : 0) - (real.buttons[12]?.pressed ? 1 : 0); if (sideways) x ||= (real.buttons[15]?.pressed ? 1 : 0) - (real.buttons[14]?.pressed ? 1 : 0); }
      state[`${side}_stick_y`] = y;
      state[`${side}_stick_x`] = x;
      // Percent of the thumb, which is a fixed part of the base, so any size of stick works.
      thumbs.get(side)!.style.transform = `translate(${x * THUMB_TRAVEL}%, ${y * THUMB_TRAVEL}%)`;
    });
    const place: Record<Button, number[]> = { right_bumper: [5, 7], left_bumper: [4, 6], a: [0, 1, 2, 3] };
    for (const { key, code } of options.buttons) {
      state[key] = held.has(key) || down.has(code) || place[key].some((n) => real?.buttons[n]?.pressed);
      pushers.get(key)!.setAttribute('aria-pressed', String(state[key]));
    }
    return state;
  }

  return {
    element: el('div', { class: 'pad' }, ...sticks, el('div', { class: 'pad-buttons' }, ...buttons)),
    read,
    busy: () => options.sticks.some((s) => state[`${s.side}_stick_x`] !== 0 || state[`${s.side}_stick_y`] !== 0) || options.buttons.some((b) => state[b.key]),
    destroy() { removeEventListener('keydown', press); removeEventListener('keyup', lift); removeEventListener('blur', forget); },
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
