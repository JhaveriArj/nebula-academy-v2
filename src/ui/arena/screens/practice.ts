import words from '../../../../content/arena/arena.json';
import { arenaSaved, offerBest, saveArena } from '../../../progress/arenaStore';
import { STOCK } from '../../../sim/arena/builds';
import { dailyFor, dayOf } from '../../../sim/arena/daily';
import { isDrill, isTimed, placeAt, type RoundId } from '../../../sim/arena/rounds';
import type { Level } from '../../../sim/arena/rival';
import { el, mount } from '../../dom';
import type { Ctx } from '../ctx';
import { coach, medalFor, medalName, medalWords, ROUNDS, scoreWords, tipsWords } from '../menu';
import { button, select, toggle, top } from '../parts';
import { autoWith } from '../presets';
import { choices, javaFor, needsFloor, picked, picksNow, programs, robotNow } from '../setup';
import type { Plan } from '../stage';
import { robotPick } from './play';

/* Practice: free drive, one job at a time against the clock, and an auto you record by driving it. */

let noFouls = false;
const byId = (id: RoundId) => ROUNDS.find((r) => r.id === id)!;

export function practice(c: Ctx): void {
  c.backdrop();
  const s = arenaSaved(), today = dailyFor(dayOf(new Date())), done = s.days[today.day], daily = byId(today.drill), again = () => practice(c);
  const row = (id: RoundId) => {
    const r = byId(id), best = s.best[id], medal = best !== undefined && r.medals ? medalFor(r, best) : null;
    return el('button', { type: 'button', class: 'drill', onclick: () => (id === 'auto' ? autoPath(c) : startDrill(c, id)) }, el('strong', { text: r.name }), el('span', { class: 'drill-says', text: r.says }),
      el('span', { class: 'drill-best' }, medal ? el('i', { class: `medal is-${medal}` }) : null, best === undefined ? 'No best yet' : `${medal ? `${medalName(medal)}, ` : ''}${id === 'rush' ? tipsWords(best) : id === 'auto' ? `${best} points` : scoreWords(id, best)}`));
  };
  const main: RoundId[] = ['cycle', 'moving', 'spots', 'endgame', 'defense', 'auto', 'gates'], rest = ROUNDS.filter((r) => isDrill(r.id) && !main.includes(r.id)).map((r) => r.id);
  const drivePick = choices('drive');
  c.sheet('wide', 'Practice', top('Practice', { text: 'Back', go: () => c.go('hub') }),
    el('div', { class: 'practice' },
      el('section', { class: 'practice-side' },
        el('div', { class: 'card is-main' }, el('h2', { text: 'Free drive' }), el('p', { text: byId('free').says }), toggle('Referee', 'Calls fouls while you practise.', () => !noFouls, (on) => { noFouls = !on; }), button('Start driving', () => startDrill(c, 'free'), true)),
        s.met ? null : el('div', { class: 'card' }, el('h2', { text: byId('first').name }), el('p', { text: byId('first').says }), button('Learn to drive', () => startDrill(c, 'first'))),
        el('div', { class: 'card' }, el('h2', { text: 'Today’s challenge' }), el('p', { text: `${daily.name} with ${words.robots.find((r) => r.id === today.make)!.name}. Everybody gets the same one today.` }), el('p', { text: done === undefined ? 'Not tried yet' : `Your best today: ${scoreWords(today.drill, done)}` }), button('Try it', () => startDrill(c, today.drill, true))),
        el('div', { class: 'card' }, el('h2', { text: 'Record an auto' }), el('p', { text: 'Drive for 30 seconds. Your driving becomes a Java program that you can open in the Code Lab.' }), button('Record', () => record(c))),
        robotPick('Robot', false, again), select('Driving', drivePick.map((d) => ({ id: d.id, name: d.name })), picked('drive').id, (id) => saveArena({ drivePick: id }))),
      el('section', { class: 'practice-main' }, el('h2', { text: 'Drills' }), el('div', { class: 'drills' }, ...main.map(row)),
        el('h2', { text: 'Basics' }), el('div', { class: 'drills' }, ...[...(s.met ? ['first' as const] : []), 'rush' as const, ...rest].map(row)))));
}

