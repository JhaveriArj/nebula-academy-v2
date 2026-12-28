import type { Game } from '../../../sim/arena/game';
import { STOCK, type Make } from '../../../sim/arena/builds';
import { SERVER } from '../../../net/address';
import { createMirror, type Mirror } from '../../../net/guest';
import { HostSide } from '../../../net/host';
import { Session } from '../../../net/session';
import { picksOf, roundOf } from '../../../net/setup';
import { AUTO_IDS, CODE_LETTERS, CODE_LONG, DRIVE_IDS, REACTIONS, readCode, type Kind, type Pick, type Play, type Why } from '../../../net/talk';
import { saveArena } from '../../../progress/arenaStore';
import { el, mount } from '../../dom';
import { icon } from '../../icons';
import type { Ctx } from '../ctx';
import { REACTION_NAMES } from '../hud';
import { button, top } from '../parts';
import { autoJava, DRIVING, driveJava } from '../presets';
import { picked, robotNow, robotWords, setRobot } from '../setup';
import type { NetPlay, Plan } from '../stage';
import { arcadeTable, bestPick, FAST, kindPick, pointsTable, programPick, seriesSays, wonBy } from './duel';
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
const head = (c: Ctx, title: string, back: () => void) => top(title, { text: 'Back', go: () => { c.online?.(); c.online = null; back(); } });

