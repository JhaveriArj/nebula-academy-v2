import courseJson from '../../content/learn/course.json';
import movedJson from '../../content/learn/moved.json';
import type { LineNote } from '../club/types';
import type { Course, CourseLesson, LearnLesson } from './types';

/* The one course: its order, its links, and its lessons, loaded one at a time. */

const json = import.meta.glob<unknown>(['../../content/learn/*/lesson.json', '../../content/learn/lines.json'], { import: 'default' });
const java = import.meta.glob<string>(['../../content/learn/*/*.java', '!../../content/learn/*/wrong-*.java', '!../../content/learn/*/solution*.java'], { query: '?raw', import: 'default' });

export const course = courseJson as Course;
export const lessonFor = (id: string): CourseLesson | undefined => course.lessons.find((l) => l.id === id);
export const learnHref = (id: string): string => `#/learn/${id}`;
/** Where an old lesson address goes now. */
export const movedTo = (old: string): string | undefined => (Object.hasOwn(movedJson, old) ? (movedJson as Record<string, string>)[old] : undefined);
export const oldLessonIds: readonly string[] = Object.keys(movedJson);

/** The new lessons an old record has already earned, with the day the last piece was passed. */
export function carriedOver(passed: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const lesson of course.lessons) {
    const days = lesson.was.filter((all) => all.every((id) => passed[id])).map((all) => all.map((id) => passed[id]!).sort().at(-1)!);
    if (days.length) out[lesson.id] = days.sort()[0]!;
  }
  return out;
}

/** The names a class is sent: the database only takes the old ones, so each lesson borrows one. */
export const sentName = (id: string): string | null => lessonFor(id)?.sendAs ?? null;

/** Which lessons a member of a class has passed, from old names sent by any version of the site. */
export function passedFromClass(names: string[]): Set<string> {
  const sent = Object.fromEntries(names.map((n) => [n, 'sent']));
  return new Set([...Object.keys(carriedOver(sent)), ...course.lessons.filter((l) => l.sendAs && sent[l.sendAs]).map((l) => l.id)]);
}

export interface Loaded { stop: CourseLesson; lesson: LearnLesson; code: Record<string, string>; lines: LineNote[] }

const get = async <T>(table: Record<string, () => Promise<unknown>>, path: string): Promise<T> => {
  const load = table[`../../content/learn/${path}`];
  if (!load) throw new Error(`content/learn/${path} is missing.`);
  return (await load()) as T;
};

export async function loadLearn(id: string): Promise<Loaded> {
  const stop = lessonFor(id);
  if (!stop?.ready) throw new Error(`There is no finished lesson called ${id}.`);
  const names = Object.keys(java).filter((p) => p.includes(`/${stop.dir}/`)).map((p) => p.split('/').pop()!);
  const [lesson, lines, ...files] = await Promise.all([
    get<LearnLesson>(json, `${stop.dir}/lesson.json`), get<LineNote[]>(json, 'lines.json'),
    ...names.map(async (n) => [n, await get<string>(java, `${stop.dir}/${n}`)] as const),
  ]);
  return { stop, lesson, lines, code: Object.fromEntries(files) };
}

/** Every word the lessons explain, for the glossary. */
export const loadLearnWords = () => Promise.all(course.lessons.filter((l) => l.ready).map(async (stop) => ({ stop, words: (await get<LearnLesson>(json, `${stop.dir}/lesson.json`)).words })));
/** One lesson's review question, for "welcome back". */
export const loadLearnReview = async (id: string) => { const stop = lessonFor(id); return stop?.ready ? (await get<LearnLesson>(json, `${stop.dir}/lesson.json`)).review : null; };
