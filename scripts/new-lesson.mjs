#!/usr/bin/env node
/* Starts a lesson by copying lesson 1 into a new folder, at the end of a part and before its
   project. Written for a mentor who does not know TypeScript. See docs/ADDING_A_LESSON.md.

   Usage: npm run new-lesson <part 1-6> <slug>
   Example: npm run new-lesson 3 back-away */
import { cpSync, readFileSync, renameSync, rmSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const LEARN = new URL('../content/learn/', import.meta.url).pathname;
const BROKEN = new URL('../tests/broken-lines.json', import.meta.url).pathname;
const [partArg, slug] = process.argv.slice(2);
const read = (file) => JSON.parse(readFileSync(file, 'utf8'));
const write = (file, value) => writeFileSync(file, `${JSON.stringify(value, null, 1)}\n`);
const die = (message) => {
  console.error(`\n${message}\n\nUsage: npm run new-lesson <part 1-6> <slug-with-dashes>\nExample: npm run new-lesson 3 back-away\n`);
  process.exit(1);
};

const course = read(join(LEARN, 'course.json'));
const part = course.parts.find((p) => String(p.n) === partArg);
if (!part) die('Tell me which part it belongs to, 1 to 6.');
if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug ?? '')) die('Tell me what to call it: lower case words joined by dashes, like back-away.');
if (course.lessons.some((l) => l.id === slug)) die(`There is already a lesson called ${slug}.`);

const at = course.lessons.findIndex((l) => l.part === part.n && l.project);
const title = slug.replace(/-/g, ' ').replace(/^./, (c) => c.toUpperCase());
course.lessons.splice(at, 0, { n: 0, part: part.n, id: slug, dir: '', title, can: 'Say what they can do now', teaches: { java: [], parts: [] }, was: [], sendAs: null, ready: false });

// Later folders first, so no folder is ever moved onto another one.
const moves = [];
course.lessons.forEach((l, i) => { const dir = `${String(i + 1).padStart(2, '0')}-${l.id}`; if (l.dir && l.dir !== dir) moves.push([l.dir, dir]); l.n = i + 1; l.dir = dir; });
for (const [from, to] of moves.reverse()) renameSync(join(LEARN, from), join(LEARN, to));
const moved = Object.fromEntries(moves);
write(BROKEN, Object.fromEntries(Object.entries(read(BROKEN)).map(([file, line]) => { const [dir, name] = file.split('/'); return [`${moved[dir] ?? dir}/${name}`, line]; })));

const { dir } = course.lessons[at];
cpSync(join(LEARN, course.lessons[0].dir), join(LEARN, dir), { recursive: true });
for (const f of readdirSync(join(LEARN, dir))) if (/^(solution|wrong)-/.test(f)) rmSync(join(LEARN, dir, f));
const lesson = read(join(LEARN, dir, 'lesson.json'));
write(join(LEARN, dir, 'lesson.json'), { ...lesson, id: slug });
write(join(LEARN, 'course.json'), course);

console.log(`\nMade content/learn/${dir}, a copy of lesson 1. It is lesson ${at + 1}, and it is hidden until you set "ready": true in course.json.`);
console.log('\nNext:\n  1. Change lesson.json and the .java files.\n  2. Add solution and wrong answers.\n  3. Run  npm run check\n\ndocs/ADDING_A_LESSON.md explains every part.\n');
