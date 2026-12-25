import type { ClubRun, LineNote, MotorView, Scene, Step } from '../../club/types';
import { explainLine } from '../../club/lines';
import { buildScene } from '../../club/run';
import { el, mount } from '../dom';
import { createCodeView, type CodeView, type LineTag } from './codeView';
import { Playback, type Moment } from './playback';
import { drive, type Drive } from './drive';
import { createPad, TWO_STICKS, type Pad } from './pad';
import { createStage } from './stage';
import type { RobotPose, SimFrame } from '../../sim/simulation';
import { createScreen } from './screen';
import type { FriendlyError } from '../../runtime/errorTranslator';

/** A run longer than this can be skipped. */
const LONG_RUN_MS = 3000;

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
  /** With `onSkip`, a long run gets a button that goes straight to its end. It is called after `onEnd`. */
  play(onEnd?: () => void, onSkip?: () => void): void;
  /** Opens slow motion at the first line. */
  slow(): void;
  /** Forgets the last run and puts the robot back at the start. */
  reset(): void;
  /** Where the robot waits before a run, when it is not the scene's own start. */
  stand(at?: RobotPose): void;
  /** Hands the controls to the learner, running the code as it is now. */
  drive(onStop: (error: FriendlyError | null) => void): void;
  driving(): boolean;
  /** Call after changing the code from outside, so nothing talks about the old lines. */
  fresh(): void;
  showZone(on: boolean): void;
  hasRun(): boolean;
  /** Calls back with every picture shown, for a readout of the page's own. Returns how to stop. */
  onFrame(tell: (f: SimFrame) => void): () => void;
  destroy(): void;
}

