/* Showdown: our own party game for two robots on the BIOBUZZ field. These are not FTC rules, and nothing here is used
   by a real match. Metres and seconds, with x from red to blue and z toward the audience, as in the arena. */

export type Side = 'red' | 'blue';
export const SIDES: readonly Side[] = ['red', 'blue'];
export const other = (s: Side): Side => (s === 'red' ? 'blue' : 'red');

export type Power = 'magnet' | 'shield' | 'mega' | 'freeze';
export const POWERS: readonly Power[] = ['magnet', 'shield', 'mega', 'freeze'];

export const RULES = {
  /** Tips that win a round, and rounds that win a match. */
  tips: 3, rounds: 2,
  /** When overtime begins. */
  overtimeS: 75,
  /** A golden ball that nobody lands: after this long it cannot miss, and after this long the round is decided. */
  sureS: 14, longestS: 30,
  /** The count before a round, the slow moment after it, the replay, and the breath before the next one. */
  readyS: 2.4, afterS: 1.5, replayS: 4, nextS: 0.3,
  powerEveryS: 10, powerWarnS: 3, powerLastsS: 5, freezeS: 2, freezeTo: 0.4, megaWorth: 3,
  /** Nobody can be hit again this soon. */
  safeS: 2, spinS: 1,
  /** How long knocked-out balls count as stolen. */
  looseS: 4,
  /** The robot that is behind gets its boost back this much sooner. */
  behind: 0.78,
  /** A HIVE can be bumped again after this long. */
  bumpS: 2.5, tipS: 0.85,
} as const;

export const FIELD = {
  /** Half the inside of the field. */
  half: 1.79,
  robot: 0.255, ball: 0.07,
  hiveX: 0.324, pivotY: 1.11655, tilt: Math.PI / 6,
  /** The HIVE stands on two rails that nobody can drive through. */
  rail: { x: 0.603, half: 0.495, thick: 0.045 },
  /** The middle of a raised opening, out from the pin and up from the floor. */
  mouth: { out: 0.42, up: 1.5 },
  /** Where power-ups and the golden ball land. */
  drop: 1.12,
} as const;

/* ------------------------------------------------------------------ feel */

/** Three ways the same game can feel. */
export type FeelId = 'A' | 'B' | 'C';
export interface Feel {
  id: FeelId; name: string; says: string;
  /** Top speed, and how fast the robot gets to the speed the stick asks for. `stop` is for letting go or turning back. */
  top: number; go: number; stop: number;
  /** How well it holds sideways. Low is a long drift. */
  grip: number; turn: number;
  /** How many boosts it can save up, how long one takes to come back, how fast and how long it goes. */
  boosts: number; refillS: number; dash: number; dashS: number; /** It crouches this long first. */ windS: number;
  /** Speed a hit gives, how long the one hit cannot steer, and how much speed a wall gives back. */
  knock: number; stunS: number; wall: number;
  /** A boost that ends in a crash also throws everything this near, in metres. */
  shock: number;
  /** Balls for the first tip, the second and the third, and how many lie about. The first comes soon, and a robot that is behind needs fewer. */
  need: readonly [number, number, number]; balls: number;
  /** Seconds for the ring to close, and how much of it is perfect. */
  aimS: number; perfectS: number;
  bounce: number; roll: number;
  /** How sure each robot's launch is here and how soon its boost is back, times its own numbers. This is what keeps the four even in every version. */
  even: Readonly<Record<FighterId, number>>;
  /** For the picture: how long a hit stands still, and how hard the camera is kicked. */
  freezeS: number; kick: number;
}
export const FEELS: Readonly<Record<FeelId, Feel>> = {
  A: { id: 'A', name: 'Fast and slippery', says: 'Long drifts, two boosts, bouncy walls.', top: 3.5, go: 4.2, stop: 2.3, grip: 1.5, turn: 15, boosts: 2, refillS: 3, dash: 6, dashS: 0.26, windS: 0, knock: 3.6, stunS: 0.3, wall: 0.78, shock: 0, need: [7, 14, 23], balls: 18, aimS: 0.5, perfectS: 0.11, bounce: 0.7, roll: 0.5, even: { fast: 1.07, heavy: 0.939, long: 0.945, thief: 1.068 }, freezeS: 0.05, kick: 0.7 },
  B: { id: 'B', name: 'Heavy, with big crashes', says: 'Slow and solid. A boost winds up, then slams.', top: 2.15, go: 5.5, stop: 9, grip: 14, turn: 7.5, boosts: 1, refillS: 3.2, dash: 6.2, dashS: 0.3, windS: 0.2, knock: 6.2, stunS: 0.55, wall: 0.35, shock: 0.85, need: [5, 11, 18], balls: 14, aimS: 0.8, perfectS: 0.16, bounce: 0.32, roll: 1.8, even: { fast: 0.956, heavy: 1.118, long: 1.006, thief: 0.922 }, freezeS: 0.13, kick: 2 },
  C: { id: 'C', name: 'Balanced', says: 'Quick starts, tight stops, small drifts.', top: 2.8, go: 9, stop: 11, grip: 6, turn: 12, boosts: 1, refillS: 3, dash: 5.4, dashS: 0.25, windS: 0, knock: 4.6, stunS: 0.4, wall: 0.55, shock: 0, need: [6, 14, 25], balls: 16, aimS: 0.62, perfectS: 0.13, bounce: 0.52, roll: 1.1, even: { fast: 1.007, heavy: 1.042, long: 1.036, thief: 0.955 }, freezeS: 0.075, kick: 1.2 },
};
export const FEEL_IDS: readonly FeelId[] = ['A', 'B', 'C'];

/* ------------------------------------------------------------------ robots */

export type FighterId = 'fast' | 'heavy' | 'long' | 'thief';
export const FIGHTERS: readonly FighterId[] = ['fast', 'heavy', 'long', 'thief'];
export interface Fighter {
  id: FighterId; name: string; good: string; bad: string;
  /** Times the feel's own numbers. */
  speed: number; go: number; dash: number; refill: number;
  /** How heavy it is in a crash. 1 is usual. */
  weight: number;
  carry: number; /** How far it can launch from, metres from the opening. */ range: number;
  /** How sure an ordinary shot is, close up. */
  aim: number;
  /** Balls it takes straight out of a robot it hits. */
  grabs: number;
}
export const ROSTER: Readonly<Record<FighterId, Fighter>> = {
  fast: { id: 'fast', name: 'Dash', good: 'Fastest wheels', bad: 'Light. Flies when hit', speed: 1.16, go: 1.2, dash: 1.04, refill: 1, weight: 0.75, carry: 3, range: 1.45, aim: 0.8, grabs: 0 },
  heavy: { id: 'heavy', name: 'Boulder', good: 'Hits hardest', bad: 'Slow wheels', speed: 0.87, go: 0.85, dash: 1.06, refill: 1, weight: 1.45, carry: 3, range: 1.4, aim: 0.8, grabs: 0 },
  long: { id: 'long', name: 'Comet', good: 'Launches from far away', bad: 'Slow boost', speed: 0.97, go: 1, dash: 0.95, refill: 1.25, weight: 0.95, carry: 3, range: 2.6, aim: 0.9, grabs: 0 },
  thief: { id: 'thief', name: 'Magpie', good: 'A hit steals balls', bad: 'Has to launch up close', speed: 1.04, go: 1.1, dash: 1.1, refill: 0.9, weight: 0.85, carry: 3, range: 1.1, aim: 0.78, grabs: 2 },
};
