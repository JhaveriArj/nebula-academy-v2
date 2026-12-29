import './showdown.css';
import * as THREE from 'three';
import { SERVER } from '../../../net/address';
import { arenaSaved, saveArena } from '../../../progress/arenaStore';
import { Brain, SKILLS, type Skill } from '../../../sim/showdown/brain';
import { REST, Showdown, TICK, type Ev, type Hands } from '../../../sim/showdown/game';
import { FEELS, FIGHTERS, other, RULES, SIDES, type FeelId, type FighterId, type Side } from '../../../sim/showdown/rules';
import type { Shown } from '../../../sim/arena/world';
import type { End } from '../../../net/showdown';
import type { Ctx } from '../ctx';
import type { Guest } from '../stage';
import { castOf, Frames } from './frames';
import { createHolding, type Device, type Holding, type Names } from './hands';
import { art, createPartyHud, fingers, type Item, type Seat } from './hud';
import { createLook, lit } from './look';
import { createPartySound, type PartySound } from './sound';

/* Showdown on the screen: who is playing, the match, and playing again. The rules are in src/sim/showdown. Nothing here
   is saved: the streak is forgotten when the page closes. */

/** A match that another browser is part of. */
export interface PartyNet {
  end: End;
  /** Every picture. It says why the match stands still, or null. */
  frame(at: number): string | null;
  /** The match is over. It gives the buttons for what comes next, and a line that says what the friend does. */
  over(winner: Side): { items: Item[]; says(): string };
  hide(yes: boolean): void;
  leave(): void;
}
/** The end of a round, to be shown once more. */
interface Past { game: Showdown; /** One sixtieth of a second on, or false at the end. */ step(): boolean }
interface Chair { device: Device | 'cpu'; fighter: FighterId; ready: boolean; kept?: boolean }

/** What was picked last, until the page closes. */
const kept: { feel: FeelId; skill: Skill; split: boolean; fighter: Record<Side, FighterId>; streak: { side: Side; n: number } | null } = { feel: 'C', skill: 'easy', split: false, fighter: { red: 'fast', blue: 'heavy' }, streak: null };
const TEACH_S = 20;
/** Ticks the second game stays behind, so the end of a round can be shown again. */
const BEHIND = 165;
const WHY = { far: 'Too far', side: 'Other side', empty: 'No balls', tipping: 'It is tipping' } as const;

