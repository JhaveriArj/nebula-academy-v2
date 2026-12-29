import { arenaSaved, MOST_BUILDS, saveArena } from '../../../progress/arenaStore';
import { buildOf, GEARS, INTAKES, LAUNCHERS, MAKES, MOST_BALLAST, PAINTS, readSpec, statsOf, STOCK, type Gear, type Intake, type Launcher, type Paint, type Spec, type Stats } from '../../../sim/arena/builds';
import { el, mount } from '../../dom';
import type { Ctx } from '../ctx';
import { button, choice, slider, toggle, top } from '../parts';
import { startDrill } from './practice';
import { robotNow, robotWords, setRobot } from '../setup';

/* The Garage: pick a robot, change its parts, and see what each change does to it. */

const NAMES = {
  gear: { fast: 'Fast, 435 rpm', even: 'Middle, 312 rpm', strong: 'Strong, 223 rpm' } as Record<Gear, string>,
  intake: { narrow: 'Narrow', middle: 'Middle', wide: 'Wide' } as Record<Intake, string>,
  launcher: { simple: 'Simple', steady: 'Steady', rapid: 'Rapid', double: 'Two side by side' } as Record<Launcher, string>,
};
/** What each bar shows, and the numbers at its two ends. */
const BARS: readonly { name: string; of: (s: Stats) => number; from: number; to: number; says: (v: number) => string; less?: true }[] = [
  { name: 'Top speed', of: (s) => s.speed, from: 0.8, to: 2.4, says: (v) => `${v.toFixed(1)} m/s` },
  { name: 'Getting up to speed', of: (s) => s.quick, from: 0.4, to: 0.1, says: (v) => `${v.toFixed(2)} s`, less: true },
  { name: 'Pushing', of: (s) => s.push, from: 40, to: 180, says: (v) => `${Math.round(v)} N` },
  { name: 'Shots that go in', of: (s) => s.accuracy, from: 0.5, to: 1, says: (v) => `${Math.round(v * 100)}%` },
  { name: 'Launching', of: (s) => s.rate, from: 1.5, to: 5, says: (v) => `${v.toFixed(1)} balls a second` },
  { name: 'Pick-up width', of: (s) => s.width, from: 20, to: 45, says: (v) => `${Math.round(v)} cm` },
  { name: 'Weight', of: (s) => s.kg, from: 8, to: 19, says: (v) => `${v.toFixed(1)} kg` },
  { name: 'Lifting the arm', of: (s) => s.arm, from: 1.5, to: 0.5, says: (v) => `${v.toFixed(1)} s`, less: true },
];

