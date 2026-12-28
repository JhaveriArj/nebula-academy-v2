import { describe, it, expect } from 'vitest';
import { existsSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const ART = join(ROOT, 'public/art');

describe('3D models and their pictures', () => {
  const size = (f: string) => statSync(join(ROOT, 'public', f)).size;

  it('keeps the home page and the arena under 4 MB of models each', () => {
    const sum = (...names: string[]) => names.reduce((all, n) => all + size(`3d/${n}`), 0);
    expect(sum('mascot.glb', 'robot-hero.glb')).toBeLessThanOrEqual(4 * 1024 * 1024);
    expect(sum('field-biobuzz.glb', 'robot-arena.glb', 'balls.glb', 'station.glb', 'fliers.glb')).toBeLessThanOrEqual(4 * 1024 * 1024);
  });

  it('has every picture the pages fall back to', () => {
    const wanted = ['m3d-hero', 'm3d-celebrate', 'logo-head-96', 'top-field-plain', 'top-field-biobuzz', 'top-robot-tank', 'top-robot-club',
      ...['red', 'blue'].flatMap((a) => ['audience', 'far'].map((s) => `top-hive-${a}-${s}`)),
      ...Array.from({ length: 8 }, (_, i) => `run-${i}-wide`)];
    expect(wanted.filter((n) => !existsSync(join(ART, `${n}.webp`)))).toEqual([]);
  });
});
