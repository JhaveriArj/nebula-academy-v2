import { FEELS, FEEL_IDS, FIGHTERS, ROSTER, RULES, SIDES, type FeelId, type FighterId, type Power, type Side } from '../../../sim/showdown/rules';
import type { Showdown } from '../../../sim/showdown/game';
import type { Skill } from '../../../sim/showdown/brain';
import { el, mount, svg } from '../../dom';
import type { Move, Names } from './hands';

/* The words and lights of Showdown, big enough for the back of a room. One callout at a time. */

/** Small pictures for the three buttons and the power-ups. Drawn by hand, 24 by 24. */
const ART: Record<string, string> = {
  launch: 'M12 3.5 a4 4 0 1 0 0.01 0 M12 21 v-7 M8.5 17 L12 13.4 l3.5 3.6', boost: 'M13.5 2.5 L5.5 13.5 h5.5 l-1.5 8 L18.5 10 h-6 z', power: 'M12 2.8 l2.8 6 6.4 .8 -4.7 4.5 1.2 6.5 L12 17.4 6.3 20.6 7.5 14.1 2.8 9.6 l6.4 -.8 z',
  magnet: 'M5 4 h4 v8 a3 3 0 0 0 6 0 V4 h4 v8 a7 7 0 0 1 -14 0 z M5 8 h4 M15 8 h4', shield: 'M12 2.8 L20 5.6 v6 c0 5 -3.4 8 -8 9.8 c-4.6 -1.8 -8 -4.8 -8 -9.8 v-6 z', mega: 'M12 6 a6 6 0 1 0 0.01 0 M12 1.5 v2 M12 20.5 v2 M1.5 12 h2 M20.5 12 h2 M4.6 4.6 l1.4 1.4 M18 18 l1.4 1.4 M19.4 4.6 L18 6 M6 18 l-1.4 1.4', freeze: 'M12 2 v20 M3.3 7 l17.4 10 M20.7 7 L3.3 17 M9.5 3.5 L12 6 l2.5 -2.5 M9.5 20.5 L12 18 l2.5 2.5',
  yes: 'M4.5 12.5 l5 5 L19.5 7', no: 'M6 6 l12 12 M18 6 L6 18',
};
export const art = (name: string, size = 24): SVGElement => svg('svg', { viewBox: '0 0 24 24', width: size, height: size, 'aria-hidden': 'true', class: 'sd-art' }, svg('path', { d: ART[name] ?? '' }));
export const POWER_NAMES: Readonly<Record<Power, string>> = { magnet: 'Magnet', shield: 'Shield', mega: 'Mega ball', freeze: 'Freeze' };

export interface Item { text: string; go: () => void; big?: boolean; /** Pressing it keeps the menu open and writes these words on it. */ stay?: () => string }
/** One player's half of the first screen. */
export interface Seat { state: 'empty' | 'picking' | 'ready' | 'cpu' | 'kept' | 'closed'; fighter: FighterId; names: Names | null; says?: string; title: string }

export interface PartyHud {
  element: HTMLElement;
  /** The lights, the clock and the boosts. */
  facts(g: Showdown, names: Record<Side, string>, streak: { side: Side; n: number } | null): void;
  show(what: 'join' | 'play' | 'replay' | 'none'): void;
  /** Says one big word. A stronger one takes its place, and a weaker one is left out. */
  call(text: string, color: string, strong: number, ms?: number): void;
  seats(s: Record<Side, Seat>, more: { skill: Skill; count: number | null; feel: FeelId; note: string; keep: boolean }): void;
  /** The button pictures over a robot, or a short word there. */
  over(s: Side, at: { x: number; y: number } | null, names: Names | null, lit: 'launch' | 'boost' | 'power' | null, word: string): void;
  menu(title: string | null, says?: string, items?: readonly Item[], tone?: Side | null): void;
  /** Moves in the open menu. True when there is one. */
  move(m: Move): boolean;
  note(text: string): void;
  clear(): void;
}

/** Fingers only: no mouse and no trackpad. */
export const fingers = (): boolean => matchMedia('(pointer: coarse) and (not (any-pointer: fine))').matches;

export interface HudAsks { join(s: Side): void; step(s: Side, by: number): void; accept(s: Side): void; skill(k: Skill): void; feel(f: FeelId): void; pause(): void; leave(): void; split(): void; online: (() => void) | null; isSplit(): boolean }

