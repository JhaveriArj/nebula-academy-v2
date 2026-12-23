import { clubHref, clubPath, loadClubLesson, loadReview, stopFor, type LoadedLesson } from '../../club/loader';
import { check, play, TookTooLong } from '../../club/client';
import { mixed } from '../../club/order';
import { driverScreen } from '../../club/run';
import type { Activity, ClubRun, Question, Verdict } from '../../club/types';
import { clubDraft, clubPassed, clubPassedIds, clubStep, markClubPassed, openedAfterBreak, setClubDraft, setClubStep } from '../../progress/store';
import { el, mount, prefersReducedMotion } from '../dom';
import { createBench, type Bench } from './bench';

/* One Club Path lesson: a mission, then Predict, Watch, Change, Fix or build, Say it, Use it.
   One orange button at a time. A wrong answer always gets told what the robot did. */

const STEPS = ['Mission', 'Predict', 'Watch', 'Change', 'Build', 'Say it', 'Use it'] as const;
type Part = 'change' | 'build';

export async function clubLessonPage(id: string): Promise<HTMLElement> {
  const loaded = await loadClubLesson(id);
  const review = openedAfterBreak() ? await pickReview(id) : null;
  return build(loaded, review);
}

/** After a break, one question from a lesson they have already passed. */
async function pickReview(id: string): Promise<{ from: string; q: Question } | null> {
  const from = clubPassedIds().filter((p) => p !== id).pop();
  const q = from ? await loadReview(from) : null;
  return from && q ? { from: stopFor(from)!.title, q } : null;
}

