import { translateDiagnostic, translateLimit, translateThrow, type FriendlyError } from '../../runtime/errorTranslator';
import { startDriving, startTeleOp } from '../../runtime/java/interpreter';
import { Simulation, TICK_MS, type GamepadState } from '../../sim/simulation';
import { makeRival, SKILLS } from '../../sim/arena/rival';
import { Round, SETUPS, type RoundId } from '../../sim/arena/rounds';
import { Arena, type ArenaEvent, type Setup, type Shown } from '../../sim/arena/world';

/* One arena with the player's own Java driving it. The world keeps its own clock, so when the program
   ends, breaks or is changed, balls keep rolling and the robot stays where it is. */

export type Session = { step(): boolean; finish(): { thrown: Parameters<typeof translateThrow>[0] | null; stopReason: string; stopLine: number } };
type Rapier = ConstructorParameters<typeof Arena>[0];

export interface Game {
  readonly arena: Arena;
  readonly round: Round;
  /** Seconds left of "get ready", or 0. */
  readonly ready: number;
  /** What the program last put on the driver's screen. */
  telemetry(): { key: string; value: string }[];
  begin(id: RoundId, change?: Setup): void;
  /** Starts this Java on the robot, where it stands. A program that cannot start leaves the old one running. */
  run(source: string): FriendlyError | null;
  /** Moves the clock on and says what to draw: a is before now, b is after, and k is how far between. */
  advance(ms: number, pad: GamepadState): { a: Shown; b: Shown; k: number };
  free(): void;
}

const READY_S = 3;
/** After the buzzer, balls in the air still land. */
const SETTLE_S = 2.2;

export function createGame(R: Rapier, on: {
  event(e: ArenaEvent): void;
  count(n: number): void;
  over(): void;
  broke(e: FriendlyError | null): void;
}): Game {
  let arena = new Arena(R, SETUPS.free), round = new Round('free');
  let sim = new Simulation({ robot: 'club', plant: arena });
  let session: Session | null = null;
  let source = '';
  let frames: Shown[] = [arena.show()];
  let now = 0;
  let ready = 0;
  let settle = -1;
  let touched = false;

  function snap(): void {
    frames.push(arena.show());
    for (const e of arena.events) on.event(e);
    const was = round.over;
    round.after(arena, TICK_MS / 1000, touched);
    if (round.over && !was) settle = SETTLE_S;
  }
  function open(text: string): FriendlyError | null {
    const next = new Simulation({ robot: 'club', plant: arena });
    const options = { sim: next, maxSimMs: Number.MAX_SAFE_INTEGER, maxSteps: 200_000, teleOpForMs: Number.MAX_SAFE_INTEGER, onTick: snap };
    const opened = startTeleOp(text, options) ?? startDriving(text, options);
    if (!('step' in opened)) {
      const first = opened.diagnostics.find((d) => d.severity === 'error');
      return first ? translateDiagnostic(first, text) : opened.thrown ? translateThrow(opened.thrown, text) : null;
    }
    session = opened as Session;
    sim = next;
    source = text;
    return null;
  }
  function close(): FriendlyError | null {
    const r = session?.finish();
    session = null;
    for (const m of sim.motors.values()) { m.power = 0; m.velocity = null; }
    for (const s of sim.servos.values()) s.continuousPower = 0;
    if (!r) return null;
    return r.thrown ? translateThrow(r.thrown, source) : r.stopReason === 'steps' || r.stopReason === 'time' ? translateLimit(r.stopReason, sim.timeMs, r.stopLine) : null;
  }

  return {
    get arena() { return arena; },
    get round() { return round; },
    get ready() { return ready; },
    telemetry: () => sim.telemetry.map((l) => ({ key: l.key, value: l.value })),
    begin(id, change) {
      session?.finish();
      session = null;
      arena.free();
      arena = new Arena(R, { ...SETUPS[id], ...change });
      round = new Round(id);
      if (id === 'match') { arena.rival = makeRival(SKILLS.medium); arena.flowersOpen = false; }
      frames = [arena.show()];
      now = 0;
      settle = -1;
      touched = false;
      ready = id === 'match' ? READY_S : 0;
      if (source) open(source);
    },
    run: open,
    advance(ms, pad) {
      if (ready > 0) {
        const was = Math.ceil(ready);
        ready = Math.max(0, ready - ms / 1000);
        if (Math.ceil(ready) !== was) on.count(Math.ceil(ready));
        const a = frames[frames.length - 1]!;
        return { a, b: a, k: 1 };
      }
      // A tab that was hidden carries on from where it was instead of racing to catch up.
      now += Math.min(100, ms) / 1000;
      Object.assign(sim.gamepad1, pad);
      touched ||= Object.values(pad).some((v) => (typeof v === 'number' ? Math.abs(v) > 0.1 : v));
      while (arena.timeS < now) {
        if (session) {
          if (!session.step()) { const why = close(); on.broke(why); }
        } else { sim.step(); snap(); }
        if (settle > 0 && round.id === 'match' && session) { close(); arena.rival = null; }
      }
      if (settle > 0) {
        // A drill ends at once. A match lets the last balls land.
        settle = round.id === 'match' ? settle - ms / 1000 : 0;
        if (settle <= 0) { settle = -1; on.over(); }
      }
      let i = frames.findIndex((f) => f.t > now);
      if (i < 0) i = frames.length - 1;
      const b = frames[i]!, a = frames[Math.max(0, i - 1)]!;
      if (i > 1) frames.splice(0, i - 1);
      return { a, b, k: b.t > a.t ? Math.min(1, Math.max(0, (now - a.t) / (b.t - a.t))) : 1 };
    },
    free() { session?.finish(); session = null; arena.free(); },
  };
}
