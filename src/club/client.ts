import type { Activity, ClubRun, Scene, Verdict } from './types';
import type { ClubReply, ClubRequest } from './worker';

/* Runs learner code in a worker, so a loop that never ends cannot freeze the page. The
   interpreter has its own limits; this one is for when even those are not reached in time. */

const PATIENCE_MS = 12_000;
export class TookTooLong extends Error {}

let live: Worker | null = null;

function ask<T>(request: ClubRequest): Promise<T> {
  live?.terminate();
  const worker = (live = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }));
  return new Promise<T>((resolve, reject) => {
    const finish = () => { clearTimeout(timer); worker.terminate(); if (live === worker) live = null; };
    const timer = setTimeout(() => { finish(); reject(new TookTooLong('the program did not finish')); }, PATIENCE_MS);
    worker.onmessage = (e: MessageEvent<ClubReply>) => {
      finish();
      if (e.data.ok) resolve(e.data.value as T);
      else reject(new Error(e.data.message));
    };
    worker.onerror = (e) => { finish(); reject(new Error(e.message || 'the runner stopped')); };
    worker.postMessage(request);
  });
}

export const play = (source: string, scene: Scene): Promise<ClubRun> => ask({ kind: 'play', source, scene });
export const check = (source: string, scene: Scene, activity: Activity, starter: string): Promise<Verdict> =>
  ask({ kind: 'judge', source, scene, activity, starter });
