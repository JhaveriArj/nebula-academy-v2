import { carriedOver, course, oldLessonIds } from '../learn/course';

/* Progress lives in localStorage with file export and import, because CLAUDE.md rules out
   a backend and school Chromebooks get wiped. Drafts are kept too: a kid who closes the
   lid mid-lesson should find their code where they left it. */

/** 'auto' follows the device's light or dark setting. */
export type Appearance = 'auto' | 'light' | 'dark';
export type Detail = 'auto' | 'high' | 'medium';

export interface LessonProgress {
  passed: boolean;
  /** ISO timestamp of the first pass. */
  passedAt: string | null;
}

/** What the site's ten-lesson path saved, before the one course. Kept as it was, and never added to. */
export interface ClubProgress {
  /** lessonId -> ISO timestamp of the first pass. */
  passed: Record<string, string>;
  /** lessonId -> the step they were on, 0 to 6. */
  steps: Record<string, number>;
  /** `${lessonId}/change` and `${lessonId}/build` -> their code. */
  drafts: Record<string, string>;
  /** When they last opened a lesson, for one review question after a break. Never shown. */
  lastOpened: string | null;
}

/** The course's record. Lessons earned in an older shape of the site are filled in from `was`. */
export interface LearnProgress {
  /** lessonId -> ISO timestamp of the first pass. */
  passed: Record<string, string>;
  /** lessonId -> the step they were on, 0 to 4. */
  steps: Record<string, number>;
  /** `${lessonId}/${part}` -> their code. With `/mine` on the end, the code they had before they looked at an answer or started again. */
  drafts: Record<string, string>;
  /** lessonId -> the parts they skipped and have not done since. */
  skipped: Record<string, Skippable[]>;
  lastOpened: string | null;
}
export type Skippable = 'change' | 'build';
export type LearnPart = 'change' | 'build' | 'small' | 'practice-0' | 'practice-1' | 'practice-2';
const SKIPPABLE: readonly Skippable[] = ['change', 'build'];
const LEARN_PARTS: readonly string[] = ['change', 'build', 'small', 'practice-0', 'practice-1', 'practice-2'];

/** Version 1 had no `club`, no `learn` and no `still`. Its `mode` is read past: the course has one reading level. */
export interface ProgressFile {
  version: 2;
  savedAt: string;
  bigType: boolean;
  appearance: Appearance;
  /** Use pictures instead of live 3D. */
  still: boolean;
  /** How finely to draw live 3D. 'auto' measures this computer. */
  detail: Detail;
  /** The site's 42 older lessons, by their old names. Kept as they were, like `club`. */
  lessons: Record<string, LessonProgress>;
  /** Old lesson name -> the code saved in it. */
  drafts: Record<string, string>;
  club: ClubProgress;
  learn: LearnProgress;
}

const KEY = 'nebula.progress.v2';
/** Read once when there is no version 2 file, and never written or deleted, so an old save
    is still there if anything goes wrong. */
const OLD_KEY = 'nebula.progress.v1';
/** Nobody types this much. It keeps one huge paste from filling the browser's storage. */
export const MAX_DRAFT = 200_000;
/** A save that could not be read is put aside here, and a new one is begun. */
const BROKEN_KEY = 'nebula.progress.unread';

const empty = (): ProgressFile => ({
  version: 2,
  savedAt: new Date().toISOString(),
  bigType: false,
  appearance: 'auto',
  still: false,
  detail: 'auto',
  lessons: {},
  drafts: {},
  club: { passed: {}, steps: {}, drafts: {}, lastOpened: null },
  learn: { passed: {}, steps: {}, drafts: {}, skipped: {}, lastOpened: null },
});

let cache: ProgressFile | null = null;

/** localStorage throws in private windows and when site data is blocked. */
function readRaw(): string | null {
  try {
    return localStorage.getItem(KEY) ?? localStorage.getItem(OLD_KEY);
  } catch {
    return null;
  }
}

