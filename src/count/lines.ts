/* Everything the site can ever send to be counted, as one short line of text. The browser writes these lines and the
   counter (counter/) reads them with the same strict reader, so nothing else fits through. docs/COUNTING.md explains it. */

export const LESSONS = 24, PARTS = 6;

export const DONE = ['started', 'finished', 'finished with the answer shown'] as const;
export type Done = (typeof DONE)[number];

/** The three questions at the end of a part: the word that is sent, and what the button says. */
export const QUESTIONS = [
  { id: 'coded', ask: 'Had you coded a robot before this course?', options: [['never', 'Never'], ['little', 'A little'], ['yes', 'Yes']] },
  { id: 'again', ask: 'Could you do this part again without help?', options: [['yes', 'Yes'], ['some', 'With some help'], ['not-yet', 'Not yet']] },
  { id: 'how', ask: 'How was it?', options: [['easy', 'Too easy'], ['right', 'Just right'], ['hard', 'Too hard']] },
] as const;
export type Answers = Partial<Record<(typeof QUESTIONS)[number]['id'], string>>;

/** "lesson 7 started" */
export const lessonLine = (n: number, done: Done): string => `lesson ${n} ${done}`;
/** "part 2 coded=never how=right". A question left empty is left out. */
export const partLine = (n: number, answers: Answers): string => [`part ${n}`, ...QUESTIONS.flatMap((q) => (answers[q.id] ? [`${q.id}=${answers[q.id]}`] : []))].join(' ');

/** The longest line there is, with room to spare. */
export const MOST = 64;

/** What one line adds 1 to, or null when it is not a line this site writes. */
export function readLine(text: string): string[] | null {
  if (text.length > MOST) return null;
  const lesson = /^lesson ([1-9]\d?) ([a-z ]+)$/.exec(text);
  if (lesson) return Number(lesson[1]) <= LESSONS && (DONE as readonly string[]).includes(lesson[2]!) ? [text] : null;
  const part = /^part ([1-9])((?: [a-z]+=[a-z-]+)+)$/.exec(text);
  if (!part || Number(part[1]) > PARTS) return null;
  const answers: Answers = {};
  for (const pair of part[2]!.trim().split(' ')) {
    const [id, value] = pair.split('=') as [string, string], q = QUESTIONS.find((x) => x.id === id);
    if (!q || !q.options.some(([v]) => v === value)) return null;
    answers[q.id] = value;
  }
  // Written out again from its known parts: the same question twice, or in another order, is not ours.
  if (partLine(Number(part[1]), answers) !== text) return null;
  return [`part ${part[1]} sent`, ...Object.entries(answers).map(([id, v]) => `part ${part[1]} ${id}=${v}`)];
}
