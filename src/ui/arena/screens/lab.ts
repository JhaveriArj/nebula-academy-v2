import names from '../../../../content/learn/names.json';
import words from '../../../../content/arena/arena.json';
import fixWords from '../../../../content/arena/fixes.json';
import autoFile from '../../../../content/arena/presets/auto.java?raw';
import shared from '../../../../content/arena/shared-lines.json';
import { check, TookTooLong } from '../../../club/client';
import { CANNOT_READ, canRead, explainIn, explainLine } from '../../../club/lines';
import type { Activity, LineNote, Scene, Verdict } from '../../../club/types';
import { learnHref, lessonFor, type loadLearn } from '../../../learn/course';
import { arenaSaved, MOST_MINE, saveArena } from '../../../progress/arenaStore';
import { learnDraft, nextLearn } from '../../../progress/store';
import type { FriendlyError } from '../../../runtime/errorTranslator';
import { check as checkNames } from '../../../runtime/java/checker';
import { parse } from '../../../runtime/java/parser';
import { STOCK } from '../../../sim/arena/builds';
import { lessonSetup } from '../../../sim/arena/lesson';
import { placeAt } from '../../../sim/arena/rounds';
import { createCodeView, type CodeView } from '../../club/codeView';
import { el, mount } from '../../dom';
import { icon } from '../../icons';
import type { Ctx } from '../ctx';
import { button, select } from '../parts';
import { AUTOS, DRIVING, autoJava, driveJava, type AutoId, type DriveId } from '../presets';
import { needsFloor, placeNow, robotNow } from '../setup';

/* The Code Lab: Java on one side and the robot it drives on the other. Run, stop, put the robot back, slow it
   down or go one step at a time. A program saved here can be picked before a match. */

type Fix = Activity & { try: string; begin: { x: number; z: number } };
const FIXES = fixWords.fixes as unknown as Fix[], SCENE = fixWords.scene as Scene;
const FILES = import.meta.glob<string>('../../../../content/arena/fix/start-*.java', { query: '?raw', import: 'default', eager: true });
const fixFile = (n: number): string => FILES[`../../../../content/arena/fix/start-${n + 1}.java`]!;
type Loaded = Awaited<ReturnType<typeof loadLearn>>;
interface FromLesson { all: Loaded; id: string; n: number; title: string; starter: string; source: string; lines: LineNote[]; fold: string; driver: boolean }

/** Which program is open: `drive`, `auto`, `lesson`, `fix:0`, `recorded`, `mine:<id>` or `preset:auto:<id>`. */
type Which = string;

export interface Lab {
  open(lesson: Loaded | null): void;
  close(): void;
  readonly editing: boolean;
  lineOf(n: number): string;
  point(n: number): void;
  broke(e: FriendlyError | null): void;
  /** The 30 seconds of an auto are over. */
  over(): void;
  /** The look back has closed. */
  shown(): void;
  frame(): void;
  destroy(): void;
}

