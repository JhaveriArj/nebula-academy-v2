import type { FriendlyError } from '../runtime/errorTranslator';
import type { GamepadState, RobotKind, RobotPose, SimFrame } from '../sim/simulation';
import type { VarView } from '../runtime/java/interpreter';

/* The Club Path's lesson format. One lesson is a folder in content/club/ holding lesson.json and
   the .java files it names. docs/ADDING_A_LESSON.md explains it for lesson writers. */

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
}

export interface Help {
  id: string;
  /** Only for the trial with this name. */
  trial?: string;
  when: When;
  /** What the robot did and why, from the learner's own run. {factName} is filled in. */
  say: string;
  /** What to try next. */
  attempt: string;
  /** The idea to go back to, from ideas.json. */
  idea?: string;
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
  trials?: Trial[];
  done: string;
}

/** An optional card on the last step, once the lesson is done. */
export interface More {
  title: string;
  says: string[];
  steps?: string[];
  code?: string;
  after?: string;
  /** A button back to their finished code to add `code`, and what to say about the driver's screen afterward. */
  tryIt?: { text: string; live: string; still: string; nothing: string };
  links: { text: string; href: string }[];
}

export interface LineNote { match: string; says: string }

export interface ClubLesson {
  id: string;
  title: string;
  /** "You can now ..." */
  can: string;
  minutes: number;
  mission: { name: string; brief: string };
  scene: Scene;
  /** Ends with a link to the Drive page. */
  drive?: boolean;
  /** Launches make its runs long, so a run over 3 seconds can be skipped to its result. */
  skip?: boolean;
  words: { word: string; means: string }[];
  predict: Question & { intro: string };
  watch: { right: string; wrong: string; look: string };
  change: Activity;
  build: Activity;
  say: Question;
  use: { says: string; simplified: string };
  more?: More;
  lines: LineNote[];
  /** Lines the learner has not been taught yet, with a short tag that says what they do. */
  notYet?: LineNote[];
  review: Question;
  ideas: string[];
}

export interface Idea { id: string; title: string; says: string[]; code: string; reads: string; lesson: string }

export interface PathStop { n: number; id: string; dir: string; title: string; can: string; mission: string; ready: boolean }
export interface ClubPath { path: PathStop[] }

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
  passed: boolean;
  goals: { label: string; met: boolean }[];
  /** The one thing to say, chosen from this lesson's help. Null when everything passed. */
  help: { id: string; say: string; attempt: string; idea: string | null } | null;
  /** What to say when it passed. */
  done: string;
  /** The trial to play back: the first that failed, or the first of all. */
  run: ClubRun;
  trial: string | null;
}
