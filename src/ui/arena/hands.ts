import { emptyGamepad, type GamepadState } from '../../sim/simulation';
import { el } from '../dom';

/* Keyboard, controller and touch, turned into one FTC gamepad for the Java to read. Each is tuned on its
   own: keys ease in over a tenth of a second, sticks are gentle near the middle, thumbs get big targets. */

export const KEYS = {
  up: ['w', 'ArrowUp'], down: ['s', 'ArrowDown'], left: ['a'], right: ['d'], turnLeft: ['q', 'ArrowLeft'], turnRight: ['e', 'ArrowRight'],
  launch: [' '], slow: ['Shift'], spit: ['x'], pickup: ['r'], field: ['f'], aim: ['t'],
} as const;
type Name = keyof typeof KEYS;
const MINE = new Map<string, Name>(Object.entries(KEYS).flatMap(([n, ks]) => ks.map((k) => [k, n as Name] as const)));
const nameOf = (e: KeyboardEvent) => (e.key.length === 1 ? e.key.toLowerCase() : e.key);

export interface Hands {
  touch: HTMLElement;
  read(): GamepadState;
  /** Something is being pushed now. */
  busy(): boolean;
  /** What the player used last, so the words on the screen name the right control. */
  kind(): 'keys' | 'xbox' | 'playstation' | 'touch';
  rumble(strong: number, ms: number): void;
  /** Buttons on a controller that work the page and not the robot. */
  onMenu(f: () => void): void;
  onCamera(f: () => void): void;
  destroy(): void;
}

