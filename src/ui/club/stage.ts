import type { Scene } from '../../club/types';
import type { SimFrame } from '../../sim/simulation';
import { el } from '../dom';
import { can3d } from '../three/capable';
import { createField2d } from './field2d';

/* The robot's field. It starts as a flat picture, which is ready at once, and swaps to live 3D
   when the machine can do it and the models have arrived. */

export type ViewName = 'angled' | 'top';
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
  destroy(): void;
}

export function createStage(scene: Scene, first: SimFrame): Stage {
  const host = el('div', { class: 'stage-view', role: 'img', 'aria-label': 'The practice field, seen from the side' });
  const buttons = (['angled', 'top'] as const).map((name) => el('button', {
    type: 'button', class: 'stage-angle', 'aria-pressed': String(name === 'angled'),
    text: name === 'angled' ? 'Side view' : 'From above',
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
    host.setAttribute('aria-label', `The practice field, seen from ${name === 'top' ? 'above' : 'the side'}`);
    buttons.forEach((b, i) => b.setAttribute('aria-pressed', String((i === 0) === (name === 'angled'))));
  }
  function goFlat(): void {
    if (gone || !view.is3d) return;
    view.destroy();
    view = createField2d(host, scene);
    view.showZone(...zone);
    view.show(...last);
    angles.hidden = true;
  }

  if (can3d()) {
    void import('../three/field3d').then(({ createField3d }) => createField3d(host, scene, goFlat)).then((live) => {
      if (gone) { live.destroy(); return; }
      view.destroy();
      view = live;
      view.showZone(...zone);
      view.show(...last);
      angles.hidden = false;
      pick('angled');
    }).catch(() => undefined); // The flat field is already showing and does the same job.
  }

  return {
    element,
    show(frame, path) { last = [frame, path]; view.show(frame, path); },
    showZone(on, far = false) { if (on === zone[0] && far === zone[1]) return; zone = [on, far]; view.showZone(on, far); },
    destroy() { gone = true; view.destroy(); },
  };
}
