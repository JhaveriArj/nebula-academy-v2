import { readFileSync } from 'node:fs';

/* Reads tests/answers/<lesson folder>.txt: many ways to answer Change and Build, right and wrong.

     ## build | right | a name for the time
     ## build | own way | the sum is typed in       does the job, and gets the lesson's idea in one line
     ## build | mistake | forgot the second motor
     says: Only the left side ran                   words the learner must see, for a mistake or an own way

   Under the heading is everything below `waitForStart();`, down to the last `}` of the file. Or it is a
   few edits: `@start` or `@solution`, then `- a line` with the `+ lines` that take its place. */

export interface Answer { part: 'change' | 'build'; kind: 'right' | 'own way' | 'mistake'; name: string; says: string | null; source: string }

const ROOT = new URL('../../content/learn/', import.meta.url).pathname;
export function readAnswers(dir: string, starts: Record<'change' | 'build', string>, text = readFileSync(new URL(`../answers/${dir}.txt`, import.meta.url), 'utf8')): Answer[] {
  const file = (name: string) => readFileSync(`${ROOT}${dir}/${name}`, 'utf8');
  return text.split(/^## /m).slice(1).map((block) => {
    const [head, ...rest] = block.split('\n');
    const [part, kind, name] = head!.split('|').map((s) => s.trim()) as [Answer['part'], Answer['kind'], string];
    if (!['change', 'build'].includes(part) || !['right', 'own way', 'mistake'].includes(kind) || !name) throw new Error(`${dir}: "${head}" is not "part | kind | name"`);
    while (rest[0]?.trim() === '') rest.shift();
    const says = rest[0]?.startsWith('says:') ? rest.shift()!.slice(5).trim() : null;
    while (rest[0]?.trim() === '') rest.shift();
    const base = rest[0]?.trim();
    if (base !== '@start' && base !== '@solution') {
      const start = file(starts[part]), at = start.indexOf('waitForStart();') + 'waitForStart();'.length;
      return { part, kind, name, says, source: `${start.slice(0, at)}\n${rest.join('\n').trimEnd()}\n` };
    }
    const lines = file(base === '@start' ? starts[part] : part === 'change' ? 'solution-change.java' : 'solution.java').split('\n');
    let from = 0;
    for (const edit of rest.slice(1)) {
      if (edit.startsWith('- ')) {
        const want = edit.slice(2).trim(), found = lines.findIndex((l, i) => i >= from && l.trim() === want), at = found >= 0 ? found : lines.findIndex((l) => l.trim() === want);
        if (at < 0) throw new Error(`${dir}, ${name}: no line "${want}"`);
        lines.splice(at, 1);
        from = at;
      } else if (edit.startsWith('+')) lines.splice(from++, 0, edit.slice(2)); else if (edit.trim()) throw new Error(`${dir}, ${name}: "${edit}" is not an edit`);
    }
    return { part, kind, name, says, source: lines.join('\n') };
  });
}
