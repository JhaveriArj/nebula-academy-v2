import words from '../../../content/drive/drive.json';
import shared from '../../../content/club/lines.json';
import season from '../../../content/season/biobuzz.json';
import { check, TookTooLong } from '../../club/client';
import { explainLine } from '../../club/lines';
import { buildScene } from '../../club/run';
import type { Activity, Scene, Verdict } from '../../club/types';
import { bestScore, challengeDone, driveCode, driveKeys, markChallenge, offerScore, resetDriveKeys, setDriveCode, setDriveKey, type Control, type Slot } from '../../progress/driveStore';
import type { FriendlyError } from '../../runtime/errorTranslator';
import { parse } from '../../runtime/java/parser';
import { check as checkNames } from '../../runtime/java/checker';
import type { GamepadState, SimFrame } from '../../sim/simulation';
import { el, mount } from '../dom';
import { createCodeView } from '../club/codeView';
import { drive, type Drive } from '../club/drive';
import { createPad, type Pad } from '../club/pad';
import { createStage } from '../club/stage';
import { earned } from '../../sim/biobuzz';
import { CONTROL_NAMES, keyName, padFor, readsInput } from './inputs';

/* Write Java, then drive the robot that Java controls. Every push of a stick or a button goes
   through the learner's program and nothing else moves the robot. */

const FILES = import.meta.glob<string>('../../../content/drive/{free,start-*}.java', { query: '?raw', import: 'default', eager: true });
const fileFor = (slot: Slot): string => FILES[`../../../content/drive/${slot === 'free' ? 'free' : `start-${slot}`}.java`]!;
const SCENE = words.scene as Scene;
const CHALLENGES = words.challenges as unknown as Activity[];
type Mode = 'free' | 'fix' | 'match';
const small = () => matchMedia('(max-width: 899px)').matches;

