import type { Game } from '../../../sim/arena/game';
import { STOCK, type Make } from '../../../sim/arena/builds';
import { SERVER } from '../../../net/address';
import { createMirror, type Mirror } from '../../../net/guest';
import { HostSide } from '../../../net/host';
import { Session } from '../../../net/session';
import { picksOf, ROUND } from '../../../net/setup';
import { feelOf, fighterOf, GuestEnd, HostEnd, pickFor } from '../../../net/showdown';
import { AUTO_IDS, CODE_LETTERS, CODE_LONG, DRIVE_IDS, REACTIONS, readCode, type Kind, type Pick, type Play, type Why } from '../../../net/talk';
import { saveArena } from '../../../progress/arenaStore';
import { FEEL_IDS, FEELS, FIGHTERS, ROSTER, type FeelId, type FighterId } from '../../../sim/showdown/rules';
import { el, mount } from '../../dom';
import { icon } from '../../icons';
import type { Ctx } from '../ctx';
import { REACTION_NAMES } from '../hud';
import { button, choice, top } from '../parts';
import { autoJava, DRIVING, driveJava } from '../presets';
import { showdown, type PartyNet } from '../showdown';
import { picked, robotNow, robotWords } from '../setup';
import type { NetPlay, Plan } from '../stage';
import { bestPick, pointsTable, programPick, seriesSays, wonBy } from './duel';
import { play, robotPick } from './play';

/* Online friend: the only screens on this site that talk to another computer. Nothing connects until somebody presses
   Make a code or Join. What is sent is in src/net/talk.ts and src/net/wire.ts, and in the Privacy page. */

const AFTER: Record<Why, [title: string, says: string]> = {
  left: ['Your friend left', 'The match has ended, and its code no longer works.'], gone: ['The connection ended', 'It did not come back within 15 seconds, so the match has ended. Nobody loses.'],
  time: ['That code has run out', 'A code lasts 10 minutes. Make a new one when you are both ready.'], code: ['That code does not work', 'Check each letter with your friend. A code works one time, for 10 minutes.'],
  slow: ['Too many tries', 'Wait one minute, then try again.'], full: ['Online play is full', 'Too many matches are on right now. Try again later. Everything else in the arena still works.'],
  off: ['Online play is off', 'The server did not answer. Try again later. Everything else in the arena still works.'], rude: ['The match stopped', 'Something went wrong with a message. Make a new code to play again.'], old: ['This match is open somewhere else', 'You can play it in one tab.'],
};

const pickNow = (): Pick => { const auto = picked('auto').id, drive = picked('drive').id; return { spec: robotNow(), auto: AUTO_IDS.find((a) => a === auto) ?? 'one', drive: DRIVE_IDS.find((d) => d === drive) ?? 'standard' }; };
/** What was picked for Showdown, until the page closes. */
const party: { who: FighterId; feel: FeelId } = { who: 'fast', feel: 'C' };
const choose = (kind: Kind): Pick => (kind === 'match' ? pickNow() : pickFor(party.who, party.feel, { ...pickNow(), spec: STOCK.quick }));
const kindPick = (now: () => Kind, set: (k: Kind) => void) => choice<Kind>('What to play', [{ id: 'match', name: 'BIOBUZZ match', says: 'The real game: 30 seconds of auto, then 2 minutes of driving, with the real points and fouls.' }, { id: 'arcade', name: 'Showdown', says: 'A party game. First to tip their HIVE 3 times wins a round, and 2 rounds win. Not the FTC rules.' }], now, set);
const head = (c: Ctx, title: string, back: () => void) => top(title, { text: 'Back', go: () => { c.online?.(); c.online = null; back(); } });