export function createHands(listening: () => boolean): Hands {
  const down = new Set<Name>();
  let kind: ReturnType<Hands['kind']> = matchMedia('(pointer: coarse)').matches && !matchMedia('(any-pointer: fine)').matches ? 'touch' : 'keys';
  const busyWith = (t: EventTarget | null) => !!(t as HTMLElement | null)?.closest?.('.cm-editor, input, textarea, dialog');
  const press = (e: KeyboardEvent) => {
    const name = MINE.get(nameOf(e));
    if (!name || e.metaKey || e.ctrlKey || e.altKey || !listening() || busyWith(e.target)) return;
    // Somebody moving round the page by keyboard still needs Space to press its buttons.
    if (e.key === ' ' && (e.target as HTMLElement).matches?.('button:focus-visible')) return;
    down.add(name);
    kind = 'keys';
    e.preventDefault();
  };
  const lift = (e: KeyboardEvent) => { const n = MINE.get(nameOf(e)); if (n) down.delete(n); };
  const forget = () => { down.clear(); for (const s of [drive, spin]) s.x = s.y = 0; held.clear(); };

  /* ---- touch */
  const drive = { x: 0, y: 0 }, spin = { x: 0, y: 0 };
  const held = new Set<'launch' | 'slow'>();
  const stick = (at: { x: number; y: number }, label: string, side: string) => {
    const thumb = el('span', { class: 'arena-thumb' });
    const base = el('div', { class: `arena-stick is-${side}`, role: 'img', 'aria-label': label }, thumb, el('span', { class: 'arena-stick-name', text: label }));
    const move = (e: PointerEvent) => {
      const b = base.getBoundingClientRect(), reach = b.width * 0.36;
      let x = (e.clientX - b.left - b.width / 2) / reach, y = (e.clientY - b.top - b.height / 2) / reach;
      const long = Math.hypot(x, y);
      if (long > 1) { x /= long; y /= long; }
      at.x = x; at.y = y;
      thumb.style.transform = `translate(${x * 75}%, ${y * 75}%)`;
      kind = 'touch';
    };
    base.addEventListener('pointerdown', (e) => { base.setPointerCapture(e.pointerId); move(e); e.preventDefault(); });
    base.addEventListener('pointermove', (e) => { if (base.hasPointerCapture(e.pointerId)) move(e); });
    for (const n of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) base.addEventListener(n, () => { at.x = at.y = 0; thumb.style.transform = ''; });
    return base;
  };
  const hold = (what: 'launch' | 'slow', text: string) => {
    const b = el('button', { type: 'button', class: `arena-hold is-${what}`, text });
    b.addEventListener('pointerdown', (e) => { b.setPointerCapture(e.pointerId); held.add(what); kind = 'touch'; e.preventDefault(); });
    for (const n of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) b.addEventListener(n, () => held.delete(what));
    b.addEventListener('contextmenu', (e) => e.preventDefault());
    return b;
  };
  const touch = el('div', { class: 'arena-touch' }, stick(drive, 'Drive', 'left'), el('div', { class: 'arena-holds' }, hold('launch', 'Launch'), hold('slow', 'Slow')), stick(spin, 'Turn', 'right'));

  addEventListener('keydown', press);
  addEventListener('keyup', lift);
  addEventListener('blur', forget);
  document.addEventListener('visibilitychange', forget);

  /* Keys start at a third at once, so the robot answers straight away, and are full a tenth of a second later. */
  const built = new Map<string, number>();
  let readAt = performance.now();
  let since = 0;
  const RISE_MS = 150, FALL_MS = 60, KICK = 0.34;
  function build(axis: string, want: number): number {
    const now = built.get(axis) ?? 0;
    let next: number;
    if (want === 0) next = Math.sign(now) * Math.max(0, Math.abs(now) - since / FALL_MS);
    else if (Math.sign(now) !== Math.sign(want)) next = want * KICK;
    else next = Math.sign(want) * Math.min(1, Math.abs(now) + since / RISE_MS);
    built.set(axis, next);
    return next;
  }
  const gentle = (v = 0, dead = 0.09): number => { const a = Math.abs(v); if (a < dead) return 0; const k = (a - dead) / (1 - dead); return Math.sign(v) * k * (0.45 + 0.55 * k); };

  let menu = () => undefined as void, camera = () => undefined as void;
  let was = { menu: false, camera: false };
  let state = emptyGamepad();
  const real = () => (typeof navigator.getGamepads === 'function' ? [...navigator.getGamepads()].find((p) => p?.connected && p.buttons.length > 9) ?? null : null);
  return {
    touch,
    read() {
      const now = performance.now();
      since = Math.min(60, now - readAt);
      readAt = now;
      const s = emptyGamepad();
      const g = real();
      if (g) {
        const on = (n: number) => g.buttons[n]?.pressed === true;
        if (g.axes.some((a) => Math.abs(a) > 0.3) || g.buttons.some((b) => b.pressed)) kind = /054c|playstation|dualsense|dualshock/i.test(g.id) ? 'playstation' : 'xbox';
        if (on(9) && !was.menu) menu();
        if (on(8) && !was.camera) camera();
        was = { menu: on(9), camera: on(8) };
        if (listening()) {
          s.left_stick_x = gentle(g.axes[0]); s.left_stick_y = gentle(g.axes[1]); s.right_stick_x = gentle(g.axes[2]); s.right_stick_y = gentle(g.axes[3]);
          Object.assign(s, { a: on(0), b: on(1), x: on(2), y: on(3), left_bumper: on(4), right_bumper: on(5), dpad_up: on(12), dpad_down: on(13), dpad_left: on(14), dpad_right: on(15) });
          s.left_trigger = g.buttons[6]?.value ?? 0; s.right_trigger = g.buttons[7]?.value ?? 0;
          if (on(0)) s.right_trigger = 1;
        }
      }
      if (!listening()) { built.clear(); return (state = emptyGamepad()); }
      const pull = (a: Name, b: Name) => (down.has(b) ? 1 : 0) - (down.has(a) ? 1 : 0);
      let kx = build('x', pull('left', 'right')), ky = build('y', pull('up', 'down'));
      // Two keys at once are no faster than one.
      const long = Math.hypot(kx, ky);
      if (long > 1) { kx /= long; ky /= long; }
      s.left_stick_x ||= kx || gentle(drive.x, 0.06);
      s.left_stick_y ||= ky || gentle(drive.y, 0.06);
      s.right_stick_x ||= build('turn', pull('turnLeft', 'turnRight')) || gentle(spin.x, 0.06);
      if (down.has('launch') || held.has('launch')) s.right_trigger = 1;
      if (down.has('slow') || held.has('slow')) s.left_trigger = 1;
      s.left_bumper ||= down.has('spit'); s.right_bumper ||= down.has('pickup'); s.y ||= down.has('field'); s.x ||= down.has('aim');
      return (state = s);
    },
    busy: () => Object.values(state).some((v) => (typeof v === 'number' ? Math.abs(v) > 0.1 : v)),
    kind: () => kind,
    rumble(strong, ms) {
      if (kind !== 'xbox' && kind !== 'playstation') return;
      void real()?.vibrationActuator?.playEffect?.('dual-rumble', { duration: ms, strongMagnitude: strong, weakMagnitude: Math.min(1, strong * 1.4) }).catch(() => undefined);
    },
    onMenu(f) { menu = f; },
    onCamera(f) { camera = f; },
    destroy() { removeEventListener('keydown', press); removeEventListener('keyup', lift); removeEventListener('blur', forget); document.removeEventListener('visibilitychange', forget); },
  };
}
