import { arenaSaved, type Control, type PadButton } from '../../progress/arenaStore';
import { emptyGamepad, type GamepadState } from '../../sim/simulation';
import { el } from '../dom';
import { gentle, readPad, type PadKind } from './pads';
import { CONTROL_NAMES, type Jobs } from './reads';

/* Keyboard, controller and touch, turned into one FTC gamepad for the Java to read. Each is tuned on its
   own: keys ease in over a tenth of a second, sticks are gentle near the middle, thumbs get big targets. */

const nameOf = (e: KeyboardEvent) => (e.key.length === 1 ? e.key.toLowerCase() : e.key);
export type HandKind = 'keys' | PadKind | 'touch';

export interface Hands {
  touch: HTMLElement;
  read(): GamepadState;
  /** Something is being pushed now. */
  busy(): boolean;
  /** What the player used last, so the words on the screen name the right control. */
  kind(): HandKind;
  /** What Launch and Slow press, and which other buttons this program needs. */
  jobs(j: Jobs): void;
  /** What the running program does with each control. */
  readonly now: Jobs;
  /** This round has FLOWERS to reach, so touch gets the arm's buttons. */
  arm(on: boolean): void;
  /** Call after somebody changes a key. */
  keysChanged(): void;
  rumble(strong: number, ms: number): void;
  /** Buttons on a controller that work the page and not the robot. */
  onMenu(f: () => void): void;
  onCamera(f: () => void): void;
  /** D-pad up, when the program does not read it. */
  onSend(f: () => void): void;
  destroy(): void;
}

