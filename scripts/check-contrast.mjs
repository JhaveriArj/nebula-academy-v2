#!/usr/bin/env node
/* Measures the contrast pairs docs/DESIGN.md commits to, straight from theme.css, in both
   the light page and the dark page. DESIGN.md promises >=4.5:1 for text "measured in CI,
   not eyeballed". This is that. */
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../src/ui/theme.css', import.meta.url), 'utf8');

const block = (selector) => {
  const start = css.indexOf(selector);
  if (start < 0) throw new Error(`theme.css has no ${selector} block`);
  const open = css.indexOf('{', start);
  return css.slice(open, css.indexOf('}', open));
};
const read = (text) => {
  const out = {};
  for (const m of text.matchAll(/--([a-z0-9-]+):\s*(#[0-9A-Fa-f]{6})/g)) out[m[1]] = m[2];
  return out;
};

const light = read(block(':root {'));
const dark = { ...light, ...read(block(":root[data-theme='dark'] {")) };

const chan = (h) => h.slice(1).match(/../g).map((x) => parseInt(x, 16) / 255);
const lin = (c) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
const lum = (h) => {
  const [r, g, b] = chan(h).map(lin);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const ratio = (a, b) => {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

/* [foreground, background, minimum, what it is used for]. Checked in both modes. */
const PAGE = [
  ...['page', 'panel', 'inset'].flatMap((ground) => [
    ['ink', ground, 4.5, `text on ${ground}`],
    ['ink-2', ground, 4.5, `secondary text on ${ground}`],
    ['flare-ink', ground, 4.5, `a link on ${ground}`],
    ['pass', ground, 4.5, `it worked, on ${ground}`],
    ['confused', ground, 4.5, `the robot got confused, on ${ground}`],
    ['focus', ground, 3.0, `the focus ring on ${ground}`],
  ]),
  ['on-flare', 'flare', 4.5, 'text on the main button, code on the running line'],
  ['on-flare', 'flare-press', 4.5, 'text on the main button, under the pointer'],
  ['line-strong', 'panel', 3.0, "a control's edge"],
  ['line-strong', 'page', 3.0, "a control's edge"],
  ['panel', 'ink', 4.5, 'a chosen setting'],
  ['panel', 'confused', 4.5, 'the line number in an error'],
  ...['code-text', 'code-word', 'code-number', 'code-string', 'code-type', 'code-note', 'code-gutter'].map((c) => [c, 'code', 4.5, 'code']),
];

/* Always dark, in both modes. */
const SPACE = [
  ...['sky-ink', 'sky-ink-2', 'dark-pass', 'dark-confused', 'dark-flare', 'dark-word', 'dark-number', 'dark-string', 'dark-type', 'dark-note', 'flare'].flatMap((c) => [[c, 'sky', 4.5, 'on space'], [c, 'sky-2', 4.5, 'on raised space']]),
];

let bad = 0;
let count = 0;
const check = (mode, t, fg, bg, min, why) => {
  count++;
  if (!t[fg] || !t[bg]) {
    console.log(`FAIL  [${mode}] missing token --${!t[fg] ? fg : bg} in theme.css`);
    bad++;
    return;
  }
  const r = ratio(t[fg], t[bg]);
  const ok = r >= min;
  console.log(`${ok ? 'ok  ' : 'FAIL'}  [${mode}] ${fg} on ${bg}  ${r.toFixed(2)}:1  (min ${min})  ${why}`);
  if (!ok) bad++;
};

for (const [mode, t] of [['light', light], ['dark', dark]]) {
  for (const pair of [...PAGE, ...SPACE]) check(mode, t, ...pair);
}
if (bad) {
  console.error(`\ncontrast: ${bad} pair(s) wrong. See docs/DESIGN.md.`);
  process.exit(1);
}
console.log(`\ncontrast: ${count} pairs ok.`);
