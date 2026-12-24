#!/usr/bin/env node
/* The real-javac gate from docs/ARCHITECTURE.md.

   Compiles every starter.java and solution.java against generated real .java stubs of the
   mocked FTC SDK, proving a kid's code would compile in Android Studio. This is the
   guarantee behind "the code you write here pastes in unchanged".

   Java requires a public class to live in a file named after it, and lesson files are
   named starter.java and solution.java, so each one is copied to <ClassName>.java in a
   temp directory first. That is also a check in itself: a lesson whose public class name
   could not be found would not compile in a real project either.

   Club Path programs in content/club are held to the same rule. The ones named broken-*.java are
   broken on purpose: those must fail, on the line written after their name in BROKEN below, so
   the line number a learner reads here is the one Android Studio would show. */
import { execFile, execFileSync, execSync } from 'node:child_process';
import { promisify } from 'node:util';
import { copyFileSync, existsSync, mkdtempSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

const ROOT = new URL('..', import.meta.url).pathname;

/* Homebrew's openjdk is keg-only, so javac is there without being on PATH. Looking for it
   means `npm run verify:javac` works right after `brew install openjdk@17`. */
const CANDIDATE_JDKS = [
  '/opt/homebrew/opt/openjdk@17/bin',
  '/opt/homebrew/opt/openjdk@21/bin',
  '/opt/homebrew/opt/openjdk/bin',
  '/usr/local/opt/openjdk@17/bin',
  '/usr/local/opt/openjdk/bin',
];

function findJavac() {
  try {
    execSync('javac -version', { stdio: 'ignore' });
    return 'javac';
  } catch {
    // Not on PATH; try the usual keg-only locations.
  }
  for (const dir of CANDIDATE_JDKS) {
    const candidate = join(dir, 'javac');
    if (existsSync(candidate)) return candidate;
  }
  return null;
}

const javac = findJavac();
if (!javac) {
  console.log('verify:javac  skipped — no JDK on this machine.');
  console.log('              Install one with:  brew install openjdk@17');
  console.log('              CI runs this gate with Temurin 17 (.github/workflows/ci.yml).');
  process.exit(0);
}

const tiers = join(ROOT, 'content/tiers');
if (!existsSync(tiers)) {
  console.log('verify:javac  no lessons yet, nothing to compile.');
  process.exit(0);
}

const walk = (dir, match, out = []) => {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, match, out);
    else if (match(name)) out.push(p);
  }
  return out;
};

/** First error line in real javac. tests/club.test.ts holds the site's own Java to the same lines. */
const BROKEN = JSON.parse(readFileSync(join(ROOT, 'tests/broken-lines.json'), 'utf8'));

const lessonFiles = [
  ...walk(tiers, (n) => n === 'starter.java' || n === 'solution.java'),
  ...walk(join(ROOT, 'content/club'), (n) => /^(show|start|worked|broken|solution).*\.java$/.test(n)),
  ...walk(join(ROOT, 'content/arena'), (n) => n.endsWith('.java')),
  ...walk(join(ROOT, 'content/booth'), (n) => n.endsWith('.java')),
  ...walk(join(ROOT, 'content/drive'), (n) => n.endsWith('.java')),
  ...walk(join(ROOT, 'content/samples'), (n) => n.endsWith('.java') && !n.startsWith('wrong-')),
  ...walk(join(ROOT, 'content/season'), (n) => n.endsWith('.java')),
];
const stubDir = join(ROOT, 'ftc-stubs');
const stubs = existsSync(stubDir) ? walk(stubDir, (n) => n.endsWith('.java')) : [];

if (!lessonFiles.length) {
  console.log('verify:javac  no lesson sources yet, nothing to compile.');
  process.exit(0);
}
if (!stubs.length) {
  console.error('verify:javac  ftc-stubs/ is empty. Run `npm run gen:stubs` first.');
  process.exit(1);
}

/** The public top-level class, which is what the file has to be named after. */
function publicClassName(source) {
  const match = /^\s*public\s+(?:final\s+|abstract\s+)?(?:class|interface|enum)\s+(\w+)/m.exec(source);
  return match ? match[1] : null;
}

// Compile the stubs once; every lesson then compiles against the result.
const work = mkdtempSync(join(tmpdir(), 'nebula-javac-'));
const stubOut = join(work, 'stub-classes');
mkdirSync(stubOut, { recursive: true });
try {
  execFileSync(javac, ['-nowarn', '-d', stubOut, ...stubs], { stdio: 'pipe' });
} catch (err) {
  console.error('verify:javac  the generated ftc-stubs/ do not compile. Run `npm run gen:stubs`.');
  console.error(String(err.stderr ?? err.stdout ?? err.message).trimEnd());
  rmSync(work, { recursive: true, force: true });
  process.exit(1);
}

let failed = 0;
const problems = [];

const run = promisify(execFile);

async function verify(file) {
  const relative = file.slice(ROOT.length);
  const source = readFileSync(file, 'utf8');
  const className = publicClassName(source);
  const fail = (text) => { failed++; problems.push(`${relative}\n${text}`); };
  if (!className) return fail('  no public class found, so this could not be a file in a real project');

  const dir = mkdtempSync(join(work, 'lesson-'));
  const target = join(dir, `${className}.java`);
  copyFileSync(file, target);
  const wanted = BROKEN[relative.replace('content/club/', '')];

  try {
    await run(javac, ['-nowarn', '-classpath', stubOut, '-d', dir, target]);
    if (/\/broken-/.test(relative)) return fail('  this file is meant to be broken, but real javac accepts it');
    console.log(`ok    ${relative}  (${className})`);
  } catch (err) {
    const text = String(err.stderr || err.message).split('\n').map((line) => line.replace(target, relative)).join('\n').trimEnd();
    if (!/\/broken-/.test(relative)) return fail(text);
    const line = Number(/\.java:(\d+): error/.exec(text)?.[1]);
    if (line !== wanted) return fail(`  javac stops at line ${line}, but tests/broken-lines.json says ${wanted}`);
    console.log(`ok    ${relative}  (broken on purpose, line ${line})`);
  }
}

// Four at a time: javac starts slowly and mostly waits, but a laptop has other work to do.
const queue = [...lessonFiles];
await Promise.all(Array.from({ length: 4 }, async () => {
  for (let file = queue.shift(); file; file = queue.shift()) await verify(file);
}));

rmSync(work, { recursive: true, force: true });

if (failed) {
  console.error(`\nverify:javac  ${failed} of ${lessonFiles.length} file(s) are not valid Java.\n`);
  for (const problem of problems) console.error(problem + '\n');
  process.exit(1);
}
console.log(`\nverify:javac  all ${lessonFiles.length} lesson files compile with real javac (${javac}).`);
