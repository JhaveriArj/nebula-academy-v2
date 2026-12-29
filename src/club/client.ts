import { answer } from './onPage';
import { goFresh } from '../fresh';
import type { Activity, ClubRun, Scene, Verdict } from './types';
import type { ClubReply, ClubRequest } from './worker';
import workerUrl from './worker.ts?worker&url';

/* Runs learner code in a worker, so a loop that never ends cannot freeze the page. The interpreter
   stops a runaway by itself, by counting its steps, in about a second; the limits here are for a worker that never answers.

   A run always ends. If the worker's file is missing, the page looks for a new version of the site. If
   the worker still cannot be had, the program runs on the page itself, whose code is already here. */

const LOAD_MS = 4000;
const RUN_MS = 5000;

export class TookTooLong extends Error {}
/** Run was pressed again, so nobody is waiting for this one. */
export class Replaced extends Error {}
class NoWorker extends Error { constructor(readonly slow: boolean) { super('the runner did not load'); } }

let runner: { worker: Worker; ready: Promise<void> } | null = null;
let stop: ((why: Error) => void) | null = null;
let latest = 0;

function start(again = false): { worker: Worker; ready: Promise<void> } {
  // A browser can remember that a file was missing. A new address makes it ask again.
  const worker = new Worker(again ? `${workerUrl}?again=${Date.now()}` : workerUrl, { type: 'module' });
  const ready = new Promise<void>((yes, no) => {
    worker.addEventListener('message', () => yes(), { once: true });
    worker.addEventListener('error', () => no(new NoWorker(false)), { once: true });
  });
  ready.catch(() => undefined);
  return { worker, ready };
}

/** Fetches the runner early, so Run does not wait for it later. */
export function warm(): void { runner ??= start(); }

function drop(): void { runner?.worker.terminate(); runner = null; }

function once<T>(request: ClubRequest, again: boolean): Promise<T> {
  const mine = (runner ??= start(again));
  return new Promise<T>((resolve, reject) => {
    let busy = false;
    let timer = setTimeout(() => done(new NoWorker(true)), LOAD_MS);
    const heard = (e: MessageEvent<ClubReply>) => { if (e.data.ok === undefined) return; done(e.data.ok ? null : new Error(e.data.message), e.data.ok ? (e.data.value as T) : undefined); };
    const broke = () => done(new Error('the runner stopped'));
    function done(why: Error | null, value?: T): void {
      clearTimeout(timer);
      mine.worker.removeEventListener('message', heard);
      mine.worker.removeEventListener('error', broke);
      stop = null;
      // One that is still working on an old program is no use to the next.
      if (busy && why && runner === mine) drop();
      if (why) reject(why); else resolve(value as T);
    }
    stop = done;
    mine.ready.then(() => {
      if (stop !== done) return;
      busy = true;
      clearTimeout(timer);
      timer = setTimeout(() => done(new TookTooLong('the program did not finish')), RUN_MS);
      mine.worker.addEventListener('message', heard);
      mine.worker.addEventListener('error', broke);
      mine.worker.postMessage(request);
    }, (e: Error) => { if (runner === mine) drop(); if (stop === done) done(e); });
  });
}

async function ask<T>(request: ClubRequest): Promise<T> {
  stop?.(new Replaced());
  const ticket = ++latest;
  let last: unknown, looked = false;
  for (const again of [false, true]) {
    try { return await once<T>(request, again); } catch (e) {
      if (ticket !== latest || e instanceof Replaced) throw new Replaced();
      last = e;
      if (e instanceof NoWorker) {
        // Still on its way. The next run can use it.
        if (e.slow) break;
        if (!looked && (looked = true) && await goFresh()) return new Promise<T>(() => undefined);
        if (ticket !== latest) throw new Replaced();
      }
    }
  }
  if (last instanceof TookTooLong) throw last;
  return answer(request) as T;
}

export const play = (source: string, scene: Scene): Promise<ClubRun> => ask({ kind: 'play', source, scene });
export const check = (source: string, scene: Scene, activity: Activity, starter: string): Promise<Verdict> =>
  ask({ kind: 'judge', source, scene, activity, starter });
