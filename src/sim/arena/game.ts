import { translateDiagnostic, translateLimit, translateThrow, type FriendlyError } from '../../runtime/errorTranslator';
import { startDriving, startTeleOp } from '../../runtime/java/interpreter';
import { emptyGamepad, Simulation, TICK_MS, type GamepadState, type SimOptions } from '../simulation';
import { Story, type Item } from './story';
import { hasTwo, isMatch, isRound, readPicks, Round, setupFor, type Phase, type Picks, type RoundId } from './rounds';
import { atRest, type Sent } from './rules';
import type { Alliance } from '../biobuzz';
import { Arena, type ArenaEvent, type Setup, type Shown } from './world';

/* One arena with the player's own Java driving it. The world keeps its own clock, so when the program
   ends, breaks or is changed, balls keep rolling and the robot stays where it is.

   It runs with no browser. The same seed, settings and controls give the same match, so a match is kept as a
   Tape of only those, and playing the tape again makes the match again. */

export type Session = { step(): boolean; finish(): { thrown: Parameters<typeof translateThrow>[0] | null; stopReason: string; stopLine: number; waitMs?: number } };
type Rapier = ConstructorParameters<typeof Arena>[0];

/** The motors the "why did it do that" view shows, in the order it shows them. */
export const PARTS = ['frontLeft', 'frontRight', 'backLeft', 'backRight', 'leftDrive', 'rightDrive', 'intake', 'flywheelPollen', 'pollenServo', 'armMotor'] as const;
type Part = (typeof PARTS)[number];
/** One fiftieth of a second, kept so it can be looked at again. */
export interface Moment { shown: Shown; pad: GamepadState; power: Partial<Record<Part, number>>; line: Partial<Record<Part, number>>; telemetry: { key: string; value: string }[]; /** The autonomous program was running. */ auto: boolean }
/** What the controls were, written down only when they changed: the tick, then each control that was not at rest. */
type PadNote = [tick: number, pad: Partial<GamepadState>];
/** Something other than the sticks that changed the match. */
type Deed = { at: number } & ({ run: string } | { send: Alliance; anyway: boolean } | { careful: boolean });
/** Everything needed to play a match again. It holds no name and nothing about the person. */
export interface Tape {
  nebula: 'match'; version: 1; id: RoundId; seed: number; picks: Picks; change?: Setup; help: boolean; slide: boolean;
  code: string; auto: string; second: string; /** The second player's autonomous program. */ auto2?: string;
  /** The second player's own help, and whether aim help held back throws that could not go in. */ help2?: { careful: boolean; slide: boolean }; guard?: true;
  /** The second robot stops when its program ends. Older recordings were made when it rolled on. */ rests?: true;
  pads: PadNote[]; pads2: PadNote[]; deeds: Deed[]; ticks: number; result: { red: number; blue: number } | null;
}
/** How far back you can look, seconds. */
export const LOOK_BACK_S = 12;

export interface Game {
  readonly arena: Arena;
  readonly round: Round;
  /** Seconds left of "get ready", or 0. */
  readonly ready: number;
  /** The last few seconds, oldest first. */
  readonly past: readonly Moment[];
  /** The latest TIP of the red HIVE, with a few seconds round it. */
  readonly tip: readonly Moment[];
  /** What the program last put on the driver's screen. */
  telemetry(): { key: string; value: string }[];
  /** `seed` picks every small chance. The same one plays out the same way. */
  begin(id: RoundId, picks: Picks, change?: Setup, seed?: number): void;
  /** This round so far, to save. */
  tape(): Tape;
  /** Plays a saved match again. The controls do nothing until it ends. */
  play(tape: Tape): void;
  readonly playing: boolean;
  /** Every point so far, and when it came. */
  readonly items: Item[];
  /** The person beside the field sends in one NECTAR. */
  send(who: Alliance, anyway?: boolean): Sent;
  /** Help that lets a robot slide along a wall. */
  slide(on: boolean): void;
  /** The player's robot runs a lesson's program now, geared down to the lesson's speed. `count` gives it a count-in. */
  lesson(opts: (NonNullable<SimOptions['lesson']> & { count: boolean }) | null): void;
  /** Starts this Java on the robot, where it stands. A program that cannot start leaves the old one running. */
  run(source: string): FriendlyError | null;
  /** Ends the player's program. The robot rolls to a stop. */
  stop(): void;
  /** The line of the program that is running now, or 0. */
  readonly line: number;
  /** The program for the first 30 seconds of a full match. */
  setAuto(source: string): FriendlyError | null;
  /** The second player's robot runs this. */
  setSecond(source: string): FriendlyError | null;
  /** The second player's program for the first 30 seconds. */
  setAuto2(source: string): FriendlyError | null;
  /** Help holds a ball until it can go in. */
  careful(on: boolean): void;
  /** The second player's own help, when it is not the same as the first player's. */
  help2(help: { careful: boolean; slide: boolean } | null): void;
  /** In a 1v1, a robot whose program has aim help on does not throw a ball that cannot go in. Call it after `begin`. */
  guard(on: boolean): void;
  /** The program on robot n says that its aim help is on. */
  aimHelp(n: number): boolean;
  /** Moves the clock on and says what to draw: a is before now, b is after, and k is how far between. */
  advance(ms: number, pad: GamepadState, pad2?: GamepadState | (() => GamepadState)): { a: Shown; b: Shown; k: number };
  free(): void;
}