let want: Kind = 'match';
export function onlineStart(c: Ctx, code: string | null = null, fun = false): void {
  want = fun ? 'arcade' : 'match';
  if (code) { keypad(c, code); return; }
  c.sheet('side', 'Online friend', head(c, 'Online friend', () => play(c)),
    el('p', { text: 'Play one match with somebody you know. One of you makes a code, and the other puts it in.' }),
    el('div', { class: 'duel-ways is-two' }, el('button', { type: 'button', class: 'duel-way', onclick: () => open(c, null) }, el('strong', { text: 'Make a code' }), el('span', { text: 'Then send it to your friend' })), el('button', { type: 'button', class: 'duel-way', onclick: () => keypad(c) }, el('strong', { text: 'Put in a code' }), el('span', { text: 'Your friend gave you one' }))), what());
}
/** What is sent, before anything is. */
const what = () => el('section', { class: 'online-what' }, el('h2', { text: 'What gets sent' }), el('ul', {}, ...['Your robot, what you picked and your controls go to our small server, which passes them to your friend.', 'There are no names, no chat and no voice. You can send four pictures.', 'Your friend never sees your internet address. Cloudflare, the company that runs the server, does.', 'Nothing is kept when the match ends. Your own Java is never sent.'].map((t) => el('li', { text: t }))), el('p', {}, el('a', { href: '#/privacy', text: 'Read the Privacy page' })));

/** Six places and a button for each letter. There is no box to type in, and a keyboard works too. */
function keypad(c: Ctx, first = ''): void {
  let code = readCode(first) ?? '';
  const places = el('p', { class: 'code-places', role: 'status' }), join = button('Join', () => { if (readCode(code)) open(c, code); }, true);
  const paint = () => { mount(places, ...Array.from({ length: CODE_LONG }, (_, i) => el('span', { class: code[i] ? 'is-in' : '', text: code[i] ?? '' }))); places.setAttribute('aria-label', code ? `Code so far: ${[...code].join(' ')}` : 'No letters yet'); join.disabled = code.length !== CODE_LONG; };
  const put = (l: string) => { if (code.length < CODE_LONG) { code += l; paint(); } }, less = () => { code = code.slice(0, -1); paint(); };
  c.sheet('side', 'Put in a code', head(c, first ? 'A friend sent you a match' : 'Put in a code', () => onlineStart(c)), places,
    el('div', { class: 'code-keys', role: 'group', 'aria-label': 'Letters and numbers' }, ...[...CODE_LETTERS].map((l) => el('button', { type: 'button', text: l, onclick: () => put(l) })), el('button', { type: 'button', class: 'is-wide', text: 'Delete', onclick: less })),
    el('div', { class: 'row' }, join), what());
  paint();
  const key = (e: KeyboardEvent) => { if (e.metaKey || e.ctrlKey || e.altKey) return; const l = e.key.toUpperCase(); if (l.length === 1 && CODE_LETTERS.includes(l)) { e.preventDefault(); put(l); } else if (e.key === 'Backspace') { e.preventDefault(); less(); } };
  addEventListener('keydown', key);
  c.leave(() => removeEventListener('keydown', key));
  if (code) join.focus();
}

