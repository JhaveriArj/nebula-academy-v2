import './arena.css';
import words from '../../../content/arena/arena.json';
import driver from '../../../content/arena/driver.java?raw';
import type { FriendlyError } from '../../runtime/errorTranslator';
import { GATES, launchSpot, MATCH_S, whatNext, type RoundId } from '../../sim/arena/rounds';
import { INNER, LAUNCHER, loadPhysics, type ArenaEvent } from '../../sim/arena/world';
import { arenaSaved, offerBest, saveArena } from '../../progress/arenaStore';
import { emptyGamepad } from '../../sim/simulation';
import { createCodeView, type CodeView } from '../club/codeView';
import { el, mount, prefersReducedMotion } from '../dom';
import { icon } from '../icons';
import { hasGpu } from '../three/capable';
import { createGame } from './game';
import { createHands } from './hands';
import { createSound } from './sound';
import { CAMERAS, createView, type CameraName } from './view';

/* The arena, full screen. You drive the moment it opens. Everything else (the code, other rounds, the
   settings) is one key or one button away and never covers the robot. */

type Medal = 'gold' | 'silver' | 'bronze';
const ROUNDS = words.rounds as { id: RoundId; name: string; says: string; medals?: Record<Medal, number> }[];
const CONTROLS = {
  keys: { launch: 'Space', rows: [['W A S D', 'Drive and slide'], ['← →', 'Turn'], ['Space', 'Hold to aim and launch'], ['Shift', 'Slow']] },
  xbox: { launch: 'RT', rows: [['Left stick', 'Drive and slide'], ['Right stick', 'Turn'], ['RT', 'Hold to aim and launch'], ['LT', 'Slow']] },
  playstation: { launch: 'R2', rows: [['Left stick', 'Drive and slide'], ['Right stick', 'Turn'], ['R2', 'Hold to aim and launch'], ['L2', 'Slow']] },
  touch: { launch: 'Launch', rows: [['Left circle', 'Drive and slide'], ['Right circle', 'Turn'], ['Launch', 'Hold to aim and launch'], ['Slow', 'Hold for careful moves']] },
} as const;
const MORE = { keys: [['Q E', 'Turn, like the arrows'], ['F', 'Robot drive or field drive'], ['T', 'Aim help on or off'], ['R', 'Pick-up on or off'], ['X', 'Spit out a ball'], ['C', 'Change camera'], ['M', 'Sound on or off'], ['Tab', 'Show the Java'], ['Esc', 'Menu']],
  pad: [['Y or triangle', 'Robot drive or field drive'], ['X or square', 'Aim help on or off'], ['RB or R1', 'Pick-up on or off'], ['LB or L1', 'Spit out a ball'], ['View or Create', 'Change camera'], ['Menu or Options', 'Menu']] } as const;
const CAMERA_NAMES: Record<CameraName, string> = { chase: 'Behind the robot', driver: 'Driver’s spot', top: 'From above' };
const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const secs = (s: number) => `${s.toFixed(1)} s`;