const READY_S = 3;
/** As long as a whole lesson. A program that waits longer is stopped, and told why. */
const LONGEST_WAIT_MS = 30_000;
/** After the buzzer the score waits until everything has stopped, but not for ever. Seconds. */
const SETTLE = { least: 1, most: 10 };
/** Longer than any match. A free drive keeps only its last part. */
const KEEP_S = 200;

interface Seat { n: number; source: string; sim: Simulation; session: Session | null }

export function createGame(R: Rapier, on: {
  event(e: ArenaEvent): void;
  count(n: number): void;
  phase(p: Phase): void;
  over(): void;
  broke(e: FriendlyError | null): void;
  /** After every fiftieth of a second, for things that only watch. */
  tick?(): void;
}): Game {
  let arena = new Arena(R, setupFor('free', { make: 'quick', make2: 'quick', level: 'easy' })), round = new Round('free');
  const plant = (n: number) => (n === 0 ? arena : arena.seat(n));
  let lesson: Parameters<Game['lesson']>[0] = null;
  const newSim = (n: number) => new Simulation({ robot: 'club', plant: plant(n), ...(n === 0 && lesson ? { lesson } : {}) });
  const newSeat = (n: number, source = ''): Seat => ({ n, source, sim: newSim(n), session: null });
  let one = newSeat(0), two: Seat | null = null;
  let driver = '', auto = '', second = '', auto2 = '';
  let tape: Tape = blankTape('free', 1, { make: 'quick', make2: 'quick', level: 'easy' }), playing: Tape | null = null, tick = 0, padAt = 0, pad2At = 0, deedAt = 0, playPad: Partial<GamepadState> = {}, playPad2: Partial<GamepadState> = {}, lastPad = '', lastPad2 = '';
  let story = new Story();
  let frames: Shown[] = [arena.show()];
  let past: Moment[] = [], tip: Moment[] = [], tipAt = -1;
  let now = 0, ready = 0, settle = -1;
  let done = false, touched = false, help = false, slideHelp = true, aid2: { careful: boolean; slide: boolean } | null = null, guard = false, rests = true, phase: Phase = 'driver';

  /* Which line last changed each motor. A statement is known to have changed one when the next begins. */
  let power: Moment['power'] = {}, line: Moment['line'] = {}, running = 0;
  function notice(): void {
    for (const p of PARTS) {
      const m = one.sim.motors.get(p), v = p === 'armMotor' && m ? m.targetTicks : m ? m.velocity ?? m.power : one.sim.servos.get(p)?.continuousPower;
      if (v !== undefined && v !== power[p]) { power[p] = v; line[p] = running; }
    }
  }

  function snap(): void {
    const shown = arena.show();
    frames.push(shown);
    notice();
    past.push({ shown, pad: { ...one.sim.gamepad1 }, power: { ...power }, line: { ...line }, telemetry: one.sim.telemetry.map((l) => ({ key: l.key, value: l.value })), auto: phase === 'auto' });
    if (past.length > (KEEP_S * 1000) / TICK_MS) past.shift();
    for (const e of arena.events) { on.event(e); if (e.kind === 'tip' && e.who === arena.me.who) tipAt = shown.t; }
    // A TIP is kept with what led up to it and a moment after.
    if (tipAt >= 0 && shown.t > tipAt + 1.6) { tip = past.filter((m) => m.shown.t > tipAt - 4.4); tipAt = -1; }
    const was = round.over;
    round.after(arena, TICK_MS / 1000, touched);
    if (isMatch(round.id)) story.watch(arena);
    if (round.over && !was) settle = 0;
    on.tick?.();
  }
  /** Opens a program on a robot. Only the first robot's clock moves the world, so only it is noticed. */
  function open(seat: Seat, text: string, periodMs?: number): FriendlyError | null {
    const next = newSim(seat.n), old = { sim: seat.sim, power, line, running };
    // Lines before the start button run while the program opens, so they are noticed on the new robot parts.
    seat.sim = next;
    if (seat.n === 0) { power = {}; line = {}; running = 0; }
    const options = {
      sim: next, maxSimMs: Number.MAX_SAFE_INTEGER, maxSteps: 200_000, maxWaitMs: LONGEST_WAIT_MS, teleOpForMs: Number.MAX_SAFE_INTEGER, ...(periodMs ? { periodMs } : {}),
      ...(seat.n === 0 ? { onTick: snap, onStatement: (n: number) => { notice(); running = n; } } : {}),
    };
    const opened = startTeleOp(text, options) ?? startDriving(text, options);
    if (!('step' in opened)) {
      seat.sim = old.sim;
      if (seat.n === 0) ({ power, line, running } = old);
      const first = opened.diagnostics.find((d) => d.severity === 'error');
      return first ? translateDiagnostic(first, text) : opened.thrown ? translateThrow(opened.thrown, text) : null;
    }
    seat.session = opened as Session;
    seat.source = text;
    return null;
  }
  function close(seat: Seat): FriendlyError | null {
    const r = seat.session?.finish(), { sim } = seat;
    seat.session = null;
    // What stops the motors now is the program ending, and no line of it.
    if (seat.n === 0) { notice(); running = -1; }
    for (const m of sim.motors.values()) { m.power = 0; m.velocity = null; }
    for (const s of sim.servos.values()) s.continuousPower = 0;
    if (!r) return null;
    return r.thrown ? translateThrow(r.thrown, seat.source) : r.stopReason === 'steps' || r.stopReason === 'time' || r.stopReason === 'wait' ? translateLimit(r.stopReason, r.waitMs ?? sim.timeMs, r.stopLine) : null;
  }
  function changed(to: Phase): void {
    phase = to;
    if (to === 'gap') { arena.halted = true; close(one); if (two) close(two); }
    if (to === 'driver') { arena.halted = false; if (!arena.me.mind) open(one, driver); if (two) open(two, second || driver); setCareful(); }
    on.phase(to);
  }
  function setCareful(): void { arena.me.careful = help && phase === 'driver'; arena.me.slide = slideHelp; if (two) { arena.robots[two.n]!.careful = aid2?.careful ?? help; arena.robots[two.n]!.slide = aid2?.slide ?? slideHelp; } }

  /** The drive programs say on the driver's screen whether aim help is on, and X changes it. */
  const aimHelp = (n: number): boolean => [one, two].some((s) => s?.n === n && !!s.session && s.sim.telemetry.some((l) => l.key === 'Aim help' && l.value === 'on'));

  function start(id: RoundId, picks: Picks, change: Setup | undefined, seed: number): void {
    one.session?.finish(); two?.session?.finish();
    arena.free();
    arena = new Arena(R, { ...setupFor(id, { ...picks, seed }), ...change, seed });
    round = new Round(id);
    phase = round.phase;
    tape = { ...blankTape(id, seed, picks), ...(change ? { change } : {}), help, slide: slideHelp, code: driver, auto, second, ...(auto2 ? { auto2 } : {}), ...(aid2 ? { help2: aid2 } : {}), ...(guard ? { guard: true as const } : {}), ...(rests ? { rests: true as const } : {}) };
    story = new Story();
    tick = padAt = pad2At = deedAt = 0; playPad = playPad2 = {}; lastPad = lastPad2 = '';
    one = newSeat(0);
    two = hasTwo(id) || picks.two ? newSeat(1) : null;
    frames = [arena.show()];
    past = []; tip = []; tipAt = -1;
    now = 0; settle = -1; done = false; touched = false;
    ready = isMatch(id) || lesson?.count ? READY_S : 0;
    const text = phase === 'auto' ? auto : driver;
    // A robot the computer drives needs no program.
    if (text && !arena.me.mind) open(one, text);
    if (two) open(two, phase === 'auto' ? auto2 || auto : second || driver);
    setCareful();
  }
  /** What the sticks say this tick: the player's hands, or the tape. */
  function oneTick(live: GamepadState, live2: GamepadState | undefined): void {
    let pad = live, pad2 = live2 ?? emptyGamepad();
    if (playing) {
      while (playing.pads[padAt] && playing.pads[padAt]![0] <= tick) playPad = playing.pads[padAt++]![1];
      while (playing.pads2[pad2At] && playing.pads2[pad2At]![0] <= tick) playPad2 = playing.pads2[pad2At++]![1];
      pad = { ...emptyGamepad(), ...playPad }; pad2 = { ...emptyGamepad(), ...playPad2 };
      while (playing.deeds[deedAt] && playing.deeds[deedAt]!.at <= tick) {
        const d = playing.deeds[deedAt++]!;
        if ('run' in d) { if (!open(one, d.run)) driver = d.run; setCareful(); } else if ('send' in d) arena.referee.send(d.send, d.anyway); else { help = d.careful; setCareful(); }
      }
    }
    pad = tidy(pad); pad2 = tidy(pad2);
    const note = JSON.stringify(used(pad)), note2 = JSON.stringify(used(pad2));
    if (note !== lastPad) { tape.pads.push([tick, used(pad)]); lastPad = note; }
    if (two && note2 !== lastPad2) { tape.pads2.push([tick, used(pad2)]); lastPad2 = note2; }
    // Nobody touches the sticks in the autonomous part.
    if (phase !== 'driver') pad = pad2 = emptyGamepad();
    touched ||= Object.values(pad).some((v) => (typeof v === 'number' ? Math.abs(v) > 0.1 : v));
    tick++;
    if (guard) for (const n of [0, 1]) { const r = arena.robots[n]; if (r) r.guarded = phase === 'driver' && aimHelp(n); }
    Object.assign(one.sim.gamepad1, round.ease(pad));
    if (two?.session) { Object.assign(two.sim.gamepad1, pad2); if (!two.session.step()) close(two); }
    // A program that has ended still has to tell the motors to stop.
    else if (two && rests) two.sim.step();
    if (one.session) {
      if (!one.session.step()) { const why = close(one); if (phase === 'driver' || why) on.broke(why); }
    } else { one.sim.step(); snap(); }
    if (round.phase !== phase) changed(round.phase);
    if (settle < 0) return;
    // A drill ends at once. A match waits until every ball, HIVE and robot has stopped: 10.5 A.
    if (!isMatch(round.id)) { settle = -1; on.over(); return; }
    if (!arena.halted) { close(one); if (two) close(two); arena.halted = true; }
    settle += TICK_MS / 1000;
    if (!done && ((settle >= SETTLE.least && atRest(arena)) || settle >= SETTLE.most)) { done = true; on.over(); }
  }

  return {
    get arena() { return arena; },
    get round() { return round; },
    get ready() { return ready; },
    get past() { return past; },
    get tip() { return tip; },
    telemetry: () => one.sim.telemetry.map((l) => ({ key: l.key, value: l.value })),
    begin(id, picks, change, seed = 1) {
      playing = null; guard = false; rests = true;
      start(id, picks, change, seed);
    },
    get items() { return story.items(arena); },
    get playing() { return playing !== null; },
    tape() { const s = arena.score(); return { ...tape, ticks: tick, result: { red: s.red.total, blue: s.blue.total } }; },
    play(t) {
      driver = t.code; auto = t.auto; second = t.second; help = t.help; slideHelp = t.slide; aid2 = t.help2 ?? null; guard = t.guard === true; rests = t.rests === true;
      playing = t;
      start(t.id, t.picks, t.change, t.seed);
    },
    send(who, anyway = false) { if (playing || ready > 0 || arena.halted) return 'locked'; tape.deeds.push({ at: tick, send: who, anyway }); return arena.referee.send(who, anyway); },
    slide(on) { slideHelp = on; setCareful(); },
    run(text) {
      const wrong = phase === 'driver' ? open(one, text) : check(text);
      if (!wrong) { driver = text; if (tick > 0) tape.deeds.push({ at: tick, run: text }); else tape.code = text; }
      setCareful();
      return wrong;
    },
    stop() { close(one); },
    get line() { return one.session ? running : 0; },
    setAuto(text) {
      const wrong = check(text);
      if (!wrong) auto = text;
      return wrong;
    },
    lesson(opts) { lesson = opts; },
    setSecond(text) { const wrong = check(text); if (!wrong) second = text; return wrong; },
    setAuto2(text) { const wrong = check(text); if (!wrong) auto2 = text; return wrong; },
    careful(on) { help = on; if (tick > 0) tape.deeds.push({ at: tick, careful: on }); else tape.help = on; setCareful(); },
    help2(to) { aid2 = to; setCareful(); },
    guard(on) { guard = on; if (on) tape.guard = true; else delete tape.guard; },
    aimHelp,
    advance(ms, pad, pad2) {
      if (ready > 0) {
        const was = Math.ceil(ready);
        ready = Math.max(0, ready - ms / 1000);
        if (Math.ceil(ready) !== was) on.count(Math.ceil(ready));
        const a = frames[frames.length - 1]!;
        return { a, b: a, k: 1 };
      }
      // A tab that was hidden carries on from where it was instead of racing to catch up.
      now += Math.min(100, ms) / 1000;
      while (arena.timeS < now - 1e-9) {
        if (round.over && !isMatch(round.id)) { now = arena.timeS; break; }
        oneTick(pad, typeof pad2 === 'function' ? pad2() : pad2);
        if (playing && tick >= playing.ticks && !round.over) { playing = null; on.over(); break; }
      }
      let i = frames.findIndex((f) => f.t > now);
      if (i < 0) i = frames.length - 1;
      const b = frames[i]!, a = frames[Math.max(0, i - 1)]!;
      if (i > 1) frames.splice(0, i - 1);
      return { a, b, k: b.t > a.t ? Math.min(1, Math.max(0, (now - a.t) / (b.t - a.t))) : 1 };
    },
    free() { one.session?.finish(); two?.session?.finish(); one.session = null; arena.free(); },
  };
}

