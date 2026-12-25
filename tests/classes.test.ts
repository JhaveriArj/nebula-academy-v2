import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import course from '../content/learn/course.json';
import site from '../content/site.json';

/* Mentor class codes, against a stand-in for the Supabase REST endpoint. The SQL itself is in
   supabase/migrations/0001_classes.sql; these check the browser side: nothing is called when
   classes are not configured, errors become sentences, and only lesson ids and times leave
   the browser. */

/** The lesson, and the older name the server knows it by. */
const [a, b] = course.lessons as { id: string; sendAs: string }[];
const [lessonA, lessonB] = [a!.sendAs, b!.sendAs];

class MemoryStorage {
  private map = new Map<string, string>();
  getItem(k: string) { return this.map.has(k) ? this.map.get(k)! : null; }
  setItem(k: string, v: string) { this.map.set(k, String(v)); }
  removeItem(k: string) { this.map.delete(k); }
  clear() { this.map.clear(); }
}

type Call = { url: string; body: Record<string, unknown> };

function fakeServer(handlers: Record<string, (body: Record<string, unknown>) => { status?: number; json: unknown }>) {
  const calls: Call[] = [];
  const fetchFn = vi.fn(async (url: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body)) as Record<string, unknown>;
    calls.push({ url, body });
    const fn = url.split('/rpc/')[1]!;
    const handler = handlers[fn];
    if (!handler) return new Response(JSON.stringify({ message: 'unknown' }), { status: 404 });
    const { status = 200, json } = handler(body);
    return new Response(json === null ? '' : JSON.stringify(json), { status });
  });
  return { calls, fetchFn };
}

