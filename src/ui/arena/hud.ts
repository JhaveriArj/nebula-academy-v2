import type { Alliance } from '../../sim/biobuzz';
import { el, mount } from '../dom';
import { icon } from '../icons';

/* What is on the screen in a match: the time, both scores, TIPS, fouls, the balls in your robot and the NECTAR you
   have left. Everything else waits until you open it. */

export interface SideFacts { total: number; tips: number; fouls: number }
export interface HudFacts { red: SideFacts; blue: SideFacts; time: string; part: string; /** The last seconds. */ late: boolean; held: number; held2: number | null;
  /** NECTAR still to send in, and how many a TIP has unlocked. Null when this round has none. */ nectar: { left: number; open: number } | null }
export interface Tag { text: string; at: { x: number; y: number } | null; mine: boolean; /** In a 1v1, its side's colour. */ who?: Alliance }
/** Whose half of a split screen. Left out, it is everybody's. */
export type Half = 0 | 1;

export interface Hud {
  element: HTMLElement;
  facts(f: HudFacts): void;
  /** Which parts are on show. */
  dress(d: { score: boolean; /** Red and blue, as well as the time. */ sides: boolean; foot: boolean; send: boolean; two: boolean; tools: boolean; camera: boolean }): void;
  /** `half` is whose half it goes on. With one picture there is only one place. */
  say(text: string, ms?: number, tone?: 'good' | 'bad' | '', half?: Half): void;
  /** Why Launch does nothing now, with an arrow to where it would. `turn` is 0 for up the screen. Null takes it away. */
  stop(half: Half, text: string | null, turn?: number): void;
  shout(text: string, ms?: number): void;
  /** Something the referee called. */
  call(who: Alliance, title: string, says: string, points: string, half?: Half): void;
  /** What to do next, in practice. */
  hint(text: string, why?: string): void;
  /** The controls, until they have been used. */
  keys(rows: readonly (readonly [string, string])[], half?: Half, name?: { text: string; who: Alliance }): void;
  showKeys(on: boolean, half?: Half): void;
  readonly keysOn: boolean;
  /** How big the score bar is. */
  size(bar: 'small' | 'large'): void;
  /** How much of the top and the bottom the bar, the buttons and the ball counter take, in parts of the height. */
  covers(): { top: number; bottom: number };
  /** Puts the box of controls and the messages in the corner where they cover none of these places, in parts of the screen. */
  dodge(places: readonly { x0: number; y0: number; x1: number; y1: number }[]): void;
  tags(all: readonly Tag[]): void;
  screen(lines: readonly { key: string; value: string }[]): void;
  sendKey(name: string): void;
  /** An online match: who is who, the buttons for it, and how good the connection is. */
  online(on: { red: string; blue: string } | null): void;
  link(quality: 'good' | 'ok' | 'poor'): void;
  /** A picture the friend sent, or one of your own. */
  reaction(which: number, mine: boolean): void;
  tick(now: number): void;
  clear(): void;
}

interface Lane { calls: HTMLElement; says: HTMLElement; keys: HTMLElement; arrow: HTMLElement; reason: HTMLElement; stop: HTMLElement; corner: HTMLElement; until: number }

/** The only things one player can say to another, drawn in src/ui/icons.ts. */
export const REACTION_NAMES = ['a thumbs up', 'a star', 'a surprised face', 'a smile'] as const;

