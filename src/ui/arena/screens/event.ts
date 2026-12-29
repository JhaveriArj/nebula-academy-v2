import data from '../../../../content/arena/event.json';
import { arenaSaved, saveArena } from '../../../progress/arenaStore';
import { crewFor, finishKnockout, finishMatch, lineUp, newEvent, picking, rankings, readEvent, ROUNDS_EACH, startPlayoffs, teamName, teamOf, yourAlliance, yourMatch, YOU, type EventState } from '../../../sim/arena/event';
import type { Alliance } from '../../../sim/biobuzz';
import { el } from '../../dom';
import type { Ctx } from '../ctx';
import { button } from '../parts';
import { picked, picksNow, programs, robotNow, robotWords } from '../setup';
import type { Plan } from '../stage';
import { matchResults, resultOf } from './results';

/* An event: five qualification matches, rankings, picking an ALLIANCE, and playoffs. Every team is invented. */

const keep = (e: EventState | null) => saveArena({ event: e });
const table = (cls: string, head: readonly string[], rows: readonly { cells: readonly string[]; you?: boolean }[]) => el('div', { class: 'scroll' }, el('table', { class: cls }, el('thead', {}, el('tr', {}, ...head.map((h) => el('th', { scope: 'col', text: h })))), el('tbody', {}, ...rows.map((r) => el('tr', r.you ? { class: 'is-you' } : {}, ...r.cells.map((x, i) => el(i === 1 ? 'th' : 'td', i === 1 ? { scope: 'row', text: x } : { text: x })))))));

