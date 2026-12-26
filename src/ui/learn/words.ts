import { el } from '../dom';

/** Turns [[yaw]] into a button that shows what it means right under the sentence. [[turned|yaw]]
    shows "turned" and explains yaw. */
export function withWords(text: string, means: Record<string, string>, tag: 'p' | 'span' = 'p'): HTMLElement {
  const meaning = el('span', { class: 'meaning', role: 'status' });
  let open: HTMLElement | null = null;
  const parts = text.split(/\[\[([^\]]+)\]\]/).map((bit, i) => {
    if (i % 2 === 0) return bit;
    const [shown, key = shown] = bit.split('|') as [string, string?];
    const b: HTMLElement = el('button', { type: 'button', class: 'word', 'aria-expanded': 'false', text: shown, onclick: () => {
      const now = open === b ? null : b;
      open?.setAttribute('aria-expanded', 'false');
      open = now;
      now?.setAttribute('aria-expanded', 'true');
      meaning.textContent = now ? means[key]! : '';
    } });
    return b;
  });
  return el(tag, { class: 'with-words' }, ...parts, meaning);
}
