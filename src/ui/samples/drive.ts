import content from '../../../content/samples/drive.json';
import words from '../../../content/drive/drive.json';
import shared from '../../../content/club/lines.json';
import START from '../../../content/samples/drive.java?raw';
import { explainLine } from '../../club/lines';
import { buildScene } from '../../club/run';
import type { Scene } from '../../club/types';
import type { FriendlyError } from '../../runtime/errorTranslator';
import { FREE_RIM } from '../../sim/drivetrain';
import type { Simulation, SimFrame } from '../../sim/simulation';
import { createCodeView } from '../club/codeView';
import { drive, type Drive } from '../club/drive';
import { createPad, type PadOptions } from '../club/pad';
import { createStage } from '../club/stage';
import { el, mount } from '../dom';

/* The new driving feel, on its own page, with a switch back to the old feel to compare. */

const SCENE = content.scene as Scene;
const WHEELS = [['frontLeft', 'Front left'], ['frontRight', 'Front right'], ['backLeft', 'Back left'], ['backRight', 'Back right']] as const;
/** Slip worth showing, m/s. */
const SPINNING = 0.12;

export function sampleDrive(): HTMLElement {
  let weight = true;
  let help = true;
  let live: Drive | null = null;
  let sim: Simulation = buildScene(SCENE);

  const button = (text: string, onclick: () => void, go = false) => el('button', { type: 'button', class: go ? 'btn btn-go' : 'btn', text, onclick });
  const toggle = (label: string, options: [string, boolean][], get: () => boolean, set: (v: boolean) => void) => {
    const picks = options.map(([text, value]) => el('button', { type: 'button', class: 'pick', text, 'aria-pressed': String(get() === value), onclick: () => { set(value); picks.forEach((b, i) => b.setAttribute('aria-pressed', String(options[i]![1] === value))); toField(); } }));
    return el('div', { class: 'pick-row', role: 'group', 'aria-label': label }, el('span', { text: label }), el('div', { class: 'picks' }, ...picks));
  };

  /* ---- code */
  const says = el('p', { class: 'explain-says', text: 'Tap any line of code to see what it does.' });
  const message = el('div', { class: 'message', 'aria-live': 'polite' });
  const code = createCodeView({
    label: 'Java code that drives the robot', foldAbove: 'waitForStart', onRun: () => start(),
    onLine: (n) => { const text = code.lineText(n); says.textContent = explainLine(text, content.lines, words.lines, shared) ?? (text.trim() ? 'This one is yours. Run it and see what the robot does.' : 'A blank line. It only makes the code easier to read.'); },
    onChange: () => { runButton.textContent = 'Run my new code'; runButton.classList.add('btn-go'); },
  });
  const runButton = button('Run my code', () => start());

  /* ---- controls */
  const options: PadOptions = {
    exact: true, soft: () => help,
    sticks: [
      { side: 'left', label: 'Drive and slide', sideways: true, hint: 'W A S D', keys: { up: 'w', down: 's', left: 'a', right: 'd' } },
      { side: 'right', label: 'Turn', sideways: true, hint: 'Left and right arrows', keys: { up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight' } },
    ],
    buttons: [{ key: 'right_bumper', label: 'Pick up', code: 'e', hint: 'E, hold' }, { key: 'a', label: 'Launch', code: ' ', hint: 'Space, hold' }],
  };
  const pad = createPad(options);

  /* ---- field */
  const stage = createStage(SCENE, sim.frame(), ['chase', 'angled', 'top']);
  const key = (...caps: string[]) => el('span', { class: 'caps' }, ...caps.map((c) => el('kbd', { text: c })));
  const how = el('div', { class: 'how' },
    el('div', { class: 'how-keys' },
      el('div', {}, el('span', { class: 'caps caps-wasd' }, ...['W', 'A', 'S', 'D'].map((c) => el('kbd', { text: c }))), el('span', { text: 'Drive and slide' })),
      el('div', {}, key('←', '→'), el('span', { text: 'Turn' })),
      el('div', {}, key('E'), el('span', { text: 'Pick up' })),
      el('div', {}, key('Space'), el('span', { text: 'Launch' })),
      el('div', {}, key('C'), el('span', { text: 'Camera' }))),
    el('p', { text: 'Press any of these to start. A real controller works too.' }));
  const speed = el('strong', { text: '0.0' });
  const volts = el('strong', { text: '12.8' });
  const held = el('strong', { text: '2' });
  const bars = WHEELS.map(([, name]) => el('span', { class: 'wheel', role: 'img', 'aria-label': name }, el('span', {})));
  const gauges = el('div', { class: 'gauges' },
    el('p', {}, speed, el('span', { text: 'm/s' })), el('p', {}, volts, el('span', { text: 'volts' })), el('p', {}, held, el('span', { text: 'of 4 balls' })),
    el('div', { class: 'wheels' }, ...bars), el('p', { class: 'gauges-note', text: 'Wheels' }));
  const deaf = el('p', { class: 'drive-flag', hidden: true, text: 'Your code is waiting in a sleep, so it is not reading the controls.' });
  const field = el('div', { class: 'drive-field', tabindex: '-1', role: 'group', 'aria-label': 'The field. Drive from here.' }, stage.element, gauges, how, deaf);
  const toField = () => field.focus({ preventScroll: true });
  field.addEventListener('pointerdown', (e) => { if (!(e.target as HTMLElement).closest('button')) toField(); });
  const onKey = (e: KeyboardEvent) => {
    if ((e.target as HTMLElement).closest?.('.cm-editor, input') || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key.toLowerCase() === 'c' && !e.repeat) stage.nextView();
  };
  addEventListener('keydown', onKey);
  code.element.addEventListener('keydown', (e) => { if (e.key === 'Escape') toField(); });

  let was: SimFrame | null = null;
  let pace = 0;
  let painted = 0;
  function show(f: SimFrame, path: { x: number; y: number }[]): void {
    if (pad.busy()) how.classList.add('is-gone');
    stage.show(f, path);
    if (was && f.t > was.t) pace += (Math.hypot(f.x - was.x, f.y - was.y) * 10 / (f.t - was.t) - pace) * 0.25;
    was = f;
    const inSight = f.game!.hives.red.raised === 'far';
    stage.showZone(true, inSight);
    WHEELS.forEach(([name], i) => {
      const spin = Math.min(1, Math.abs(sim.motor(name)!.wheelCmS) / 100 / FREE_RIM);
      const b = bars[i]!;
      (b.firstElementChild as HTMLElement).style.transform = `scaleY(${spin})`;
      b.classList.toggle('is-slipping', Math.abs(sim.heavy?.slip[i] ?? 0) > SPINNING);
    });
    // Numbers that change every frame cannot be read.
    if (f.t - painted < 120 && f.t > painted) return;
    painted = f.t;
    speed.textContent = pace.toFixed(1);
    volts.textContent = (sim.heavy?.volts ?? 12.8).toFixed(1);
    held.textContent = String(f.game!.held);
  }

  function start(pose = SCENE.start): void {
    live?.stop();
    code.error(null);
    mount(message);
    runButton.textContent = 'Run my code';
    runButton.classList.remove('btn-go');
    sim = buildScene({ ...SCENE, weight, start: pose });
    was = null;
    pace = painted = 0;
    live = drive(code.getCode(), sim, pad, {
      frame: show,
      deaf: (on) => { deaf.hidden = !on; },
      end: (error: FriendlyError | null) => {
        code.error(error?.line ?? null);
        mount(message, el('p', { class: 'says' }, error ? el('strong', { text: error.headline }) : 'Your program ran out of lines, so the robot stopped.'), error?.fix ? el('p', { text: error.fix }) : null);
      },
    });
    toField();
  }

  const page = el('div', { class: 'drive sample-drive' },
    el('div', { class: 'drive-top' },
      toggle('Feel', [['New', true], ['Old', false]], () => weight, (v) => { weight = v; start({ ...sim.pose }); }),
      toggle('Driver help', [['On', true], ['Off', false]], () => help, (v) => { help = v; }),
      el('div', { class: 'drive-tools' }, button('Put the robot back', () => start()))),
    el('div', { class: 'drive-main' },
      el('div', { class: 'drive-view' }, field, el('div', { class: 'drive-hands' }, pad.element)),
      el('div', { class: 'drive-side' }, message, el('div', { class: 'code-panel' }, code.element, el('div', { class: 'explain' }, says)),
        el('div', { class: 'runbar' }, runButton, button('Start code again', () => { code.setCode(START, true); start(); })))));

  page.addEventListener('nebula:leave', () => { live?.stop(); removeEventListener('keydown', onKey); pad.destroy(); stage.destroy(); code.destroy(); });
  code.setCode(START, true);
  start();
  return page;
}
