import { el, svg } from '../dom';

/* How far the robot has turned, over the corner of the field. Zero is up, and left goes up, the
   same as on the robot. The orange mark is where the lesson wants it. */

export function createDial(target: number): { element: HTMLElement; show(deg: number): void } {
  const at = (deg: number, r: number) => { const a = (-deg * Math.PI) / 180; return `${50 + r * Math.sin(a)} ${50 - r * Math.cos(a)}`; };
  const hand = svg('g', {}, svg('path', { d: 'M50 16 L58 34 H42 Z', class: 'dial-hand' }), svg('rect', { x: 41, y: 36, width: 18, height: 24, rx: 3, class: 'dial-robot' }));
  const swept = svg('path', { class: 'dial-swept', d: '' });
  const number = el('strong', { text: '0°' });
  const element = el('div', { class: 'dial', role: 'img', 'aria-label': 'How far the robot has turned' },
    svg('svg', { viewBox: '0 0 100 100', 'aria-hidden': 'true' },
      svg('circle', { cx: 50, cy: 50, r: 44, class: 'dial-ring' }), swept,
      ...Array.from({ length: 8 }, (_, i) => svg('path', { d: `M${at(i * 45, 44)} L${at(i * 45, i % 2 ? 40 : 37)}`, class: 'dial-tick' })),
      svg('path', { d: `M${at(target, 48)} L${at(target, 34)}`, class: 'dial-target' }), hand),
    el('p', {}, el('span', { text: 'Turned ' }), number));
  return {
    element,
    show(deg) {
      // The simulator goes from -180 to 180, and a left turn reads better as a plus.
      const d = deg <= -179.5 ? deg + 360 : deg;
      hand.setAttribute('transform', `rotate(${-d} 50 50)`);
      swept.setAttribute('d', Math.abs(d) < 1 ? '' : `M50 50 L${at(0, 44)} A44 44 0 ${Math.abs(d) > 180 ? 1 : 0} ${d > 0 ? 0 : 1} ${at(d, 44)} Z`);
      const text = `${Math.round(d)}°`;
      if (number.textContent !== text) number.textContent = text;
    },
  };
}
