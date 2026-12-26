import { withoutComments } from '../../club/facts';
import type { Control, PadButton } from '../../progress/arenaStore';
import type { GamepadState } from '../../sim/simulation';

/* Which controls a program reads, and what each one is called. */

export const CONTROL_NAMES: Record<Control, string> = {
  left_up: 'Left stick up', left_down: 'Left stick down', left_left: 'Left stick left', left_right: 'Left stick right',
  right_up: 'Right stick up', right_down: 'Right stick down', right_left: 'Right stick left', right_right: 'Right stick right',
  right_trigger: 'Right trigger', left_trigger: 'Left trigger', right_bumper: 'Right bumper', left_bumper: 'Left bumper',
  a: 'A', b: 'B', x: 'X', y: 'Y', dpad_up: 'D-pad up', dpad_down: 'D-pad down', dpad_left: 'D-pad left', dpad_right: 'D-pad right',
};
export const BUTTONS: readonly PadButton[] = ['a', 'b', 'x', 'y', 'left_bumper', 'right_bumper', 'left_trigger', 'right_trigger', 'dpad_up', 'dpad_down', 'dpad_left', 'dpad_right'];

/** gamepad1.a, or the kind that answers once: gamepad1.aWasPressed(). */
export function readsInput(source: string, input: keyof GamepadState): boolean {
  const pressed = input.replace(/_(\w)/g, (_, c: string) => c.toUpperCase());
  return new RegExp(`\\.\\s*(?:${input}\\b|${pressed}Was(?:Pressed|Released)\\b)`).test(withoutComments(source));
}
export const keyName = (k: string): string => (k === ' ' ? 'Space' : k.startsWith('Arrow') ? { Up: '↑', Down: '↓', Left: '←', Right: '→' }[k.slice(5)] ?? k : k.length === 1 ? k.toUpperCase() : k);

/** Launch and Slow each work one button: the triggers for the first program here, or A and the left bumper for
    a program that launches with A, as the lessons do. */
export interface Jobs { launch: PadButton; slow: PadButton; /** Other buttons the program reads. */ more: PadButton[]; /** Sticks it reads. */ sticks: { left: boolean; right: boolean };
  /** Each stick works the wheels on its own side. */ tank: boolean; /** A lesson's program: only what it reads is on show. */ lesson: boolean; uses: { launch: boolean; slow: boolean } }
export function jobsOf(source: string, lesson = false): Jobs {
  const has = (b: keyof GamepadState) => readsInput(source, b);
  const launch: PadButton = !has('right_trigger') && has('a') ? 'a' : 'right_trigger';
  const slow: PadButton = !has('left_trigger') && (launch === 'a' || has('left_bumper')) ? 'left_bumper' : 'left_trigger';
  return { launch, slow, more: BUTTONS.filter((b) => b !== launch && b !== slow && has(b)), sticks: { left: has('left_stick_x') || has('left_stick_y'), right: has('right_stick_x') || has('right_stick_y') },
    tank: has('left_stick_y') && has('right_stick_y') && !has('left_stick_x') && !has('right_stick_x'), lesson, uses: { launch: has(launch), slow: has(slow) } };
}
