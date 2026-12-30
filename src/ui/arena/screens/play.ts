import words from '../../../../content/arena/arena.json';
import { arenaSaved, saveArena } from '../../../progress/arenaStore';
import { MAKES, STOCK, readSpec, type Make } from '../../../sim/arena/builds';
import type { Level, Style } from '../../../sim/arena/rival';
import { readTape } from '../../../sim/arena/game';
import type { Partner } from '../../../sim/arena/rounds';
import type { Alliance } from '../../../sim/biobuzz';
import { el, mount } from '../../dom';
import { battleIntro, isFun } from '../battleCard';
import type { Ctx } from '../ctx';
import { fieldMap, pathOf, type Path } from '../fieldMap';
import { button, choice, filePick, select, toggle, top } from '../parts';
import { choices, FAST, fastNow, javaFor, matchPlan, needsFloor, picked, picksNow, placeNow, robotNow, robotWords, setRobot } from '../setup';
import type { Plan } from '../stage';
import { duelBand, round } from './duel';
import { eventScreen } from './event';
import { matchResults } from './results';

/* Play: pick a side, a robot and two presets, then a whole match. There is no code here. */

type Kind = 'match' | 'event' | 'arcade';
type Two = 'no' | 'with' | 'against';
let kind: Kind = 'match', people: Two = 'no';

export function play(c: Ctx): void {
  c.backdrop();
  const go = (to: Kind) => { kind = to; play(c); };
  const tabs = el('nav', { class: 'tabs', 'aria-label': 'Ways to play' }, ...([['match', 'Set up a match'], ['event', 'Event'], ['arcade', 'Arcade']] as const).map(([id, name]) => el('button', { type: 'button', text: name, ...(kind === id ? { 'aria-current': 'page' } : {}), onclick: () => go(id) })));
  const head = el('div', { class: 'play-top' }, top('Play', { text: 'Back', go: () => c.go('hub') }), tabs, kind === 'arcade' ? null : duelBand(c));
  if (kind === 'event') eventScreen(c, head, () => play(c)); else if (kind === 'arcade') arcade(c, head); else match(c, head);
}

/** The robot: one of the eight, or a build from the Garage. */
export function robotPick(label: string, second: boolean, changed: () => void, only?: readonly Make[]): HTMLElement {
  const builds = arenaSaved().builds.map((b, i) => ({ name: b.name, spec: readSpec(b.spec), i })).filter((b) => b.spec && !only), now = robotNow(second);
  const at = builds.find((b) => JSON.stringify(b.spec) === JSON.stringify(now)), stock = JSON.stringify(now) === JSON.stringify(STOCK[now.make]);
  const all = [...(only ?? MAKES).map((m) => ({ id: m as string, name: `${robotWords(m).name}: ${robotWords(m).role.toLowerCase()}`, ...(builds.length ? { group: 'Robots' } : {}) })), ...builds.map((b) => ({ id: `b${b.i}`, name: b.name, group: 'Your builds' })), ...(at || stock || only ? [] : [{ id: 'now', name: `Your changed ${robotWords(now.make).name}`, group: 'Your builds' }])];
  return select(label, all, at ? `b${at.i}` : stock || only ? now.make : 'now', (id) => { const b = builds.find((x) => `b${x.i}` === id); if (id !== 'now') setRobot(b ? b.spec! : STOCK[id as Make], second); changed(); });
}