export function createBench(options: {
  scene: Scene;
  books: LineNote[][];
  label: string;
  foldAbove: string;
  /** Lines to tag as "explained later". */
  notYet?: LineNote[];
  onChange?: (code: string) => void;
  onRun: () => void;
  onFirstSlow?: () => void;
}): Bench {
  const { scene } = options;
  const first = buildScene(scene);
  let start = first.frame();
  /** LEAVE can only be earned by a robot that begins at the wall. */
  const atWall = first.touchingWall();
  let playback: Playback | null = null;
  let moment: Moment | null = null;
  let onEnd: (() => void) | null = null;
  let live: { drive: Drive | null; pad: Pad } | null = null;

  /* ---- the sentence under the code */
  const says = el('p', { class: 'explain-says' });
  const where = el('span', { class: 'explain-line' });
  const explain = el('div', { class: 'explain', 'aria-live': 'polite' }, where, says);
  /* On a phone the code is behind the field, so slow motion repeats the lit line here. */
  const lit = el('div', { class: 'lit' });
  let told = 0;
  /** The last thing that made sense about the told line, for while it is half-typed. */
  let kept: { line: number; says: string } | null = null;
  const nothingYet = 'Tap any line of code to see what it does.';
  function tell(line: number): void {
    told = line;
    const text = code.lineText(line);
    where.textContent = `Line ${line}`;
    queueMicrotask(() => mount(lit, el('code', { text: `${line}  ${text.trim()}` }), el('p', { text: says.textContent ?? '' })));
    const note = explainLine(text, ...options.books);
    if (note) kept = { line, says: note };
    says.textContent = note
      ?? (!text.trim() ? 'A blank line. It only makes the code easier to read.'
        : kept?.line === line ? `${kept.says} (That is what it said before this change.)`
          : 'This line is not finished, or it is your own idea. Press Run to see what the robot does with it.');
  }
  function fresh(): void {
    kept = null;
    told = 0;
    where.textContent = '';
    says.textContent = nothingYet;
    mount(lit);
    tagsKey = '';
    tagLines(null);
  }

  /** The latest answer of every if, and tags on lines a later lesson teaches. */
  let tagsKey = '';
  function tagLines(m: Moment | null): void {
    const list: LineTag[] = [];
    if (m && playback) {
      const { steps } = playback.run;
      const seen = new Set<number>();
      for (let i = Math.min(m.index, steps.length - 1); i >= Math.max(0, m.index - 400); i--) {
        const s = steps[i]!;
        if (s.answer === undefined || seen.has(s.line)) continue;
        seen.add(s.line);
        const text = code.lineText(s.line);
        const later = (options.notYet ?? []).some((n) => explainLine(text, [n]) !== null);
        if (!later && /^\s*(\}\s*else\s*)?(if|while)\b/.test(text)) list.push({ line: s.line, text: s.answer ? 'yes' : 'no', kind: s.answer ? 'yes' : 'no' });
      }
    }
    const source = code.getCode().split('\n');
    for (const n of options.notYet ?? []) {
      const at = source.findIndex((l) => explainLine(l, [n]) !== null);
      if (at >= 0) list.push({ line: at + 1, text: n.says, kind: 'later' });
    }
    list.sort((a, b) => a.line - b.line);
    const key = JSON.stringify(list);
    if (key === tagsKey) return;
    tagsKey = key;
    code.tags(list);
  }

  const code: CodeView = createCodeView({
    label: options.label,
    foldAbove: options.foldAbove,
    onLine: tell,
    onChange: (text) => { stopShowing(); tagsKey = ''; tagLines(null); options.onChange?.(text); },
    onRun: options.onRun,
  });

  /* ---- the field */
  const watching = new Set<(f: SimFrame) => void>();
  const field = createStage(scene, start);
  const stage = { ...field, show(f: SimFrame, path: { x: number; y: number }[]) { field.show(f, path); for (const tell of watching) tell(f); } };
  const score = el('div', { class: 'score', hidden: scene.field !== 'biobuzz' || scene.period === 'driver' });

  const screen = createScreen();

  let onSkip: (() => void) | null = null;
  const toEnd = el('button', { type: 'button', class: 'btn to-end', hidden: true, text: 'Skip to the result', onclick: () => { const then = onSkip; playback?.finish(); then?.(); } });
  function setEnd(done: (() => void) | null, skipped: (() => void) | null = null): void { onEnd = done; onSkip = skipped; toEnd.hidden = !skipped; }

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

  const idle = () => mount(readout, el('p', { class: 'quiet', text: 'While the code runs, this shows what each motor is doing.' }));

  function setBar(on: boolean): void { slowBar.classList.toggle('is-off', !on); for (const b of [back, forward, skip, playPause, slider]) b.disabled = !on; }

  const padBox = el('div', { class: 'pad-box', hidden: true });
  function stopDriving(): void {
    if (!live) return;
    live.drive?.stop();
    live.pad.destroy();
    live = null;
    padBox.hidden = true;
    mount(padBox);
    slowBar.hidden = readout.hidden = false;
    code.running(null);
    stage.show(start, []);
    screen.show(null);
  }

  function stopShowing(): void {
    stopDriving();
    if (!playback) return;
    playback.destroy();
    playback = null;
    moment = null;
    setEnd(null);
    setBar(false);
    count.textContent = '';
    slider.value = '0';
    idle();
    paintScore(null);
    tagLines(null);
    code.running(null);
    mount(lit);
    stage.show(start, []);
    screen.show(null);
  }

  function paintScore(m: Moment | null): void {
    if (score.hidden) return;
    const s = m?.frame.game?.score;
    const left = Math.max(0, scene.periodMs - (m?.frame.t ?? 0)) / 1000;
    const row = (name: string, points: number) => el('div', { class: points ? 'score-row is-scored' : 'score-row' }, el('dt', { text: name }), el('dd', { text: String(points) }));
    mount(score,
      el('p', { class: 'score-clock' }, el('span', { text: 'Auto time left' }), el('strong', { text: `0:${String(Math.ceil(left)).padStart(2, '0')}` })),
      el('dl', { class: 'score-rows' }, ...(atWall ? [row('LEAVE', s?.leave ?? 0)] : []), row('HIVE TIP', s?.tipPoints ?? 0), row('PARK', s?.park ?? 0)),
      el('p', { class: 'score-total' }, el('span', { text: 'Points' }), el('strong', { text: String(s?.total ?? 0) })));
  }

  let shownKey = '';
  function paint(m: Moment): void {
    moment = m;
    stage.show(m.frame, m.path);
    screen.show(m.frame);
    paintScore(m);
    code.running(m.ended ? null : (m.step?.line ?? null));
    tagLines(m);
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
    if (m.ended && onEnd) { const done = onEnd; setEnd(null); done(); }
  }

  mount(says, nothingYet);
  setBar(false);
  idle();
  paintScore(null);

  return {
    code,
    codePanel: el('div', { class: 'code-panel' }, code.element, explain),
    viewPanel: el('div', { class: 'view-panel' }, el('div', { class: 'view-field' }, stage.element, score, screen.element, toEnd), lit, slowBar, readout, padBox),
    load(run) {
      stopShowing();
      playback = new Playback(run, paint);
      setBar(run.steps.length > 0);
      if (!run.steps.length) mount(readout, el('p', { class: 'quiet', text: 'Nothing ran. Java has to read the whole program first, and it stopped at an error.' }));
    },
    play(then, skipped) { setEnd(then ?? null, skipped && (playback?.run.frames.at(-1)?.t ?? 0) > LONG_RUN_MS ? skipped : null); playback?.play(); },
    slow() {
      setEnd(null);
      if (!playback) return;
      // Start at the first line they can see, with the set-up already done.
      const first = playback.run.steps.findIndex((s) => code.lineText(s.line).includes(options.foldAbove));
      playback.goTo(Math.max(0, first));
      forward.focus();
      options.onFirstSlow?.();
    },
    reset: stopShowing,
    stand(at) { start = buildScene(at ? { ...scene, start: at } : scene).frame(); stage.show(start, []); },
    driving: () => live !== null,
    drive(onStop) {
      stopShowing();
      const pad = createPad(TWO_STICKS);
      live = { drive: null, pad };
      mount(padBox, pad.element, el('p', { class: 'quiet', text: 'You are driving with your own code. A real controller works too.' }));
      padBox.hidden = false;
      slowBar.hidden = readout.hidden = true;
      live.drive = drive(code.getCode(), buildScene(scene), pad, {
        frame: (f, path) => { stage.show(f, path); screen.show(f); },
        end: (error) => { stopDriving(); onStop(error); },
      });
    },
    fresh,
    showZone: (on) => stage.showZone(on),
    hasRun: () => playback !== null,
    onFrame(tell) { watching.add(tell); tell(start); return () => watching.delete(tell); },
    destroy() { stopDriving(); playback?.destroy(); stage.destroy(); code.destroy(); },
  };
}

