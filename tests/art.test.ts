import { describe, it, expect } from 'vitest';
import clubPath from '../content/club/path.json';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

/* The swap-in rule (docs/ART_PIPELINE.md): every Blender render in public/art has its SVG
   fallback beside it, both sizes, an alt text, and stays under 150 KB. */
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const ART = join(ROOT, 'public/art');
const alt = JSON.parse(readFileSync(join(ROOT, 'content/art-alt.json'), 'utf8')) as Record<string, string>;
const renders = readdirSync(ART).filter((f) => f.endsWith('@2x.webp')).map((f) => f.slice(0, -'@2x.webp'.length));

describe('rendered art', () => {
  it.each(renders)('%s has an SVG fallback, both sizes, alt text, and fits the budget', (name) => {
    expect(existsSync(join(ART, `${name}.svg`)), `public/art/${name}.svg`).toBe(true);
    expect(existsSync(join(ART, `${name}.webp`)), `public/art/${name}.webp`).toBe(true);
    expect(alt[name], `content/art-alt.json has no "${name}"`).toBeTruthy();
    for (const file of [`${name}.webp`, `${name}@2x.webp`]) {
      expect(statSync(join(ART, file)).size, file).toBeLessThanOrEqual(150 * 1024);
    }
  });

  it('gives every SVG an alt text', () => {
    for (const f of readdirSync(ART).filter((f) => f.endsWith('.svg'))) {
      expect(alt[f.slice(0, -4)], `content/art-alt.json has no "${f.slice(0, -4)}"`).toBeTruthy();
    }
  });
});

describe('3D models and their pictures', () => {
  const size = (f: string) => statSync(join(ROOT, 'public', f)).size;

  it('keeps the first scene under 3 MB', () => {
    expect(size('3d/path-world.glb') + size('3d/mascot.glb') + size('3d/robot-club.glb')).toBeLessThanOrEqual(3 * 1024 * 1024);
  });

  it('has every picture the pages fall back to', () => {
    const wanted = ['home-hero', 'home-hero-1000', 'm3d-hero', 'm3d-celebrate', 'logo-head-96', 'top-field-plain', 'top-field-biobuzz', 'top-robot-tank', 'top-robot-club',
      ...['red', 'blue'].flatMap((a) => ['audience', 'far'].map((s) => `top-hive-${a}-${s}`)),
      ...clubPath.path.map((s) => `stop-${String(s.n).padStart(2, '0')}`)];
    expect(wanted.filter((n) => !existsSync(join(ART, `${n}.webp`)))).toEqual([]);
  });
});
