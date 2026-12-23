import type { ClubRun, LineNote, MotorView, Scene, Step } from '../../club/types';
import { explainLine } from '../../club/lines';
import { buildScene } from '../../club/run';
import { el, mount } from '../dom';
import { createCodeView, type CodeView } from './codeView';
import { Playback, type Moment } from './playback';
import { createStage, type Stage } from './stage';

/* The working part of a screen: code with a plain sentence about the current line, the field, and
   slow motion with what every motor and named value is doing. Lessons and the practice match both
   use it. */

export interface Bench {
  code: CodeView;
  /** Code and the sentence under it. */
  codePanel: HTMLElement;
  /** Field, slow motion and readouts. */
  viewPanel: HTMLElement;
  load(run: ClubRun): void;
  play(onEnd?: () => void): void;
  /** Opens slow motion at the first line. */
  slow(): void;
  /** Forgets the last run and puts the robot back at the start. */
  reset(): void;
  hasRun(): boolean;
  destroy(): void;
}

export function createBench(options: {
  scene: Scene;
  books: LineNote[][];
  label: string;
  foldAbove: string;
  onChange?: (code: string) => void;
  onRun: () => void;
  onFirstSlow?: () => void;
}): Bench {
  const { scene } = options;
  const start = buildScene(scene).frame();
  let playback: Playback | null = null;
  let moment: Moment | null = null;
  let onEnd: (() => void) | null = null;

  /* ---- the sentence under the code */
  const says = el('p', { class: 'explain-says' });
  const where = el('span', { class: 'explain-line' });
  const explain = el('div', { class: 'explain', 'aria-live': 'polite' }, where, says);
  /* On a phone the code is behind the field, so slow motion repeats the lit line here. */
  const lit = el('div', { class: 'lit' });
  let told = 0;
  function tell(line: number): void {
    told = line;
    const text = code.lineText(line);
    where.textContent = `Line ${line}`;
    queueMicrotask(() => mount(lit, el('code', { text: `${line}  ${text.trim()}` }), el('p', { text: says.textContent ?? '' })));
    says.textContent = explainLine(text, ...options.books)
      ?? (text.trim() ? 'There is no note for this line. Compare it with the lines around it.' : 'A blank line. It only makes the code easier to read.');
  }

  const code: CodeView = createCodeView({
    label: options.label,
    foldAbove: options.foldAbove,
    onLine: tell,
    onChange: (text) => { stopShowing(); options.onChange?.(text); },
    onRun: options.onRun,
  });

  /* ---- the field */
  const stage: Stage = createStage(scene, start);
  const score = el('div', { class: 'score', hidden: scene.field !== 'biobuzz' });

  /* ---- slow motion */
  const button = (text: string, onclick: () => void, extra = {}) => el('button', { type: 'button', class: 'btn', text, onclick, ...extra });
  const back = button('Back a line', () => playback?.back());
  const forward = button('Next line', () => playback?.forward());
  const skip = button('Skip the repeats', () => playback?.nextNew());
  const playPause = button('Play', () => { if (moment?.playing) playback?.pause(); else if (moment?.ended) playback?.play(); else playback?.resume(); });
  const count = el('span', { class: 'slow-count' });
  const slider = el('input', { type: 'range', class: 'slow-slider', min: '0', value: '0', 'aria-label': 'Move through the lines that ran', oninput: () => playback?.goTo(Number(slider.value) - 1) });
  const slowBar = el('div', { class: 'slow', role: 'group', 'aria-label': 'Slow motion' },
    el('div', { class: 'slow-buttons' }, back, forward, skip, playPause), el('div', { class: 'slow-track' }, slider, count));
  const readout = el('div', { class: 'readout' });

  const idle = () => mount(readout, el('p', { class: 'quiet', text: 'Press Run and this shows what each motor is doing.' }));

  function setBar(on: boolean): void { slowBar.classList.toggle('is-off', !on); for (const b of [back, forward, skip, playPause, slider]) b.disabled = !on; }

  function stopShowing(): void {
    if (!playback) return;
    playback.destroy();
    playback = null;
    moment = null;
    onEnd = null;
    setBar(false);
    count.textContent = '';
    slider.value = '0';
    idle();
    paintScore(null);
    code.running(null);
    mount(lit);
    stage.show(start, []);
  }

  function paintScore(m: Moment | null): void {
    if (scene.field !== 'biobuzz') return;
    const s = m?.frame.game?.score;
    const left = Math.max(0, scene.periodMs - (m?.frame.t ?? 0)) / 1000;
    const row = (name: string, points: number) => el('div', { class: points ? 'score-row is-scored' : 'score-row' }, el('dt', { text: name }), el('dd', { text: String(points) }));
    mount(score,
      el('p', { class: 'score-clock' }, el('span', { text: 'Auto time left' }), el('strong', { text: `0:${String(Math.ceil(left)).padStart(2, '0')}` })),
      el('dl', { class: 'score-rows' }, row('LEAVE', s?.leave ?? 0), row('HIVE TIP', s?.tipPoints ?? 0), row('PARK', s?.park ?? 0)),
      el('p', { class: 'score-total' }, el('span', { text: 'Points' }), el('strong', { text: String(s?.total ?? 0) })));
  }

  let shownKey = '';
  function paint(m: Moment): void {
    moment = m;
    stage.show(m.frame, m.path);
    paintScore(m);
    code.running(m.ended ? null : (m.step?.line ?? null));
    if (m.step && !m.ended && m.stepping && m.step.line !== told) tell(m.step.line);

    const total = playback!.length;
    const key = `${m.index}/${m.playing}/${m.ended}/${Math.floor(m.frame.t / 160)}`;
    if (key !== shownKey) {
      shownKey = key;
      back.disabled = m.index < 0;
      forward.disabled = m.ended;
      skip.disabled = m.index >= total - 1;
      playPause.textContent = m.playing ? 'Pause' : m.ended ? 'Play again' : 'Play';
      slider.max = String(total);
      slider.value = String(m.index + 1);
      slider.setAttribute('aria-valuetext', m.step ? `Line ${m.step.line}` : 'Before the first line');
      count.textContent = m.index < 0 ? 'Before the first line' : m.ended ? 'The program has ended' : total > 80 ? `${(m.frame.t / 1000).toFixed(1)} seconds in` : `Step ${m.index + 1} of ${total}`;
      mount(readout, ...reading(m, code.getCode()));
    }
    if (m.ended && onEnd) { const done = onEnd; onEnd = null; done(); }
  }

  mount(says, 'Tap any line of code to see what it does.');
  setBar(false);
  idle();
  paintScore(null);

  return {
    code,
    codePanel: el('div', { class: 'code-panel' }, code.element, explain),
    viewPanel: el('div', { class: 'view-panel' }, el('div', { class: 'view-field' }, stage.element, score), lit, slowBar, readout),
    load(run) {
      stopShowing();
      playback = new Playback(run, paint);
      setBar(run.steps.length > 0);
      if (!run.steps.length) mount(readout, el('p', { class: 'quiet', text: 'Nothing ran. Java has to read the whole program first, and it stopped at an error.' }));
    },
    play(then) { onEnd = then ?? null; playback?.play(); },
    slow() {
      onEnd = null;
      if (!playback) return;
      // Start at the first line they can see, with the set-up already done.
      const first = playback.run.steps.findIndex((s) => code.lineText(s.line).includes(options.foldAbove));
      playback.goTo(Math.max(0, first));
      forward.focus();
      options.onFirstSlow?.();
    },
    reset: stopShowing,
    hasRun: () => playback !== null,
    destroy() { playback?.destroy(); stage.destroy(); code.destroy(); },
  };
}

