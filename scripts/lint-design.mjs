#!/usr/bin/env node
/* The grep-able rules CLAUDE.md commits to.
   These are promises that are easy to break by accident six weeks from now. */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, extname, relative } from 'node:path';

const ROOT = new URL('..', import.meta.url).pathname;
const problems = [];

const walk = (dir, out = []) => {
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name === '.git' || name === 'dist' || name === '.claude' || name.startsWith('brag-output')) continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else out.push(p);
  }
  return out;
};

const files = walk(ROOT);
const lessonIds = JSON.parse(readFileSync(join(ROOT, 'content/learn/course.json'), 'utf8')).lessons.map((l) => l.id);
const rel = (p) => relative(ROOT, p);

for (const file of files) {
  const ext = extname(file);

  /* --- Text a person has to read never goes under 14 px, and hover never stands alone. --- */
  if (ext === '.css') {
    const src = readFileSync(file, 'utf8');
    src.split('\n').forEach((line, i) => {
      const at = `${rel(file)}:${i + 1}`;
      for (const m of line.matchAll(/(?:font-size|--t-[\w-]+|--size-[\w-]+)\s*:\s*([0-9.]+)(px|rem)/g)) {
        const px = Number(m[1]) * (m[2] === 'rem' ? 16 : 1);
        if (px < 14) problems.push(`${at}  text at ${px}px. docs/DESIGN.md: nothing smaller than 14 px.`);
      }
    });
    // Something that appears or becomes usable on hover has to do the same for keyboard and touch.
    for (const m of src.matchAll(/([^{}]*:hover[^{}]*)\{([^}]*)\}/g)) {
      if (/(display|visibility|opacity|content|clip-path|pointer-events)\s*:/.test(m[2]) && !/:focus/.test(m[1]))
        problems.push(`${rel(file)}  "${m[1].trim().slice(0, 60)}" shows something on hover only.`);
    }
  }

  /* --- No browser dialogs --- */
  if (rel(file).startsWith('src/ui/') && ext === '.ts') {
    const src = readFileSync(file, 'utf8');
    src.split('\n').forEach((line, i) => {
      if (/(^|[^\w.])(confirm|alert|prompt)\(/.test(line.replace(/\/\/.*$/, '')))
        problems.push(`${rel(file)}:${i + 1}  browser dialog. DESIGN.md: undo for undoable actions, an inline question for the rest.`);
    });
  }

  /* --- The content/src wall, from CLAUDE.md --- */
  if (rel(file).startsWith('content/')) {
    const allowed = ['.md', '.java', '.json'];
    if (!allowed.includes(ext))
      problems.push(`${rel(file)}  content/ holds Markdown, Java and JSON only. CLAUDE.md.`);
  }

  /* --- src/ may not hardcode a lesson id --- */
  if (rel(file).startsWith('src/') && (ext === '.ts' || ext === '.js')) {
    const src = readFileSync(file, 'utf8');
    src.split('\n').forEach((line, i) => {
      if ((/['"`](t[0-5]|club-\d\d)-[a-z0-9-]{3,}['"`]/.test(line) || lessonIds.some((id) => line.includes(`'${id}'`))) && !/example|placeholder/i.test(line))
        problems.push(
          `${rel(file)}:${i + 1}  hardcoded lesson id. src/ must stay content-agnostic; read it from content/learn/course.json.`,
        );
    });
  }
}

if (problems.length) {
  console.error('design lint found problems:\n');
  for (const p of problems) console.error('  ' + p);
  console.error(`\n${problems.length} problem(s).`);
  process.exit(1);
}
console.log('design lint: ok.');
