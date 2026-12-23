import { svg } from './dom';

/** The mascot's head, small, inside a line of text or the Go deeper map. */
export function mascotHead(size = 28): SVGElement {
  return svg('svg', { class: 'mascot-head', viewBox: '0 0 96 96', width: String(size), height: String(size), 'aria-hidden': 'true', focusable: 'false' },
    svg('image', { href: `${import.meta.env.BASE_URL}art/logo-head-96.webp`, width: '96', height: '96' }));
}
