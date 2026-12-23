import type { LineNote } from './types';

/* "Explain this line". Each note is written by a person, in the lesson content. A * in a note's
   `match` stands for whatever the learner typed there, and $1, $2 repeat it in the sentence, so a
   note stays true after they change the number. */

export function explainLine(line: string, ...books: LineNote[][]): string | null {
  const text = tidy(line);
  if (!text) return null;
  for (const note of books.flat()) {
    const found = pattern(note.match).exec(text);
    if (found) return note.says.replace(/\$(\d)/g, (_, n: string) => (found[Number(n)] ?? '').trim());
  }
  return null;
}

const pattern = (match: string) =>
  new RegExp(`^${tidy(match).split('*').map((s) => s.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('(.+?)')}$`);

/** Same line, whatever the spacing, with any note after it taken off. A line that is only a
    note keeps its slashes so it can be explained as one. */
function tidy(line: string): string {
  const bare = line.trim();
  const code = bare.startsWith('//') ? '//' : bare.replace(/\s*\/\/.*$/, '');
  return code.replace(/\s+/g, ' ').replace(/ ?([(){};,]) ?/g, '$1');
}
