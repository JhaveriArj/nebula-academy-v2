import pathJson from '../../content/club/path.json';
import type { ClubLesson, ClubPath, Idea, LineNote } from './types';

/* Club Path content, pulled in one lesson at a time. */

const json = import.meta.glob<unknown>(['../../content/club/**/lesson.json', '../../content/club/ideas.json', '../../content/club/lines.json'], { import: 'default' });
const java = import.meta.glob<string>(['../../content/club/**/*.java', '!../../content/club/**/wrong-*.java', '!../../content/club/**/solution*.java'], { query: '?raw', import: 'default' });

export const clubPath = pathJson as ClubPath;
export const stopFor = (id: string) => clubPath.path.find((s) => s.id === id);
export const clubHref = (id: string) => `#/club/${id}`;

export interface LoadedLesson { lesson: ClubLesson; code: Record<string, string>; ideas: Idea[]; lines: LineNote[] }

/** Keeps "{ }" and "( )" on one line of a sentence. Code and patterns are left as they are. */
function glue<T>(v: T): T {
  if (typeof v === 'string') return v.replace(/([{(]) ([)}])/g, '$1\u00a0$2') as T;
  if (Array.isArray(v)) return v.map(glue) as T;
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, ['code', 'when', 'match'].includes(k) ? x : glue(x)])) as T;
  return v;
}

const get = async <T>(table: Record<string, () => Promise<unknown>>, path: string): Promise<T> => {
  const load = table[`../../content/club/${path}`];
  if (!load) throw new Error(`content/club/${path} is missing.`);
  const file = (await load()) as T;
  return path.endsWith('.json') ? glue(file) : file;
};

export async function loadClubLesson(id: string): Promise<LoadedLesson> {
  const stop = stopFor(id);
  if (!stop?.ready) throw new Error(`There is no finished club lesson called ${id}.`);
  const [lesson, ideas, lines] = await Promise.all([
    get<ClubLesson>(json, `${stop.dir}/lesson.json`), get<Idea[]>(json, 'ideas.json'), get<LineNote[]>(json, 'lines.json'),
  ]);
  const names = Object.keys(java).filter((p) => p.includes(`/${stop.dir}/`)).map((p) => p.split('/').pop()!);
  const code = Object.fromEntries(await Promise.all(names.map(async (n) => [n, await get<string>(java, `${stop.dir}/${n}`)] as const)));
  return { lesson, code, ideas, lines };
}

/** The words each lesson explains, for the glossary. */
export const loadWords = () => Promise.all(clubPath.path.filter((s) => s.ready).map(async (s) => ({ id: s.id, words: (await get<ClubLesson>(json, `${s.dir}/lesson.json`)).words })));

/** One lesson's review question, for "welcome back". */
export const loadReview = async (id: string) => {
  const stop = stopFor(id);
  return stop?.ready ? (await get<ClubLesson>(json, `${stop.dir}/lesson.json`)).review : null;
};