/** Sticks to two decimal places, so the tape says exactly what the robot was told. */
const tidy = (p: GamepadState): GamepadState => Object.fromEntries(Object.entries(p).map(([k, v]) => [k, typeof v === 'number' ? Math.round(v * 100) / 100 + 0 : v])) as unknown as GamepadState;
const used = (p: GamepadState): Partial<GamepadState> => Object.fromEntries(Object.entries(p).filter(([, v]) => v !== 0 && v !== false)) as Partial<GamepadState>;

/** Reads a saved match, or says it is not one. Nothing in the file is trusted: every part is checked. */
export function readTape(raw: unknown): Tape | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const t = raw as Tape, text = (s: unknown) => typeof s === 'string' && s.length <= 40_000, pads = (p: unknown): p is PadNote[] => Array.isArray(p) && p.length < 30_000 && p.every((n) => Array.isArray(n) && Number.isInteger(n[0]) && typeof n[1] === 'object' && n[1] !== null);
  if (t.nebula !== 'match' || t.version !== 1 || !isRound(t.id) || !Number.isInteger(t.seed) || !text(t.code) || !text(t.auto) || !text(t.second) || !pads(t.pads) || !pads(t.pads2)) return null;
  if (!Array.isArray(t.deeds) || t.deeds.length > 5000 || !Number.isInteger(t.ticks) || t.ticks < 1 || t.ticks > 60_000) return null;
  const picks = readPicks(t.picks);
  if (!picks || (t.auto2 !== undefined && !text(t.auto2))) return null;
  const blank = emptyGamepad() as unknown as Record<string, unknown>;
  const clean = (p: PadNote[]): PadNote[] => p.map(([at, pad]) => [at, Object.fromEntries(Object.entries(pad).filter(([k, v]) => k in blank && typeof v === typeof blank[k] && (typeof v !== 'number' || Math.abs(v) <= 1)))]);
  const deeds = t.deeds.filter((d) => Number.isInteger(d?.at) && ('run' in d ? text(d.run) : 'send' in d ? d.send === 'red' || d.send === 'blue' : 'careful' in d));
  const { red, blue } = t.result ?? {} as { red?: number; blue?: number };
  const aid = t.help2 as { careful?: unknown; slide?: unknown } | undefined;
  // A changed start place is only for lessons and drills, which are not saved, so it is left out.
  return { nebula: 'match', version: 1, id: t.id, seed: t.seed, picks, help: t.help === true, slide: t.slide !== false, code: t.code, auto: t.auto, second: t.second, ...(t.auto2 ? { auto2: t.auto2 } : {}), ...(typeof aid === 'object' && aid !== null ? { help2: { careful: aid.careful === true, slide: aid.slide !== false } } : {}), ...(t.guard === true ? { guard: true as const } : {}), ...(t.rests === true ? { rests: true as const } : {}), pads: clean(t.pads), pads2: clean(t.pads2), deeds, ticks: t.ticks, result: Number.isFinite(red) && Number.isFinite(blue) ? { red: red!, blue: blue! } : null };
}

const blankTape = (id: RoundId, seed: number, picks: Picks): Tape => ({ nebula: 'match', version: 1, id, seed, picks, help: false, slide: true, code: '', auto: '', second: '', pads: [], pads2: [], deeds: [], ticks: 0, result: null });

/** What is wrong with a program, without putting it on the robot. */
function check(text: string): FriendlyError | null {
  const r = startTeleOp(text) ?? startDriving(text);
  if ('step' in r) { r.finish(); return null; }
  const first = r.diagnostics.find((d) => d.severity === 'error');
  return first ? translateDiagnostic(first, text) : r.thrown ? translateThrow(r.thrown, text) : null;
}