/** What each motor and named value is doing, as rows of plain words. */
function reading(m: Moment, source: string): HTMLElement[] {
  // While stepping, show how things stand after the lit line, or at the end of the program.
  const now: Pick<Step, 'motors' | 'servos' | 'vars'> | null = m.ended ? null : !m.playing ? m.after : m.stepping ? (m.after ?? m.step) : m.step;
  const end = now === null;
  const motors: Record<string, MotorView> = now?.motors ?? Object.fromEntries(Object.entries(m.frame.motors).map(([n, v]) => [n, { power: 0, speed: v.speed, asked: null }]));
  const used = (name: string) => new RegExp(`\\b${name}\\b`).test(source);
  const rows = Object.entries(motors).filter(([n]) => used(n)).map(([n, v]) => row(n, v.asked !== null ? speedText(m.frame.motors[n]?.speed ?? v.speed, v.asked) : powerText(v.power), v.asked !== null ? Math.abs((m.frame.motors[n]?.speed ?? 0) / (v.asked || 1)) : Math.abs(v.power), v.power !== 0 || !!v.asked));
  if (used('pollenServo')) {
    const p = now?.servos.pollenServo?.power ?? 0;
    rows.push(row('pollenServo', p > 0 ? 'on, feeding' : p < 0 ? 'backward' : 'off', Math.abs(p), p !== 0));
  }
  const vars = (end ? [] : now!.vars).map((v) => el('div', { class: 'value' }, el('dt', { text: v.name }), el('dd', { text: /^-?\d+\.\d+$/.test(v.value) ? String(Math.round(Number(v.value) * 100) / 100) : v.value })));
  return [
    el('div', { class: rows.length > 5 ? 'motors is-many' : 'motors' }, ...rows),
    ...(vars.length ? [el('dl', { class: 'values', 'aria-label': 'Named values' }, ...vars)] : []),
  ];
}

function row(name: string, text: string, amount: number, on: boolean): HTMLElement {
  return el('div', { class: on ? 'motor is-on' : 'motor' },
    el('span', { class: 'motor-name', text: name }),
    el('span', { class: 'motor-bar', 'aria-hidden': 'true' }, el('span', { style: { transform: `scaleX(${Math.min(1, amount)})` } })),
    el('span', { class: 'motor-says', text }));
}
const powerText = (p: number) => (p === 0 ? 'off' : `${p > 0 ? 'forward' : 'backward'}, power ${Math.round(Math.abs(p) * 100) / 100}`);
const speedText = (now: number, asked: number) => (asked === 0 ? 'off' : `speed ${Math.abs(now)}, wants ${Math.abs(asked)}`);