export function drivePage(): HTMLElement {
  let mode: Mode = 'free';
  let slot: Slot = 'free';
  let live: Drive | null = null;
  let pad: Pad | null = null;
  /** The code the robot is running, which may be older than the code in the box. */
  let running = '';
  let over = false;
  let paused = false;
  let hints = 0;
  let gone = false;

  const button = (text: string, onclick: () => void, go = false) => el('button', { type: 'button', class: go ? 'btn btn-go' : 'btn', text, onclick });

  /* ------------------------------------------------------------ code */

  const says = el('p', { class: 'explain-says', text: 'Tap any line of code to see what it does.' });
  const where = el('span', { class: 'explain-line' });
  const code = createCodeView({
    label: 'Java code that drives the robot',
    foldAbove: 'waitForStart',
    onLine: (n) => {
      where.textContent = `Line ${n}`;
      const text = code.lineText(n);
      says.textContent = explainLine(text, words.lines, shared) ?? (text.trim() ? 'This one is yours. Run it and see what the robot does.' : 'A blank line. It only makes the code easier to read.');
    },
    onChange: (text) => { setDriveCode(slot, text); code.error(null); paintRun(); },
    onRun: () => run(),
  });
  // Escape leaves the code, so a keyboard can always get back to driving.
  code.element.addEventListener('keydown', (e) => { if (e.key === 'Escape') toField(); });

  const message = el('div', { class: 'message', 'aria-live': 'polite' });
  const task = el('section', { class: 'task drive-task', 'aria-label': 'What to do' });
  const brief = el('div', { class: 'drive-brief' }, task, message);
  const runButton = button('Run my code', () => run(), true);
  const checkButton = button('Check my fix', () => void checkFix());
  const hintButton = button('Hint', () => { hints++; paintTask(); });
  const copyButton = button('Copy my code', () => void copy());
  const freshButton = button('Start code again', startCodeAgain);

  function paintRun(): void {
    const changed = code.getCode() !== running;
    runButton.textContent = changed ? 'Run my new code' : 'Run my code';
    page.dataset.changed = String(changed);
  }

  /* ------------------------------------------------------------ field */

  const first = buildScene(SCENE).frame();
  const stage = createStage(SCENE, first);
  /* On a very short phone the score is one line above the field, and a tap shows the rest. */
  const hudLine = el('button', { type: 'button', class: 'score-line', 'aria-expanded': 'false', onclick: (e: MouseEvent) => { showRest(hudLine.getAttribute('aria-expanded') !== 'true'); if (e.detail) toField(); } });
  const hudFull = el('div', { class: 'score-full' });
  const hud = el('div', { class: 'score drive-hud' }, hudLine, hudFull);
  const showRest = (on: boolean) => hudLine.setAttribute('aria-expanded', String(on));
  const deaf = el('p', { class: 'drive-flag', hidden: true, text: 'Your code is waiting in a sleep, so it is not reading the controls.' });
  const card = el('div', { class: 'drive-card', hidden: true });
  const telemetry = el('pre', { class: 'drive-telemetry', 'aria-label': 'Telemetry from your code', hidden: true });
  const field = el('div', { class: 'drive-field', tabindex: '-1', role: 'group', 'aria-label': 'The field. Drive from here.' }, stage.element, hud, deaf, card, telemetry);
  const toField = () => field.focus({ preventScroll: true });
  // Clicking the field is how people come back from the code.
  field.addEventListener('pointerdown', (e) => { if (!(e.target as HTMLElement).closest('button')) toField(); });

  let hudKey = '';
  function paintHud(f: SimFrame): void {
    const g = f.game!;
    stage.showZone(true, g.hives.red.raised === 'far');
    const left = Math.max(0, Math.ceil((SCENE.periodMs - f.t) / 1000));
    const s = g.score;
    const mine = earned(s);
    const key = mode === 'match' ? `${left}/${JSON.stringify(s)}/${g.held}` : `${s.tips}/${g.held}`;
    if (key !== hudKey) {
      hudKey = key;
      const row = (name: string, n: number) => el('div', { class: n ? 'score-row is-scored' : 'score-row' }, el('dt', { text: name }), el('dd', { text: String(n) }));
      const clock = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
      const facts = mode === 'match' ? [clock, `${mine} ${mine === 1 ? 'point' : 'points'}`, `${g.held} of 4 balls`] : [`${g.held} of 4 balls`, `HIVE TIPS ${s.tips}`];
      // Only a match has more to show.
      hudLine.disabled = mode !== 'match';
      mount(hudLine, ...facts.map((text) => el('span', { text })));
      if (mode === 'match') mount(hudFull,
        el('p', { class: 'score-clock' }, el('span', { text: 'Time left' }), el('strong', { text: clock })),
        el('dl', { class: 'score-rows' }, row('HIVE TIPS', s.tipPoints), row('In the CELL', s.cell - s.already.cell), row('FLOWERS', s.flowers), row('GARDEN', s.garden - s.already.garden), row('PARK', s.park)),
        el('p', { class: 'score-total' }, el('span', { text: 'Points' }), el('strong', { text: String(mine) })),
        el('p', { class: 'score-already' }, el('span', { text: 'Already on the field' }), el('span', { text: String(s.total - mine) })),
        el('p', { class: 'score-total' }, el('span', { text: 'Balls held' }), el('strong', { text: `${g.held} of 4` })));
      else mount(hudFull, el('dl', { class: 'score-rows' }, row('Balls held', g.held), row('HIVE TIPS', s.tips)));
    }
    const lines = f.telemetry.map((t) => (t.key ? `${t.key}: ${t.value}` : t.value)).join('\n');
    if (telemetry.textContent !== lines) { telemetry.textContent = lines; telemetry.hidden = !lines; }
  }

  /* ------------------------------------------------------------ controls */

  const padNote = el('p', { class: 'drive-note', role: 'status' });
  const padBox = el('div', { class: 'drive-pad' });
  let noteTimer = 0;
  function note(text: string): void {
    padNote.textContent = text;
    clearTimeout(noteTimer);
    noteTimer = window.setTimeout(() => { padNote.textContent = ''; }, 3500);
  }
  function pushed(input: keyof GamepadState): void {
    if (over || !live) { note('The robot is stopped. Press Run my code to drive.'); return; }
    if (readsInput(running, input)) return;
    note(input.includes('stick') ? `Your code does not use this ${input.endsWith('_x') ? 'sideways push' : 'stick push'} yet.` : 'Your code does not use this button yet.');
  }
  function buildPad(): void {
    pad?.destroy();
    pad = createPad(padFor(running, driveKeys(), pushed));
    for (const b of pad.element.querySelectorAll<HTMLElement>('[data-input]')) {
      const id = b.dataset.input!;
      const used = id === 'left' || id === 'right' ? readsInput(running, `${id}_stick_x`) || readsInput(running, `${id}_stick_y`) : readsInput(running, id as keyof GamepadState);
      b.classList.toggle('is-unused', !used);
    }
    mount(padBox, pad.element);
  }
  /** Reads through to whichever controls are on the screen now. */
  const hands: Pad = { get element() { return pad!.element; }, read: () => pad!.read(), busy: () => pad!.busy(), destroy: () => undefined };

  /* ------------------------------------------------------------ running */

  function stopRobot(): void {
    live?.stop();
    live = null;
    deaf.hidden = card.hidden = true;
    paused = false;
  }

  function run(): void {
    if (mode === 'match' && !live) { startMatch(); return; }
    if (mode === 'match') { offerMatch(); return; }
    go();
  }

  function go(limitMs?: number): void {
    stopRobot();
    running = code.getCode();
    over = false;
    code.error(null);
    mount(message);
    buildPad();
    paintRun();
    const sim = buildScene(SCENE);
    stage.show(sim.frame(), []);
    paintHud(sim.frame());
    let failed = false;
    live = drive(running, sim, hands, {
      frame: (f, path) => { stage.show(f, path); paintHud(f); },
      deaf: (on) => { deaf.hidden = !on; },
      end: (error) => { over = true; if (error) { failed = true; broke(error); } else if (limitMs === undefined || sim.timeMs < limitMs) { failed = true; ranOut(); } },
      rest: (f) => { if (limitMs !== undefined && !failed) matchOver(f); },
    }, limitMs);
    if (!small()) toField(); else { page.dataset.show = 'field'; paintTabs(); scrollTo(0, 0); }
  }

  /** The robot stops, the line is marked, and the words say what happened. */
  function broke(error: FriendlyError): void {
    showCode(true);
    code.error(error.line);
    mount(message, el('div', { class: 'error' }, el('p', { class: 'error-says', text: error.headline }), error.fix ? el('p', { text: error.fix }) : null,
      el('p', { class: 'quiet', text: 'The robot has stopped. Fix the line and run your code again.' }),
      el('details', {}, el('summary', { text: 'Show the real error' }), el('pre', { class: 'snippet' }, el('code', { text: error.raw })))));
    if (mode === 'match') offerMatch();
    requestAnimationFrame(() => code.error(error.line));
  }
  function ranOut(): void {
    showCode(true);
    mount(message, el('div', { class: 'note' }, el('p', { text: 'Your program reached its last line, so the robot stopped. A driver program needs a loop that keeps going: while (opModeIsActive()) { }' })));
    if (mode === 'match') offerMatch();
  }

  /* ------------------------------------------------------------ solo match */

  function showCard(...parts: (Node | null)[]): void { mount(card, ...parts); card.hidden = false; }
  function offerMatch(): void {
    stopRobot();
    const f = buildScene(SCENE).frame();
    stage.show(f, []);
    paintHud(f);
    const best = bestScore();
    showCard(el('h2', { text: 'Solo match' }), el('p', { text: words.match.intro }), best === null ? null : el('p', { text: `Your best is ${best}.` }), button('Start the match', startMatch, true));
  }
  function startMatch(): void { go(SCENE.periodMs); }
  function matchOver(f: SimFrame): void {
    live = null;
    const mine = earned(f.game!.score);
    const already = f.game!.score.total - mine;
    const best = offerScore(mine);
    showCard(el('h2', { text: `${mine} points` }), el('p', { role: 'status', text: best ? 'That is your best so far. It is saved in this browser.' : `Your best is ${bestScore()}.` }),
      el('p', { class: 'quiet', text: `Already on the field: ${already}. That is not part of your score.` }),
      el('p', { class: 'quiet', text: 'A practice score, not an official one.' }), button('Play again', startMatch, true));
    card.querySelector('button')!.focus({ preventScroll: true });
  }

  /** A hidden tab stops the robot. Free driving picks up again by itself, and a match waits for them. */
  function onHide(): void {
    if (!live || over) return;
    if (document.hidden) { live.pause(true); paused = true; return; }
    if (!paused) return;
    const on = () => { paused = false; card.hidden = true; live?.pause(false); toField(); };
    if (mode !== 'match') { on(); return; }
    showCard(el('h2', { text: 'Paused' }), el('p', { text: 'You left the page, so the clock stopped.' }), button('Keep going', on, true));
  }
  document.addEventListener('visibilitychange', onHide);

  /* ------------------------------------------------------------ challenges */

  const challenge = (): Activity => CHALLENGES[Number(slot) - 1]!;
  function paintTask(goals?: Verdict['goals']): void {
    task.hidden = mode === 'free';
    if (mode === 'match') {
      mount(task, el('p', { text: 'The match runs the code from Free drive.' }), el('ul', { class: 'drive-how' }, ...words.match.how.map((t) => el('li', { text: t }))),
        el('details', {}, el('summary', { text: 'What is simplified' }), el('ul', { class: 'differs' }, ...words.match.differs.map((t) => el('li', { text: t }))),
          el('p', { class: 'quiet' }, 'Points come from the ', el('a', { href: season.source, rel: 'noreferrer', text: 'BIOBUZZ game manual' }), '.')));
    }
    if (mode !== 'fix') return;
    const a = challenge();
    mount(task,
      el('div', { class: 'drive-picks', role: 'group', 'aria-label': 'Challenges' }, ...CHALLENGES.map((c, i) => {
        const id = String(i + 1) as Slot;
        return el('button', { type: 'button', class: 'pick', 'aria-pressed': String(id === slot), 'aria-label': `Challenge ${id}: ${c.title}${challengeDone(id) ? ', done' : ''}`, text: challengeDone(id) ? `${id} ✓` : id, onclick: () => open('fix', id) });
      })),
      el('h2', { text: a.title }), el('p', { text: a.ask }),
      el('ul', { class: 'goals' }, ...a.goals.map((g, i) => el('li', { class: goals?.[i]?.met ? 'goal is-met' : 'goal' }, el('span', { class: 'goal-mark', 'aria-hidden': 'true' }), el('span', { text: g.label }), goals?.[i]?.met ? el('span', { class: 'visually-hidden', text: ' (done)' }) : null))),
      ...a.hints.slice(0, hints).map((h, i) => el('p', { class: 'hint' }, el('strong', { text: `Hint ${i + 1}. ` }), h)));
    hintButton.disabled = hints >= a.hints.length;
    hintButton.textContent = hints === 0 ? 'Hint' : hints < a.hints.length ? 'Next hint' : 'No more hints';
  }

  let checking = false;
  async function checkFix(): Promise<void> {
    if (checking) return;
    checking = true;
    const at = slot;
    const a = challenge();
    checkButton.textContent = 'Checking';
    code.error(null);
    mount(message);
    try {
      const v = await check(code.getCode(), SCENE, a, fileFor(slot));
      if (gone || slot !== at || mode !== 'fix') return;
      if (v.passed) markChallenge(slot);
      paintTask(v.goals);
      if (v.passed) {
        const next = Number(slot) < CHALLENGES.length ? (String(Number(slot) + 1) as Slot) : null;
        mount(message, el('div', { class: 'won' }, el('p', { class: 'says says-yes' }, el('strong', { text: 'Fixed. ' }), v.done),
          el('div', { class: 'task-next' }, next ? button('Next challenge', () => open('fix', next), true) : button('Play a solo match', () => open('match', 'free'), true), button('Drive it', () => go()), button('Use this code in Free drive', () => { setDriveCode('free', code.getCode()); open('free', 'free'); }))));
      } else {
        const h = v.help!;
        code.error(v.run.error?.line ?? null);
        mount(message, el('div', { class: 'help note' }, v.run.error ? el('p', { class: 'error-says', text: v.run.error.headline }) : el('p', { class: 'help-says', text: h.say }),
          v.trial && !v.run.error ? el('p', { class: 'quiet', text: `That was a test drive with ${v.trial}.` }) : null, el('p', {}, el('strong', { text: 'Try this: ' }), h.attempt)));
      }
      message.scrollIntoView({ block: 'nearest' });
    } catch (e) {
      mount(message, el('p', { class: 'says', text: e instanceof TookTooLong ? 'Your program was still going, so it was stopped. Look for a loop that never ends.' : 'The check did not start. Your code is safe. Try again.' }));
    } finally {
      checking = false;
      checkButton.textContent = 'Check my fix';
    }
  }

  /* ------------------------------------------------------------ code tools */

  function startCodeAgain(): void {
    const old = code.getCode();
    const fresh = fileFor(slot);
    if (old === fresh) return;
    const put = (text: string) => { code.setCode(text, true); setDriveCode(slot, text); paintRun(); };
    put(fresh);
    mount(message, el('div', { class: 'note' }, el('p', { text: 'The first version of the code is back.' }), button('Undo that', () => { put(old); mount(message); })));
  }

  /** The code as it is in the box: a whole OpMode file. It goes to the clipboard and nowhere else. */
  async function copy(): Promise<void> {
    const text = code.getCode();
    const { unit, diagnostics } = parse(text);
    const problem = diagnostics.find((d) => d.severity === 'error') ?? checkNames(unit)[0];
    const name = /\bclass\s+(\w+)/.exec(text)?.[1] ?? 'MyDrive';
    try {
      await navigator.clipboard.writeText(text);
      mount(message, el('div', { class: 'note' }, el('p', { text: problem ? `Copied, but line ${problem.line} still has a problem. Fix it before you use the code.` : `Copied. In Android Studio, paste it into a new file called ${name}.java in the teamcode folder.` }),
        problem ? null : el('p', { class: 'quiet', text: 'A real robot needs motors with the same names as this code.' })));
    } catch {
      mount(message, el('div', { class: 'note' }, el('p', { text: 'This browser did not allow copying. Click in the code, select all of it, and copy it by hand.' })));
    }
  }

  /* ------------------------------------------------------------ keys */

  const dialog = el('dialog', { class: 'lost drive-keys', 'aria-labelledby': 'keys-title' });
  let waiting: Control | null = null;
  function paintKeys(): void {
    const keys = driveKeys();
    mount(dialog, el('h2', { id: 'keys-title', text: 'Change keys' }), el('p', { text: waiting ? `Press a key for ${CONTROL_NAMES[waiting].toLowerCase()}. Escape cancels.` : 'Pick a control, then press the key you want for it.' }),
      el('div', { class: 'drive-key-list' }, ...(Object.keys(CONTROL_NAMES) as Control[]).map((c) => el('button', { type: 'button', class: 'option', 'data-control': c, 'aria-pressed': String(waiting === c), onclick: () => { waiting = c; paintKeys(); focusKey(c); } }, el('span', { text: CONTROL_NAMES[c] }), el('kbd', { text: waiting === c ? 'Press a key' : keyName(keys[c]) })))),
      el('div', { class: 'task-next' }, button('Done', () => dialog.close(), true), button('Put the first keys back', () => { resetDriveKeys(); waiting = null; paintKeys(); })));
  }
  const focusKey = (c: Control) => dialog.querySelector<HTMLElement>(`[data-control='${c}']`)?.focus();
  dialog.addEventListener('keydown', (e) => {
    if (!waiting) return;
    if (['Shift', 'Control', 'Alt', 'Meta', 'CapsLock', 'Tab', 'Enter'].includes(e.key)) return;
    e.preventDefault();
    const c = waiting;
    waiting = null;
    if (e.key !== 'Escape') setDriveKey(c, e.key.length === 1 ? e.key.toLowerCase() : e.key);
    paintKeys();
    focusKey(c);
  });
  // The space bar would also press the button that is waiting for it.
  dialog.addEventListener('keyup', (e) => { if (e.key === ' ') e.preventDefault(); });
  dialog.addEventListener('close', () => { waiting = null; buildPad(); toField(); });
  const keysButton = button('Change keys', () => { paintKeys(); if (!dialog.isConnected) document.body.append(dialog); dialog.showModal(); });

  /* ------------------------------------------------------------ page */

  const modes = ([['free', 'Free drive'], ['fix', 'Challenges'], ['match', 'Solo match']] as const).map(([m, text]) =>
    el('button', { type: 'button', class: 'pick', text, onclick: () => open(m, m === 'fix' ? firstOpen() : 'free') }));
  const firstOpen = (): Slot => (['1', '2', '3', '4', '5'] as const).find((s) => !challengeDone(s)) ?? '1';

  function open(m: Mode, s: Slot): void {
    mode = m;
    slot = s;
    hints = 0;
    hudKey = '';
    showRest(false);
    modes.forEach((b, i) => b.setAttribute('aria-pressed', String((['free', 'fix', 'match'] as const)[i] === m)));
    checkButton.hidden = hintButton.hidden = m !== 'fix';
    page.dataset.mode = m;
    code.setCode(driveCode(s) ?? fileFor(s), true);
    mount(message);
    paintTask();
    brief.scrollTop = 0;
    if (m === 'match') { running = code.getCode(); buildPad(); paintRun(); offerMatch(); } else go();
    if (m !== 'free' && small()) { page.dataset.show = 'code'; paintTabs(); }
    if (small()) scrollTo(0, 0);
  }

  const resetButton = button('Reset the robot', () => { if (mode === 'match') offerMatch(); else go(); });
  const hideButton = button('Hide the code', () => showCode(page.dataset.code === 'off'));
  function showCode(on: boolean): void {
    page.dataset.code = on ? 'on' : 'off';
    hideButton.textContent = on ? 'Hide the code' : 'Show the code';
    if (on && small()) { page.dataset.show = 'code'; paintTabs(); }
  }
  const tabs = (['field', 'code'] as const).map((n) => el('button', { type: 'button', class: 'tab', text: n === 'field' ? 'Drive' : 'Code', onclick: () => { page.dataset.show = n; paintTabs(); scrollTo(0, 0); } }));
  const paintTabs = () => tabs.forEach((t, i) => t.setAttribute('aria-pressed', String((i === 0) === (page.dataset.show === 'field'))));

  const side = el('div', { class: 'drive-side' }, brief,
    el('div', { class: 'code-panel' }, code.element, el('div', { class: 'explain' }, where, says)),
    el('div', { class: 'runbar' }, runButton, checkButton, hintButton, copyButton, freshButton));
  const page = el('div', { class: 'drive', 'data-show': 'field', 'data-code': 'on' },
    el('div', { class: 'drive-top' }, el('h1', { class: 'lesson-title', text: words.title }), el('div', { class: 'picks', role: 'group', 'aria-label': 'What to do' }, ...modes),
      el('div', { class: 'drive-tools' }, resetButton, keysButton, hideButton)),
    el('div', { class: 'tabs', role: 'group', 'aria-label': 'Show' }, ...tabs),
    el('div', { class: 'drive-main' }, el('div', { class: 'drive-view' }, field, el('div', { class: 'drive-hands' }, padBox, padNote)), side));

  page.addEventListener('nebula:leave', () => {
    gone = true;
    stopRobot();
    pad?.destroy();
    clearTimeout(noteTimer);
    document.removeEventListener('visibilitychange', onHide);
    dialog.remove();
    stage.destroy();
    code.destroy();
  });
  paintTabs();
  open('free', 'free');
  note(words.intro);
  return page;
}
