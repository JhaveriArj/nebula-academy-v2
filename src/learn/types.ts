import type { Activity, Goal, Help, LineNote, Question, Scene, Trial } from '../club/types';

/* The course's lesson format. One lesson is a folder in content/learn/ holding lesson.json and the
   .java files it names. docs/ADDING_A_LESSON.md explains it for lesson writers. */

export interface CoursePart { n: number; name: string; says: string }
export interface CourseLesson {
  n: number;
  part: number;
  id: string;
  dir: string;
  title: string;
  /** "After this you can ..." */
  can: string;
  /** The last lesson of a part, which uses everything in it. */
  project?: boolean;
  /** What this lesson is the one to introduce. tests/learn.test.ts holds every lesson to it. */
  teaches: { java: string[]; parts: string[] };
  /** Old lessons that count as this one: any of these lists, if everything in it was passed. */
  was: string[][];
  ready: boolean;
}
export interface Course { parts: CoursePart[]; lessons: CourseLesson[] }

/** What happened, why, and what to try. */
export interface Reason extends Help { why: string }
export interface Task extends Omit<Activity, 'help' | 'worked'> { help: Reason[] }
export interface SmallerStep { title: string; ask: string; code: string; done: string; goals?: Goal[]; trials?: Trial[]; help?: Reason[]; hints?: string[] }
/** An optional job inside the lesson. `card` is what the last step says about it. */
export interface Practice extends Task { card: string }
/** Something to do away from the screen, ticked off by hand. Nothing is saved. */
export interface Checklist { /** These steps use the real robot, so it warns that part names may differ (content/learn/names.json). */ names?: true; title: string; says?: string; items: string[]; note?: string }

/** The finished program, driving the arena's robot. Left out where it would show nothing new. */
export interface ArenaTry {
  /** What the last step says about it. */
  says: string;
  /** The hint by the robot. Left out when the arena's own hints fit, as with a program that launches. */
  next?: string;
  /** Where to begin, when the lesson's own spot has no room. In centimeters, like a scene. */
  start?: { x: number; y: number; headingDeg?: number };
  /** Balls on the floor, for a program that picks up. */
  balls?: boolean;
}

export interface LearnLesson {
  id: string;
  minutes: number;
  scene: Scene;
  /** The first line of code on show; the set-up above it starts folded. Normally waitForStart. */
  fold?: string;
  /** Shows how far the robot has turned, with a mark at this many degrees. */
  dial?: number;
  /** Tap-to-see meanings for the words this lesson introduces. [[word]] in a sentence opens one. */
  words: Record<string, string>;
  tryIt: { title: string; says: string; code: string; trial?: Partial<Trial>; what: string; why: string; next: string };
  guess: Question & { title: string; says: string; rows: { code: string; says: string }[]; code: string; trial?: Partial<Trial>; saw: string };
  change: Task;
  build: Task & { small: SmallerStep; worked: { code: string; says: string } };
  end: { learned: string; next: string; list?: Checklist; /** What to do when a real robot goes wrong, in order. */ stop?: { title: string; steps: string[]; note: string }; practice: Practice[]; arena?: ArenaTry };
  lines: LineNote[];
  /** Lines on show that a later lesson teaches, each with a short tag. */
  notYet?: LineNote[];
  review: Question;
}
