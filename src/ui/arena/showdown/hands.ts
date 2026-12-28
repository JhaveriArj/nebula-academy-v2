import { arenaSaved } from '../../../progress/arenaStore';
import type { Hands } from '../../../sim/showdown/game';
import { readPad, type PadKind, type PadLike } from '../pads';

/* Who is holding what. Two halves of a keyboard, any number of controllers, and touch. A device joins when somebody
   presses a button on it. Keys are read by their place on the keyboard, and every press counts, even a very short one. */

export type Device = 'left' | 'right' | 'touch' | `pad${number}`;
export type Move = 'left' | 'right' | 'up' | 'down' | 'go' | 'back';
type Job = 'launch' | 'boost' | 'power';
type Way = 'up' | 'down' | 'left' | 'right';

const KEYS: Record<'left' | 'right', Record<Way | Job, readonly string[]>> = {
  left: { up: ['KeyW'], down: ['KeyS'], left: ['KeyA'], right: ['KeyD'], launch: ['KeyF', 'Space'], boost: ['KeyG'], power: ['KeyH'] },
  right: { up: ['ArrowUp'], down: ['ArrowDown'], left: ['ArrowLeft'], right: ['ArrowRight'], launch: ['Slash', 'Enter'], boost: ['Period', 'ShiftRight'], power: ['Comma'] },
};
/** What to draw for each button. The shapes are for a controller that has shapes on it. */
export interface Names { move: string; launch: string; boost: string; power: string }
const NAMES: Record<'left' | 'right' | 'touch' | PadKind, Names> = {
  left: { move: 'W A S D', launch: 'F', boost: 'G', power: 'H' }, right: { move: '← ↑ ↓ →', launch: '/', boost: '.', power: ',' }, touch: { move: 'Stick', launch: '1', boost: '2', power: '3' },
  xbox: { move: 'Stick', launch: 'A', boost: 'X', power: 'Y' }, logitech: { move: 'Stick', launch: 'A', boost: 'X', power: 'Y' }, playstation: { move: 'Stick', launch: '✕', boost: '□', power: '△' },
};
const JOBS: readonly Job[] = ['launch', 'boost', 'power'];
const none = (): Hands => ({ x: 0, z: 0, launch: false, boost: false, power: false });

export interface Holding {
  /** Call once a picture, before anything is read. */
  poll(): void;
  read(d: Device, alone: boolean): Hands;
  /** Every device that pressed a button or a way since the last picture. */
  pressed(): readonly { device: Device; move: Move }[];
  names(d: Device): Names;
  here(d: Device): boolean;
  rumble(d: Device, strong: number, ms: number): void;
  /** For touch: the stick, and which buttons are down. */
  touch: Hands;
  menu(): boolean;
  /** Presses are for the game and not for the page. */
  on: boolean;
  destroy(): void;
}

