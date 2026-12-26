import type { LearnLesson } from '../../learn/types';
import { FIELD_CM } from '../field';
import type { RuleSet } from './rules';
import type { Setup } from './world';

/** Sets the arena out for a lesson's program: the same spot on the floor, or the one the lesson asks for. */
export function lessonSetup({ scene, end }: LearnLesson): Setup & { rules: RuleSet } {
  const at = end.arena?.start ?? scene.start;
  return {
    // A ball that rolls into a GARDEN by itself is not something the lesson's program did.
    rules: 'quick',
    ...(end.arena?.balls ? {} : { bare: true, loose: [] }), preload: scene.robot === 'club' ? 4 : 0,
    start: { x: (at.x - FIELD_CM / 2) / 100, z: (FIELD_CM / 2 - at.y) / 100, heading: ((at.headingDeg ?? 0) * Math.PI) / 180 },
  };
}
