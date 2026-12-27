import type { GamepadState } from '../../sim/simulation';
import type { Shown } from '../../sim/arena/world';
import { el, mount } from '../dom';
import { icon } from '../icons';
import { PARTS, type Moment } from '../../sim/arena/game';
import { CONTROL_NAMES } from './reads';
import type { Control } from '../../progress/arenaStore';
import type { CameraName } from './view';

/* Looking back. "Why did it do that?" steps through the last seconds and shows the sticks, what each motor
   was told, and the line of Java that told it. A replay plays the same seconds, or a whole match, from any camera
   and at any speed. */

const CAMERAS: readonly [CameraName, string][] = [['film', 'Moving'], ['driver', 'Driver station'], ['chase', 'Behind the robot'], ['eye', 'On the robot'], ['top', 'From above'], ['wide', 'Wide view'], ['free', 'Free']];
const PACES: readonly [number, string][] = [[0.1, 'Slowest'], [0.25, 'Slow'], [0.5, 'Half speed'], [1, 'Real time'], [2, '2 times'], [4, '4 times']];

export interface Look {
  element: HTMLElement;
  readonly open: boolean;
  /** `film` plays it. Otherwise it opens paused on the last moment. */
  start(moments: readonly Moment[], film: boolean, pace?: number): void;
  stop(): void;
  /** What to draw now, or null when nothing is open. */
  frame(ms: number): { a: Shown; b: Shown; k: number } | null;
  /** Steps back or on by this many seconds. */
  step(seconds: number): void;
  toggle(): void;
}

const TICK_S = 0.02;
const clock = (s: number) => `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, '0')}`;

