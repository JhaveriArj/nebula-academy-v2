import type { Alliance } from '../biobuzz';
import type { WheelAsk } from '../drivetrain';
import type { Plant, RobotPose } from '../simulation';
import type { R } from './hive';
import { CENTRE, Physics, wrap, type Ask, type Robot, type Setup, type Shown } from './physics';
import { Battle } from './battle';
import { Referee, type RuleSet } from './rules';
import { scoreOf, scoresNow, type AutoPoints, type Points } from './score';

export * from './physics';
export type { AutoPoints, Points } from './score';

/* The arena, put together: the physics, what each driver asks for, and the score. The player's Java program
   moves its robot through Plant, one 20 ms tick at a time. pose() turns metres into the field's centimetres. */

export class Arena extends Physics implements Plant {
  private readonly asks = new Map<number, Ask>();
  readonly referee: Referee;
  /** The people beside the field for the computer's side. */
  private readonly people: readonly ((a: Arena) => void)[];
  /** Our own game for two robots, when that is what is being played. */
  readonly battle: Battle | null;
  /** Between the two parts of a match nobody may drive. */
  halted = false;

  constructor(rapier: R, setup: Setup & { rules?: RuleSet; soft?: boolean; noFouls?: boolean; battle?: boolean; people?: readonly ((a: Arena) => void)[] } = {}) {
    super(rapier, setup);
    this.people = setup.people ?? [];
    this.referee = new Referee(this, setup.rules ?? 'open', setup.soft, setup.noFouls);
    this.battle = setup.battle ? new Battle(this, setup.seed ?? 1) : null;
    for (const b of this.balls) b.already = scoresNow(this, b) !== null;
  }

  /* ------------------------------------------------------------ Plant */

  get me(): Robot { return this.robots[0]!; }
  get ticksPerCm(): number { return ticksPerCm(this.me); }
  get pose(): RobotPose { return fromWall(this.me, poseOf(this.me)); }
  position(): ReturnType<Plant['position']> { return seen(this.me); }
  /** Another robot, for a second player's Java. Step that program before the first player's, which moves the world. */
  seat(n: number): Plant {
    const r = this.robots[n]!, { flywheel, asks } = this;
    let launches = r.launches;
    return {
      get pose() { return fromWall(r, poseOf(r)); },
      position: () => seen(r),
      ticksPerCm: ticksPerCm(r), flywheel,
      tick(wheels, parts) {
        const launched = r.launches > launches;
        launches = r.launches;
        asks.set(n, { wheels, ...parts });
        return { rimsCmS: r.drive.rims.map((v) => v * 100), launched, hitWall: r.hitWall };
      },
    };
  }

  tick(wheels: WheelAsk[], parts: Parameters<Plant['tick']>[1]): { rimsCmS: readonly number[]; launched: boolean; hitWall: boolean } {
    const me = this.me, before = me.launches;
    this.events = [];
    this.run(this.robots.map((r): Ask => (this.halted ? IDLE : r.mind ? r.mind(this, r) : r === me ? { wheels, ...parts } : this.asks.get(r.n) ?? IDLE)));
    if (!this.halted) { for (const p of this.people) p(this); this.battle?.after(TICK_S); }
    return { rimsCmS: me.drive.rims.map((v) => v * 100), launched: me.launches > before, hitWall: me.hitWall };
  }

  protected override stepped(): void {
    for (const b of this.balls) if (b.already && b.awake && scoresNow(this, b) === null) b.already = false;
  }

  score(): Record<Alliance, Points> {
    const s = scoreOf(this, this.referee), { battle } = this;
    if (battle) for (const who of ['red', 'blue'] as const) s[who] = { ...s[who], tips: battle[who].tips, total: battle[who].points };
    return s;
  }
  override show(): Shown {
    const shown = super.show(), { battle } = this;
    if (battle) shown.battle = { waiting: battle.waiting && { power: battle.waiting.power, x: battle.waiting.x, z: battle.waiting.z }, worn: this.robots.map((r) => ({ power: battle.of(r).power, safe: battle.of(r).safeS > 0 })), now: battle.now };
    return shown;
  }
  autoNow(): Record<Alliance, AutoPoints> { return this.referee.autoNow(); }
}

const TICK_S = 0.02;
const IDLE: Ask = { wheels: [0, 1, 2, 3].map(() => ({ power: 0, coast: false, steady: true })), intake: 0 };
/** A program measures the field from its own side's wall, so the same Java works for red and for blue. */
const fromWall = <P extends { x: number; y: number; headingDeg?: number }>(r: Robot, p: P): P => (r.who === 'red' ? p
  : { ...p, x: 2 * CENTRE - p.x, y: 2 * CENTRE - p.y, ...(p.headingDeg === undefined ? {} : { headingDeg: p.headingDeg > 0 ? p.headingDeg - 180 : p.headingDeg + 180 }) });
const ticksPerCm = (r: Robot): number => r.build.ticksPerRev / (Math.PI * r.build.drive.wheelR * 200);
const poseOf = (r: Robot): RobotPose => ({ x: CENTRE + r.x * 100, y: CENTRE - r.z * 100, headingDeg: (wrap(r.heading) * 180) / Math.PI });
const whereIs = (r: Robot): ReturnType<Plant['position']> => ({ x: CENTRE + r.x * 100, y: CENTRE - r.z * 100, vx: r.vx * 100, vy: -r.vz * 100, turning: (r.turning * 180) / Math.PI });
/** Where a robot is, measured from its own side's wall. */
const seen = (r: Robot): ReturnType<Plant['position']> => { const p = whereIs(r); return r.who === 'red' ? p : { ...p, ...fromWall(r, p), vx: -p.vx, vy: -p.vy }; };
