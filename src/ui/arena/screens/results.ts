import words from '../../../../content/arena/arena.json';
import season from '../../../../content/season/biobuzz.json';
import { arenaSaved, offerBest } from '../../../progress/arenaStore';
import type { Tape } from '../../../sim/arena/game';
import { rankingOf } from '../../../sim/arena/score';
import { advise, mean, PRACTISE } from '../../../sim/arena/stats';
import type { Points } from '../../../sim/arena/world';
import type { Result } from '../../../sim/arena/event';
import type { Alliance } from '../../../sim/biobuzz';
import { el, mount, prefersReducedMotion } from '../../dom';
import type { Ctx } from '../ctx';
import { fieldMap } from '../fieldMap';
import { moments, ROUNDS, ruleWords, simplified } from '../menu';
import { button, saveFile } from '../parts';
import type { Plan } from '../stage';
import { startDrill } from './practice';

/* After a match: the score line by line, ranking points, what your robot did, and one thing to practice. */

const LINES: readonly { name: string; of: (p: Points) => number; auto?: true }[] = [
  { name: words.points.leave, of: (p) => p.auto.leave, auto: true }, { name: words.points.autoTip, of: (p) => p.auto.tips * season.points.auto.hiveTip, auto: true }, { name: words.points.autoPark, of: (p) => p.auto.park, auto: true },
  { name: words.points.tip, of: (p) => p.tipPoints }, { name: words.points.cell, of: (p) => p.cell }, { name: words.points.garden, of: (p) => p.garden }, { name: words.points.nectar, of: (p) => p.nectar }, { name: words.points.flower, of: (p) => p.flower }, { name: words.points.park, of: (p) => p.park }, { name: 'Fouls by the other side', of: (p) => p.fouls }];

/** The result in the shape an event keeps. */
export function resultOf(c: Ctx): Result {
  const s = c.stage.game.arena.score(), rank = rankingOf(s), side = (w: Alliance) => ({ points: s[w].total, clean: s[w].total - s[w].fouls, tips: s[w].tips + s[w].auto.tips, auto: s[w].auto.total, rp: rank[w].total });
  return { red: side('red'), blue: side('blue') };
}

