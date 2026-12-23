import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

/* Rules a big stylesheet edit could drop without anything else noticing. */
const read = (f: string) => readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../src/ui', f), 'utf8');

describe('styles the pages depend on', () => {
  const css = read('app.css');

  it('holds the lesson to the window, so code, Run and the robot stay in view together', () => {
    expect(css).toMatch(/\.lesson-body \{[^}]*height: calc\(100dvh/);
  });

  it('keeps Run on screen on a phone', () => {
    expect(css).toMatch(/@media \(max-width: 899px\)[\s\S]*\.runbar \{ position: fixed/);
  });

  it('keeps the old rules away from the new pages', () => {
    const outside = read('legacy.css').replace(/\/\*[\s\S]*?\*\//g, '').replace(/@keyframes[^{]*\{(?:[^{}]*\{[^}]*\})*\s*\}/g, '')
      .match(/[^{};]+(?=\{)/g)!.map((s) => s.trim()).filter((s) => !s.startsWith('@') && s.split(/,(?![^(]*\))/).some((one) => !one.includes('.legacy')));
    expect(outside).toEqual([]);
  });
});
