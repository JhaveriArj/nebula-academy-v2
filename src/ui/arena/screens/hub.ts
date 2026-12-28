import words from '../../../../content/arena/arena.json';
import { arenaSaved } from '../../../progress/arenaStore';
import { dailyFor, dayOf } from '../../../sim/arena/daily';
import { el } from '../../dom';
import type { Ctx, Section } from '../ctx';
import { button } from '../parts';
import { ROUNDS } from '../menu';
import { robotNow, robotWords } from '../setup';

/* The first screen: five places to go. Play and Showdown are the big ones. */

export function hub(c: Ctx): void {
  c.backdrop();
  const s = arenaSaved(), today = dailyFor(dayOf(new Date())), drill = ROUNDS.find((r) => r.id === today.drill)!;
  const way = (to: Section, name: string, says: string, big = false) => el('button', { type: 'button', class: big ? 'way is-big' : 'way', onclick: () => c.go(to) }, el('strong', { text: name }), el('span', { text: says }));
  c.sheet('hub', 'The arena',
    el('header', { class: 'hub-top' }, el('h1', { text: 'BIOBUZZ driver practice' }), el('p', { text: 'Drive a robot through this season’s FTC game.' })),
    el('nav', { class: 'ways', 'aria-label': 'Arena' },
      way('play', 'Play', 'A whole match, 2 against 2', true),
      way('showdown', 'Showdown', 'Party game for two. Not FTC rules', true),
      way('practice', 'Practice', s.days[today.day] === undefined ? `Today: ${drill.name}` : 'Drills and free drive'),
      way('garage', 'Garage', `${robotWords(robotNow().make).name}, ${robotWords(robotNow().make).role.toLowerCase()}`),
      way('lab', 'Code Lab', 'Write Java and test it')),
    el('footer', { class: 'hub-foot' }, button('Settings', c.settings), el('a', { class: 'btn', href: '#/', text: 'Leave the arena' }), el('p', { text: words.independent })));
}
