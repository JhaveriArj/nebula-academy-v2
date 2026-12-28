import { beforeEach, describe, expect, it, vi } from 'vitest';
import course from '../content/learn/course.json';

/* Saves in the exact shape older versions of the site wrote them. */
const at = (day: number) => `2026-11-${String(day).padStart(2, '0')}T16:00:00.000Z`;

/** Version 1: the 42 lessons and nothing else. */
const V1 = {
  version: 1, savedAt: at(20), mode: 'explorer', modeChosen: true, bigType: true, appearance: 'dark',
  lessons: {
    't0-hello-robot': { passed: true, passedAt: at(10), mode: 'explorer' },
    't0-run-and-break-it': { passed: true, passedAt: at(11), mode: 'explorer' },
    't1-if-else': { passed: false, passedAt: null, mode: 'explorer' },
  },
  drafts: { 't0-hello-robot': 'class One {}', 't1-if-else': 'class Two {}' },
};
/** Version 2 before the one course: ten lessons beside the 42. */
const V2 = {
  ...V1, version: 2, still: true, detail: 'medium',
  club: { passed: { 'club-03-when-it-breaks': at(21), 'club-06-make-a-decision': at(22) }, steps: { 'club-07-keep-checking': 3 }, drafts: { 'club-07-keep-checking/build': 'mine' }, lastOpened: at(22) },
};

let disk: Map<string, string>;
const fresh = async () => { vi.resetModules(); return import('../src/progress/store'); };
const put = (key: 'v1' | 'v2', save: unknown) => disk.set(`nebula.progress.${key}`, JSON.stringify(save));

beforeEach(() => {
  disk = new Map();
  vi.stubGlobal('localStorage', { getItem: (k: string) => disk.get(k) ?? null, setItem: (k: string, v: string) => void disk.set(k, v), removeItem: (k: string) => void disk.delete(k) });
});

describe('a save from the 42 lessons', () => {
  it('counts what was passed, and leaves the old save alone', async () => {
    put('v1', V1);
    const before = disk.get('nebula.progress.v1');
    const store = await fresh();
    expect(store.learnPassed('make-it-move')).toBe(true);
    expect(store.load().learn.passed['make-it-move']).toBe(at(10));
    expect(store.learnPassed('make-a-decision')).toBe(false);
    expect(store.load()).toMatchObject({ bigType: true, appearance: 'dark', drafts: V1.drafts });
    store.markLearnPassed('read-it-like-a-story');
    expect(disk.get('nebula.progress.v1')).toBe(before);
    expect(JSON.parse(disk.get('nebula.progress.v2')!).lessons['t0-hello-robot'].passed).toBe(true);
  });

  it('does not count a lesson when only half of its ideas were covered', async () => {
    put('v1', V1);
    expect((await fresh()).learnPassed('when-it-breaks')).toBe(false);
    put('v1', { ...V1, lessons: { ...V1.lessons, 't0-reading-errors': { passed: true, passedAt: at(12), mode: 'explorer' } } });
    expect((await fresh()).learnPassed('when-it-breaks')).toBe(true);
  });

  it('starts them at the right place: the next lesson they have not done', async () => {
    put('v1', V1);
    expect((await fresh()).nextLearn()).toEqual({ id: 'read-it-like-a-story', begun: true });
  });
});

describe('a save from the ten lessons', () => {
  it('counts each one, with its date, and keeps the settings', async () => {
    put('v2', V2);
    const store = await fresh();
    expect(store.load().learn.passed).toMatchObject({ 'when-it-breaks': at(21), 'make-a-decision': at(22), 'make-it-move': at(10) });
    expect(store.load()).toMatchObject({ still: true, detail: 'medium', club: V2.club });
  });

  it('somebody who finished all ten has all of them in the course', async () => {
    const ten = [...new Set(course.lessons.flatMap((l) => l.was.flat()).filter((id) => id.startsWith('club-')))];
    expect(ten).toHaveLength(10);
    put('v2', { version: 2, club: { passed: Object.fromEntries(ten.map((id) => [id, at(3)])) } });
    // Lesson 16 joins two of the ten, so it counts as well.
    expect((await fresh()).learnPassedIds()).toHaveLength(11);
  });

  it('prefers the version 2 save when there are both', async () => {
    put('v1', V1); put('v2', { version: 2, club: {} });
    expect((await fresh()).learnPassedIds()).toEqual([]);
  });
});

