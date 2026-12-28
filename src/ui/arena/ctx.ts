import type { Moment, Tape } from '../../sim/arena/game';
import type { Plan, Stage } from './stage';

/* What every screen of the arena may ask the page for. */

export type Section = 'hub' | 'play' | 'showdown' | 'practice' | 'garage' | 'lab';
/** How much of the window a screen takes. The field shows in the rest. */
export type Size = 'hub' | 'side' | 'wide' | 'lab' | 'results';
export interface Playing {
  plan: Plan;
  /** When it has ended and every ball has stopped. */
  over(): void;
  /** Where Quit goes, and what it says. */
  quit: { text: string; go(): void };
  /** Leave this out when it cannot be started again, as in an event. */
  again?: () => void;
  /** More buttons for the Pause card. */
  more?: () => HTMLElement[];
}
export interface Ctx {
  stage: Stage;
  /** Goes to a section, as a step that the browser's Back button undoes. */
  go(to: Section): void;
  /** Puts a screen over the field. */
  sheet(size: Size, name: string, ...nodes: (Node | null | false)[]): HTMLElement;
  /** Takes the screen away and plays. */
  play(p: Playing): void;
  /** Keeps the screen for afterwards, and shows these moments again. */
  watch(moments: readonly Moment[], pace?: number): void;
  /** Plays a match that was saved, then calls `done`. */
  tape(t: Tape, done: () => void): void;
  /** A card that asks for one thing. It closes when a button is pressed. */
  ask(title: string, body: string | HTMLElement, ...buttons: { text: string; go?: () => void; main?: boolean }[]): void;
  settings(): void;
  /** Shows the field with nobody playing. */
  backdrop(): void;
  /** Takes away the sheet and everything that was open, to show something of its own over the field. */
  clear(): void;
  /** Java that was recorded, on its way to the Code Lab. */
  recorded: string | null;
  /** What the Code Lab opens with. */
  open: { program: string } | null;
  /** Leaves the online room, when there is one. */
  online: (() => void) | null;
  /** Runs once, when this screen goes away. */
  leave(f: () => void): void;
}
