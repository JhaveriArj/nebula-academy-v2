import type { FriendlyError } from '../runtime/errorTranslator';
import type { GamepadState, RobotKind, RobotPose, SimFrame } from '../sim/simulation';
import type { VarView } from '../runtime/java/interpreter';

/* Where a program runs, what it must do, and what to say when it does not. Lessons, Drive and
   booth mode all use these. docs/ADDING_A_LESSON.md explains them for lesson writers. */

export interface Zone { x0: number; y0: number; x1: number; y1: number; label: string }

/** What the driver's hands do between two moments, in seconds. */
export interface PadMove { from: number; to: number; hold: Partial<GamepadState> }

/** Where a program runs. */
export interface Scene {
  robot: RobotKind;
  /** Draws the club robot, whatever drives it. With two named motors, each one is a whole side. */
  look?: 'club';
  /** Gives the robot weight, grip and a battery that sags. Only for free driving: lessons need round numbers. */
  weight?: boolean;
  field: 'plain' | 'biobuzz';
  start: RobotPose;
  /** How long the match period lasts. */
  periodMs: number;
  zone?: Zone;
  preload?: number;
  /** POLLEN lying on the floor at the start, as other robots leave it during a match. */
  loose?: { x: number; y: number }[];
  /** Auto unless this says driver. */
  period?: 'auto' | 'driver';
  /** For a driver program: the moves a test driver makes. */
  pad?: PadMove[];
}

/** The same code run again with something different, so a lucky number does not pass. */
export interface Trial { name: string; battery?: number; start?: RobotPose; pad?: PadMove[]; /** Seconds, when this trial is shorter than the scene. */ seconds?: number }

/** What a fact must be. A bare value means "equal to". */
export type Test = number | string | boolean | { lt?: number; gt?: number; has?: string; lacks?: string };
/** Every named fact must pass. The facts are listed in src/club/facts.ts. */
export type When = Record<string, Test>;

export interface Goal {
  label: string;
  when: When;
  /** Only looked at in the trial with this name. */
  trial?: string;
  /** What to say when it is not met and no help fits. {factName} is filled in. */
  missed: string;
  /** This goal is the lesson's idea, not the robot's job. A run that does the job without it works all the same,
      and this is the one line that says why the idea is worth it. */
  idea?: string;
}

export interface Help {
  id: string;
  /** Only for the trial with this name. */
  trial?: string;
  when: When;
  /** What the robot did in this run. {factName} is filled in. */
  say: string;
  /** Why, in general or as measured. Never a guess about what the learner was thinking. */
  why?: string;
  /** What to try next. */
  attempt: string;
}

export interface Option { text: string; correct?: boolean; says: string }
export interface Question { ask: string; code?: string; options: Option[] }

export interface Activity {
  title: string;
  ask: string;
  /** File names in the lesson's folder. */
  code: string;
  /** A finished program for a different robot job, to adapt. Offered after the hints. */
  worked?: { code: string; says: string };
  goals: Goal[];
  help: Help[];
  hints: string[];
  /** The second hint names a line. This is some of what that line says, so the page can add its number and mark it. */
  look?: string | null;
  trials?: Trial[];
  done: string;
}

export interface LineNote { match: string; says: string; /** This is a line Java cannot read, and the note says what is wrong with it. */ broken?: boolean }

/* ------------------------------------------------------------- a run */

export interface MotorView { power: number; speed: number; asked: number | null }

/** The moment one line of code was about to run. */
export interface Step {
  line: number;
  t: number;
  vars: VarView[];
  motors: Record<string, MotorView>;
  servos: Record<string, { position: number; power: number }>;
  /** For an if or a loop: what its question answered this time. */
  answer?: boolean;
}

export interface ClubRun {
  error: FriendlyError | null;
  frames: SimFrame[];
  steps: Step[];
  /** True when the program ran more lines than slow motion keeps. */
  stepsCut: boolean;
  endedAtMs: number;
  facts: Facts;
}

export type Facts = Record<string, number | string | boolean>;

export interface Verdict {
  /** The robot did the job, and the lesson's idea was used. */
  passed: boolean;
  /** The robot did the job. When `passed` is false too, `idea` says what it was done without. */
  works: boolean;
  idea: string | null;
  /** `met` is null when the program never got far enough to tell. */
  goals: { label: string; met: boolean | null; idea: boolean }[];
  /** What already went right, said first. */
  right: string;
  /** The one thing to say, chosen from this lesson's help. Null when everything passed. */
  help: { id: string; say: string; why: string | null; attempt: string } | null;
  /** What to say when it passed. */
  done: string;
  /** The trial to play back: the first that failed, or the first of all. */
  run: ClubRun;
  trial: string | null;
}