describe('files', () => {
  it('loads an old file without losing what is here', async () => {
    const store = await fresh();
    store.markLearnPassed('drive-it-yourself');
    store.setLearnDraft('keep-checking', 'build', 'here');
    expect(store.importJson(JSON.stringify(V2))).toEqual({ ok: true });
    expect(store.learnPassedIds().sort()).toEqual(['drive-it-yourself', 'make-a-decision', 'make-it-move', 'when-it-breaks']);
    expect(store.learnDraft('keep-checking', 'build')).toBe('here');
  });

  it('puts together two files that each hold half of a lesson', async () => {
    const store = await fresh();
    const half = (id: string) => JSON.stringify({ version: 1, lessons: { [id]: { passed: true, passedAt: at(1) } } });
    store.importJson(half('t0-run-and-break-it'));
    expect(store.learnPassed('when-it-breaks')).toBe(false);
    store.importJson(half('t0-reading-errors'));
    expect(store.learnPassed('when-it-breaks')).toBe(true);
  });

  it('survives an export and import with nothing changed', async () => {
    put('v2', V2);
    const store = await fresh();
    store.markLearnPassed('turn-and-stop');
    store.setLearnStep('keep-checking', 2);
    store.setLearnDraft('keep-checking', 'small', 'half');
    const file = store.exportJson();
    disk.clear();
    const other = await fresh();
    expect(other.importJson(file)).toEqual({ ok: true });
    const { savedAt: _a, ...x } = JSON.parse(file) as Record<string, unknown>;
    const { savedAt: _b, ...y } = JSON.parse(other.exportJson()) as Record<string, unknown>;
    expect(y).toEqual(x);
  });

  it('keeps the earlier pass and the later step when two saves meet', async () => {
    const { mergeProgress, normalise } = await fresh();
    const one = normalise({ learn: { passed: { 'make-it-move': at(9) }, steps: { 'turn-and-stop': 2 } }, lessons: V1.lessons });
    const two = normalise({ learn: { passed: { 'make-it-move': at(4) }, steps: { 'turn-and-stop': 1 } }, lessons: { 't0-hello-robot': { passed: false, passedAt: null } } });
    const both = mergeProgress(one, two);
    expect(both.learn).toMatchObject({ passed: { 'make-it-move': at(4) }, steps: { 'turn-and-stop': 2 } });
    expect(both.lessons['t0-hello-robot']!.passed).toBe(true);
  });

  it('turns down a file from a version it does not know, and one that is not a save', async () => {
    const store = await fresh();
    expect(store.importJson('{"version":3}').ok).toBe(false);
    expect(store.importJson('hello').ok).toBe(false);
  });
});

describe('a loaded file cannot do harm', () => {
  it('ignores __proto__ and constructor keys, so nothing is polluted', async () => {
    const { normalise } = await fresh();
    const evil = JSON.parse(`{"version":1,"__proto__":{"polluted":true},"lessons":{"__proto__":{"passed":true},"constructor":{"passed":true},"t0-hello-robot":{"passed":true,"passedAt":"${at(1)}","__proto__":{"x":1}}},"drafts":{"__proto__":"code"},"learn":{"passed":{"__proto__":"${at(1)}"}}}`);
    const file = normalise(evil);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect(Object.keys(file.lessons)).toEqual(['t0-hello-robot']);
    expect(Object.keys(file.lessons['t0-hello-robot']!)).toEqual(['passed', 'passedAt']);
    expect(Object.keys(file.learn.passed)).toEqual(['make-it-move']);
  });

  it('drops dates, steps and names it does not recognise', async () => {
    const { normalise } = await fresh();
    const file = normalise({ appearance: 'purple', learn: { passed: { 'make-it-move': '<img src=x>', nope: at(1) }, steps: { 'make-it-move': 99, 'turn-and-stop': 2 }, drafts: { 'make-it-move/other': 'x', 'make-it-move/build': 'y' }, lastOpened: 5 } });
    expect(file.learn).toEqual({ passed: {}, steps: { 'turn-and-stop': 2 }, drafts: { 'make-it-move/build': 'y' }, skipped: {}, lastOpened: null });
    expect(file.appearance).toBe('auto');
  });
});

it('offers a review question only after three days away', async () => {
  const { openedAfterBreak } = await fresh();
  const now = (day: number) => new Date(at(day));
  expect([now(1), now(3), now(6), now(6)].map(openedAfterBreak)).toEqual([false, false, true, false]);
});

describe('class codes, which the site used to have', () => {
  it('drops their two old keys and nothing else', async () => {
    put('v1', V1); put('v2', V2);
    disk.set('nebula-class-v1', '{"nickname":"Sam"}'); disk.set('nebula-mentor-classes-v1', '[]'); disk.set('nebula.arena.v1', '{}'); disk.set('other-site', 'x');
    const before = [disk.get('nebula.progress.v1'), disk.get('nebula.progress.v2')];
    (await import('../src/progress/clear')).dropOldKeys();
    expect([...disk.keys()].sort()).toEqual(['nebula.arena.v1', 'nebula.progress.v1', 'nebula.progress.v2', 'other-site']);
    expect([disk.get('nebula.progress.v1'), disk.get('nebula.progress.v2')]).toEqual(before);
  });
});

describe('a save made by the live site of 26 December 2026', () => {
  it('loads with every lesson, step, draft and setting, from the browser and from a file', async () => {
    const live = (await import('./helpers/live-save.json')).default;
    put('v2', live);
    const store = await fresh();
    const same = () => { const now = store.load(); for (const k of ['learn', 'lessons', 'drafts', 'bigType', 'appearance'] as const) expect(now[k], k).toEqual(k === 'learn' ? { ...live.learn, skipped: {} } : (live as unknown as Record<string, unknown>)[k]); };
    same();
    expect(store.learnPassedIds()).toEqual(Object.keys(live.learn.passed));
    const file = store.exportJson();
    store.forgetProgress(); disk.clear();
    expect(store.learnPassedIds()).toEqual([]);
    expect(store.importJson(file).ok).toBe(true);
    same();
  });
});
