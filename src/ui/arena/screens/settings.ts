import words from '../../../../content/arena/arena.json';
import { arenaSaved, FIRST_FEEL, saveArena, type PadButton } from '../../../progress/arenaStore';
import { el, mount } from '../../dom';
import { controlRows, moreRows } from '../controls';
import { keysTable } from '../keysDialog';
import { button, choice, select, slider, toggle } from '../parts';
import { CONTROL_NAMES, jobsOf } from '../reads';
import { javaFor, picked, robotNow } from '../setup';
import { CAMERA_NAMES, type Stage } from '../stage';
import { CAMERAS, type CameraName } from '../view';
import type { Control } from '../../../progress/arenaStore';

/* Settings: what you see, hear and hold. Everything stays in this browser. */

const PAD_JOBS: readonly [PadButton, string][] = [['right_trigger', 'Launch'], ['left_trigger', 'Slow'], ['a', 'Lift the arm'], ['b', 'Let go of the ball'], ['right_bumper', 'Pick-up on or off'], ['left_bumper', 'Spit out a ball'], ['y', 'Robot or field drive'], ['x', 'Aim help on or off'], ['dpad_up', 'Send in a NECTAR']];
type Tab = 'view' | 'keys' | 'pad';
let tab: Tab = 'view';

export function settingsBody(stage: Stage): HTMLElement {
  const box = el('div', { class: 'arena-settings' }), body = el('div', { class: 'settings-body' });
  const set = (change: Parameters<typeof saveArena>[0]) => { saveArena(change); stage.settings(); };
  const tabs = () => el('div', { class: 'tabs', role: 'group', 'aria-label': 'Settings' }, ...([['view', 'Picture and sound'], ['keys', 'Keyboard'], ['pad', 'Controller']] as const).map(([id, name]) => el('button', { type: 'button', text: name, 'aria-pressed': String(tab === id), onclick: () => { tab = id; paint(); box.querySelector<HTMLElement>(`[aria-pressed='true']`)?.focus(); } })));
  let stop = () => { /* Nothing is waiting. */ };
  function paint(): void {
    stop();
    const s = arenaSaved();
    mount(box, tabs(), body);
    if (tab === 'view') mount(body,
      select('Camera', CAMERAS.map((id) => ({ id, name: CAMERA_NAMES[id] })), (CAMERAS.find((x) => x === s.view) ?? 'driver') as CameraName, (view) => set({ view })),
      slider('Camera height', 0.7, 1.5, 0.05, s.camHigh, (camHigh) => set({ camHigh }), (v) => `${Math.round(v * 100)}%`),
      slider('Camera distance', 0.7, 1.5, 0.05, s.camFar, (camFar) => set({ camFar }), (v) => `${Math.round(v * 100)}%`),
      choice<'small' | 'large'>('Score bar', [{ id: 'small', name: 'Small' }, { id: 'large', name: 'Large' }], () => arenaSaved().bar, (bar) => set({ bar })),
      choice<'auto' | 'full' | 'light'>('Picture', [{ id: 'auto', name: 'Automatic', says: 'Starts with the full picture and takes detail away if this computer is slow.' }, { id: 'full', name: 'Full', says: 'Every shadow and reflection.' }, { id: 'light', name: 'Light', says: 'For Chromebooks and older computers. Leave the arena and come back to change it.' }], () => arenaSaved().picture, (picture) => set({ picture }), { says: true }),
      slider('Volume', 0, 1, 0.05, s.volume, (volume) => set({ volume, muted: volume === 0 }), (v) => `${Math.round(v * 100)}%`),
      toggle('Sound', '', () => !arenaSaved().muted, (on) => set({ muted: !on })),
      toggle('Aiming line', 'Shows the path of a ball, only when it would go in.', () => arenaSaved().line, (line) => set({ line })),
      toggle('Less shaking and flashing', '', () => arenaSaved().calm, (calm) => set({ calm })));
    else if (tab === 'keys') {
      // Behind the menus nothing is being driven, so the keys are named for the driving you have picked.
      const now = stage.plan.mode === 'show' ? jobsOf(javaFor('drive', picked('drive').id, robotNow())) : stage.hands.now;
      const jobs = Object.fromEntries([...controlRows('keys', now, false, true), ...moreRows('keys', now)].flatMap(([, name, of]) => (of ?? []).slice(0, of && of.length > 1 ? 0 : 1).map((k) => [k, name]))) as Partial<Record<Control, string>>;
      mount(body, keysTable(jobs), el('p', { class: 'small', text: 'C changes the camera, N sends in a NECTAR, M is sound, and Escape is Pause.' }));
    } else padPage();
  }
  function padPage(): void {
    let waiting: PadButton | null = null, raf = 0, armed = false;
    const list = el('div', { class: 'arena-key-list' }), told = el('p', { role: 'status', text: 'Pick a job, then press the button you want for it on your controller.' }), f = () => arenaSaved().feel;
    const paintList = () => { const map = arenaSaved().pad; mount(list, ...PAD_JOBS.map(([id, name]) => el('button', { type: 'button', 'aria-pressed': String(waiting === id), onclick: () => { waiting = id; armed = false; told.textContent = `Press a button for ${name}.`; paintList(); } }, el('span', {}, el('strong', { text: name })), el('kbd', { text: waiting === id ? 'Press a button' : map[id] === undefined ? CONTROL_NAMES[id] : `Button ${map[id]! + 1}` })))); };
    const look = () => {
      raf = requestAnimationFrame(look);
      if (!waiting) return;
      const pad = [...(navigator.getGamepads?.() ?? [])].find((p) => p?.connected), at = pad ? pad.buttons.findIndex((b) => b.pressed || b.value > 0.6) : -1;
      if (at < 0) { armed = true; return; }
      if (!armed) return;
      const job = PAD_JOBS.find(([id]) => id === waiting)![1];
      set({ pad: { ...arenaSaved().pad, [waiting]: at } });
      told.textContent = `${job} is on button ${at + 1} now.`;
      waiting = null; paintList();
    };
    raf = requestAnimationFrame(look);
    stop = () => cancelAnimationFrame(raf);
    // The card may close while it waits.
    const gone = () => { if (!box.isConnected) stop(); else setTimeout(gone, 1000); };
    setTimeout(gone, 1000);
    paintList();
    mount(body, told, list, button('Put the first buttons back', () => { set({ pad: {}, feel: FIRST_FEEL }); told.textContent = 'The first buttons are back.'; paint(); }),
      slider('Dead zone', 0, 0.3, 0.01, f().dead, (dead) => set({ feel: { ...f(), dead } }), (v) => `${Math.round(v * 100)}%`), slider('Gentle in the middle', 0, 1, 0.05, f().bend, (bend) => set({ feel: { ...f(), bend } }), (v) => `${Math.round(v * 100)}%`),
      toggle('Swap the sticks', 'Drive with the right stick and turn with the left.', () => f().swap, (swap) => set({ feel: { ...f(), swap } })), el('p', { class: 'small', text: words.pads }));
  }
  paint();
  return box;
}
