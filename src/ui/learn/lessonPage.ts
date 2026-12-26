import names from '../../../content/learn/names.json';
import { check, TookTooLong } from '../../club/client';
import { fill } from '../../club/facts';
import { mixed } from '../../club/order';
import type { Activity, Facts, Option, Question, Trial, Verdict } from '../../club/types';
import { course, learnHref, lessonFor, loadLearn, loadLearnReview, type Loaded } from '../../learn/course';
import type { Checklist, Task } from '../../learn/types';
import { learnDraft, learnPassed, learnPassedIds, learnStep, markLearnPassed, openedAfterBreak, setLearnDraft, setLearnStep, type LearnPart } from '../../progress/store';
import { createBench } from '../club/bench';
import { el, mount, prefersReducedMotion } from '../dom';
import { createDial } from './dial';
import { missed, nebula, won } from './nebula';
import { withWords } from './words';

/* One lesson: Try it, Guess, Change, Build, Done. Straight to the robot, one idea at a time, and
   after every run: what happened, why, and what to try. */

const STEPS = ['Try it', 'Guess', 'Change', 'Build', 'Done'] as const;
/** Misses before a smaller step is offered, and before a similar program is shown. */
const SMALLER_AFTER = 2;
const WORKED_AFTER = 4;
const narrow = () => matchMedia('(max-width: 899px)').matches;

export async function learnLessonPage(id: string): Promise<HTMLElement> {
  const loaded = await loadLearn(id);
  const from = openedAfterBreak() ? learnPassedIds().filter((p) => p !== id).pop() : undefined;
  const q = from ? await loadLearnReview(from) : null;
  return build(loaded, from && q ? { from: lessonFor(from)!.title, q } : null);
}