function open(c: Ctx, code: string | null): void {
  let asked = false, paint: () => void = () => undefined, side: HostSide | null = null, mirror: Mirror | null = null, ended = false;
  const s = new Session(SERVER, code, choose(want), {
    changed() { if (s.host && !asked) { asked = true; if (want === 'arcade') { s.rules('arcade', 1); return; } } paint(); },
    start: (p) => begin(p),
    react(which) { if (s.playing) c.stage.hud.reaction(which, false); else { said = which; saidAt = performance.now(); paint(); } },
    over(why) { ended = true; c.online = null; paint = () => undefined; if (quiet) return; const [title, says] = AFTER[why]; c.backdrop(); c.sheet('side', title, el('h1', { text: title }), el('p', { text: says }), el('div', { class: 'row' }, button(why === 'code' ? 'Try another code' : 'Online friend', () => (why === 'code' ? keypad(c) : onlineStart(c)), true), button('Back to Play', () => play(c)))); },
  });
  let quiet = false, said = -1, saidAt = 0;
  const leave = () => { quiet = true; if (!ended) s.leave(); };
  c.online = leave;
  const go = () => { leave(); c.online = null; play(c); };
  if (new URLSearchParams(location.search).has('watch')) Object.assign(globalThis, { nebulaOnline: { session: s, get side() { return side; }, get mirror() { return mirror; } } });

  /* ---------------------------------------------------------------- the match */
  function begin(p: Play): void {
    if (p.kind === 'arcade') { fight(p); return; }
    const id = ROUND, mine = s.host ? p.host : p.guest, aid = (k: Pick) => { const d = DRIVING.find((x) => x.id === k.drive)!; return { careful: d.help, slide: d.slide }; }, java = (k: Pick) => driveJava(k.drive, k.spec);
    side = s.host ? new HostSide(p.n, (b) => s.link.piece(b)) : null;
    mirror = null;
    s.heard = { pads: (x) => side?.heard(x), shot: (x) => mirror?.heard(x) };
    const net: NetPlay = {
      mirror: s.host ? null : (R, on) => (mirror = createMirror(R, on, p, { drive: java(p.guest), ...aid(p.guest) }, (b) => s.link.piece(b))),
      pad: (g) => side!.pad(g), after: (g) => side?.after(g),
      frame(g, at) { const why = s.waiting(mirror && { held: mirror.held, quiet: mirror.quiet }); side?.frame(g, at, why !== null); return why; },
      quality: () => s.quality, react: (n) => s.sendReact(n), hide: (yes) => s.hide(yes), help2: aid(p.guest),
    };
    const plan: Plan = { mode: 'play', id, picks: picksOf(p), seed: p.seed, drive: java(mine), help: aid(mine).careful, slide: aid(mine).slide, net,
      ...(s.host ? { drive2: java(p.guest), ...{ auto: autoJava(p.host.auto), auto2: autoJava(p.guest.auto) } } : {}) };
    c.play({ plan, quit: { text: 'Leave the match', go }, over() { const { game } = c.stage; side?.finish(game); const t = game.arena.score(); s.finished({ red: t.red.total, blue: t.blue.total }); results(game); } });
    // The match keeps being sent while the results are on the screen, so the friend's screen gets to the end of it too.
  }

  /** Showdown: the same game and the same screen as at one computer, with a friend at the other end. */
  function fight(p: Play): void {
    const send = (b: ArrayBuffer) => s.link.piece(b), end = s.host ? new HostEnd(p, send) : new GuestEnd(p, send);
    s.heard = end instanceof HostEnd ? { pads: (x) => end.heard(x) } : { moment: (b) => end.heard(b) };
    const net: PartyNet = {
      end, hide: (yes) => s.hide(yes), leave: go,
      frame(at) { const why = s.playing ? s.waiting(end.told) : null; end.frame(why !== null, at); return why; },
      over(w) {
        s.finished({ red: w === 'red' ? 1 : 0, blue: w === 'blue' ? 1 : 0 });
        return { items: [{ text: '', big: true, stay: () => (s.ready ? 'Waiting for your friend' : 'Rematch'), go: () => s.setReady(!s.ready) }, { text: 'Change robot', go() { c.backdrop(); shape = ''; paint = usual; usual(); } }, { text: 'Leave', go }],
          says: () => (!s.link.friend ? 'Your friend’s connection dropped. Waiting for them.' : s.friend?.ready === s.next ? 'Your friend wants a rematch.' : '') };
      },
    };
    paint = () => undefined;
    c.backdrop(); c.clear();
    showdown(c, net);
    if (new URLSearchParams(location.search).has('watch')) Object.assign(globalThis, { nebulaEnd: end });
  }

  /* ---------------------------------------------------------------- the lobby */
  const link = (): string => `${location.origin}${location.pathname}#/drive/join-${s.link.code}`;
  const status = el('p', { class: 'online-status', role: 'status' }), them = el('section'), ready = button('Ready', () => s.setReady(!s.ready), true);
  const faces = el('div', { class: 'online-faces' }, el('span', { text: 'Send a picture' }), ...REACTIONS.map((_, i) => el('button', { type: 'button', class: 'hud-face', 'aria-label': `Send ${REACTION_NAMES[i]!}`, onclick: () => { s.sendReact(i); } }, icon(`react-${i}`, 28))));
  const got = el('p', { class: 'online-got', role: 'status' });
  let shape = '';
  const names = () => (s.host ? { red: 'You', blue: 'Your friend' } : { red: 'Your friend', blue: 'You' });
  const line = () => { const q = { good: 'Good', ok: 'OK', poor: 'Poor' }[s.quality]; return `Connection: ${q}.`; };
  /** The parts that change by themselves. The rest is drawn once, so a list you have open stays open. */
  const small = () => {
    const f = s.friend, here = s.link.friend;
    ready.textContent = s.ready ? 'Ready. Press to change something' : s.next > 1 ? seriesSays({ best: s.best, red: s.wins[0], blue: s.wins[1], n: s.next }, names()).next : 'Ready';
    ready.setAttribute('aria-pressed', String(!!s.ready)); ready.disabled = !f || !here;
    status.textContent = !here ? 'Your friend’s connection dropped. Waiting for them.' : !f ? 'Your friend is here.' : f.ready === s.next ? (s.ready ? 'Starting' : 'Your friend is ready.') : s.ready ? 'Waiting for your friend.' : `${shape === 'results' ? `Press ${ready.textContent} to go on` : 'Pick what you want, then press Ready'}. ${line()}`;
    if (said >= 0 && performance.now() - saidAt < 4000) mount(got, icon(`react-${said}`, 40), el('span', { text: 'from your friend' })); else got.replaceChildren();
  };
  const theirs = (p: Pick) => { const w = s.kind === 'arcade' ? { name: ROSTER[fighterOf(p)].name, role: ROSTER[fighterOf(p)].good } : robotWords(p.spec.make as Make); return el('p', { class: 'online-them' }, el('strong', { text: w.name }), el('span', { text: w.role })); };
  function lobby(): void {
    const again = () => { s.choose(choose(s.kind)); shape = ''; paint(); }, fun = s.kind === 'arcade';
    if (JSON.stringify(s.pick) !== JSON.stringify(choose(s.kind))) s.choose(choose(s.kind));
    const rules = (k: Kind, b: 1 | 3) => { s.rules(k, k === 'arcade' ? 1 : b); shape = ''; paint(); };
    const f = s.friend, sheet = c.sheet('wide', 'Online friend', top('1v1 with a friend', { text: 'Leave', go }), status,
      s.host ? el('div', { class: 'pick-pair duel-rules' }, kindPick(() => s.kind, (k) => rules(k, s.best)), fun ? choice<FeelId>('How it feels', FEEL_IDS.map((id) => ({ id, name: `${id}: ${FEELS[id].name}` })), () => party.feel, (id) => { party.feel = id; again(); }) : bestPick(() => s.best, (b) => rules(s.kind, b))) : el('p', { class: 'online-rules', text: s.kind === 'match' ? `Your friend picked: a BIOBUZZ match, ${s.best === 3 ? 'best of three' : 'one match'}.` : `Your friend picked: Showdown, ${f ? FEELS[feelOf(f.pick)].name.toLowerCase() : ''}. First to tip their HIVE 3 times wins a round, and 2 rounds win.` }),
      el('div', { class: 'setup' }, el('section', { class: `setup-col is-${s.host ? 'red' : 'blue'}` }, el('h2', { text: `You, ${s.host ? 'red' : 'blue'}` }), fun ? choice<FighterId>('Robot', FIGHTERS.map((id) => ({ id, name: ROSTER[id].name, says: `${ROSTER[id].good}. ${ROSTER[id].bad}.` })), () => party.who, (id) => { party.who = id; again(); }) : robotPick('Robot', false, again),
        fun ? null : programPick('auto', 'First 30 seconds', pickNow().auto, (autoPick) => { saveArena({ autoPick }); s.choose(pickNow()); }, false), fun ? null : programPick('drive', 'Driving', pickNow().drive, (drivePick) => { saveArena({ drivePick }); s.choose(pickNow()); }, false)), them),
      el('div', { class: 'online-foot sheet-foot' }, ready, faces, got));
    them.className = `setup-col is-${s.host ? 'blue' : 'red'}`;
    mount(them, el('h2', { text: `Your friend, ${s.host ? 'blue' : 'red'}` }), f ? theirs(f.pick) : el('p', { text: 'Choosing a robot' }));
    sheet.classList.add('has-foot');
  }
  function waiting(): void {
    const copied = el('span', { class: 'online-copied', role: 'status' });
    const copy = (what: string, name: string) => { void navigator.clipboard.writeText(what).then(() => { copied.textContent = `${name} copied`; }, () => { copied.textContent = 'This browser did not let us copy. Read the code out loud.'; }); };
    c.sheet('side', 'Your code', top('Your code', { text: 'Back', go }), el('p', { class: 'code-places is-big', 'aria-label': `Your code: ${[...s.link.code].join(' ')}` }, ...[...s.link.code].map((l) => el('span', { class: 'is-in', text: l }))),
      el('div', { class: 'row' }, button('Copy the link', () => copy(link(), 'Link'), true), button('Copy the code', () => copy(s.link.code, 'Code')), copied),
      el('p', { class: 'online-status', role: 'status', text: 'Waiting for your friend' }), el('p', { text: 'Send it only to somebody you know. It lets in one person, one time, and stops working after 10 minutes.' }));
  }
  function results(g: Game): void {
    shape = 'results';
    const { arena } = g, score = arena.score(), n = names(), points = { red: score.red.total, blue: score.blue.total };
    const paintResults = () => {
      const says = seriesSays({ best: s.best, red: s.wins[0], blue: s.wins[1], n: s.next }, n);
      title.textContent = says.title ?? wonBy(points, n); tally.textContent = says.line ?? '';
      small();
    };
    const title = el('h1'), tally = el('p');
    c.stage.sound.play('medal');
    c.sheet('results', 'Match results', title, tally, pointsTable(score, { red: n.red === 'You' ? 'You, red' : 'Friend, red', blue: n.blue === 'You' ? 'You, blue' : 'Friend, blue' }), status, el('div', { class: 'row' }, ready, button('Change robots', () => { shape = ''; paint(); }), button('Leave', go)), faces, got);
    paint = () => { if (shape === 'results') paintResults(); else usual(); };
    paint();
  }
  const usual = (): void => {
    if (s.playing || ended) return;
    const { state } = s.link, to = state === 'opening' ? 'opening' : !s.friend && !s.link.friend ? 'waiting' : `lobby ${s.kind} ${s.best} ${s.friend ? `${s.friend.pick.spec.make}${s.kind === 'arcade' ? `${s.friend.pick.drive}${s.friend.pick.auto}` : ''}` : ''}`;
    if (to !== shape) {
      const was = document.activeElement as HTMLElement | null, picking = was?.tagName === 'SELECT' && shape.startsWith('lobby') && to.startsWith('lobby') && shape.split(' ').slice(0, 3).join() === to.split(' ').slice(0, 3).join();
      shape = to;
      if (to === 'opening') c.sheet('side', 'Online friend', head(c, 'Online friend', () => play(c)), el('p', { class: 'online-status', role: 'status', text: 'Connecting' }));
      else if (to === 'waiting') waiting();
      else if (picking && s.friend) mount(them, el('h2', { text: `Your friend, ${s.host ? 'blue' : 'red'}` }), theirs(s.friend.pick));
      else lobby();
    }
    small();
  };
  paint = usual;
  usual();
}
