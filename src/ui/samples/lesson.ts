import content from '../../../content/samples/turn-to-an-angle/lesson.json';
import shared from '../../../content/club/lines.json';
import { check, TookTooLong } from '../../club/client';
import { fill } from '../../club/facts';
import type { Activity, Facts, Option, Scene, Trial, Verdict } from '../../club/types';
import { mixed } from '../../club/order';
import { createBench } from '../club/bench';
import { el, mount } from '../dom';
import { createDial } from './dial';

/* The new lesson layout, on one lesson. Straight to the robot, one idea at a time, and after every
   run: what happened, why, and what to try. */

const FILES = import.meta.glob<string>('../../../content/samples/turn-to-an-angle/{timed,show,start,small,worked,practice}.java', { query: '?raw', import: 'default', eager: true });
const file = (name: string): string => FILES[`../../../content/samples/turn-to-an-angle/${name}`]!;
const SCENE = content.scene as Scene;
type Doing = Omit<Activity, 'help'> & { help: (Activity['help'][number] & { why: string })[] };
const ACTIVITIES = { change: content.change, build: content.build, small: { ...content.build, ...content.build.small, hints: [] as string[] }, practice: content.end.practice } as unknown as Record<Part, Doing>;
type Part = 'change' | 'build' | 'small' | 'practice';
const STEPS = [content.tryIt.name, content.guess.name, content.change.name, content.build.name, content.end.name];
const SMALLER_AFTER = 2;
const WORKED_AFTER = 4;

