import { describe, it, expect } from 'vitest';
import { existsSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const ART = join(ROOT, 'public/art');

describe('3D models and their pictures', () => {
  const size = (f: string) => statSync(join(ROOT, 'public', f)).size;

  it('keeps the first scene under 3 MB', () => {
    expect(size('3d/path-world.glb') + size('3d/mascot.glb') + size('3d/robot-club.glb')).toBeLessThanOrEqual(3 * 1024 * 1024);
  });

  it('has every picture the pages fall back to', () => {
    const wanted = ['home-hero', 'home-hero-1000', 'm3d-hero', 'm3d-celebrate', 'logo-head-96', 'top-field-plain', 'top-field-biobuzz', 'top-robot-tank', 'top-robot-club',
      ...['red', 'blue'].flatMap((a) => ['audience', 'far'].map((s) => `top-hive-${a}-${s}`)),
      ...['01', '03', '05', '07', '09', '10'].map((n) => `stop-${n}`)];
    expect(wanted.filter((n) => !existsSync(join(ART, `${n}.webp`)))).toEqual([]);
  });
});