export function createHud(on: { camera(): void; pause(): void; send(): void; react(which: number): void }): Hud {
  const num = () => el('strong', { text: '0' }), small = () => el('span', { class: 'hud-small' });
  const parts = { red: { total: num(), tips: small(), fouls: small() }, blue: { total: num(), tips: small(), fouls: small() } };
  const names = { red: el('span', { class: 'hud-name', text: 'Red' }), blue: el('span', { class: 'hud-name', text: 'Blue' }) };
  const side = (who: Alliance) => el('div', { class: `hud-side is-${who}` }, names[who], parts[who].total, el('span', { class: 'hud-extra' }, parts[who].tips, parts[who].fouls));
  const time = el('strong'), part = el('span');
  const bar = el('div', { class: 'hud-bar' }, side('red'), el('div', { class: 'hud-time' }, time, part), side('blue'));
  const pips = (n = 4) => Array.from({ length: n }, () => el('i'));
  const mine = pips(), theirs = pips(), balls = el('span', { class: 'hud-pips', role: 'img' }, ...mine), balls2 = el('span', { class: 'hud-pips is-second', role: 'img' }, ...theirs);
  const nectar = el('span', { class: 'hud-nectar' }), sendKey = el('kbd');
  const send = el('button', { type: 'button', class: 'hud-send', onclick: () => on.send() }, 'Send NECTAR', sendKey);
  const foot = el('div', { class: 'hud-foot' }, el('div', { class: 'hud-held' }, el('span', { text: 'Balls' }), balls), nectar, send), foot2 = el('div', { class: 'hud-foot is-second' }, el('div', { class: 'hud-held' }, el('span', { text: 'Balls' }), balls2));
  const tool = (name: string, key: string, art: string, onclick: () => void) => el('button', { type: 'button', class: 'hud-tool', onclick }, icon(art, 20), el('span', { text: name }), el('kbd', { text: key }));
  const camera = tool('Camera', 'C', 'camera', () => on.camera()), pause = tool('Pause', 'Esc', 'pause', () => on.pause());
  const line = el('span', { class: 'hud-link', role: 'status', hidden: true });
  const faces = el('div', { class: 'hud-faces', hidden: true }, ...REACTION_NAMES.map((name, i) => el('button', { type: 'button', class: 'hud-face', 'aria-label': `Send ${name}`, onclick: () => { faces.hidden = true; on.react(i); } }, icon(`react-${i}`, 30), el('kbd', { text: String(i + 5) }))));
  const react = tool('React', '5 to 8', 'react-3', () => { faces.hidden = !faces.hidden; });
  react.hidden = true;
  const shownFace = el('div', { class: 'hud-shown', 'aria-hidden': 'true', hidden: true }), tools = el('div', { class: 'hud-tools' }, shownFace, line, react, camera, pause, faces);
  const shouts = el('div', { class: 'hud-shout', 'aria-hidden': 'true' });
  /** One corner for each half of a split screen. With one picture, only the first is used. */
  const lanes = [0, 1].map((n) => {
    const calls = el('ol', { class: 'hud-calls', 'aria-label': 'Referee' }), says = el('p', { class: 'hud-say' }), keys = el('dl', { class: 'hud-keys', hidden: true }), arrow = el('i', { 'aria-hidden': 'true' }, icon('arrow', 26)), reason = el('span');
    return { calls, says, keys, arrow, reason, stop: el('p', { class: `hud-stop${n ? ' is-second' : ''}`, hidden: true }, arrow, reason), corner: el('div', { class: `hud-corner${n ? ' is-second' : ''}` }, calls, says, keys), until: 0 };
  }) as unknown as readonly [Lane, Lane];
  const next = el('strong'), why = el('span'), hint = el('p', { class: 'hud-hint', hidden: true }, next, why);
  const tagRow = el('div', { class: 'hud-tags', 'aria-hidden': 'true' }), readout = el('dl', { class: 'hud-screen', 'aria-label': 'The driver’s screen', hidden: true }), aloud = el('p', { class: 'visually-hidden', role: 'status' });
  lanes[0].says.after(readout);
  const element = el('div', { class: 'hud' }, tagRow, lanes[0].corner, lanes[1].corner, bar, shouts, hint, lanes[0].stop, lanes[1].stop, foot, foot2, tools, aloud);
  const shown = (n: HTMLElement) => !n.hidden && n.offsetParent !== null;
  let two = false, shoutUntil = 0, faceUntil = 0, was = '';
  const callAt = new Map<HTMLElement, number>(), marks: HTMLElement[] = [];
  const set = (node: HTMLElement, text: string) => { if (node.textContent !== text) node.textContent = text; };
  const on2 = (half?: Half) => (!two ? [lanes[0]] : half === undefined ? lanes : [lanes[half]]);
  const count = (n: number, of: string) => `${n} ${of}${n === 1 ? '' : 's'}`;

  return {
    element,
    facts(f) {
      const now = JSON.stringify(f);
      if (now === was) return;
      was = now;
      for (const who of ['red', 'blue'] as const) { set(parts[who].total, String(f[who].total)); set(parts[who].tips, count(f[who].tips, 'tip')); set(parts[who].fouls, count(f[who].fouls, 'foul')); parts[who].fouls.classList.toggle('is-some', f[who].fouls > 0); }
      set(time, f.time); set(part, f.part);
      bar.classList.toggle('is-late', f.late);
      mine.forEach((p, i) => p.classList.toggle('is-on', i < f.held));
      balls.setAttribute('aria-label', `${f.held} of 4 balls`);
      if (f.held2 !== null) { theirs.forEach((p, i) => p.classList.toggle('is-on', i < f.held2!)); balls2.setAttribute('aria-label', `${f.held2} of 4 balls`); }
      nectar.hidden = !f.nectar;
      if (f.nectar) { set(nectar, f.nectar.left ? `NECTAR ${f.nectar.left} left, ${f.nectar.open} unlocked` : 'NECTAR all sent in'); send.classList.toggle('is-open', f.nectar.open > 0); send.disabled = !f.nectar.left; }
    },
    dress(d) { bar.hidden = !d.score; bar.classList.toggle('is-time', !d.sides); foot.hidden = !d.foot; send.hidden = !d.send; foot2.hidden = !d.two; element.classList.toggle('is-two', two = d.two); lanes[1].corner.hidden = !two; tools.hidden = !d.tools; camera.hidden = !d.camera; },
    say(text, ms = 1700, tone = '', half) {
      aloud.textContent = text;
      for (const l of on2(half)) { l.says.textContent = text; l.says.dataset.tone = tone; l.says.classList.add('is-on'); l.until = performance.now() + ms; }
    },
    stop(half, text, turn = 0) {
      const l = lanes[half];
      l.stop.hidden = !text;
      if (!text) return;
      if (l.reason.textContent !== text) l.reason.textContent = aloud.textContent = text;
      l.arrow.style.transform = `rotate(${turn.toFixed(2)}rad)`;
    },
    shout(text, ms = 1000) { shouts.textContent = text; shouts.classList.remove('is-on'); void shouts.offsetWidth; shouts.classList.add('is-on'); shoutUntil = performance.now() + ms; },
    call(who, title, text, points, half = 0) {
      const { calls } = on2(half)[0]!;
      const row = el('li', { class: `is-${who}` }, el('strong', { text: title }), el('span', { text }), points ? el('b', { text: points }) : null);
      calls.append(row); callAt.set(row, performance.now() + 6500);
      while (calls.children.length > 3) { callAt.delete(calls.firstElementChild as HTMLElement); calls.firstElementChild!.remove(); }
      aloud.textContent = `${title}. ${text}`;
    },
    hint(text, because = '') { hint.hidden = !text; set(next, text); set(why, because); },
    keys(rows, half = 0, name) {
      const { keys } = lanes[half];
      mount(keys, ...(name ? [el('div', { class: `hud-keys-name is-${name.who}` }, el('dt', { text: name.text }))] : []), ...rows.map(([k, what]) => el('div', {}, el('dt', { text: k }), el('dd', { text: what }))));
      keys.hidden = false; keys.classList.remove('is-off');
    },
    showKeys(on, half) { for (const l of on2(half)) l.keys.classList.toggle('is-off', !on); },
    get keysOn() { return on2().some(({ keys }) => !keys.hidden && !keys.classList.contains('is-off')); },
    size(size) { element.dataset.bar = size; },
    covers() {
      const h = element.clientHeight, at = element.getBoundingClientRect().top;
      let top = 0, bottom = h;
      if (!h) return { top: 0, bottom: 0 };
      for (const n of [bar, tools, foot, hint]) {
        if (!shown(n)) continue;
        const b = n.getBoundingClientRect(), y0 = b.top - at, y1 = b.bottom - at;
        if (y0 + y1 < h) top = Math.max(top, y1); else bottom = Math.min(bottom, y0);
      }
      return { top: top / h, bottom: 1 - bottom / h };
    },
    dodge(places) {
      const whole = element.getBoundingClientRect(), gap = 12;
      if (!whole.width) return;
      on2().forEach(({ corner }, n) => {
        const all = [...corner.children].filter((c) => shown(c as HTMLElement) && !c.classList.contains('is-off') && c.childElementCount + (c.textContent ?? '').length > 0).map((c) => c.getBoundingClientRect());
        if (!all.length) return;
        // The half of the screen this corner may use.
        const wide = whole.width / (two ? 2 : 1), left = n * wide;
        const w = Math.max(...all.map((b) => b.width)), y0 = Math.min(...all.map((b) => b.top)) - whole.top, y1 = Math.max(...all.map((b) => b.bottom)) - whole.top, right = corner.classList.contains('is-right');
        // How much of what matters a box in this corner would hide.
        const hides = (onRight: boolean) => { const x0 = left + (onRight ? wide - gap - w : gap); return places.reduce((sum, p) => sum + Math.max(0, Math.min(x0 + w, p.x1 * whole.width) - Math.max(x0, p.x0 * whole.width)) * Math.max(0, Math.min(y1, p.y1 * whole.height) - Math.max(y0, p.y0 * whole.height)), 0); };
        const here = hides(right);
        if (here > 0 && hides(!right) < here) corner.classList.toggle('is-right', !right);
      });
    },
    tags(all) {
      all.forEach((t, i) => {
        const tag = marks[i] ??= tagRow.appendChild(el('span', { class: 'hud-tag' }));
        tag.hidden = !t.at || !t.text;
        if (!t.at) return;
        set(tag, t.text); tag.className = `hud-tag${t.mine ? ' is-mine' : ''}${t.who ? ` is-${t.who}` : ''}`;
        tag.style.transform = `translate(-50%, -100%) translate(${(t.at.x * element.clientWidth).toFixed(1)}px, ${(t.at.y * element.clientHeight).toFixed(1)}px)`;
      });
      for (let i = all.length; i < marks.length; i++) marks[i]!.hidden = true;
    },
    screen(lines) { readout.hidden = !lines.length; mount(readout, ...lines.slice(0, 7).map((l) => el('div', {}, el('dt', { text: l.key }), el('dd', { text: l.value })))); },
    sendKey(name) { set(sendKey, name); },
    online(on) {
      set(names.red, on?.red ?? 'Red'); set(names.blue, on?.blue ?? 'Blue');
      element.classList.toggle('is-online', !!on); line.hidden = react.hidden = !on; faces.hidden = shownFace.hidden = true;
    },
    link(q) { const text = { good: 'Good', ok: 'OK', poor: 'Poor' }[q]; if (line.dataset.is === q) return; line.dataset.is = q; mount(line, el('i'), el('i'), el('i'), el('span', { text })); line.setAttribute('aria-label', `Connection: ${text}`); },
    reaction(which, mine) {
      mount(shownFace, icon(`react-${which}`, 32), el('b', { text: mine ? 'You' : 'Friend' }));
      shownFace.hidden = false; faceUntil = performance.now() + 2200;
      if (!mine) aloud.textContent = `Your friend sent ${REACTION_NAMES[which]!}`;
    },
    tick(now) {
      if (faceUntil && now > faceUntil) { shownFace.hidden = true; faceUntil = 0; }
      for (const l of lanes) if (l.until && now > l.until) { l.says.classList.remove('is-on'); l.until = 0; }
      if (shoutUntil && now > shoutUntil) { shouts.classList.remove('is-on'); shoutUntil = 0; }
      for (const [row, end] of callAt) if (now > end) { row.remove(); callAt.delete(row); }
    },
    clear() { shoutUntil = 1; for (const l of lanes) { l.until = 1; l.calls.replaceChildren(); l.keys.hidden = l.stop.hidden = true; } callAt.clear(); hint.hidden = readout.hidden = true; was = ''; },
  };
}