export function sampleLesson(): HTMLElement {
  let step = 0;
  /** What Run checks. Null on the steps that only show something. */
  let part: Part | null = null;
  let busy = false;
  let hints = 0;
  let misses = 0;
  let guess: Option | null = null;
  const done = new Set<number>();
  const drafts: Partial<Record<Part, string>> = {};

  const button = (text: string, onclick: () => void, go = false) => el('button', { type: 'button', class: go ? 'btn btn-go' : 'btn', text, onclick });
  const task = el('section', { class: 'task', 'aria-label': 'What to do' });
  const message = el('div', { class: 'message', 'aria-live': 'polite' });
  const runButton = button('Run', () => void run(), true);
  const slowButton = button('Slow motion', () => { show('field'); bench.slow(); });
  const hintButton = button('Hint', () => { hints++; paintHints(); });
  const againButton = button('Start again', () => { delete drafts[part!]; openPart(part!); });
  const hintBox = el('div', { class: 'hints' });
  const bar = el('div', { class: 'runbar' }, runButton, slowButton, hintButton, againButton);
  const nav = el('ol', { class: 'steps' }, ...STEPS.map((name, i) => el('li', {}, el('button', { type: 'button', class: 'step', onclick: () => go(i) }, el('span', { text: name })))));

  const bench = createBench({
    scene: SCENE, books: [content.lines, shared], label: `Java code for ${content.title}`, foldAbove: 'waitForStart',
    onChange: (text) => { if (part) drafts[part] = text; bench.code.error(null); slowButton.disabled = true; },
    onRun: () => void run(),
  });
  const dial = createDial(content.target);
  bench.viewPanel.querySelector('.view-field')!.append(dial.element);
  const listen = bench.onFrame((f) => dial.show(f.headingDeg - SCENE.start.headingDeg));

  const tabs = (['code', 'field'] as const).map((name) => el('button', { type: 'button', class: 'tab', text: name === 'code' ? 'Code' : 'Field', onclick: () => show(name) }));
  function show(name: 'code' | 'field'): void {
    page.dataset.show = name;
    tabs.forEach((t, i) => t.setAttribute('aria-pressed', String((i === 0) === (name === 'code'))));
    if (name === 'field' && matchMedia('(max-width: 899px)').matches) requestAnimationFrame(() => bench.viewPanel.scrollIntoView({ block: 'start' }));
  }

  const page = el('div', { class: 'lesson sample-lesson' },
    el('div', { class: 'lesson-top' }, el('h1', { class: 'lesson-title' }, el('span', { class: 'lesson-number', text: String(content.n) }), content.title), nav),
    el('div', { class: 'lesson-body' },
      el('div', { class: 'work' }, task, el('div', { class: 'tabs', role: 'group', 'aria-label': 'Show' }, ...tabs), bench.codePanel, bar),
      bench.viewPanel));

  /* ------------------------------------------------------------ words */

  /** Turns [[yaw]] into a button that shows what it means right under the sentence. */
  function words(text: string, tag: 'p' | 'span' = 'p'): HTMLElement {
    const meaning = el('span', { class: 'meaning', role: 'status' });
    let open: HTMLElement | null = null;
    const parts = text.split(/\[\[(\w+)\]\]/).map((bit, i) => {
      if (i % 2 === 0) return bit;
      const b: HTMLElement = el('button', { type: 'button', class: 'word', 'aria-expanded': 'false', text: bit, onclick: () => {
        const now = open === b ? null : b;
        open?.setAttribute('aria-expanded', 'false');
        open = now;
        now?.setAttribute('aria-expanded', 'true');
        meaning.textContent = now ? (content.words as Record<string, string>)[bit]! : '';
      } });
      return b;
    });
    return el(tag, { class: 'with-words' }, ...parts, meaning);
  }
  const heading = (text: string) => el('h2', { tabindex: '-1', text });
  /** What happened, why, and what to try, in that order every time. */
  function told(good: boolean, what: string, why: string | null, then: string | null, ...next: (HTMLElement | null)[]): HTMLElement {
    return el('div', { class: `told${good ? ' is-good' : ''}` },
      el('dl', {}, el('dt', { text: good ? 'It worked' : 'What happened' }), el('dd', { text: what }),
        ...(why ? [el('dt', { text: 'Why' }), el('dd', { text: why })] : []), ...(then ? [el('dt', { text: 'Try this' }), el('dd', { text: then })] : [])),
      next.some(Boolean) ? el('div', { class: 'task-next' }, ...next) : null);
  }
  const onward = (text: string, to: number) => button(text, () => go(to), true);

  /* ------------------------------------------------------------ steps */

  function paintBar(kind: 'run' | 'work' | 'none'): void {
    bar.hidden = kind === 'none';
    hintButton.hidden = kind !== 'work' || !part || ACTIVITIES[part].hints.length === 0;
    againButton.hidden = kind !== 'work';
    slowButton.disabled = true;
    runButton.classList.add('btn-go');
  }

  function go(to: number): void {
    step = to;
    part = null;
    misses = 0;
    page.dataset.step = 'new';
    page.dataset.code = step === 1 || step === 4 ? 'off' : 'on';
    nav.querySelectorAll('button').forEach((b, i) => {
      if (i === step) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current');
      b.classList.toggle('is-done', done.has(i));
    });
    mount(message);
    mount(hintBox);
    show('code');
    if (step === 2) openPart('change');
    else if (step === 3) openPart('build');
    else if (step === 4) finish();
    else {
      load(step === 0 ? content.tryIt.code : content.guess.code, false);
      if (step === 0) { mount(task, heading(content.tryIt.title), el('p', { text: content.tryIt.says }), message); paintBar('run'); } else askGuess();
    }
    task.scrollTop = 0;
    scrollTo(0, 0);
    task.querySelector('h2')?.focus({ preventScroll: true });
  }

  function load(name: string, editable: boolean, text = file(name)): void {
    bench.reset();
    bench.code.setCode(text, editable);
    bench.fresh();
  }

  function askGuess(): void {
    const g = content.guess;
    guess = null;
    const go_ = button('Lock in my guess and run it', () => void run(), true);
    go_.disabled = true;
    const options = mixed(g.options as Option[], g.ask).map(({ option: o }) => el('button', { type: 'button', class: 'option', 'aria-pressed': 'false', text: o.text, onclick: (e: Event) => {
      guess = o;
      options.forEach((b) => b.setAttribute('aria-pressed', String(b === e.currentTarget)));
      go_.disabled = false;
    } }));
    mount(task, heading(g.title), words(g.says),
      el('ul', { class: 'pairs' }, ...g.rows.map((r) => el('li', {}, el('code', { text: r.code }), el('span', { text: r.says })))),
      el('p', { class: 'ask', text: g.ask }), el('div', { class: 'options' }, ...options), message, el('div', { class: 'task-next' }, go_));
    paintBar('none');
  }

  function openPart(p: Part): void {
    part = p;
    page.dataset.code = 'on';
    hints = 0;
    const a = ACTIVITIES[p];
    load(a.code, true, drafts[p] ?? file(a.code));
    mount(message);
    mount(hintBox);
    mount(task, heading(a.title), words(a.ask), message, hintBox);
    paintBar('work');
    task.scrollTop = 0;
  }

  function paintHints(): void {
    const all = ACTIVITIES[part!].hints;
    hints = Math.min(hints, all.length);
    mount(hintBox, ...all.slice(0, hints).map((h, i) => el('p', { class: 'hint' }, el('strong', { text: `Hint ${i + 1}: ` }), h)));
    hintButton.hidden = hints === all.length;
    hintBox.scrollIntoView({ block: 'nearest' });
  }

  function finish(): void {
    done.add(4);
    const { end } = content;
    load(content.guess.code, false, drafts.build ?? file(content.build.code));
    paintBar('none');
    mount(task, heading('Lesson done'), el('p', { class: 'learned' }, end.learned, ' ', end.next),
      el('div', { class: 'task-next' }, el('a', { class: 'btn btn-go', href: '#/sample', text: `Next: ${end.nextTitle}` })),
      el('p', { class: 'quiet', text: 'In this sample, that button goes back to the list.' }),
      el('section', { class: 'extra', 'aria-label': 'Extra practice' }, el('h3', { text: `Extra practice: ${end.practice.title}` }), el('p', { text: end.practice.card }), el('div', { class: 'task-next' }, button('Try it', () => openPart('practice')))));
  }

  /* ------------------------------------------------------------ running */

  const plain = (code: string, battery: number): Activity => ({ title: '', ask: '', code, goals: [], help: [], hints: [], done: '', trials: [{ name: 'this run', battery }] as Trial[] });

  async function run(): Promise<void> {
    if (busy) return;
    const here = step;
    const p = part;
    const source = bench.code.getCode();
    const activity = p ? ACTIVITIES[p] : step === 0 ? plain(content.tryIt.code, content.tryIt.battery) : plain(content.guess.code, content.guess.battery);
    busy = true;
    runButton.textContent = 'Running';
    let v: Verdict;
    try {
      v = await check(source, SCENE, activity, file(activity.code));
    } catch (e) {
      mount(message, told(false, e instanceof TookTooLong ? 'Your program was still going, so it was stopped.' : 'The robot did not start.', null, e instanceof TookTooLong ? 'Look for a loop that never ends. Your code is safe.' : 'Your code is safe. Press Run again.'));
      return;
    } finally { busy = false; runButton.textContent = 'Run'; }
    if (step !== here || part !== p) return;
    mount(message);
    bench.load(v.run);
    bench.code.error(v.run.error?.line ?? null);
    slowButton.disabled = v.run.steps.length === 0;
    const report = () => {
      if (!p) tellShow(v.run.facts); else if (v.passed) tellWon(p, v); else tellMiss(p, v);
      const line = v.run.error?.line;
      if (line) requestAnimationFrame(() => bench.code.error(line));
      if (matchMedia('(max-width: 899px)').matches) task.scrollIntoView({ block: 'start' });
      else requestAnimationFrame(() => { task.scrollTop += message.getBoundingClientRect().top - task.getBoundingClientRect().top - 12; });
    };
    if (v.run.steps.length === 0) { report(); return; }
    show('field');
    bench.play(report);
  }

  function tellShow(facts: Facts): void {
    done.add(step);
    if (step === 0) {
      runButton.classList.remove('btn-go');
      mount(message, told(false, fill(content.tryIt.what, facts), content.tryIt.why, null), el('p', { text: content.tryIt.next }), el('div', { class: 'task-next' }, onward('Next: ask the robot', 1)));
      return;
    }
    mount(task, heading(guess!.correct ? 'Your guess was right' : 'Here is what it did'), told(false, `It turned ${String(facts.turnedDeg)} degrees and stopped.`, guess!.says, null, onward('Next: change it', 2)));
  }

  function tellWon(p: Part, v: Verdict): void {
    misses = 0;
    runButton.classList.remove('btn-go');
    if (p === 'small') { mount(message, told(true, v.done, null, null, button('Back to my code', () => openPart('build'), true))); return; }
    done.add(step);
    mount(message, told(true, v.done, null, null, p === 'change' ? onward('Next: write it yourself', 3) : p === 'build' ? onward('Finish the lesson', 4) : onward('Back to the end of the lesson', 4)));
  }

  function tellMiss(p: Part, v: Verdict): void {
    runButton.classList.add('btn-go');
    misses++;
    const h = ACTIVITIES[p].help.find((x) => x.id === v.help!.id);
    const say = (text: string) => fill(text, v.run.facts).replaceAll('{trialName}', v.trial ?? 'this battery');
    const real = v.run.error;
    const { worked } = content.build;
    const helpsBuild = p === 'build';
    mount(message,
      told(false, say(h?.say ?? v.help!.say), h ? say(h.why) : null, say(h?.attempt ?? v.help!.attempt)),
      real ? el('details', { class: 'error' }, el('summary', { text: 'The real error message' }), el('p', { class: 'error-real', text: real.raw.split('\n')[0]! })) : null,
      helpsBuild && misses >= WORKED_AFTER ? el('div', { class: 'worked' }, el('p', { text: worked.says }), el('pre', { class: 'snippet', tabindex: '0', 'aria-label': 'A similar program' }, el('code', { text: body(file(worked.code)) }))) : null,
      helpsBuild && misses >= SMALLER_AFTER ? el('div', { class: 'task-next' }, button(misses >= WORKED_AFTER ? 'Try the smaller step' : 'Try a smaller step', () => openPart('small'))) : null);
  }

  page.addEventListener('nebula:leave', () => { listen(); bench.destroy(); });
  go(0);
  return page;
}

/** The part of a program worth reading: from waitForStart to the end of runOpMode. */
function body(source: string): string {
  const lines = source.trimEnd().split('\n');
  return lines.slice(lines.findIndex((l) => l.includes('waitForStart')) + 2, -2).map((l) => l.replace(/^ {8}/, '')).join('\n');
}
