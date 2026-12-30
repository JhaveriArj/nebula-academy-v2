import server from './server.json';
import { lessonLine, partLine, type Answers, type Done } from './lines';

/* Counts how often lessons are started and finished, and sends the answers to three questions after each part.
   What can be sent is in lines.ts and nowhere else. This file decides whether to send, and never sends a line twice.

   Each line is written down in this browser before it goes out. First the counter is asked if it is there. If not,
   nothing was counted, so one more try later is safe. Once the line itself is on its way it is never sent again, even
   when no reply comes back: a count that is missed now and then is better than one that is counted twice. */

const LIVE = 'https://www.nebula-academy.app', KEY = 'nebula.count.v1';
const here = globalThis.location?.origin ?? '', host = globalThis.location?.hostname ?? '';
/** VITE_COUNT is for trying it on one computer (scripts/test-count.mjs). */
const trial: string = import.meta.env.VITE_COUNT ?? '';
const SERVER = trial || (here === LIVE ? server.address : '');
/** A preview or this computer. The questions show there, so that they can be looked at, and nothing is sent. */
const LOOKING = !SERVER && (host === 'localhost' || host.endsWith('.vercel.app'));
/** How long to wait for a reply, and between the first try and the second. */
const PATIENCE = 8000, LATER = 5 * 60_000, SETTLE = 3000;

/** wait: not tried yet. again: tried once, and it did not arrive. done: sent, or given up on. */
type State = 'wait' | 'again' | 'done';
interface Kept {
  /** Their own choice in Settings. */
  off?: true;
  lines: Record<string, State>;
  /** Lessons where the answer was looked at before the end. */
  shown: number[];
  /** Parts whose questions were answered or turned down. */
  asked: number[];
  /** When the counter last did not answer. */
  tried?: number;
}

function read(): Kept | null {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Kept> | null, numbers = (v: unknown) => (Array.isArray(v) ? v.filter(Number.isInteger) as number[] : []);
    const lines = Object.fromEntries(Object.entries(raw?.lines ?? {}).filter(([, s]) => s === 'wait' || s === 'again' || s === 'done')) as Kept['lines'];
    return { ...(raw?.off === true ? { off: true as const } : {}), lines, shown: numbers(raw?.shown), asked: numbers(raw?.asked), ...(typeof raw?.tried === 'number' ? { tried: raw.tried } : {}) };
  } catch { return null; }
}
/** False when this browser keeps nothing. Then nothing is counted, because it could be counted again tomorrow. */
function write(k: Kept): boolean {
  try { const text = JSON.stringify(k); localStorage.setItem(KEY, text); return localStorage.getItem(KEY) === text; } catch { return false; }
}
/** One tab at a time, so two tabs cannot both send the same thing. */
const alone = async <T>(name: string, job: () => T | Promise<T>): Promise<T> => (navigator.locks ? await navigator.locks.request(name, job) as T : job());
const change = (f: (k: Kept) => boolean): Promise<boolean> => alone(KEY, () => { const k = read(); return !!k && f(k) && write(k); });

/** The browser's own "do not track me" settings: Global Privacy Control, and the older Do Not Track. */
export function askedNotTo(): boolean {
  const n = navigator as Navigator & { globalPrivacyControl?: boolean; doNotTrack?: string | null };
  return n.globalPrivacyControl === true || n.doNotTrack === '1' || n.doNotTrack === 'yes';
}
export const countingOff = (): boolean => read()?.off === true;
/** "Don't count my lessons". Anything still waiting to go out is dropped. */
export function setCountingOff(off: boolean): void {
  const k = read() ?? { lines: {}, shown: [], asked: [] };
  if (off) { k.off = true; for (const [line, s] of Object.entries(k.lines)) if (s !== 'done') delete k.lines[line]; } else delete k.off;
  write(k);
}

/** Booth mode is for passers-by. A tab that has shown it counts nothing until it is loaded again. */
let booth = false;
export function boothOpen(): void { booth = true; }

const welcome = (): boolean => !booth && !askedNotTo() && !countingOff();
/** Browsers driven by a program, such as our own tests, say so. They are not learners. */
const counting = (): boolean => !!SERVER && !navigator.webdriver && welcome();

async function add(line: string): Promise<void> {
  if (!counting()) return;
  if (await change((k) => { if (k.off || k.lines[line]) return false; k.lines[line] = 'wait'; return true; })) await send();
}

