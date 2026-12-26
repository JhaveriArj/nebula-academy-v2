import '../arena/arena.css';
import words from '../../../content/arena/arena.json';
import places from '../../../content/booth/start.json';
import { arenaKeys, arenaSaved } from '../../progress/arenaStore';
import { launchSpot, whatNext, type RoundId } from '../../sim/arena/rounds';
import { INNER, LAUNCHER, loadPhysics, type ArenaEvent } from '../../sim/arena/world';
import { emptyGamepad } from '../../sim/simulation';
import { FRESH } from '../arena/codePanel';
import { controlRows, namesFor } from '../arena/controls';
import { createGame } from '../arena/game';
import { createHands } from '../arena/hands';
import { jobsOf } from '../arena/reads';
import { createSound } from '../arena/sound';
import { createView } from '../arena/view';
import { el, mount } from '../dom';

/* The arena as the booth uses it: a robot that drives itself while nobody is there, then the visitor's
   turn. One arena lasts all day, so nothing loads between two people and nothing piles up. */

export interface BoothArena {
  element: HTMLElement;
  /** The autonomous program plays part of a match, over and over. */
  demo(): void;
  /** The visitor drives. `tipped` is called one time. */
  drive(tipped: () => void): void;
  /** Off the screen, and using no power. */
  rest(): void;
  destroy(): void;
}

const PICKS = { make: 'quick', make2: 'quick', level: 'easy' } as const;
/** The program is parked by now. */
const DEMO_S = 34;
const SAY_MS = 2400;

