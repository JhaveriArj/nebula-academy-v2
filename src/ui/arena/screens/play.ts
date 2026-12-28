import words from '../../../../content/arena/arena.json';
import { arenaSaved, saveArena } from '../../../progress/arenaStore';
import { MAKES, STOCK, readSpec, type Make } from '../../../sim/arena/builds';
import type { Level, Style } from '../../../sim/arena/rival';
import { readTape } from '../../../sim/arena/game';
import type { Partner } from '../../../sim/arena/rounds';
import { BATTLE } from '../../../sim/arena/battle';
import type { Alliance } from '../../../sim/biobuzz';
import { el, mount } from '../../dom';
import { battleIntro, battleTable, isFun } from '../battleCard';
import type { Ctx } from '../ctx';
import { fieldMap, pathOf, type Path } from '../fieldMap';
import { button, choice, filePick, select, toggle, top } from '../parts';
import { choices, javaFor, matchPlan, needsFloor, picked, picksNow, placeNow, programs, robotNow, robotWords, setRobot } from '../setup';
import type { Plan } from '../stage';
import { duelBand } from './duel';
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
  const head = el('div', { class: 'play-top' }, top('Play', { text: 'Back', go: () => c.go('hub') }), duelBand(c), tabs);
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
let bout = { red: 0, blue: 0, n: 1 };
const FAST: readonly Make[] = ['quick', 'steady', 'turret'];
function arcade(c: Ctx, head: HTMLElement): void {
  if (!FAST.includes(robotNow().make)) setRobot(STOCK.quick);
  if (!FAST.includes(robotNow(true).make)) setRobot(STOCK.steady, true);
  const go = (two: boolean) => { bout = { red: 0, blue: 0, n: 1 }; fight(c, two); }, again = () => play(c);
  const picks = el('div', { class: 'pick-pair' }, robotPick('Your robot', false, again, FAST), robotPick('The other robot', true, again, FAST));
  const sheet = c.sheet('side', 'Arcade', head, battleIntro(el('div', { class: 'settings-body' }, picks, choice<Level>('The computer', words.levels as { id: Level; name: string }[], () => arenaSaved().level as Level, (level) => saveArena({ level })))),
    el('div', { class: 'sheet-foot' }, button('Play against the computer', () => go(false), true), button('Two players', () => go(true))));
  sheet.classList.add('has-foot');
}
function fight(c: Ctx, two: boolean): void {
  const p = programs(), back = () => play(c), s = arenaSaved();
  const plan: Plan = { mode: 'arcade', id: two ? 'battle2' : 'battle', picks: { make: robotNow().make, make2: robotNow(true).make, level: s.level as Level }, ...p, auto: undefined, auto2: undefined, says: `Round ${bout.n}. ${words.modes.find((m) => m.id === 'battle')!.says}` };
  c.play({ plan, over: () => over(c, two), quit: { text: 'Leave Arcade', go: back }, again: () => fight(c, two) });
}
function over(c: Ctx, two: boolean): void {
  const { game, sound } = c.stage, b = game.arena.battle!, won = b.red.points === b.blue.points ? null : b.red.points > b.blue.points ? 'red' as const : 'blue' as const;
  const name = (w: Alliance) => (w === 'red' ? (two ? 'Player 1' : 'You') : two ? 'Player 2' : 'Blue'), wins = (w: Alliance) => `${name(w)} ${name(w) === 'You' ? 'win' : 'wins'}`;
  if (won) bout[won]++;
  const champion = bout.red >= BATTLE.wins ? 'red' as const : bout.blue >= BATTLE.wins ? 'blue' as const : null;
  sound.play(champion === 'red' || (champion && two) ? 'medal' : 'end');
  const big = b.all.filter((e) => e.kind === 'stun' || e.kind === 'hit').sort((p, q) => (q.force ?? 0) - (p.force ?? 0))[0];
  c.sheet('side', 'Arcade results', el('h1', { text: champion ? `${wins(champion)} the game, ${Math.max(bout.red, bout.blue)} to ${Math.min(bout.red, bout.blue)}` : won ? `${wins(won)} round ${bout.n}` : `Round ${bout.n} is a draw, so play it again` }),
    battleTable(b), champion ? null : el('p', { text: `Rounds won: ${name('red')} ${bout.red}, ${name('blue')} ${bout.blue}. First to ${BATTLE.wins} wins.` }), isFun(),
    el('div', { class: 'row' }, champion ? button('Play again', () => { bout = { red: 0, blue: 0, n: 1 }; fight(c, two); }, true) : button(won ? `Play round ${bout.n + 1}` : 'Play it again', () => { if (won) bout.n++; fight(c, two); }, true),
      big ? button('Watch the biggest hit', () => c.watch(game.past.filter((m) => m.shown.t > big.t - 1.6 && m.shown.t < big.t + 2.2), 0.25)) : null, button('Back to Play', () => play(c))));
}