function build({ lesson, code, ideas, lines }: LoadedLesson, review: { from: string; q: Question } | null): HTMLElement {
  const stop = stopFor(lesson.id)!;
  const next = clubPath.path.find((s) => s.ready && s.n > stop.n) ?? null;
  const page = el('div', { class: 'lesson' });
  let bench: Bench | null = null;
  let step = Math.min(clubStep(lesson.id), 6);
  let guess: number | null = null;
  let built = clubPassed(lesson.id);
  let busy = false;
  const hintsShown: Record<Part, number> = { change: 0, build: 0 };
  let missesInARow = 0;
  /** Back in their finished code from the optional card on the last step. */
  let extra = false;

  /* ------------------------------------------------------------ frame */

  const task = el('section', { class: 'task', 'aria-label': 'What to do' });
  const nav = el('ol', { class: 'steps' }, ...STEPS.map((name, i) => el('li', {},
    el('button', { type: 'button', class: 'step', onclick: () => go(i) }, el('span', { text: i === 4 && lesson.build.title.startsWith('Repair') ? 'Fix' : name })))));
  const runButton = el('button', { type: 'button', class: 'btn btn-go', text: 'Run', onclick: () => void run() });
  const slowButton = el('button', { type: 'button', class: 'btn', text: 'Slow motion', onclick: () => { show('field'); bench?.slow(); } });
  const again = el('button', { type: 'button', class: 'btn', text: 'Start again', onclick: startAgain });
  const hint = el('button', { type: 'button', class: 'btn', text: 'Hint', onclick: giveHint });
  const lost = el('button', { type: 'button', class: 'btn', text: "I'm lost", onclick: () => openIdeas(null) });
  /** Lesson 8 ends with their hands on the controls. */
  const driveButton = el('button', { type: 'button', class: 'btn drive-go', text: 'Drive it', hidden: lesson.scene.period !== 'driver', onclick: () => toggleDrive() });
  function toggleDrive(): void {
    const b = bench!;
    if (b.driving()) { b.reset(); driveButton.textContent = 'Drive it'; return; }
    b.code.error(null);
    slowButton.disabled = true;
    driveButton.textContent = 'Stop driving';
    show('field');
    b.drive((error) => {
      driveButton.textContent = 'Drive it';
      if (!error) return;
      b.code.error(error.line);
      mount(message, el('div', { class: 'error' }, el('p', { class: 'error-says', text: error.headline }), error.fix ? el('p', { text: error.fix }) : null));
    });
  }
  const bar = el('div', { class: 'runbar' }, runButton, driveButton, slowButton, again, hint, lost);

  const tabs = (['code', 'field'] as const).map((name) => el('button', { type: 'button', class: 'tab', 'aria-pressed': String(name === 'code'), text: name === 'code' ? 'Code' : 'Field', onclick: () => show(name) }));
  const tabBar = el('div', { class: 'tabs', role: 'group', 'aria-label': 'Show' }, ...tabs);
  function show(name: 'code' | 'field'): void {
    page.dataset.show = name;
    if (name === 'field' && matchMedia('(max-width: 899px)').matches) requestAnimationFrame(() => bench?.viewPanel.scrollIntoView({ block: 'start' }));
    tabs.forEach((t, i) => t.setAttribute('aria-pressed', String((i === 0) === (name === 'code'))));
  }

  /** Predict asks its question beside the code, where the readouts go in the other steps. */
  const aside = el('section', { class: 'aside', 'aria-label': 'Your guess' });
  const status = el('p', { class: 'visually-hidden', role: 'status' });

  function ensureBench(): Bench {
    if (bench) return bench;
    bench = createBench({
      scene: lesson.scene,
      books: [lesson.lines, lines],
      label: `Java code for ${lesson.title}`,
      foldAbove: 'waitForStart',
      ...(lesson.notYet ? { notYet: lesson.notYet } : {}),
      onChange: (text) => { driveButton.textContent = 'Drive it'; if (step === 3 || step === 4) setClubDraft(lesson.id, part(), text); bench!.code.error(null); slowButton.disabled = true; },
      onRun: () => void run(),
    });
    mount(page,
      el('div', { class: 'lesson-top' }, el('h1', { class: 'lesson-title' }, el('span', { class: 'lesson-number', text: `${stop.n}` }), lesson.title), nav),
      el('div', { class: 'lesson-body' },
        el('div', { class: 'work' }, task, tabBar, bench.codePanel, bar),
        bench.viewPanel, aside),
      status);
    show('code');
    return bench;
  }

  const part = (): Part => (step === 3 ? 'change' : 'build');
  const activity = (): Activity => lesson[part()];

  /* ------------------------------------------------------------ steps */

  function go(to: number, more = false): void {
    step = to;
    extra = more;
    setClubStep(lesson.id, to);
    if (to === 0) { bench?.destroy(); bench = null; mission(); return; }
    const b = ensureBench();
    b.reset();
    nav.querySelectorAll('button').forEach((n, i) => { if (i === to) n.setAttribute('aria-current', 'step'); else n.removeAttribute('aria-current'); n.classList.toggle('is-done', i < to); });
    // On a phone the row of steps is wider than the screen.
    const now = nav.querySelector<HTMLElement>('[aria-current]');
    if (now) nav.scrollLeft = now.offsetLeft - (nav.clientWidth - now.offsetWidth) / 2;
    bar.hidden = to !== 3 && to !== 4;
    slowButton.disabled = true;
    show('code');
    page.dataset.step = String(to);
    if (to <= 2) b.code.setCode(code[lesson.change.code]!, false);
    if (to === 3 || to === 4) b.code.setCode(clubDraft(lesson.id, part()) ?? code[activity().code]!, true);
    if (to >= 5) b.code.setCode(clubDraft(lesson.id, 'build') ?? code[lesson.build.code]!, false);
    b.fresh();
    b.showZone(to >= 4 || (to === 3 && lesson.change.goals.some((g) => 'inZone' in g.when)));
    missesInARow = 0;
    if (matchMedia('(max-width: 899px)').matches) scrollTo(0, 0);
    [mission, predict, watch, activityStep, activityStep, sayIt, useIt][to]!();
    task.scrollTop = 0;
    task.querySelector<HTMLElement>('h2')?.focus({ preventScroll: true });
  }

  /** For lessons with long launches. The button goes away with the wait, so the keyboard moves to the task. */
  const canSkip = lesson.skip ? () => task.querySelector<HTMLElement>('h2')?.focus({ preventScroll: true }) : undefined;

  const heading = (text: string) => el('h2', { tabindex: '-1', text });
  const onward = (text: string, to: number) => el('button', { type: 'button', class: 'btn btn-go', text, onclick: () => go(to) });
  const words = () => el('dl', { class: 'words' }, ...lesson.words.map((w) => el('div', {}, el('dt', { text: w.word }), el('dd', { text: w.means }))));

  function mission(): void {
    const base = `${import.meta.env.BASE_URL}art/stop-${String(stop.n).padStart(2, '0')}.webp`;
    const picked = clubStep(lesson.id);
    mount(page, el('section', { class: 'mission' },
      el('img', { class: 'mission-picture', src: base, alt: '', width: '1200', height: '750', fetchpriority: 'high', onerror: (e: Event) => (e.target as HTMLElement).remove() }),
      el('div', { class: 'mission-words' },
        review ? reviewCard(review) : null,
        el('p', { class: 'mission-number', text: `Lesson ${stop.n} of ${clubPath.path.length}, about ${lesson.minutes} minutes` }),
        el('h1', { tabindex: '-1', text: lesson.mission.name }),
        el('p', { class: 'mission-brief', text: lesson.mission.brief }),
        el('p', { class: 'mission-can' }, el('strong', { text: 'After this you can: ' }), `${lesson.can[0]!.toLowerCase()}${lesson.can.slice(1)}.`),
        el('div', { class: 'mission-go' }, onward('Start', 1), el('a', { class: 'btn btn-sky', href: '#/', text: 'Back to the path' })))));
    if (picked === 0) setClubStep(lesson.id, 0);
  }

  function reviewCard(r: { from: string; q: Question }): HTMLElement {
    const card = el('div', { class: 'review' }, el('h2', { text: 'Welcome back. One quick question first.' }), el('p', { class: 'quiet', text: `From "${r.from}". Skip it if you like.` }));
    card.append(question(r.q, () => undefined));
    return card;
  }

  /** A question that says something useful about every answer and lets them pick again. */
  function question(q: Question, onRight: () => void): HTMLElement {
    const reply = el('div', { class: 'reply', 'aria-live': 'polite' });
    const choices = [...mixed(q.options, `${lesson.id}/${q.ask}`).map((m) => m.option), { text: "I'm not sure", unsure: true, says: q.options.find((o) => o.correct)!.says } as Question['options'][number] & { unsure?: true }];
    const buttons = choices.map((o) => el('button', {
      type: 'button', class: 'option', 'aria-pressed': 'false', text: o.text,
      onclick: (e: Event) => {
        buttons.forEach((b) => b.setAttribute('aria-pressed', String(b === e.currentTarget)));
        mount(reply, el('p', { class: o.correct ? 'says says-yes' : 'says' }, el('strong', { text: o.correct ? 'Yes. ' : 'unsure' in o ? 'Fair enough. Here is a clue: ' : 'Not quite. ' }), o.says));
        if (o.correct) onRight();
      },
    }));
    return el('div', { class: 'question' }, el('p', { class: 'ask', text: q.ask }), q.code ? el('pre', { class: 'snippet' }, el('code', { text: q.code })) : null, el('div', { class: 'options' }, ...buttons), reply);
  }

  function predict(): void {
    const { predict: q } = lesson;
    const after = el('div', { class: 'task-next' });
    // `guess` is the place in the lesson file, so it still means the same thing on a later visit.
    const options = [...mixed(q.options, `${lesson.id}/${q.ask}`).map((m) => ({ text: m.option.text, i: m.index })), { text: "I'm not sure", i: q.options.length }];
    const buttons = options.map(({ text, i }) => el('button', {
      type: 'button', class: 'option', 'aria-pressed': String(guess === i), text,
      onclick: () => {
        guess = i;
        buttons.forEach((b, n) => b.setAttribute('aria-pressed', String(options[n]!.i === i)));
        mount(after, onward('Run it and see', 2));
      },
    }));
    mount(task, heading('What will it do?'), el('p', { text: q.intro }), words());
    mount(aside, el('p', { class: 'ask', text: q.ask }), el('div', { class: 'options options-pair' }, ...buttons), after);
    if (guess !== null) mount(after, onward('Run it and see', 2));
  }

  async function watch(): Promise<void> {
    const b = bench!;
    const result = el('div', { 'aria-live': 'polite' });
    mount(task, heading('Watch it run'), el('p', { text: lesson.watch.look }), result);
    const recording = await attempt(() => play(b.code.getCode(), lesson.scene));
    if (!recording || step !== 2) return;
    const finish = () => {
      const picked = guess === null ? undefined : lesson.predict.options[guess];
      const right = picked?.correct === true;
      mount(result,
        recording.error ? errorCard(recording, 'taught') : null,
        guess === null ? null : el('p', { class: 'you-said' }, el('span', { class: 'quiet', text: 'You said: ' }), picked?.text ?? "I'm not sure"),
        el('p', { class: right ? 'says says-yes' : 'says' }, el('strong', { text: right ? 'Yes. ' : 'Here is what happened. ' }), right ? lesson.watch.right : picked ? lesson.watch.wrong : lesson.predict.options.find((o) => o.correct)!.says),
        picked && !right ? el('p', { text: picked.says }) : null,
        el('div', { class: 'task-next' }, onward('Next: change it', 3),
          recording.steps.length ? el('button', { type: 'button', class: 'btn', text: 'Step through it slowly', onclick: () => { show('field'); b.slow(); } }) : null,
          recording.steps.length ? el('button', { type: 'button', class: 'btn', text: 'Watch again', onclick: () => { show('field'); b.play(); } }) : null));
      status.textContent = 'The run has finished.';
    };
    b.load(recording);
    b.code.error(recording.error?.line ?? null);
    if (recording.error) { finish(); return; }
    show('field');
    b.play(() => { finish(); if (matchMedia('(max-width: 899px)').matches) task.scrollIntoView({ block: 'start' }); }, canSkip);
  }

  /* ---- Change, and Fix or build */

  const message = el('div', { class: 'message', 'aria-live': 'polite' });
  const goals = el('ul', { class: 'goals' });
  const hintBox = el('div', { class: 'hints' });

  function paintGoals(met?: boolean[]): void {
    mount(goals, ...activity().goals.map((g, i) => el('li', { class: met?.[i] ? 'goal is-met' : 'goal' }, el('span', { class: 'goal-mark', 'aria-hidden': 'true' }), el('span', { text: g.label }), met?.[i] ? el('span', { class: 'visually-hidden', text: ' (done)' }) : null)));
  }

  function activityStep(): void {
    const a = activity();
    mount(message);
    paintGoals();
    paintHints();
    if (extra) mount(task, heading(lesson.more!.title), ...extraWords(), message);
    else mount(task, heading(a.title), el('p', { text: a.ask }), message, goals, hintBox);
    hint.hidden = again.hidden = extra;
  }

  function startAgain(): void {
    const old = bench!.code.getCode();
    const fresh = code[activity().code]!;
    bench!.reset();
    bench!.code.setCode(fresh, true);
    bench!.fresh();
    setClubDraft(lesson.id, part(), fresh);
    slowButton.disabled = true;
    if (old === fresh) return;
    mount(message, el('div', { class: 'note' }, el('p', { text: 'The first version of the code is back.' }),
      el('button', { type: 'button', class: 'btn', text: 'Undo that', onclick: () => { bench!.code.setCode(old, true); bench!.fresh(); setClubDraft(lesson.id, part(), old); mount(message); } })));
  }

  function giveHint(): void {
    hintsShown[part()] = Math.min(4, hintsShown[part()] + 1);
    paintHints();
    hintBox.lastElementChild?.scrollIntoView({ block: 'nearest' });
  }
  function paintHints(): void {
    const a = activity();
    const n = hintsShown[part()];
    const items: HTMLElement[] = a.hints.slice(0, n).map((h, i) => el('p', { class: 'hint' }, el('strong', { text: `Hint ${i + 1}. ` }), h));
    if (n > 3 && a.worked) {
      items.push(el('div', { class: 'worked' }, el('p', { text: a.worked.says }), el('pre', { class: 'snippet', tabindex: '0', 'aria-label': 'A worked example' }, el('code', { text: tail(code[a.worked.code]!) }))));
    }
    mount(hintBox, ...items);
    const more = a.worked ? 4 : 3;
    hint.disabled = n >= more;
    hint.textContent = n === 0 ? 'Hint' : n < 3 ? 'Next hint' : a.worked ? 'Worked example' : 'No more hints';
  }

  async function run(): Promise<void> {
    if (busy || (step !== 3 && step !== 4)) return;
    const b = bench!;
    const a = activity();
    const here = step;
    b.reset();
    b.code.error(null);
    mount(message);
    paintGoals();
    const verdict = await attempt(() => check(b.code.getCode(), lesson.scene, a, code[a.code]!));
    if (!verdict || step !== here) return;
    b.load(verdict.run);
    b.code.error(verdict.run.error?.line ?? null);
    slowButton.disabled = verdict.run.steps.length === 0;
    const report = () => {
      paintGoals(verdict.goals.map((g) => g.met));
      if (verdict.passed && extra) tellExtra(verdict); else if (verdict.passed) void won(verdict.done, here); else tellHelp(verdict);
      // Playing the run moved the code, and the help makes less room for it. Go back to the line it names.
      const line = verdict.run.error?.line;
      if (line) requestAnimationFrame(() => { if (step === here) b.code.error(line); });
      if (matchMedia('(max-width: 899px)').matches) task.scrollIntoView({ block: 'start' });
    };
    if (verdict.run.error && verdict.run.steps.length === 0) { report(); return; }
    show('field');
    b.play(report, canSkip);
  }

  function tellHelp(v: Verdict): void {
    const h = v.help!;
    const stuck = ++missesInARow === 2;
    mount(message,
      v.run.error ? errorCard(v.run, lesson.change.code.startsWith('broken') ? 'open' : 'closed') : null,
      el('div', { class: 'help note' },
        stuck ? el('img', { class: 'help-friend', src: `${import.meta.env.BASE_URL}art/m3d-think.webp`, alt: '', width: '84', height: '96' }) : null,
        v.trial && lesson.build.trials?.[0]?.name !== v.trial ? el('p', { class: 'quiet', text: `Your code ran ${lesson.build.trials!.length === 2 ? 'twice' : `${lesson.build.trials!.length} times`}. This is the run with ${v.trial}.` }) : null,
        h.id === 'error' ? null : el('p', { class: 'help-says', text: h.say }),
        el('p', {}, el('strong', { text: 'Try this: ' }), h.attempt),
        el('div', { class: 'task-next' },
          v.run.steps.length ? el('button', { type: 'button', class: 'btn', text: 'See it in slow motion', onclick: () => { show('field'); bench!.slow(); } }) : null,
          h.idea ? el('button', { type: 'button', class: 'btn', text: `Go back over: ${ideas.find((i) => i.id === h.idea)!.title}`, onclick: () => openIdeas(h.idea) }) : null)));
    task.scrollTop += message.getBoundingClientRect().top - task.getBoundingClientRect().top - 12;
    status.textContent = `${h.say} ${h.attempt}`;
  }

  /** The friendly version of an error, and the real one with its parts named. */
  function errorCard(r: ClubRun, show: 'taught' | 'open' | 'closed'): HTMLElement {
    const e = r.error!;
    const real = e.raw.split('\n');
    const parts = /^(.+?\.java):(\d+): (.+)$/.exec(real[0]!);
    return el('div', { class: 'error' },
      el('p', { class: 'error-says', text: e.headline }),
      el('details', { open: show !== 'closed' }, el('summary', { text: 'The real error message' }),
        parts ? el('p', { class: 'error-real' }, el('span', { class: 'error-file', text: parts[1]! }), ':', el('span', { class: 'error-line', text: parts[2]! }), ': ', el('span', { text: parts[3]! })) : el('pre', { class: 'snippet' }, el('code', { text: e.raw })),
        parts && show !== 'open' ? el('ul', { class: 'error-parts' }, el('li', {}, el('strong', { text: parts[1]! }), ' is the file'), el('li', {}, el('strong', { text: `line ${parts[2]!}` }), ' is where Java got confused'), el('li', {}, el('strong', { text: parts[3]!.replace(/^error: /, '') }), ' is the problem')) : null));
  }

  async function won(done: string, at: number): Promise<void> {
    status.textContent = done;
    if (at === 4) { const first = !built; built = true; if (first) await celebrate(); if (step !== 4) return; }
    mount(message, el('div', { class: 'won' }, el('p', { class: 'says says-yes' }, el('strong', { text: 'It worked. ' }), done),
      el('div', { class: 'task-next' }, onward(at === 3 ? `Next: ${lesson.build.title.toLowerCase()}` : 'Next: say it', at + 1),
        at === 4 && lesson.scene.period === 'driver' ? el('button', { type: 'button', class: 'btn', text: 'Drive it', onclick: toggleDrive }) : null)));
    task.scrollTop = 0;
  }

  /** The optional card's words and code. */
  const extraWords = (): (HTMLElement | null)[] => {
    const { says, steps, code: snippet, after } = lesson.more!;
    return [...says.map((s) => el('p', { text: s })),
      steps ? el('ol', {}, ...steps.map((s) => el('li', { text: s }))) : null,
      snippet ? el('pre', { class: 'snippet', tabindex: '0', 'aria-label': 'Lines to add' }, el('code', { text: snippet })) : null,
      after ? el('p', { text: after }) : null];
  };
  function moreCard(): HTMLElement | null {
    const { more } = lesson;
    if (!more) return null;
    return el('section', { class: 'more', 'aria-label': more.title }, el('h3', { text: more.title }), ...extraWords(),
      el('div', { class: 'task-next' },
        more.tryIt ? el('button', { type: 'button', class: 'btn', text: more.tryIt.text, onclick: () => go(4, true) }) : null,
        ...more.links.map((l) => el('a', { class: 'btn', href: l.href, text: l.text }))));
  }
  function tellExtra(v: Verdict): void {
    const screen = driverScreen(v.run);
    const text = lesson.more!.tryIt![screen];
    status.textContent = text;
    mount(message, el('p', { class: screen === 'live' ? 'says says-yes' : 'says' }, el('strong', { text: screen === 'live' ? 'It worked. ' : 'Not yet. ' }), text),
      el('div', { class: 'task-next' }, screen === 'live' ? onward('Back to the end of the lesson', 6) : null));
    message.scrollIntoView({ block: 'nearest' });
  }

  /** One second, then out of the way. */
  function celebrate(): Promise<void> {
    const still = prefersReducedMotion();
    const cheer = el('div', { class: 'cheer', 'aria-hidden': 'true' },
      el('img', { src: `${import.meta.env.BASE_URL}art/m3d-celebrate.webp`, alt: '', height: '640' }), el('p', { text: lesson.mission.name }));
    document.body.append(cheer);
    if (!still) {
      cheer.querySelector('img')!.animate([{ transform: 'translateY(24%) scale(0.9)' }, { transform: 'translateY(-3%) scale(1.02)', offset: 0.45 }, { transform: 'none' }], { duration: 520, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' });
      cheer.animate([{ opacity: 0 }, { opacity: 1, offset: 0.15 }, { opacity: 1, offset: 0.85 }, { opacity: 0 }], { duration: 1000 });
    }
    return new Promise((done) => setTimeout(() => { cheer.remove(); done(); }, 990));
  }

  function sayIt(): void {
    const after = el('div', { class: 'task-next' });
    mount(task, heading('Say it in plain words'), question(lesson.say, () => mount(after, onward('Next: where the team uses it', 6))), after);
  }

  async function useIt(): Promise<void> {
    const outcome = el('div', { 'aria-live': 'polite' });
    mount(task, heading("On our team's robot"), el('p', { class: 'use', text: lesson.use.says }), el('p', { class: 'quiet', text: lesson.use.simplified }), outcome);
    if (!built) {
      // They may have come back to this step later. Their saved code says whether it is done.
      const v = await attempt(() => check(bench!.code.getCode(), lesson.scene, lesson.build, code[lesson.build.code]!));
      if (step !== 6) return;
      built = v?.passed === true;
    }
    if (!built) {
      mount(outcome, el('p', { class: 'says' }, `One thing is left. "${lesson.build.title}" does not work yet.`), el('div', { class: 'task-next' }, onward('Go and finish it', 4)));
      return;
    }
    markClubPassed(lesson.id);
    page.dispatchEvent(new CustomEvent('nebula:passed', { bubbles: true }));
    mount(outcome,
      el('img', { class: 'help-friend', src: `${import.meta.env.BASE_URL}art/m3d-wave.webp`, alt: '', width: '84', height: '96' }),
      el('p', { class: 'says says-yes' }, el('strong', { text: 'Lesson done. ' }), `You can now ${lesson.can[0]!.toLowerCase()}${lesson.can.slice(1)}.`),
      el('div', { class: 'task-next' },
        next ? el('a', { class: 'btn btn-go', href: clubHref(next.id), text: `Next lesson: ${next.title}` }) : el('a', { class: 'btn btn-go', href: '#/jobs', text: 'See the team jobs' }),
        lesson.drive ? el('a', { class: 'btn', href: '#/drive', text: 'Drive your own code' }) : null,
        el('a', { class: 'btn', href: '#/', text: 'Back to the path' })),
      moreCard());
  }

  /* ------------------------------------------------------------ I'm lost */

  const dialog = el('dialog', { class: 'lost', 'aria-labelledby': 'lost-title' });
  function openIdeas(id: string | null): void {
    const close = el('button', { type: 'button', class: 'btn btn-go', text: 'Back to my code', onclick: () => dialog.close() });
    const list = lesson.ideas.map((i) => ideas.find((x) => x.id === i)!);
    const idea = ideas.find((i) => i.id === id);
    if (!idea) {
      mount(dialog, el('h2', { id: 'lost-title', text: 'Which part is fuzzy?' }), el('p', { text: 'Pick one. Your code stays as it is.' }),
        el('div', { class: 'options' }, ...list.map((i) => el('button', { type: 'button', class: 'option', text: i.title, onclick: () => openIdeas(i.id) }))),
        el('div', { class: 'task-next' }, close));
    } else {
      mount(dialog, el('h2', { id: 'lost-title', text: idea.title }), ...idea.says.map((s) => el('p', { text: s })),
        el('pre', { class: 'snippet' }, el('code', { text: idea.code })), el('p', { class: 'reads' }, el('span', { class: 'quiet', text: 'In words: ' }), idea.reads),
        el('div', { class: 'task-next' }, close, el('button', { type: 'button', class: 'btn', text: 'Something else is fuzzy', onclick: () => openIdeas(null) })));
    }
    if (!dialog.isConnected) document.body.append(dialog);
    if (!dialog.open) dialog.showModal();
    close.focus();
  }

  /* ------------------------------------------------------------ odds and ends */

  async function attempt<T>(work: () => Promise<T>): Promise<T | null> {
    busy = true;
    runButton.textContent = 'Running';
    runButton.setAttribute('aria-disabled', 'true');
    try {
      return await work();
    } catch (e) {
      mount(message, el('p', { class: 'says' }, e instanceof TookTooLong ? 'Your program was still going, so it was stopped. Look for a loop that never ends. Your code is safe.' : 'The robot did not start. Your code is safe. Press Run to try again.'));
      return null;
    } finally {
      busy = false;
      runButton.textContent = 'Run';
      runButton.removeAttribute('aria-disabled');
    }
  }

  page.addEventListener('nebula:leave', () => { bench?.destroy(); dialog.remove(); });
  go(step);
  return page;
}

/** The part of a program worth reading: from waitForStart to the end of runOpMode. */
function tail(source: string): string {
  const lines = source.trimEnd().split('\n');
  const from = lines.findIndex((l) => l.includes('waitForStart'));
  const body = lines.slice(from + 1, -2);
  while (body[0]?.trim() === '') body.shift();
  return body.map((l) => l.replace(/^ {8}/, '')).join('\n');
}
