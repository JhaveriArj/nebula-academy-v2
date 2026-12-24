import { HIVE } from './hive';
import { ahead, type Arena, type Setup } from './world';

/* What there is to do in the arena. Each round sets out the field and says when it is over. */

export type RoundId = 'free' | 'pickup' | 'gates' | 'shots' | 'match';
export const MATCH_S = 120;
const LOOSE = [[-0.75, 0.62], [-1.12, 0.2], [-1.0, 1.55], [0.1, 1.25], [0.62, 1.3], [1.2, 0.95], [-1.25, -0.45], [-0.5, -1.2], [0.4, -1.1], [1.25, -0.5]] as const;
/** The gates to go through: the middle, and which way the way through points. */
export const GATES = [{ x: -1.1, z: 0.75, turn: 0 }, { x: -1.1, z: -0.65, turn: 0 }, { x: -0.35, z: -1.2, turn: Math.PI / 2 }, { x: 0.75, z: -1.2, turn: Math.PI / 2 }, { x: 1.15, z: 0.1, turn: 0 }, { x: 0.45, z: 1.25, turn: Math.PI / 2 }] as const;
const GATE_HALF = 0.42;

export const SETUPS: Record<RoundId, Setup> = {
  free: { loose: LOOSE, preload: 4, start: { x: -0.75, z: 1.35, heading: 0 } },
  pickup: { bare: true, preload: 0, loose: [[-0.95, 0.55], [-1.15, -0.55], [-0.35, -1.25], [0.75, -1.15], [1.2, 0.2], [0.55, 1.2]], start: { x: -0.95, z: 1.4, heading: 0 } },
  gates: { bare: true, preload: 0, start: { x: -1.1, z: 1.45, heading: 0 } },
  shots: { bare: true, preload: 4, loose: [[-1.1, 1.1], [-0.9, 0.95], [0.4, 1.2], [0.6, 1.4], [0.75, 1.1], [-1.2, 1.4]], start: { x: -1.25, z: -0.9, heading: Math.PI } },
  match: { rival: true, loose: LOOSE, start: { x: -0.95, z: 1.45, heading: 0 } },
};

export interface Progress { done: number; of: number; over: boolean }

export class Round {
  /** Seconds since it began. Drills begin at the first push of the controls. */
  clock = 0;
  running = false;
  row = 0;
  passed = 0;
  over = false;
  private was: { x: number; z: number } | null = null;

  constructor(readonly id: RoundId) {}

  /** Call after every tick. `touched` is true once the player has done something. */
  after(a: Arena, dt: number, touched: boolean): void {
    if (this.over || this.id === 'free') return;
    this.running ||= touched || this.id === 'match';
    if (!this.running) return;
    this.clock += dt;
    if (this.id === 'match') { a.flowersOpen = this.clock >= MATCH_S - 60; if (this.clock >= MATCH_S) this.over = true; }
    if (this.id === 'pickup' && a.me.held.length >= 4) this.over = true;
    if (this.id === 'shots') for (const e of a.events) if (e.who === 'red') {
      if (e.kind === 'in') this.row++;
      if (e.kind === 'miss') this.row = 0;
      if (this.row >= 3) this.over = true;
    }
    if (this.id === 'gates') {
      const now = { x: a.me.x, z: a.me.z }, g = GATES[this.passed]!, [fx, fz] = ahead(g.turn);
      if (this.was) {
        const side = (p: { x: number; z: number }) => (p.x - g.x) * fx + (p.z - g.z) * fz;
        const along = (p: { x: number; z: number }) => Math.abs(-(p.x - g.x) * fz + (p.z - g.z) * fx);
        // Either way through counts.
        if (Math.sign(side(this.was)) !== Math.sign(side(now)) && along(now) < GATE_HALF) this.passed++;
      }
      this.was = now;
      if (this.passed >= GATES.length) this.over = true;
    }
  }

  progress(a: Arena): Progress {
    const { over } = this;
    if (this.id === 'pickup') return { done: a.me.held.length, of: 4, over };
    if (this.id === 'shots') return { done: this.row, of: 3, over };
    if (this.id === 'gates') return { done: this.passed, of: GATES.length, over };
    return { done: 0, of: 0, over };
  }
}

/** A good place to launch from: in front of the end of the red HIVE that is up. */
export function launchSpot(a: Arena): { x: number; z: number } { return { x: HIVE.pivotX.red, z: a.hives.red.way * 1.32 }; }

export type Next = 'collect' | 'side' | 'near' | 'launch' | 'tipping';
export function whatNext(a: Arena): Next {
  const hive = a.hives.red, me = a.me;
  if (me.held.length === 0) return 'collect';
  if (hive.moving) return 'tipping';
  if (me.z * hive.way < 0.35) return 'side';
  const to = hive.middle();
  return Math.hypot(to.x - me.x, to.z - me.z) < 0.52 ? 'near' : 'launch';
}
