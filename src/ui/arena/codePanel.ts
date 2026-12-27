import names from '../../../content/learn/names.json';
import words from '../../../content/arena/arena.json';
import fixWords from '../../../content/arena/fixes.json';
import auto from '../../../content/arena/presets/auto.java?raw';
import driver from '../../../content/arena/driver.java?raw';
import turret from '../../../content/arena/driver-turret.java?raw';
import shared from '../../../content/arena/shared-lines.json';
import { check, TookTooLong } from '../../club/client';
import { CANNOT_READ, canRead, explainIn, explainLine } from '../../club/lines';
import type { Activity, LineNote, Scene, Verdict } from '../../club/types';
import { arenaSaved, saveArena } from '../../progress/arenaStore';
import type { FriendlyError } from '../../runtime/errorTranslator';
import { check as checkNames } from '../../runtime/java/checker';
import { parse } from '../../runtime/java/parser';
import { createCodeView, type CodeView } from '../club/codeView';
import { el, mount } from '../dom';
import { icon } from '../icons';

/* The side of the arena that shows Java: the program driving the robot, the one for the first 30 seconds of a
   full match, or one of the five broken ones to fix. */

export type Fix = Activity & { try: string; begin: { x: number; z: number } };
export const FIXES = fixWords.fixes as unknown as Fix[];
const SCENE = fixWords.scene as Scene;
const FILES = import.meta.glob<string>('../../../content/arena/fix/start-*.java', { query: '?raw', import: 'default', eager: true });
const fixFile = (n: number): string => FILES[`../../../content/arena/fix/start-${n + 1}.java`]!;
export const fixDone = (n: number): boolean => arenaSaved().fixed.includes(String(n + 1));

/** Which program: the driver's, the turret robot's, the autonomous one, or a broken one by number. */
export type Which = 'second' | 'code' | 'turret' | 'auto' | 'lesson' | number;
/** The program somebody wrote in a lesson, brought here to drive. */
export interface FromLesson { id: string; n: number; title: string; source: string; starter: string; lines: LineNote[]; fold: string; driver: boolean }
export const FRESH = { code: driver, turret, auto };

export interface CodePanel {
  element: HTMLElement;
  /** The Java in the panel, or the saved one of another kind. */
  program(which?: Which): string;
  open(on: boolean, keyboard: boolean): void;
  readonly isOpen: boolean;
  /** The cursor is in the panel, so the robot waits. */
  readonly editing: boolean;
  load(which: Which): void;
  readonly which: Which;
  /** Opens the panel with one line lit up. */
  point(line: number): void;
  broke(e: FriendlyError | null): void;
  telemetry(lines: { key: string; value: string }[]): void;
  destroy(): void;
}

