import names from '../../../content/learn/names.json';
import { check, Replaced, TookTooLong, warm } from '../../club/client';
import { fill } from '../../club/facts';
import { explainIn } from '../../club/lines';
import { mixed } from '../../club/order';
import type { Activity, Facts, Option, Question, Trial, Verdict } from '../../club/types';
import { answerShown, lessonFinished, lessonStarted } from '../../count/count';
import { bring, remember, takePlace, type Place } from '../../fresh';
import { course, learnHref, lessonFor, loadAnswer, loadLearn, loadLearnReview, type Loaded } from '../../learn/course';
import type { Checklist, Task } from '../../learn/types';
import { isSaved, learnDraft, learnMine, learnPassed, learnPassedIds, learnSkipped, learnStep, markLearnPassed, MAX_DRAFT, openedAfterBreak, setLearnDraft, setLearnMine, setLearnSkipped, setLearnStep, type LearnPart } from '../../progress/store';
import { createBench } from '../club/bench';
import { el, mount, prefersReducedMotion } from '../dom';
import { createDial } from './dial';
import { goalList } from './goals';
import { missed, nebula, won } from './nebula';
import { partQuestions } from './questions';
import { withWords } from './words';

/* One lesson: Try it, Guess, Change, Build, Done. Straight to the robot, one idea at a time, and
   after every run: what happened, why, and what to try. */