export function createLab(c: Ctx): Lab {
  let which: Which = 'drive', editing = false, checking = false, hints = 0, lesson: FromLesson | null = null, running = false, lit = 0, at = 0;
  /** Changes to a preset that is not saved, for as long as the page is open. */
  const loose = new Map<string, string>();
  let recorded = '';
  let code: CodeView | null = null;
  const element = el('div', { class: 'lab' }), picker = el('div'), told = el('div', { class: 'lab-told', role: 'status' }), task = el('section', { class: 'lab-task', 'aria-label': 'What to fix' }), saver = el('div', { class: 'lab-save' });
  const runButton = el('button', { type: 'button', class: 'btn btn-go', onclick: () => run() }, icon('run', 18), 'Run'), stopButton = button('Stop', () => stop()), resetButton = button('Reset', () => reset()), stepButton = button('Step', () => step());
  const checkButton = button('Check my fix', () => void checkFix()), hintButton = button('Hint', () => { hints++; paintTask(); });
  const speed = select<'1' | '0.5' | '0.1'>('Speed', [{ id: '1', name: 'Full' }, { id: '0.5', name: 'Half' }, { id: '0.1', name: 'One tenth' }], '1', (v) => { c.stage.stepping = false; c.stage.pace = Number(v); });
  element.addEventListener('focusout', (e) => { if (!code?.element.contains(e.relatedTarget as Node | null)) editing = false; });

  const fixAt = () => (which.startsWith('fix:') ? Number(which.slice(4)) : null);
  const turret = () => robotNow().turret;
  /** The program somebody would start from. */
  function fresh(w = which): string {
    if (w === 'drive') return driveJava('standard', robotNow());
    if (w === 'auto') return autoFile;
    if (w === 'lesson') return lesson!.source;
    if (w === 'recorded') return recorded;
    if (w.startsWith('fix:')) return fixFile(Number(w.slice(4)));
    if (w.startsWith('mine:')) return arenaSaved().mine.find((m) => `mine:${m.id}` === w)?.code ?? '';
    const [, kind, id] = w.split(':');
    return kind === 'auto' ? autoJava(id as AutoId) : driveJava(id as DriveId, robotNow());
  }
  function saved(w = which): string {
    const s = arenaSaved();
    if (w === 'drive') return (turret() ? s.turret : s.code) ?? fresh(w);
    if (w === 'auto') return s.auto ?? fresh(w);
    if (w === 'lesson') { const kept = s.lessons[lesson!.id]; return kept?.from === lesson!.source ? kept.now : lesson!.source; }
    if (w.startsWith('fix:')) return s.fixes[Number(w.slice(4)) + 1] ?? fresh(w);
    return loose.get(w) ?? fresh(w);
  }
  function keep(text: string): void {
    const s = arenaSaved();
    if (which === 'drive') saveArena(turret() ? { turret: text } : { code: text });
    else if (which === 'auto') saveArena({ auto: text });
    else if (which === 'lesson') saveArena({ lessons: { ...s.lessons, [lesson!.id]: { from: lesson!.source, now: text } } });
    else if (which.startsWith('fix:')) saveArena({ fixes: { ...s.fixes, [Number(which.slice(4)) + 1]: text } });
    else if (which.startsWith('mine:')) saveArena({ mine: s.mine.map((m) => (`mine:${m.id}` === which ? { ...m, code: text, kind: kindOf(text) } : m)) });
    else loose.set(which, text);
  }
  const kindOf = (text: string): 'auto' | 'drive' => (/@Autonomous\b/.test(text) ? 'auto' : 'drive');
  const program = () => code?.getCode() ?? saved();
  const tell = (...nodes: (Node | null)[]) => mount(told, ...nodes), say = (text: string) => tell(el('p', { text }));

  /* ---------------------------------------------------------------- the editor */
  function build(): CodeView {
    if (code) return code;
    code = createCodeView({ label: 'The robot’s Java', foldAbove: ['driveSpeed =', 'launchPlace =', ...(lesson ? [lesson.fold] : [])], foldMore: { after: ['extraThrow =', 'launchSpeed ='], to: 'waitForStart();', text: 'Show more set-up' }, whole: true, onChange: () => code!.error(null), onLine: explain, onRun: () => run() });
    code.element.addEventListener('focusin', () => { editing = true; });
    return code;
  }
  function paint(): void {
    const s = arenaSaved(), n = fixAt();
    const list = [
      ...(lesson ? [{ id: 'lesson', name: `Lesson ${lesson.n}: ${lesson.title}`, group: 'Your lesson' }] : []),
      { id: 'drive', name: 'My driving program', group: 'My programs' }, { id: 'auto', name: 'My auto', group: 'My programs' }, ...(recorded ? [{ id: 'recorded', name: 'My recorded auto', group: 'My programs' }] : []), ...s.mine.map((m) => ({ id: `mine:${m.id}`, name: `${m.name} (preset)`, group: 'My programs' })),
      ...AUTOS.map((a) => ({ id: `preset:auto:${a.id}`, name: a.name, group: 'Auto presets' })), ...DRIVING.map((d) => ({ id: `preset:drive:${d.id}`, name: d.name, group: 'Driving presets' })),
      ...FIXES.map((f, i) => ({ id: `fix:${i}`, name: `${i + 1}. ${f.title}${s.fixed.includes(String(i + 1)) ? ' (fixed)' : ''}`, group: 'Fix the code' }))];
    mount(picker, select('Program', list, which, (id) => load(id)));
    checkButton.hidden = hintButton.hidden = task.hidden = n === null;
    mount(saver);
    saver.hidden = n !== null || which === 'lesson';
    if (!saver.hidden) mount(saver, button('Save as my preset', () => saveMine()), which.startsWith('mine:') ? button('Delete this preset', () => { const m = s.mine.find((x) => `mine:${x.id}` === which)!; c.ask(`Delete ${m.name}?`, 'You cannot pick it before a match any more.', { text: 'Delete it', go: () => { saveArena({ mine: arenaSaved().mine.filter((x) => x.id !== m.id) }); load('drive'); } }, { text: 'Keep it', main: true }); }) : null);
  }
  function load(w: Which): void {
    which = w; hints = 0;
    build().setCode(saved(), true);
    code!.error(null); code!.running(null); lit = 0;
    paint();
    const n = fixAt();
    if (n !== null) { paintTask(); say(`Drive it first. ${FIXES[n]!.try}`); } else say(w === 'lesson' ? words.code.lesson : w === 'recorded' ? 'This is what you drove. Press Run to watch it. Save it as your preset to use it in a match.' : w.startsWith('preset:') ? 'This is a copy of a preset. Change a number, then press Run. Save it as your preset to use it in a match.' : kindOf(saved()) === 'auto' ? words.code.auto : words.code.intro);
    reset();
    // Something to drive straight away, but a program that drives alone waits for Run.
    if (kindOf(saved()) === 'drive') run(true);
  }
  function explain(line: number): void {
    const text = (code?.lineText(line) ?? '').trim();
    if (/^\/\/|^$/.test(text)) { say(text ? text.replace(/^\/\/\s*/, '') : words.code.blank); return; }
    const source = code!.getCode(), says = which === 'lesson' ? explainIn(source, line, lesson!.lines, shared).says : !canRead(source, line) ? null : fixAt() === null ? (kindOf(source) === 'auto' ? words.autoLines : [...words.turretLines, ...words.lines]).find((l) => text.includes(l.match))?.says ?? explainLine(text, shared) : explainLine(text, fixWords.lines, shared);
    tell(el('p', { class: 'lab-line', text: `Line ${line}` }), el('p', { text: says ?? (canRead(source, line) ? words.code.yours : CANNOT_READ) }));
  }
  function showError(e: FriendlyError): void {
    code?.error(e.line);
    tell(el('p', { class: 'lab-error', text: e.line && !e.headline.startsWith('Line ') ? `Line ${e.line}. ${e.headline}` : e.headline }), e.fix ? el('p', { text: e.fix }) : null, el('details', {}, el('summary', { text: 'Show the real error' }), el('pre', { text: e.raw })));
  }

  /* ---------------------------------------------------------------- the robot */
  /** Puts the robot and the balls back. `java` starts at once. */
  function begin(java: string | null): string | null {
    const kind = kindOf(program()), auto = kind === 'auto' && which !== 'lesson', spec = which === 'lesson' || fixAt() !== null ? STOCK.quick : robotNow(), n = fixAt(), scene = lesson?.all.lesson.scene;
    const floor = which.startsWith('preset:auto:') && needsFloor(which.split(':')[2]!);
    return c.stage.begin({
      mode: 'lab', id: auto ? 'auto' : 'free', picks: { make: spec.make, make2: 'quick', level: 'easy', spec, side: 'red' }, seed: 1, drive: auto ? '' : java ?? '', ...(auto && java ? { auto: java } : {}), help: false, slide: arenaSaved().slide, camera: 'chase',
      ...(which === 'lesson' ? { change: lessonSetup(lesson!.all.lesson), lesson: { pairs: scene!.robot === 'tank', gentle: !lesson!.driver, count: !lesson!.driver } } : n !== null ? { change: { start: { ...FIXES[n]!.begin, heading: 0 } } } : auto ? { change: { start: placeAt(placeNow(), 'red', 0.2286), ...(floor ? { floor: true } : {}) } } : {}),
      ...((auto || which === 'lesson' && !lesson!.driver) ? { hands: false as const } : {}),
    });
  }
  function run(quiet = false): void {
    const text = program(), auto = kindOf(text) === 'auto';
    c.stage.stepping = false;
    code?.error(null); code?.running(null); lit = 0;
    // The checks come before the robot is touched, so a mistake never moves it.
    const wrong = c.stage.game[auto && which !== 'lesson' ? 'setAuto' : 'run'](text);
    if (wrong) { running = false; dress(); if (!quiet) showError(wrong); return; }
    if (auto || which === 'lesson' || !running) begin(text); else c.stage.run(text);
    running = true;
    if (!quiet) { keep(text); say(auto || which === 'lesson' && !lesson!.driver ? 'Watch it. Nobody is driving now, only your code.' : 'Running on your robot now. Drive it and see.'); editing = false; c.stage.focus(); }
    dress();
  }
  function stop(): void { c.stage.game.stop(); running = false; code?.running(null); lit = 0; say('Stopped. Press Run to start it again.'); dress(); }
  function reset(): void { running = false; begin(null); c.stage.game.stop(); code?.running(null); lit = 0; dress(); }
  function step(): void {
    if (!running) { run(); if (!running) return; }
    editing = false;
    c.stage.step(c.stage.game.ready > 0 ? 160 : 1);
    say('One step is one fiftieth of a second. The orange line is where your code is.');
    dress();
  }
  function dress(): void { stopButton.disabled = !running; resetButton.disabled = false; }

  function saveMine(): void {
    const text = program(), kind = kindOf(text), wrong = c.stage.game[kind === 'auto' ? 'setAuto' : 'run'](text), old = arenaSaved().mine;
    if (wrong) { showError(wrong); return; }
    const now = old.find((m) => `mine:${m.id}` === which && m.kind === kind);
    const put = (id: string, name: string) => {
      saveArena({ mine: [...old.filter((m) => m.id !== id), { id, name, kind, code: text }] });
      loose.delete(which); which = `mine:${id}`; paint();
      say(`Saved. Pick ${name} on the Play page, under ${kind === 'auto' ? 'First 30 seconds' : 'Driving'}.`);
    };
    // The site has no boxes to type in, so a preset gets a plain name and the next free number.
    const fresh = () => {
      if (old.length >= MOST_MINE) { say(`You have ${MOST_MINE} presets, which is as many as fit. Delete one to make room.`); return; }
      const plain = kind === 'auto' ? 'My auto' : 'My driving';
      let name = plain;
      for (let n = 2; old.some((m) => m.name === name); n++) name = `${plain} ${n}`;
      put(`m${Date.now().toString(36)}`, name);
    };
    if (now) c.ask('Save as my preset', `This program is ${now.name}.`, { text: `Replace ${now.name}`, main: true, go: () => put(now.id, now.name) }, { text: 'Save as a new one', go: fresh });
    else fresh();
  }
  function putBack(): void {
    const old = program(), first = which.startsWith('mine:') ? saved() : fresh();
    if (old === first) { say('This is already the program you started with.'); return; }
    const put = (text: string) => { code!.setCode(text, true); keep(text); };
    put(first);
    tell(el('p', { text: 'This is the program you started with.' }), button('Undo that', () => { put(old); say('Your changes are back.'); }));
  }
  /** The whole OpMode file goes to the clipboard and nowhere else. */
  async function copy(): Promise<void> {
    const text = program(), { unit, diagnostics } = parse(text), problem = diagnostics.find((d) => d.severity === 'error') ?? checkNames(unit)[0], name = /\bclass\s+(\w+)/.exec(text)?.[1] ?? 'MyDrive';
    try {
      await navigator.clipboard.writeText(text);
      tell(el('p', { text: problem ? `Copied, but line ${problem.line} still has a problem. Fix it before you use the code.` : `Copied. In Android Studio, paste it into a new file called ${name}.java in the teamcode folder.` }), problem ? null : el('p', { text: 'Ask your code lead before you run it.' }));
    } catch { say('This browser did not allow copying. Click in the code, select all of it, and copy it by hand.'); }
  }

  /* ---------------------------------------------------------------- fixes */
  function paintTask(goals?: Verdict['goals']): void {
    const a = FIXES[fixAt()!]!;
    mount(task, el('h2', { text: a.title }), el('p', { text: a.ask }), el('ul', { class: 'goals' }, ...a.goals.map((g, i) => el('li', { class: goals?.[i]?.met ? 'goal is-met' : 'goal' }, el('span', { class: 'goal-mark', 'aria-hidden': 'true' }), el('span', { text: g.label }), goals?.[i]?.met ? el('span', { class: 'visually-hidden', text: ' (done)' }) : null))), ...a.hints.slice(0, hints).map((h, i) => el('p', { class: 'hint' }, el('strong', { text: `Hint ${i + 1}. ` }), h)));
    hintButton.disabled = hints >= a.hints.length;
    hintButton.textContent = hints === 0 ? 'Hint' : hints < a.hints.length ? 'Next hint' : 'No more hints';
  }
  async function checkFix(): Promise<void> {
    const n = fixAt();
    if (checking || n === null) return;
    checking = true;
    const a = FIXES[n]!, text = program(), here = which;
    checkButton.textContent = 'Checking';
    code!.error(null);
    try {
      const v = await check(text, SCENE, a, fixFile(n));
      if (which !== here) return;
      paintTask(v.goals);
      if (v.passed) {
        if (!arenaSaved().fixed.includes(String(n + 1))) saveArena({ fixed: [...arenaSaved().fixed, String(n + 1)] });
        run(); paint();
        tell(el('p', { class: 'says says-yes' }, el('strong', { text: 'Fixed. ' }), v.done), n + 1 < FIXES.length ? button('Next fix', () => load(`fix:${n + 1}`)) : button('Open my driving program', () => load('drive')));
      } else {
        const h = v.help!, e = v.run.error;
        code!.error(e?.line ?? null);
        tell(el('p', { class: e ? 'lab-error' : 'help-says', text: e ? e.headline : h.say }), v.trial && !e ? el('p', { text: `That was a test drive with ${v.trial}.` }) : null, el('p', {}, el('strong', { text: 'Try this: ' }), h.attempt));
      }
    } catch (e) { say(e instanceof TookTooLong ? 'Your program was still going, so it was stopped. Look for a loop that never ends.' : 'The check did not start. Your code is safe. Try again.'); } finally { checking = false; checkButton.textContent = 'Check my fix'; }
  }
  /** The last line of a lesson's program has run. */
  function lessonOver(): void {
    const after = nextLearn(), s = c.stage.game.arena.timeS, points = c.stage.game.arena.score().red.total;
    c.stage.sound.play('medal');
    tell(el('p', {}, el('strong', { text: 'That was your code. ' }), `It drove the robot for ${s.toFixed(1)} seconds, and nobody touched the controls.${points ? ` It scored ${points} points.` : ''}`),
      after ? el('a', { class: 'btn', href: learnHref(after.id), text: `Next: ${lessonFor(after.id)!.title}` }) : el('a', { class: 'btn', href: learnHref(lesson!.id), text: `Back to lesson ${lesson!.n}` }));
  }
  function lookBack(): void {
    const { past } = c.stage.game, end = past.at(-1)?.shown.t ?? 0;
    c.stage.replay(past.filter((m) => m.shown.t > end - 10), false);
  }

  return {
    get editing() { return editing; },
    open(all) {
      if (all?.lesson.end.arena) { const { stop: l, lesson: j } = all; lesson = { all, id: l.id, n: l.n, title: l.title, starter: all.code[j.build.code]!, source: learnDraft(l.id, 'build') ?? all.code[j.build.code]!, lines: [...j.lines, ...all.lines], fold: j.fold ?? 'waitForStart', driver: j.scene.period === 'driver' }; which = 'lesson'; } else if (which === 'lesson' && !lesson) which = 'drive';
      if (c.open) { which = c.open.program; c.open = null; }
      if (c.recorded) { recorded = c.recorded; loose.delete('recorded'); c.recorded = null; which = 'recorded'; }
      if (which.startsWith('mine:') && !arenaSaved().mine.some((m) => `mine:${m.id}` === which)) which = 'drive';
      build();
      mount(element, el('header', { class: 'lab-top' }, button('Back', () => c.go('hub'), false, { class: 'btn sheet-back' }), el('h1', { text: 'Code Lab' }), picker), task, code!.element, told,
        el('div', { class: 'lab-bar' }, runButton, stopButton, resetButton, stepButton, speed, checkButton, hintButton),
        el('div', { class: 'lab-foot' }, saver, button('Why did it do that?', lookBack), button('Copy my code', () => void copy()), button('Put it back', putBack), el('p', { class: 'lab-names', text: names.note })));
      c.sheet('lab', 'Code Lab', element);
      c.stage.room('var(--lab)');
      load(which);
    },
    close() { editing = false; running = false; },
    lineOf: (n) => program().split('\n')[n - 1] ?? '',
    point(n) { build().running(n); explain(n); },
    broke(e) { running = false; dress(); if (which === 'lesson' && !e) { lessonOver(); return; } if (e) showError(e); else say('Your program reached its last line, so the robot stopped. Press Run to start again.'); },
    over() { running = false; dress(); const p = c.stage.game.arena.autoNow().red; say(`30 seconds are over. Your auto scored ${p.total} points: ${p.leave} for leaving the wall, ${p.tips} HIVE TIPS and ${p.park} for parking.`); },
    shown() { code?.running(null); },
    frame() {
      // Lighting a line many times a second would only flicker, so it is for slow motion and steps.
      const slow = c.stage.stepping || c.stage.pace < 1, n = slow && running ? c.stage.game.line : 0, t = performance.now();
      if (n === lit || (n && t - at < 60)) return;
      lit = n; at = t;
      code?.running(n || null);
    },
    destroy() { code?.destroy(); code = null; },
  };
}