export function matchResults(c: Ctx, on: { plan: Plan; back: () => void; again?: () => void; tape?: Tape; /** In an event: what comes after. */ next?: { text: string; go: () => void } | readonly HTMLElement[]; title?: string; /** How a best of three stands. */ line?: string; }): void {
  const { stage } = c, { game, sound, stats, plan } = stage, s = game.arena.score(), rank = rankingOf(s), us = game.arena.me.who, them = us === 'red' ? 'blue' as const : 'red' as const, tape = on.tape ?? game.tape();
  const alone = plan.picks.size === 0, two = !!plan.picks.two;
  const lines = LINES.filter((l) => l.of(s.red) || l.of(s.blue)), cell = (w: Alliance) => el('td', { class: `is-${w}` });
  const rows = lines.map((l) => el('tr', {}, el('th', { scope: 'row', text: l.name }), cell('red'), cell('blue')));
  const total = el('tr', { class: 'is-total' }, el('th', { scope: 'row', text: 'Total' }), cell('red'), cell('blue')), points = el('tr', { class: 'is-rank' }, el('th', { scope: 'row', text: 'Ranking points' }), cell('red'), cell('blue'));
  const head = el('h1', { text: 'Match over' }), after = el('div', { class: 'after', hidden: true });
  const table = el('table', { class: 'scores' }, el('thead', {}, el('tr', {}, el('th'), el('th', { scope: 'col', class: 'is-red', text: 'Red' }), el('th', { scope: 'col', class: 'is-blue', text: 'Blue' }))), el('tbody', {}, ...rows, total, alone ? null : points));
  const skip = button('Show it all', () => finish());
  const sheet = c.sheet('results', 'Match results', head, table, el('div', { class: 'row' }, skip), after);
  let shown = 0, timer = 0, sum = { red: 0, blue: 0 };
  const fill = (row: HTMLElement, red: string, blue: string) => { row.classList.add('is-on'); row.children[1]!.textContent = red; row.children[2]!.textContent = blue; };
  const step = (quiet: boolean) => {
    const l = lines[shown];
    if (!l) return false;
    fill(rows[shown]!, String(l.of(s.red)), String(l.of(s.blue)));
    sum = { red: sum.red + l.of(s.red), blue: sum.blue + l.of(s.blue) };
    fill(total, String(sum.red), String(sum.blue));
    shown++;
    if (!quiet) sound.play('row');
    return true;
  };
  function finish(): void {
    clearTimeout(timer);
    while (step(true)) { /* The rest at once. */ }
    fill(total, String(s.red.total), String(s.blue.total));
    fill(points, String(rank.red.total), String(rank.blue.total));
    const won = s[us].total - s[them].total;
    head.textContent = on.title ?? (alone ? `You scored ${s[us].total}` : won === 0 ? 'A tie' : two ? `${won > 0 === (us === 'red') ? 'Red' : 'Blue'} wins` : won > 0 ? 'You win' : `${them === 'red' ? 'Red' : 'Blue'} wins`);
    sound.play(won > 0 || alone ? 'medal' : 'row');
    skip.parentElement!.remove();
    detail();
  }
  function detail(): void {
    const why = (['swarm', 'pollinator1', 'pollinator2'] as const).filter((k) => rank[us][k]).map((k) => words.points[k]), n = stats.now, shots = n.shots.filter((x) => x.in !== null), went = shots.filter((x) => x.in).length;
    const best = !on.tape && !two && !stage.slowed && offerBest('full', s[us].total, false), was = arenaSaved().best.full;
    const called = game.arena.referee.calls.filter((k) => k.by === 0 && (k.level === 'minor' || k.level === 'major')), fouls = called.length, often = (id: string) => called.filter((k) => k.rule === id).length;
    // The rule that was broken most is the one to talk about.
    const worst = called.map((k) => k.rule).sort((p, q) => often(q) - often(p))[0];
    const lesson = advise(n, { mine: { nectar: s[us].nectar, flower: s[us].flower, park: s[us].park, tips: s[us].tips }, fouls, size: (plan.picks.size ?? 2) }), drill = ROUNDS.find((r) => r.id === (lesson === 'fouls' && worst === 'G418' ? 'flower' : PRACTISE[lesson]))!;
    const num: Record<string, number> = { stand: n.still, stuck: n.blocked, miss: shots.length - went, aim: n.aiming, slow: mean(n.cycles), park: season.points.driver.park };
    const says = (words.advice as Record<string, string>)[lesson]!.replace('{n}', String(Math.round(num[lesson] ?? 0))).replace('{of}', String(shots.length)).replace('{call}', worst ? ruleWords(worst).call : '');
    const fact = (name: string, value: string) => el('div', {}, el('dt', { text: name }), el('dd', { text: value }));
    mount(after,
      on.line ? el('p', { text: on.line }) : null,
      why.length ? el('p', { text: `Bonus ranking points. ${why.join('. ')}.` }) : null,
      on.tape ? null : el('p', { text: `${best ? 'Your best score in this browser.' : was ? `Your best score is ${was}.` : ''}${game.arena.referee.soft ? ` ${words.official.soft}` : ''}` }),
      el('div', { class: 'row' }, ...(on.next ? 'text' in on.next ? [button(on.next.text, on.next.go, true)] : on.next : []), on.next ? null : on.again ? button(on.tape ? 'Watch it again' : 'Play again', on.again, true) : null, button('Watch the replay', () => c.watch(game.past, 1)), button('Save this match', () => saveFile(`nebula-match-${s.red.total}-${s.blue.total}.json`, JSON.stringify(tape))), on.next ? null : button('Back to Play', on.back)),
      on.tape ? null : el('section', { class: 'advice' }, el('h2', { text: two ? 'Player 1, practice this next' : 'Practice this next' }), el('p', { text: says }), on.next ? null : button(`Drill: ${drill.name}`, () => { c.go('practice'); startDrill(c, drill.id); })),
      el('section', {}, el('h2', { text: two ? 'Player 1’s robot' : 'Your robot' }),
        el('dl', { class: 'facts' }, fact('Trips', String(n.cycles.length)), fact('Average trip', n.cycles.length ? `${mean(n.cycles).toFixed(1)} s` : 'None'), fact('Quickest trip', n.cycles.length ? `${Math.min(...n.cycles).toFixed(1)} s` : 'None'), fact('Shots in', `${went} of ${shots.length}`), fact('Standing still', `${Math.round(n.still)} s`), fact('Pushing on things', `${Math.round(n.blocked)} s`), fact('Drove', `${Math.round(n.metres)} m`), fact('Top speed', `${n.top.toFixed(1)} m/s`)),
        el('figure', { class: 'heat' }, fieldMap('Where your robot spent its time, and where it launched from', { heat: n.heat, shots: n.shots }), el('figcaption', { text: 'Orange squares show where your robot spent its time. Dots are shots that went in. Crosses missed.' }))),
      moments(game.items, (i) => c.watch(game.past.filter((m) => m.shown.t > i.t - 3.5 && m.shown.t < i.t + 1.8), 0.5)), simplified());
    after.hidden = false;
    after.querySelector<HTMLElement>('.btn-go')?.focus({ preventScroll: true });
    sheet.scrollTop = 0;
  }
  const still = arenaSaved().calm || prefersReducedMotion() || !!on.tape;
  sound.play('end');
  if (still) finish(); else { const tick = () => { if (step(false)) timer = window.setTimeout(tick, 520); else timer = window.setTimeout(finish, 500); }; timer = window.setTimeout(tick, 900); }
  c.leave(() => clearTimeout(timer));
}
