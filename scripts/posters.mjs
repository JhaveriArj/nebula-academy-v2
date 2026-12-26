/* Photographs moments of the home page's 3D, for showing while the 3D loads. Run it after
   `npm run build`, with `npm run preview` going, whenever that scene changes:
     node scripts/posters.mjs [port] [run-3]    all eight moments, or one of them
   Needs Chrome and ffmpeg with SVT-AV1. The camera shows the same height at any wide window and the
   same width at any narrow one, so two pictures cropped by CSS match every window. */
import { execFile, execFileSync } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import puppeteer from 'puppeteer-core';

const [port = '4801', only = ''] = process.argv.slice(2);
const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const RUN = [
  { as: 'wide', width: 2800, height: 1077, widths: [1900, 2800, 4200], plain: 1900 },
  { as: 'mid', width: 1000, height: 1150, widths: [1200, 2000] },
  { as: 'tall', width: 430, height: 1000, widths: [800, 1400] },
];
/** Name, moment in the story, and how it is cut. */
const JOBS = [0, 0.5, 1.35, 2.56, 3.47, 4.7, 5.36, 5.9].map((moment, i) => [`run-${i}`, moment]).filter(([name]) => !only || name === only).flatMap(([name, moment]) => RUN.map((s) => ({ ...s, name, moment })));
const work = mkdtempSync(join(tmpdir(), 'nebula-posters-'));
const make = async (s) => {
  const { name } = s;
  const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--use-angle=metal', '--enable-gpu', '--hide-scrollbars'] });
  const page = await browser.newPage();
  await page.setViewport({ width: s.width, height: s.height, deviceScaleFactor: s.width < 600 ? 3 : 2 });
  await page.goto(`http://localhost:${port}/nebula-academy-v2/?still=${s.moment || ''}#/`, { waitUntil: 'networkidle0' });
  await page.waitForSelector('.is-live', { timeout: 60_000 });
  await page.addStyleTag({ content: '.sky, .trip-sky { z-index: 9999 !important; } :is(.sky, .trip-sky)::after { display: none !important; } :is(.sky, .trip-sky) > :not(canvas) { display: none !important; }' });
  await new Promise((r) => setTimeout(r, 1200));
  const png = join(work, `${name}-${s.as}.png`);
  await page.screenshot({ path: png });
  await browser.close();
  const run = (...args) => promisify(execFile)('ffmpeg', ['-v', 'error', '-y', '-i', png, ...args]);
  // One at a time: the encoder uses several cores by itself.
  for (const w of s.widths) await run('-vf', `scale=${w}:-2:flags=lanczos:out_color_matrix=bt709:out_range=tv`, '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'iec61966-2-1', '-color_range', 'tv', '-c:v', 'libsvtav1', '-crf', '30', '-preset', '3', '-pix_fmt', 'yuv420p10le', '-frames:v', '1', `public/art/${name}-${s.as}-${w}.avif`);
  if (s.plain) {
    await run('-vf', `scale=${s.plain}:-2:flags=lanczos`, join(work, `${name}.png`));
    execFileSync('cwebp', ['-quiet', '-q', '84', join(work, `${name}.png`), '-o', `public/art/${name}-${s.as}.webp`]);
  }
};
for (const s of JOBS) await make(s);
rmSync(work, { recursive: true });
process.exit(0); // A browser that is slow to close must not hold this open.
