#!/usr/bin/env node
/* Rebuilds an art asset with Blender, headless. See docs/ART_PIPELINE.md.
   npm run art -- <asset> [--draft]   |   npm run art -- all */
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const scenes = `${root}art/scenes/`;
const blender = process.env.BLENDER ?? '/Applications/Blender.app/Contents/MacOS/Blender';
// Files that other scripts import are helpers, not assets.
const helpers = new Set(['common', 'kit', 'mascot_kit', 'forge', 'bake', 'build', 'station_out', 'station_bake', 'station_things']);
const assets = readdirSync(scenes).filter((f) => f.endsWith('.py')).map((f) => f.slice(0, -3)).filter((n) => !helpers.has(n));

const [wanted, ...rest] = process.argv.slice(2);
if (!wanted || (wanted !== 'all' && !assets.includes(wanted))) {
  console.error(`Which asset? One of: ${assets.join(', ')}, or all.`);
  process.exit(1);
}
if (!existsSync(blender)) {
  console.error(`Blender is not at ${blender}. Install it, or set BLENDER to its path.`);
  process.exit(1);
}
for (const name of wanted === 'all' ? assets : [wanted]) {
  console.log(`art: ${name}`);
  const run = spawnSync(blender, ['--background', '--factory-startup', '--python-exit-code', '1', '--python', `${scenes}${name}.py`, '--', ...rest], { cwd: root, stdio: 'inherit' });
  if (run.status !== 0) process.exit(run.status ?? 1);
}
