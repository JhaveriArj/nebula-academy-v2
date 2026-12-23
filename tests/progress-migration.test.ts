import { beforeEach, describe, expect, it, vi } from 'vitest';
import clubPath from '../content/club/path.json';
import { pathway } from '../src/content/loader';

const A = pathway.tiers[0]!.lessons[0]!.id;
const B = pathway.tiers[2]!.lessons[1]!.id;
const C = clubPath.path[0]!.id;
const D = clubPath.path[2]!.id;

/** A save exactly as the last version 1 build wrote it. */
const OLD = {
  version: 1, savedAt: '2026-11-20T16:00:00.000Z', mode: 'explorer', modeChosen: true, bigType: true, appearance: 'dark',
  lessons: { [A]: { passed: true, passedAt: '2026-11-19T15:00:00.000Z', mode: 'explorer' }, [B]: { passed: false, passedAt: null, mode: 'explorer' } },
  drafts: { [A]: 'class One {}', [B]: 'class Two {}' },
};

let disk: Map<string, string>;
const fresh = async () => { vi.resetModules(); return import('../src/progress/store'); };

beforeEach(() => {
  disk = new Map();
  vi.stubGlobal('localStorage', { getItem: (k: string) => disk.get(k) ?? null, setItem: (k: string, v: string) => void disk.set(k, v) });
});

describe('moving a version 1 save to version 2', () => {
  it('keeps every field, and leaves the old save alone', async () => {
    const before = JSON.stringify(OLD);
    disk.set('nebula.progress.v1', before);
    const store = await fresh();
    const now = store.load();
    expect(now).toMatchObject({ version: 2, mode: 'explorer', modeChosen: true, bigType: true, appearance: 'dark', lessons: OLD.lessons, drafts: OLD.drafts });
    store.markClubPassed(C);
    expect(disk.get('nebula.progress.v1')).toBe(before);
    expect(JSON.parse(disk.get('nebula.progress.v2')!)).toMatchObject({ version: 2, lessons: OLD.lessons, drafts: OLD.drafts });
  });

  it('uses the version 2 save once there is one', async () => {
    disk.set('nebula.progress.v1', JSON.stringify(OLD));
    (await fresh()).markClubPassed(C);
    const again = await fresh();
    expect(again.clubPassed(C)).toBe(true);
    expect(again.isPassed(A)).toBe(true);
  });

  it('loads a file exported by version 1 without losing Club Path progress', async () => {
    const store = await fresh();
    store.markClubPassed(C);
    store.setClubDraft(C, 'build', 'mine');
    expect(store.importJson(JSON.stringify(OLD))).toEqual({ ok: true });
    expect(store.isPassed(A)).toBe(true);
    expect(store.getDraft(B)).toBe('class Two {}');
    expect(store.clubPassed(C)).toBe(true);
    expect(store.clubDraft(C, 'build')).toBe('mine');
  });

  it('survives an export and import with nothing changed', async () => {
    const store = await fresh();
    store.importJson(JSON.stringify(OLD));
    store.markClubPassed(D);
    store.setClubStep(C, 4);
    store.setClubDraft(C, 'change', 'half');
    const file = store.exportJson();
    disk.clear();
    const other = await fresh();
    expect(other.importJson(file)).toEqual({ ok: true });
    const { savedAt: _a, ...x } = JSON.parse(file) as Record<string, unknown>;
    const { savedAt: _b, ...y } = JSON.parse(other.exportJson()) as Record<string, unknown>;
    expect(y).toEqual(x);
  });

  it('turns down a file from a version it does not know', async () => {
    expect((await fresh()).importJson('{"version":3}').ok).toBe(false);
  });
});

describe('the club record', () => {
  it('drops anything it does not recognise', async () => {
    const { normalise } = await fresh();
    const file = normalise({ version: 2, club: { passed: { [C]: 'soon', nope: '2026-01-01T00:00:00Z' }, steps: { [C]: 99, [D]: 2 }, drafts: { [`${C}/other`]: 'x', [`${C}/build`]: 'y' }, lastOpened: 5 } });
    expect(file.club).toEqual({ passed: {}, steps: { [D]: 2 }, drafts: { [`${C}/build`]: 'y' }, lastOpened: null });
  });

  it('keeps the earlier pass and the later step when two saves meet', async () => {
    const { mergeProgress, normalise } = await fresh();
    const one = normalise({ club: { passed: { [C]: '2026-12-03T00:00:00Z' }, steps: { [D]: 2 } } });
    const two = normalise({ club: { passed: { [C]: '2026-12-01T00:00:00Z' }, steps: { [D]: 1 } } });
    expect(mergeProgress(one, two).club).toMatchObject({ passed: { [C]: '2026-12-01T00:00:00Z' }, steps: { [D]: 2 } });
  });

  it('offers a review question only after three days away', async () => {
    const { openedAfterBreak } = await fresh();
    expect(openedAfterBreak(new Date('2026-12-01T10:00:00Z'))).toBe(false);
    expect(openedAfterBreak(new Date('2026-12-03T10:00:00Z'))).toBe(false);
    expect(openedAfterBreak(new Date('2026-12-06T10:00:00Z'))).toBe(true);
    expect(openedAfterBreak(new Date('2026-12-06T10:05:00Z'))).toBe(false);
  });
});
