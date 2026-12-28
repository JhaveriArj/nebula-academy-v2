/// <reference lib="webworker" />
import { answer } from './onPage';
import type { Activity, ClubRun, Scene, Verdict } from './types';

export type ClubRequest =
  | { kind: 'play'; source: string; scene: Scene }
  | { kind: 'judge'; source: string; scene: Scene; activity: Activity; starter: string };
/** The first message has no `ok`: it only says the worker is here. */
export type ClubReply = { ok: true; value: ClubRun | Verdict } | { ok: false; message: string } | { ok?: undefined };

self.onmessage = (event: MessageEvent<ClubRequest>) => {
  let reply: ClubReply;
  try { reply = { ok: true, value: answer(event.data) }; } catch (e) { reply = { ok: false, message: e instanceof Error ? e.message : String(e) }; }
  self.postMessage(reply);
};
self.postMessage({});
