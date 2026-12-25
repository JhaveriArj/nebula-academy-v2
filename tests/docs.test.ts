import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p: string) => readFileSync(join(ROOT, p), 'utf8');

describe('project docs', () => {
  it('has the docs the brief requires', () => {
    for (const p of ['docs/ADDING_A_LESSON.md', 'docs/DESIGN.md', 'docs/ARCHITECTURE.md', 'CLAUDE.md']) {
      expect(existsSync(join(ROOT, p)), `${p} is missing`).toBe(true);
    }
  });

  it('DESIGN.md names the palette that theme.css implements', () => {
    const design = read('docs/DESIGN.md');
    const theme = read('src/ui/theme.css');
    for (const token of ['--ink', '--page', '--panel', '--inset', '--line', '--line-strong', '--ink-2', '--flare', '--on-flare', '--flare-ink', '--pass', '--confused']) {
      expect(design, `${token} missing from DESIGN.md`).toContain(token);
      expect(theme, `${token} missing from theme.css`).toContain(token);
    }
  });

  it('ARCHITECTURE.md records the CheerpJ finding and the runtime decision', () => {
    const arch = read('docs/ARCHITECTURE.md');
    expect(arch).toMatch(/CheerpJ/);
    expect(arch).toMatch(/javac/);
  });
});