export function showdown(c: Ctx, net: PartyNet | null = null): void {
  const { stage } = c, { view } = stage, look = createLook(), hands: Holding = createHolding(), saved = arenaSaved(), sound: PartySound = globalThis.nebulaSound?.() ?? createPartySound(saved.muted, saved.volume);
  const chairs: Record<Side, Chair | null> = { red: null, blue: null };
  let at: 'join' | 'play' | 'done' = 'join', game = new Showdown({ feel: kept.feel, red: kept.fighter.red, blue: kept.fighter.blue, seed: 1 }), late: Showdown | null = null, past: Past | null = null, behind: [Hands, Hands][] = [];
  let frames = new Frames(), old = new Frames(), a: Shown = frames.shown(game, TICK), b = a, cast = castOf(kept.fighter.red, kept.fighter.blue), acc = 0, pace = 1, freeze = 0, slowFor = 0, paused = false, gone = false, count: number | null = null, teach = 0, spin = 0, wasBack = 0, thudAt = -99;
  let brains: Partial<Record<Side, Brain>> = {}, soonAt = 9, praised = 0, ended = 0, held = '';
  const cantSay: Record<Side, { text: string; left: number }> = { red: { text: '', left: 0 }, blue: { text: '', left: 0 } }, ringWas = { red: false, blue: false };
  const color = { red: `var(${lit('red')})`, blue: `var(${lit('blue')})`, gold: 'var(--showdown-gold)', white: 'var(--sky-ink)' }, white = new THREE.Color(1, 1, 1);
  const calm = () => arenaSaved().calm || matchMedia('(prefers-reduced-motion: reduce)').matches;
  const cpu = () => SIDES.find((s) => chairs[s]?.device === 'cpu') ?? null;

  const hud = createPartyHud({
    // One pair of thumbs is one player. The other side is for a controller, a keyboard or the computer.
    join(s) { if (fingers()) { if (SIDES.some((x) => chairs[x]?.device === 'touch')) return; chairs[s] = { device: 'touch', fighter: kept.fighter[s], ready: false }; count = null; recast(); } else mouse(s);
      sound.play('join', s === 'red' ? -0.5 : 0.5); },
    step: (s, by) => { mouse(s); turn(s, by); }, accept: (s) => { mouse(s); accept(s); }, skill(k) { kept.skill = k; const s = SIDES.find((x) => chairs[x]); if (s && !chairs[s]!.ready) accept(s); }, feel, pause, leave,
    split() { kept.split = !kept.split; look.own(net ? net.end.side : kept.split && !cpu() ? 'split' : 'shared'); }, isSplit: () => kept.split,
    online: SERVER && !net ? () => { const go = online; go(); } : null,
  });
  stage.element.append(hud.element);
  const touch = createTouch(hands, () => { if (at === 'join' && !SIDES.some((s) => chairs[s]?.device === 'touch')) sit('touch'); });
  hud.element.append(touch);

  /* ---------------------------------------------------------------- who is playing */
  function sit(device: Device): void {
    const free = SIDES.find((s) => !chairs[s]);
    if (!free) return;
    chairs[free] = { device, fighter: kept.fighter[free], ready: false };
    count = null; sound.play('join', free === 'red' ? -0.5 : 0.5); recast();
  }
  /** Somebody uses the mouse on an empty side: that side joins with a half of the keyboard. */
  function mouse(s: Side): void { if (!chairs[s]) { chairs[s] = { device: s === 'red' ? 'left' : 'right', fighter: kept.fighter[s], ready: false }; recast(); } }
  function turn(s: Side, by: number): void {
    const p = chairs[s];
    if (!p || p.ready || p.kept) return;
    p.fighter = kept.fighter[s] = FIGHTERS[(FIGHTERS.indexOf(p.fighter) + by + FIGHTERS.length) % FIGHTERS.length]!;
    sound.play('move', s === 'red' ? -0.5 : 0.5); recast();
  }
  function accept(s: Side): void { const p = chairs[s]; if (!p || p.ready) return; p.ready = true; sound.play('ok', s === 'red' ? -0.5 : 0.5); if (!chairs[other(s)]) count = 3; }
  /** Puts the picked robots on the field, turning. */
  function recast(): void { cast = castOf(chairs.red?.fighter ?? kept.fighter.red, chairs.blue?.fighter ?? kept.fighter.blue); }
  function feel(f: FeelId): void {
    kept.feel = f;
    if (at === 'join') { sound.play('move'); return; }
    if (net) return;
    paused = false; hud.menu(null); start();
    hud.note(`${f}: ${FEELS[f].name}`);
  }
  function toJoin(keep: Side | null = null): void {
    at = 'join'; count = null; paused = false; hud.menu(null); hud.clear(); late = past = null; brains = {};
    for (const s of SIDES) { if (s === keep && chairs[s]) Object.assign(chairs[s]!, { ready: true, kept: true }); else chairs[s] = null; }
    game = new Showdown({ feel: kept.feel, red: kept.fighter.red, blue: kept.fighter.blue, seed: 1 }); frames = new Frames();
    for (const s of SIDES) { game.bots[s].held = []; }
    for (const q of game.balls) if (q.at === 'held' || (q.z > 0.3 && Math.abs(q.x) < 1.6)) q.at = 'off';
    look.use(game, 'pick'); look.own('shared'); hud.show('join'); sound.music('menu'); recast();
  }
  function joining(ms: number): void {
    for (const { device, move } of hands.pressed()) {
      const s = SIDES.find((x) => chairs[x]?.device === device);
      if (!s) { if (move === 'go' || move === 'back') sit(device); continue; }
      const p = chairs[s]!;
      if (p.kept) continue;
      if (move === 'left' || move === 'right') turn(s, move === 'left' ? -1 : 1);
      else if (move === 'go') accept(s);
      else if (move === 'back') { if (p.ready) { p.ready = false; count = null; } else { chairs[s] = null; count = null; } sound.play('move'); }
      else if (!chairs[other(s)]) { kept.skill = SKILLS[Math.max(0, Math.min(2, SKILLS.indexOf(kept.skill) + (move === 'down' ? 1 : -1)))]!; sound.play('move'); }
    }
    for (const s of SIDES) if (chairs[s] && chairs[s]!.device !== 'cpu' && !hands.here(chairs[s]!.device as Device)) chairs[s] = null;
    const alone = SIDES.find((s) => !chairs[s]), one = alone && chairs[other(alone)];
    if (count !== null) {
      if (!alone || !one?.ready) count = null;
      else if (!one.kept) {
        const was = Math.ceil(count); count -= ms / 1000;
        if (count <= 0) { chairs[alone] = { device: 'cpu', fighter: FIGHTERS.filter((f) => f !== one.fighter)[Math.floor(Math.random() * 3)]!, ready: true }; start(); return; }
        if (Math.ceil(count) !== was) sound.play('soon', 0, 1 - count / 3);
      }
    }
    if (SIDES.every((s) => chairs[s]?.ready)) { start(); return; }
    spin += ms / 1000;
    SIDES.forEach((s, n) => { const o = game.bots[s]; o.x = n ? 0.62 : -0.62; o.z = 1.02; o.heading = (calm() ? 0.6 : spin * 0.9) + (n ? 0.4 : 2.4); o.vx = o.vz = 0; });
    const seat = (s: Side): Seat => {
      const p = chairs[s], title = s === 'red' ? 'P1' : 'P2', keep = SIDES.some((x) => chairs[x]?.kept);
      return p ? { state: p.kept ? 'kept' : p.ready ? 'ready' : 'picking', fighter: p.fighter, names: p.device === 'cpu' || p.device === 'touch' ? null : hands.names(p.device), title, says: p.kept ? (kept.streak?.side === s ? `${kept.streak.n} ${kept.streak.n === 1 ? 'win' : 'wins in a row'}` : 'Stays') : 'Ready' }
        : { state: 'empty', fighter: kept.fighter[s], names: null, title, says: keep ? 'Next player: press a button' : fingers() && !SIDES.some((x) => chairs[x]) ? 'Tap to join' : 'Press a button to join' };
    };
    hud.seats({ red: seat('red'), blue: seat('blue') }, { skill: kept.skill, count: count === null ? null : Math.ceil(count), feel: kept.feel, keep: SIDES.some((x) => chairs[x]?.kept), note: count !== null ? 'Playing the computer. Press a button to join instead.' : !SIDES.some((s) => chairs[s]) ? (fingers() ? '' : 'Keyboard: F for player 1, / for player 2. Controller: A.') : '' });
  }

  /* ---------------------------------------------------------------- the match */
  function start(): void {
    const setup = { feel: kept.feel, red: chairs.red?.fighter ?? 'fast', blue: chairs.blue?.fighter ?? 'heavy', seed: 1 + Math.floor(Math.random() * 1e6) } as const;
    game = net?.end.game ?? new Showdown(setup); late = net ? null : new Showdown(setup); past = null; behind = [];
    begin();
  }
  function begin(): void {
    at = 'play'; frames = new Frames(); old = new Frames(); a = b = frames.shown(game, TICK); cast = castOf(game.setup.red, game.setup.blue); acc = freeze = slowFor = 0; pace = 1; teach = 0; paused = false; soonAt = 9;
    brains = {}; for (const s of SIDES) if (chairs[s]?.device === 'cpu') brains[s] = new Brain(s, kept.skill, game.setup.seed);
    look.use(game, 'play'); look.own(net ? net.end.side : kept.split && !cpu() ? 'split' : 'shared');
    look.tags({ red: tag('red'), blue: tag('blue') });
    hud.menu(null); hud.clear(); hud.show('play'); sound.music('play'); view.cut(); stage.focus();
  }
  const tag = (s: Side): string => (net ? (net.end.side === s ? 'YOU' : 'FRIEND') : chairs[s]?.device === 'cpu' ? 'CPU' : s === 'red' ? 'P1' : 'P2');
  const names = (): Record<Side, string> => net ? { red: net.end.side === 'red' ? 'You' : 'Friend', blue: net.end.side === 'blue' ? 'You' : 'Friend' } : { red: chairs.red?.device === 'cpu' ? 'Computer' : 'Player 1', blue: chairs.blue?.device === 'cpu' ? 'Computer' : 'Player 2' };
  const people = () => SIDES.filter((s) => chairs[s] && chairs[s]!.device !== 'cpu');
  const read = (s: Side): Hands => {
    const p = chairs[s];
    if (!p) return REST;
    if (p.device === 'cpu') return brains[s]!.read(game);
    // One person with a keyboard may use all of it.
    return hands.read(p.device, !people().some((x) => x !== s && (chairs[x]!.device === 'left' || chairs[x]!.device === 'right')));
  };
  const shake = (s: Side, strong: number, ms: number) => { const p = chairs[s]; if (p && p.device !== 'cpu') hands.rumble(p.device, strong, ms); };

  function step(): void {
    const showing = past;
    if (net) net.end.step(read(net.end.side));
    else {
      const red = read('red'), blue = read('blue');
      game.step(red, blue); behind.push([red, blue]);
      if (game.phase !== 'replay') while (late && behind.length > BEHIND) { const [r, u] = behind.shift()!; late.step(r, u); }
    }
    if (!showing) { a = b; b = frames.shown(game, TICK); }
    for (const e of game.events) happen(e);
  }

  /** Everything that happens has its own sound, movement, sparks and rumble. */
  function happen(e: Ev): void {
    const { shots } = look, pan = (x: number) => Math.max(-1, Math.min(1, x / 1.8)), bot = (s: Side) => game.bots[s], burst = (x: number, y: number, z: number, n: number, v: number, k: THREE.Color, up?: number) => view.sparks({ x, y, z }, n, v, k, up);
    switch (e.k) {
      case 'count': sound.play('count'); hud.call(String(e.n), color.white, 3, 700); if (e.n === 3) { sound.music('play'); hud.clear(); hud.call(game.round === 3 ? 'LAST ROUND' : `ROUND ${game.round}`, color.white, 6, 750); } break;
      case 'go': sound.play('go'); hud.call('GO', color.gold, 7, 600); break;
      case 'pick': { const o = bot(e.side); sound.play(e.gold ? 'gold' : 'pick', pan(o.x), o.held.length / 4); shake(e.side, 0.2, 50); burst(o.x, 0.2, o.z, e.gold ? 50 : 5, 0.9, look.gold); break; }
      case 'steal': { const o = bot(e.side); sound.play('steal', pan(o.x)); shake(e.side, 0.5, 120); burst(o.x, 0.4, o.z, 24, 1.5, look.color[e.side]); hud.call('STEAL', color[e.side], 3); break; }
      case 'wind': sound.play('wind', pan(bot(e.side).x)); break;
      case 'boost': { const o = bot(e.side); sound.play('boost', pan(o.x)); shake(e.side, 0.45, 110); burst(o.x - o.dx * 0.25, 0.08, o.z - o.dz * 0.25, 22, 1.7, look.color[e.side], 0.2); break; }
      case 'fire': { const o = bot(e.side); sound.play(e.mega ? 'mega' : 'fire', pan(o.x)); shake(e.side, e.mega ? 0.9 : 0.4, 80); burst(o.x, 0.45, o.z, e.perfect ? 14 : 4, 1.1, e.perfect ? look.gold : white, 1); if (e.mega) shots.hit(0.8); break; }
      case 'perfect': { const o = bot(e.side); sound.play('perfect', pan(o.x)); shake(e.side, 0.7, 160); look.wave(o.x, o.z, look.gold, 1.1); if (performance.now() - praised > 5000) { praised = performance.now(); hud.call('PERFECT', color.gold, 2, 700); } break; }
      case 'cant': sound.play('cant', pan(bot(e.side).x)); shake(e.side, 0.15, 60); cantSay[e.side] = { text: WHY[e.why], left: 1.3 }; if (e.why === 'far' || e.why === 'side') look.guide(e.side, 1.8); break;
      case 'in': { const m = game.mouth(e.side, game.hives[e.side].up); sound.play('in', pan(m.x), game.near(e.side)); shake(e.side, 0.3, 70); burst(m.x, m.y, m.z, e.mega ? 60 : e.perfect ? 22 : 9, e.mega ? 2 : 1.1, e.perfect ? look.gold : look.color[e.side]); if (e.mega) { shots.hit(1.2); look.flash(look.gold, 0.3); } break; }
      case 'miss': sound.play('miss', pan(e.x)); burst(e.x, e.y, e.z, 5, 0.8, white); break;
      case 'blocked': sound.play('blocked', pan(e.x)); shake(e.side, 0.8, 140); burst(e.x, e.y, e.z, 40, 1.9, look.color[e.side]); hud.call('BLOCKED', color[e.side], 3); shots.hit(0.6); break;
      case 'hit': {
        const f = game.feel;
        sound.play('hit', pan(e.x), e.force); shake(e.side, 1, 260); shake(e.by, 0.7, 150); burst(e.x, 0.25, e.z, 40 + 50 * e.force, 2.6, look.color[e.by]); look.wave(e.x, e.z, look.color[e.by], 1.3 + f.kick * 0.5);
        if (!calm() && !net) freeze = Math.max(freeze, f.freezeS * (0.6 + 0.7 * e.force));
        shots.hit(f.kick * (0.7 + 0.6 * e.force)); if (f.shock) look.flash(white, 0.25);
        break;
      }
      case 'wall': sound.play('wall', pan(e.x)); shake(e.side, 1, 420); burst(e.x, 0.2, e.z, 70, 2.4, look.gold); look.wave(e.x, e.z, look.gold, 1.4); shots.hit(1.1 * game.feel.kick); if (!calm() && !net) freeze = Math.max(freeze, 0.06); break;
      case 'clash': sound.play('clash', pan(e.x)); for (const s of SIDES) shake(s, 0.9, 180); burst(e.x, 0.3, e.z, 60, 2.4, white); look.wave(e.x, e.z, white, 1.2); shots.hit(1); break;
      case 'guard': sound.play('guard', pan(e.x)); shake(e.side, 0.4, 100); shake(other(e.side), 0.9, 200); burst(e.x, 0.3, e.z, 40, 2, look.color[e.side]); look.wave(e.x, e.z, look.color[e.side], 1); hud.call('BLOCKED', color[e.side], 3); break;
      case 'thud': if (e.force < 0.3 || game.ticks - thudAt < 20) break; thudAt = game.ticks; sound.play('thud', pan(e.x), e.force); burst(e.x, 0.15, e.z, 4 + 10 * e.force, 1, white); if (e.force > 0.4) shots.hit(e.force * 0.5); break;
      case 'bump': { const x = game.hiveX(e.side), by = other(e.side); sound.play('bump', pan(x)); shake(by, 0.8, 160); burst(x, 1.2, 0, 26, 1.4, look.color[by]); shots.hit(0.7); break; }
      case 'tipping': sound.play('tipping', pan(game.hiveX(e.side))); break;
      case 'tip': {
        const x = game.hiveX(e.side), z = -game.hives[e.side].up * 0.45;
        sound.play('tip', pan(x)); shake(e.side, 1, 500); shake(other(e.side), 0.6, 300);
        for (const y of [0.4, 0.9, 1.4]) burst(x, y, z, 60, 3.2, y === 0.9 ? look.gold : look.color[e.side]);
        look.wave(x, z, look.color[e.side], 2.2); look.flash(look.color[e.side], 1); shots.hit(2.4); view.happened({ kind: 'tip', who: e.side, at: { x, y: 1, z } });
        hud.call(e.comeback ? 'COMEBACK' : 'TIP', color[e.side], 5, 1100); if (e.comeback) sound.play('comeback');
        if (!calm() && !net) slowFor = 0.75;
        break;
      }
      case 'last': sound.play('last'); break;
      case 'soon': soonAt = 4; break;
      case 'power': sound.play('power', 0); burst(e.x, 0.3, e.z, 30, 1.5, white); look.wave(e.x, e.z, white, 0.9); break;
      case 'took': { const o = bot(e.side); sound.play('took', pan(o.x)); shake(e.side, 0.6, 150); burst(o.x, 0.4, o.z, 36, 1.7, look.gold); break; }
      case 'use': { const o = bot(e.side), them = other(e.side); sound.play(e.power === 'mega' ? 'gold' : e.power, pan(o.x)); shake(e.side, 0.5, 140); burst(o.x, 0.4, o.z, 30, 1.6, look.color[e.side]); look.wave(o.x, o.z, look.color[e.side], e.power === 'magnet' ? 2 : 1.1); if (e.power === 'freeze' && game.bots[them].frozen > 0) { shake(them, 0.7, 300); burst(game.bots[them].x, 0.3, game.bots[them].z, 40, 1.3, white); } break; }
      case 'overtime': sound.play('overtime'); sound.music('over'); hud.call('OVERTIME', color.gold, 6, 1500); look.flash(look.gold, 0.5); break;
      case 'gold': sound.play('gold'); burst(e.x, 0.8, e.z, 60, 2, look.gold); look.wave(e.x, e.z, look.gold, 1.8); break;
      case 'drop': sound.play('drop'); break;
      case 'round': {
        for (const s of SIDES) shake(s, 1, s === e.side ? 700 : 300);
        sound.play('round'); sound.music('win'); if (e.gold) { look.flash(look.gold, 1); shots.hit(2.4); burst(game.hiveX(e.side), 1.4, 0, 160, 3.4, look.gold); if (!calm() && !net) slowFor = 0.75; }
        hud.call(e.comeback ? 'COMEBACK' : `${names()[e.side].toUpperCase()} ${names()[e.side] === 'You' ? 'WIN' : 'WINS'}`, color[e.side], 8, 1500);
        break;
      }
      case 'replay': {
        if (calm()) break;
        const g = late;
        past = net ? net.end.again() : g && { game: g, step() { const next = behind.shift(); if (!next || g.phase === 'replay') return false; g.step(...next); return true; } };
        if (!past) break;
        hud.show('replay'); sound.play('replay'); sound.music('menu'); look.use(past.game, 'replay'); old = new Frames(); a = b = old.shown(past.game, TICK); wasBack = 0;
        break;
      }
      case 'match': finish(e.side); break;
    }
  }

  function finish(w: Side): void {
    at = 'done'; ended = performance.now(); hud.clear(); look.use(game, 'win'); look.own('shared'); sound.play('match'); sound.music('win');
    kept.streak = kept.streak?.side === w ? { side: w, n: kept.streak.n + 1 } : { side: w, n: 1 };
    Object.assign(game.bots[w], { x: -0.9, z: 1.05, vx: 0, vz: 0, spin: 0 }); Object.assign(game.bots[other(w)], { x: 1.5, z: -1.4, vx: 0, vz: 0, spin: 0 });
    past = null; a = b = frames.shown(game, TICK); view.cut(); hud.show('none');
    if (net) { const { items, says } = net.over(w); after = says; setTimeout(() => { if (at === 'done' && !gone) hud.menu(names()[w] === 'You' ? 'You win' : 'Your friend wins', `${game.wins.red} to ${game.wins.blue}`, items, w); }, 650); return; }
    const alone = cpu(), who = names()[w], title = alone ? (w === alone ? 'The computer wins' : 'You win') : `${who} wins`;
    const items: Item[] = [{ text: 'Rematch', big: true, go: start }, ...(alone === w ? [] : [{ text: alone ? 'Add a player' : 'Winner stays', go: () => { toJoin(w); } }]), ...(alone ? [{ text: 'Harder', go: () => { kept.skill = SKILLS[Math.min(2, SKILLS.indexOf(kept.skill) + 1)]!; start(); } }].filter(() => kept.skill !== 'hard') : []), { text: 'Change robots', go: () => { kept.streak = null; toJoin(); } }, { text: 'Leave', go: leave }];
    setTimeout(() => { if (at === 'done' && !gone) hud.menu(title, `${game.wins.red} to ${game.wins.blue}${kept.streak!.n > 1 ? `. ${kept.streak!.n} wins in a row` : ''}`, items, w); }, 650);
  }

  /* ---------------------------------------------------------------- pause, and going away */
  function pause(): void {
    if (at !== 'play') return;
    if (paused) { resume(); return; }
    paused = !net;
    const onOff = (name: string, on: boolean) => `${name}: ${on ? 'on' : 'off'}`, s = arenaSaved, keep = (change: Parameters<typeof saveArena>[0]) => { saveArena(change); stage.settings(); sound.set(s().muted, s().volume); };
    hud.menu(net ? 'The match goes on' : 'Paused', '', [
      { text: 'Carry on', big: true, go: resume },
      ...(net ? [] : [{ text: 'Start again', go: () => { hud.menu(null); start(); } }, { text: '', stay: () => `Feel ${kept.feel}: ${FEELS[kept.feel].name}`, go: () => feel(kept.feel === 'A' ? 'B' : kept.feel === 'B' ? 'C' : 'A') }]),
      { text: '', stay: () => onOff('Sound', !s().muted), go: () => keep({ muted: !s().muted }) },
      { text: '', stay: () => `Volume: ${Math.round(s().volume * 100)}%`, go: () => keep({ volume: s().volume >= 0.99 ? 0.2 : Math.min(1, Math.round((s().volume + 0.2) * 5) / 5), muted: false }) },
      { text: '', stay: () => onOff('Calm picture', s().calm), go: () => keep({ calm: !s().calm }) },
      ...(net || cpu() ? [] : [{ text: '', stay: () => onOff('Split screen', kept.split), go: () => { kept.split = !kept.split; look.own(kept.split ? 'split' : 'shared'); } }]),
      { text: 'Leave', go: leave },
    ]);
  }
  function resume(): void { paused = false; hud.menu(null); stage.focus(); }
  function leave(): void { if (net) net.leave(); else c.go('hub'); }
  /** What the friend is doing, after an online match. */
  let after: (() => string) | null = null;
  function online(): void { void import('../screens/online').then((m) => m.onlineStart(c, null, true)).catch(() => hud.note('The online part did not load. Check your connection and try again.')); }

  /* ---------------------------------------------------------------- every picture */
  function menus(): void {
    // Holding a button from the match does not press Rematch: only a new press counts.
    // And nothing counts for a moment after the end, so a player still hammering LAUNCH does not choose for everybody.
    const early = at === 'done' && performance.now() - ended < 1500;
    for (const { move } of hands.pressed()) if (!early && hud.move(move)) sound.play(move === 'go' ? 'ok' : 'move');
  }
  function frame(now: number, ms: number): void {
    hands.poll();
    if (hands.menu()) { if (at === 'play') pause(); else if (at === 'join') { leave(); return; } }
    held = net?.frame(now) ?? '';
    let k = 1;
    if (at === 'join') { joining(ms); if (gone) return; if (at === 'join') { a = b; b = frames.shown(game, Math.max(0.004, ms / 1000)); } }
    if (at === 'done') { menus(); if (gone) return; if (after) hud.note(after()); const w = game.bots[game.winner ?? 'red']; w.heading += (calm() ? 0 : ms / 1000) * 1.4; a = b = frames.shown(game, Math.max(0.004, ms / 1000)); if (!calm() && Math.random() < ms / 260) { const s = game.winner ?? 'red'; view.sparks({ x: w.x + (Math.random() - 0.5) * 1.6, y: 1.3 + Math.random() * 0.5, z: w.z - 0.3 }, 26, 1.5, Math.random() < 0.5 ? look.gold : look.color[s]); } }
    if (at === 'play') {
      if (paused || !hud.element.querySelector('.sd-menu')!.hasAttribute('hidden')) menus();
      if (!paused && !(held && net)) play(ms);
      if (at === 'play') k = past ? Math.min(1, wasBack / TICK) : Math.min(1, acc / TICK);
    }
    if (gone) return;
    view.show(a, b, k, { aim: [], spot: null, gates: [], post: null, ghost: null, aiming: [], split: look.shots.mode === 'split' && at === 'play' });
    view.mood({ count: at === 'play' && game.phase === 'ready', late: at === 'play' && !!game.lastLight, over: at === 'done' || game.phase === 'after', winner: at === 'done' ? game.winner : game.roundWinner });
    view.board({ red: game.wins.red, blue: game.wins.blue, clock: at === 'play' ? (game.overtime ? 'OVER' : String(Math.max(0, Math.ceil(RULES.overtimeS - game.clock)))) : '', title: 'Showdown', note: '' });
    sound.tick(at === 'play' ? pace : 1);
    if (at === 'play') overlay(ms / 1000);
  }
  function play(ms: number): void {
    const s = ms / 1000;
    if (freeze > 0) { freeze -= s; return; }
    // A tip slows the world down, then lets it go again.
    slowFor = Math.max(0, slowFor - s);
    const want = slowFor > 0 ? 0.28 : 1;
    pace += (want - pace) * Math.min(1, s * (want < pace ? 30 : 5));
    acc += s * pace;
    let n = 0;
    while (acc >= TICK && n++ < 6) { acc -= TICK; if (at !== 'play') break; step(); if (gone) return; }
    if (acc > TICK) acc = 0;
    if (at === 'play' && past && game.phase === 'replay') {
      wasBack += s * 0.62;
      while (wasBack >= TICK) { wasBack -= TICK; if (!past.step()) { wasBack = 0; break; } a = b; b = old.shown(past.game, TICK); for (const e of past.game.events) again(e, past.game); }
    } else if (past) {
      // The late game catches up, so that it is late by the same amount in the next round.
      past = null; look.use(game, 'play'); hud.show('play'); frames = new Frames(); a = b = frames.shown(game, TICK); view.cut(); }
    if (game.phase === 'play') teach += s * pace;
    const { soon } = game;
    if (soon && game.phase === 'play') { const left = Math.ceil(soon.at - game.clock); if (left < soonAt && left > 0) { soonAt = left; sound.play('soon', 0, 1 - left / 3); } }
    if (game.phase === 'play' && !game.overtime) sound.music(game.lastLight ? 'last' : 'play');
    for (const x of SIDES) { const r = game.ring(game.bots[x]), good = !!r?.good; if (good && !ringWas[x] && chairs[x]?.device !== 'cpu') sound.play('ready'); ringWas[x] = good; }
  }
  /** The few things that are heard and seen again in the replay. */
  function again(e: Ev, g: Showdown): void {
    if (e.k === 'tip' || (e.k === 'round' && e.gold)) { const x = game.hiveX(e.side), z = e.k === 'tip' ? -g.hives[e.side].up * 0.45 : 0; sound.play('tip', 0); for (const y of [0.4, 0.9, 1.4]) view.sparks({ x, y, z }, 60, 2.4, look.color[e.side]); look.flash(look.color[e.side], 0.7); }
    if (e.k === 'fire') sound.play('fire'); if (e.k === 'in') sound.play('in', 0, 1); if (e.k === 'hit') sound.play('hit', 0, 0.5);
  }
  function overlay(s: number): void {
    hud.facts(game, names(), kept.streak);
    const live = game.phase === 'play' || game.phase === 'ready', me = net ? net.end.side : null;
    let first: { x: number; y: number } | null = null;
    for (const x of SIDES) {
      const o = game.bots[x], say = cantSay[x], p = chairs[x];
      say.left = Math.max(0, say.left - s);
      const teaching: Names | null = live && teach < TEACH_S && game.round === 1 && p && p.device !== 'cpu' && (!me || me === x) ? hands.names(p.device) : null;
      const lit = o.power ? 'power' as const : o.held.length > 1 && game.sees(o).ok ? 'launch' as const : o.energy >= 1 && Math.hypot(game.bots[other(x)].x - o.x, game.bots[other(x)].z - o.z) < 1.1 ? 'boost' as const : null;
      const person = look.shots.mode === 'split' && x === 'blue' ? 1 : 0, spot = live ? view.above(x === 'red' ? 0 : 1, person) : null;
      // Two robots side by side do not cover each other's buttons.
      if (x === 'red') first = spot; else if (spot && first && look.shots.mode !== 'split' && Math.abs(spot.x - first.x) < 250 && Math.abs(spot.y - first.y) < 60) spot.y = first.y - 62;
      hud.over(x, spot, teaching, lit, say.left > 0 && p?.device !== 'cpu' ? say.text : '');
    }
    if (net) hud.note(held);
  }

  const guest: Guest = { get cast() { return cast; }, frame };
  const unhide = () => { net?.hide(document.hidden); if (document.hidden && at === 'play' && !paused && !net) pause(); };
  const wake = () => sound.wake();
  addEventListener('keydown', wake); addEventListener('pointerdown', wake); document.addEventListener('visibilitychange', unhide);
  c.leave(() => {
    gone = true;
    removeEventListener('keydown', wake); removeEventListener('pointerdown', wake); document.removeEventListener('visibilitychange', unhide);
    hands.destroy(); sound.destroy(); hud.element.remove(); view.party(null); stage.lend(null);
  });
  view.party(look); stage.lend(guest); view.camera('party', 0); view.camera('party', 1);
  sound.wake();
  if (net) { chairs.red = { device: 'left', fighter: net.end.game.setup.red, ready: true }; chairs.blue = { device: 'left', fighter: net.end.game.setup.blue, ready: true }; chairs[other(net.end.side)] = { device: 'cpu', fighter: net.end.game.setup[other(net.end.side)], ready: true }; netDevice(); start(); } else toJoin();
  /** Online, whatever you press is yours. */
  function netDevice(): void { const p = chairs[net!.end.side]!, pad = [...(navigator.getGamepads?.() ?? [])].find((g) => g?.connected && g.buttons.length >= 8); p.device = pad ? `pad${pad.index}` : 'left'; }
  if (new URLSearchParams(location.search).has('watch')) Object.assign(globalThis, { nebulaShowdown: { get game() { return game; }, get at() { return at; }, get chairs() { return chairs; }, kept, look, hud, sound, get paused() { return paused; }, start } });
}