let timer: ReturnType<typeof setTimeout> | undefined;
/** Sends what is waiting. */
export async function send(): Promise<void> {
  if (!counting() || !Object.values(read()?.lines ?? {}).some((s) => s !== 'done')) return;
  await alone(`${KEY}.send`, async () => {
    const now = read(), left = Object.entries(now?.lines ?? {}).filter(([, s]) => s !== 'done');
    const due = left.filter(([, s]) => s === 'wait' || Date.now() - (now?.tried ?? 0) >= LATER);
    if (due.length < left.length) later();
    // With no connection nothing is tried, so nothing is used up.
    if (!due.length || !navigator.onLine) return;
    if (!await ask('ready')) {
      await change((k) => { for (const [line, s] of due) if (k.lines[line]) k.lines[line] = s === 'wait' ? 'again' : 'done'; k.tried = Date.now(); return true; });
      later();
      return;
    }
    for (const [line, before] of due) {
      if (!counting() || !await change((k) => { if (k.off || !k.lines[line]) return false; k.lines[line] = 'done'; return true; })) return;
      // Only a clear "not counted" from the counter brings a line back.
      if (await ask('count', line) !== 'refused' || before === 'again') continue;
      await change((k) => { if (k.off || !k.lines[line]) return false; k.lines[line] = 'again'; k.tried = Date.now(); return true; });
      later();
    }
  }).catch(() => undefined);
}
function later(): void { clearTimeout(timer); timer = setTimeout(() => void send(), LATER + 1000); }

/** Nothing goes along but the line itself: no cookie, no page address and no name for this browser. */
async function ask(what: 'ready' | 'count', line?: string): Promise<false | 'yes' | 'refused'> {
  try {
    const reply = await fetch(`${SERVER}/v1/${what}`, { method: line ? 'POST' : 'GET', ...(line ? { body: line, keepalive: true } : {}), credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(PATIENCE) });
    return reply.ok ? 'yes' : line && reply.status === 429 ? 'refused' : false;
  } catch { return false; }
}

/* ------------------------------------------------------------ what a lesson says */

/** Run was pressed. `passed` is a lesson that was finished before, which is never counted. */
export function lessonStarted(n: number, passed: boolean): void { if (!passed) void add(lessonLine(n, 'started')); }
/** "Show me the answer" was used in this lesson, before the end of it. */
export function answerShown(n: number, passed: boolean): void { if (!passed && counting()) void change((k) => { if (k.off || k.shown.includes(n)) return false; k.shown.push(n); return true; }); }
/** The lesson was finished, for the first time in this browser. */
export function lessonFinished(n: number): void {
  // Finishing with the answer and finishing without it are one or the other, so a lesson is never counted as both.
  const lines = read()?.lines ?? {}, both: Done[] = ['finished', 'finished with the answer shown'];
  if (both.some((d) => lines[lessonLine(n, d)])) return;
  void add(lessonLine(n, read()?.shown.includes(n) ? both[1]! : both[0]!));
}

/** Whether to show the three questions after a part. `last` is the number of its last lesson. */
export function mayAsk(part: number, last: number): 'yes' | 'looking' | null {
  const k = read();
  if (!k || k.asked.includes(part) || !welcome()) return null;
  if (LOOKING) return 'looking';
  // Somebody who finished the part before there was any counting is not asked.
  return counting() && (['finished', 'finished with the answer shown'] as const).some((d) => k.lines[lessonLine(last, d)]) ? 'yes' : null;
}
/** Sends the answers, or nothing for "No thanks". Either way the part is never asked about again. */
export function answered(part: number, answers: Answers | null): void {
  void change((k) => { if (k.asked.includes(part)) return false; k.asked.push(part); return true; }).then((kept) => { if (kept && answers && Object.keys(answers).length) void add(partLine(part, answers)); });
}

/** What is left from last time goes out now, or when the connection comes back. */
export function startCounting(): void {
  if (!SERVER) return;
  // Browsers say "online" a moment before anything can get through.
  addEventListener('online', () => setTimeout(() => void send(), SETTLE));
  void send();
}
/** "Clear everything" keeps one thing: the choice not to be counted. */
export const offOnly = (): string | null => (countingOff() ? JSON.stringify({ off: true }) : null);
export const COUNT_KEY = KEY;
