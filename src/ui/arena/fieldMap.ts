import type { Alliance } from '../../sim/biobuzz';
import { HIVE } from '../../sim/arena/hive';
import { createGame } from '../../sim/arena/game';
import { placeAt, PLACES, type Picks, type Place } from '../../sim/arena/rounds';
import { corners } from '../../sim/arena/record';
import { HEAT, type Shot } from '../../sim/arena/stats';
import { FLOWERS, GARDENS, INNER, loadPhysics, PARKING } from '../../sim/arena/world';
import { emptyGamepad } from '../../sim/simulation';
import words from '../../../content/arena/arena.json';
import { svg } from '../dom';

/* A small drawing of the field from above, seen from the red drivers' side: their wall is on the left. It shows
   where a robot starts, the way an auto drives, where it launched from, and where it spent its time. */

export interface Path { line: { x: number; z: number }[]; shots: { x: number; z: number; in: boolean }[]; score: number }
const half = INNER + 0.06;
/** A box from two corners. */
const box = (z: { x0: number; x1: number; z0: number; z1: number }, cls: string) => svg('rect', { class: cls, x: Math.max(-INNER, Math.min(z.x0, z.x1)), y: Math.max(-INNER, Math.min(z.z0, z.z1)), width: Math.min(INNER, Math.max(z.x0, z.x1)) - Math.max(-INNER, Math.min(z.x0, z.x1)), height: Math.min(INNER, Math.max(z.z0, z.z1)) - Math.max(-INNER, Math.min(z.z0, z.z1)) });

export function fieldMap(label: string, on: { side?: Alliance; place?: Place; pick?: (p: Place) => void; path?: Path | null; busy?: boolean; heat?: readonly number[]; shots?: readonly Shot[] }): SVGElement {
  const side = on.side ?? 'red', most = Math.max(0.01, ...(on.heat ?? [0])), cell = (2 * INNER) / HEAT;
  const robot = (p: Place) => {
    const at = placeAt(p, side, 0.21), mine = p === on.place, name = words.places.find((x) => x.id === p)!.name;
    if (!on.pick && !mine) return null;
    const body = [svg('rect', { class: 'map-robot', x: -0.21, y: -0.21, width: 0.42, height: 0.42, rx: 0.04 }), svg('path', { class: 'map-nose', d: 'M-0.09 -0.07 L0 -0.16 L0.09 -0.07' })];
    const go = () => on.pick!(p);
    return svg('g', { class: `map-place is-${side}${mine ? ' is-picked' : ''}`, transform: `translate(${at.x} ${at.z}) rotate(${(-at.heading * 180) / Math.PI})`, ...(on.pick ? { role: 'button', tabindex: '0', 'aria-label': `Start: ${name}`, 'aria-pressed': String(mine), onclick: go, onkeydown: (e: KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } } } : {}) },
      // The target for a finger is bigger than the robot.
      svg('rect', { class: 'map-touch', x: -0.32, y: -0.32, width: 0.64, height: 0.64 }), ...body);
  };
  return svg('svg', { class: 'map', viewBox: `${-half} ${-half} ${half * 2} ${half * 2}`, ...(on.pick ? { role: 'group' } : { role: 'img' }), 'aria-label': label },
    svg('rect', { class: 'map-floor', x: -INNER, y: -INNER, width: INNER * 2, height: INNER * 2 }),
    ...Array.from({ length: 5 }, (_, i) => svg('path', { class: 'map-tile', d: `M${-INNER + ((i + 1) * INNER) / 3} ${-INNER} V${INNER} M${-INNER} ${-INNER + ((i + 1) * INNER) / 3} H${INNER}` })),
    ...(['red', 'blue'] as const).flatMap((w) => [box(PARKING[w], `map-zone is-${w}`), box(GARDENS[w], `map-zone is-${w}`)]),
    ...(on.heat ?? []).map((v, i) => (v > most * 0.02 ? svg('rect', { class: 'map-heat', x: -INNER + (i % HEAT) * cell, y: -INNER + Math.floor(i / HEAT) * cell, width: cell, height: cell, opacity: (0.12 + 0.78 * Math.sqrt(v / most)).toFixed(2) }) : null)),
    ...(['red', 'blue'] as const).map((w) => svg('rect', { class: `map-hive is-${w}`, x: HIVE.pivotX[w] - 0.13, y: -0.62, width: 0.26, height: 1.24, rx: 0.05 })),
    ...FLOWERS.map((f) => svg('circle', { class: 'map-flower', cx: f.x, cy: f.z, r: 0.075 })),
    on.path && on.path.line.length > 1 ? svg('polyline', { class: 'map-path', points: on.path.line.map((p) => `${p.x.toFixed(3)},${p.z.toFixed(3)}`).join(' ') }) : null,
    ...(on.path?.shots ?? []).map((s) => svg('circle', { class: 'map-launch', cx: s.x, cy: s.z, r: 0.07 })),
    on.path && on.path.line.length > 1 ? svg('circle', { class: 'map-end', cx: on.path.line.at(-1)!.x, cy: on.path.line.at(-1)!.z, r: 0.06 }) : null,
    ...(on.shots ?? []).filter((s) => s.in !== null).map((s) => (s.in ? svg('circle', { class: 'map-in', cx: s.x, cy: s.z, r: 0.045 }) : svg('path', { class: 'map-miss', d: `M${s.x - 0.045} ${s.z - 0.045} l0.09 0.09 m0 -0.09 l-0.09 0.09` }))),
    ...(on.place || on.pick ? PLACES.map(robot) : []));
}

const known = new Map<string, Path>();
/** Runs an auto on a field nobody sees, and gives back the way it went. It works a little at a time, so the page
    stays quick. `stale` says when the answer is no longer wanted. */
export async function pathOf(java: string, picks: Picks, stale: () => boolean): Promise<Path | null> {
  const key = [java, picks.side, picks.place, picks.floor, JSON.stringify(picks.spec)].join('|'), old = known.get(key);
  if (old) return old;
  const R = await loadPhysics(), shots: Path['shots'] = [];
  const g = createGame(R, { event: (e) => { if (e.by === 0 && e.kind === 'launch') { const { x, z } = g.arena.me, last = shots.at(-1); if (!last || Math.hypot(last.x - x, last.z - z) > 0.12) shots.push({ x, z, in: true }); } }, count() { /* Quiet. */ }, phase() { /* Quiet. */ }, over() { /* Quiet. */ }, broke() { /* Quiet. */ } });
  try {
    if (g.setAuto(java)) return null;
    g.begin('full', { ...picks, size: 0, seed: 1 }, undefined, 1);
    const pad = emptyGamepad(), line: Path['line'] = [];
    while (g.ready > 0) g.advance(100, pad);
    while (g.round.phase === 'auto') {
      const until = performance.now() + 7;
      while (g.round.phase === 'auto' && performance.now() < until) { g.advance(100, pad); line.push({ x: g.arena.me.x, z: g.arena.me.z }); }
      await new Promise((r) => setTimeout(r, 9));
      if (stale()) return null;
    }
    const path: Path = { line: corners(line.map((p) => ({ up: p.x, left: p.z }))).map((p) => ({ x: p.up, z: p.left })), shots, score: g.arena.autoNow()[picks.side ?? 'red'].total };
    if (known.size > 40) known.clear();
    known.set(key, path);
    return path;
  } finally { g.free(); }
}
