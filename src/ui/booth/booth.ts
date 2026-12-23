import words from '../../../content/booth/booth.json';
import changeSource from '../../../content/booth/change.java?raw';
import driveSource from '../../../content/booth/drive.java?raw';
import mistakeSource from '../../../content/booth/mistake.java?raw';
import demoSource from '../../../content/season/practice-match/PracticeAuto.java?raw';
import match from '../../../content/season/practice-match/match.json';
import qrcode from 'qrcode-generator';
import { play } from '../../club/client';
import { buildScene } from '../../club/run';
import start from '../../../content/booth/start.json';
import type { Scene } from '../../club/types';
import { el, mount, prefersReducedMotion, svg } from '../dom';
import { drive, type Drive } from '../club/drive';
import { createPad, type Pad } from '../club/pad';
import { Playback } from '../club/playback';
import { createStage, type Stage } from '../club/stage';
import { keepForOffline } from './offline';

/* Booth mode: three minutes for a passer-by who has never coded. Everything is a tap, and it goes
   back to the start by itself. It stores nothing about anybody. */

const IDLE_MS = 45_000;
/** Where the code sends people when the booth runs from a laptop, whose own address no phone can open. */
const PUBLIC_SITE = 'https://nebula-academy-seven.vercel.app/';

/** The robot starts clear of the near wall, so the wall does not hide it and it has room to spin. */
const PLAIN: Scene = { ...start, robot: 'tank', field: 'plain', periodMs: 30_000 };
const DRIVE: Scene = { robot: 'club', field: 'biobuzz', period: 'driver', start: { x: 150.505, y: 32, headingDeg: 0 }, periodMs: 600_000, zone: { x0: 118, y0: 28, x1: 183, y1: 94, label: 'Launch from here' } };

