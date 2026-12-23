import { withoutComments } from '../../club/facts';
import type { GamepadState } from '../../sim/simulation';
import type { Control } from '../../progress/driveStore';
import type { PadButton, PadOptions } from '../club/pad';

/* Which controls the learner's code reads, and how each one is named and drawn. */

const NAMES: Record<PadButton, string> = {
  a: 'A', b: 'B', x: 'X', y: 'Y', left_bumper: 'Left bumper', right_bumper: 'Right bumper',
  left_trigger: 'Left trigger', right_trigger: 'Right trigger',
  dpad_up: 'D-pad up', dpad_down: 'D-pad down', dpad_left: 'D-pad left', dpad_right: 'D-pad right',
};
const ALWAYS: readonly PadButton[] = ['left_bumper', 'right_bumper', 'a', 'b', 'x', 'y'];
export const CONTROL_NAMES: Record<Control, string> = {
  left_up: 'Left stick forward', left_down: 'Left stick back', left_left: 'Left stick left', left_right: 'Left stick right',
  right_up: 'Right stick forward', right_down: 'Right stick back', right_left: 'Right stick left', right_right: 'Right stick right',
  ...NAMES,
};

/** gamepad1.a, or the kind that answers once: gamepad1.aWasPressed(). */
export function readsInput(source: string, input: keyof GamepadState): boolean {
  const pressed = input.replace(/_(\w)/g, (_, c: string) => c.toUpperCase());
  return new RegExp(`\\.\\s*(?:${input}\\b|${pressed}Was(?:Pressed|Released)\\b)`).test(withoutComments(source));
}

export const keyName = (k: string): string => (k === ' ' ? 'Space' : k.startsWith('Arrow') ? `${k.slice(5)} arrow` : k.length === 1 ? k.toUpperCase() : k);

export function padFor(source: string, keys: Record<Control, string>, onPush: (input: keyof GamepadState) => void): PadOptions {
  const taken = new Set(Object.values(keys));
  /** The arrow keys work the left stick too, unless they were given another job. */
  const both = (key: string, arrow: string) => (taken.has(arrow) ? key : [key, arrow]);
  const four = (side: 'left' | 'right') => (['up', 'left', 'down', 'right'] as const).map((d) => keyName(keys[`${side}_${d}`])).join(' ');
  const extra = (Object.keys(NAMES) as PadButton[]).filter((b) => !ALWAYS.includes(b) && readsInput(source, b));
  return {
    exact: true,
    onPush,
    sticks: [
      { side: 'left', label: 'Left stick', sideways: true, hint: four('left'), keys: { up: both(keys.left_up, 'ArrowUp'), down: both(keys.left_down, 'ArrowDown'), left: both(keys.left_left, 'ArrowLeft'), right: both(keys.left_right, 'ArrowRight') } },
      { side: 'right', label: 'Right stick', sideways: true, hint: four('right'), keys: { up: keys.right_up, down: keys.right_down, left: keys.right_left, right: keys.right_right } },
    ],
    buttons: [...ALWAYS, ...extra].map((b) => ({ key: b, label: NAMES[b], code: keys[b], hint: keyName(keys[b]) })),
  };
}