export function load(): ProgressFile {
  if (cache) return cache;
  const raw = readRaw();
  if (!raw) {
    cache = empty();
    return cache;
  }
  try {
    cache = normalise(JSON.parse(raw));
  } catch {
    try { localStorage.setItem(BROKEN_KEY, raw); } catch { /* No room for a copy. */ }
    cache = empty();
  }
  return cache;
}

/** False when this browser would not keep the last change. */
let saved = true;
export const isSaved = (): boolean => saved;

// Another tab saved something. Read it before the next change here, so neither tab undoes the other.
if (typeof addEventListener === 'function') addEventListener('storage', (e: StorageEvent) => { if ((e.key === KEY || e.key === null) && saved) cache = null; });

function save(): void {
  if (!cache) return;
  cache.savedAt = new Date().toISOString();
  try {
    localStorage.setItem(KEY, JSON.stringify(cache));
    saved = true;
  } catch {
    // Out of space or blocked. The session keeps working from memory, and the lesson says so.
    saved = false;
  }
}

/** Accepts anything and returns something usable, so an edited file cannot break the app.
    It copies only known fields and known lesson ids into a fresh object, which is also why a
    file with "__proto__" or "constructor" keys cannot pollute anything. */
const isTime = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/.test(v);
const entriesOf = (v: unknown): [string, unknown][] => (typeof v === 'object' && v !== null ? Object.entries(v) : []);

/** Version 1 and version 2 both come through here: version 1 has no club record, so it gets an
    empty one and keeps everything else. */
export function normalise(input: unknown): ProgressFile {
  const file = empty();
  if (typeof input !== 'object' || input === null) return file;
  const raw = input as Partial<ProgressFile>;
  file.bigType = raw.bigType === true;
  if (raw.appearance === 'light' || raw.appearance === 'dark') file.appearance = raw.appearance;

  const known = new Set(oldLessonIds);
  for (const [id, value] of Object.entries(raw.lessons ?? {})) {
    if (!known.has(id) || typeof value !== 'object' || value === null) continue;
    const entry = value as Partial<LessonProgress>;
    file.lessons[id] = {
      passed: entry.passed === true,
      // Only a real timestamp; this is sent to a class.
      passedAt: isTime(entry.passedAt) ? entry.passedAt : null,
    };
  }
  for (const [id, code] of Object.entries(raw.drafts ?? {})) {
    if (known.has(id) && typeof code === 'string' && code.length <= MAX_DRAFT) {
      file.drafts[id] = code;
    }
  }

  file.still = raw.still === true;
  if (raw.detail === 'high' || raw.detail === 'medium') file.detail = raw.detail;
  const club = (typeof raw.club === 'object' && raw.club !== null ? raw.club : {}) as Partial<ClubProgress>;
  for (const [id, at] of entriesOf(club.passed)) if (known.has(id) && isTime(at)) file.club.passed[id] = at;
  for (const [id, n] of entriesOf(club.steps)) if (known.has(id) && Number.isInteger(n) && (n as number) >= 0 && (n as number) <= 6) file.club.steps[id] = n as number;
  for (const [key, code] of entriesOf(club.drafts)) {
    const [id, part] = key.split('/');
    if (known.has(id!) && (part === 'change' || part === 'build') && typeof code === 'string' && code.length <= MAX_DRAFT) file.club.drafts[key] = code;
  }
  if (isTime(club.lastOpened)) file.club.lastOpened = club.lastOpened;

  const learn = (typeof raw.learn === 'object' && raw.learn !== null ? raw.learn : {}) as Partial<LearnProgress>;
  const ids = new Set(course.lessons.map((l) => l.id));
  for (const [id, at] of entriesOf(learn.passed)) if (ids.has(id) && isTime(at)) file.learn.passed[id] = at;
  for (const [id, n] of entriesOf(learn.steps)) if (ids.has(id) && Number.isInteger(n) && (n as number) >= 0 && (n as number) <= 4) file.learn.steps[id] = n as number;
  for (const [key, code] of entriesOf(learn.drafts)) {
    const [id, part, more] = key.split('/');
    if (ids.has(id!) && (more === undefined || more === 'mine') && LEARN_PARTS.includes(part!) && typeof code === 'string' && code.length <= MAX_DRAFT) file.learn.drafts[key] = code;
  }
  for (const [id, parts] of entriesOf(learn.skipped)) if (ids.has(id) && Array.isArray(parts)) { const real = SKIPPABLE.filter((p) => parts.includes(p)); if (real.length) file.learn.skipped[id] = real; }
  file.learn.lastOpened = isTime(learn.lastOpened) ? learn.lastOpened : file.club.lastOpened;
  carry(file);
  return file;
}

