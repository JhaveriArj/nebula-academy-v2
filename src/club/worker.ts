/// <reference lib="webworker" />
import { judge, runClub } from './run';
import type { Activity, ClubRun, Scene, Verdict } from './types';

export type ClubRequest =
  | { kind: 'play'; source: string; scene: Scene }
  | { kind: 'judge'; source: string; scene: Scene; activity: Activity; starter: string };
export type ClubReply = { ok: true; value: ClubRun | Verdict } | { ok: false; message: string };

self.onmessage = (event: MessageEvent<ClubRequest>) => {
  const r = event.data;
  let reply: ClubReply;
  try {
    reply = { ok: true, value: r.kind === 'play' ? runClub(r.source, r.scene) : judge(r.source, r.scene, r.activity, r.starter) };
  } catch (e) {
    reply = { ok: false, message: e instanceof Error ? e.message : String(e) };
  }
  self.postMessage(reply);
};