/** A stick and three buttons for a touch screen. They show only where there is no better pointer. */
function createTouch(h: Holding, used: () => void): HTMLElement {
  const pad = document.createElement('div'), thumb = document.createElement('span'), stick = document.createElement('div');
  pad.className = 'sd-touch'; stick.className = 'sd-stick'; stick.append(thumb);
  const move = (e: PointerEvent) => { const r = stick.getBoundingClientRect(), x = (e.clientX - r.left - r.width / 2) / (r.width * 0.36), z = (e.clientY - r.top - r.height / 2) / (r.height * 0.36), k = Math.max(1, Math.hypot(x, z)); h.touch.x = x / k; h.touch.z = z / k; thumb.style.translate = `${h.touch.x * 70}% ${h.touch.z * 70}%`; };
  stick.addEventListener('pointerdown', (e) => { stick.setPointerCapture(e.pointerId); used(); move(e); e.preventDefault(); });
  stick.addEventListener('pointermove', (e) => { if (stick.hasPointerCapture(e.pointerId)) move(e); });
  for (const n of ['pointerup', 'pointercancel'] as const) stick.addEventListener(n, () => { h.touch.x = h.touch.z = 0; thumb.style.translate = ''; });
  const holds = document.createElement('div'); holds.className = 'sd-holds';
  for (const [job, text] of [['power', 'Power'], ['boost', 'Boost'], ['launch', 'Launch']] as const) {
    const b = document.createElement('button'); b.type = 'button'; b.className = `sd-hold is-${job}`; b.append(art(job, 26), text);
    b.addEventListener('pointerdown', (e) => { b.setPointerCapture(e.pointerId); used(); h.touch[job] = true; e.preventDefault(); });
    for (const n of ['pointerup', 'pointercancel'] as const) b.addEventListener(n, () => { h.touch[job] = false; });
    b.addEventListener('contextmenu', (e) => e.preventDefault());
    holds.append(b);
  }
  pad.append(stick, holds);
  return pad;
}
declare global { var nebulaSound: (() => PartySound) | undefined; }
