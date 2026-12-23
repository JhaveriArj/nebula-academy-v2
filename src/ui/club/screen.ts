import type { SimFrame } from '../../sim/simulation';
import { el } from '../dom';

/** What the code sends to the driver with telemetry, over the corner of the field. Hidden until it sends something. */
export function createScreen(): { element: HTMLElement; show(frame: SimFrame | null): void } {
  const lines = el('pre', {});
  const element = el('div', { class: 'driver-screen', hidden: true }, el('p', { text: "Driver's screen" }), lines);
  return {
    element,
    show(frame) {
      const text = (frame?.telemetry ?? []).map((t) => (t.key ? `${t.key}: ${t.value}` : t.value)).join('\n');
      if (lines.textContent === text) return;
      lines.textContent = text;
      element.hidden = !text;
    },
  };
}