export function onlineStart(c: Ctx, code: string | null = null): void {
  if (code) { keypad(c, code); return; }
  c.sheet('side', 'Online friend', head(c, 'Online friend', () => play(c)),
    el('p', { text: 'Play one match with somebody you know. One of you makes a code, and the other puts it in.' }),
    el('div', { class: 'duel-ways is-two' }, el('button', { type: 'button', class: 'duel-way', onclick: () => open(c, null) }, el('strong', { text: 'Make a code' }), el('span', { text: 'Then send it to your friend' })), el('button', { type: 'button', class: 'duel-way', onclick: () => keypad(c) }, el('strong', { text: 'Put in a code' }), el('span', { text: 'Your friend gave you one' }))), what());
}
/** What is sent, before anything is. */
const what = () => el('section', { class: 'online-what' }, el('h2', { text: 'What gets sent' }), el('ul', {}, ...['Your robot, your two presets and your controls go to our small server, which passes them to your friend.', 'There are no names, no chat and no voice. You can send four pictures.', 'Your friend never sees your internet address. Cloudflare, the company that runs the server, does.', 'Nothing is kept when the match ends. Your own Java is never sent.'].map((t) => el('li', { text: t }))), el('p', {}, el('a', { href: '#/privacy', text: 'Read the Privacy page' })));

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
  let paint: () => void = () => undefined, side: HostSide | null = null, mirror: Mirror | null = null, ended = false;
  const s = new Session(SERVER, code, pickNow(), {
    changed: () => paint(),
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
    const id = roundOf(p), mine = s.host ? p.host : p.guest, aid = (k: Pick) => { const d = DRIVING.find((x) => x.id === k.drive)!; return { careful: d.help, slide: d.slide }; }, java = (k: Pick) => driveJava(k.drive, k.spec);
    side = s.host ? new HostSide(p.n, (b) => s.link.piece(b)) : null;
    mirror = null;
    s.heard = { pads: (x) => side?.heard(x), shot: (x) => mirror?.heard(x) };
    const net: NetPlay = {
      mirror: s.host ? null : (R, on) => (mirror = createMirror(R, on, p, { drive: java(p.guest), ...aid(p.guest) }, (b) => s.link.piece(b))),
      pad: (g) => side!.pad(g), after: (g) => side?.after(g),
      frame(g, at) { const why = s.waiting(mirror && { held: mirror.held, quiet: mirror.quiet }); side?.frame(g, at, why !== null); return why; },
      quality: () => s.quality, react: (n) => s.sendReact(n), hide: (yes) => s.hide(yes), help2: aid(p.guest),
    };
    const plan: Plan = { mode: p.kind === 'match' ? 'play' : 'arcade', id, picks: picksOf(p), seed: p.seed, drive: java(mine), help: aid(mine).careful, slide: aid(mine).slide, net,
      ...(s.host ? { drive2: java(p.guest), ...(p.kind === 'match' ? { auto: autoJava(p.host.auto), auto2: autoJava(p.guest.auto) } : {}) } : {}) };
    c.play({ plan, quit: { text: 'Leave the match', go }, over() { const { game } = c.stage; side?.finish(game); const t = game.arena.score(); s.finished({ red: t.red.total, blue: t.blue.total }); results(game); } });
    // The match keeps being sent while the results are on the screen, so the friend's screen gets to the end of it too.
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
    ready.textContent = s.ready ? 'Ready. Press to change something' : s.next > 1 ? seriesSays({ kind: s.kind, best: s.best, red: s.wins[0], blue: s.wins[1], n: s.next }, names()).next : 'Ready';
    ready.setAttribute('aria-pressed', String(!!s.ready)); ready.disabled = !f || !here;
    status.textContent = !here ? 'Your friend’s connection dropped. Waiting for them.' : !f ? 'Your friend is here.' : f.ready === s.next ? (s.ready ? 'Starting' : 'Your friend is ready.') : s.ready ? 'Waiting for your friend.' : `${shape === 'results' ? `Press ${ready.textContent} to go on` : 'Pick what you want, then press Ready'}. ${line()}`;
    if (said >= 0 && performance.now() - saidAt < 4000) mount(got, icon(`react-${said}`, 40), el('span', { text: 'from your friend' })); else got.replaceChildren();
  };
  function lobby(): void {
    const again = () => { s.choose(pickNow()); shape = ''; paint(); }, arcade = s.kind === 'arcade';
    // Arcade is fair with three robots as they come.
    if (arcade && (!FAST.includes(robotNow().make) || JSON.stringify(robotNow()) !== JSON.stringify(STOCK[robotNow().make]))) { setRobot(STOCK[FAST.includes(robotNow().make) ? robotNow().make : 'quick']); s.choose(pickNow()); }
    const rules = (k: Kind, b: 1 | 3) => { s.rules(k, b); shape = ''; paint(); };
    const f = s.friend, sheet = c.sheet('wide', 'Online friend', top('1v1 with a friend', { text: 'Leave', go }), status,
      s.host ? el('div', { class: 'pick-pair duel-rules' }, kindPick(() => s.kind, (k) => rules(k, s.best)), bestPick(() => s.best, (b) => rules(s.kind, b))) : el('p', { class: 'online-rules', text: `Your friend picked: ${s.kind === 'match' ? 'a BIOBUZZ match' : 'Arcade'}, ${s.best === 3 ? 'best of three' : 'one match'}.` }),
      el('div', { class: 'setup' }, el('section', { class: `setup-col is-${s.host ? 'red' : 'blue'}` }, el('h2', { text: `You, ${s.host ? 'red' : 'blue'}` }), robotPick('Robot', false, again, arcade ? FAST : undefined),
        arcade ? null : programPick('auto', 'First 30 seconds', pickNow().auto, (autoPick) => { saveArena({ autoPick }); s.choose(pickNow()); }, false), programPick('drive', 'Driving', pickNow().drive, (drivePick) => { saveArena({ drivePick }); s.choose(pickNow()); }, false)), them),
      el('div', { class: 'online-foot sheet-foot' }, ready, faces, got));
    them.className = `setup-col is-${s.host ? 'blue' : 'red'}`;
    mount(them, el('h2', { text: `Your friend, ${s.host ? 'blue' : 'red'}` }), f ? el('p', { class: 'online-them' }, el('strong', { text: robotWords(f.pick.spec.make).name }), el('span', { text: robotWords(f.pick.spec.make).role })) : el('p', { text: 'Choosing a robot' }));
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
      const says = seriesSays({ kind: s.kind, best: s.best, red: s.wins[0], blue: s.wins[1], n: s.next }, n);
      title.textContent = says.title ?? wonBy(points, n); tally.textContent = says.line ?? '';
      small();
    };
    const title = el('h1'), tally = el('p');
    c.stage.sound.play('medal');
    c.sheet('results', 'Match results', title, tally, arena.battle ? arcadeTable(arena.battle) : pointsTable(score, { red: n.red === 'You' ? 'You, red' : 'Friend, red', blue: n.blue === 'You' ? 'You, blue' : 'Friend, blue' }), status, el('div', { class: 'row' }, ready, button('Change robots', () => { shape = ''; paint(); }), button('Leave', go)), faces, got);
    paint = () => { if (shape === 'results') paintResults(); else usual(); };
    paint();
  }
  const usual = (): void => {
    if (s.playing || ended) return;
    const { state } = s.link, to = state === 'opening' ? 'opening' : !s.friend && !s.link.friend ? 'waiting' : `lobby ${s.kind} ${s.best} ${s.friend ? s.friend.pick.spec.make : ''}`;
    if (to !== shape) {
      const was = document.activeElement as HTMLElement | null, picking = was?.tagName === 'SELECT' && shape.startsWith('lobby') && to.startsWith('lobby') && shape.split(' ').slice(0, 3).join() === to.split(' ').slice(0, 3).join();
      shape = to;
      if (to === 'opening') c.sheet('side', 'Online friend', head(c, 'Online friend', () => play(c)), el('p', { class: 'online-status', role: 'status', text: 'Connecting' }));
      else if (to === 'waiting') waiting();
      else if (picking && s.friend) mount(them, el('h2', { text: `Your friend, ${s.host ? 'blue' : 'red'}` }), el('p', { class: 'online-them' }, el('strong', { text: robotWords(s.friend.pick.spec.make as Make).name }), el('span', { text: robotWords(s.friend.pick.spec.make as Make).role })));
      else lobby();
    }
    small();
  };
  paint = usual;
  usual();
}