export function eventScreen(c: Ctx, head: HTMLElement, back: () => void): void {
  const e = readEvent(arenaSaved().event), show = (...nodes: (HTMLElement | null)[]) => { c.sheet('wide', data.name, head, el('div', { class: 'event' }, ...nodes)); };
  const notes = el('details', { class: 'arena-moments' }, el('summary', { text: 'What is simpler than a real event' }), el('ul', {}, ...data.simple.map((t) => el('li', { text: t }))));
  if (!e) {
    show(el('h2', { text: data.name }), el('p', { text: `12 invented teams. You play ${ROUNDS_EACH} qualification matches with a different partner each time. The top 4 teams pick partners for the playoffs.` }), el('p', { text: `You bring ${robotWords(robotNow().make).name}, with ${picked('auto').name} and ${picked('drive').name}. You can change these between matches, under Set up a match or in the Garage.` }), arenaSaved().trophies ? el('p', { text: `Events you have won: ${arenaSaved().trophies}` }) : null,
      el('div', { class: 'row' }, button('Start an event', () => { keep(newEvent(1 + Math.floor(Math.random() * 1e6))); back(); }, true)), notes);
    return;
  }
  const leave = button('End this event', () => c.ask('End this event?', 'Its matches and rankings go away. This cannot be undone.', { text: 'End it', go: () => { keep(null); back(); } }, { text: 'Keep playing', main: true }));
  const order = rankings(e), ranks = table('ranks', ['', 'Team', 'Ranking score', 'Won', 'Lost', 'Tied'], order.map((r) => ({ you: r.id === YOU, cells: [String(r.rank), teamName(r.id), r.score.toFixed(2), String(r.won), String(r.lost), String(r.tied)] })));
  const next = lineUp(e), played = e.quals.filter((m) => m.result && [...m.red, ...m.blue].includes(YOU)).length;
  const seats = next ? el('div', { class: 'seats' }, ...(['red', 'blue'] as const).map((w) => el('div', { class: `is-${w}` }, el('h3', { text: w === 'red' ? 'Red' : 'Blue' }), ...(w === next.who ? [YOU, next.partner] : next.them).map((id) => el('p', {}, el('strong', { text: teamName(id) }), el('span', { text: id === YOU ? robotWords(robotNow().make).name : robotWords(teamOf(id)!.crew.spec.make).role })))))) : null;
  if (e.stage === 'quals') show(el('h2', { text: next!.name }), el('p', { text: `Your match ${played + 1} of ${ROUNDS_EACH}` }), seats, el('div', { class: 'row' }, button('Play this match', () => playIt(c, e, back), true), leave), played ? el('h2', { text: 'Rankings' }) : null, played ? ranks : null, notes);
  else if (e.stage === 'pick') pick(e);
  else if (e.stage === 'playoffs') show(el('h2', { text: next ? next.name : 'Playoffs' }), el('p', { text: 'Lose twice and you are out.' }), seats, el('div', { class: 'row' }, next ? button('Play this match', () => playIt(c, e, back), true) : null, leave), bracket(e), notes);
  else {
    const won = e.champion !== null && e.champion === yourAlliance(e);
    show(el('h2', { text: won ? 'Your ALLIANCE won the event' : e.champion === null ? 'The event is over' : `${e.alliances[e.champion]!.map(teamName).join(' and ')} won the event` }), el('p', { text: `You finished the qualification matches in place ${order.find((r) => r.id === YOU)!.rank} of 12.` }), el('div', { class: 'row' }, button('Start another event', () => { keep(newEvent(1 + Math.floor(Math.random() * 1e6))); back(); }, true)), bracket(e), el('h2', { text: 'Rankings' }), ranks);
  }

  function pick(ev: EventState): void {
    const p = picking(ev, null), mine = p.captain === YOU, done = (yours: string | null) => { const all = picking(ev, yours); const now = startPlayoffs(ev, all.alliances); keep(now); trophy(now); back(); };
    const already = p.alliances.map((a, i) => el('li', { text: `ALLIANCE ${i + 1}: ${a.map(teamName).join(' and ')}` }));
    show(el('h2', { text: 'Picking ALLIANCES' }), already.length ? el('ol', { class: 'alliances' }, ...already) : null,
      mine ? el('p', { text: `You are the captain of ALLIANCE ${p.alliances.length + 1}. Pick your partner for the playoffs.` }) : el('p', { text: p.alliances.some((a) => a.includes(YOU)) ? 'Another team picked you. You are in the playoffs.' : 'No ALLIANCE picked you this time, so you watch the playoffs.' }),
      mine ? el('div', { class: 'teams' }, ...p.free.map((id) => { const r = order.find((x) => x.id === id)!; return el('button', { type: 'button', class: 'drill', onclick: () => done(id) }, el('strong', { text: teamName(id) }), el('span', { class: 'drill-says', text: robotWords(teamOf(id)!.crew.spec.make).role }), el('span', { class: 'drill-best', text: `Rank ${r.rank}, ${Math.round(r.clean)} points a match` })); })) : el('div', { class: 'row' }, button('Go to the playoffs', () => done(null), true)));
  }
}
function bracket(e: EventState): HTMLElement {
  const name = (i: number) => e.alliances[i]!.map(teamName).join(' and ');
  return el('section', {}, el('h2', { text: 'Playoffs' }), el('ol', { class: 'bracket' }, ...e.bracket.map((k) => el('li', { class: [k.red, k.blue].includes(yourAlliance(e)) ? 'is-you' : '' }, el('h3', { text: k.name }), ...(['red', 'blue'] as const).map((w: Alliance) => el('p', { class: `is-${w}${k.winner === k[w] ? ' is-won' : ''}` }, el('span', { text: name(k[w]) }), el('strong', { text: k.results.map((r) => String(r[w].points)).join(', ') || '' })))))));
}
function trophy(e: EventState): void { if (e.stage === 'done' && e.champion !== null && e.champion === yourAlliance(e)) saveArena({ trophies: arenaSaved().trophies + 1 }); }

function playIt(c: Ctx, e: EventState, back: () => void): void {
  const l = lineUp(e)!, picks = picksNow(), { size: _, ...own } = picks;
  const plan: Plan = { mode: 'play', id: 'full', picks: { ...own, side: l.who, size: 2, crew: crewFor(l), level: 'hard' }, ...programs(), says: `${l.name}. Your partner is ${teamName(l.partner)}.` };
  c.play({ plan, quit: { text: 'Leave this match', go: back }, more: () => [el('p', { text: 'If you leave now, this match waits for you.' })], over() {
    const r = resultOf(c), now = e.stage === 'quals' ? finishMatch(e, r) : finishKnockout(e, r);
    keep(now); trophy(now);
    const left = yourMatch(now);
    matchResults(c, { plan, back, next: { text: now.stage === 'pick' ? 'See the final rankings' : left || now.stage === 'playoffs' ? 'Next match' : 'Back to the event', go: back } });
  } });
}