export function garage(c: Ctx): void {
  const list = el('div', { class: 'robots', role: 'group', 'aria-label': 'Robots' }), parts = el('div', { class: 'garage-parts' }), bars = el('dl', { class: 'bars' }), builds = el('div', { class: 'builds' }), title = el('h2'), says = el('p');
  let shown: string | null = null;
  const change = (now: Spec) => { setRobot(now); paint(); };
  function show(spec: Spec): void {
    const key = JSON.stringify(spec);
    if (key === shown) return;
    shown = key;
    c.stage.begin({ mode: 'garage', id: 'free', picks: { make: spec.make, make2: 'quick', level: 'easy', spec }, change: { start: { x: -1.15, z: 1.22, heading: 0.5 }, loose: [], preload: 0 }, drive: '', help: false, slide: false, seed: 1 });
  }
  function paint(): void {
    const spec = robotNow(), stock = STOCK[spec.make], now = statsOf(buildOf(spec)), was = statsOf(buildOf(stock)), w = robotWords(spec.make), changed = (Object.keys(stock) as (keyof Spec)[]).some((k) => spec[k] !== stock[k]), s = arenaSaved();
    show(spec);
    mount(list, ...MAKES.map((m) => el('button', { type: 'button', 'aria-pressed': String(m === spec.make), onclick: () => change(STOCK[m]) }, el('strong', { text: robotWords(m).name }), el('span', { text: robotWords(m).role }))));
    title.textContent = `${w.name}${changed ? ', changed' : ''}`; says.textContent = w.says;
    const names = <T extends string>(all: readonly T[], of: Record<T, string>) => all.map((id) => ({ id, name: of[id] }));
    const put = (more: Partial<Spec>) => change({ ...spec, ...more });
    mount(parts,
      choice<Spec['drive']>('Wheels', [{ id: 'mecanum', name: 'Mecanum' }, { id: 'tank', name: 'Tank' }], () => spec.drive, (drive) => put({ drive })),
      choice('Gears', names(GEARS, NAMES.gear), () => spec.gear, (gear) => put({ gear })),
      choice('Pick-up', names(INTAKES, NAMES.intake), () => spec.intake, (intake) => put({ intake })),
      choice('Launcher', names(LAUNCHERS, NAMES.launcher), () => spec.launcher, (launcher) => put({ launcher, ...(launcher === 'double' ? { turret: false } : {}) })),
      toggle('Turning launcher', spec.launcher === 'double' ? 'Two launchers do not fit on it.' : 'Aims without turning the robot. It adds weight up high.', () => spec.turret, (turret) => put({ turret, ...(turret && spec.launcher === 'double' ? { launcher: 'steady' as const } : {}) })),
      toggle('Fast arm', 'Lifts NECTAR to a FLOWER in about half the time.', () => spec.lift, (lift) => put({ lift })),
      slider('Extra weight', 0, MOST_BALLAST, 1, spec.ballast, (ballast) => { setRobot({ ...robotNow(), ballast }); drawBars(); }, (v) => `${v} kg`),
      paints('Color', spec.paint, (paint) => put({ paint })), paints('Trim', spec.trim, (trim) => put({ trim })),
      changed ? button('Put the parts back', () => change(stock)) : null);
    drawBars(now, was);
    const mine = s.builds.map((b, i) => ({ i, name: b.name, spec: readSpec(b.spec) })).filter((b) => b.spec);
    // The site has no boxes to type in, so a build gets the robot's name and the next free number.
    const save = () => { let n = 1; while (s.builds.some((b) => b.name === `${w.name} ${n}`)) n++; saveArena({ builds: [...s.builds, { name: `${w.name} ${n}`, spec: robotNow() }] }); paint(); };
    mount(builds, el('h2', { text: 'Your builds' }), mine.length ? el('ul', {}, ...mine.map((b) => el('li', {}, el('button', { type: 'button', class: 'build', 'aria-pressed': String(JSON.stringify(b.spec) === JSON.stringify(spec)), text: b.name, onclick: () => change(b.spec!) }), button('Delete', () => c.ask(`Delete ${b.name}?`, 'This build goes away from this browser.', { text: 'Delete it', go: () => { saveArena({ builds: arenaSaved().builds.filter((_, i) => i !== b.i) }); paint(); } }, { text: 'Keep it', main: true }), false, { 'aria-label': `Delete ${b.name}` })))) : el('p', { text: 'Save a robot here to pick it before a match. Builds stay in this browser.' }), s.builds.length >= MOST_BUILDS ? el('p', { text: `You have ${MOST_BUILDS} builds, which is as many as fit. Delete one to make room.` }) : el('div', { class: 'row' }, button('Save this build', save)));
  }
  function drawBars(now = statsOf(buildOf(robotNow())), was = statsOf(buildOf(STOCK[robotNow().make]))): void {
    const part = (b: typeof BARS[number], v: number) => Math.max(0.03, Math.min(1, (v - b.from) / (b.to - b.from)));
    mount(bars, ...BARS.map((b) => {
      const v = b.of(now), old = b.of(was), p = part(b, v), q = part(b, old), diff = v - old, small = Math.abs(diff) < 0.005 * Math.abs(old);
      // For most of these more is better. Weight is neither, so it gets no colour.
      const tone = small || b.name === 'Weight' ? '' : (b.less ? diff < 0 : diff > 0) ? 'is-up' : 'is-down';
      return el('div', { class: tone }, el('dt', { text: b.name }), el('dd', {}, el('span', { class: 'bar', 'aria-hidden': 'true' }, el('i', { style: `width:${(Math.min(p, q) * 100).toFixed(1)}%` }), small ? null : el('b', { style: `left:${(Math.min(p, q) * 100).toFixed(1)}%;width:${(Math.abs(p - q) * 100).toFixed(1)}%` })), el('span', { text: `${b.says(v)}${small ? '' : `, was ${b.says(old).split(' ')[0]}`}` })));
    }));
  }
  const paints = (label: string, now: Paint, set: (p: Paint) => void) => el('div', { class: 'choose', role: 'group', 'aria-label': label }, el('h3', { text: label }), el('div', { class: 'swatches' }, ...PAINTS.map((p) => el('button', { type: 'button', 'data-paint': p, 'aria-label': p, title: p, 'aria-pressed': String(p === now), onclick: () => set(p) }))));
  const sheet = c.sheet('side', 'Garage', top('Garage', { text: 'Back', go: () => c.go('hub') }), list, el('div', { class: 'garage-name' }, title, says), bars, parts, builds,
    el('p', { class: 'small', text: 'Speed and pushing are worked out from real motor numbers. Weights and how much shots spread are our guesses. Every robot here is our own design and starts inside the 18 inch limit.' }),
    el('div', { class: 'sheet-foot' }, button('Try it in free drive', () => { c.go('practice'); startDrill(c, 'free'); }, true)));
  sheet.classList.add('has-foot');
  paint();
}
