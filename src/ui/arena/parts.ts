import { el } from '../dom';

/* The small pieces that every screen of the arena is built from. */

export const button = (text: string, onclick: () => void, go = false, more: Record<string, unknown> = {}): HTMLButtonElement => el('button', { type: 'button', class: go ? 'btn btn-go' : 'btn', text, onclick, ...more });
/** The button that is already selected when a match ends. A key that was still held down from driving does not press it. */
export function selected(text: string, go: () => void): HTMLButtonElement {
  const since = performance.now(), b = button(text, () => { if (!old) go(); }, true);
  let old = false;
  b.addEventListener('keydown', (e) => { old = e.repeat || performance.now() - since < 600; if (old) e.preventDefault(); });
  return b;
}
/** A row of choices where one is picked. `after` runs when it changes. */
export function choice<T extends string>(label: string, from: readonly { id: T; name: string; says?: string }[], now: () => T, set: (id: T) => void, more: { says?: boolean; class?: string } = {}): HTMLElement {
  const says = more.says ? el('p', { class: 'pick-says' }) : null;
  const all = from.map((o) => el('button', { type: 'button', text: o.name, onclick: () => { set(o.id); paint(); } }));
  const paint = () => { all.forEach((b, i) => b.setAttribute('aria-pressed', String(from[i]!.id === now()))); if (says) says.textContent = from.find((o) => o.id === now())?.says ?? ''; };
  paint();
  return el('div', { class: `choose ${more.class ?? ''}`, role: 'group', 'aria-label': label }, el('h3', { text: label }), el('div', { class: 'pick-row' }, ...all), says);
}
export function toggle(label: string, says: string, now: () => boolean, set: (on: boolean) => void): HTMLElement {
  const box = el('input', { type: 'checkbox' }) as HTMLInputElement;
  box.checked = now();
  box.addEventListener('change', () => set(box.checked));
  return el('label', { class: 'toggle' }, box, el('span', {}, el('strong', { text: label }), says ? el('span', { text: says }) : null));
}
export function select<T extends string>(label: string, from: readonly { id: T; name: string; group?: string }[], now: T, set: (id: T) => void): HTMLElement {
  const groups = [...new Set(from.map((o) => o.group ?? ''))];
  const list = el('select', {}, ...groups.flatMap((g) => { const own = from.filter((o) => (o.group ?? '') === g).map((o) => el('option', { value: o.id, text: o.name, ...(o.id === now ? { selected: true } : {}) })); return g ? [el('optgroup', { label: g }, ...own)] : own; })) as HTMLSelectElement;
  list.addEventListener('change', () => set(list.value as T));
  return el('label', { class: 'pick-list' }, el('span', { text: label }), list);
}
export const slider = (label: string, min: number, max: number, step: number, now: number, set: (v: number) => void, shown: (v: number) => string = String): HTMLElement => {
  const out = el('output', { text: shown(now) }), bar = el('input', { type: 'range', min: String(min), max: String(max), step: String(step), value: String(now) }) as HTMLInputElement;
  bar.addEventListener('input', () => { const v = Number(bar.value); out.textContent = shown(v); set(v); });
  return el('label', { class: 'slider' }, el('span', { text: label }), bar, out);
};
/** The top of a screen: where you are, and the way back. */
export const top = (title: string, back: { text: string; go: () => void } | null, ...more: (HTMLElement | null)[]): HTMLElement => el('header', { class: 'sheet-top' }, back ? button(back.text, back.go, false, { class: 'btn sheet-back' }) : null, el('h1', { text: title }), ...more);

/** Saves some text as a file on this computer. */
export function saveFile(name: string, text: string, type = 'application/json'): void {
  const link = el('a', { href: URL.createObjectURL(new Blob([text], { type })), download: name }) as HTMLAnchorElement;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
}
export function filePick(text: string, open: (f: File) => void): HTMLElement {
  const input = el('input', { type: 'file', accept: '.json,application/json', class: 'visually-hidden', tabindex: '-1', 'aria-hidden': 'true' }) as HTMLInputElement;
  input.addEventListener('change', () => { const f = input.files?.[0]; input.value = ''; if (f) open(f); });
  return el('span', {}, button(text, () => input.click()), input);
}