export async function arenaPage(): Promise<HTMLElement> {
  const page = el('div', { class: 'arena' });
  if (!hasGpu()) {
    mount(page, el('div', { class: 'arena-sorry' }, el('h1', { text: 'This browser cannot draw the arena' }), el('p', { text: 'The arena needs a graphics chip that this browser cannot reach. The flat field works here.' }), el('a', { class: 'btn btn-go', href: '#/drive', text: 'Drive on the flat field' })));
    return page;
  }

  /* ---------------------------------------------------------------- what is on the screen */
  const stage = el('div', { class: 'arena-stage' });
  const red = el('strong', { text: '0' }), blue = el('strong', { text: '0' }), middle = el('span', { class: 'arena-clock' }), under = el('span', { class: 'arena-under' });
  const board = el('div', { class: 'arena-board' }, el('span', { class: 'arena-side is-red' }, el('span', { text: 'Red' }), red), el('span', { class: 'arena-mid' }, middle, under), el('span', { class: 'arena-side is-blue' }, el('span', { text: 'Blue' }), blue));
  const say = el('p', { class: 'arena-say' });
  const shout = el('div', { class: 'arena-shout', 'aria-hidden': 'true' });
  const aloud = el('p', { class: 'sr-only', role: 'status' });
  const pips = [0, 1, 2, 3].map(() => el('i'));
  const next = el('p', { class: 'arena-next' });
  const holding = el('div', { class: 'arena-hold-row' }, el('span', { class: 'arena-pips', role: 'img', 'aria-label': 'Balls in the robot' }, ...pips), next);
  const how = el('dl', { class: 'arena-how' });
  const tool = (name: string, key: string, art: SVGElement, onclick: () => void) => {
    const text = el('span', { text: name });
    const b = el('button', { type: 'button', class: 'arena-tool', onclick }, art, text, el('kbd', { text: key }));
    return { b, text };
  };
  const codeTool = tool('Code', 'Tab', icon('code', 20), () => openCode(!panelOpen));
  const soundTool = tool('Sound', 'M', icon('sound', 20), () => mute(!arenaSaved().muted));
  const cameraTool = tool('Camera', 'C', icon('camera', 20), () => turnCamera());
  const menuTool = tool('Menu', 'Esc', icon('lessons', 20), () => openMenu());
  const tools = el('div', { class: 'arena-tools' }, codeTool.b, soundTool.b, cameraTool.b, menuTool.b);
  const paused = el('p', { class: 'arena-paused', text: 'Paused while you change the code. Run it to carry on.', hidden: true });
  const loading = el('div', { class: 'arena-loading', role: 'status' }, el('p', { text: 'Opening the arena' }), el('span'));

  const main = el('div', { class: 'arena-main' }, stage, el('h1', { class: 'sr-only', text: 'The arena' }), board, say, shout, holding, how, tools, paused, loading, aloud);
  const panel = el('aside', { class: 'arena-panel', 'aria-label': 'The robot’s Java', hidden: true });
  mount(page, main, panel);

  /* ---------------------------------------------------------------- the game */
  const sound = createSound(arenaSaved().muted);
  let menuOpen = false, panelOpen = false, editing = false, gone = false;
  const hands = createHands(() => !menuOpen && !editing);
  main.append(hands.touch);

  let sayUntil = 0, shoutUntil = 0, howUntil = Infinity, moved = false;
  function tell(text: string, ms = 1700, tone: 'good' | 'bad' | '' = ''): void {
    say.textContent = text;
    say.dataset.tone = tone;
    say.classList.add('is-on');
    sayUntil = performance.now() + ms;
    aloud.textContent = text;
  }
  function yell(text: string, ms = 1000): void {
    shout.textContent = text;
    shout.classList.remove('is-on');
    void shout.offsetWidth;
    shout.classList.add('is-on');
    shoutUntil = performance.now() + ms;
  }

  const [rapier, view] = await Promise.all([loadPhysics(), createView(stage, () => game.arena, () => tell('This computer is slow at 3D, so the picture is at its lowest detail.', 6000))]);
  const game = createGame(rapier, { event: happened, over: finished, broke, count(n) { if (n > 0) { yell(String(n)); sound.play('count'); } else { yell('Go'); sound.play('go'); } } });

  function happened(e: ArenaEvent): void {
    view.happened(e);
    sound.happened(e);
    if (e.who !== 'red') return;
    if (e.kind === 'tip') { yell('+20'); tell('You tipped the HIVE', 1800, 'good'); hands.rumble(1, 420); }
    else if (e.kind === 'in') { tell('In', 900, 'good'); hands.rumble(0.35, 110); }
    else if (e.kind === 'miss' && e.why) { const w = e.why; tell(`${words.misses[w]}. ${words.missFix[w]}`, 2300, 'bad'); }
    else if (e.kind === 'launch') hands.rumble(0.5, 90);
    else if (e.kind === 'pickup') hands.rumble(0.18, 60);
    else if (e.kind === 'bump') hands.rumble(Math.min(1, 0.3 + (e.force ?? 0)), 130);
  }
  function broke(e: FriendlyError | null): void {
    openCode(true);
    if (e) showError(e); else mount(told, el('p', { text: 'Your program reached its last line, so the robot stopped. Run it to start again.' }));
  }

  /* ---------------------------------------------------------------- rounds */
  let round = ROUNDS[0]!;
  function begin(id: RoundId): void {
    round = ROUNDS.find((r) => r.id === id)!;
    menuOpen = false;
    if (dialog.open) dialog.close();
    game.begin(id);
    view.cut();
    passed = 0;
    lastCount = 99;
    page.dataset.round = id;
    if (id === 'match') { yell('3'); sound.play('count'); }
    tell(round.says, 4200);
    stage.focus({ preventScroll: true });
  }
  let passed = 0, lastCount = 99;

  function medalFor(time: number): Medal | null { return round.medals ? (['gold', 'silver', 'bronze'] as const).find((m) => time <= round.medals![m]) ?? null : null; }
  function finished(): void {
    const id = game.round.id;
    const again = el('button', { type: 'button', class: 'btn btn-go', text: 'Again', onclick: () => begin(id) });
    const at = ROUNDS.indexOf(round), after = ROUNDS[at + 1] ?? ROUNDS[0]!;
    const onward = el('button', { type: 'button', class: 'btn', text: after.name, onclick: () => begin(after.id) });
    const all = el('button', { type: 'button', class: 'btn', text: 'All rounds', onclick: () => openMenu() });
    if (id === 'match') {
      sound.play('end');
      const s = game.arena.score(), won = s.red.total - s.blue.total;
      const best = offerBest('match', s.red.total, false);
      const row = (name: string, k: 'tipPoints' | 'cell' | 'garden' | 'park') => el('tr', {}, el('th', { scope: 'row', text: name }), el('td', { text: String(s.red[k]) }), el('td', { text: String(s.blue[k]) }));
      card(won > 0 ? 'Red wins' : won < 0 ? 'Blue wins' : 'A draw', el('div', {},
        el('table', { class: 'arena-points' }, el('thead', {}, el('tr', {}, el('td'), el('th', { scope: 'col', text: 'You' }), el('th', { scope: 'col', text: 'Computer' }))),
          el('tbody', {}, row('HIVE tips', 'tipPoints'), row('Balls left in the HIVE', 'cell'), row('Balls in the GARDEN', 'garden'), row('Parked', 'park'), el('tr', { class: 'is-total' }, el('th', { scope: 'row', text: 'Total' }), el('td', { text: String(s.red.total) }), el('td', { text: String(s.blue.total) })))),
        el('p', { text: best ? 'Your best score in this browser.' : `Your best is ${arenaSaved().best.match}.` })), again, onward, all);
    } else {
      sound.play('medal');
      const time = game.round.clock, medal = medalFor(time), best = offerBest(id, time, true);
      const better = medal === 'gold' ? null : medal === 'silver' ? 'gold' : medal === 'bronze' ? 'silver' : 'bronze';
      card(secs(time), el('div', {}, medal ? el('p', { class: `arena-medal is-${medal}`, text: `${medal[0]!.toUpperCase()}${medal.slice(1)}` }) : null,
        el('p', { text: `${best ? 'Your best time in this browser.' : `Your best is ${secs(arenaSaved().best[id]!)}.`}${better ? ` ${better[0]!.toUpperCase()}${better.slice(1)} is ${secs(round.medals![better])}.` : ''}` })), again, onward, all);
    }
  }

  /* ---------------------------------------------------------------- the menu and the results */
  const dialog = el('dialog', { class: 'arena-menu' });
  page.append(dialog);
  dialog.addEventListener('close', () => { menuOpen = false; if (game.round.over) begin(game.round.id); else stage.focus({ preventScroll: true }); });
  function card(title: string, body: HTMLElement, ...buttons: HTMLElement[]): void {
    menuOpen = true;
    mount(dialog, el('h2', { text: title }), body, el('div', { class: 'arena-buttons' }, ...buttons));
    if (!dialog.open) dialog.showModal();
    buttons[0]!.focus();
  }
  function openMenu(): void {
    menuOpen = true;
    const over = game.round.over;
    const list = el('ul', { class: 'arena-rounds' }, ...ROUNDS.map((r) => {
      const best = arenaSaved().best[r.id];
      return el('li', {}, el('button', { type: 'button', onclick: () => begin(r.id), ...(r.id === round.id ? { 'aria-current': 'true' } : {}) }, el('strong', { text: r.name }), el('span', { text: r.says }), best === undefined ? null : el('span', { class: 'arena-best', text: r.id === 'match' ? `Best: ${best} points` : `Best: ${secs(best)}` })));
    }));
    const rows = (of: readonly (readonly [string, string])[]) => el('dl', { class: 'arena-keys' }, ...of.flatMap(([k, v]) => [el('dt', { text: k }), el('dd', { text: v })]));
    const kind = hands.kind();
    const back = el('button', { type: 'button', class: 'btn btn-go', text: over ? 'Play again' : 'Carry on', onclick: () => dialog.close() });
    mount(dialog, el('div', { class: 'arena-menu-top' }, el('h2', { text: 'The arena' }), back), list,
      el('div', { class: 'arena-buttons' },
        el('button', { type: 'button', class: 'btn', text: `Camera: ${CAMERA_NAMES[camera]}`, onclick: (e: Event) => { turnCamera(); (e.currentTarget as HTMLElement).textContent = `Camera: ${CAMERA_NAMES[camera]}`; } }),
        el('button', { type: 'button', class: 'btn', text: arenaSaved().muted ? 'Sound: off' : 'Sound: on', onclick: (e: Event) => { mute(!arenaSaved().muted); (e.currentTarget as HTMLElement).textContent = arenaSaved().muted ? 'Sound: off' : 'Sound: on'; } }),
        el('button', { type: 'button', class: 'btn', text: 'Show the Java', onclick: () => { dialog.close(); openCode(true); } }),
        el('a', { class: 'btn', href: '#/', text: 'Leave the arena' })),
      el('details', { class: 'arena-all' }, el('summary', { text: 'All the controls' }), rows([...CONTROLS[kind].rows, ...(kind === 'touch' ? [] : kind === 'keys' ? MORE.keys : MORE.pad)]), el('p', {}, el('a', { href: `${import.meta.env.BASE_URL}licenses.txt`, target: '_blank', rel: 'noopener', text: 'Open source code in the arena' }))));
    if (!dialog.open) dialog.showModal();
    back.focus();
  }

  /* ---------------------------------------------------------------- the code */
  let code: CodeView | null = null;
  const told = el('div', { class: 'arena-told', role: 'status' });
  const screen = el('dl', { class: 'arena-telemetry' });
  function explain(line: number): void {
    const text = (code?.lineText(line) ?? '').trim();
    if (/^\/\/|^$/.test(text)) { mount(told, el('p', { text: text ? text.replace(/^\/\/\s*/, '') : words.code.blank })); return; }
    const note = words.lines.find((l) => text.includes(l.match));
    mount(told, el('p', { class: 'arena-line', text }), el('p', { text: note?.says ?? words.code.yours }));
  }
  function showError(e: FriendlyError): void {
    code?.error(e.line);
    mount(told, el('p', { class: 'arena-error', text: e.line ? `Line ${e.line}. ${e.headline}` : e.headline }), e.fix ? el('p', { text: e.fix }) : null, el('details', {}, el('summary', { text: 'Show the real error' }), el('pre', { text: e.raw })));
  }
  function runCode(): void {
    if (!code) return;
    const text = code.getCode(), wrong = game.run(text);
    code.error(null);
    if (wrong) { showError(wrong); return; }
    saveArena({ code: text === driver ? null : text });
    editing = false;
    mount(told, el('p', { text: 'Running on your robot now. Drive it and see.' }));
    tell('Your code is running', 1500, 'good');
    stage.focus({ preventScroll: true });
  }
  function openCode(on: boolean): void {
    panelOpen = on;
    page.classList.toggle('has-code', on);
    panel.hidden = !on;
    codeTool.b.setAttribute('aria-expanded', String(on));
    if (!on) { editing = false; stage.focus({ preventScroll: true }); return; }
    if (!code) {
      code = createCodeView({ label: 'The robot’s Java', foldAbove: 'driveSpeed =', onChange: (t) => { code!.error(null); void t; }, onLine: explain, onRun: runCode });
      mount(panel,
        el('div', { class: 'arena-panel-top' }, el('h2', { text: 'The Java that drives it' }), el('button', { type: 'button', class: 'btn', text: 'Close', onclick: () => openCode(false) })),
        code.element, told,
        el('div', { class: 'arena-panel-foot' }, el('button', { type: 'button', class: 'btn btn-go', onclick: runCode }, icon('run', 18), 'Run'), el('button', { type: 'button', class: 'btn', text: 'Put it back', onclick: () => { code!.setCode(driver, true); runCode(); mount(told, el('p', { text: 'This is the program you started with.' })); } }), screen));
      code.setCode(arenaSaved().code ?? driver, true);
      mount(told, el('p', { text: words.code.intro }));
      code.element.addEventListener('focusin', () => { editing = true; });
      panel.addEventListener('focusout', (e) => { if (!panel.contains(e.relatedTarget as Node | null)) editing = false; });
    }
    // With a keyboard the cursor goes to the code. A phone would throw up its keys over the arena.
    if (hands.kind() === 'keys') code.focus();
  }

  /* ---------------------------------------------------------------- switches */
  let camera: CameraName = CAMERAS.find((c) => c === arenaSaved().camera) ?? 'chase';
  view.camera(camera);
  function turnCamera(): void {
    camera = CAMERAS[(CAMERAS.indexOf(camera) + 1) % CAMERAS.length]!;
    view.camera(camera);
    saveArena({ camera });
    tell(`Camera: ${CAMERA_NAMES[camera]}`, 1200);
  }
  function mute(on: boolean): void { saveArena({ muted: on }); sound.mute(on); soundTool.text.textContent = on ? 'Sound off' : 'Sound'; soundTool.b.setAttribute('aria-pressed', String(!on)); soundTool.b.replaceChild(icon(on ? 'mute' : 'sound', 20), soundTool.b.firstChild!); }
  mute(arenaSaved().muted);
  const onKey = (e: KeyboardEvent) => {
    sound.wake();
    const at = e.target as HTMLElement;
    if (e.metaKey || e.ctrlKey || e.altKey || dialog.open || at.closest?.('dialog')) return;
    if (e.key === 'Escape') { e.preventDefault(); if (panelOpen) openCode(false); else openMenu(); return; }
    if (at.closest?.('.arena-panel')) return;
    if (e.key === 'Tab' && !e.shiftKey && !at.matches?.(':focus-visible:is(button, a)')) { e.preventDefault(); openCode(!panelOpen); return; }
    if (e.repeat) return;
    if (e.key === 'c' || e.key === 'C') turnCamera();
    else if (e.key === 'm' || e.key === 'M') mute(!arenaSaved().muted);
  };
  const onDown = () => sound.wake();
  addEventListener('keydown', onKey);
  addEventListener('pointerdown', onDown);
  hands.onMenu(() => { if (dialog.open) dialog.close(); else openMenu(); });
  hands.onCamera(turnCamera);
  stage.tabIndex = -1;
  stage.setAttribute('aria-label', 'The arena. Drive with the keyboard, a controller or touch.');

  const first = game.run(arenaSaved().code ?? driver);
  if (first) { game.run(driver); }

  /* ---------------------------------------------------------------- every picture */
  let raf = 0, last = performance.now(), howKind = '', facts = '', switches = '';
  function frame(at: number): void {
    raf = requestAnimationFrame(frame);
    const ms = Math.max(0, at - last);
    last = at;
    const pad = hands.read();
    const still = menuOpen || editing;
    const { a, b, k } = game.advance(still ? 0 : ms, still ? emptyGamepad() : pad);
    const { arena } = game, me = arena.me, r = game.round, todo = whatNext(arena);
    const spot = launchSpot(arena);
    const speed = Math.hypot(me.vx, me.vz);
    const loose = todo === 'collect' && r.id !== 'gates' ? nearest() : null;
    view.show(a, b, k, {
      aim: me.held.length && todo !== 'tipping' ? arena.aim(me, me.flywheel * LAUNCHER.metresPerTick) : null,
      spot: todo === 'side' || todo === 'near' || todo === 'launch' ? { ...spot, on: Math.hypot(me.x - spot.x, me.z - spot.z) < 0.35 } : null,
      gates: r.id === 'gates' ? GATES.map((g, i) => ({ ...g, state: i < r.passed ? 'done' : i === r.passed ? 'next' : 'later' })) : [],
      arrow: loose,
      toward: r.id === 'gates' ? GATES[r.passed] ?? null : loose ?? (todo === 'side' || todo === 'near' || todo === 'launch' ? spot : null),
      look: todo === 'launch' || todo === 'tipping' ? (pad.right_trigger > 0.2 ? 1 : 0.6) : 0,
    });
    sound.follow(b.robots[0]!, speed, still);

    if (r.passed > passed) { passed = r.passed; sound.play('gate'); hands.rumble(0.3, 80); }
    if (r.id === 'match' && !r.over) {
      const left = Math.ceil(MATCH_S - r.clock);
      if (left <= 5 && left < lastCount && left > 0) { lastCount = left; sound.play('last'); }
      if (left === 60 && lastCount > 60) { lastCount = 60; tell('One minute left. The FLOWERS are open.', 2600); }
    }

    /* Words on the screen, only when they change. */
    const kind = hands.kind();
    const s = arena.score(), p = r.progress(arena);
    const time = r.id === 'match' ? clock(Math.max(0, Math.ceil(MATCH_S - r.clock))) : r.id === 'free' ? '' : secs(r.clock);
    const step = r.id === 'gates' ? words.next.gates : words.next[todo].replace('{launch}', CONTROLS[kind].launch);
    const now = [s.red.total, s.blue.total, time, p.done, me.held.length, step, r.id].join('|');
    if (now !== facts) {
      facts = now;
      red.textContent = String(s.red.total);
      blue.textContent = String(s.blue.total);
      middle.textContent = time || 'Free drive';
      under.textContent = p.of ? `${p.done} of ${p.of}` : '';
      if (next.textContent !== step) next.textContent = step;
      pips.forEach((pip, i) => pip.classList.toggle('is-on', i < me.held.length));
      holding.firstElementChild!.setAttribute('aria-label', `${me.held.length} of 4 balls in the robot`);
      view.place.board({ red: s.red.total, blue: s.blue.total, clock: time || '★', title: round.name, note: p.of ? `${p.done} of ${p.of}` : r.id === 'match' ? 'You are red' : 'Tip the HIVE' });
    }
    const lines = game.telemetry();
    const nowOn = lines.map((l) => `${l.key}: ${l.value}`).join('\n');
    if (nowOn !== switches) {
      if (switches && lines.length < 6) { const was = switches.split('\n'); const changed = nowOn.split('\n').filter((l) => !was.includes(l)); if (changed.length === 1) tell(changed[0]!, 1300); }
      switches = nowOn;
      if (panelOpen) mount(screen, ...lines.slice(0, 5).flatMap((l) => [el('dt', { text: l.key }), el('dd', { text: l.value })]));
    }
    if (kind !== howKind) {
      howKind = kind;
      mount(how, ...CONTROLS[kind].rows.map(([key, what]) => el('div', {}, el('dt', { text: key }), el('dd', { text: what }))));
      page.classList.toggle('is-touch', kind === 'touch');
      howUntil = Infinity; moved = false;
    }
    // The controls stay until you have used them for a few seconds.
    if (!moved && !still && hands.busy()) { moved = true; howUntil = at + 6000; }
    how.classList.toggle('is-off', at > howUntil);
    if (sayUntil && at > sayUntil) { say.classList.remove('is-on'); sayUntil = 0; }
    if (shoutUntil && at > shoutUntil) { shout.classList.remove('is-on'); shoutUntil = 0; }
    paused.hidden = !editing;
  }
  function nearest(): { x: number; z: number } | null {
    const me = game.arena.me;
    let best: { x: number; z: number } | null = null, least = Infinity;
    for (const b of game.arena.balls) {
      if (b.at !== 'free' || b.kind === 'nectarBlue' || b.p.y > 0.12 || (Math.abs(b.p.x) < 0.75 && Math.abs(b.p.z) < 0.6)) continue;
      // A robot is square, so it cannot reach into a corner.
      if (Math.abs(b.p.x) > INNER - 0.16 && Math.abs(b.p.z) > INNER - 0.16) continue;
      const d = Math.hypot(b.p.x - me.x, b.p.z - me.z);
      if (d < least) { least = d; best = { x: b.p.x, z: b.p.z }; }
    }
    return best;
  }

  if (first) tell('Your saved code has an error, so the first program is running.', 5000);
  else tell('Hold Launch, or drive over the yellow balls', 1);
  page.addEventListener('nebula:leave', () => {
    gone = true;
    cancelAnimationFrame(raf);
    removeEventListener('keydown', onKey);
    removeEventListener('pointerdown', onDown);
    hands.destroy(); sound.destroy(); code?.destroy(); view.destroy(); game.free();
  });
  // Nothing is measured or drawn until the page has a size.
  requestAnimationFrame(() => {
    if (gone) return;
    last = performance.now();
    raf = requestAnimationFrame(frame);
    stage.focus({ preventScroll: true });
    void view.ready().then(() => { loading.remove(); page.classList.add('is-ready'); });
  });
  // For scripts that measure the page. It holds nothing about the person.
  if (new URLSearchParams(location.search).has('watch')) Object.assign(globalThis, { nebulaArena: { game, begin, calm: prefersReducedMotion() } });
  return page;
}
