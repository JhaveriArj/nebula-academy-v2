import type { Scene } from '../../club/types';
import type { SimFrame } from '../../sim/simulation';
import { el, prefersReducedMotion } from '../dom';
import { can3d } from '../three/capable';
import { createField2d } from './field2d';

/* The robot's field. It starts as a flat picture, which is ready at once, and swaps to live 3D
   when the machine can do it and the models have arrived. */

export type ViewName = 'angled' | 'top' | 'chase';
const NAMES: Record<ViewName, [button: string, spoken: string]> = { chase: ['Behind the robot', 'behind the robot'], angled: ['Side view', 'the side'], top: ['From above', 'above'] };
export interface StageView {
  is3d: boolean;
  show(frame: SimFrame, path: { x: number; y: number }[]): void;
  setView(view: ViewName): void;
  /** The box to stop in is only painted while stopping there is the goal. `far` puts it in the same place on the far half. */
  showZone(on: boolean, far?: boolean): void;
  destroy(): void;
}
export interface Stage {
  element: HTMLElement;
  show(frame: SimFrame, path: { x: number; y: number }[]): void;
  showZone(on: boolean, far?: boolean): void;
  /** On to the next camera, for a key. */
  nextView(): void;
  destroy(): void;
}

export function createStage(scene: Scene, first: SimFrame, views: readonly ViewName[] = ['angled', 'top']): Stage {
  const host = el('div', { class: 'stage-view', role: 'img', 'aria-label': 'The practice field, seen from the side' });
  const buttons = views.map((name) => el('button', {
    type: 'button', class: 'stage-angle', 'aria-pressed': String(name === views[0]),
    text: name === 'angled' && scene.period === 'driver' && views.length > 2 ? 'Driver view' : NAMES[name][0],
    onclick: () => pick(name),
  }));
  const angles = el('div', { class: 'stage-angles', role: 'group', 'aria-label': 'Camera', hidden: true }, ...buttons);
  const element = el('div', { class: 'stage' }, host, angles);

  let last: [SimFrame, { x: number; y: number }[]] = [first, []];
  let gone = false;
  let zone: [boolean, boolean] = [true, false];
  let view: StageView = createField2d(host, scene);
  host.setAttribute('aria-label', 'The practice field, seen from above');
  view.show(...last);

  function pick(name: ViewName): void {
    view.setView(name);
    host.setAttribute('aria-label', `The practice field, seen from ${NAMES[name][1]}`);
    buttons.forEach((b, i) => b.setAttribute('aria-pressed', String(views[i] === name)));
  }
  function goFlat(): void {
    if (gone || !view.is3d) return;
    const broken = view;
    view = createField2d(host, scene);
    try { broken.destroy(); } catch { /* It was already broken. */ }
    view.showZone(...zone);
    view.show(...last);
    angles.hidden = true;
    host.setAttribute('aria-label', 'The practice field, seen from above');
  }

  if (can3d()) {
    void import('../three/field3d').then(({ createField3d }) => createField3d(host, scene, goFlat)).then((live) => {
      if (gone) { live.destroy(); return; }
      const flat = view;
      view = live;
      view.showZone(...zone);
      view.show(...last);
      angles.hidden = false;
      pick(views[0]!);
      // The flat picture stays until the 3D is really on the screen, then the 3D fades in over it.
      const canvas = host.querySelector<HTMLCanvasElement>(':scope > canvas[data-live]');
      const wipe = () => flat.destroy();
      if (!canvas) { wipe(); return; }
      requestAnimationFrame(() => requestAnimationFrame(() => {
        canvas.style.opacity = '';
        void canvas.animate([{ opacity: 0 }, { opacity: 1 }], { duration: prefersReducedMotion() ? 0 : 280 }).finished.then(wipe, wipe);
      }));
    }).catch(() => undefined); // The flat field is already showing and does the same job.
  }

  return {
    element,
    // A picture that breaks must not take the lesson with it. The flat field shows the same run.
    show(frame, path) { last = [frame, path]; try { view.show(frame, path); } catch { goFlat(); } },
    showZone(on, far = false) { if (on === zone[0] && far === zone[1]) return; zone = [on, far]; view.showZone(on, far); },
    nextView() { if (view.is3d) pick(views[(buttons.findIndex((b) => b.getAttribute('aria-pressed') === 'true') + 1) % views.length]!); },
    destroy() { gone = true; view.destroy(); },
  };
}