export function createHolding(): Holding {
  const down = new Set<string>(), tapped = new Set<string>(), touch = none(), pads = new Map<number, { now: Hands; was: Hands; kind: PadKind; menu: boolean }>();
  let list: { device: Device; move: Move }[] = [], waiting: typeof list = [], menu = false, menuWas = false;
  const known = new Map<string, { device: 'left' | 'right'; what: Way | Job }>();
  for (const d of ['left', 'right'] as const) for (const [what, codes] of Object.entries(KEYS[d]) as [Way | Job, readonly string[]][]) for (const code of codes) known.set(code, { device: d, what });
  const move = (w: Way | Job): Move | null => (w === 'launch' ? 'go' : w === 'boost' ? 'back' : w === 'power' ? null : w);
  const out: Holding = {
    on: true, touch,
    poll() {
      list = waiting; waiting = [];
      let any = false;
      const all = typeof navigator.getGamepads === 'function' ? navigator.getGamepads() : [];
      for (const g of all) {
        if (!g?.connected || g.buttons.length < 8) continue;
        const { state: s, menu: m, kind } = readPad(g as unknown as PadLike, {}, { dead: Math.max(0.14, arenaSaved().feel.dead), bend: 0.2, swap: false }), old = pads.get(g.index);
        const dx = (s.dpad_right ? 1 : 0) - (s.dpad_left ? 1 : 0), dz = (s.dpad_down ? 1 : 0) - (s.dpad_up ? 1 : 0);
        const now: Hands = { x: s.left_stick_x || dx, z: s.left_stick_y || dz, launch: s.a || s.right_trigger > 0.35, boost: s.x || s.b || s.right_bumper, power: s.y || s.left_bumper || s.left_trigger > 0.35 }, was = old?.now ?? none(), device: Device = `pad${g.index}`;
        for (const j of JOBS) if (now[j] && !was[j]) list.push({ device, move: j === 'boost' ? 'back' : 'go' });
        for (const [k, less, more] of [['x', 'left', 'right'], ['z', 'up', 'down']] as const) if (Math.abs(now[k]) > 0.6 && Math.abs(was[k]) <= 0.6) list.push({ device, move: now[k] > 0 ? more : less });
        pads.set(g.index, { now, was, kind, menu: m });
        any ||= m;
      }
      menu ||= any && !menuWas; menuWas = any;
    },
    read(d, alone) {
      if (d === 'touch') return { ...touch };
      if (d !== 'left' && d !== 'right') return { ...(pads.get(Number(d.slice(3)))?.now ?? none()) };
      const is = (w: Way | Job) => (alone ? (['left', 'right'] as const) : [d]).some((h) => KEYS[h][w].some((c) => down.has(c) || tapped.has(c)));
      const x = (is('right') ? 1 : 0) - (is('left') ? 1 : 0), z = (is('down') ? 1 : 0) - (is('up') ? 1 : 0), k = x && z ? Math.SQRT1_2 : 1;
      const got = { x: x * k, z: z * k, launch: is('launch'), boost: is('boost'), power: is('power') };
      // A press and a lift between two pictures still counts, once.
      for (const h of alone ? (['left', 'right'] as const) : [d]) for (const codes of Object.values(KEYS[h])) for (const c of codes) tapped.delete(c);
      return got;
    },
    pressed: () => list,
    names: (d) => (d === 'left' || d === 'right' || d === 'touch' ? NAMES[d] : NAMES[pads.get(Number(d.slice(3)))?.kind ?? 'xbox']),
    here: (d) => !d.startsWith('pad') || !!navigator.getGamepads?.()[Number(d.slice(3))]?.connected,
    rumble(d, strong, ms) { if (d.startsWith('pad')) void navigator.getGamepads?.()[Number(d.slice(3))]?.vibrationActuator?.playEffect?.('dual-rumble', { duration: ms, strongMagnitude: Math.min(1, strong), weakMagnitude: Math.min(1, strong * 1.3) }).catch(() => undefined); },
    menu() { const m = menu; menu = false; return m; },
    destroy() { removeEventListener('keydown', press); removeEventListener('keyup', lift); removeEventListener('blur', forget); document.removeEventListener('visibilitychange', forget); },
  };
  function press(e: KeyboardEvent): void {
    if (e.metaKey || e.ctrlKey || e.altKey || !out.on || document.querySelector('dialog[open]')) return;
    if (e.code === 'Escape' || e.code === 'KeyP') { if (!e.repeat) menu = true; e.preventDefault(); return; }
    const k = known.get(e.code), at = e.target as HTMLElement;
    if (!k) return;
    // Somebody moving round by Tab still presses the page's own buttons with Space and Enter.
    if ((e.code === 'Space' || e.code === 'Enter') && at.matches?.('button:focus-visible, a:focus-visible')) return;
    e.preventDefault();
    if (e.repeat) return;
    down.add(e.code); tapped.add(e.code);
    const m = move(k.what);
    waiting.push({ device: k.device, move: m ?? 'go' });
  }
  function lift(e: KeyboardEvent): void { down.delete(e.code); }
  function forget(): void { down.clear(); tapped.clear(); Object.assign(touch, none()); }
  addEventListener('keydown', press); addEventListener('keyup', lift); addEventListener('blur', forget); document.addEventListener('visibilitychange', forget);
  return out;
}
