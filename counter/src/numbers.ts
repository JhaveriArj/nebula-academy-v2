import course from '../../content/learn/course.json';
import { lessonLine, PARTS, QUESTIONS } from '../../src/count/lines';

/* My numbers: the private page and the CSV file, made from the daily totals. */

/** One day's total of one thing: "lesson 7 started", "part 2 sent" or "part 2 how=right". */
export interface Row { day: string; what: string; n: number }

/** The Monday of that week. Days and weeks change at midnight UTC. */
export function week(day: string): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - (d.getUTCDay() + 6) % 7);
  return d.toISOString().slice(0, 10);
}
export const percent = (part: number, all: number): string => (all ? `${Math.round((100 * part) / all)}%` : '-');

export interface LessonTotal { n: number; title: string; started: number; finished: number; shown: number }
export function summary(rows: readonly Row[]) {
  const all = new Map<string, number>(), weeks = new Map<string, { started: number; finished: number; shown: number; sent: number }>();
  for (const { day, what, n } of rows) {
    all.set(what, (all.get(what) ?? 0) + n);
    const kind = / started$/.test(what) ? 'started' : / finished$/.test(what) ? 'finished' : / shown$/.test(what) ? 'shown' : / sent$/.test(what) ? 'sent' : null;
    if (!kind) continue;
    const at = week(day), w = weeks.get(at) ?? { started: 0, finished: 0, shown: 0, sent: 0 };
    w[kind] += n;
    weeks.set(at, w);
  }
  const of = (what: string) => all.get(what) ?? 0;
  const lessons: LessonTotal[] = course.lessons.map((l) => ({ n: l.n, title: l.title, started: of(lessonLine(l.n, 'started')), finished: of(lessonLine(l.n, 'finished')), shown: of(lessonLine(l.n, 'finished with the answer shown')) }));
  const parts = Array.from({ length: PARTS }, (_, i) => ({ n: i + 1, name: course.parts[i]!.name, sent: of(`part ${i + 1} sent`), answers: QUESTIONS.map((q) => q.options.map(([v]) => of(`part ${i + 1} ${q.id}=${v}`))) }));
  return { lessons, parts, weeks: [...weeks].sort(([a], [b]) => (a < b ? 1 : -1)).map(([start, w]) => ({ start, ...w })) };
}

/** Every daily total, one on each line. */
export function csv(rows: readonly Row[]): string {
  const quote = (s: string | number) => (/[",\n]/.test(String(s)) ? `"${String(s).replaceAll('"', '""')}"` : String(s));
  const lines = rows.map(({ day, what, n }) => {
    const [, kind, no, rest] = /^(lesson|part) (\d+) (.+)$/.exec(what)!, [id, value] = rest!.split('='), q = QUESTIONS.find((x) => x.id === id);
    const name = kind === 'lesson' ? course.lessons.find((l) => l.n === Number(no))?.title : course.parts[Number(no) - 1]?.name;
    return [day, week(day), kind!, no!, name ?? '', q ? q.ask : kind === 'part' ? 'answers sent' : `lessons ${rest}`, q ? q.options.find(([v]) => v === value)?.[1] ?? '' : '', n].map(quote).join(',');
  });
  return ['day (UTC),week starting,lesson or part,number,name,what,answer,total', ...lines].join('\r\n') + '\r\n';
}

const safe = (s: string | number) => String(s).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const table = (head: string[], body: (string | number)[][]) => `<div class="wide"><table><thead><tr>${head.map((h) => `<th scope="col">${safe(h)}</th>`).join('')}</tr></thead><tbody>${body.map((r) => `<tr>${r.map((c, i) => (i ? `<td>${safe(c)}</td>` : `<th scope="row">${safe(c)}</th>`)).join('')}</tr>`).join('')}</tbody></table></div>`;

export function page(rows: readonly Row[], today: string): string {
  const { lessons, parts, weeks } = summary(rows), sum = (f: (l: LessonTotal) => number) => lessons.reduce((n, l) => n + f(l), 0);
  const line = (name: string, l: Pick<LessonTotal, 'started' | 'finished' | 'shown'>) => [name, l.started, l.finished, l.shown, percent(l.finished + l.shown, l.started)];
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>My numbers</title>
<style>:root{color-scheme:light dark}body{font:16px/1.5 system-ui,sans-serif;max-width:60rem;margin:0 auto;padding:1.5rem}h2{margin-top:2.5rem}h3{margin:1.5rem 0 .5rem}.wide{overflow-x:auto}table{border-collapse:collapse;width:100%}th,td{padding:.45rem .6rem;border-bottom:1px solid #8885;text-align:right;font-variant-numeric:tabular-nums}tr>:first-child{text-align:left}td{white-space:nowrap}a.get{display:inline-block;padding:.7rem 1.1rem;border:1px solid;border-radius:.5rem}</style></head><body>
<h1>My numbers</h1>
<p><strong>${sum((l) => l.finished + l.shown)}</strong> lessons finished and <strong>${parts.reduce((n, p) => n + p.sent, 0)}</strong> answers sent, up to ${safe(today)} (UTC).</p>
<p>These count lessons, not people. One person can use two browsers, and some browsers ask not to be counted.</p>
<p><a class="get" href="/numbers.csv">Download the daily totals (CSV)</a></p>
<h2>Lessons</h2><p>Percent finished is both kinds of finished, out of started.</p>
${table(['Lesson', 'Started', 'Finished', 'Finished with the answer shown', 'Percent finished'], [...lessons.map((l) => line(`${l.n}. ${l.title}`, l)), line('All lessons', { started: sum((l) => l.started), finished: sum((l) => l.finished), shown: sum((l) => l.shown) })])}
<h2>By week</h2><p>Weeks start on Monday.</p>
${weeks.length ? table(['Week starting', 'Lessons started', 'Lessons finished', 'Finished with the answer shown', 'Answers sent'], weeks.map((w) => [w.start, w.started, w.finished, w.shown, w.sent])) : '<p>Nothing yet.</p>'}
<h2>Answers after each part</h2><p>Every question can be left out, so a row can add up to less than the answers sent.</p>
${QUESTIONS.map((q, i) => `<h3>${safe(q.ask)}</h3>${table(['Part', 'Answers sent', ...q.options.map(([, text]) => text)], parts.map((p) => [`${p.n}. ${p.name}`, p.sent, ...p.answers[i]!]))}`).join('\n')}
</body></html>`;
}
