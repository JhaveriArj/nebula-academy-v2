import { getDetail, getStill } from '../../progress/store';

/* Whether this machine should get live 3D. Everything that says no still gets the same page,
   with pictures rendered from the same models. */

export const MIN_WIDTH = 700;

/** Holds a scene on its first frame at full size, for scripts/posters.mjs to photograph. */
export const posing = (): boolean => new URLSearchParams(location.search).has('still');

let answer: boolean | null = null;
/** Set when a scene ran too slowly, so no other scene tries again in this visit. */
let tooSlow = false;
export const giveUpOn3d = (): void => { tooSlow = true; };

/** High until a scene proves too slow, unless Settings says which. */
let level: 'high' | 'medium' = 'high';
export const lowerLevel = (): void => { level = 'medium'; };
/** What the last scene had to give up, so the next one starts there. */
export const saved = { shadows: true, scale: 1 };
export const currentLevel = (): 'high' | 'medium' => {
  const picked = getDetail();
  return picked === 'auto' ? level : picked;
};

export function can3d(least = MIN_WIDTH): boolean {
  if (tooSlow || getStill() || innerWidth < least) return false;
  return (answer ??= check());
}

/** Whether the arena can run at all, whatever the size of the screen. */
export const hasGpu = (): boolean => (answer ??= check());

function check(): boolean {
  const nav = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } };
  if (nav.connection?.saveData || (nav.deviceMemory ?? 8) < 4 || (nav.hardwareConcurrency || 8) < 4) return false;
  const gl = document.createElement('canvas').getContext('webgl2', { failIfMajorPerformanceCaveat: true });
  if (!gl) return false;
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  const name = String(info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : '');
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  // A renderer that runs on the processor works, but slowly enough to hurt typing.
  return !/swiftshader|llvmpipe|software|basic render/i.test(name) || new URLSearchParams(location.search).has('force3d');
}