const STEPS = ['Try it', 'Guess', 'Change', 'Build', 'Done'] as const;
/** Misses before a smaller step is offered, before the answer is, and before a similar program is shown. */
const SMALLER_AFTER = 2;
const ANSWER_AFTER = 3;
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
  let gone = false;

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
  const skipButton = button('Skip', skip);
  const hintBox = el('div', { class: 'hints' });
  const bar = el('div', { class: 'runbar' }, runButton, driveButton, slowButton, hintButton, againButton, skipButton);
  /** Shown while this browser is not keeping what they type. */
  const unsaved = el('p', { class: 'note unsaved', role: 'status', hidden: true });
  const nav = el('ol', { class: 'steps' }, ...STEPS.map((name, i) => el('li', {}, el('button', { type: 'button', class: 'step', onclick: () => go(i) }, el('span', { text: name })))));

  const bench = createBench({
    scene, books: [lesson.lines, lines], label: `Java code for ${stop.title}`, foldAbove: lesson.fold ?? 'waitForStart',
    ...(lesson.notYet ? { notYet: lesson.notYet } : {}),
    onChange: (text) => { if (part) keep(part, text); driveButton.textContent = 'Drive it'; bench.code.error(null); slowButton.disabled = true; },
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
      el('div', { class: 'work' }, unsaved, task, el('div', { class: 'tabs', role: 'group', 'aria-label': 'Show' }, ...tabs), bench.codePanel, bar),
      bench.viewPanel));

  /** Keeps their code, and says so plainly when this browser will not. */
  function keep(p: LearnPart, text: string | null): void {
    setLearnDraft(stop.id, p, text);
    tellSaved(text);
  }
  function tellSaved(text: string | null = null): void {
    const long = text !== null && text.length > MAX_DRAFT;
    unsaved.hidden = isSaved() && !long;
    if (long) unsaved.textContent = 'This program is too long to save. It still runs, but it is gone if you close this page.';
    else if (!isSaved()) mount(unsaved, 'This browser is not saving your work. Leave this page open, or ', el('a', { href: '#/progress', text: 'save it to a file' }), '.');
  }

  const words = (text: string) => withWords(text, lesson.words);
  const heading = (text: string) => el('h2', { tabindex: '-1', text });
  /** What happened, why, and what to try, in that order every time. */
  function told(good: boolean, what: string, why: string | null, then: string | null, helper: HTMLElement | null, ...next: (HTMLElement | null)[]): HTMLElement {
    return el('div', { class: `told${good ? ' is-good' : ''}` }, helper,
      el('dl', {}, el('dt', { text: good ? 'It works!' : 'What happened' }), el('dd', { text: what }),
        ...(why ? [el('dt', { text: 'Why' }), el('dd', { text: why })] : []), ...(then ? [el('dt', { text: 'Try this' }), el('dd', { text: then })] : [])),
      next.some(Boolean) ? el('div', { class: 'task-next' }, ...next) : null);
  }
  const onward = (text: string, to: number) => button(text, () => go(to), true);

  /* ------------------------------------------------------------ steps */

  function paintBar(kind: 'run' | 'work' | 'none'): void {
    bar.hidden = kind === 'none';
    hintButton.hidden = kind !== 'work' || !part || taskOf(part).hints.length === 0;
    againButton.hidden = kind !== 'work';
    skipButton.hidden = kind !== 'work' || (part !== 'change' && part !== 'build') || part === 'build' && learnPassed(stop.id);
    driveButton.hidden = kind !== 'work' || !driver;
    slowButton.disabled = true;
    runButton.classList.add('btn-go');
  }

  function paintSteps(): void {
    const seen = Math.max(step, learnPassed(stop.id) ? 5 : 0), left = learnSkipped(stop.id);
    nav.querySelectorAll('button').forEach((b, i) => {
      if (i === step) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current');
      const skipped = i === 2 && left.includes('change') || i === 3 && left.includes('build');
      b.classList.toggle('is-done', i < seen && !skipped);
      mount(b, el('span', { text: STEPS[i]! }), skipped ? el('small', { text: ' skipped' }) : null);
    });
  }

  /** Nothing is failed and nothing is lost. The step keeps its code and waits. */
  function skip(): void {
    if (part !== 'change' && part !== 'build') return;
    setLearnSkipped(stop.id, part, true);
    go(part === 'change' ? 3 : 4);
  }

  function go(to: number): void {
    step = to;
    part = null;
    misses = 0;
    if (to < 4 || learnPassed(stop.id)) setLearnStep(stop.id, to);
    page.dataset.step = String(to);
    page.dataset.code = to === 1 || to === 4 ? 'off' : 'on';
    paintSteps();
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
    const now = bench.code.getCode(), mine = learnMine(stop.id, p);
    mount(task, heading(a.title), words(a.ask), mine !== null && mine !== now ? el('div', { class: 'note mine' }, el('p', { text: 'Your own code from before is still here.' }), backButton(p, mine)) : null, message, hintBox);
    paintBar('work');
    show('code');
    task.scrollTop = 0;
  }

  /** Swaps in other code and keeps theirs, so it can always come back. */
  function swap(p: LearnPart, code: string | null): void {
    const old = bench.code.getCode();
    if (old !== first(p) && old !== code) setLearnMine(stop.id, p, old);
    keep(p, code);
    openPart(p);
  }
  const first = (p: LearnPart) => code[taskOf(p).code]!;
  const backButton = (p: LearnPart, mine: string) => button('Get my code back', () => { setLearnMine(stop.id, p, null); keep(p, mine); openPart(p); });

  function startAgain(): void {
    if (part && bench.code.getCode() !== first(part)) swap(part, null); else if (part) openPart(part);
  }

  /** One right answer, what each new line does, and their own code kept for later. */
  async function showAnswer(p: LearnPart, v: Verdict | null): Promise<void> {
    let answer: string;
    try { answer = await bring(() => loadAnswer(stop, p)); } catch {
      if (part === p) message.append(el('p', { class: 'note', role: 'status', text: 'The answer did not load. Check the connection, then press the button again.' }));
      return;
    }
    if (gone || part !== p) return;
    const all = answer.trimEnd().split('\n'), left = first(p).split('\n').map((l) => l.trim());
    const fresh = all.map((l) => { const t = l.trim(), at = left.indexOf(t); if (at >= 0) { left.splice(at, 1); return false; } return t !== '' && t !== '}'; });
    let start = all.findIndex((l) => l.includes('waitForStart')) + 1;
    while (all[start]?.trim() === '') start++;
    const from = fresh.includes(true) ? Math.min(start, fresh.indexOf(true)) : start;
    const told = new Set<string>();
    const says = all.flatMap((l, i) => {
      const say = fresh[i] ? explainIn(answer, i + 1, lesson.lines, lines).says : null;
      if (!say || told.has(l.trim())) return [];
      told.add(l.trim());
      return [el('li', {}, el('code', { text: l.trim() }), el('span', { text: say }))];
    });
    mount(message, el('section', { class: 'answer', 'aria-label': 'The answer' },
      el('h3', { tabindex: '-1', text: v?.works ? 'Here is how' : 'One way to do it' }), taskOf(p).hints.length ? el('p', { text: taskOf(p).hints.at(-1)! }) : null,
      el('pre', { class: 'snippet', tabindex: '0', 'aria-label': 'The answer. Lines that are new or changed are marked.' }, ...all.slice(from, -1).map((l, i) => el('code', { class: fresh[from + i] ? 'is-new' : '', text: `${l.replace(/^ {4}/, '')}\n` }))),
      says.length ? el('ul', { class: 'pairs' }, ...says) : null,
      el('p', { text: 'Your own code is kept. Put this in, change something, and run it.' }),
      el('div', { class: 'task-next' }, button('Put it in my code', () => { swap(p, answer); mount(message, el('p', { class: 'note', text: 'The answer is in the code box. Press Run to watch it, or change a number first.' })); runButton.focus(); }, !v?.works), v?.works ? onwardFrom(p, 'Keep my way and go on') : null)));
    message.querySelector<HTMLElement>('h3')?.focus({ preventScroll: true });
    toMessage();
    if (!v?.works) answerShown(stop.n, learnPassed(stop.id));
  }

  /** "Line 24. ", when the line the second hint is about is still in their code. */
  function place(): string {
    const look = taskOf(part!).look, at = look ? bench.code.getCode().split('\n').findIndex((l) => l.replace(/\s+/g, '').includes(look.replace(/\s+/g, ''))) : -1;
    return at < 0 ? '' : `Look at line ${at + 1}. `;
  }
  function paintHints(): void {
    const all = taskOf(part!).hints;
    hints = Math.min(hints, all.length);
    mount(hintBox, ...all.slice(0, hints).map((h, i) => el('p', { class: 'hint' }, el('strong', { text: `Hint ${i + 1}: ` }), i === 1 ? place() : '', h)));
    hintButton.hidden = hints === all.length;
    hintBox.scrollIntoView({ block: 'nearest' });
    requestAnimationFrame(() => bench.code.toWork());
  }

  async function finish(): Promise<void> {
    const { end } = lesson;
    if (!stood) load(lesson.build.code, false, learnDraft(stop.id, 'build') ?? code[lesson.build.code]!);
    paintBar('none');
    if (!learnPassed(stop.id)) {
      const left = learnSkipped(stop.id).includes('build');
      mount(task, heading(left ? 'Skipped for now' : 'Almost there'), el('p', { text: left ? `"${lesson.build.title}" is waiting for you. Your code is saved, and you can come back any time.` : `One thing is left: "${lesson.build.title}".` }),
        el('div', { class: 'task-next' }, left && after ? el('a', { class: 'btn btn-go', href: learnHref(after.id), text: `Next: ${after.title}` }) : null, button(left ? 'Go back and build it' : 'Go and finish it', () => go(3), !left || !after), el('a', { class: 'btn', href: '#/learn', text: 'All lessons' })));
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
      stop.project ? partQuestions(stop.part, stop.n) : null,
      arena,
      end.list ? checklist(end.list) : null,
      end.stop ? el('section', { class: 'extra in-order', 'aria-label': end.stop.title }, el('h3', { text: end.stop.title }), el('ol', {}, ...end.stop.steps.map((s) => el('li', { text: s }))), el('p', { class: 'note', text: end.stop.note })) : null,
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

  /** Puts what is new at the top of the box it is in. */
  function toMessage(): void {
    if (narrow()) message.scrollIntoView({ block: 'start' }); else task.scrollTop += message.getBoundingClientRect().top - task.getBoundingClientRect().top - 12;
  }

  async function run(): Promise<void> {
    if (busy || step === 4 && !part) return;
    const here = step;
    const p = part;
    const activity: Activity = p ? taskOf(p) : step === 0 ? plain(lesson.tryIt.code, lesson.tryIt.trial) : plain(lesson.guess.code, lesson.guess.trial);
    busy = true;
    lessonStarted(stop.n, learnPassed(stop.id));
    if (p) keep(p, bench.code.getCode());
    bench.reset();
    runButton.textContent = 'Running';
    let v: Verdict;
    try {
      v = await check(bench.code.getCode(), scene, activity, code[activity.code]!);
    } catch (e) {
      if (gone || e instanceof Replaced || step !== here || part !== p) return;
      const slow = e instanceof TookTooLong;
      mount(message, told(false, slow ? 'The robot did not answer in time.' : 'The robot did not start.', null, slow ? 'Look for a loop that never ends. Your code is safe.' : 'Your code is safe.', null, button('Try again', () => void run(), true)));
      return;
    } finally { busy = false; runButton.textContent = 'Run'; }
    if (gone) return;
    if (step !== here || part !== p) return;
    mount(message);
    bench.load(v.run);
    bench.code.error(v.run.error?.line ?? null);
    slowButton.disabled = v.run.steps.length === 0;
    const report = () => {
      if (!p) tellShow(v.run.facts); else if (v.works) void tellWon(p, v); else tellMiss(p, v);
      const line = v.run.error?.line;
      requestAnimationFrame(() => { if (line) bench.code.error(line); else if (p) bench.code.toWork(); });
      // Last, because showing the field and marking a line both scroll a phone's page too.
      if (narrow()) requestAnimationFrame(() => requestAnimationFrame(() => task.scrollIntoView({ block: 'start' })));
      else requestAnimationFrame(toMessage);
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

  const onwardFrom = (p: LearnPart, text?: string): HTMLElement => (p === 'small' ? button(text ?? 'Back to my code', () => openPart('build'), true) : p === 'change' ? onward(text ?? 'Next: write it yourself', 3) : p === 'build' ? onward(text ?? 'Finish the lesson', 4) : onward(text ?? 'Back to the end of the lesson', 4));

  /** The robot did the job. Doing it another way than the lesson had in mind counts just the same. */
  async function tellWon(p: LearnPart, v: Verdict): Promise<void> {
    const tries = misses + 1, helper = nebula(won(misses), { tries });
    // The smaller step is on the way to the build, so the misses before it still count.
    if (p !== 'small') misses = 0;
    stood = p === 'build';
    runButton.classList.remove('btn-go');
    if (p === 'change' || p === 'build') { setLearnSkipped(stop.id, p, false); skipButton.hidden = true; }
    const earned = p === 'build' && markLearnPassed(stop.id);
    paintSteps();
    if (earned) {
      lessonFinished(stop.n);
      page.dispatchEvent(new CustomEvent('nebula:passed', { bubbles: true }));
      await celebrate();
      if (gone || part !== p) return;
      requestAnimationFrame(toMessage);
    }
    if (v.idea) {
      mount(message, el('div', { class: 'told is-good' }, helper, el('p', { class: 'told-yes', text: 'It works!' }), el('p', { text: v.idea }),
        el('div', { class: 'task-next' }, onwardFrom(p, 'Keep my way and go on'), button('Show me how', () => void showAnswer(p, v)))), goalList(v.goals));
      return;
    }
    mount(message, told(true, v.done, null, null, helper, onwardFrom(p), driver ? button('Drive it', toggleDrive) : null), goalList(v.goals));
  }

  function tellMiss(p: LearnPart, v: Verdict): void {
    runButton.classList.add('btn-go');
    misses++;
    const h = v.help!;
    const real = v.run.error;
    const { worked } = lesson.build;
    const building = p === 'build';
    mount(message,
      el('p', { class: 'told-right', text: v.right }),
      told(false, h.say, h.why, h.attempt, nebula(missed(v.run.facts, misses), { line: Number(v.run.facts.errorLine) || '' }),
        // On a phone the field is on top of the code after a run.
        narrow() ? button('Change my code', () => { show('code'); bench.codePanel.scrollIntoView({ block: 'center' }); bench.code.toWork(); }) : null),
      goalList(v.goals),
      real && real.kind !== 'limit' ? el('details', { class: 'error' }, el('summary', { text: 'Show the real error' }), el('p', { class: 'error-real', text: real.raw.split('\n')[0]! })) : null,
      misses >= ANSWER_AFTER || building && misses >= SMALLER_AFTER ? el('div', { class: 'task-next' },
        misses >= ANSWER_AFTER ? button('Show me the answer', () => void showAnswer(p, null)) : null,
        building ? button('Try a smaller step', () => openPart('small')) : null) : null,
      building && misses >= WORKED_AFTER ? el('details', { class: 'worked' }, el('summary', { text: 'See a similar program' }), el('p', { text: worked.says }), el('pre', { class: 'snippet', tabindex: '0', 'aria-label': 'A similar program' }, el('code', { text: body(code[worked.code]!) }))) : null);
  }

  function carryOn(back: Place): void {
    const p = back.part as LearnPart | null;
    if (p && back.code !== null) { keep(p, back.code); openPart(p); }
    misses = back.misses ?? 0;
    if (back.guess) [...task.querySelectorAll<HTMLButtonElement>('.option')].find((b) => b.textContent === back.guess)?.click();
    if (!back.run || step === 1 && !guess) return;
    mount(message, el('p', { class: 'note', role: 'status', text: 'The site got an update, so this page opened again. Your code is here.' }));
    void run();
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

  const forget = remember(() => ({ id: stop.id, step, part, code: part ? bench.code.getCode() : null, ...(guess ? { guess: guess.text } : {}), misses, run: busy }));
  page.addEventListener('nebula:leave', () => { gone = true; forget(); stopListening?.(); bench.destroy(); });
  warm();
  // After an update of the site, this is the same place again, with the same code.
  const back = takePlace((id) => id === stop.id);
  // A finished lesson opens at its end, where the next one and the practice are.
  go(back ? Math.min(4, back.step) : learnPassed(stop.id) ? 4 : Math.min(3, learnStep(stop.id)));
  if (back) carryOn(back);
  tellSaved();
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