export function createLook(on: {
  /** The words on a line of the program that was running. */
  line(n: number, auto: boolean): string;
  showLine(n: number, auto: boolean): void;
  canvas(): HTMLCanvasElement;
  camera(name: CameraName): void;
  /** Jumps to the camera's place at once. */
  cut(): void;
  /** The panel is this tall now, so the picture can sit above it. */
  size(px: number): void;
  closed(): void;
}): Look {
  let moments: readonly Moment[] = [];
  let pace = 0.7, at = 0, playing = false, film = false, isOpen = false, painted = -1;
  let recorder: MediaRecorder | null = null;

  const button = (text: string, onclick: () => void, art?: SVGElement, cls = 'btn') => el('button', { type: 'button', class: cls, onclick }, ...(art ? [art] : []), text);
  const title = el('h2'), ago = el('p', { class: 'look-ago' });
  const bar = el('input', { type: 'range', class: 'look-bar', min: '0', step: '1', 'aria-label': 'Move through time' }) as HTMLInputElement;
  bar.addEventListener('input', () => { playing = false; at = Number(bar.value); paint(); });
  const play = button('Play', () => toggle(), undefined, 'btn btn-go');
  const save = button('Save as a video', () => record());
  const choose = (label: string, from: readonly (readonly [string | number, string])[], set: (v: string) => void) => { const list = el('select', {}, ...from.map(([v, name]) => el('option', { value: String(v), text: name }))) as HTMLSelectElement; list.addEventListener('change', () => set(list.value)); return { list, row: el('label', { class: 'look-pick' }, label, list) }; };
  const cameras = choose('Camera', CAMERAS, (v) => { on.camera(v as CameraName); on.cut(); }), paces = choose('Speed', PACES, (v) => { pace = Number(v); });
  const film2 = button('Show it as a replay', () => { film = true; on.camera(cameras.list.value as CameraName); on.cut(); at = 0; playing = true; dress(); });
  const why = button('Why did it do that?', () => { film = false; on.camera('chase'); playing = false; dress(); });
  const facts = el('div', { class: 'look-facts' });
  const back = button('Back', () => step(-0.2), icon('back', 18)), onward = button('On', () => step(0.2), icon('next', 18));
  const element = el('section', { class: 'arena-look', 'aria-label': 'Looking back', hidden: true },
    el('div', { class: 'look-top' }, title, ago, button('Close', () => stop())),
    facts,
    el('div', { class: 'look-foot' }, el('div', { class: 'look-steps' }, back, play, onward), bar, el('div', { class: 'look-more' }, cameras.row, paces.row, film2, why, save)));

  function dress(): void {
    title.textContent = film ? 'Replay' : 'Why did it do that?';
    facts.hidden = film;
    film2.hidden = film; why.hidden = !film; cameras.row.hidden = paces.row.hidden = !film;
    save.hidden = !film || !canRecord();
    painted = -1;
    paint();
  }
  const ring = (label: string, x: number, y: number) => el('div', { class: 'look-stick' }, el('span', { class: 'look-ring' }, el('i', { style: `translate: ${Math.round(x * 20)}px ${Math.round(y * 20)}px` })), el('span', { text: label }));
  function pressed(p: GamepadState): string[] {
    return Object.entries(p).filter(([k, v]) => !k.includes('stick') && (typeof v === 'number' ? v > 0.2 : v)).map(([k]) => CONTROL_NAMES[k as Control] ?? k);
  }
  /** What four wheel powers add up to, in words. */
  function sum(m: Moment): string {
    const p = m.power;
    const four = p.frontLeft !== undefined;
    const a = four ? p.frontLeft! : p.leftDrive ?? 0, c = four ? p.backLeft ?? 0 : a;
    const fr = four ? p.frontRight ?? 0 : p.rightDrive ?? 0, br = four ? p.backRight ?? 0 : fr;
    const forward = (a + fr + c + br) / 4, slide = (a - fr - c + br) / 4, turn = (a - fr + c - br) / 4;
    const says: string[] = [];
    if (Math.abs(forward) > 0.06) says.push(forward > 0 ? 'forward' : 'backward');
    if (Math.abs(slide) > 0.06) says.push(slide > 0 ? 'right' : 'left');
    if (Math.abs(turn) > 0.04) says.push(turn > 0 ? 'turn right' : 'turn left');
    return says.length ? `Added up, the wheels push: ${says.join(', ')}.` : 'The wheels were told to stay still.';
  }
  function paint(): void {
    const i = Math.max(0, Math.min(moments.length - 1, Math.round(at))), m = moments[i];
    bar.value = String(i);
    const left = (moments.length - 1 - i) * TICK_S;
    ago.textContent = film ? `${clock(i * TICK_S)} of ${clock((moments.length - 1) * TICK_S)}` : left < 0.03 ? 'The last moment' : `${left.toFixed(1)} seconds before you stopped`;
    if (play.dataset.on !== String(playing)) { play.dataset.on = String(playing); play.textContent = playing ? 'Pause' : 'Play'; }
    if (!m || film || i === painted) return;
    painted = i;
    const keys = pressed(m.pad), most = (p: string) => (p === 'flywheelPollen' ? 2800 : p === 'armMotor' ? 1200 : 1);
    mount(facts,
      el('div', { class: 'look-hands' }, el('h3', { text: 'You' }), el('div', { class: 'look-sticks' }, ring('Left stick', m.pad.left_stick_x, m.pad.left_stick_y), ring('Right stick', m.pad.right_stick_x, m.pad.right_stick_y)),
        el('p', { text: keys.length ? `Holding: ${keys.join(', ')}` : 'No buttons held' })),
      el('div', { class: 'look-motors' }, el('h3', { text: 'What your code told each part' }),
        el('ul', {}, ...PARTS.filter((p) => m.power[p] !== undefined).map((p) => {
          const v = m.power[p]!, n = m.line[p], share = Math.max(-1, Math.min(1, v / most(p)));
          return el('li', {}, el('span', { class: 'look-name', text: p }), el('span', { class: 'look-meter', 'aria-hidden': 'true' }, el('i', { style: `width: ${Math.abs(share) * 50}%; ${share < 0 ? 'right' : 'left'}: 50%` })),
            el('span', { class: 'look-value', text: Math.abs(v) > 2 ? String(Math.round(v)) : v.toFixed(2) }),
            n && n > 0 ? el('button', { type: 'button', class: 'look-line', 'aria-label': `Show line ${n}`, onclick: () => on.showLine(n, m.auto) }, el('b', { text: `Line ${n}` }), el('code', { text: on.line(n, m.auto).trim() })) : el('span', { class: 'look-line', text: n === -1 ? 'The program had ended' : 'No line has set it' }));
        })), el('p', { class: 'look-sum', text: sum(m) })));
  }

  // The panel gets taller or shorter with the window and with the code open beside it.
  new ResizeObserver(() => { if (isOpen) on.size(element.offsetHeight); }).observe(element);

  const type = () => ['video/mp4;codecs=avc1.42E01E', 'video/webm;codecs=vp9', 'video/webm'].find((t) => MediaRecorder.isTypeSupported(t));
  function canRecord(): boolean { return typeof MediaRecorder === 'function' && typeof HTMLCanvasElement.prototype.captureStream === 'function' && !!type(); }
  /** Plays it once and hands over a file. It is made on this computer and sent nowhere. */
  function record(): void {
    if (recorder) return;
    const mime = type()!, parts: Blob[] = [];
    const r = recorder = new MediaRecorder(on.canvas().captureStream(30), { mimeType: mime, videoBitsPerSecond: 8_000_000 });
    r.ondataavailable = (e) => { if (e.data.size) parts.push(e.data); };
    r.onstop = () => {
      recorder = null;
      save.disabled = false;
      if (!isOpen) return;
      save.textContent = 'Saved. Save it again';
      const link = el('a', { href: URL.createObjectURL(new Blob(parts, { type: mime })), download: `nebula-replay.${mime.includes('mp4') ? 'mp4' : 'webm'}` }) as HTMLAnchorElement;
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
    };
    save.disabled = true;
    save.textContent = 'Recording';
    at = 0; playing = true;
    r.start();
  }

  function toggle(): void { if (!playing && at >= moments.length - 1) at = 0; playing = !playing; paint(); }
  function step(seconds: number): void { playing = false; at = Math.max(0, Math.min(moments.length - 1, at + seconds / TICK_S)); paint(); }
  function stop(): void {
    if (!isOpen) return;
    isOpen = false;
    recorder?.stop();
    element.hidden = true;
    moments = [];
    on.closed();
  }
  return {
    element, stop, step, toggle,
    get open() { return isOpen; },
    start(list, asFilm, speed = 0.5) {
      pace = speed;
      if (list.length < 2) return;
      moments = [...list];
      isOpen = true; film = asFilm; playing = asFilm;
      at = asFilm ? 0 : moments.length - 1;
      bar.max = String(moments.length - 1);
      save.textContent = 'Save as a video';
      element.hidden = false;
      paces.list.value = String(PACES.reduce((p, q) => (Math.abs(q[0] - speed) < Math.abs(p[0] - speed) ? q : p))[0]); pace = Number(paces.list.value);
      on.camera(asFilm ? cameras.list.value as CameraName : 'chase'); on.cut();
      dress();
      play.focus({ preventScroll: true });
    },
    frame(ms) {
      if (!isOpen) return null;
      if (playing) {
        at += (Math.min(ms, 100) / 1000 / TICK_S) * (film ? pace : 0.35);
        if (at >= moments.length - 1) {
          at = moments.length - 1;
          if (recorder) { const r = recorder; playing = false; setTimeout(() => r.state !== 'inactive' && r.stop(), 200); }
          else playing = false;
        }
        paint();
      }
      const i = Math.floor(at), a = moments[i]!.shown, b = moments[Math.min(moments.length - 1, i + 1)]!.shown;
      return { a, b, k: at - i };
    },
  };
}