export function startDrill(c: Ctx, id: RoundId, daily = false): void {
  const s = arenaSaved(), today = dailyFor(dayOf(new Date())), back = () => practice(c), spec = daily ? STOCK[today.make] : id === 'first' ? STOCK.quick : robotNow();
  const p = programs(), drive = daily || id === 'first' ? javaFor('drive', picked('drive').id, spec) : p.drive;
  const plan: Plan = { mode: 'practice', id, picks: { ...picksNow(), make: spec.make, spec, level: (id === 'defense' ? s.level : 'medium') as Level, side: 'red', ...(noFouls || id === 'first' ? { noFouls: true } : {}) }, ...p, drive, auto: undefined, auto2: undefined, drive2: undefined, seed: daily ? today.seed : isDrill(id) || id === 'first' ? 1 : undefined, says: byId(id).says, ghost: !daily && isDrill(id) && !isTimed(id) ? s.ghosts[id] ?? null : null };
  if (id !== 'first') saveArena({ met: true });
  c.play({ plan, over: () => drillOver(c, plan, daily), quit: { text: 'Back to Practice', go: back }, again: () => startDrill(c, id, daily) });
}

function drillOver(c: Ctx, plan: Plan, daily: boolean): void {
  const { stage } = c, { game, sound } = stage, { id } = plan, r = byId(id), go = (d: RoundId) => () => startDrill(c, d), back = button('Back to Practice', () => practice(c)), again = button('Again', () => startDrill(c, id, daily), true), film = button('Watch the replay', () => c.watch(game.past, 1));
  const show = (title: string, ...body: (HTMLElement | null)[]) => { c.sheet('side', 'Drill results', el('h1', { text: title }), ...body); };
  sound.play('medal');
  if (id === 'first') { saveArena({ met: true }); show(words.first.title, el('p', { text: words.first.says }), el('div', { class: 'row' }, button('Play a match', () => c.go('play'), true), button('Free drive', go('free')), back)); return; }
  if (id === 'rush') { const n = game.round.passed, best = !stage.slowed && offerBest(id, n, false), { body, drill } = coach(stage.counts); show(tipsWords(n), el('p', { text: `You lasted ${Math.round(game.round.clock)} seconds. ${bestWords(id, best, stage.slowed)}` }), body, el('div', { class: 'row' }, again, button(`Drill: ${drill.name}`, go(drill.id)), film, back)); return; }
  if (!isDrill(id)) { practice(c); return; }
  const timed = isTimed(id), value = timed ? game.arena.score().red.total : Math.round(game.round.clock * 100) / 100, better = (a: number, b: number | undefined) => b === undefined || (timed ? a > b : a < b);
  const { medal, says } = medalWords(r, value), best = !daily && !stage.slowed && offerBest(id, value, !timed);
  if (best && !timed) saveArena({ ghosts: { ...arenaSaved().ghosts, [id]: { make: plan.picks.make, at: stage.track } } });
  const today = dayOf(new Date());
  if (daily && !stage.slowed && better(value, arenaSaved().days[today])) saveArena({ days: { ...arenaSaved().days, [today]: value } });
  const shots = stage.counts;
  show(scoreWords(id, value), medal && !stage.slowed ? el('p', { class: 'medal-line' }, el('i', { class: `medal is-${medal}` }), medalName(medal)) : null,
    el('p', { text: `${daily ? `Your best today is ${scoreWords(id, arenaSaved().days[today] ?? value)}.` : best && !timed ? 'Your best time in this browser. Race its ghost next.' : bestWords(id, best, stage.slowed)} ${stage.slowed ? '' : says}` }),
    shots.launched ? el('p', { text: `${shots.went} of ${shots.launched} shots went in.` }) : null, el('div', { class: 'row' }, again, film, back));
}
function bestWords(id: RoundId, isNew: boolean, slowed: boolean): string {
  const was = arenaSaved().best[id];
  if (slowed) return 'Slow motion is for practice, so it does not save a best.';
  return isNew ? 'Your best in this browser.' : was === undefined ? '' : `Your best is ${id === 'rush' ? tipsWords(was) : id === 'auto' ? `${was} points` : scoreWords(id, was)}.`;
}