export function createCodePanel(on: {
  /** Puts this Java on the robot. */
  run(source: string, which: Which): FriendlyError | null;
  /** Which robot the driver's program is for. */
  drives(): 'code' | 'turret';
  /** Shows another of the player's programs. */
  show(which: 'drive' | 'auto' | 'second'): void;
  /** Two people are playing. */
  two(): boolean;
  running(): void;
  closed(): void;
  toggled(open: boolean): void;
  openFix(n: number): void;
  freeDrive(): void;
}, lesson: FromLesson | null = null): CodePanel {
  let shown: { key: string; value: string }[] = [];
  let which: Which = on.drives(), isOpen = false, editing = false, hints = 0, checking = false;
  let code: CodeView | null = null;
  const button = (text: string, onclick: () => void, go = false) => el('button', { type: 'button', class: go ? 'btn btn-go' : 'btn', text, onclick });
  const title = el('h2');
  const task = el('section', { class: 'arena-task', 'aria-label': 'What to fix' });
  const told = el('div', { class: 'arena-told', role: 'status' });
  const screen = el('dl', { class: 'arena-telemetry', 'aria-label': 'The driver’s screen' });
  const checkButton = button('Check my fix', () => void checkFix());
  const hintButton = button('Hint', () => { hints++; paintTask(); });
  const element = el('aside', { class: 'arena-panel', 'aria-label': 'The robot’s Java', hidden: true });
  element.addEventListener('focusout', (e) => { if (!element.contains(e.relatedTarget as Node | null)) editing = false; });

  /** Player 2 may have the robot with the turning launcher, which needs its own program. */
  const launcher2 = () => (arenaSaved().make2 === 'turret' ? 'turret' as const : 'code' as const);
  const fresh = (w: Which = which) => (typeof w === 'number' ? fixFile(w) : w === 'lesson' ? lesson!.source : FRESH[w === 'second' ? launcher2() : w]);
  const ofLesson = () => { const kept = arenaSaved().lessons[lesson!.id]; return kept?.from === lesson!.source ? kept.now : undefined; };
  const saved = (w: Which = which) => (typeof w === 'number' ? arenaSaved().fixes[w + 1] : w === 'lesson' ? ofLesson() : w === 'second' ? arenaSaved().second[launcher2()] : arenaSaved()[w]) ?? fresh(w);
  const keep = (text: string) => { if (which === 'second') saveArena({ second: { ...arenaSaved().second, [launcher2()]: text } }); else if (which === 'lesson') saveArena({ lessons: { ...arenaSaved().lessons, [lesson!.id]: { from: lesson!.source, now: text } } }); else if (typeof which === 'number') saveArena({ fixes: { ...arenaSaved().fixes, [which + 1]: text } }); else saveArena({ [which]: text === fresh() ? null : text }); };
  const program = (w: Which = which) => (w === which ? code?.getCode() : undefined) ?? saved(w);
  const tab = (text: string, go: 'drive' | 'auto' | 'second') => el('button', { type: 'button', class: 'btn', text, onclick: () => on.show(go) });
  const tabs = { drive: tab('You drive', 'drive'), auto: tab('Auto', 'auto'), second: tab('Player 2', 'second') };
  const tabRow = el('div', { class: 'arena-tabs', role: 'group', 'aria-label': 'Which program' }, tabs.drive, tabs.auto, tabs.second);

  function build(): CodeView {
    if (code) return code;
    code = createCodeView({ label: 'The robot’s Java', foldAbove: ['driveSpeed =', 'launchPlace =', ...(lesson ? [lesson.fold] : [])], foldMore: { after: ['extraThrow =', 'launchSpeed ='], to: 'waitForStart();', text: 'Show more set-up' }, whole: true, onChange: () => code!.error(null), onLine: explain, onRun: run });
    code.element.addEventListener('focusin', () => { editing = true; });
    mount(element,
      el('div', { class: 'arena-panel-top' }, title, button('Close', () => open(false, false))),
      tabRow, task, code.element, told,
      el('div', { class: 'arena-panel-foot' }, el('button', { type: 'button', class: 'btn btn-go', onclick: run }, icon('run', 18), 'Run'), checkButton, hintButton, button('Copy my code', () => void copy()), button('Put it back', putBack), el('p', { class: 'arena-names', text: names.note })),
      el('div', { class: 'arena-screen' }, el('p', { text: 'Driver’s screen' }), screen));
    show();
    return code;
  }
  function show(): void {
    if (!code) return;
    code.setCode(saved(), true);
    title.textContent = which === 'auto' ? 'The first 30 seconds' : which === 'second' ? 'Player 2’s Java' : which === 'lesson' ? `Your code from lesson ${lesson!.n}` : typeof which === 'number' ? `Fix ${which + 1} of ${FIXES.length}` : 'The Java that drives it';
    checkButton.hidden = hintButton.hidden = task.hidden = typeof which !== 'number';
    tabRow.hidden = typeof which === 'number' || which === 'lesson';
    tabs.drive.setAttribute('aria-pressed', String(which !== 'auto' && which !== 'second')); tabs.second.setAttribute('aria-pressed', String(which === 'second')); tabs.second.hidden = !on.two(); tabs.auto.setAttribute('aria-pressed', String(which === 'auto'));
    hints = 0;
    if (typeof which === 'number') { paintTask(); mount(told, el('p', { text: `Drive it first. ${FIXES[which]!.try}` })); } else mount(told, el('p', { text: which === 'auto' ? words.code.auto : which === 'lesson' ? words.code.lesson : words.code.intro }));
  }

  function explain(line: number): void {
    const text = (code?.lineText(line) ?? '').trim();
    if (/^\/\/|^$/.test(text)) { mount(told, el('p', { text: text ? text.replace(/^\/\/\s*/, '') : words.code.blank })); return; }
    const source = code!.getCode(), says = which === 'lesson' ? explainIn(source, line, lesson!.lines, shared).says : !canRead(source, line) ? null : typeof which !== 'number' ? (which === 'auto' ? words.autoLines : which === 'turret' || which === 'second' && launcher2() === 'turret' ? [...words.turretLines, ...words.lines] : words.lines).find((l) => text.includes(l.match))?.says ?? explainLine(text, shared) : explainLine(text, fixWords.lines, shared);
    mount(told, el('p', { class: 'arena-line', text: `Line ${line}` }), el('p', { text: says ?? (canRead(source, line) ? words.code.yours : CANNOT_READ) }));
  }
  function showError(e: FriendlyError): void {
    code?.error(e.line);
    mount(told, el('p', { class: 'arena-error', text: e.line ? `Line ${e.line}. ${e.headline}` : e.headline }), e.fix ? el('p', { text: e.fix }) : null, el('details', {}, el('summary', { text: 'Show the real error' }), el('pre', { text: e.raw })));
  }
  function run(): void {
    const text = program(), wrong = on.run(text, which);
    code?.error(null);
    if (wrong) { showError(wrong); return; }
    keep(text);
    editing = false;
    mount(told, el('p', { text: which === 'auto' || which === 'lesson' && !lesson!.driver ? 'Watch it. Nobody is driving now, only your code.' : 'Running on your robot now. Drive it and see.' }));
    on.running();
  }
  function putBack(): void {
    const old = program(), first = fresh();
    if (old === first) { mount(told, el('p', { text: 'This is already the program you started with.' })); return; }
    const put = (text: string) => { code!.setCode(text, true); run(); };
    put(first);
    mount(told, el('p', { text: 'This is the program you started with.' }), button('Undo that', () => put(old)));
  }
  /** The whole OpMode file goes to the clipboard and nowhere else. */
  async function copy(): Promise<void> {
    const text = program(), { unit, diagnostics } = parse(text);
    const problem = diagnostics.find((d) => d.severity === 'error') ?? checkNames(unit)[0];
    const name = /\bclass\s+(\w+)/.exec(text)?.[1] ?? 'MyDrive';
    try {
      await navigator.clipboard.writeText(text);
      mount(told, el('p', { text: problem ? `Copied, but line ${problem.line} still has a problem. Fix it before you use the code.` : `Copied. In Android Studio, paste it into a new file called ${name}.java in the teamcode folder.` }), problem ? null : el('p', { text: 'Ask your code lead before you run it.' }));
    } catch { mount(told, el('p', { text: 'This browser did not allow copying. Click in the code, select all of it, and copy it by hand.' })); }
  }

  /* ---------------------------------------------------------------- fixes */
  function paintTask(goals?: Verdict['goals']): void {
    const a = FIXES[which as number]!;
    mount(task, el('h3', { text: a.title }), el('p', { text: a.ask }),
      el('ul', { class: 'goals' }, ...a.goals.map((g, i) => el('li', { class: goals?.[i]?.met ? 'goal is-met' : 'goal' }, el('span', { class: 'goal-mark', 'aria-hidden': 'true' }), el('span', { text: g.label }), goals?.[i]?.met ? el('span', { class: 'visually-hidden', text: ' (done)' }) : null))),
      ...a.hints.slice(0, hints).map((h, i) => el('p', { class: 'hint' }, el('strong', { text: `Hint ${i + 1}. ` }), h)));
    hintButton.disabled = hints >= a.hints.length;
    hintButton.textContent = hints === 0 ? 'Hint' : hints < a.hints.length ? 'Next hint' : 'No more hints';
    if (hints) task.lastElementChild!.scrollIntoView({ block: 'nearest' });
  }
  async function checkFix(): Promise<void> {
    if (checking || typeof which !== 'number') return;
    checking = true;
    const at = which, a = FIXES[at]!, text = program();
    checkButton.textContent = 'Checking';
    code!.error(null);
    try {
      const v = await check(text, SCENE, a, fixFile(at));
      if (which !== at) return;
      paintTask(v.goals);
      if (v.passed) {
        if (!fixDone(at)) saveArena({ fixed: [...arenaSaved().fixed, String(at + 1)] });
        run();
        mount(told, el('p', { class: 'says says-yes' }, el('strong', { text: 'Fixed. ' }), v.done),
          el('div', { class: 'arena-buttons' }, at + 1 < FIXES.length ? button('Next fix', () => on.openFix(at + 1), true) : button('Free drive', on.freeDrive, true)));
      } else {
        const h = v.help!, e = v.run.error;
        code!.error(e?.line ?? null);
        mount(told, el('p', { class: e ? 'arena-error' : 'help-says', text: e ? e.headline : h.say }), v.trial && !e ? el('p', { text: `That was a test drive with ${v.trial}.` }) : null, el('p', {}, el('strong', { text: 'Try this: ' }), h.attempt));
      }
    } catch (e) {
      mount(told, el('p', { text: e instanceof TookTooLong ? 'Your program was still going, so it was stopped. Look for a loop that never ends.' : 'The check did not start. Your code is safe. Try again.' }));
    } finally { checking = false; checkButton.textContent = 'Check my fix'; }
  }

  function paintScreen(): void {
    screen.parentElement!.hidden = !shown.length;
    mount(screen, ...shown.slice(0, 8).flatMap((l) => [el('dt', { text: l.key }), el('dd', { text: l.value })]));
  }
  function open(want: boolean, keyboard: boolean): void {
    isOpen = want;
    element.hidden = !want;
    on.toggled(want);
    if (!want) { editing = false; on.closed(); return; }
    const view = build();
    paintScreen();
    // With a keyboard the cursor goes to the code. A phone would throw up its keys over the arena.
    if (keyboard) view.focus();
  }
  return {
    element, program, open,
    get isOpen() { return isOpen; },
    get editing() { return editing; },
    get which() { return which; },
    load(w) { if (w === which) return; which = w; show(); },
    point(line) { open(true, false); code!.running(line); explain(line); },
    broke(e) {
      open(true, false);
      if (e) showError(e); else mount(told, el('p', { text: 'Your program reached its last line, so the robot stopped. Run it to start again.' }));
    },
    telemetry(lines) { shown = lines; if (isOpen) paintScreen(); },
    destroy() { code?.destroy(); },
  };
}
