import { arenaKeys, CONTROLS, resetArenaKeys, setArenaKey, type Control } from '../../progress/arenaStore';
import { el } from '../dom';
import { CONTROL_NAMES, keyName } from './reads';

/* Change keys: pick a control, press a key. `jobs` says what each control does in the program that is running. */

export function keysTable(jobs: Partial<Record<Control, string>>): HTMLElement {
  let waiting: Control | null = null, told = '';
  const box = el('div', { class: 'arena-keyset' });
  const order = [...CONTROLS].sort((a, b) => Number(!jobs[a]) - Number(!jobs[b]));
  function paint(focus?: Control): void {
    const keys = arenaKeys();
    box.replaceChildren(
      el('p', { role: 'status', text: told || (waiting ? `Press a key for ${jobs[waiting] ?? CONTROL_NAMES[waiting]}. Escape cancels.` : 'Pick a control, then press the key you want for it.') }),
      el('div', { class: 'arena-key-list' }, ...order.map((c) => el('button', { type: 'button', 'data-control': c, 'aria-pressed': String(waiting === c), onclick: () => { waiting = c; told = ''; paint(c); } },
        el('span', {}, el('strong', { text: jobs[c] ?? CONTROL_NAMES[c] }), jobs[c] ? el('small', { text: CONTROL_NAMES[c] }) : null), el('kbd', { text: waiting === c ? 'Press a key' : keys[c].map(keyName).join(' or ') })))),
      el('button', { type: 'button', class: 'btn', text: 'Put the first keys back', onclick: () => { resetArenaKeys(); waiting = null; told = 'The first keys are back.'; paint(); } }));
    if (focus) box.querySelector<HTMLElement>(`[data-control='${focus}']`)?.focus();
  }
  box.addEventListener('keydown', (e) => {
    if (!waiting || ['Control', 'Alt', 'Meta', 'CapsLock'].includes(e.key)) return;
    e.preventDefault(); e.stopPropagation();
    const c = waiting, key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    waiting = null;
    told = key === 'Escape' ? '' : setArenaKey(c, key) ? `${jobs[c] ?? CONTROL_NAMES[c]} is on ${keyName(key)} now.` : `${keyName(key)} already works this page. Pick another key.`;
    paint(c);
  });
  // The space bar would also press the button that is waiting for it.
  box.addEventListener('keyup', (e) => { if (e.key === ' ') e.preventDefault(); });
  paint();
  return box;
}
