import { translateDiagnostic, translateLimit, translateThrow, type FriendlyError } from '../../runtime/errorTranslator';
import { startDriving, startTeleOp } from '../../runtime/java/interpreter';
import { emptyGamepad, Simulation, TICK_MS, type GamepadState, type SimOptions } from '../../sim/simulation';
import { isMatch, Round, setupFor, type Phase, type Picks, type RoundId } from '../../sim/arena/rounds';
import { Arena, type ArenaEvent, type Setup, type Shown } from '../../sim/arena/world';

/* One arena with the player's own Java driving it. The world keeps its own clock, so when the program
   ends, breaks or is changed, balls keep rolling and the robot stays where it is. */

export type Session = { step(): boolean; finish(): { thrown: Parameters<typeof translateThrow>[0] | null; stopReason: string; stopLine: number; waitMs?: number } };
type Rapier = ConstructorParameters<typeof Arena>[0];

/** The motors the "why did it do that" view shows, in the order it shows them. */
export const PARTS = ['frontLeft', 'frontRight', 'backLeft', 'backRight', 'leftDrive', 'rightDrive', 'intake', 'flywheelPollen', 'pollenServo'] as const;
type Part = (typeof PARTS)[number];
/** One fiftieth of a second, kept so it can be looked at again. */
export interface Moment { shown: Shown; pad: GamepadState; power: Partial<Record<Part, number>>; line: Partial<Record<Part, number>>; telemetry: { key: string; value: string }[]; /** The autonomous program was running. */ auto: boolean }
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
  begin(id: RoundId, picks: Picks, change?: Setup): void;
  /** The player's robot runs a lesson's program now, geared down to the lesson's speed. `count` gives it a count-in. */
  lesson(opts: (NonNullable<SimOptions['lesson']> & { count: boolean }) | null): void;
  /** Starts this Java on the robot, where it stands. A program that cannot start leaves the old one running. */
  run(source: string): FriendlyError | null;
  /** The program for the first 30 seconds of a full match. */
  setAuto(source: string): FriendlyError | null;
  /** The second player's robot runs this. */
  setSecond(source: string): void;
  /** Help holds a ball until it can go in. */
  careful(on: boolean): void;
  /** Moves the clock on and says what to draw: a is before now, b is after, and k is how far between. */
  advance(ms: number, pad: GamepadState, pad2?: GamepadState): { a: Shown; b: Shown; k: number };
  free(): void;
}

const READY_S = 3;
/** As long as a whole lesson. A program that waits longer is stopped, and told why. */
const LONGEST_WAIT_MS = 30_000;
/** After the buzzer, balls in the air still land. */
const SETTLE_S = 2.2;

interface Seat { n: number; source: string; sim: Simulation; session: Session | null }