export function createHands(options: {
  listening: () => boolean;
  keys: () => Record<Control, readonly string[]>;
  /** Which controller is mine, counting from 0. */
  pad?: () => number;
}): Hands {
  const { listening } = options;
  const down = new Set<Control>();
  let mine = new Map<string, Control>();
  const keysChanged = () => { mine = new Map(Object.entries(options.keys()).flatMap(([c, ks]) => ks.map((k) => [k, c as Control] as const))); down.clear(); };
  keysChanged();
  let jobs: Jobs = { launch: 'right_trigger', slow: 'left_trigger', more: [], sticks: { left: true, right: true }, tank: false, lesson: false, uses: { launch: true, slow: true } };
  let kind: HandKind = matchMedia('(pointer: coarse)').matches && !matchMedia('(any-pointer: fine)').matches ? 'touch' : 'keys';
  const busyWith = (t: EventTarget | null) => !!(t as HTMLElement | null)?.closest?.('.cm-editor, input, textarea, dialog');
  const press = (e: KeyboardEvent) => {
    const name = mine.get(nameOf(e));
    if (!name || e.metaKey || e.ctrlKey || e.altKey || !listening() || busyWith(e.target)) return;
    // Somebody moving round the page by keyboard still needs Space to press its buttons.
    if (e.key === ' ' && (e.target as HTMLElement).matches?.('button:focus-visible, a:focus-visible, summary:focus-visible')) return;
    down.add(name);
    kind = 'keys';
    e.preventDefault();
  };
  const lift = (e: KeyboardEvent) => { const n = mine.get(nameOf(e)); if (n) down.delete(n); };
  const forget = () => { down.clear(); for (const s of [drive, spin]) s.x = s.y = 0; held.clear(); };

  /* ---- touch */
  const drive = { x: 0, y: 0 }, spin = { x: 0, y: 0 };
  const held = new Set<PadButton | 'launch' | 'slow'>();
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
  const hold = (what: PadButton | 'launch' | 'slow', text: string) => {
    const b = el('button', { type: 'button', class: `arena-hold is-${what}`, text });
    b.addEventListener('pointerdown', (e) => { b.setPointerCapture(e.pointerId); held.add(what); kind = 'touch'; e.preventDefault(); });
    for (const n of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) b.addEventListener(n, () => held.delete(what));
    b.addEventListener('contextmenu', (e) => e.preventDefault());
    return b;
  };
  let arm = false;
  const holds = el('div', { class: 'arena-holds' });
  const paintHolds = () => {
    held.clear();
    touch.querySelectorAll('.arena-stick').forEach((s, i) => { const name = jobs.tank ? ['Left wheels', 'Right wheels'][i]! : ['Drive', 'Turn'][i]!; s.setAttribute('aria-label', name); s.querySelector('.arena-stick-name')!.textContent = name; });
    // The first program's other buttons are switches a thumb can do without. Your own program may need them.
    const more = jobs.launch === 'right_trigger' ? (arm ? jobs.more.filter((b) => b === 'a' || b === 'b') : []) : jobs.more.slice(0, 3);
    holds.replaceChildren(...more.map((b) => hold(b, arm && b === 'a' ? 'Lift' : arm && b === 'b' ? 'Let go' : CONTROL_NAMES[b])), ...(jobs.lesson && !jobs.uses.launch ? [] : [hold('launch', 'Launch')]), ...(jobs.lesson && !jobs.uses.slow ? [] : [hold('slow', 'Slow')]));
  };
  const touch = el('div', { class: 'arena-touch' }, stick(drive, 'Drive', 'left'), holds, stick(spin, 'Turn', 'right'));
  paintHolds();

  addEventListener('keydown', press);
  addEventListener('keyup', lift);
  addEventListener('blur', forget);
  document.addEventListener('visibilitychange', forget);

  /* Keys start at a third at once, so the robot answers straight away, and are full a tenth of a second later. */
  const built = new Map<string, number>();
  let readAt = performance.now();
  let since = 0;
  const RISE_MS = 150, FALL_MS = 60, KICK = 0.34;
  function build(axis: string, less: Control, more: Control): number {
    const want = (down.has(more) ? 1 : 0) - (down.has(less) ? 1 : 0);
    const now = built.get(axis) ?? 0;
    let next: number;
    if (want === 0) next = Math.sign(now) * Math.max(0, Math.abs(now) - since / FALL_MS);
    else if (Math.sign(now) !== Math.sign(want)) next = want * KICK;
    else next = Math.sign(want) * Math.min(1, Math.abs(now) + since / RISE_MS);
    built.set(axis, next);
    return next;
  }

  let menu = () => undefined as void, camera = () => undefined as void, send = () => undefined as void;
  let was = { menu: false, view: false, up: false };
  let state = emptyGamepad();
  const real = () => (typeof navigator.getGamepads === 'function' ? [...navigator.getGamepads()].filter((p) => p?.connected && p.buttons.length > 9)[options.pad?.() ?? 0] ?? null : null);
  /** Pushing the launch or slow control also counts as the button this program listens to. */
  function lend(s: GamepadState): void {
    if (jobs.launch === 'a') s.a ||= s.right_trigger > 0.2; else if (s.a && !jobs.more.includes('a')) s.right_trigger = 1;
    if (jobs.slow === 'left_bumper') s.left_bumper ||= s.left_trigger > 0.2;
  }
  return {
    touch,
    read() {
      const now = performance.now();
      since = Math.min(60, now - readAt);
      readAt = now;
      let s = emptyGamepad();
      const g = real();
      if (g) {
        const p = readPad(g, arenaSaved().pad, arenaSaved().feel);
        if (p.used) kind = p.kind;
        if (p.menu && !was.menu) menu();
        if (p.view && !was.view) camera();
        if (p.state.dpad_up && !was.up && listening() && !jobs.more.includes('dpad_up')) send();
        was = { ...p, up: p.state.dpad_up };
        if (listening()) s = p.state;
      }
      if (!listening()) { built.clear(); return (state = emptyGamepad()); }
      let kx = build('lx', 'left_left', 'left_right'), ky = build('ly', 'left_up', 'left_down');
      // Two keys at once are no faster than one.
      const long = Math.hypot(kx, ky);
      if (long > 1) { kx /= long; ky /= long; }
      s.left_stick_x ||= kx || gentle(drive.x, 0.06);
      s.left_stick_y ||= ky || gentle(drive.y, 0.06);
      s.right_stick_x ||= build('rx', 'right_left', 'right_right') || gentle(spin.x, 0.06);
      s.right_stick_y ||= build('ry', 'right_up', 'right_down') || (jobs.sticks.right ? gentle(spin.y, 0.2) : 0);
      // A program with one stick turns with it, so the arrows and the Turn circle work that one.
      if (!jobs.sticks.right) s.left_stick_x ||= s.right_stick_x;
      for (const c of down) {
        if (c === 'left_trigger' || c === 'right_trigger') s[c] = 1;
        else if (!c.startsWith('left_') && !c.startsWith('right_') || c.endsWith('bumper')) (s as unknown as Record<string, boolean>)[c] = true;
      }
      for (const h of held) {
        if (h === 'launch') s.right_trigger = 1;
        else if (h === 'slow') s.left_trigger = 1;
        else if (h === 'left_trigger' || h === 'right_trigger') s[h] = 1;
        else (s as unknown as Record<string, boolean>)[h] = true;
      }
      lend(s);
      return (state = s);
    },
    busy: () => Object.values(state).some((v) => (typeof v === 'number' ? Math.abs(v) > 0.1 : v)),
    kind: () => kind,
    get now() { return jobs; },
    jobs(j) { jobs = j; paintHolds(); },
    arm(on) { arm = on; paintHolds(); },
    keysChanged,
    rumble(strong, ms) {
      if (kind === 'keys' || kind === 'touch') return;
      void real()?.vibrationActuator?.playEffect?.('dual-rumble', { duration: ms, strongMagnitude: strong, weakMagnitude: Math.min(1, strong * 1.4) }).catch(() => undefined);
    },
    onMenu(f) { menu = f; },
    onCamera(f) { camera = f; },
    onSend(f) { send = f; },
    destroy() { removeEventListener('keydown', press); removeEventListener('keyup', lift); removeEventListener('blur', forget); document.removeEventListener('visibilitychange', forget); },
  };
}
