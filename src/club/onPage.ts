import { judge, runClub } from './run';
import type { ClubRun, Verdict } from './types';
import type { ClubRequest } from './worker';

/** Answers one request. The worker uses it, and so does the page when the worker cannot be loaded. */
export const answer = (r: ClubRequest): ClubRun | Verdict => (r.kind === 'play' ? runClub(r.source, r.scene) : judge(r.source, r.scene, r.activity, r.starter));