/** Old passes count toward the new lessons. The old record itself is never changed. */
function carry(file: ProgressFile): void {
  const old = { ...file.club.passed };
  for (const [id, l] of Object.entries(file.lessons)) if (l.passed) old[id] = l.passedAt ?? file.savedAt;
  file.learn.passed = { ...carriedOver(old), ...file.learn.passed };
}

export const getBigType = (): boolean => load().bigType;

export const getAppearance = (): Appearance => load().appearance;

export function setAppearance(appearance: Appearance): void {
  load().appearance = appearance;
  save();
}

export function setBigType(on: boolean): void {
  load().bigType = on;
  save();
}

export function exportJson(): string {
  return JSON.stringify(load(), null, 2);
}

export function importJson(text: string): { ok: true } | { ok: false; reason: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { ok: false, reason: 'That file is not the one Nebula saved. It should end in .json.' };
  }
  if (typeof parsed !== 'object' || parsed === null || ![1, 2].includes((parsed as { version: number }).version)) {
    return { ok: false, reason: 'That file came from a different version of Nebula.' };
  }
  cache = mergeProgress(load(), normalise(parsed));
  save();
  return { ok: true };
}

/** Loading a file adds to what this browser has instead of replacing it, so loading Friday's
    school file at home cannot delete a lesson passed since. A lesson passed in either stays
    passed, with the earlier date; the file's code wins for lessons it has, and code for lessons
    it does not mention stays; settings come from the file, as they always did. */
export function mergeProgress(here: ProgressFile, file: ProgressFile): ProgressFile {
  const lessons: Record<string, LessonProgress> = { ...here.lessons };
  for (const [id, theirs] of Object.entries(file.lessons)) {
    const ours = lessons[id];
    if (!ours || (theirs.passed && !ours.passed)) { lessons[id] = theirs; continue; }
    if (theirs.passed && ours.passed && theirs.passedAt && (!ours.passedAt || theirs.passedAt < ours.passedAt)) {
      lessons[id] = { ...ours, passedAt: theirs.passedAt };
    }
  }
  const passed = { ...here.club.passed };
  for (const [id, at] of Object.entries(file.club.passed)) if (!passed[id] || at < passed[id]) passed[id] = at;
  const steps = { ...here.club.steps };
  for (const [id, n] of Object.entries(file.club.steps)) steps[id] = Math.max(n, steps[id] ?? 0);
  const club: ClubProgress = {
    passed, steps,
    drafts: { ...here.club.drafts, ...file.club.drafts },
    lastOpened: here.club.lastOpened ?? file.club.lastOpened,
  };
  const learned = { ...here.learn.passed };
  for (const [id, at] of Object.entries(file.learn.passed)) if (!learned[id] || at < learned[id]) learned[id] = at;
  const learnSteps = { ...here.learn.steps };
  for (const [id, n] of Object.entries(file.learn.steps)) learnSteps[id] = Math.max(n, learnSteps[id] ?? 0);
  const skipped = { ...file.learn.skipped, ...here.learn.skipped };
  const learn: LearnProgress = { passed: learned, steps: learnSteps, skipped, drafts: { ...here.learn.drafts, ...file.learn.drafts }, lastOpened: here.learn.lastOpened ?? file.learn.lastOpened };
  const both: ProgressFile = { ...file, lessons, drafts: { ...here.drafts, ...file.drafts }, club, learn };
  carry(both); // Two halves of one old lesson may have come from two files.
  return both;
}