export function createPartyHud(ask: HudAsks): PartyHud {
  const side = (s: Side) => {
    const lights = Array.from({ length: RULES.tips }, () => el('i')), fill = el('b'), bar = el('div', { class: 'sd-meter' }, fill), wins = Array.from({ length: RULES.rounds }, () => el('i')), name = el('strong'), streak = el('span', { class: 'sd-streak' });
    const energy = [el('i'), el('i')], pack = el('span', { class: 'sd-pack' });
    return { top: el('div', { class: `sd-side is-${s}` }, el('div', { class: 'sd-name' }, name, el('span', { class: 'sd-wins' }, ...wins), streak), el('div', { class: 'sd-lights' }, ...lights), bar), low: el('div', { class: `sd-low is-${s}` }, el('span', { class: 'sd-energy' }, art('boost', 26), ...energy.map((e) => el('span', {}, e))), pack), lights, fill, bar, wins, name, streak, energy, pack, power: '' as string };
  };
  const all = { red: side('red'), blue: side('blue') }, clock = el('strong'), part = el('span');
  const top = el('div', { class: 'sd-top' }, all.red.top, el('div', { class: 'sd-clock' }, clock, part), all.blue.top);
  const shout = el('p', { class: 'sd-call', role: 'status' }), chips = { red: el('div', { class: 'sd-chips is-red' }), blue: el('div', { class: 'sd-chips is-blue' }) }, film = el('p', { class: 'sd-film', text: 'Replay. Press any button to go on.' }), noted = el('p', { class: 'sd-note', role: 'status' });
  const tools = el('div', { class: 'sd-tools' }, el('button', { type: 'button', class: 'btn', text: 'Pause', onclick: ask.pause }));
  const halves = { red: el('section', { class: 'sd-half is-red' }), blue: el('section', { class: 'sd-half is-blue' }) }, middle = el('div', { class: 'sd-mid' }), foot = el('div', { class: 'sd-foot' }), join = el('div', { class: 'sd-join' }, halves.red, halves.blue, middle, foot);
  const menu = el('section', { class: 'sd-menu', role: 'dialog', 'aria-label': 'Showdown', hidden: true });
  const element = el('div', { class: 'sd' }, top, all.red.low, all.blue.low, chips.red, chips.blue, shout, film, noted, join, tools, menu);
  let strength = 0, until = 0, items: { b: HTMLButtonElement; item: Item }[] = [], at = 0, joined = '', noteAt = 0;
  const chipKey = { red: '', blue: '' };

  const paintMenu = () => items.forEach(({ b }, i) => { b.classList.toggle('is-on', i === at); if (i === at) b.focus({ preventScroll: true }); });
  const press = (i: number) => { const x = items[i]; if (!x) return; at = i; x.item.go(); if (x.item.stay) { x.b.textContent = x.item.stay(); paintMenu(); } };
  function half(s: Side, seat: Seat): Node[] {
    const f = ROSTER[seat.fighter], turn = (by: number, text: string) => el('button', { type: 'button', class: 'sd-turn', 'aria-label': text, text: by < 0 ? '‹' : '›', onclick: () => ask.step(s, by) });
    const open = seat.state === 'picking';
    return [
      el('p', { class: 'sd-who', text: seat.title }),
      seat.state === 'empty' ? el('button', { type: 'button', class: 'sd-press', text: seat.says ?? 'Press a button to join', onclick: () => ask.join(s) }) : seat.state === 'closed' ? el('p', { class: 'sd-press', text: seat.says ?? '' }) : el('div', { class: 'sd-robot' },
        el('div', { class: 'sd-pick' }, open ? turn(-1, 'Robot before') : null, el('h2', { text: f.name }), open ? turn(1, 'Next robot') : null),
        el('p', { class: 'sd-good' }, art('yes', 26), f.good), el('p', { class: 'sd-bad' }, art('no', 26), f.bad),
        el('div', { class: 'sd-dots', 'aria-hidden': 'true' }, ...FIGHTERS.map((x) => el('i', { class: x === seat.fighter ? 'is-on' : '' }))),
        open ? el('button', { type: 'button', class: 'btn btn-go sd-ok', onclick: () => ask.accept(s) }, seat.names ? el('kbd', { text: seat.names.launch }) : null, 'Ready') : el('p', { class: 'sd-says', text: seat.says ?? 'Ready' })),
    ];
  }

  return {
    element,
    facts(g, names, streak) {
      for (const s of SIDES) {
        const o = all[s], h = g.hives[s], b = g.bots[s], near = g.near(s);
        o.name.textContent = names[s];
        o.lights.forEach((l, i) => { l.className = i < h.tips ? 'is-on' : i === h.tips && near > 0 ? 'is-next' : ''; l.style.setProperty('--near', String(i === h.tips ? near : 0)); });
        o.fill.style.scale = `${near} 1`; o.bar.classList.toggle('is-near', near >= 0.72);
        o.wins.forEach((w, i) => { w.className = i < g.wins[s] ? 'is-on' : ''; });
        const n = streak?.side === s ? streak.n : 0;
        o.streak.textContent = n > 1 ? `${n} wins in a row` : '';
        o.energy.forEach((e, i) => { (e.parentElement as HTMLElement).hidden = i >= g.feel.boosts; e.style.scale = `${Math.max(0, Math.min(1, b.energy - i))} 1`; e.classList.toggle('is-on', b.energy >= i + 1); });
        const pw = b.power ?? '';
        if (pw !== o.power) { o.power = pw; mount(o.pack, ...(pw ? [art(pw, 34), el('span', { text: POWER_NAMES[pw as Power] })] : [])); o.pack.style.color = pw ? `var(--power-${pw})` : ''; o.pack.classList.toggle('is-on', !!pw); }
      }
      const left = Math.max(0, Math.ceil(RULES.overtimeS - g.clock));
      clock.textContent = g.overtime ? 'OVERTIME' : String(left);
      top.classList.toggle('is-over', g.overtime); top.classList.toggle('is-late', left <= 10);
      part.textContent = g.overtime ? 'Land the golden ball' : g.round === 3 ? 'Last round' : `Round ${g.round}`;
    },
    show(what) { element.dataset.show = what; if (what !== 'join') joined = ''; if (what !== 'play') for (const s of SIDES) chips[s].hidden = true; },
    call(text, color, strong, ms = 850) {
      const now = performance.now();
      if (now < until && strong < strength) return;
      strength = strong; until = now + ms;
      shout.textContent = text; shout.style.color = color; shout.style.setProperty('--for', `${ms}ms`); shout.dataset.long = String(text.length > 9); shout.dataset.big = String(strong >= 5);
      shout.classList.remove('is-on'); void shout.offsetWidth; shout.classList.add('is-on');
    },
    seats(s, more) {
      const key = JSON.stringify([s, more]);
      if (key === joined) return;
      joined = key;
      for (const x of SIDES) { halves[x].dataset.state = s[x].state; mount(halves[x], ...half(x, s[x])); }
      const lone = (s.red.state === 'empty') !== (s.blue.state === 'empty');
      mount(middle, el('h1', { text: 'Showdown' }), el('p', { text: 'Fill your HIVE. First to tip it 3 times wins.' }),
        more.count !== null ? el('p', { class: 'sd-count', text: String(more.count) }) : null,
        more.note ? el('p', { class: 'sd-soft', text: more.note }) : null,
        lone && !more.keep ? el('div', { class: 'sd-skill', role: 'group', 'aria-label': 'Play the computer' }, el('span', { text: 'Nobody else? Play the computer.' }), el('div', { class: 'row' }, ...(['easy', 'medium', 'hard'] as const).map((k) => el('button', { type: 'button', class: 'btn', 'aria-pressed': String(more.skill === k), text: { easy: 'Easy', medium: 'Medium', hard: 'Hard' }[k], onclick: () => ask.skill(k) })))) : null);
      mount(foot, el('button', { type: 'button', class: 'btn', text: 'Leave', onclick: ask.leave }),
        el('div', { class: 'sd-feels', role: 'group', 'aria-label': 'How it feels' }, el('span', { text: 'Feel' }), ...FEEL_IDS.map((f) => el('button', { type: 'button', class: 'btn', 'aria-pressed': String(f === more.feel), title: FEELS[f].says, text: `${f}: ${FEELS[f].name}`, onclick: () => ask.feel(f) }))),
        el('button', { type: 'button', class: 'btn', 'aria-pressed': String(ask.isSplit()), text: 'Split screen', onclick: () => { ask.split(); joined = ''; } }),
        ask.online ? el('button', { type: 'button', class: 'btn', text: 'Online friend', onclick: ask.online }) : null);
    },
    over(s, p, names, lit, word) {
      const o = chips[s], key = p ? `${names?.launch ?? ''}${names?.boost ?? ''}|${lit}|${word}` : '';
      o.hidden = !p || (!names && !word);
      if (!p) return;
      o.style.left = `${p.x * 100}%`; o.style.top = `${p.y * 100}%`;
      if (key === chipKey[s]) return;
      chipKey[s] = key;
      mount(o, word ? el('strong', { text: word }) : null, names ? el('span', {}, ...(['launch', 'boost', 'power'] as const).map((j) => el('span', { class: lit === j ? 'is-lit' : '' }, names[j] ? el('kbd', { text: names[j] }) : null, art(j, 26)))) : null);
    },
    menu(title, says = '', list = [], tone = null) {
      menu.hidden = title === null; items = [];
      if (title === null) { mount(menu); return; }
      menu.className = `sd-menu${tone ? ` is-${tone}` : ''}`;
      items = list.map((item, i) => ({ item, b: el('button', { type: 'button', class: item.big ? 'btn btn-go' : 'btn', text: item.stay ? item.stay() : item.text, onclick: () => press(i) }) }));
      mount(menu, el('h2', { text: title }), says ? el('p', { text: says }) : null, el('div', { class: 'sd-items' }, ...items.map((x) => x.b)));
      at = 0; paintMenu();
    },
    move(m) {
      if (!items.length) return false;
      if (m === 'go') press(at); else if (m !== 'back') { at = (at + (m === 'down' || m === 'right' ? 1 : -1) + items.length) % items.length; paintMenu(); }
      return true;
    },
    note(text) { noted.textContent = text; noteAt = performance.now(); setTimeout(() => { if (performance.now() - noteAt > 2300) noted.textContent = ''; }, 2400); },
    clear() { until = strength = 0; shout.classList.remove('is-on'); for (const s of SIDES) chips[s].hidden = true; },
  };
}
