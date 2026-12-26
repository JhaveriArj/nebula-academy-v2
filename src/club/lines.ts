import { check } from '../runtime/java/checker';
import { parse } from '../runtime/java/parser';
import type { LineNote } from './types';

/* "Explain this line". Each note is written by a person, in the lesson content. A * in a note's
   `match` stands for whatever the learner typed there, and # for a number. $1, $2 repeat them in the
   sentence, so a note stays true after they change the number. */

/** What to say about a line Java cannot read, when no note knows the mistake. */
export const CANNOT_READ = 'Java cannot read this line yet. Check its spelling and its marks, or press Run to see what Java says.';

export function explainLine(line: string, ...books: LineNote[][]): string | null {
  const text = tidy(line);
  if (!text) return null;
  for (const note of books.flat()) {
    // A bare // explains every note.
    const found = note.match === '//' ? /^\/\//.exec(text) : pattern(note.match).exec(text);
    if (found) return note.says.replace(/\$(\d)/g, (_, n: string) => (found[Number(n)] ?? '').trim().replace(/,(?=\S)/g, ', ').replace(/\)(?=[&|<>*/+=])/g, ') '));
  }
  return null;
}

/** The same, for a line of a whole program. A line Java cannot read does nothing, so only a note about
    a mistake (`broken`) may explain it. */
export function explainIn(source: string, line: number, ...books: LineNote[][]): { says: string | null; readable: boolean } {
  const readable = canRead(source, line);
  return { readable, says: explainLine(source.split('\n')[line - 1] ?? '', ...books.map((b) => b.filter((n) => !n.broken === readable))) };
}

/** Whether Java can read this line. Mistakes on other lines are taken out first, because Java often
    stops at the first one and says nothing about the rest. */
export function canRead(source: string, line: number): boolean {
  const lines = source.split('\n');
  let taken = '';
  for (let tries = 0; tries < 12; tries++) {
    const { unit, diagnostics } = parse(lines.join('\n'));
    const wrong = diagnostics.filter((d) => d.severity === 'error');
    if (wrong.some((d) => d.line === line)) return false;
    const other = wrong[0];
    // A name can be missing here only because its line was taken out.
    if (!other) return !check(unit).some((d) => d.severity === 'error' && d.line === line && !(d.symbol && new RegExp(`\\b${d.symbol.replace(/\W/g, '\\$&')}\\b`).test(taken)));
    if (!lines[other.line - 1]?.trim()) return true;
    taken += `${lines[other.line - 1]}\n`;
    lines[other.line - 1] = '';
  }
  return true;
}

const pattern = (match: string) =>
  new RegExp(`^${tidy(match).replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '(.+?)').replace(/#/g, '(-?[\\d._]+)')}$`);

/** Same line, whatever the spacing, with any note after it taken off. */
function tidy(line: string): string {
  const bare = line.trim().replace(/\s+/g, ' ');
  if (bare.startsWith('//')) return `// ${bare.slice(2).trim()}`.trim();
  return bare.replace(/ ?\/\/.*$/, '').replace(/ ?([(){};,]|(?<![=!<>+\-*/])=(?!=)) ?/g, '$1');
}