/** Drops what is in memory. clearEverything in clear.ts removes the saved copy, and nothing is saved
    again until somebody does something. */
export function forgetProgress(): void { cache = null; }

/* ------------------------------------------------------------ how it looks */

export const getStill = (): boolean => load().still;
export function setStill(on: boolean): void { load().still = on; save(); }
export const getDetail = (): Detail => load().detail;
export function setDetail(detail: Detail): void { load().detail = detail; save(); }

/* ------------------------------------------------------------ Learn */

export const learnPassed = (id: string): boolean => id in load().learn.passed;
export const learnPassedIds = (): string[] => Object.entries(load().learn.passed).sort((a, b) => (a[1] < b[1] ? -1 : 1)).map(([id]) => id);
export const learnStep = (id: string): number => load().learn.steps[id] ?? 0;
export function setLearnStep(id: string, step: number): void { load().learn.steps[id] = step; save(); }
export const learnDraft = (id: string, part: LearnPart): string | null => load().learn.drafts[`${id}/${part}`] ?? null;
/** False when the code is not kept, because it is far too long or the browser would not save it. */
export function setLearnDraft(id: string, part: LearnPart, code: string | null): boolean {
  const { drafts } = load().learn;
  if (code === null) delete drafts[`${id}/${part}`];
  else if (code.length <= MAX_DRAFT) drafts[`${id}/${part}`] = code;
  save();
  return saved && (code === null || code.length <= MAX_DRAFT);
}
/** Their own code, put aside when they looked at an answer or started again. */
export const learnMine = (id: string, part: LearnPart): string | null => load().learn.drafts[`${id}/${part}/mine`] ?? null;
export function setLearnMine(id: string, part: LearnPart, code: string | null): void {
  const { drafts } = load().learn;
  if (code === null) delete drafts[`${id}/${part}/mine`]; else if (code.length <= MAX_DRAFT) drafts[`${id}/${part}/mine`] = code;
  save();
}
export const learnSkipped = (id: string): readonly Skippable[] => load().learn.skipped[id] ?? [];
export function setLearnSkipped(id: string, part: Skippable, on: boolean): void {
  const { skipped } = load().learn, rest = (skipped[id] ?? []).filter((p) => p !== part);
  if (on) rest.push(part);
  if (rest.length) skipped[id] = rest; else delete skipped[id];
  save();
}
/** True the first time. */
export function markLearnPassed(id: string): boolean {
  const { passed } = load().learn;
  if (passed[id]) return false;
  passed[id] = new Date().toISOString();
  save();
  return true;
}
/** The one lesson to do next: the one they are in the middle of, or the first they have not passed. */
export function nextLearn(): { id: string; begun: boolean } | null {
  const { passed, steps, skipped } = load().learn;
  const all = course.lessons.filter((l) => l.ready && !passed[l.id]);
  // A lesson they chose to skip waits until the others are done.
  const later = (id: string) => skipped[id]?.includes('build') ?? false, ahead = all.filter((l) => !later(l.id)), open = ahead.length ? ahead : all;
  const begun = open.find((l) => (steps[l.id] ?? 0) > 0);
  const next = begun ?? open[0];
  return next ? { id: next.id, begun: !!begun || Object.keys(passed).length + Object.keys(skipped).length > 0 } : null;
}

const BREAK_MS = 3 * 24 * 60 * 60 * 1000;
/** Notes that a lesson was opened. True when it has been three days or more since the last one. */
export function openedAfterBreak(now = new Date()): boolean {
  const { club, learn } = load();
  const last = learn.lastOpened ?? club.lastOpened;
  const away = last !== null && now.getTime() - Date.parse(last) >= BREAK_MS;
  club.lastOpened = learn.lastOpened = now.toISOString();
  save();
  return away;
}
