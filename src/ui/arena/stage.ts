import words from '../../../content/arena/arena.json';
import season from '../../../content/season/biobuzz.json';
import { arenaKeys, arenaSaved, LEFT_KEYS, RIGHT_KEYS, saveArena, tankKeys, type Ghost } from '../../progress/arenaStore';
import type { FriendlyError } from '../../runtime/errorTranslator';
import type { Make } from '../../sim/arena/builds';
import { createGame, type Game, type Moment, type Tape } from '../../sim/arena/game';
import { Recorder, RECORD_S } from '../../sim/arena/record';
import { flowerFor, hasTwo, isBattle, isDrill, isMatch, isTimed, launchSpot, whatNext, type Phase, type Picks, type RoundId } from '../../sim/arena/rounds';
import { Watcher } from '../../sim/arena/stats';
import { loadPhysics, type ArenaEvent, type Setup } from '../../sim/arena/world';
import { emptyGamepad, type GamepadState, type SimOptions } from '../../sim/simulation';
import { BATTLE } from '../../sim/arena/battle';
import { el } from '../dom';
import { lowerLevel, saved as quality } from '../three/capable';
import { battleSays } from './battleCard';
import { controlRows, halfRows, namesFor } from './controls';
import { createHands } from './hands';
import { createHud, type Half } from './hud';
import { createLook } from './look';
import { noCounts, ruleWords, secs, type Counts } from './menu';
import { jobsOf } from './reads';
import { createSound } from './sound';
import { CAMERAS, createView, type CameraName } from './view';

/* The field, the robots, the sound and the display. Every section of the arena shares this one stage, so moving
   between them loads nothing twice. The page tells it what to play, and it says when that is over. */

/** `show` is a match nobody plays, behind the menus. `garage` is a close look at one robot. */
export type Mode = 'show' | 'garage' | 'play' | 'arcade' | 'practice' | 'lab';
export interface Plan {
  mode: Mode; id: RoundId; picks: Picks; change?: Setup; seed?: number;
  /** The Java for each part, for you and for player 2. */
  drive: string; auto?: string; drive2?: string; auto2?: string;
  /** Hold a ball until it will go in, and slide along walls. */
  help: boolean; slide: boolean;
  /** The same for player 2 at this computer, who picks their own driving. */
  help2?: { careful: boolean; slide: boolean };
  lesson?: NonNullable<SimOptions['lesson']> & { count: boolean };
  /** Nobody touches the controls: a lesson's program drives by itself. */
  hands?: false;
  camera?: CameraName;
  says?: string;
  ghost?: Ghost | null;
  /** Keep what you drive, to turn it into an auto. */
  record?: true;
  /** The other player is in another browser. */
  net?: NetPlay;
}
/** What an online match needs from src/net, which is only loaded for one. */
export interface NetPlay {
  /** This browser shows a match that the other one runs. */
  mirror: ((rapier: Parameters<typeof createGame>[0], on: Parameters<typeof createGame>[1]) => Game) | null;
  /** The friend's controls for the next tick, then what to do after it. */
  pad(g: Game): GamepadState;
  after(g: Game): void;
  /** Every picture. It says why the match stands still, or null. */
  frame(g: Game, at: number): string | null;
  quality(): 'good' | 'ok' | 'poor';
  react(which: number): boolean;
  /** This page is hidden, or shown again. */
  hide(yes: boolean): void;
  help2: { careful: boolean; slide: boolean };
}
export const CAMERA_NAMES: Record<CameraName, string> = { driver: 'Driver station', chase: 'Behind the robot', eye: 'On the robot', top: 'From above', wide: 'Wide view', free: 'Free', film: 'Moving', garage: 'Garage', show: 'Field' };
export const clock = (s: number): string => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

export interface Stage {
  element: HTMLElement;
  readonly game: Game;
  readonly plan: Plan;
  begin(plan: Plan): string | null;
  /** Shows a saved match. */
  watch(tape: Tape): void;
  readonly watching: Tape | null;
  paused: boolean;
  /** Part of full speed. */
  pace: number;
  /** Moves on by this many fiftieths of a second, with everything else stopped. */
  step(ticks: number): void;
  stepping: boolean;
  /** Puts this Java on the robot now. */
  run(source: string, lesson?: boolean): FriendlyError | null;
  replay(moments: readonly Moment[], film: boolean, pace?: number): boolean;
  readonly replaying: boolean;
  stopReplay(): void;
  camera(name?: CameraName): void;
  readonly stats: Watcher;
  readonly counts: Counts;
  /** Where your robot went, for a ghost. */
  readonly track: number[];
  /** Some of this round ran slower than real time, so it cannot be a best. */
  readonly slowed: boolean;
  /** Reads the settings again: sound, keys, shaking. */
  settings(): void;
  /** Where the picture may go: part of the width that a panel on the right takes. */
  room(right: string): void;
  sound: ReturnType<typeof createSound>;
  hud: ReturnType<typeof createHud>;
  hands: ReturnType<typeof createHands>;
  focus(): void;
  ready(): Promise<void>;
  destroy(): void;
}