function build({ stop, lesson, code, lines }: Loaded, review: { from: string; q: Question } | null): HTMLElement {
  const { scene } = lesson;
  const driver = scene.period === 'driver';
  const after = course.lessons.find((l) => l.n > stop.n && l.ready);
  const small: Task = { ...lesson.build, hints: [], ...lesson.build.small };
  const taskOf = (p: LearnPart): Task => (p === 'change' ? lesson.change : p === 'build' ? lesson.build : p === 'small' ? small : lesson.end.practice[Number(p.at(-1))]!);

  let step = 0;
  /** What Run checks. Null on the steps that only show something. */
  let part: LearnPart | null = null;
  let busy = false;
  let hints = 0;
  let misses = 0;
  let guess: Option | null = null;

  /* ------------------------------------------------------------ frame */

  const button = (text: string, onclick: () => void, go = false) => el('button', { type: 'button', class: go ? 'btn btn-go' : 'btn', text, onclick });
  const task = el('section', { class: 'task', 'aria-label': 'What to do' });
  const message = el('div', { class: 'message', 'aria-live': 'polite' });
  const runButton = button('Run', () => void run(), true);
  const driveButton = button('Drive it', toggleDrive);
  driveButton.classList.add('drive-go'); // The one button a phone keeps while driving.
  const slowButton = button('Slow motion', () => { show('field'); bench.slow(); });
  const hintButton = button('Hint', () => { hints++; paintHints(); });
  const againButton = button('Start again', startAgain);
  const hintBox = el('div', { class: 'hints' });
  const bar = el('div', { class: 'runbar' }, runButton, driveButton, slowButton, hintButton, againButton);
  const nav = el('ol', { class: 'steps' }, ...STEPS.map((name, i) => el('li', {}, el('button', { type: 'button', class: 'step', onclick: () => go(i) }, el('span', { text: name })))));

  const bench = createBench({
    scene, books: [lesson.lines, lines], label: `Java code for ${stop.title}`, foldAbove: lesson.fold ?? 'waitForStart',
    ...(lesson.notYet ? { notYet: lesson.notYet } : {}),
    onChange: (text) => { if (part) setLearnDraft(stop.id, part, text); driveButton.textContent = 'Drive it'; bench.code.error(null); slowButton.disabled = true; },
    onRun: () => void run(),
  });
  let stopListening: (() => void) | null = null;
  if (lesson.dial !== undefined) {
    const dial = createDial(lesson.dial);
    bench.viewPanel.querySelector('.view-field')!.append(dial.element);
    stopListening = bench.onFrame((f) => dial.show(f.headingDeg - scene.start.headingDeg));
  }

  const tabs = (['code', 'field'] as const).map((name) => el('button', { type: 'button', class: 'tab', text: name === 'code' ? 'Code' : 'Field', onclick: () => show(name) }));
  function show(name: 'code' | 'field'): void {
    page.dataset.show = name;
    tabs.forEach((t, i) => t.setAttribute('aria-pressed', String((i === 0) === (name === 'code'))));
    if (name === 'field' && narrow()) requestAnimationFrame(() => bench.viewPanel.scrollIntoView({ block: 'start' }));
  }

  const page = el('div', { class: 'lesson learn-lesson' },
    el('div', { class: 'lesson-top' }, el('h1', { class: 'lesson-title' }, el('a', { class: 'lesson-number', href: '#/learn', 'aria-label': `Lesson ${stop.n}. All lessons`, text: String(stop.n) }), stop.title), nav),
    el('div', { class: 'lesson-body' },
      el('div', { class: 'work' }, task, el('div', { class: 'tabs', role: 'group', 'aria-label': 'Show' }, ...tabs), bench.codePanel, bar),
      bench.viewPanel));

  const words = (text: string) => withWords(text, lesson.words);
  const heading = (text: string) => el('h2', { tabindex: '-1', text });
  /** What happened, why, and what to try, in that order every time. */
  function told(good: boolean, what: string, why: string | null, then: string | null, helper: HTMLElement | null, ...next: (HTMLElement | null)[]): HTMLElement {
    return el('div', { class: `told${good ? ' is-good' : ''}` }, helper,
      el('dl', {}, el('dt', { text: good ? 'It worked' : 'What happened' }), el('dd', { text: what }),
        ...(why ? [el('dt', { text: 'Why' }), el('dd', { text: why })] : []), ...(then ? [el('dt', { text: 'Try this' }), el('dd', { text: then })] : [])),
      next.some(Boolean) ? el('div', { class: 'task-next' }, ...next) : null);
  }
  const onward = (text: string, to: number) => button(text, () => go(to), true);

  /* ------------------------------------------------------------ steps */

  function paintBar(kind: 'run' | 'work' | 'none'): void {
    bar.hidden = kind === 'none';
    hintButton.hidden = kind !== 'work' || !part || taskOf(part).hints.length === 0;
    againButton.hidden = kind !== 'work';
    driveButton.hidden = kind !== 'work' || !driver;
    slowButton.disabled = true;
    runButton.classList.add('btn-go');
  }

  function go(to: number): void {
    step = to;
    part = null;
    misses = 0;
    if (to < 4 || learnPassed(stop.id)) setLearnStep(stop.id, to);
    page.dataset.step = String(to);
    page.dataset.code = to === 1 || to === 4 ? 'off' : 'on';
    const seen = Math.max(to, learnPassed(stop.id) ? 5 : 0);
    nav.querySelectorAll('button').forEach((b, i) => {
      if (i === to) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current');
      b.classList.toggle('is-done', i < seen);
    });
    // On a phone the row of steps is wider than the screen.
    const now = nav.querySelector<HTMLElement>('[aria-current]')!;
    nav.scrollLeft = now.offsetLeft - (nav.clientWidth - now.offsetWidth) / 2;
    mount(message);
    mount(hintBox);
    show('code');
    if (to === 0) opening(); else if (to === 1) askGuess(); else if (to === 2) openPart('change'); else if (to === 3) openPart('build'); else void finish();
    task.scrollTop = 0;
    scrollTo(0, 0);
    task.querySelector('h2')?.focus({ preventScroll: true });
  }

  /** The robot is standing where the winning run left it. */
  let stood = false;
  function load(name: string, editable: boolean, text = code[name]!, trial?: Partial<Trial>): void {
    stood = false;
    bench.reset();
    bench.stand(trial?.start);
    bench.code.setCode(text, editable);
    bench.fresh();
    // The box to stop in is painted while stopping there is the goal, and on the steps that only show something.
    bench.showZone(part === null ? !!scene.zone : taskOf(part).goals.some((g) => 'inZone' in g.when));
  }

  function opening(): void {
    load(lesson.tryIt.code, false, undefined, lesson.tryIt.trial);
    mount(task, review ? reviewCard(review) : null, heading(lesson.tryIt.title), words(lesson.tryIt.says), message);
    paintBar('run');
  }

  function reviewCard(r: { from: string; q: Question }): HTMLElement {
    const reply = el('div', { 'aria-live': 'polite' });
    const options = mixed(r.q.options, r.q.ask).map(({ option: o }) => el('button', { type: 'button', class: 'option', 'aria-pressed': 'false', text: o.text, onclick: (e: Event) => {
      options.forEach((b) => b.setAttribute('aria-pressed', String(b === e.currentTarget)));
      mount(reply, el('p', { class: 'says' }, el('strong', { text: o.correct ? 'Yes. ' : 'Not quite. ' }), o.says));
    } }));
    return el('details', { class: 'review' }, el('summary', { text: `Welcome back. One quick question from "${r.from}"` }),
      el('p', { class: 'ask', text: r.q.ask }), r.q.code ? el('pre', { class: 'snippet' }, el('code', { text: r.q.code })) : null, el('div', { class: 'options' }, ...options), reply);
  }

  function askGuess(): void {
    const g = lesson.guess;
    guess = null;
    load(g.code, false, undefined, g.trial);
    const lock = button('Lock in my guess and run it', () => void run(), true);
    lock.disabled = true;
    const options = mixed(g.options, g.ask).map(({ option: o }) => el('button', { type: 'button', class: 'option', 'aria-pressed': 'false', text: o.text, onclick: (e: Event) => {
      guess = o;
      options.forEach((b) => b.setAttribute('aria-pressed', String(b === e.currentTarget)));
      lock.disabled = false;
    } }));
    mount(task, heading(g.title), words(g.says),
      el('ul', { class: 'pairs' }, ...g.rows.map((r) => el('li', {}, el('code', { text: r.code }), el('span', { text: r.says })))),
      el('p', { class: 'ask', text: g.ask }), el('div', { class: 'options' }, ...options), message, el('div', { class: 'task-next' }, lock));
    paintBar('none');
  }

  function openPart(p: LearnPart): void {
    part = p;
    page.dataset.code = 'on';
    hints = 0;
    const a = taskOf(p);
    load(a.code, true, learnDraft(stop.id, p) ?? code[a.code]!, a.trials?.[0]);
    mount(message);
    mount(hintBox);
    mount(task, heading(a.title), words(a.ask), message, hintBox);
    paintBar('work');
    show('code');
    task.scrollTop = 0;
  }

  function startAgain(): void {
    const p = part!;
    const old = bench.code.getCode();
    setLearnDraft(stop.id, p, null);
    openPart(p);
    if (old === code[taskOf(p).code]) return;
    mount(message, el('div', { class: 'note' }, el('p', { text: 'The first version of the code is back.' }),
      button('Undo that', () => { setLearnDraft(stop.id, p, old); openPart(p); })));
  }

  function paintHints(): void {
    const all = taskOf(part!).hints;
    hints = Math.min(hints, all.length);
    mount(hintBox, ...all.slice(0, hints).map((h, i) => el('p', { class: 'hint' }, el('strong', { text: `Hint ${i + 1}: ` }), h)));
    hintButton.hidden = hints === all.length;
    hintBox.scrollIntoView({ block: 'nearest' });
    requestAnimationFrame(() => bench.code.toWork());
  }

  async function finish(): Promise<void> {
    const { end } = lesson;
    if (!stood) load(lesson.build.code, false, learnDraft(stop.id, 'build') ?? code[lesson.build.code]!);
    paintBar('none');
    if (!learnPassed(stop.id)) {
      mount(task, heading('Almost there'), el('p', { text: `One thing is left: "${lesson.build.title}".` }), el('div', { class: 'task-next' }, onward('Go and finish it', 3)));
      return;
    }
    // The arena is the biggest download, so it begins while the learner reads this page.
    const saving = (navigator as { connection?: { saveData?: boolean } }).connection?.saveData;
    if (end.arena && !saving) setTimeout(() => { void Promise.all([import('../arena/page'), import('@dimforge/rapier3d-compat')]).catch(() => undefined); }, 1500);
    const arena = end.arena ? el('section', { class: 'arena-try', 'aria-label': 'Try it in the arena' }, el('div', {}, el('h3', { text: 'Try it in the arena' }), el('p', { text: end.arena.says })), el('a', { class: 'btn', href: `#/drive/${stop.id}`, text: driver ? 'Drive my code' : 'Run my code there' })) : null;
    mount(task, ...(stop.project ? partEnd() : [heading('Lesson done'), el('p', { class: 'learned' }, end.learned, ' ', end.next)]),
      el('div', { class: 'task-next' },
        !after ? el('a', { class: 'btn btn-go', href: '#/what-i-can-do', text: 'Print what I can do' }) : null,
        after ? el('a', { class: 'btn btn-go', href: learnHref(after.id), text: `Next: ${after.title}` }) : el('a', { class: 'btn', href: '#/jobs', text: 'See the team jobs' }),
        el('a', { class: 'btn', href: '#/learn', text: 'All lessons' })),
      arena,
      end.list ? checklist(end.list) : null,
      ...end.practice.map((p, i) => el('section', { class: 'extra', 'aria-label': `Extra practice: ${p.title}` }, el('h3', { text: `Extra practice: ${p.title}` }), el('p', { text: p.card }),
        el('div', { class: 'task-next' }, button('Try it', () => openPart(`practice-${i}` as LearnPart))))));
  }

  /** The end of a part: a picture of the next place, everything you can do now, and what comes next. */
  function partEnd(): HTMLElement[] {
    const part = course.parts[stop.part - 1]!, next = course.parts[stop.part], art = `${import.meta.env.BASE_URL}art/run-${next ? stop.part : 7}-wide-1900.avif`;
    return [
      el('div', { class: 'part-end' }, el('img', { src: art, alt: '', width: '1900', height: '730' }),
        el('div', {}, el('p', { text: next ? `Part ${part.n} of ${course.parts.length} finished` : 'You finished the course' }), heading(part.name))),
      el('h3', { text: 'You can now' }), el('ul', { class: 'cans' }, ...course.lessons.filter((l) => l.part === stop.part).map((l) => el('li', { text: l.can }))),
      el('p', { class: 'learned' }, ...(next ? [el('strong', { text: `Next, part ${next.n}: ${next.name}. ` }), next.says] : [lesson.end.next]))];
  }

  function checklist(list: Checklist): HTMLElement {
    return el('section', { class: 'extra ticks', 'aria-label': list.title }, el('h3', { text: list.title }), list.says ? words(list.says) : null, list.names ? el('p', { class: 'note', text: names.note }) : null,
      el('ul', {}, ...list.items.map((item) => el('li', {}, el('label', {}, el('input', { type: 'checkbox' }), el('span', { text: item }))))), list.note ? el('p', { class: 'note', text: list.note }) : null);
  }

  /* ------------------------------------------------------------ running */

  const plain = (file: string, trial: Partial<Trial> = {}): Activity => ({ title: '', ask: '', code: file, goals: [], help: [], hints: [], done: '', trials: [{ name: 'this run', ...trial }] });

  async function run(): Promise<void> {
    if (busy || step === 4 && !part) return;
    const here = step;
    const p = part;
    const activity: Activity = p ? taskOf(p) : step === 0 ? plain(lesson.tryIt.code, lesson.tryIt.trial) : plain(lesson.guess.code, lesson.guess.trial);
    busy = true;
    bench.reset();
    runButton.textContent = 'Running';
    let v: Verdict;
    try {
      v = await check(bench.code.getCode(), scene, activity, code[activity.code]!);
    } catch (e) {
      const slow = e instanceof TookTooLong;
      mount(message, told(false, slow ? 'Your program was still going, so it was stopped.' : 'The robot did not start.', null, slow ? 'Look for a loop that never ends. Your code is safe.' : 'Your code is safe. Press Run again.', null));
      return;
    } finally { busy = false; runButton.textContent = 'Run'; }
    if (step !== here || part !== p) return;
    mount(message);
    bench.load(v.run);
    bench.code.error(v.run.error?.line ?? null);
    slowButton.disabled = v.run.steps.length === 0;
    const report = () => {
      if (!p) tellShow(v.run.facts); else if (v.passed) void tellWon(p, v); else tellMiss(p, v);
      const line = v.run.error?.line;
      requestAnimationFrame(() => { if (line) bench.code.error(line); else if (p) bench.code.toWork(); });
      // Last, because showing the field and marking a line both scroll a phone's page too.
      if (narrow()) requestAnimationFrame(() => requestAnimationFrame(() => task.scrollIntoView({ block: 'start' })));
      else requestAnimationFrame(() => { task.scrollTop += message.getBoundingClientRect().top - task.getBoundingClientRect().top - 12; });
    };
    if (v.run.steps.length === 0) { report(); return; }
    show('field');
    bench.play(report, () => task.querySelector<HTMLElement>('h2')?.focus({ preventScroll: true }));
  }

  function tellShow(facts: Facts): void {
    if (step === 0) {
      const { tryIt } = lesson;
      runButton.classList.remove('btn-go');
      mount(message, told(false, fill(tryIt.what, facts), fill(tryIt.why, facts), null, stop.n === 1 ? nebula('hello') : null), el('p', { text: tryIt.next }), el('div', { class: 'task-next' }, onward('Next', 1)));
      return;
    }
    mount(task, heading(guess!.correct ? 'Your guess was right' : 'Here is what it did'), told(false, fill(lesson.guess.saw, facts), fill(guess!.says, facts), null, nebula(guess!.correct ? 'called' : 'surprise'), onward('Next: change it', 2)));
  }

  async function tellWon(p: LearnPart, v: Verdict): Promise<void> {
    const tries = misses + 1, helper = nebula(won(misses), { tries });
    // The smaller step is on the way to the build, so the misses before it still count.
    if (p !== 'small') misses = 0;
    stood = p === 'build';
    runButton.classList.remove('btn-go');
    if (p === 'build' && markLearnPassed(stop.id)) {
      page.dispatchEvent(new CustomEvent('nebula:passed', { bubbles: true }));
      await celebrate();
      if (part !== p) return;
    }
    const next = p === 'small' ? button('Back to my code', () => openPart('build'), true) : p === 'change' ? onward('Next: write it yourself', 3) : p === 'build' ? onward('Finish the lesson', 4) : onward('Back to the end of the lesson', 4);
    mount(message, told(true, v.done, null, null, helper, next, driver ? button('Drive it', toggleDrive) : null));
  }

  function tellMiss(p: LearnPart, v: Verdict): void {
    runButton.classList.add('btn-go');
    misses++;
    const h = taskOf(p).help.find((x) => x.id === v.help!.id);
    const say = (text: string) => fill(text, v.run.facts).replaceAll('{trialName}', v.trial ?? 'this run');
    const real = v.run.error;
    const { worked } = lesson.build;
    const building = p === 'build';
    mount(message,
      told(false, say(h?.say ?? v.help!.say), h ? say(h.why) : null, say(h?.attempt ?? v.help!.attempt), nebula(missed(v.run.facts, misses), { line: Number(v.run.facts.errorLine) || '' }),
        // On a phone the field is on top of the code after a run.
        narrow() ? button('Change my code', () => { show('code'); bench.codePanel.scrollIntoView({ block: 'center' }); bench.code.toWork(); }) : null),
      real && real.kind !== 'limit' ? el('details', { class: 'error' }, el('summary', { text: 'Show the real error' }), el('p', { class: 'error-real', text: real.raw.split('\n')[0]! })) : null,
      building && misses >= WORKED_AFTER ? el('div', { class: 'worked' }, el('p', { text: worked.says }), el('pre', { class: 'snippet', tabindex: '0', 'aria-label': 'A similar program' }, el('code', { text: body(code[worked.code]!) }))) : null,
      building && misses >= SMALLER_AFTER ? el('div', { class: 'task-next' }, button(misses >= WORKED_AFTER ? 'Try the smaller step' : 'Try a smaller step', () => openPart('small'))) : null);
  }

  function toggleDrive(): void {
    stood = false;
    if (bench.driving()) { bench.reset(); driveButton.textContent = 'Drive it'; return; }
    bench.code.error(null);
    slowButton.disabled = true;
    driveButton.textContent = 'Stop driving';
    show('field');
    bench.drive((error) => {
      driveButton.textContent = 'Drive it';
      if (!error) return;
      bench.code.error(error.line);
      mount(message, told(false, error.headline, null, error.fix ?? 'Look at the line it names.', null));
    });
  }

  /** One second, then out of the way. */
  function celebrate(): Promise<void> {
    const cheer = el('div', { class: 'cheer', 'aria-hidden': 'true' }, el('img', { src: `${import.meta.env.BASE_URL}art/m3d-celebrate.webp`, alt: '', height: '640' }), el('p', { text: stop.project ? `Part ${stop.part} finished` : stop.title }));
    document.body.append(cheer);
    if (!prefersReducedMotion()) {
      cheer.querySelector('img')!.animate([{ transform: 'translateY(24%) scale(0.9)' }, { transform: 'translateY(-3%) scale(1.02)', offset: 0.45 }, { transform: 'none' }], { duration: 520, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' });
      cheer.animate([{ opacity: 0 }, { opacity: 1, offset: 0.15 }, { opacity: 1, offset: 0.85 }, { opacity: 0 }], { duration: 1000 });
    }
    return new Promise((done) => setTimeout(() => { cheer.remove(); done(); }, 990));
  }

  page.addEventListener('nebula:leave', () => { stopListening?.(); bench.destroy(); });
  // A finished lesson opens at its end, where the next one and the practice are.
  go(learnPassed(stop.id) ? 4 : Math.min(3, learnStep(stop.id)));
  return page;
}

/** The part of a program worth reading: from waitForStart to the end of the class. */
function body(source: string): string {
  const all = source.trimEnd().split('\n');
  const rest = all.slice(all.findIndex((l) => l.includes('waitForStart')) + 1, -1);
  while (rest[0]?.trim() === '') rest.shift();
  // With nothing below it, the last } is runOpMode's own.
  if (!rest.some((l) => /^ {4}\S.*\{$/.test(l))) rest.pop();
  return rest.map((l) => l.replace(/^ {8}/, '')).join('\n');
}
