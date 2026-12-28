import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { judge } from '../../src/club/run';
import type { Activity, Scene } from '../../src/club/types';
import { readAnswers } from './answers';

/* The same job, written by many different people. Every answer that does the job passes, whatever it looks
   like, and every mistake hears something true about its own run. The answers are in tests/answers. */

const ROOT = new URL('../../content/learn/', import.meta.url).pathname;

export function answers(only: (n: number) => boolean): void {
  for (const dir of readdirSync(ROOT).filter((d) => /^\d\d-/.test(d) && only(Number(d.slice(0, 2))))) {
    const lesson = JSON.parse(readFileSync(`${ROOT}${dir}/lesson.json`, 'utf8')) as { scene: Scene; change: Activity; build: Activity };
    const all = readAnswers(dir, { change: lesson.change.code, build: lesson.build.code });
    describe(dir, () => {
      for (const which of ['change', 'build'] as const) {
        const mine = all.filter((a) => a.part === which), activity = lesson[which];
        it(`${which}: has at least 8 correct answers and 8 mistakes, no two the same`, () => {
          for (const wrong of [false, true]) expect(new Set(mine.filter((a) => (a.kind === 'mistake') === wrong).map((a) => a.source)).size).toBeGreaterThanOrEqual(8);
        });
        for (const a of mine) {
          it(`${which}, ${a.kind}: ${a.name}`, () => {
            const v = judge(a.source, lesson.scene, activity, readFileSync(`${ROOT}${dir}/${activity.code}`, 'utf8'));
            const heard = v.help ? [v.help.say, v.help.why, v.help.attempt].filter(Boolean).join(' ') : v.idea ?? '';
            expect(v.passed ? 'right' : v.works ? 'own way' : 'mistake', heard).toBe(a.kind);
            expect(heard, 'a number was not filled in').not.toMatch(/\{\w+\}/);
            if (a.kind !== 'right') { expect(a.says, 'needs a says: line').toBeTruthy(); expect(heard).toContain(a.says); }
          });
        }
      }
    });
  }
}