const GHOST_S = 0.1;
/** The wide view had another name once, and browsers may still have that saved. */
const cameraSaved = (): CameraName => { const { view } = arenaSaved(); return CAMERAS.find((c) => c === view) ?? 'driver'; };
/** A computer that will struggle starts with the lighter picture. Settings can change that. */
const isLight = () => { const { picture } = arenaSaved(), nav = navigator as Navigator & { deviceMemory?: number }; return picture === 'light' || (picture === 'auto' && ((nav.deviceMemory ?? 8) <= 4 || (nav.hardwareConcurrency || 8) <= 4)); };

export async function createStage(on: {
  over(): void;
  pause(): void;
  recorded(plan: string[]): void;
  broke(e: FriendlyError | null): void;
  /** The cursor is in the code, so the robot waits. */
  editing(): boolean;
  /** For the look back: the words on a line of the running program. */
  line(n: number, auto: boolean): string;
  showLine(n: number, auto: boolean): void;
  replayed(): void;
  frame?(): void;
}): Promise<Stage> {
  const host = el('div', { class: 'arena-stage', tabindex: '-1', role: 'group', 'aria-label': 'The field. Drive with the keyboard, a controller or touch.' });
  const hud = createHud({ camera: () => turnCamera(), pause: () => on.pause(), send: () => { sendNectar(); focus(); }, react: (n) => { react(n); focus(); } });
  const element = el('div', { class: 'arena-main' }, host, hud.element);
  const sound = createSound(arenaSaved().muted, arenaSaved().volume);
  let plan: Plan = { mode: 'show', id: 'show', picks: { make: 'round', make2: 'quick', level: 'hard' }, drive: '', help: false, slide: true };
  let paused = false, pace = 1, stepping = false, steps = 0, gone = false, watching: Tape | null = null;
  let stats = new Watcher(), recorder: Recorder | null = null, counts = noCounts(), track: number[] = [], slowed = false;

  const light = isLight();
  if (light) { lowerLevel(); quality.scale = Math.min(quality.scale, 0.8); }
  const [rapier, view] = await Promise.all([loadPhysics(), createView(host, () => game.arena, () => hud.say('This computer is slow at 3D, so the picture is at its lowest detail.', 6000), light)]);
  const events: Parameters<typeof createGame>[1] = {
    event: happened, phase: changed, broke: on.broke, tick: watch,
    over() { if (plan.mode === 'show') { restart = performance.now() + 5000; return; } if (plan.id === 'full') sound.play('row'); on.over(); },
    count(n) { if (plan.mode === 'show') return; if (n > 0) { hud.shout(String(n)); sound.play('count'); } else { hud.shout('Go'); sound.play('go'); } },
  };
  const local = createGame(rapier, events);
  /** The match on the screen: this browser's own, or a mirror of one that a friend's browser runs. */
  let game: Game = local;
  let restart = 0;

  const live = () => plan.mode !== 'show' && plan.mode !== 'garage';
  /** Two people at this computer. */
  const two = () => !plan.net && (hasTwo(plan.id) || !!plan.picks.two);
  /** One robot on each side, with a person driving at least one. */
  const duel = () => { const { robots } = game.arena; return live() && !watching && isMatch(plan.id) && robots.length === 2 && robots[0]!.who !== robots[1]!.who; };
  /** The people at this computer, by the robot each one drives. */
  const people = (): readonly Half[] => (two() ? [0, 1] : [0]);
  const listening = () => live() && !paused && !on.editing() && !look.open && plan.hands !== false && !watching;
  const padCount = () => (typeof navigator.getGamepads === 'function' ? [...navigator.getGamepads()].filter((p) => p?.connected && p.buttons.length > 9).length : 0);
  let jobs = jobsOf('');
  // With two people, the first controller is player 2's when there is only one, so player 1 keeps the keyboard.
  const hands = createHands({ listening, keys: () => (two() ? LEFT_KEYS : jobs.tank ? tankKeys() : arenaKeys()), pad: () => (two() && padCount() < 2 ? 9 : 0) });
  const hands2 = createHands({ listening: () => listening() && two(), keys: () => RIGHT_KEYS, pad: () => (padCount() < 2 ? 0 : 1) });
  const look = createLook({
    line: on.line, showLine: on.showLine, canvas: () => view.canvas,
    camera: (name) => view.camera(name), cut: () => view.cut(),
    size: (px) => { host.style.bottom = `${px}px`; },
    closed() { host.style.bottom = ''; element.classList.remove('is-looking'); setCamera(); on.replayed(); },
  });
  element.append(hands.touch, look.element);
  const focus = () => host.focus({ preventScroll: true });

  /* ---------------------------------------------------------------- what happens */
  const chatty = () => plan.mode === 'practice' || plan.mode === 'lab' || plan.mode === 'arcade';
  function happened(e: ArenaEvent): void {
    view.happened(e);
    if (plan.mode === 'show') return;
    const r = game.arena.robots[e.by ?? 0], at = e.at ?? r ?? game.arena.me;
    sound.happened(e, view.hear(at.x, at.z).far);
    if (plan.mode === 'garage') return;
    const mine = e.by === 0;
    if (mine && e.kind === 'launch') counts.launched++;
    if (mine && e.kind === 'in') counts.went++;
    if (mine && e.kind === 'miss' && e.why) counts.misses[e.why] = (counts.misses[e.why] ?? 0) + 1;
    const half: Half | null = mine ? 0 : e.by === 1 && two() ? 1 : null, feel = half === null ? null : half ? hands2 : hands;
    if (feel) {
      if (e.kind === 'launch') feel.rumble(0.5, 90); else if (e.kind === 'pickup') feel.rumble(0.18, 60); else if (e.kind === 'tip') feel.rumble(1, 420);
      else if (e.kind === 'in' || e.kind === 'flower') feel.rumble(0.35, 110); else if (e.kind === 'bump' && e.into !== 'robot') feel.rumble(Math.min(1, 0.3 + (e.force ?? 0)), 130);
    }
    // Both robots in a hit feel it.
    if (e.kind === 'bump' && e.into === 'robot') for (const n of people()) if (n === e.by || n === e.other) (n ? hands2 : hands).rumble(Math.min(1, 0.55 + (e.force ?? 0)), 220);
    if (e.kind === 'fell') { hud.say(half !== null ? 'Your robot fell over. Somebody is standing it up.' : 'A robot fell over', 2600, 'bad', half ?? undefined); return; }
    if (e.kind === 'jam' && half !== null) { hud.say('Two balls are stuck in the pick-up for a moment', 1500, 'bad', half); return; }
    if (!chatty() || half === null) return;
    if (e.kind === 'tip') hud.say(`TIP. ${game.arena.battle ? BATTLE.tip * (game.arena.battle.double ? 2 : 1) : season.points.driver.hiveTip} points`, 1800, 'good', half);
    else if (e.kind === 'in') hud.say('In the HIVE', 900, 'good', half);
    else if (e.kind === 'miss' && e.why) hud.say(`${words.misses[e.why]}. ${words.missFix[e.why]}`, 2300, 'bad', half);
    else if (e.kind === 'flower') hud.say(game.arena.balls[e.ball!]!.kind === 'pollen' ? 'POLLEN is in the FLOWER' : 'NECTAR is in the FLOWER', 1500, 'good', half);
  }
  function changed(p: Phase): void {
    if (plan.mode === 'show') return;
    if (p === 'gap') { sound.play('stop'); hud.shout('Pick up your controllers', 1800); }
    if (p === 'driver') { sound.play('go'); hud.shout('Drive', 900); lastCount = 99; }
  }
  function watch(): void {
    plan.net?.after(game);
    stats.after(game.arena, game.round.phase, padNow.right_trigger > 0.2, 0.02);
    if (recorder) { recorder.watch(game.arena); if (game.arena.timeS >= RECORD_S) finishRecording(); }
  }
  function finishRecording(): void { if (!recorder) return; const lines = recorder.plan(); recorder = null; queueMicrotask(() => on.recorded(lines)); }

  function react(which: number): void { if (plan.net?.react(which)) hud.reaction(which, true); }

  let askedAt = -9999;
  /** Asks the person beside the field for a NECTAR. The second press sends one that is still locked. */
  function sendNectar(): void {
    const { arena, round } = game, { referee } = arena;
    if (referee.rules !== 'official' || !listening() || round.over || round.phase !== 'driver') return;
    const now = performance.now(), got = game.send(arena.me.who, now - askedAt < 4000);
    askedAt = got === 'locked' || got === 'blocked' ? now : -9999;
    if (got === 'none') { hud.say(words.official.none, 1500, '', 0); return; }
    hud.say(words.official[got], got === 'sent' ? 1800 : 4000, got === 'sent' ? 'good' : 'bad', 0);
  }
  /** Shows what the referee called since the last look. */
  function hearCalls(): void {
    const { calls, soft } = game.arena.referee, us = game.arena.me.who;
    for (; heard < calls.length; heard++) {
      const c = calls[heard]!, points = soft ? 0 : c.level === 'minor' ? season.fouls.minor : c.level === 'major' ? season.fouls.major : 0, side = c.who === 'red' ? 'Red' : 'Blue', other = c.who === 'red' ? 'Blue' : 'Red';
      const by = two() && (c.by === 0 || c.by === 1) ? `Player ${c.by + 1}` : c.by === 0 ? 'You' : c.by < 0 ? `${side}’s human player` : plan.net ? 'Your friend' : c.who === us ? 'Your partner' : `A ${side.toLowerCase()} robot`;
      hud.call(c.who, `${by}: ${{ warning: 'warning', card: 'yellow card', minor: 'minor foul', major: 'major foul' }[c.level]}`, `${ruleWords(c.rule).name}. Rule ${c.rule}.`, points ? `${other} +${points}` : '', c.by === 1 || (c.by !== 0 && c.who !== us) ? 1 : 0);
      sound.play('foul');
      view.foul(c.who);
    }
  }
  function fight(): void {
    const { battle } = game.arena;
    if (!battle) { fought = 0; return; }
    for (; fought < battle.all.length; fought++) {
      const e = battle.all[fought]!;
      view.fought(e);
      for (const n of people()) {
        const us = game.arena.robots[n]!.who, said = battleSays(e, two(), us, plan.net ? 'Your friend' : us === 'red' ? 'Blue' : 'Red');
        if (!said) continue;
        hud.say(said.text, e.kind === 'power' ? 2600 : 2000, said.tone, n);
        if (said.shout) hud.shout(said.shout);
      }
      sound.play(e.kind === 'power' || e.kind === 'took' ? e.kind : e.kind === 'stun' ? 'smash' : e.kind === 'last' ? 'open' : 'crash');
      if (e.kind === 'hit' || e.kind === 'stun') { const [strong, ms] = e.kind === 'stun' ? [1, 380] as const : [0.75, 240] as const; hands.rumble(strong, ms); if (two()) hands2.rumble(strong, ms); }
    }
  }

  /* ---------------------------------------------------------------- beginning */
  let heard = 0, fought = 0, passed = 0, lastCount = 99, flowersWere = false, cones = 0, howKind = '', lines = '';
  /** The box of controls of each person: whether they have used them, and when it goes away. */
  const how = [0, 1].map(() => ({ moved: false, until: Infinity }));
  /** Since when each person has held Launch somewhere it cannot score from. */
  const stuck = [0, 0];
  function fresh(): void {
    heard = fought = passed = cones = 0; lastCount = 99; flowersWere = false; howKind = ''; for (const h of how) { h.moved = false; h.until = Infinity; } stuck.fill(0); lines = ''; askedAt = -9999; looked = 0; aimUntil.fill(0);
    stats = new Watcher(); counts = noCounts(); track = []; slowed = false; restart = 0; steps = 0;
    hud.clear(); look.stop();
    const { mode, id } = plan, official = game.arena.referee.rules === 'official';
    element.dataset.mode = mode;
    hud.dress({ sides: !isDrill(id) || id === 'endgame', score: live() && (isMatch(id) || isDrill(id) || id === 'rush' || id === 'free' || !!recorder), foot: live() && !plan.lesson, send: official && id !== 'defense' && id !== 'pin' && (!!plan.picks.ask || !isMatch(id)) && !watching && !recorder, two: live() && two(), tools: live() && mode !== 'lab', camera: true });
    const mine = game.arena.me.who === 'red';
    hud.online(plan.net ? { red: mine ? 'You' : 'Friend', blue: mine ? 'Friend' : 'You' } : null);
    hands.arm(official); hands.keysChanged(); hands2.keysChanged();
    element.classList.toggle('is-watching', plan.hands === false || !!watching);
    setCamera(); view.cut();
  }
  function setCamera(): void {
    const name = plan.mode === 'show' ? 'show' : plan.mode === 'garage' ? 'garage' : isBattle(plan.id) ? (two() ? 'chase' : 'chase') : plan.camera ?? cameraSaved();
    view.camera(name, 0); view.camera(name === 'free' && two() ? 'driver' : name, 1);
  }
  function begin(next: Plan): string | null {
    plan = next; watching = null; paused = false; stepping = false;
    recorder = next.record ? new Recorder() : null;
    if (game !== local) game.free();
    game = local;
    if (next.net?.mirror) {
      game = next.net.mirror(rapier, events);
      jobs = jobsOf(next.drive); hands.jobs(jobs);
      fresh(); hud.shout('3'); sound.play('count'); focus();
      return null;
    }
    game.help2(next.net?.help2 ?? (two() ? next.help2 : null) ?? null);
    game.lesson(next.lesson ?? null);
    const wrong = game.run(next.drive || BLANK) ?? (next.auto ? game.setAuto(next.auto) : null) ?? (next.drive2 ? game.setSecond(next.drive2) : null) ?? (next.auto2 ? game.setAuto2(next.auto2) : null);
    game.slide(next.slide); game.careful(next.help);
    jobs = jobsOf(next.drive, !!next.lesson); hands.jobs(jobs);
    game.begin(next.id, next.picks, next.change, next.seed ?? 1 + Math.floor(Math.random() * 1e6));
    game.guard(duel());
    fresh();
    if (game.ready > 0 && live()) { hud.shout('3'); sound.play('count'); }
    if (next.says) hud.say(next.says, 4200);
    if (live()) focus();
    return wrong ? wrong.headline : null;
  }
  function turnCamera(name?: CameraName): void {
    const now = plan.camera ?? cameraSaved(), next = name ?? CAMERAS[(CAMERAS.indexOf(now) + 1) % CAMERAS.length]!;
    delete plan.camera;
    saveArena({ view: next });
    setCamera();
    hud.say(`Camera: ${CAMERA_NAMES[next]}${next === 'free' ? '. Drag to look round, scroll to go closer' : ''}`, 1600);
  }

  /* ---------------------------------------------------------------- every picture */
  let padNow = emptyGamepad(), raf = 0, last = performance.now(), looked = 0;
  /** Until when each person counts as aiming. It outlasts the last ball by a moment, so you see it go in. */
  const aimUntil = [0, 0];
  function frame(at: number): void {
    raf = requestAnimationFrame(frame);
    const ms = Math.max(0, at - last);
    last = at;
    if (restart && at > restart) { begin({ ...plan }); return; }
    const held = plan.net?.frame(game, at) ?? null, mirrored = game !== local;
    const pad = padNow = hands.read(), still = !!held || paused || on.editing() || look.open || (stepping && !steps) || plan.mode === 'garage';
    const pad2 = two() ? hands2.read() : undefined, theirs = plan.net && !mirrored ? () => plan.net!.pad(game) : pad2, speedup = plan.mode === 'garage' ? 1 : pace;
    slowed ||= pace < 1 && !still;
    let now = game.advance(plan.mode === 'garage' ? 0 : still && !mirrored ? 0 : stepping ? 20 : ms * speedup, still ? emptyGamepad() : pad, theirs);
    if (stepping && steps > 0) { steps--; while (steps > 0) { now = game.advance(20, pad, pad2); steps--; } }
    const old = look.frame(ms), { a, b, k } = old ?? now, { arena, round: r } = game, me = arena.me;
    const driving = live() && !old && r.phase === 'driver' && !r.over;
    if (driving && !still && game.ready === 0) { const v = Math.hypot(me.vx, me.vz); counts.metres += (v * Math.min(100, ms * speedup)) / 1000; counts.top = Math.max(counts.top, v); }
    const marks = live() && !old ? r.marks(arena) : null, todo = whatNext(arena), hinting = driving && plan.mode === 'practice';
    const spot = hinting && !marks!.ring && !marks!.gates.length && !marks!.post && r.id === 'first' && r.passed >= 3 ? launchSpot(arena) : null;
    const flower = hinting && r.id === 'plant' ? flowerFor(arena) : null;
    if (isDrill(r.id) && r.running && !r.over && r.clock >= (track.length / 3) * GHOST_S && track.length < 3000) track.push(Math.round(me.x * 1000), Math.round(me.z * 1000), Math.round(me.heading * 1000));
    const path = (n: number) => { const o = arena.robots[n]; if (!o || !driving || !arenaSaved().line || !o.held.length || o.arm > 0.1 || arena.hives[o.who].moving) return null; const aim = arena.aim(o); return aim.goes ? aim.points : null; };
    [pad, pad2].forEach((p, n) => { if ((b.robots[n]?.held ?? 0) > 0 || (!old && (p?.right_trigger ?? 0) > 0.2)) aimUntil[n] = at + 1200; });
    view.show(a, b, k, {
      aim: [path(0), two() ? path(1) : null],
      spot: marks?.ring && (plan.mode === 'practice' || plan.mode === 'lab') ? marks.ring : spot ? { ...spot, on: Math.hypot(me.x - spot.x, me.z - spot.z) < 0.35 } : null,
      gates: marks?.gates ?? [], post: marks?.post ?? (flower && Math.hypot(flower.x - me.x, flower.z - me.z) > 0.95 ? flower : null),
      ghost: ghostNow(), aiming: aimUntil.map((until) => live() && !marks?.gates.length && at < until),
      split: live() && two() && !old, team: duel() || (!!watching && arena.robots.length === 2),
    });
    sound.follow(arena.robots.map((o, n) => ({ robot: b.robots[n]!, speed: old ? 0 : Math.hypot(o.vx, o.vz), ...view.hear(o.x, o.z) })).sort((p, q) => p.far - q.far), still || plan.mode === 'show' || !!old);
    on.frame?.();
    hud.tick(at);
    // Four times a second is often enough to see what the words on the screen cover.
    if (at > looked) { looked = at + 250; const c = hud.covers(); view.clear(c.top, c.bottom); hud.dodge(view.busy()); }
    const total = { red: 0, blue: 0 }, done = live() && !old && r.over && isMatch(r.id);
    if (done) for (const who of ['red', 'blue'] as const) total[who] = arena.battle ? arena.battle[who].points : arena.score()[who].total;
    view.mood({ count: live() && !old && isMatch(r.id) && game.ready > 0, late: live() && isMatch(r.id) && r.phase === 'driver' && !r.over && r.left <= 60, over: done, winner: total.red === total.blue ? null : total.red > total.blue ? 'red' : 'blue' });
    if (!live()) { hud.tags([]); return; }
    if (!old) { fight(); if (arena.referee.rules === 'official') hearCalls(); }

    if (r.passed > passed) { passed = r.passed; sound.play('gate'); hands.rumble(0.3, 80); }
    if (r.cones > cones) { cones = r.cones; hud.say('You touched a cone. 1 second added.', 1500, 'bad'); sound.play('crash'); }
    const timed = isMatch(r.id) || (r.id === 'rush' && r.running) || (isTimed(r.id) && r.running);
    if (timed && !r.over && game.ready === 0 && !old) { const left = Math.ceil(r.left); if (left > 5) lastCount = 99; if (left <= 5 && left < lastCount && left > 0 && r.phase !== 'gap') { lastCount = left; sound.play('last'); } }
    const { referee } = arena, official = referee.rules === 'official';
    if (r.id === 'full' && referee.flowersOpen !== flowersWere) { flowersWere = referee.flowersOpen; if (flowersWere) { sound.play('open'); hud.shout('1:00', 1200); hud.say(words.official.open, 3500, 'good'); } }
    for (const n of people()) {
      const pin = still || !driving ? null : referee.pinLeft(n), hold = (n ? pad2 : pad)?.[n ? 'right_trigger' : jobs.launch], o = arena.robots[n]!;
      if (pin !== null) hud.say(`Back away. PIN foul in ${Math.ceil(pin)}`, 300, 'bad', n);
      // Aim help keeps a ball that cannot go in, so it says why and which way to drive.
      const why = driving && !still && duel() && Number(hold) > 0.2 && o.held.length && !arena.hives[o.who].moving && game.aimHelp(n) ? arena.cannot(o) : null;
      if (!why) { stuck[n] = 0; hud.stop(n, null); continue; }
      stuck[n] ||= at;
      // Turning takes a moment, and only the wrong side is certain at once.
      if (why === 'side' || at - stuck[n]! > 500) { const spot = launchSpot(arena, n), to = why === 'turn' ? { x: spot.x, z: 0 } : spot; hud.stop(n, words.cannot[why], view.way(n, to.x, to.z)); }
    }

    /* The score bar. */
    const s = arena.score(), p = r.progress(), fouls = (who: 'red' | 'blue') => referee.calls.filter((c) => c.who === who && (c.level === 'minor' || c.level === 'major')).length;
    const of = (who: 'red' | 'blue') => ({ total: arena.battle ? arena.battle[who].points : r.id === 'auto' ? arena.autoNow()[who].total : s[who].total, tips: s[who].tips + s[who].auto.tips, fouls: fouls(who) });
    const time = recorder ? clock(Math.ceil(Math.max(0, RECORD_S - arena.timeS))) : timed ? clock(Math.ceil(r.left)) : isTimed(r.id) ? '1:00' : isDrill(r.id) ? secs(r.clock) : clock(Math.floor(arena.timeS));
    const part = watching ? 'Saved match' : recorder ? 'Recording' : r.over ? 'Final' : isBattle(r.id) ? (arena.battle!.double ? 'Double points' : 'Arcade') : r.phase === 'auto' ? 'Auto' : r.phase === 'gap' ? 'Change-over' : p.of ? `${p.done} of ${p.of}` : r.id === 'full' ? (referee.flowersOpen ? 'FLOWERS open' : 'Driving') : isMatch(r.id) ? 'Driving' : 'Practice';
    const facts = { red: of('red'), blue: of('blue'), time, part };
    hud.facts({ ...facts, late: timed && r.phase === 'driver' && r.left <= 20 && !r.over, held: me.held.length, held2: two() ? arena.robots[1]!.held.length : null, nectar: official && r.phase === 'driver' && r.id !== 'defense' && r.id !== 'pin' ? { left: referee.stock(me.who), open: referee.unlocked(me.who) } : null });
    view.board({ red: facts.red.total, blue: facts.blue.total, clock: time, title: part, note: '' });
    const sides = duel();
    hud.tags(old ? [] : people().flatMap((half) => arena.robots.map((o, n) => ({ text: n === 0 ? (two() ? 'P1' : 'You') : plan.net ? 'Friend' : two() && n === 1 ? 'P2' : o.who === me.who && isMatch(r.id) ? 'Partner' : '', mine: n === half, at: tagAt(n, half), ...(sides ? { who: o.who } : {}) }))));
    if (plan.net) hud.link(plan.net.quality());
    hud.hint(plan.net ? held ?? '' : hinting || (plan.mode === 'practice' && r.id === 'first') ? hintNow(todo) : '');

    /* What the program says, in the Code Lab. */
    if (plan.mode === 'lab') { const all = game.telemetry(), text = all.map((l) => l.key + l.value).join('|'); if (text !== lines) { lines = text; hud.screen(all); } }
    /* The controls stay until they have been used for a moment. With two people, each has their own. */
    const kind = hands.kind(), kinds = `${kind} ${two() ? hands2.kind() : ''}`;
    if (kinds !== howKind) {
      howKind = kinds;
      element.classList.toggle('is-touch', kind === 'touch');
      hud.sendKey(kind === 'touch' ? '' : namesFor(kind, jobs).send);
      if (plan.hands !== false && !watching) for (const n of people()) {
        if (two()) hud.keys(halfRows(n, (n ? hands2 : hands).kind()), n, { text: `Player ${n + 1}`, who: arena.robots[n]!.who });
        else hud.keys([...controlRows(kind, jobs, false, official).map(([key, what]) => [key, what] as const), ...(kind === 'keys' ? [['H', 'Show or hide'] as const] : [])]);
        how[n]!.moved = false; how[n]!.until = Infinity;
      }
    }
    for (const n of people()) {
      const h = how[n]!;
      if (!h.moved && !still && (n ? hands2 : hands).busy() && r.phase === 'driver' && game.ready === 0) { h.moved = true; h.until = at + (two() ? 1500 : 4000); }
      if (at > h.until) { hud.showKeys(false, n); h.until = Infinity; }
    }
  }
  /** No name over a robot that fills the picture. */
  function tagAt(n: number, half: Half): { x: number; y: number } | null { const p = view.above(n, half); return p && p.far > 1.75 ? p : null; }
  function ghostNow(): { make: Make; x: number; z: number; heading: number } | null {
    const g = plan.ghost?.at, r = game.round;
    if (!g || g.length < 6 || r.over || look.open || !live()) return null;
    const n = Math.min(g.length / 3 - 1, r.clock / GHOST_S), i = Math.max(0, Math.floor(n)) * 3, j = Math.min(g.length - 3, i + 3), f = n - Math.floor(n), d = (g[j + 2]! - g[i + 2]!) / 1000;
    return { make: plan.ghost!.make as Make, x: (g[i]! + (g[j]! - g[i]!) * f) / 1000, z: (g[i + 1]! + (g[j + 1]! - g[i + 1]!) * f) / 1000, heading: g[i + 2]! / 1000 + Math.atan2(Math.sin(d), Math.cos(d)) * f };
  }
  /** The next thing to do. Only Practice says it. */
  function hintNow(todo: ReturnType<typeof whatNext>): string {
    const { round: r, arena } = game, me = arena.me, kind = hands.kind(), names = namesFor(kind, jobs);
    const fill = (t: string) => t.replace('{launch}', names.launch).replace('{drive}', names.drive).replace('{turn}', names.turn).replace('{slow}', names.slow).replace('{arm}', names.arm).replace('{let}', names.let).replace('{send}', names.send);
    if (r.id === 'free' || recorder) return '';
    if (r.id === 'first') return fill(r.waiting && !r.over ? words.letGo[kind === 'keys' ? 'keys' : 'sticks'] : words.steps[r.passed] ?? '');
    const official = arena.referee.rules === 'official', next = words.next as Record<string, string>, drill = words.drills.find((d) => d.id === r.id);
    if (r.id === 'pin') return next[r.pinStep]!;
    if (r.id === 'send') return fill(next[arena.referee.sent.red && me.held.length >= 4 ? 'full' : me.held.length < 4 && arena.referee.unlocked(me.who) && !arena.referee.sent.red ? 'send' : arena.referee.sent.red ? 'parcel' : todo]!);
    if (r.id === 'plant' || (r.id === 'endgame' && official && ['nectar', 'toFlower', 'lift', 'forward', 'drop', 'send'].includes(todo))) return fill(next[todo === 'collect' ? 'nectar' : todo]!);
    // Out of balls, or on the wrong side: that comes before what the drill is about.
    if (['cycle', 'spots', 'moving', 'defense', 'twice'].includes(r.id) && (todo === 'side' || todo === 'collect')) return fill(next[todo]!);
    // These two begin with balls in the robot. Empty, or on the far side, there is something else to do first.
    if (['tip', 'shots'].includes(r.id) && (todo === 'collect' || (todo === 'side' && me.z * arena.hives[me.who].way < 0))) return fill(next[todo]!);
    return fill(drill?.next ?? '');
  }

  const key = (e: KeyboardEvent) => {
    sound.wake();
    const at = e.target as HTMLElement;
    if (e.metaKey || e.ctrlKey || e.altKey || !live() || at.closest?.('dialog, .cm-editor, input:not([type=range]), textarea, select')) return;
    if (look.open) {
      if (e.key === 'Escape') { e.preventDefault(); look.stop(); }
      else if (['ArrowLeft', 'ArrowRight', ' '].includes(e.key) && !at.closest?.('input, button')) { e.preventDefault(); if (e.key === ' ') look.toggle(); else look.step(e.key === 'ArrowLeft' ? -0.1 : 0.1); }
      return;
    }
    if (e.key === 'Escape') { if (plan.mode !== 'lab') { e.preventDefault(); on.pause(); } return; }
    if (e.repeat || paused) return;
    const k = e.key.toLowerCase(), used = Object.values(arenaKeys()).some((all) => all.includes(k));
    if (used) return;
    if (plan.net && '5678'.includes(k)) react(Number(k) - 5); else if (k === 'n') sendNectar(); else if (k === 'h') { for (const h of how) { h.moved = true; h.until = Infinity; } hud.showKeys(!hud.keysOn); } else if (k === 'c') turnCamera(); else if (k === 'm') { saveArena({ muted: !arenaSaved().muted }); sound.mute(arenaSaved().muted); hud.say(arenaSaved().muted ? 'Sound is off' : 'Sound is on', 1200); }
  };
  const down = () => sound.wake(), hide = () => { if (plan.net) { plan.net.hide(document.hidden); return; } if (document.hidden && live() && plan.mode !== 'lab' && !paused && !look.open && !game.round.over) on.pause(); };
  addEventListener('keydown', key); addEventListener('pointerdown', down); document.addEventListener('visibilitychange', hide);
  hands.onMenu(() => { if (live()) on.pause(); }); hands.onCamera(() => { if (live() && !paused) turnCamera(); }); hands.onSend(sendNectar);
  const wants = () => { const s = arenaSaved(); view.calm(s.calm); view.taste({ high: s.camHigh, far: s.camFar }); hud.size(s.bar); looked = 0; };
  wants();

  return {
    element, sound, hud, hands, begin, focus,
    get game() { return game; }, get plan() { return plan; }, get watching() { return watching; },
    get stats() { return stats; }, get counts() { return counts; }, get track() { return track; }, get slowed() { return slowed; },
    get paused() { return paused; }, set paused(yes) { paused = yes; if (!yes) { hands.keysChanged(); howKind = ''; focus(); } },
    get pace() { return pace; }, set pace(p) { pace = p; },
    get stepping() { return stepping; }, set stepping(yes) { stepping = yes; steps = 0; },
    step(n) { stepping = true; steps += n; },
    watch(tape) {
      if (game !== local) game.free();
      game = local;
      watching = tape; recorder = null; paused = stepping = false;
      plan = { mode: 'play', id: tape.id, picks: tape.picks, drive: tape.code, help: tape.help, slide: tape.slide, hands: false };
      game.lesson(null); game.play(tape); jobs = jobsOf(tape.code); fresh();
      hud.say('A saved match. Press Pause to stop it.', 4000); focus();
    },
    run(source, lesson = false) { const wrong = game.run(source); if (!wrong) { plan.drive = source; jobs = jobsOf(source, lesson); hands.jobs(jobs); hands.keysChanged(); howKind = ''; } return wrong; },
    replay(list, film, speed) { if (list.length < 25) { hud.say('Drive a little first. Then you can look back.', 2200); return false; } element.classList.add('is-looking'); look.start(list, film, speed); return true; },
    get replaying() { return look.open; }, stopReplay: () => look.stop(),
    camera: turnCamera,
    settings() { sound.mute(arenaSaved().muted); sound.volume(arenaSaved().volume); wants(); hands.keysChanged(); howKind = ''; if (live()) setCamera(); },
    room(right) { element.style.marginRight = right; },
    async ready() { if (gone) return; last = performance.now(); raf = requestAnimationFrame(frame); await view.ready(); },
    destroy() {
      gone = true; cancelAnimationFrame(raf);
      removeEventListener('keydown', key); removeEventListener('pointerdown', down); document.removeEventListener('visibilitychange', hide);
      look.stop(); hands.destroy(); hands2.destroy(); sound.destroy(); view.destroy(); if (game !== local) game.free(); local.free();
    },
  };
}
/** A program that does nothing, for a robot nobody drives. */
const BLANK = '@TeleOp(name = "Wait")\npublic class Wait extends LinearOpMode {\n    @Override\n    public void runOpMode() {\n        waitForStart();\n    }\n}\n';