/* ---------------------------------------------------------------- autos */
function autoPath(c: Ctx): void {
  const now = picked('auto'), box = el('p', { class: 'pick-says', text: now.says });
  c.sheet('side', 'Auto path', top('Auto path', { text: 'Back', go: () => practice(c) }), el('p', { text: 'Pick a program. It drives alone for 30 seconds, and you watch.' }),
    select('Program', choices('auto').map((a) => ({ id: a.id, name: a.name })), now.id, (id) => { saveArena({ autoPick: id }); mount(box, picked('auto').says); }), box,
    el('div', { class: 'row' }, button('Run it', () => runAuto(c), true), button('Open it in the Code Lab', () => { c.open = { program: `preset:auto:${picked('auto').id}` }; c.go('lab'); })));
}
function runAuto(c: Ctx): void {
  const auto = picked('auto'), spec = robotNow(), picks = { ...picksNow(), side: 'red' as const }, start = placeAt(picks.place ?? 'corner', 'red', 0.2286);
  const plan: Plan = { mode: 'practice', id: 'auto', picks, change: { start, ...(needsFloor(auto.id) || picks.floor ? { floor: true } : {}) }, ...programs(), auto: javaFor('auto', auto.id, spec), hands: false, seed: 1 };
  c.play({ plan, quit: { text: 'Back to Practice', go: () => practice(c) }, again: () => runAuto(c), over() {
    const p = c.stage.game.arena.autoNow().red, best = !c.stage.slowed && offerBest('auto', p.total, false);
    c.stage.sound.play('medal');
    c.sheet('side', 'Auto results', el('h1', { text: `${auto.name}: ${p.total} points` }), el('dl', { class: 'facts' }, ...([['LEAVE', p.leave], ['HIVE TIPS', p.tips], ['Parking', p.park]] as const).map(([k, v]) => el('div', {}, el('dt', { text: k }), el('dd', { text: String(v) })))), el('p', { text: bestWords('auto', best, c.stage.slowed) }),
      el('div', { class: 'row' }, button('Run it again', () => runAuto(c), true), button('Try another', () => autoPath(c)), button('Watch the replay', () => c.watch(c.stage.game.past, 1)), button('Back to Practice', () => practice(c))));
  } });
}
function record(c: Ctx): void {
  const spec = robotNow(), picks = { ...picksNow(), side: 'red' as const, noFouls: true }, start = placeAt(picks.place ?? 'corner', 'red', 0.2286), p = programs();
  const plan: Plan = { mode: 'practice', id: 'free', picks, change: { start, loose: [] }, ...p, drive: javaFor('drive', 'standard', spec), auto: undefined, auto2: undefined, drive2: undefined, seed: 1, record: true, says: 'Recording. Drive the auto you want. You have 30 seconds.' };
  c.play({ plan, over() { /* The recording ends it. */ }, quit: { text: 'Stop without saving', go: () => practice(c) }, again: () => record(c) });
}
/** What was driven, as Java. */
export function recordedScreen(c: Ctx, lines: string[]): void {
  const java = autoWith(lines, 'Recorded auto');
  c.stage.sound.play('medal');
  c.sheet('side', 'Your recorded auto', el('h1', { text: 'Here is your driving as Java' }), el('p', { text: 'The program goes to the corners of your path and launches where you launched. It will not copy every wobble.' }), el('pre', { class: 'recorded', text: lines.join('\n') }),
    el('div', { class: 'row' }, button('Open it in the Code Lab', () => { c.recorded = java; c.go('lab'); }, true), button('Record again', () => record(c)), button('Back to Practice', () => practice(c))));
}
