import { el } from './dom';
import { getAppearance, getBigType, getDetail, getMode, getStill, setAppearance, setBigType, setDetail, setMode, setStill, type Appearance, type Detail, type Mode } from '../progress/store';

/* The header: where you are, and one Settings button for how the site looks. */

export interface Header { element: HTMLElement; refresh(): void }

const LINKS = [['Club Path', '#/'], ['Drive', '#/drive'], ['Scored run', '#/match'], ['Go deeper', '#/chart'], ['Mentors', '#/mentor'], ['Progress', '#/progress']] as const;

export function createHeader(onModeChange: () => void): Header {
  const redraw: (() => void)[] = [];

  function group<T extends string>(label: string, note: string, options: [T, string][], get: () => T, set: (v: T) => void): HTMLElement {
    const id = `set-${label.toLowerCase().replace(/\W+/g, '-')}`;
    const buttons = options.map(([value, text]) => el('button', { type: 'button', class: 'pick', text, onclick: () => { set(value); refresh(); } }));
    redraw.push(() => buttons.forEach((b, i) => b.setAttribute('aria-pressed', String(options[i]![0] === get()))));
    return el('div', { class: 'setting' }, el('p', { id, class: 'setting-name', text: label }), el('div', { class: 'picks', role: 'group', 'aria-labelledby': id }, ...buttons), note ? el('p', { class: 'quiet', text: note }) : null);
  }

  const panel = el('div', { id: 'settings', class: 'settings', popover: 'auto', role: 'dialog', 'aria-label': 'Settings' },
    group<Appearance>('Light or dark', '', [['auto', 'Auto'], ['light', 'Light'], ['dark', 'Dark']], getAppearance, (v) => { setAppearance(v); applyMode(); }),
    group('Text size', '', [['off', 'Normal'], ['on', 'Larger']], () => (getBigType() ? 'on' : 'off'), (v) => { setBigType(v === 'on'); applyMode(); }),
    group<Detail | 'pictures'>('3D quality', 'Auto measures your computer and picks. Pictures are the lightest work.', [['auto', 'Auto'], ['high', 'High'], ['medium', 'Medium'], ['pictures', 'Pictures']],
      () => (getStill() ? 'pictures' : getDetail()), (v) => { setStill(v === 'pictures'); if (v !== 'pictures') setDetail(v); onModeChange(); }),
    group<Mode>('Help level in Go deeper', 'Explorer is for ages 9 to 12. Builder is for 13 and up.', [['explorer', 'Explorer'], ['builder', 'Builder']], getMode, (v) => { setMode(v); applyMode(); onModeChange(); }),
  );

  const links = LINKS.map(([label, href]) => el('a', { class: 'nav-link', href, text: label }));
  const more = el('div', { id: 'site-menu', class: 'site-menu', popover: 'auto', role: 'dialog', 'aria-label': 'Pages' },
    ...LINKS.map(([label, href]) => el('a', { class: 'menu-link', href, text: label, onclick: () => more.hidePopover() })));

  const element = el('header', { class: 'site-header' },
    el('a', { class: 'brand', href: '#/', 'aria-label': 'Nebula Academy, home' },
      el('img', { src: `${import.meta.env.BASE_URL}art/logo-head-96.webp`, alt: '', width: '34', height: '34' }), el('span', { text: 'Nebula Academy' })),
    el('nav', { class: 'site-nav', 'aria-label': 'Main' }, ...links),
    el('button', { type: 'button', class: 'head-button menu-button', popovertarget: 'site-menu', text: 'Menu' }),
    el('button', { type: 'button', class: 'head-button', popovertarget: 'settings', text: 'Settings' }),
    panel, more);

  function refresh(): void {
    const at = location.hash.replace(/^#\/?/, '').split('/')[0] ?? '';
    const here = at === '' || at === 'club' ? '#/' : at === 'lesson' ? '#/chart' : `#/${at}`;
    for (const a of element.querySelectorAll<HTMLAnchorElement>('.nav-link, .menu-link')) {
      if (a.getAttribute('href') === here) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    }
    redraw.forEach((f) => f());
  }
  return { element, refresh };
}

/** Puts the saved settings on the document, where theme.css reads them. */
export function applyMode(): void {
  const root = document.documentElement;
  root.setAttribute('data-mode', getMode());
  root.setAttribute('data-bigtype', getBigType() ? 'on' : 'off');
  const appearance = getAppearance();
  if (appearance === 'auto') root.removeAttribute('data-theme');
  else root.setAttribute('data-theme', appearance);
  // Canvases cannot read CSS variables live, so tell them to repaint.
  dispatchEvent(new Event('nebula:appearance'));
}