/** What each motor and named value is doing, as rows of plain words. */
function reading(m: Moment, source: string): HTMLElement[] {
  // While stepping, show how things stand after the lit line, or at the end of the program.
  const now: Pick<Step, 'motors' | 'servos' | 'vars'> | null = m.ended ? null : !m.playing ? m.after : m.stepping ? (m.after ?? m.step) : m.step;
  const end = now === null;
  const motors: Record<string, MotorView> = now?.motors ?? Object.fromEntries(Object.entries(m.frame.motors).map(([n, v]) => [n, { power: 0, speed: v.speed, asked: null }]));
  const used = (name: string) => new RegExp(`\\b${name}\\b`).test(source);
  const pad = m.frame.pad;
  const stick = (label: string, field: 'left_stick_y' | 'right_stick_y') => (pad && used(field) ? [row(label, pad[field] === 0 ? 'in the middle' : pad[field] < 0 ? 'pushed forward' : 'pulled back', Math.abs(pad[field]), pad[field] !== 0)] : []);
  const hands = pad ? [...stick('left stick', 'left_stick_y'), ...stick('right stick', 'right_stick_y'), ...(used('right_bumper') ? [row('right bumper', pad.right_bumper ? 'held' : 'not held', pad.right_bumper ? 1 : 0, pad.right_bumper)] : [])] : [];
  const rows = Object.entries(motors).filter(([n]) => used(n)).map(([n, v]) => row(n, v.asked !== null ? speedText(m.frame.motors[n]?.speed ?? v.speed, v.asked) : powerText(v.power), v.asked !== null ? Math.abs((m.frame.motors[n]?.speed ?? 0) / (v.asked || 1)) : Math.abs(v.power), v.power !== 0 || !!v.asked));
  if (used('pollenServo')) {
    const p = now?.servos.pollenServo?.power ?? 0;
    rows.push(row('pollenServo', p > 0 ? 'on, feeding' : p < 0 ? 'backward' : 'off', Math.abs(p), p !== 0));
  }
  const vars = (end ? [] : now!.vars).map((v) => el('div', { class: 'value' }, el('dt', { text: v.name }), el('dd', { text: /^-?\d+\.\d+$/.test(v.value) ? String(Math.round(Number(v.value) * 100) / 100) : v.value })));
  return [
    ...(hands.length ? [el('div', { class: hands.length > 1 ? 'motors is-hands is-many' : 'motors is-hands', 'aria-label': 'The controller' }, ...hands)] : []),
    el('div', { class: rows.length + hands.length > 5 ? 'motors is-many' : 'motors' }, ...rows),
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