export function createGame(R: Rapier, on: {
  event(e: ArenaEvent): void;
  count(n: number): void;
  phase(p: Phase): void;
  over(): void;
  broke(e: FriendlyError | null): void;
}): Game {
  let arena = new Arena(R, setupFor('free', { make: 'quick', make2: 'quick', level: 'easy' })), round = new Round('free');
  const plant = (n: number) => (n === 0 ? arena : arena.seat(n));
  let lesson: Parameters<Game['lesson']>[0] = null;
  const newSim = (n: number) => new Simulation({ robot: 'club', plant: plant(n), ...(n === 0 && lesson ? { lesson } : {}) });
  const newSeat = (n: number, source = ''): Seat => ({ n, source, sim: newSim(n), session: null });
  let one = newSeat(0), two: Seat | null = null;
  let driver = '', auto = '', second = '';
  let frames: Shown[] = [arena.show()];
  let past: Moment[] = [], tip: Moment[] = [], tipAt = -1;
  let now = 0, ready = 0, settle = -1;
  let touched = false, help = false, phase: Phase = 'driver';

  /* Which line last changed each motor. A statement is known to have changed one when the next begins. */
  let power: Moment['power'] = {}, line: Moment['line'] = {}, running = 0;
  function notice(): void {
    for (const p of PARTS) {
      const m = one.sim.motors.get(p), v = m ? m.velocity ?? m.power : one.sim.servos.get(p)?.continuousPower;
      if (v !== undefined && v !== power[p]) { power[p] = v; line[p] = running; }
    }
  }

  function snap(): void {
    const shown = arena.show();
    frames.push(shown);
    notice();
    past.push({ shown, pad: { ...one.sim.gamepad1 }, power: { ...power }, line: { ...line }, telemetry: one.sim.telemetry.map((l) => ({ key: l.key, value: l.value })), auto: phase === 'auto' });
    if (past.length > (LOOK_BACK_S * 1000) / TICK_MS) past.shift();
    for (const e of arena.events) { on.event(e); if (e.kind === 'tip' && e.who === 'red') tipAt = shown.t; }
    // A TIP is kept with what led up to it and a moment after.
    if (tipAt >= 0 && shown.t > tipAt + 1.6) { tip = past.filter((m) => m.shown.t > tipAt - 4.4); tipAt = -1; }
    const was = round.over;
    round.after(arena, TICK_MS / 1000, touched);
    if (round.over && !was) settle = SETTLE_S;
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
    if (to === 'gap') { arena.endAuto(); arena.halted = true; close(one); }
    if (to === 'driver') { arena.halted = false; open(one, driver); arena.me.careful = help; }
    on.phase(to);
  }
  const setCareful = () => { arena.me.careful = help && phase === 'driver'; if (two) arena.robots[two.n]!.careful = help; };

  return {
    get arena() { return arena; },
    get round() { return round; },
    get ready() { return ready; },
    get past() { return past; },
    get tip() { return tip; },
    telemetry: () => one.sim.telemetry.map((l) => ({ key: l.key, value: l.value })),
    begin(id, picks, change) {
      one.session?.finish(); two?.session?.finish();
      arena.free();
      arena = new Arena(R, { ...setupFor(id, picks), ...change });
      round = new Round(id);
      phase = round.phase;
      if (isMatch(id)) arena.flowersOpen = false;
      one = newSeat(0);
      two = id === 'versus' || id === 'together' ? newSeat(1) : null;
      frames = [arena.show()];
      past = []; tip = []; tipAt = -1;
      now = 0; settle = -1; touched = false;
      ready = isMatch(id) || lesson?.count ? READY_S : 0;
      const text = phase === 'auto' ? auto : driver;
      if (text) open(one, text);
      if (two) open(two, second || driver);
      setCareful();
    },
    run(text) {
      const wrong = phase === 'driver' ? open(one, text) : check(text);
      if (!wrong) driver = text;
      setCareful();
      return wrong;
    },
    setAuto(text) {
      const wrong = check(text);
      if (!wrong) auto = text;
      return wrong;
    },
    lesson(opts) { lesson = opts; },
    setSecond(text) { second = text; },
    careful(on) { help = on; setCareful(); },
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
      // Nobody touches the sticks in the autonomous part.
      if (phase !== 'driver') pad = emptyGamepad();
      touched ||= Object.values(pad).some((v) => (typeof v === 'number' ? Math.abs(v) > 0.1 : v));
      while (arena.timeS < now) {
        Object.assign(one.sim.gamepad1, round.ease(pad));
        if (two?.session) { Object.assign(two.sim.gamepad1, pad2 ?? emptyGamepad()); if (!two.session.step()) close(two); }
        if (one.session) {
          if (!one.session.step()) { const why = close(one); if (phase === 'driver' || why) on.broke(why); }
        } else { one.sim.step(); snap(); }
        if (round.phase !== phase) changed(round.phase);
        if (settle > 0 && isMatch(round.id) && !arena.halted) { close(one); if (two) close(two); arena.halted = true; }
      }
      if (settle > 0) {
        // A drill ends at once. A match lets the last balls land.
        settle = isMatch(round.id) ? settle - ms / 1000 : 0;
        if (settle <= 0) { settle = -1; on.over(); }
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

/** What is wrong with a program, without putting it on the robot. */
function check(text: string): FriendlyError | null {
  const r = startTeleOp(text) ?? startDriving(text);
  if ('step' in r) { r.finish(); return null; }
  const first = r.diagnostics.find((d) => d.severity === 'error');
  return first ? translateDiagnostic(first, text) : r.thrown ? translateThrow(r.thrown, text) : null;
}
