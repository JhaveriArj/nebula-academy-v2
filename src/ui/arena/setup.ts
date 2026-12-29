import words from '../../../content/arena/arena.json';
import { arenaSaved, saveArena } from '../../progress/arenaStore';
import { MAKES, readSpec, STOCK, type Make, type Spec } from '../../sim/arena/builds';
import { LEVELS, type Level, type Style } from '../../sim/arena/rival';
import { PLACES, type Partner, type Picks, type Place } from '../../sim/arena/rounds';
import { AUTOS, autoJava, DRIVING, driveJava, type AutoId, type DriveId } from './presets';
import type { Plan } from './stage';

/* What was picked, turned into a match: which robot, which programs, and who else is on the field. */

/** The robot that is set up now. Player 2 has their own. */
export function robotNow(second = false): Spec {
  const s = arenaSaved(), make = MAKES.find((m) => m === (second ? s.make2 : s.make)) ?? 'quick', spec = readSpec(second ? s.spec2 : s.spec);
  return spec && spec.make === make ? spec : STOCK[make];
}
export function setRobot(spec: Spec, second = false): void { saveArena(second ? { spec2: spec, make2: spec.make } : { spec, make: spec.make }); }
/** The three robots that may play Arcade, which is fair only with them as they come. */
export const FAST: readonly Make[] = ['quick', 'steady', 'turret'];
export function fastNow(second = false): Spec { const s = arenaSaved(); return STOCK[FAST.find((m) => m === (second ? s.fast2 : s.fast)) ?? (second ? 'steady' : 'quick')]; }
export const robotWords = (m: Make) => words.robots.find((r) => r.id === m)!;

/** Every program that can be picked for a part of the match. The player's own ones come last. */
export interface Choice { id: string; name: string; says: string; mine: boolean }
export const choices = (kind: 'auto' | 'drive'): Choice[] => [
  ...(kind === 'auto' ? AUTOS : DRIVING).map((p) => ({ id: p.id as string, name: p.name, says: p.says, mine: false })),
  ...arenaSaved().mine.filter((m) => m.kind === kind).map((m) => ({ id: m.id, name: m.name, says: 'Your own program, saved from the Code Lab.', mine: true })),
];
/** The one that is picked, or the usual one when it was deleted. */
export function picked(kind: 'auto' | 'drive', second = false): Choice {
  const s = arenaSaved(), id = kind === 'auto' ? (second ? s.autoPick2 : s.autoPick) : second ? s.drivePick2 : s.drivePick, all = choices(kind);
  return all.find((c) => c.id === id) ?? all.find((c) => c.id === (kind === 'auto' ? 'one' : 'standard'))!;
}
export function javaFor(kind: 'auto' | 'drive', id: string, spec: Spec): string {
  return arenaSaved().mine.find((m) => m.id === id)?.code ?? (kind === 'auto' ? autoJava(id as AutoId) : driveJava(id as DriveId, spec));
}
/** Collect first needs its balls on the floor. */
export const needsFloor = (auto: string): boolean => AUTOS.some((a) => a.id === auto && a.floor);

export const placeNow = (): Place => PLACES.find((p) => p === arenaSaved().place) ?? 'corner';
export function picksNow(): Picks {
  const s = arenaSaved(), spec = robotNow(), spec2 = robotNow(true);
  return {
    make: spec.make, make2: spec2.make, spec, spec2, level: LEVELS.find((l) => l === s.level) ?? 'easy', partner: s.partner as Partner, side: s.side, place: placeNow(), size: s.size, style: s.style as Style,
    ...(s.floor || needsFloor(picked('auto').id) ? { floor: true } : {}), ...(s.ask ? { ask: true } : {}),
  };
}
/** The programs and help that go with what is picked. */
export function programs(spec = robotNow(), spec2 = robotNow(true)): Pick<Plan, 'drive' | 'auto' | 'drive2' | 'auto2' | 'help' | 'slide' | 'help2'> {
  const drive = picked('drive'), drive2 = picked('drive', true), mode = DRIVING.find((d) => d.id === drive.id), mode2 = DRIVING.find((d) => d.id === drive2.id);
  return { drive: javaFor('drive', drive.id, spec), auto: javaFor('auto', picked('auto').id, spec), drive2: javaFor('drive', drive2.id, spec2), auto2: javaFor('auto', picked('auto', true).id, spec2), help: mode?.help ?? false, slide: mode?.slide ?? true, help2: { careful: mode2?.help ?? false, slide: mode2?.slide ?? true } };
}
export const matchPlan = (two?: 'with' | 'against'): Plan => {
  const picks = picksNow();
  // Two people on opposite sides need the other side to have a robot, and two on the same side need a partner.
  return { mode: 'play', id: 'full', picks: { ...picks, ...(two ? { two, size: two === 'with' ? 2 : picks.size === 2 ? 2 : 1 } : {}) }, ...programs() };
};
export const levelName = (l: Level): string => words.levels.find((x) => x.id === l)!.name;