function match(c: Ctx, head: HTMLElement): void {
  const body = el('div', { class: 'setup' }), foot = el('div', { class: 'sheet-foot' });
  let ticket = 0;
  c.leave(() => { ticket++; });
  const paint = () => {
    const s = arenaSaved(), auto = picked('auto'), spec = robotNow(), focus = document.activeElement?.getAttribute('data-k');
    const forced = needsFloor(auto.id), size = people === 'with' ? 2 : s.size, set = (change: Parameters<typeof saveArena>[0]) => { saveArena(change); paint(); };
    const map = el('div', { class: 'setup-map' }), mine = ++ticket;
    const draw = (path: Path | null, busy: boolean) => mount(map, fieldMap('The field from above, with your wall on the left. Pick where your robot starts.', { side: s.side, place: placeNow(), pick: (place) => set({ place }), path }), el('p', { class: 'map-says', text: busy ? 'Working out the path' : auto.id === 'none' ? 'Your robot waits for you.' : path ? `${auto.name} scored ${path.score} points alone on the field.` : 'This auto has a problem. Open it in the Code Lab.' }));
    draw(null, true);
    void pathOf(javaFor('auto', auto.id, spec), picksNow(), () => mine !== ticket).then((p) => { if (mine === ticket) draw(p, false); });
    const programs = (name: 'auto' | 'drive', second: boolean, label: string) => { const now = picked(name, second), all = choices(name); return el('div', { class: 'choose' }, select(label, all.map((x) => ({ id: x.id, name: x.name, ...(all.some((y) => y.mine) ? { group: x.mine ? 'Your presets' : 'Presets' } : {}) })), now.id, (id) => set(name === 'auto' ? (second ? { autoPick2: id } : { autoPick: id }) : second ? { drivePick2: id } : { drivePick: id })), el('p', { class: 'pick-says', text: now.says })); };
    mount(body,
      el('section', { class: 'setup-col' },
        el('div', { class: 'pick-pair' }, choice<Alliance>('Your side', [{ id: 'red', name: 'Red' }, { id: 'blue', name: 'Blue' }], () => s.side, (side) => set({ side }), { class: 'is-sides' }),
          choice<'near' | 'floor'>('First 4 balls', [{ id: 'near', name: 'In the robot' }, { id: 'floor', name: 'On the floor' }], () => (s.floor || forced ? 'floor' : 'near'), (v) => { if (!forced) set({ floor: v === 'floor' }); else paint(); })),
        map, programs('auto', false, 'First 30 seconds')),
      el('section', { class: 'setup-col' },
        robotPick('Robot', false, paint), programs('drive', false, 'Driving'),
        choice<'0' | '1' | '2'>('Match', [{ id: '2', name: '2 against 2' }, { id: '1', name: '1 against 1' }, { id: '0', name: 'Solo' }], () => String(size) as '0', (v) => { if (v !== '2' && people === 'with') people = 'no'; if (v === '0') people = 'no'; set({ size: Number(v) as 0 }); }),
        size ? choice<Level>('Other robots', words.levels as { id: Level; name: string }[], () => s.level as Level, (level) => set({ level })) : null,
        size ? choice<Style>('How they play', words.styles as { id: Style; name: string }[], () => s.style as Style, (style) => set({ style })) : null,
        el('details', { class: 'setup-more', ...(people !== 'no' ? { open: true } : {}) }, el('summary', { text: 'Second player, partner and NECTAR' }),
          choice<Two>('Players', [{ id: 'no', name: 'One' }, { id: 'with', name: 'Two, same side' }, { id: 'against', name: 'Two, against' }], () => people, (v) => { people = v; if (v === 'with') saveArena({ size: 2 }); else if (v === 'against' && !s.size) saveArena({ size: 1 }); paint(); }),
          people !== 'no' ? robotPick('Player 2’s robot', true, paint) : null, people !== 'no' ? programs('auto', true, 'Player 2, first 30 seconds') : null, people !== 'no' ? programs('drive', true, 'Player 2, driving') : null,
          size === 2 && people !== 'with' ? choice<Partner>('Your partner', words.partners as { id: Partner; name: string; says: string }[], () => s.partner as Partner, (partner) => set({ partner }), { says: true }) : null,
          toggle('I say when to send in NECTAR', 'Press N. When this is off, your human player decides.', () => s.ask, (ask) => set({ ask })))));
    if (focus) body.querySelector<HTMLElement>(`[data-k='${focus}']`)?.focus();
  };
  paint();
  mount(foot, button('Start match', () => start(c), true), filePick('Open a saved match', (f) => void openTape(c, f)));
  const sheet = c.sheet('wide', 'Set up a match', head, body, foot);
  sheet.classList.add('has-foot');
}

export function start(c: Ctx): void {
  const plan = matchPlan(people === 'no' ? undefined : people);
  runMatch(c, plan, () => play(c));
}
/** One match, and its results. */
export function runMatch(c: Ctx, plan: Plan, back: () => void): void {
  c.play({ plan, over: () => matchResults(c, { plan, back, again: () => runMatch(c, { ...plan, seed: undefined }, back) }), quit: { text: 'Leave this match', go: back }, again: () => runMatch(c, plan, back) });
}
async function openTape(c: Ctx, f: File): Promise<void> {
  let tape = null;
  try { if (f.size < 4_000_000) tape = readTape(JSON.parse(await f.text())); } catch { /* Not a match. */ }
  if (!tape) { c.ask('That file is not a saved match', 'Pick a file that you saved from the arena. Its name begins with nebula-match.', { text: 'OK', main: true }); return; }
  const t = tape;
  c.tape(t, () => { if (t.id === 'full') matchResults(c, { plan: c.stage.plan, tape: t, back: () => play(c), again: () => c.tape(t, () => play(c)) }); else play(c); });
}

/* ---------------------------------------------------------------- Arcade */
/** One of the three robots for Arcade. */
export const fastPick = (label: string, second: boolean): HTMLElement => select(label, FAST.map((m) => ({ id: m, name: `${robotWords(m).name}: ${robotWords(m).role.toLowerCase()}` })), fastNow(second).make, (m) => saveArena(second ? { fast2: m } : { fast: m }));
function arcade(c: Ctx, head: HTMLElement): void {
  const go = (who: 'computer' | 'same') => round(c, who, { kind: 'arcade', best: 3, red: 0, blue: 0, n: 1 });
  const sheet = c.sheet('wide', 'Arcade', head, isFun(), el('div', { class: 'settings-body' }, el('div', { class: 'pick-pair' }, fastPick('Your robot', false), fastPick('The other robot', true)), choice<Level>('The computer', words.levels as { id: Level; name: string }[], () => arenaSaved().level as Level, (level) => saveArena({ level }))), battleIntro(),
    el('div', { class: 'sheet-foot is-pair' }, button('Play against the computer', () => go('computer'), true), button('Two players', () => go('same'))));
  sheet.classList.add('has-foot');
}
