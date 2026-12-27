import autoBase from '../../../content/arena/presets/auto.java?raw';
import driver from '../../../content/arena/driver.java?raw';
import turretDriver from '../../../content/arena/driver-turret.java?raw';
import words from '../../../content/arena/presets/presets.json';
import type { Spec } from '../../sim/arena/builds';

/* The programs you pick before a match. Each one is real Java: the same file you can open in the Code Lab. */

export type AutoId = 'park' | 'one' | 'two' | 'collect' | 'none' | 'mine';
export type DriveId = 'beginner' | 'standard' | 'pro' | 'field' | 'mine';
export const AUTOS = words.autos as readonly { id: AutoId; name: string; says: string; plan: string[]; path: string[]; floor?: boolean }[];
export const DRIVING = words.driving as unknown as readonly { id: DriveId; name: string; says: string; help: boolean; slide: boolean; set: Record<string, string> }[];

const PLAN = /( {8}\/\/ The plan\.[^\n]*\n)[\s\S]*?(\n {4}\}\n)/;
/** An autonomous program that does these lines. */
export function autoWith(plan: readonly string[], name = 'Nebula auto'): string {
  return autoBase.replace(PLAN, (_, top: string, end: string) => top + plan.map((l) => (l ? `        ${l}` : '')).join('\n') + end).replace('"Nebula auto"', JSON.stringify(name));
}
export const autoJava = (id: AutoId): string => { const a = AUTOS.find((x) => x.id === id) ?? AUTOS[1]!; return autoWith(a.plan, a.name); };

/** Changes a number at the top of a program. */
const put = (java: string, name: string, value: string): string => java.replace(new RegExp(`( (?:double|int|boolean) ${name} = )[^;]+;`), `$1${value};`);
export function driveJava(id: DriveId, spec: Pick<Spec, 'drive' | 'turret'>): string {
  const d = DRIVING.find((x) => x.id === id) ?? DRIVING[1]!;
  let java = spec.turret ? turretDriver : driver;
  if (spec.drive === 'tank') java = put(java, 'canSlide', 'false');
  for (const [name, value] of Object.entries(d.set)) java = put(java, name, value);
  return java;
}