export async function boothArena(onGiveUp: () => void): Promise<BoothArena> {
  const stage = el('div', { class: 'arena-stage' });
  const next = el('p', { class: 'arena-next', role: 'status' });
  const pips = [0, 1, 2, 3].map(() => el('i'));
  const holding = el('div', { class: 'arena-hold-row' }, el('span', { class: 'arena-pips', 'aria-hidden': 'true' }, ...pips), next);
  const say = el('p', { class: 'arena-say', role: 'status' });
  const how = el('dl', { class: 'arena-how' });
  const main = el('div', { class: 'arena-main' }, stage, say, holding, how);
  const element = el('div', { class: 'arena booth-arena' }, main);

  let mode: 'rest' | 'demo' | 'drive' = 'rest';
  let tipped: (() => void) | null = null;
  let raf = 0, last = 0, sayUntil = 0, howKind = '', shown = '';
  const jobs = jobsOf(FRESH.code);
  const sound = createSound(true, arenaSaved().volume);
  const hands = createHands({ listening: () => mode === 'drive', keys: arenaKeys });
  main.append(hands.touch);

  const [rapier, view] = await Promise.all([loadPhysics(), createView(stage, () => game.arena, onGiveUp)]);
  const game = createGame(rapier, { event: happened, count: () => undefined, phase: () => undefined, over: () => undefined, broke: () => undefined });

  function tell(text: string, tone: string): void {
    say.textContent = text;
    say.dataset.tone = tone;
    say.classList.add('is-on');
    sayUntil = performance.now() + SAY_MS;
  }
  function happened(e: ArenaEvent): void {
    view.happened(e);
    if (mode !== 'drive') return;
    sound.happened(e);
    if (e.kind === 'in') { tell('In the HIVE', 'good'); hands.rumble(0.35, 110); }
    else if (e.kind === 'miss' && e.why) tell(`${words.misses[e.why]}. ${words.missFix[e.why]}`, 'bad');
    else if (e.kind === 'tip' && e.who === 'red') { hands.rumble(1, 420); const f = tipped; tipped = null; f?.(); }
  }
  function begin(id: RoundId): void {
    if (id === 'full') game.setAuto(FRESH.auto);
    game.run(FRESH.code);
    game.careful(true);
    game.begin(id, PICKS, id === 'free' ? { start: places.arena } : undefined);
    view.cut();
  }
  /** Keeps the hint under the robot and inside the picture. */
  function place(): void {
    const { clientWidth: W, clientHeight: H } = main, { offsetWidth: w, offsetHeight: h } = holding, p = view.where(0);
    const x = Math.max(8, Math.min(W - w - 8, p.x * W - w / 2)), y = Math.max(80, Math.min(H - h - (hands.kind() === 'touch' ? 230 : 16), p.y * H + 14));
    holding.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
  }
  function frame(at: number): void {
    raf = requestAnimationFrame(frame);
    const ms = Math.max(0, at - last), driving = mode === 'drive';
    last = at;
    const pad = hands.read(), { a, b, k } = game.advance(ms, driving ? pad : emptyGamepad());
    if (!driving && game.arena.timeS > DEMO_S) { begin('full'); return; }
    const { arena } = game, me = arena.me, todo = whatNext(arena), spot = launchSpot(arena);
    const ring = driving && todo !== 'collect' && todo !== 'tipping' ? { ...spot, on: Math.hypot(me.x - spot.x, me.z - spot.z) < 0.35 } : null;
    const ball = driving && todo === 'collect' ? arena.balls.filter((o) => o.at === 'free' && o.kind !== 'nectarBlue' && o.p.y < 0.12 && Math.max(Math.abs(o.p.x), Math.abs(o.p.z)) < INNER - 0.16)
      .sort((p, q) => Math.hypot(p.p.x - me.x, p.p.z - me.z) - Math.hypot(q.p.x - me.x, q.p.z - me.z))[0] : null;
    const arrow = ball ? { x: ball.p.x, z: ball.p.z } : null;
    view.show(a, b, k, {
      aim: driving && me.held.length && todo !== 'tipping' ? arena.aim(me, me.flywheel * LAUNCHER.metresPerTick) : null,
      spot: ring, gates: [], arrow, toward: ring ?? arrow, post: null, ghost: null, two: false, names: [],
      look: driving && (todo === 'launch' || todo === 'tipping') ? (pad.right_trigger > 0.2 ? 1 : 0.6) : 0,
    });
    const s = arena.score(), board = `${s.red.total}|${s.blue.total}`;
    if (board !== shown) { shown = board; view.place.board({ red: s.red.total, blue: s.blue.total, clock: '★', title: 'Nebula Academy', note: 'Tip the HIVE' }); }
    sound.follow(b.robots[0]!, Math.hypot(me.vx, me.vz), !driving);
    if (!driving) return;
    const kind = hands.kind(), names = namesFor(kind, jobs);
    const far = todo === 'launch' && Math.hypot(me.x - spot.x, me.z - spot.z) > 0.5;
    const text = (far ? 'Drive into the green ring' : me.holding && pad.right_trigger > 0.2 ? words.holds[todo as 'side'] ?? words.next[todo] : words.next[todo]).replace('{launch}', names.launch).replace('{turn}', names.turn);
    if (next.textContent !== text) next.textContent = text;
    pips.forEach((pip, i) => pip.classList.toggle('is-on', i < me.held.length));
    place();
    if (kind !== howKind) {
      howKind = kind;
      mount(how, ...controlRows(kind, jobs).slice(0, 3).map(([key, what]) => el('div', {}, el('dt', { text: key }), el('dd', { text: what }))));
      element.classList.toggle('is-touch', kind === 'touch');
    }
    if (sayUntil && at > sayUntil) { say.classList.remove('is-on'); sayUntil = 0; }
  }
  function go(to: typeof mode): void {
    mode = to;
    cancelAnimationFrame(raf);
    element.classList.toggle('is-watching', to !== 'drive');
    holding.hidden = to !== 'drive';
    say.classList.remove('is-on');
    sound.mute(to !== 'drive' || arenaSaved().muted);
    if (to === 'rest') return;
    begin(to === 'demo' ? 'full' : 'free');
    view.camera(to === 'demo' ? 'film' : 'chase');
    last = performance.now();
    raf = requestAnimationFrame(frame);
  }
  const wake = () => { if (mode === 'drive') sound.wake(); };
  addEventListener('pointerdown', wake);
  addEventListener('keydown', wake);

  return {
    element,
    demo: () => go('demo'),
    drive(f) { tipped = f; go('drive'); },
    rest() { tipped = null; go('rest'); },
    destroy() {
      cancelAnimationFrame(raf);
      removeEventListener('pointerdown', wake);
      removeEventListener('keydown', wake);
      hands.destroy(); sound.destroy(); view.destroy(); game.free();
    },
  };
}
