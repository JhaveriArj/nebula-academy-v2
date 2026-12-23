import { svg } from './dom';

/* The mascot's head as a vector, for the header lockup. Redrawn from art-source/mascot-4x.png
   (the team's logo, cut out and scaled to 1108 px wide) in that file's coordinates, so it
   lines up with the character everywhere it appears. Colours come from the --mascot-* tokens
   in theme.css, through classes in app.css, so they stay the art's own in light and dark.

   The viewBox ends at the bottom of the visor: that edge is the head's baseline, and the
   header sets it on the wordmark's baseline. */

const VIEW_W = 1135;
const VIEW_H = 1080;

export function mascotHead(size = 28): SVGElement {
  return svg('svg', {
    class: 'mascot-head',
    viewBox: `-15 5 ${VIEW_W} ${VIEW_H}`,
    width: String(Math.round((size * VIEW_W) / VIEW_H)),
    height: String(size),
    'aria-hidden': 'true',
    focusable: 'false',
  },
    // Antennae: stalks, then the yellow tips (the same yellow as --star).
    svg('path', { class: 'mh-line-stroke', d: 'M105 180 L195 285 M905 150 L760 305' }),
    svg('circle', { class: 'mh-tip', cx: '70', cy: '128', r: '60' }),
    svg('circle', { class: 'mh-tip', cx: '955', cy: '95', r: '73' }),
    // The two fins behind the helmet.
    svg('path', { class: 'mh-fin', d: 'M290 88 L345 195 L262 228 Z' }),
    svg('path', { class: 'mh-fin', d: 'M872 432 L1100 245 L972 508 L978 578 L915 625 Z' }),
    // The visor, the ring inside it, eyes and highlights.
    svg('circle', { class: 'mh-rim', cx: '385', cy: '690', r: '378' }),
    svg('circle', { class: 'mh-ring', cx: '423', cy: '700', r: '318' }),
    svg('ellipse', { class: 'mh-eye', cx: '250', cy: '685', rx: '72', ry: '132' }),
    svg('circle', { class: 'mh-eye', cx: '595', cy: '695', r: '132' }),
    svg('circle', { class: 'mh-shine', cx: '248', cy: '585', r: '35' }),
    svg('circle', { class: 'mh-shine', cx: '543', cy: '608', r: '38' }),
    // The helmet sits over the top of the visor, with the block on its crown.
    svg('path', { class: 'mh-helmet', d: 'M28 528 L118 322 C250 215 420 185 560 185 C760 190 850 330 878 540 L550 420 L170 405 Z' }),
    svg('path', { class: 'mh-helmet', d: 'M385 105 L635 97 L665 182 L480 285 L320 248 Z' }),
    // The earpiece, in antenna yellow, on the side the character is facing.
    svg('ellipse', { class: 'mh-tip', cx: '850', cy: '735', rx: '103', ry: '183', transform: 'rotate(-8 850 735)' }),
  );
}
