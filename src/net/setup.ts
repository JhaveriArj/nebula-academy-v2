import { STOCK } from '../sim/arena/builds';
import { setupFor, type Picks } from '../sim/arena/rounds';
import type { Play } from './talk';

/* One real match, set up the same way in both browsers. The player whose browser runs it is red, and their friend is blue. */

/** Collect first needs its balls on the floor. */
const onFloor = (auto: string) => auto === 'collect';
export const ROUND = 'full';
export function picksOf(p: Play): Picks {
  return { make: p.host.spec.make, make2: p.guest.spec.make, spec: p.host.spec, spec2: p.guest.spec, level: 'medium', side: 'red', size: 1, two: 'against', seed: p.seed,
    ...(onFloor(p.host.auto) ? { floor: true } : {}), ...(onFloor(p.guest.auto) ? { floor2: true } : {}) };
}
/** The same field with the friend's robot counted first, because every screen calls the first robot "You". */
export function turned(p: Play): ReturnType<typeof setupFor> {
  const { who: _, mind: _m, floor, ...s } = setupFor(ROUND, picksOf(p)), them = s.others![0]!;
  return { ...s, seed: p.seed, who: 'blue', spec: them.spec ?? STOCK.quick, start: them.start, ...(them.floor ? { floor: true } : {}), people: [],
    others: [{ who: 'red', spec: s.spec ?? STOCK.quick, start: s.start!, ...(floor ? { floor: true } : {}) }] };
}
