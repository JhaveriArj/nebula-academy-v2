import { describe, expect, it } from 'vitest';
import course from '../content/learn/course.json';
import moved from '../content/learn/moved.json';
import { currentHash, parseHash } from '../src/ui/router';

describe('old addresses', () => {
  const ids = course.lessons.map((l) => l.id);
  it('every lesson the site has ever had opens a lesson', () => {
    expect(Object.keys(moved)).toHaveLength(52);
    for (const old of Object.keys(moved)) {
      const hash = `#/${old.startsWith('club-') ? 'club' : 'lesson'}/${old}`;
      expect(parseHash(hash).name).toBe('learn');
      expect(ids, hash).toContain(parseHash(hash).param);
      expect(currentHash(hash)).toBe(`#/learn/${parseHash(hash).param}`);
    }
  });
  it.each([['#/chart', '#/learn'], ['#/club', '#/learn'], ['#/lesson', '#/learn'], ['#/match', '#/drive/scored-run'], ['#/play', '#/drive'], ['#/run', '#/'], ['#/mentor/0', '#/mentor'], ['#/mentor/5', '#/mentor']])('%s is now %s', (old, now) => {
    expect(currentHash(old)).toBe(now);
    expect(parseHash(now).name).not.toBe('notfound');
  });
  it('leaves today\'s addresses alone', () => {
    for (const hash of ['', '#/', '#/learn', `#/learn/${ids[0]}`, '#/drive', '#/drive/scored-run', '#/mentor', '#/mentor/club', '#/progress', '#/class/ABC234']) expect(currentHash(hash)).toBeNull();
  });
});