export function boothPage(): HTMLElement {
  const left = el('section', { class: 'booth-words', 'aria-live': 'polite' });
  const right = el('div', { class: 'booth-field' });
  const at = el('p', { class: 'booth-at' });
  const over = el('button', { type: 'button', class: 'btn booth-over', text: words.over, onclick: () => hook() });
  const ready = el('p', { class: 'booth-ready', role: 'status' });
  const page = el('div', { class: 'booth' }, el('div', { class: 'booth-top' }, el('p', { class: 'booth-name', text: 'Nebula Academy' }), at, over), left, right);

  /** Whatever the current step has running. Every step starts by stopping the last one's. */
  let running: { stage?: Stage; playback?: Playback; drive?: Drive | null; pad?: Pad } = {};
  /** Goes up on every change of step, so a late answer from an old one is ignored. */
  let turn = 0;
  let waiting = true;
  let touched = performance.now();

  function clean(name: string, n: number): number {
    running.playback?.destroy();
    running.drive?.stop();
    running.pad?.destroy();
    running.stage?.destroy();
    running = {};
    mount(right);
    page.dataset.step = name;
    delete page.dataset.done;
    at.textContent = n ? `${n} of 3` : '';
    over.hidden = n === 0 && name === 'hook';
    waiting = name === 'hook';
    touched = performance.now();
    return ++turn;
  }
  const big = (text: string, onclick: () => void, main = true) => el('button', { type: 'button', class: `btn booth-big${main ? ' btn-go' : ''}`, text, onclick });
  const heading = (text: string) => el('h1', { tabindex: '-1', text });
  /** To the heading, never to an answer: a ring round the first one makes it look chosen. */
  const focus = () => left.querySelector<HTMLElement>('h1')?.focus({ preventScroll: true });
  /** The step is done: what happened, and one button. */
  const won = (w: { rightTitle: string; right: string; next: string }, onward: () => void, keep: HTMLElement | null = null): void => {
    page.dataset.done = 'yes';
    mount(left, heading(w.rightTitle), keep, el('p', { class: 'booth-says is-good', text: w.right }), big(w.next, onward));
    focus();
  };
  const stageFor = (scene: Scene): Stage => { const stage = createStage(scene, buildScene(scene).frame()); running.stage = stage; mount(right, stage.element); return stage; };

  async function show(source: string, scene: Scene, stage: Stage, mine: number, loop = false): Promise<{ x: number; y: number } | null> {
    const run = await play(source, scene);
    if (mine !== turn) return null;
    running.playback?.destroy();
    return new Promise((resolve) => {
      const playback = new Playback(run, (m) => {
        if (mine !== turn) return;
        stage.show(m.frame, m.path);
        if (!m.ended) return;
        if (loop) setTimeout(() => { if (mine === turn) playback.play(); }, 2500);
        else resolve({ x: m.frame.x, y: m.frame.y });
      });
      running.playback = playback;
      playback.play();
    });
  }

  /* ---------------------------------------------------------------- waiting */

  function hook(): void {
    const mine = clean('hook', 0);
    mount(left, heading(words.hook.title), el('p', { text: words.hook.says }), big(words.hook.go, change), ready,
      el('a', { class: 'booth-leave', href: '#/', text: 'Go to the full site' }));
    focus();
    const scene = match.scene as Scene;
    const stage = stageFor(scene);
    if (!prefersReducedMotion()) void show(demoSource, scene, stage, mine, true).catch(() => undefined);
  }

  /* ----------------------------------------------------------- 1 and 2: code */

  const codeLines = (source: string) => { const all = source.split('\n').map((l) => l.trim()); return all.slice(all.indexOf('waitForStart();') + 1).filter((l) => l && l !== '}'); };
  const inBox = (p: { x: number; y: number }) => { const z = PLAIN.zone!; return p.x > z.x0 && p.x < z.x1 && p.y > z.y0 && p.y < z.y1; };
  const says = (text: string) => el('p', { class: 'booth-says', text });
  /** Turned off without losing the keyboard's place, which `disabled` would. */
  const lock = (all: HTMLElement[], on: boolean) => all.forEach((b) => b.setAttribute('aria-disabled', String(on)));
  const locked = (b: HTMLElement) => b.getAttribute('aria-disabled') === 'true';

  function change(): void {
    const mine = clean('change', 1);
    const w = words.change;
    const stage = stageFor(PLAIN);
    const code = el('pre', { class: 'booth-code' });
    const paint = (n: number) => mount(code, ...codeLines(changeSource).map((l) => {
      const [a, b] = l.split('500');
      return el('code', {}, a!, b === undefined ? null : el('mark', { text: String(n) }), b ?? null);
    }));
    paint(500);
    const note = el('div', {});
    const picks = w.choices.map((c) => el('button', { type: 'button', class: 'btn booth-pick', onclick: (e: Event) => { if (!locked(e.currentTarget as HTMLElement)) void pick(c.value); } }, el('strong', { text: c.text }), el('span', { text: c.means })));
    async function pick(n: number): Promise<void> {
      paint(n);
      mount(note);
      lock(picks, true);
      const end = await show(changeSource.replace('500', String(n)), PLAIN, stage, mine).catch(() => null);
      if (mine !== turn) return;
      lock(picks, false);
      if (end && inBox(end)) won(w, fix, code);
      else mount(note, says(end && end.y > PLAIN.zone!.y1 ? w.far : w.short));
    }
    mount(left, heading(w.title), el('p', { text: w.ask }), code, el('div', { class: 'booth-picks' }, ...picks), note);
    focus();
    // What it does now, so there is something to improve on.
    void show(changeSource, PLAIN, stage, mine).catch(() => undefined);
  }

  function fix(): void {
    const mine = clean('fix', 2);
    const w = words.fix;
    const stage = stageFor(PLAIN);
    const note = el('div', {});
    const lines = codeLines(mistakeSource).map((l) => el('button', { type: 'button', class: 'booth-line', onclick: (e: Event) => { const b = e.currentTarget as HTMLElement; if (!locked(b)) void tap(b, l); } }, el('code', { text: l })));
    async function tap(line: HTMLElement, text: string): Promise<void> {
      if (!text.includes('-0.5')) { mount(note, says(w.wrong)); return; }
      line.classList.add('is-fixed');
      line.firstElementChild!.textContent = text.replace('-0.5', '0.5');
      lock(lines, true);
      mount(note);
      await show(mistakeSource.replace('-0.5', '0.5'), PLAIN, stage, mine).catch(() => null);
      if (mine !== turn) return;
      won(w, driving, code);
    }
    const code = el('div', { class: 'booth-code' }, ...lines);
    mount(left, heading(w.title), el('p', { text: w.ask }), code, note);
    focus();
    void show(mistakeSource, PLAIN, stage, mine).catch(() => undefined);
  }

  /* --------------------------------------------------------------- 3: drive */

  function driving(): void {
    const mine = clean('drive', 3);
    const w = words.drive;
    const stage = stageFor(DRIVE);
    const pad = createPad({
      sticks: [{ side: 'left', label: 'Drive', sideways: true, keys: { up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight' }, hint: 'Drag it, or use the arrow keys' }],
      buttons: [{ key: 'a', label: 'Launch', code: ' ', hint: 'Hold it, or hold Space' }],
    });
    running.pad = pad;
    const note = el('div', {});
    let done = false;
    function put(): void {
      running.drive?.stop();
      done = false;
      mount(note);
      const sim = buildScene(DRIVE);
      let emptyAt: number | null = null;
      running.drive = drive(driveSource, sim, pad, {
        frame(f, path) {
          if (mine !== turn) return;
          stage.show(f, path);
          const g = f.game!;
          if (!done && g.score.tips > 0) {
            done = true;
            won(w, end);
            return;
          }
          if (done) return;
          // Out of balls, and the last one has had time to land.
          emptyAt = g.held === 0 ? emptyAt ?? f.t : null;
          if (emptyAt !== null && f.t - emptyAt > 2200 && !note.firstChild) mount(note, says(w.missed));
        },
        end: () => undefined,
      });
    }
    mount(left, heading(w.title), el('p', { text: w.ask }), pad.element, note,
      el('div', { class: 'booth-row' }, big(w.back, put, false), big('Skip this', end, false)));
    focus();
    put();
  }

  /* ------------------------------------------------------------------- end */

  function end(): void {
    clean('end', 0);
    const w = words.end;
    const here = location.origin + location.pathname;
    const join = `${/^(localhost|127\.|\[::1\])/.test(location.hostname) ? PUBLIC_SITE : here}#/join`;
    mount(left, heading(w.title), el('p', { text: w.says }), big(w.go, hook));
    mount(right, el('figure', { class: 'booth-qr' }, square(join), el('figcaption', { text: join.replace(/^https:\/\//, '') })));
    focus();
  }

  /* ----------------------------------------------- nobody there, and gamepads */

  const awake = () => { touched = performance.now(); };
  const NAMES = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart'] as const;
  NAMES.forEach((n) => addEventListener(n, awake, { passive: true }));

  let before = '';
  const watch = setInterval(() => {
    const p = typeof navigator.getGamepads === 'function' ? [...navigator.getGamepads()].find((g) => g?.connected) : null;
    if (p) {
      const far = (v = 0) => (Math.abs(v) > 0.5 ? Math.sign(v) : 0);
      const press = p.buttons.slice(0, 4).some((b) => b.pressed) || p.buttons[9]?.pressed;
      const move = far(p.axes[0]) || far(p.axes[1]) || (p.buttons[13]?.pressed || p.buttons[15]?.pressed ? 1 : 0) - (p.buttons[12]?.pressed || p.buttons[14]?.pressed ? 1 : 0);
      const now = `${press}${move}`;
      if (press || move || p.buttons.some((b) => b.pressed)) awake();
      // While driving, the stick and A belong to the robot. Start moves on when it is done.
      const free = page.dataset.step !== 'drive' || page.dataset.done === 'yes';
      if (now !== before) {
        // Start over sits above the step, so it comes last here.
        const buttons = [...left.querySelectorAll('button'), over].filter((b) => b.offsetParent && !locked(b) && !b.closest('.pad'));
        const i = buttons.indexOf(document.activeElement as HTMLButtonElement);
        if (free && press) (buttons[i] ?? buttons.find((b) => b.classList.contains('btn-go')) ?? buttons[0])?.click();
        else if (free && move) buttons[i < 0 ? 0 : (i + move + buttons.length) % buttons.length]?.focus();
        else if (!free && p.buttons[9]?.pressed) left.querySelector<HTMLButtonElement>('.btn-go, .booth-row .booth-big')?.click();
      }
      before = now;
    }
    if (!waiting && performance.now() - touched > IDLE_MS) hook();
  }, 80);

  page.addEventListener('nebula:leave', () => {
    clean('gone', 0);
    clearInterval(watch);
    NAMES.forEach((n) => removeEventListener(n, awake));
  });

  hook();
  void keepForOffline().then((ok) => { if (ok) ready.textContent = 'Ready to work with no Wi-Fi'; });
  return page;
}

/** A QR code, worked out here. Nothing is asked of another site. */
function square(text: string): SVGElement {
  const qr = qrcode(0, 'M');
  qr.addData(text);
  qr.make();
  const n = qr.getModuleCount();
  let d = '';
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (qr.isDark(y, x)) d += `M${x + 4} ${y + 4}h1v1h-1z`;
  return svg('svg', { viewBox: `0 0 ${n + 8} ${n + 8}`, role: 'img', 'aria-label': `A square code that opens ${text}`, 'shape-rendering': 'crispEdges' },
    svg('rect', { width: String(n + 8), height: String(n + 8), class: 'qr-paper' }), svg('path', { d, class: 'qr-ink' }));
}
