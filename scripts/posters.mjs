/* Photographs the first 3D frame of the home page, for showing while the 3D loads. Run it after
   `npm run build`, with `npm run preview` going, whenever that scene changes:
     node scripts/posters.mjs [port] [route] [name]
   Needs Chrome and ffmpeg with SVT-AV1. The camera shows the same height at any wide window and the
   same width at any narrow one, so two pictures cropped by CSS match every window. */
import { execFile, execFileSync } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import puppeteer from 'puppeteer-core';

const [port = '4801', route = '', name = 'home'] = process.argv.slice(2);
const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const SHOTS = [
  { as: 'wide', width: 2800, height: 1077, widths: [1900, 2800, 4200, 5600], plain: 2000 },
  { as: 'tall', width: 1000, height: 1500, widths: [1000, 1500, 2000] },
];
const work = mkdtempSync(join(tmpdir(), 'nebula-posters-'));
await Promise.all(SHOTS.map(async (s) => {
  const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--use-angle=metal', '--enable-gpu', '--hide-scrollbars'] });
  const page = await browser.newPage();
  await page.setViewport({ width: s.width, height: s.height, deviceScaleFactor: 2 });
  await page.goto(`http://localhost:${port}/nebula-academy-v2/?still#/${route}`, { waitUntil: 'networkidle0' });
  await page.waitForSelector('.home.is-live', { timeout: 60_000 });
  await page.addStyleTag({ content: '.sky { z-index: 9999 !important; } .sky::after { display: none !important; } .sky > :not(canvas) { display: none !important; }' });
  await new Promise((r) => setTimeout(r, 1200));
  const png = join(work, `${s.as}.png`);
  await page.screenshot({ path: png });
  await browser.close();
  const run = (...args) => promisify(execFile)('ffmpeg', ['-v', 'error', '-y', '-i', png, ...args]);
  // One at a time: the encoder uses several cores by itself.
  for (const w of s.widths) await run('-vf', `scale=${w}:-2:flags=lanczos:out_color_matrix=bt709:out_range=tv`, '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'iec61966-2-1', '-color_range', 'tv', '-c:v', 'libsvtav1', '-crf', '30', '-preset', '3', '-pix_fmt', 'yuv420p10le', '-frames:v', '1', `public/art/${name}-${s.as}-${w}.avif`);
  if (s.plain) {
    await run('-vf', `scale=${s.plain}:-2:flags=lanczos`, join(work, 'plain.png'));
    execFileSync('cwebp', ['-quiet', '-q', '84', join(work, 'plain.png'), '-o', `public/art/${name}-${s.as}.webp`]);
  }
}));
rmSync(work, { recursive: true });