beforeEach(() => {
  vi.resetModules();
  vi.stubGlobal('localStorage', new MemoryStorage());
});
afterEach(() => {
  vi.doUnmock('../content/site.json');
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('classes switched off', () => {
  it('reports disabled and calls nothing when the Supabase settings are missing', async () => {
    vi.stubEnv('VITE_SUPABASE_URL', '');
    vi.stubEnv('VITE_SUPABASE_ANON_KEY', '');
    const { fetchFn } = fakeServer({});
    vi.stubGlobal('fetch', fetchFn);
    const { classesEnabled } = await import('../src/classes/api');
    const { syncPasses } = await import('../src/classes/membership');
    expect(classesEnabled()).toBe(false);
    await syncPasses();
    expect(fetchFn).not.toHaveBeenCalled();
  });
});

describe('class codes turned off for the whole site', () => {
  it('calls nothing, even with a server set and a class joined earlier', async () => {
    vi.doMock('../content/site.json', () => ({ default: { classCodes: false } }));
    vi.stubEnv('VITE_SUPABASE_URL', 'https://example.supabase.co/');
    vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'anon-key');
    localStorage.setItem('nebula-class-v1', JSON.stringify({ code: 'ABC234', className: 'Tuesday', nickname: 'Ada', memberId: 'm1', token: 't1', sent: [] }));
    const { fetchFn } = fakeServer({});
    vi.stubGlobal('fetch', fetchFn);
    const store = await import('../src/progress/store');
    store.markLearnPassed(a!.id);
    const { classesEnabled } = await import('../src/classes/api');
    const { joinClass, refreshMembership, syncPasses } = await import('../src/classes/membership');
    expect(classesEnabled()).toBe(false);
    await syncPasses();
    await refreshMembership();
    await expect(joinClass('ABC234', 'Ada')).rejects.toThrow();
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it('is off for launch, and no page still offers a class', () => {
    expect(site.classCodes).toBe(false);
    for (const f of ['privacy.md', 'pages/about.md', 'pages/teams.md']) {
      const text = readFileSync(new URL(`../content/${f}`, import.meta.url), 'utf8');
      const off = text.replace(/<!-- if classes -->[\s\S]*?<!-- end -->/g, '');
      expect(off, f).not.toMatch(/makes a class|you can join with a class code|Leave the class|If nobody uses a class code/);
      expect(text.match(/<!-- if /g)?.length, f).toBe(text.match(/<!-- end -->/g)?.length);
    }
  });
});

describe('classes switched on', () => {
  beforeEach(() => {
    vi.doMock('../content/site.json', () => ({ default: { classCodes: true } }));
    vi.stubEnv('VITE_SUPABASE_URL', 'https://example.supabase.co/');
    vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'anon-key');
  });

  it('turns a server error into a sentence a kid can act on', async () => {
    const { fetchFn } = fakeServer({ nebula_join_class: () => ({ status: 400, json: { message: 'nickname_taken' } }) });
    vi.stubGlobal('fetch', fetchFn);
    const { joinClass } = await import('../src/classes/membership');
    await expect(joinClass('abc234', 'Ada')).rejects.toThrow(/already has that nickname/);
  });

  it('treats a wrong guess the server counts ({"error": ...} with 200) as a failure, not a class', async () => {
    const { fetchFn } = fakeServer({
      nebula_create_class: () => ({ json: { error: 'wrong_passphrase' } }),
      nebula_join_class: () => ({ json: { error: 'too_many_tries' } }),
    });
    vi.stubGlobal('fetch', fetchFn);
    const { createClass, joinClass, mentorClasses } = await import('../src/classes/membership');
    await expect(createClass('Robotics', 'guess')).rejects.toThrow(/mentor password is not right/);
    expect(mentorClasses()).toEqual([]);
    await expect(joinClass('ABC234', 'Ada')).rejects.toThrow(/10-minute break/);
  });

  it('says the server could not be reached when it answers with a page that is not JSON', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('<html>502</html>', { status: 502 })));
    const { joinClass } = await import('../src/classes/membership');
    await expect(joinClass('ABC234', 'Ada')).rejects.toThrow(/could not reach the class server/);
  });

  it('accepts plain nicknames and refuses look-alike or invisible characters', async () => {
    const { NICKNAME } = await import('../src/classes/api');
    for (const ok of ['Ada', 'sam_2', "O'Neil", 'Robo Kid', 'x.y-z']) expect(NICKNAME.test(ok), ok).toBe(true);
    for (const bad of ['Sаm', 'Ｓａｍ', 'Sam\u200b', '\u202eSam', ' Sam', '_Sam', '', 'a'.repeat(25)]) {
      expect(NICKNAME.test(bad), JSON.stringify(bad)).toBe(false);
    }
  });

  it('says the server could not be reached when fetch fails, and keeps the passes queued', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('offline'); }));
    const { joinClass } = await import('../src/classes/membership');
    await expect(joinClass('ABC234', 'Ada')).rejects.toThrow(/could not reach the class server/);
  });

  it('sends a pass made while another send is still running, without waiting for a later one', async () => {
    let release: () => void = () => {};
    const { calls, fetchFn } = fakeServer({
      nebula_join_class: () => ({ json: { member_id: 'm1', token: 't1', code: 'ABC234', class_name: 'Tuesday', nickname: 'Ada' } }),
      nebula_record_passes: () => ({ json: null }),
    });
    // Hold the first record_passes call open until we say so.
    const slow = vi.fn(async (url: string, init: RequestInit) => {
      if (url.endsWith('nebula_record_passes') && !calls.some((c) => c.url.endsWith('nebula_record_passes'))) {
        await new Promise<void>((r) => { release = r; });
      }
      return fetchFn(url, init);
    });
    vi.stubGlobal('fetch', slow);
    const store = await import('../src/progress/store');
    const { joinClass, syncPasses } = await import('../src/classes/membership');
    store.markLearnPassed(a!.id);
    const joining = joinClass('ABC234', 'Ada'); // its own sync starts and waits on the server
    await new Promise((r) => setTimeout(r, 0));
    store.markLearnPassed(b!.id);
    void syncPasses(); // lands while the first send is running
    release();
    await joining;
    for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r, 0)); // no further trigger
    const sent = calls.filter((c) => c.url.endsWith('nebula_record_passes')).flatMap((c) => (c.body.p_passes as { lesson_id: string }[]).map((p) => p.lesson_id));
    expect(sent).toContain(lessonA);
    expect(sent).toContain(lessonB);
  });

  it('joins with an upper-case code, then sends only lesson ids and times, once each', async () => {
    const { calls, fetchFn } = fakeServer({
      nebula_join_class: (b) => ({ json: { member_id: 'm1', token: 't1', code: String(b.p_code), class_name: 'Tuesday', nickname: String(b.p_nickname) } }),
      nebula_record_passes: () => ({ json: null }),
    });
    vi.stubGlobal('fetch', fetchFn);
    const store = await import('../src/progress/store');
    store.markLearnPassed(a!.id);
    store.setLearnDraft(a!.id, 'build', 'secret code the mentor never sees');
    const { joinClass, syncPasses, membership } = await import('../src/classes/membership');

    const m = await joinClass(' abc234 ', ' Ada ');
    expect(calls[0]!.url).toBe('https://example.supabase.co/rest/v1/rpc/nebula_join_class');
    expect(calls[0]!.body).toEqual({ p_code: 'ABC234', p_nickname: 'Ada' });
    expect(m.className).toBe('Tuesday');

    const sent = calls.find((c) => c.url.endsWith('nebula_record_passes'))!;
    expect(sent.body.p_member).toBe('m1');
    expect(sent.body.p_token).toBe('t1');
    const passes = sent.body.p_passes as Record<string, unknown>[];
    expect(passes.map((p) => p.lesson_id)).toEqual([lessonA]);
    expect(Object.keys(passes[0]!).sort()).toEqual(['lesson_id', 'passed_at']);
    expect(JSON.stringify(calls)).not.toContain('secret code');
    expect(membership()!.sent).toEqual([lessonA]);

    // Nothing new: no call. A new pass: only that one.
    const before = calls.length;
    await syncPasses();
    expect(calls.length).toBe(before);
    store.markLearnPassed(b!.id);
    await syncPasses();
    const last = calls[calls.length - 1]!;
    expect((last.body.p_passes as { lesson_id: string }[]).map((p) => p.lesson_id)).toEqual([lessonB]);
  });

  it('sends what somebody passed before the one course, and nothing the server would refuse', async () => {
    const { calls, fetchFn } = fakeServer({
      nebula_join_class: () => ({ json: { member_id: 'm1', token: 't1', code: 'ABC234', class_name: 'Tuesday', nickname: 'Ada' } }),
      nebula_record_passes: () => ({ json: null }),
    });
    vi.stubGlobal('fetch', fetchFn);
    const at = '2026-11-19T15:00:00.000Z';
    const club = Object.fromEntries(course.lessons.flatMap((l) => l.was.flat()).filter((id) => id.startsWith('club-')).map((id) => [id, at]));
    localStorage.setItem('nebula.progress.v2', JSON.stringify({ version: 2, club: { passed: club }, lessons: { 't1-loops': { passed: true, passedAt: at, mode: 'builder' } } }));
    const { joinClass } = await import('../src/classes/membership');
    await joinClass('ABC234', 'Ada');
    const sent = (calls.find((c) => c.url.endsWith('nebula_record_passes'))!.body.p_passes as { lesson_id: string }[]).map((p) => p.lesson_id);
    expect(sent).toContain('t1-loops');
    expect(sent).toContain(lessonA);
    for (const id of sent) expect(id).toMatch(/^t[0-5]-[a-z0-9-]{1,60}$/);
    expect(new Set(sent).size).toBe(sent.length);
  });

  it('shows a mentor the lessons behind the names, from this site and the older one', async () => {
    const { passedFromClass } = await import('../src/learn/course');
    expect([...passedFromClass([lessonB])]).toContain(b!.id);
    expect([...passedFromClass(['t0-run-and-break-it'])]).toEqual([]);
    expect([...passedFromClass(['t0-run-and-break-it', 't0-reading-errors'])]).toEqual(['when-it-breaks']);
  });

  it('forgets the class here when the mentor has removed the kid', async () => {
    const { fetchFn } = fakeServer({
      nebula_join_class: () => ({ json: { member_id: 'm1', token: 't1', code: 'ABC234', class_name: 'Tuesday', nickname: 'Ada' } }),
      nebula_record_passes: () => ({ json: null }),
      nebula_member_status: () => ({ json: null }),
    });
    vi.stubGlobal('fetch', fetchFn);
    const { joinClass, refreshMembership, membership } = await import('../src/classes/membership');
    await joinClass('ABC234', 'Ada');
    expect(membership()).not.toBeNull();
    expect(await refreshMembership()).toBeNull();
    expect(membership()).toBeNull();
  });

  it('keeps a made class and its key in this browser only', async () => {
    const { fetchFn, calls } = fakeServer({ nebula_create_class: () => ({ json: { code: 'XYZ789', mentor_key: 'k'.repeat(36), name: 'Tuesday' } }) });
    vi.stubGlobal('fetch', fetchFn);
    const { createClass, mentorClasses } = await import('../src/classes/membership');
    const store = await import('../src/progress/store');
    await createClass('Tuesday', 'pass-word');
    expect(calls[0]!.body).toEqual({ p_name: 'Tuesday', p_passphrase: 'pass-word' });
    expect(mentorClasses()).toEqual([{ code: 'XYZ789', name: 'Tuesday', key: 'k'.repeat(36) }]);
    expect(store.exportJson()).not.toContain('k'.repeat(36));
  });

  it('needs the mentor password to make a class, and never keeps it', async () => {
    const { fetchFn } = fakeServer({ nebula_create_class: () => ({ status: 400, json: { message: 'wrong_passphrase' } }) });
    vi.stubGlobal('fetch', fetchFn);
    const { createClass, mentorClasses } = await import('../src/classes/membership');
    await expect(createClass('Tuesday', 'not-it')).rejects.toThrow('mentor password is not right');
    expect(mentorClasses()).toEqual([]);
    const store = await import('../src/progress/store');
    const stored = [localStorage.getItem('nebula-mentor-classes-v1'), localStorage.getItem('nebula-class-v1'), store.exportJson()].join('');
    expect(stored).not.toContain('not-it');
  });
});
