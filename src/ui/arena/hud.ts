import type { Alliance } from '../../sim/biobuzz';
import { el, mount } from '../dom';
import { icon } from '../icons';

/* What is on the screen in a match: the time, both scores, TIPS, fouls, the balls in your robot and the NECTAR you
   have left. Everything else waits until you open it. */

export interface SideFacts { total: number; tips: number; fouls: number }
export interface HudFacts { red: SideFacts; blue: SideFacts; time: string; part: string; /** The last seconds. */ late: boolean; held: number; held2: number | null;
  /** NECTAR still to send in, and how many a TIP has unlocked. Null when this round has none. */ nectar: { left: number; open: number } | null }
export interface Tag { text: string; at: { x: number; y: number } | null; mine: boolean }

export interface Hud {
  element: HTMLElement;
  facts(f: HudFacts): void;
  /** Which parts are on show. */
  dress(d: { score: boolean; /** Red and blue, as well as the time. */ sides: boolean; foot: boolean; send: boolean; two: boolean; tools: boolean; camera: boolean }): void;
  say(text: string, ms?: number, tone?: 'good' | 'bad' | ''): void;
  shout(text: string, ms?: number): void;
  /** Something the referee called. */
  call(who: Alliance, title: string, says: string, points: string): void;
  /** What to do next, in practice. */
  hint(text: string, why?: string): void;
  /** The controls, until they have been used. */
  keys(rows: readonly (readonly [string, string])[]): void;
  hideKeys(): void;
  tags(all: readonly Tag[]): void;
  screen(lines: readonly { key: string; value: string }[]): void;
  sendKey(name: string): void;
  tick(now: number): void;
  clear(): void;
}

export function createHud(on: { camera(): void; pause(): void; send(): void }): Hud {
  const num = () => el('strong', { text: '0' }), small = () => el('span', { class: 'hud-small' });
  const parts = { red: { total: num(), tips: small(), fouls: small() }, blue: { total: num(), tips: small(), fouls: small() } };
  const side = (who: Alliance, name: string) => el('div', { class: `hud-side is-${who}` }, el('span', { class: 'hud-name', text: name }), parts[who].total, el('span', { class: 'hud-extra' }, parts[who].tips, parts[who].fouls));
  const time = el('strong'), part = el('span');
  const bar = el('div', { class: 'hud-bar' }, side('red', 'Red'), el('div', { class: 'hud-time' }, time, part), side('blue', 'Blue'));
  const pips = (n = 4) => Array.from({ length: n }, () => el('i'));
  const mine = pips(), theirs = pips(), balls = el('span', { class: 'hud-pips', role: 'img' }, ...mine), balls2 = el('span', { class: 'hud-pips is-second', role: 'img' }, ...theirs);
  const nectar = el('span', { class: 'hud-nectar' }), sendKey = el('kbd');
  const send = el('button', { type: 'button', class: 'hud-send', onclick: () => on.send() }, 'Send NECTAR', sendKey);
  const foot = el('div', { class: 'hud-foot' }, el('div', { class: 'hud-held' }, el('span', { text: 'Balls' }), balls), nectar, send), foot2 = el('div', { class: 'hud-foot is-second' }, el('div', { class: 'hud-held' }, el('span', { text: 'Balls' }), balls2));
  const tool = (name: string, key: string, art: string, onclick: () => void) => el('button', { type: 'button', class: 'hud-tool', onclick }, icon(art, 20), el('span', { text: name }), el('kbd', { text: key }));
  const camera = tool('Camera', 'C', 'camera', () => on.camera()), pause = tool('Pause', 'Esc', 'pause', () => on.pause());
  const tools = el('div', { class: 'hud-tools' }, camera, pause);
  const says = el('p', { class: 'hud-say' }), shouts = el('div', { class: 'hud-shout', 'aria-hidden': 'true' }), calls = el('ol', { class: 'hud-calls', 'aria-label': 'Referee' });
  const next = el('strong'), why = el('span'), hint = el('p', { class: 'hud-hint', hidden: true }, next, why), keys = el('dl', { class: 'hud-keys', hidden: true });
  const tagRow = el('div', { class: 'hud-tags', 'aria-hidden': 'true' }), readout = el('dl', { class: 'hud-screen', 'aria-label': 'The driver’s screen', hidden: true }), aloud = el('p', { class: 'visually-hidden', role: 'status' });
  const element = el('div', { class: 'hud' }, tagRow, bar, readout, calls, says, shouts, hint, keys, foot, foot2, tools, aloud);
  let sayUntil = 0, shoutUntil = 0, was = '';
  const callAt = new Map<HTMLElement, number>(), marks: HTMLElement[] = [];
  const set = (node: HTMLElement, text: string) => { if (node.textContent !== text) node.textContent = text; };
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
    dress(d) { bar.hidden = !d.score; bar.classList.toggle('is-time', !d.sides); foot.hidden = !d.foot; send.hidden = !d.send; foot2.hidden = !d.two; element.classList.toggle('is-two', d.two); tools.hidden = !d.tools; camera.hidden = !d.camera; },
    say(text, ms = 1700, tone = '') { says.textContent = aloud.textContent = text; says.dataset.tone = tone; says.classList.add('is-on'); sayUntil = performance.now() + ms; },
    shout(text, ms = 1000) { shouts.textContent = text; shouts.classList.remove('is-on'); void shouts.offsetWidth; shouts.classList.add('is-on'); shoutUntil = performance.now() + ms; },
    call(who, title, text, points) {
      const row = el('li', { class: `is-${who}` }, el('strong', { text: title }), el('span', { text }), points ? el('b', { text: points }) : null);
      calls.append(row); callAt.set(row, performance.now() + 6500);
      while (calls.children.length > 3) { callAt.delete(calls.firstElementChild as HTMLElement); calls.firstElementChild!.remove(); }
      aloud.textContent = `${title}. ${text}`;
    },
    hint(text, because = '') { hint.hidden = !text; set(next, text); set(why, because); },
    keys(rows) { mount(keys, ...rows.map(([k, what]) => el('div', {}, el('dt', { text: k }), el('dd', { text: what })))); keys.hidden = false; keys.classList.remove('is-off'); },
    hideKeys() { keys.classList.add('is-off'); },
    tags(all) {
      all.forEach((t, i) => {
        const tag = marks[i] ??= tagRow.appendChild(el('span', { class: 'hud-tag' }));
        tag.hidden = !t.at || !t.text;
        if (!t.at) return;
        set(tag, t.text); tag.classList.toggle('is-mine', t.mine);
        tag.style.transform = `translate(-50%, -100%) translate(${(t.at.x * element.clientWidth).toFixed(1)}px, ${(t.at.y * element.clientHeight).toFixed(1)}px)`;
      });
      for (let i = all.length; i < marks.length; i++) marks[i]!.hidden = true;
    },
    screen(lines) { readout.hidden = !lines.length; mount(readout, ...lines.slice(0, 7).map((l) => el('div', {}, el('dt', { text: l.key }), el('dd', { text: l.value })))); },
    sendKey(name) { set(sendKey, name); },
    tick(now) {
      if (sayUntil && now > sayUntil) { says.classList.remove('is-on'); sayUntil = 0; }
      if (shoutUntil && now > shoutUntil) { shouts.classList.remove('is-on'); shoutUntil = 0; }
      for (const [row, end] of callAt) if (now > end) { row.remove(); callAt.delete(row); }
    },
    clear() { sayUntil = shoutUntil = 1; calls.replaceChildren(); callAt.clear(); hint.hidden = keys.hidden = readout.hidden = true; was = ''; },
  };
}
