import { FIRST_FEEL, type Feel, type PadButton } from '../../progress/arenaStore';
import { emptyGamepad, type GamepadState } from '../../sim/simulation';

/* Real controllers, turned into an FTC gamepad. Most arrive in the browser's "standard" layout. Two do not on
   some computers: a Logitech F310 with its back switch on D, and a PlayStation pad in some browsers. Both number
   their buttons the same way. */

export type PadKind = 'xbox' | 'playstation' | 'logitech';
export interface PadLike { id: string; mapping: string; axes: readonly number[]; buttons: readonly { pressed: boolean; value: number }[] }
export interface PadRead { state: GamepadState; menu: boolean; view: boolean; used: boolean; kind: PadKind }

export const padKind = (id: string): PadKind => (/054c|playstation|dualsense|dualshock/i.test(id) ? 'playstation' : /046d|logitech|f310|f710/i.test(id) ? 'logitech' : 'xbox');
/** Nothing near the middle, gentle after that, and full at the end. */
export const gentle = (v = 0, dead = FIRST_FEEL.dead, bend = FIRST_FEEL.bend): number => { const a = Math.abs(v); if (a < dead) return 0; const k = Math.min(1, (a - dead) / (1 - dead)); return Math.sign(v) * k * (1 - bend + bend * k); };

const STANDARD = { a: 0, b: 1, x: 2, y: 3, lb: 4, rb: 5, lt: 6, rt: 7, view: 8, menu: 9, rx: 2, ry: 3 } as const;
const OTHER = { a: 1, b: 2, x: 0, y: 3, lb: 4, rb: 5, lt: 6, rt: 7, view: 8, menu: 9, rx: 2, ry: 5 } as const;

/** `mine` moves a job to another button, by the number the browser gives it. */
export function readPad(g: PadLike, mine: Partial<Record<PadButton, number>> = {}, feel: Feel = FIRST_FEEL): PadRead {
  const kind = padKind(g.id), at = g.mapping === 'standard' || kind === 'xbox' ? STANDARD : OTHER;
  const on = (n: number) => g.buttons[n]?.pressed === true;
  const s = emptyGamepad();
  const soft = (v: number | undefined) => gentle(v, feel.dead, feel.bend), one = [soft(g.axes[0]), soft(g.axes[1])] as const, two = [soft(g.axes[at.rx]), soft(g.axes[at.ry] ?? g.axes[3])] as const;
  [s.left_stick_x, s.left_stick_y] = feel.swap ? two : one;
  [s.right_stick_x, s.right_stick_y] = feel.swap ? one : two;
  Object.assign(s, { a: on(at.a), b: on(at.b), x: on(at.x), y: on(at.y), left_bumper: on(at.lb), right_bumper: on(at.rb) });
  s.left_trigger = g.buttons[at.lt]?.value ?? 0; s.right_trigger = g.buttons[at.rt]?.value ?? 0;
  if (at === STANDARD) Object.assign(s, { dpad_up: on(12), dpad_down: on(13), dpad_left: on(14), dpad_right: on(15) });
  else {
    // The D-pad is one number that goes round like a clock, and is past 1 when nothing is pushed.
    const hat = g.axes[9];
    if (hat !== undefined && hat <= 1.01) { const n = Math.round(((hat + 1) * 7) / 2); Object.assign(s, { dpad_up: n === 7 || n <= 1, dpad_right: n >= 1 && n <= 3, dpad_down: n >= 3 && n <= 5, dpad_left: n >= 5 && n <= 7 }); }
  }
  for (const [job, n] of Object.entries(mine)) { const b = g.buttons[n]; if (job === 'left_trigger' || job === 'right_trigger') s[job] = b?.value || (b?.pressed ? 1 : 0); else (s as unknown as Record<string, boolean>)[job] = b?.pressed === true; }
  const sticks = [s.left_stick_x, s.left_stick_y, s.right_stick_x, s.right_stick_y];
  return { state: s, menu: on(at.menu), view: on(at.view), used: sticks.some((v) => Math.abs(v) > 0.2) || g.buttons.some((b) => b.pressed), kind };
}
