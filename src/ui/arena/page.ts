import './arena.css';
import words from '../../../content/arena/arena.json';
import type { FriendlyError } from '../../runtime/errorTranslator';
import type { Make } from '../../sim/arena/builds';
import type { Level } from '../../sim/arena/rival';
import { lessonSetup } from '../../sim/arena/lesson';
import { CUP, hasTwo, isDrill, isMatch, launchSpot, whatNext, type Phase, type RoundId } from '../../sim/arena/rounds';
import { INNER, LAUNCHER, loadPhysics, type ArenaEvent } from '../../sim/arena/world';
import { arenaKeys, arenaSaved, LEFT_KEYS, offerBest, RIGHT_KEYS, saveArena, tankKeys } from '../../progress/arenaStore';
import { learnHref, lessonFor, loadLearn } from '../../learn/course';
import { learnDraft, nextLearn } from '../../progress/store';
import { emptyGamepad } from '../../sim/simulation';
import { el, mount, prefersReducedMotion } from '../dom';
import { icon } from '../icons';
import { hasGpu } from '../three/capable';
import { createCodePanel, FIXES, FRESH, type FromLesson, type Which } from './codePanel';
import { controlRows, moreRows, namesFor } from './controls';
import { createGame } from './game';
import { createHands } from './hands';
import { keysTable } from './keysDialog';
import { createLook } from './look';
import { autoTable, coach, CUP_WORDS, medalName, medalWords, menuBody, noCounts, pointsTable, ROUNDS, secs, tipsWords, type RoundWords } from './menu';
import { jobsOf } from './reads';
import { createSound } from './sound';
import { CAMERAS, createView, type CameraName } from './view';

/* The arena, full screen. You drive the moment it opens. Everything else (the code, other rounds, the
   settings) is one key or one button away and never covers the robot. */

const CAMERA_NAMES: Record<CameraName, string> = { chase: 'Behind the robot', driver: 'Driver’s spot', top: 'From above', eye: 'On the robot', film: 'From the stands' };
const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

/** `from` is a lesson whose finished program drives the robot. */
export async function arenaPage(from: string | null = null): Promise<HTMLElement> {
  const page = el('div', { class: 'arena' });
  if (!hasGpu()) {
    mount(page, el('div', { class: 'arena-sorry' }, el('h1', { text: 'This browser cannot draw the arena' }), el('p', { text: 'The arena needs a graphics chip that this browser cannot reach. The lessons work here, and so does the scored run.' }), el('div', { class: 'arena-buttons' }, el('a', { class: 'btn btn-go', href: '#/learn', text: 'Go to the lessons' }), el('a', { class: 'btn', href: '#/drive/scored-run', text: 'Watch a scored run' }))));
    return page;
  }

  const loaded = from && lessonFor(from) ? await loadLearn(from) : null, tryIt = loaded?.lesson.end.arena;
  const lesson: FromLesson | null = loaded && tryIt ? {
    id: loaded.stop.id, n: loaded.stop.n, title: loaded.stop.title, starter: loaded.code[loaded.lesson.build.code]!, source: learnDraft(loaded.stop.id, 'build') ?? loaded.code[loaded.lesson.build.code]!,
    lines: [...loaded.lesson.lines, ...loaded.lines], fold: loaded.lesson.fold ?? 'waitForStart', driver: loaded.lesson.scene.period === 'driver',
  } : null;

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
  const next2 = el('p', { class: 'arena-next' }), pips2 = [0, 1, 2, 3].map(() => el('i'));
  const holding2 = el('div', { class: 'arena-hold-row is-second', hidden: true }, el('span', { class: 'arena-pips', 'aria-hidden': 'true' }, ...pips2), next2);
  const how = el('dl', { class: 'arena-how' });
  const tool = (name: string, key: string, art: SVGElement, onclick: () => void) => {
    const text = el('span', { text: name });
    const b = el('button', { type: 'button', class: 'arena-tool', onclick }, art, text, el('kbd', { text: key }));
    return { b, text };
  };
  const codeTool = tool('Code', 'Tab', icon('code', 20), () => openCode(!panel.isOpen));
  const whyTool = tool('Why?', 'V', icon('hint', 20), () => lookBack(false));
  const replayTool = tool('Replay', 'P', icon('reset', 20), () => lookBack(true));
  const cameraTool = tool('Camera', 'C', icon('camera', 20), () => turnCamera());
  const menuTool = tool('Menu', 'Esc', icon('lessons', 20), () => openMenu());
  const tools = el('div', { class: 'arena-tools' }, codeTool.b, whyTool.b, replayTool.b, cameraTool.b, menuTool.b);
  whyTool.b.setAttribute('aria-label', 'Why did it do that?');
  const readout = el('dl', { class: 'arena-readout', 'aria-label': 'The driver’s screen', hidden: true });
  const paused = el('p', { class: 'arena-paused', text: 'Paused while you change the code. Run it to carry on.', hidden: true });
  const loading = el('div', { class: 'arena-loading', role: 'status' }, el('p', { text: 'Opening the arena' }), el('span'));

  const main = el('div', { class: 'arena-main' }, stage, el('h1', { class: 'sr-only', text: 'The arena' }), board, say, shout, holding, holding2, how, readout, tools, paused, loading, aloud);

  /* ---------------------------------------------------------------- the game */
  const sound = createSound(arenaSaved().muted, arenaSaved().volume);
  let menuOpen = false, gone = false, leaving = false, restart = false;
  let round: RoundWords = ROUNDS.find((r) => r.id === 'free')!;
  const drives = () => (arenaSaved().make === 'turret' ? 'turret' as const : 'code' as const);
  const panel = createCodePanel({
    run(source, which) { if (which === 'lesson') { const wrong = runOn(source); if (!wrong) begin('free', 'lesson'); return wrong; } if (which !== 'auto') return runOn(source); const wrong = game.setAuto(source); if (!wrong) begin(round.id === 'auto' ? 'auto' : 'full', 'auto'); return wrong; },
    drives, show: (to) => panel.load(to === 'auto' ? 'auto' : drives()),
    running() { tell('Your code is running', 1500, 'good'); stage.focus({ preventScroll: true }); },
    closed() { stage.focus({ preventScroll: true }); },
    toggled(open) { page.classList.toggle('has-code', open); codeTool.b.setAttribute('aria-expanded', String(open)); },
    openFix, freeDrive: () => begin('free'),
  }, lesson);
  mount(page, main, panel.element);
  /** With two players, the first controller is player 2's when there is only one, so player 1 keeps the keyboard. */
  const padCount = () => (typeof navigator.getGamepads === 'function' ? [...navigator.getGamepads()].filter((p) => p?.connected && p.buttons.length > 9).length : 0);
  const two = () => hasTwo(round.id);
  const listening = () => !menuOpen && !panel.editing && !look.open;
  let jobs = jobsOf(lesson?.source ?? panel.program(), !!lesson);
  const hands = createHands({ listening, keys: () => (two() ? LEFT_KEYS : jobs.tank ? tankKeys() : arenaKeys()), pad: () => (two() && padCount() < 2 ? 9 : 0) });
  const hands2 = createHands({ listening: () => listening() && two(), keys: () => RIGHT_KEYS, pad: () => (padCount() < 2 ? 0 : 1) });
  main.append(hands.touch);

  /* Looking back at the last few seconds. */
  const look = createLook({
    line: (n, inAuto) => panel.program(inAuto ? 'auto' : typeof panel.which === 'number' || panel.which === 'lesson' ? panel.which : drives()).split('\n')[n - 1] ?? '',
    showLine(n, inAuto) { if (typeof panel.which !== 'number' && panel.which !== 'lesson') panel.load(inAuto ? 'auto' : drives()); panel.point(n); },
    canvas: () => view.canvas,
    camera: (film) => view.camera(film ? 'film' : two() ? 'driver' : camera),
    size: (px) => { stage.style.bottom = `${px + 12}px`; },
    closed() { stage.style.bottom = ''; page.classList.remove('is-looking'); view.camera(two() ? 'driver' : camera); if (game.round.over) finished(); else stage.focus({ preventScroll: true }); },
  });
  main.append(look.element);
  /** The last TIP is worth more than the last ten seconds, if it was not long ago. */
  function lookBack(film: boolean, tip = false): void {
    if (look.open) { look.stop(); return; }
    const kept = film && (tip || (game.past.length && game.tip.length && game.past.at(-1)!.shown.t - game.tip.at(-1)!.shown.t < 8)) ? game.tip : game.past;
    if (kept.length < 25) { tell('Drive a little first. Then you can look back.', 2200); return; }
    if (dialog.open) { leaving = true; dialog.close(); }
    page.classList.add('is-looking');
    look.start(kept, film);
  }

  let howKind = '';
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
  const game = createGame(rapier, { event: happened, phase: changed, over: finished, broke: (e) => { if (panel.which === 'lesson') { if (e) panel.broke(e); else lessonOver(); return; } if (game.round.phase !== 'driver') panel.load('auto'); panel.broke(e); }, count(n) { if (n > 0) { yell(String(n)); sound.play('count'); } else { yell('Go'); sound.play('go'); } } });

  function happened(e: ArenaEvent): void {
    view.happened(e);
    sound.happened(e);
    if (e.by === 0 && e.kind === 'launch') counts.launched++;
    if (e.by === 0 && e.kind === 'in') counts.went++;
    if (e.by === 0 && e.kind === 'miss' && e.why) counts.misses[e.why] = (counts.misses[e.why] ?? 0) + 1;
    if (e.kind === 'tip' && (e.who === 'red') !== (e.by === 0 || round.id === 'together' || round.id === 'full')) { if (e.who === 'blue') tell('Blue tipped their HIVE', 1500); return; }
    if (e.by === 1 && two()) { if (e.kind === 'pickup' || e.kind === 'launch') hands2.rumble(0.3, 80); if (e.kind === 'tip') yell('+20'); return; }
    if (e.kind !== 'tip' && e.by !== 0) return;
    if (e.kind === 'tip') { yell('+20'); tell(e.by === 0 ? 'You tipped the HIVE' : round.id === 'full' ? 'Your partner tipped the HIVE' : two() ? 'Player 2 tipped the HIVE' : 'The HIVE tipped', 1800, 'good'); hands.rumble(1, 420); }
    else if (e.kind === 'in') { tell('In the HIVE', 900, 'good'); hands.rumble(0.35, 110); }
    else if (e.kind === 'miss' && e.why) { const w = e.why; tell(`${words.misses[w]}. ${words.missFix[w]}`, 2300, 'bad'); }
    else if (e.kind === 'launch') hands.rumble(0.5, 90);
    else if (e.kind === 'pickup') hands.rumble(0.18, 60);
    else if (e.kind === 'bump') hands.rumble(Math.min(1, 0.3 + (e.force ?? 0)), 130);
  }

  /* ---------------------------------------------------------------- rounds */
  /** Puts this Java on the robot, and points the controls at what it reads. */
  function runOn(source: string): FriendlyError | null {
    const wrong = game.run(source);
    if (!wrong) { jobs = jobsOf(source, panel.which === 'lesson'); hands.jobs(jobs); hands.keysChanged(); howKind = ''; }
    return wrong;
  }
  function openFix(n: number): void {
    begin('free', n);
    openCode(true, false);
  }
  /** A saved program with a mistake in it never stops a round from starting. */
  function loadPrograms(which: Which): void {
    const mine = which === 'auto' ? drives() : which;
    const ours = mine === 'lesson' ? lesson : null;
    game.lesson(ours && { pairs: loaded!.lesson.scene.robot === 'tank', gentle: !ours.driver, count: !ours.driver });
    if (runOn(panel.program(mine)) && typeof mine !== 'number') { runOn(mine === 'lesson' ? lesson!.starter : FRESH[mine]); tell('Your saved code has an error, so the first program is running.', 5000); }
    if (game.setAuto(panel.program('auto'))) game.setAuto(FRESH.auto);
    game.setSecond(FRESH[arenaSaved().make2 === 'turret' ? 'turret' : 'code']);
    game.careful(arenaSaved().help && typeof mine !== 'number' && mine !== 'lesson');
  }
  function begin(id: RoundId, which: Which = id === 'auto' ? 'auto' : drives()): void {
    const mine = which === 'lesson' ? lesson : null;
    round = mine ? { id, name: `Lesson ${mine.n}`, says: tryIt!.says, ...(mine.driver ? tryIt!.next ? { next: tryIt!.next } : {} : { next: 'Your code is driving' }) } : ROUNDS.find((r) => r.id === id)!;
    page.classList.toggle('is-watching', !!mine && !mine.driver);
    menuOpen = false;
    restart = false;
    look.stop();
    if (dialog.open) { leaving = true; dialog.close(); }
    if (id !== 'first') saveArena({ met: true });
    if (which !== panel.which) { panel.load(which); if (typeof which !== 'number' && which !== 'auto') openCode(false); }
    loadPrograms(which);
    const saved = arenaSaved(), fix = typeof which === 'number' ? { start: { ...FIXES[which]!.begin, heading: 0 } } : mine ? lessonSetup(loaded!.lesson) : undefined;
    game.begin(id, { make: mine ? 'quick' : saved.make as Make, make2: saved.make2 as Make, level: id === 'cup' ? CUP[saved.cup]! : saved.level as Level }, fix);
    hands.keysChanged(); hands2.keysChanged();
    view.camera(two() ? 'driver' : camera);
    view.cut();
    passed = 0;
    lastCount = 99;
    counts = noCounts(); slowed = false; cupAt = saved.cup;
    track = []; ghost = isDrill(id) ? saved.ghosts[id] ?? null : null;
    howKind = ''; howUntil = Infinity; moved = false;
    page.dataset.round = id;
    if (isMatch(id) || mine && !mine.driver) { yell('3'); sound.play('count'); }
    tell(typeof which === 'number' ? FIXES[which]!.try : round.says, 4200);
    stage.focus({ preventScroll: true });
  }
  /** The last line has run and the robot has stopped. */
  function lessonOver(): void {
    round = { ...round, next: 'Your code has finished' };
    const { stop } = loaded!, after = nextLearn(), points = game.arena.score().red.total, s = game.arena.timeS;
    const button = (text: string, onclick: () => void, go = false) => el('button', { type: 'button', class: go ? 'btn btn-go' : 'btn', text, onclick });
    sound.play('medal');
    setTimeout(() => {
      if (gone || panel.which !== 'lesson' || dialog.open || look.open || game.ready > 0) return;
      card(el('h2', { text: 'That was your code' }), el('p', { text: `It drove the arena’s robot for ${s.toFixed(1)} seconds, and nobody touched the controls.${points ? ` It scored ${points} points.` : ''}` }),
        button('Run it again', () => begin('free', 'lesson')), button('Change the code', () => { leaving = true; dialog.close(); openCode(true); }),
        after ? el('a', { class: 'btn btn-go', href: learnHref(after.id), text: `Next: ${lessonFor(after.id)!.title}` }) : el('a', { class: 'btn btn-go', href: learnHref(stop.id), text: `Back to lesson ${stop.n}` }), button('Free drive', () => begin('free')));
    }, 900);
  }
  let counts = noCounts();
  /** Which match of the Cup this round is. Winning it moves the saved place on. */
  let cupAt = 0;
  /** Part of this round ran at half speed, so it cannot be a best. */
  let slowed = false;
  let passed = 0, lastCount = 99, track: number[] = [], ghost: { make: string; at: number[] } | null = null;
  const GHOST_S = 0.1;

  function changed(p: Phase): void {
    if (p === 'gap') { yell('Hands on'); sound.play('last'); }
    if (p === 'driver') { yell('Go'); sound.play('go'); tell('Your turn to drive', 1600); lastCount = 99; }
  }
  function bestWords(isNew: boolean, id: RoundId): string {
    const was = arenaSaved().best[id];
    if (slowed) return 'Half speed is for practice, so it does not save a best.';
    return isNew ? 'Your best in this browser.' : was === undefined ? '' : `Your best is ${isDrill(id) ? secs(was) : id === 'rush' ? tipsWords(was) : was}.`;
  }
  let resultOf: HTMLElement[] | null = null, resultRound: unknown = null;
  function finished(): void {
    const id = game.round.id;
    // Coming back from a replay shows the same results again, without the sound or a second try at a best.
    if (resultRound === game.round && resultOf) { card(...(resultOf as [HTMLElement, HTMLElement, ...HTMLElement[]])); return; }
    resultRound = game.round;
    const button = (text: string, onclick: () => void, go = false) => el('button', { type: 'button', class: go ? 'btn btn-go' : 'btn', text, onclick });
    const again = button('Again', () => begin(id, panel.which), true);
    const tip = game.tip.length ? button('Watch the last HIVE tip', () => lookBack(true, true)) : null;
    const all = button('All modes', () => openMenu());
    const say = (title: string, body: HTMLElement, ...buttons: (HTMLElement | null)[]) => { resultOf = [el('h2', { text: title }), body, ...buttons.filter((b): b is HTMLElement => !!b)]; card(...(resultOf as [HTMLElement, HTMLElement, ...HTMLElement[]])); };
    if (id === 'first') {
      sound.play('medal');
      saveArena({ met: true });
      say(words.first.title, el('p', { text: words.first.says }), button('Play a 2-minute match', () => begin('match'), true), button('Free drive', () => begin('free')), all);
    } else if (id === 'auto') {
      sound.play('end');
      const p = game.arena.autoNow().red, best = !slowed && offerBest(id, p.total, false);
      say(`Your Java scored ${p.total}`, el('div', {}, autoTable(p), el('p', { text: `${bestWords(best, id)} Change a number in the code and see if it scores more.` })),
        button('Change the code', () => { leaving = true; dialog.close(); openCode(true); }, true), button('Run it again', () => begin(id)), tip, all);
    } else if (id === 'rush') {
      sound.play('end');
      const n = game.round.passed, best = !slowed && offerBest(id, n, false), { body, drill } = coach(counts);
      say(tipsWords(n), el('div', {}, el('p', { text: `You lasted ${Math.round(game.round.clock)} seconds. ${bestWords(best, id)}` }), body), again, button(`Drill: ${drill.name}`, () => begin(drill.id)), tip, all);
    } else if (id === 'cup') {
      sound.play(game.arena.score().red.total > game.arena.score().blue.total ? 'medal' : 'end');
      const s = game.arena.score(), won = s.red.total > s.blue.total, draw = s.red.total === s.blue.total, was = cupAt, final = was === CUP.length - 1, { body, drill } = coach(counts);
      if (won) saveArena(final ? { cup: 0, cups: arenaSaved().cups + 1 } : { cup: was + 1 });
      say(won ? (final ? 'You won the Cup' : `${CUP_WORDS[was]}: you won`) : draw ? 'A draw' : 'Blue wins this one',
        el('div', {}, pointsTable(s, id), won ? null : el('p', { text: `You keep your place. Play ${was === 2 ? 'the final' : `match ${was + 1}`} again.` }), body),
        button(won ? (final ? 'Play a new Cup' : was === 1 ? 'Play the final' : 'Play match 2') : 'Play it again', () => begin('cup'), true), won ? null : button(`Drill: ${drill.name}`, () => begin(drill.id)), tip, all);
    } else if (isMatch(id)) {
      sound.play('end');
      const s = game.arena.score(), won = s.red.total - s.blue.total, alone = !two();
      const best = alone && !slowed && offerBest(id, s.red.total, false), { body, drill } = coach(counts);
      say(won > 0 ? 'Red wins' : won < 0 ? 'Blue wins' : 'A draw', el('div', {}, pointsTable(s, id),
        alone ? el('p', { text: bestWords(best, id) }) : null, alone ? body : null), again, alone ? button(`Drill: ${drill.name}`, () => begin(drill.id)) : null, tip, all);
    } else {
      sound.play('medal');
      const time = game.round.clock, { medal, says } = medalWords(round, time), best = !slowed && offerBest(id, time, true);
      if (best) saveArena({ ghosts: { ...arenaSaved().ghosts, [id]: { make: arenaSaved().make, at: track } } });
      const after = ROUNDS[ROUNDS.indexOf(round) + 1];
      say(secs(time), el('div', {}, medal && !slowed ? el('p', { class: `arena-medal is-${medal}`, text: medalName(medal) }) : null,
        el('p', { text: `${best ? 'Your best time in this browser. Race its ghost next.' : bestWords(false, id)} ${slowed ? '' : says}` })), again, after ? button(after.name, () => begin(after.id)) : null, tip, all);
    }
  }

  /* ---------------------------------------------------------------- the menu and the results */
  const dialog = el('dialog', { class: 'arena-menu' });
  page.append(dialog);
  dialog.addEventListener('close', () => {
    // Closed on the way to somewhere else, which looks after itself.
    menuOpen = false;
    if (leaving) { leaving = false; return; }
    hands.keysChanged(); howKind = '';
    if (game.round.over || restart) begin(game.round.id, panel.which === 'auto' || typeof panel.which === 'number' ? panel.which : drives()); else stage.focus({ preventScroll: true });
  });
  function card(title: HTMLElement, body: HTMLElement, ...buttons: HTMLElement[]): void {
    menuOpen = true;
    mount(dialog, title, body, el('div', { class: 'arena-buttons' }, ...buttons));
    if (!dialog.open) dialog.showModal();
    dialog.scrollTop = 0;
    buttons[0]!.focus();
  }
  function openMenu(): void {
    menuOpen = true;
    const button = (text: string, onclick: (e: Event) => void) => el('button', { type: 'button', class: 'btn', text, onclick });
    const back = el('button', { type: 'button', class: 'btn btn-go', text: game.round.over ? 'Play again' : 'Carry on', onclick: () => dialog.close() });
    const start = () => { restart = true; back.textContent = 'Start'; };
    const rows = (of: ReturnType<typeof controlRows>) => el('dl', { class: 'arena-keys' }, ...of.flatMap(([k, v]) => [el('dt', { text: k }), el('dd', { text: v })]));
    const kind = hands.kind();
    const soundButton = button('', () => { mute(!arenaSaved().muted); paintSound(); });
    const paintSound = () => { soundButton.textContent = arenaSaved().muted ? 'Sound: off' : 'Sound: on'; };
    paintSound();
    const volume = el('input', { type: 'range', min: '0', max: '1', step: '0.05', value: String(arenaSaved().volume), 'aria-label': 'Volume' });
    volume.addEventListener('input', () => { const v = Number(volume.value); saveArena({ volume: v }); sound.volume(v); });
    volume.addEventListener('change', () => sound.play('gate'));
    const speedWords = () => `Speed: ${arenaSaved().half ? 'half' : 'full'}`;
    const helpWords = () => `Hold bad throws: ${arenaSaved().help ? 'on' : 'off'}`;
    const { play, picks } = menuBody({ round: round.id, which: panel.which, begin: (id) => begin(id), openFix, robot: start, level: start });
    mount(dialog, el('div', { class: 'arena-menu-top' }, el('h2', { text: 'The arena' }), back),
      lesson ? el('div', { class: 'arena-buttons' }, el('a', { class: 'btn', href: learnHref(lesson.id), text: `Back to lesson ${lesson.n}` }), button(`Run my code from lesson ${lesson.n}`, () => begin('free', 'lesson'))) : null,
      ...play,
      el('details', { class: 'arena-fold', name: 'arena-fold' }, el('summary', {}, el('strong', { text: 'Robots and settings' }), el('span', { text: 'Pick your robot, how well the computer drives, the camera, speed and sound.' })), picks,
      el('div', { class: 'arena-buttons' },
        button(helpWords(), (e) => { saveArena({ help: !arenaSaved().help }); game.careful(arenaSaved().help && typeof panel.which !== 'number' && panel.which !== 'lesson'); (e.currentTarget as HTMLElement).textContent = helpWords(); }),
        button(speedWords(), (e) => { saveArena({ half: !arenaSaved().half }); (e.currentTarget as HTMLElement).textContent = speedWords(); }),
        button(`Camera: ${CAMERA_NAMES[camera]}`, (e) => { turnCamera(); (e.currentTarget as HTMLElement).textContent = `Camera: ${CAMERA_NAMES[camera]}`; }),
        soundButton, el('label', { class: 'arena-volume' }, 'Volume', volume)),
      el('p', { text: 'Hold bad throws keeps a ball in the robot until it can go in. Turn it off when you want to aim by yourself. Half speed gives you more time to think. The Cup is always full speed.' }),
        el('div', { class: 'arena-buttons' }, button('Change keys', openKeys))),
      el('div', { class: 'arena-buttons' },
        button('Show the Java', () => { leaving = !restart; dialog.close(); openCode(true); }),
        el('a', { class: 'btn', href: '#/drive/scored-run', text: 'Watch a scored run' }),
        el('a', { class: 'btn', href: '#/', text: 'Leave the arena' })),
      el('details', { class: 'arena-all' }, el('summary', { text: 'All the controls' }), rows([...controlRows(kind, jobs), ...moreRows(kind, jobs)]),
        el('p', { text: 'Player 2 uses the arrow keys to drive, comma and full stop to turn, and / to launch. A controller works too.' }), el('p', { text: words.pads }), el('p', { text: words.flowers }),
        el('p', {}, el('a', { href: `${import.meta.env.BASE_URL}licenses.txt`, target: '_blank', rel: 'noopener', text: 'Open source code in this site' }))));
    if (!dialog.open) dialog.showModal();
    dialog.scrollTop = 0;
    back.focus({ preventScroll: true });
  }

  function openKeys(): void {
    const does = Object.fromEntries(controlRows('keys', jobs, true).flatMap(([, what, controls]) => (controls ?? []).map((c, i, all) => [c, all.length > 1 ? `${what}: ${['up', 'left', 'down', 'right'][all.length === 2 ? i * 2 + 1 : i]}` : what])));
    card(el('h2', { text: 'Change keys' }), keysTable(does), el('button', { type: 'button', class: 'btn btn-go', text: 'Done', onclick: () => { hands.keysChanged(); howKind = ''; dialog.close(); } }));
  }
  const openCode = (on: boolean, keyboard = hands.kind() === 'keys') => panel.open(on, keyboard);

  /* ---------------------------------------------------------------- switches */
  let camera: CameraName = CAMERAS.find((c) => c === arenaSaved().camera) ?? 'chase';
  function turnCamera(): void {
    if (two()) { tell('Two players share one camera, so both robots stay in the picture.', 2200); return; }
    camera = CAMERAS[(CAMERAS.indexOf(camera) + 1) % CAMERAS.length]!;
    view.camera(camera);
    saveArena({ camera });
    tell(`Camera: ${CAMERA_NAMES[camera]}`, 1200);
  }
  function mute(on: boolean): void { saveArena({ muted: on }); sound.mute(on); if (!menuOpen) tell(on ? 'Sound is off' : 'Sound is on', 1200); }
  const onKey = (e: KeyboardEvent) => {
    sound.wake();
    const at = e.target as HTMLElement;
    if (e.metaKey || e.ctrlKey || e.altKey || dialog.open || at.closest?.('dialog')) return;
    if (look.open && !at.closest?.('.arena-panel, input, button') && ['ArrowLeft', 'ArrowRight', ' '].includes(e.key)) { e.preventDefault(); if (e.key === ' ') look.toggle(); else look.step(e.key === 'ArrowLeft' ? -0.1 : 0.1); return; }
    if (e.key === 'Escape') { e.preventDefault(); if (look.open) look.stop(); else if (panel.isOpen) openCode(false); else openMenu(); return; }
    if (at.closest?.('.arena-panel')) return;
    if (e.key === 'Tab' && !e.shiftKey && !at.matches?.(':focus-visible:is(button, a)')) { e.preventDefault(); openCode(!panel.isOpen); return; }
    if (e.repeat) return;
    if (e.key === 'v' || e.key === 'V') lookBack(false);
    else if (e.key === 'p' || e.key === 'P') lookBack(true);
    else if (look.open) return;
    else if (e.key === 'c' || e.key === 'C') turnCamera();
    else if (e.key === 'm' || e.key === 'M') mute(!arenaSaved().muted);
  };
  const onDown = () => sound.wake();
  addEventListener('keydown', onKey);
  addEventListener('pointerdown', onDown);
  hands.onMenu(() => { if (dialog.open) dialog.close(); else openMenu(); });
  hands.onCamera(turnCamera);
  stage.tabIndex = -1;
  stage.setAttribute('role', 'group');
  stage.setAttribute('aria-label', 'The arena. Drive with the keyboard, a controller or touch.');


  /* ---------------------------------------------------------------- every picture */
  const NAMES: Partial<Record<RoundId, string[]>> = { match: ['', 'Computer'], cup: ['', 'Computer'], full: ['', 'Partner', 'Computer', 'Computer'], versus: ['Player 1', 'Player 2'], together: ['Player 1', 'Player 2', 'Computer', 'Computer'] };
  const TWO_KEYS = [['Player 1', ''], ['W A S D', 'Drive and slide'], ['Q E', 'Turn'], ['Space', 'Hold to launch'], ['Player 2', 'Or a controller'], ['↑ ← ↓ →', 'Drive and slide'], [', .', 'Turn'], ['/', 'Hold to launch']] as const;
  let at3: { make: Make; x: number; z: number; heading: number } | null = null;
  let raf = 0, last = performance.now(), facts = '', switches = '';
  /** Keeps a hint under its robot, where you are looking, and inside the picture. */
  const stuck = new Map<HTMLElement, { x: number; y: number; w: number; h: number; W: number; H: number; at: number }>();
  function stick(row: HTMLElement, n: number, now: number): void {
    const was = stuck.get(row);
    // Reading sizes is slow, so it is done four times a second.
    const size = was && now - was.at < 250 ? was : { w: row.offsetWidth, h: row.offsetHeight, W: main.clientWidth, H: main.clientHeight, at: now };
    const p = view.where(n), low = hands.kind() === 'touch' ? 190 : 16;
    const x = Math.max(size.w / 2 + 8, Math.min(size.W - size.w / 2 - 8, p.x * size.W)), y = Math.max(150, Math.min(size.H - size.h - low, p.y * size.H + 14));
    const e = was && Math.hypot(x - was.x, y - was.y) < 400 ? 0.22 : 1, sx = was ? was.x + (x - was.x) * e : x, sy = was ? was.y + (y - was.y) * e : y;
    stuck.set(row, { ...size, x: sx, y: sy });
    row.style.transform = `translate(${(sx - size.w / 2).toFixed(1)}px, ${sy.toFixed(1)}px)`;
  }
  function frame(at: number): void {
    raf = requestAnimationFrame(frame);
    const ms = Math.max(0, at - last);
    last = at;
    const pad = hands.read();
    const still = menuOpen || panel.editing || look.open;
    const pad2 = two() ? hands2.read() : undefined;
    const half = arenaSaved().half && round.id !== 'cup' && panel.which !== 'lesson';
    slowed ||= half && !still;
    const live = game.advance(still ? 0 : half ? ms / 2 : ms, still ? emptyGamepad() : pad, pad2), old = look.frame(ms);
    const { a, b, k } = old ?? live;
    const { arena } = game, me = arena.me, r = game.round, todo = whatNext(arena);
    const spot = launchSpot(arena);
    const speed = Math.hypot(me.vx, me.vz);
    if (!still && !old && game.ready === 0 && !game.round.over) { counts.metres += speed * Math.min(100, half ? ms / 2 : ms) / 1000; counts.top = Math.max(counts.top, speed); }
    const parking = r.parking, marks = r.marks(arena), helping = r.phase === 'driver' && !marks.gates.length && !marks.ring && !marks.post;
    const loose = helping && todo === 'collect' && !(r.id === 'first' && r.passed !== 2) ? nearest() : null;
    const aiming = helping && (todo === 'side' || todo === 'near' || todo === 'turn' || todo === 'launch') && !(r.id === 'first' && r.passed < 3);
    if (ghost && !r.over) { const n = Math.min(ghost.at.length / 3 - 1, r.clock / GHOST_S), i = Math.max(0, Math.floor(n)) * 3, j = Math.min(ghost.at.length - 3, i + 3), f = n - Math.floor(n), g = ghost.at, turn = Math.atan2(Math.sin((g[j + 2]! - g[i + 2]!) / 1000), Math.cos((g[j + 2]! - g[i + 2]!) / 1000));
      at3 = { make: ghost.make as Make, x: (g[i]! + (g[j]! - g[i]!) * f) / 1000, z: (g[i + 1]! + (g[j + 1]! - g[i + 1]!) * f) / 1000, heading: g[i + 2]! / 1000 + turn * f };
    } else at3 = null;
    if (isDrill(r.id) && r.running && !r.over && r.clock >= (track.length / 3) * GHOST_S && track.length < 3000) track.push(Math.round(me.x * 1000), Math.round(me.z * 1000), Math.round(me.heading * 1000));
    view.show(a, b, k, {
      aim: !old && r.phase === 'driver' && me.held.length && todo !== 'tipping' && !(r.id === 'first' && r.passed < 3) ? arena.aim(me, me.flywheel * LAUNCHER.metresPerTick) : null,
      spot: old ? null : marks.ring ?? (aiming ? { ...spot, on: Math.hypot(me.x - spot.x, me.z - spot.z) < 0.35 } : null),
      gates: old ? [] : marks.gates, post: old || r.id === 'first' ? null : marks.post,
      arrow: old ? null : r.id === 'first' ? marks.post ?? loose : loose,
      toward: old ? null : marks.gates.find((g) => g.state === 'next') ?? marks.ring ?? marks.post ?? loose ?? (aiming ? spot : null),
      ghost: old ? null : at3, two: two(), names: NAMES[r.id] ?? [],
      look: !old && r.phase === 'driver' && (todo === 'launch' || todo === 'tipping') && !marks.gates.length ? (pad.right_trigger > 0.2 ? 1 : 0.6) : 0,
    });
    sound.follow(b.robots[0]!, old ? 0 : speed, still);

    if (r.passed > passed) { passed = r.passed; sound.play('gate'); hands.rumble(0.3, 80); }
    if ((isMatch(r.id) || r.id === 'rush' && r.running) && !r.over && game.ready === 0) {
      const left = Math.ceil(r.left);
      if (left > 5) lastCount = 99;
      if (left <= 5 && left < lastCount && left > 0) { lastCount = left; sound.play('last'); }
    }

    /* Words on the screen, only when they change. */
    const kind = hands.kind(), names = namesFor(kind, jobs);
    const s = arena.score(), p = r.progress(), match = isMatch(r.id) || r.id === 'rush';
    if (r.id === 'auto') s.red = { ...s.red, total: arena.autoNow().red.total };
    const time = match ? clock(Math.ceil(r.left)) : r.id === 'free' || r.id === 'first' ? '' : secs(r.clock);
    const fill = (t: string, n = names) => t.replace('{launch}', n.launch).replace('{drive}', n.drive).replace('{turn}', n.turn).replace('{slow}', n.slow);
    const held = me.holding && pad[jobs.launch as 'right_trigger'] ? words.holds[todo as 'side'] : null;
    const step = r.phase !== 'driver' ? words.phases[r.phase] : r.id === 'first' ? (r.waiting && !r.over ? words.letGo[kind === 'keys' ? 'keys' : 'sticks'] : words.steps[r.passed] ?? '') : held ?? (round.next || (parking ? words.next[marks.ring!.on ? 'parked' : 'park'] : words.next[todo]));
    const text = fill(step), part = r.phase === 'auto' ? 'Auto' : r.phase === 'gap' ? 'Get ready' : p.of ? `${p.done} of ${p.of}` : r.id === 'rush' ? tipsWords(r.passed) : r.id === 'cup' ? CUP_WORDS[cupAt]! : r.id === 'full' ? 'You drive' : '';
    const now = [s.red.total, s.blue.total, time, part, p.done, me.held.length, text, r.id].join('|');
    if (now !== facts) {
      facts = now;
      red.textContent = String(s.red.total);
      blue.textContent = String(s.blue.total);
      middle.textContent = time || round.name;
      under.textContent = part;
      if (next.textContent !== text) { next.textContent = text; holding.classList.toggle('is-held', !!held); }
      pips.forEach((pip, i) => pip.classList.toggle('is-on', i < me.held.length));
      (holding.firstElementChild as HTMLElement).hidden = !!(marks.gates.length || r.id === 'rings' || r.id === 'lights' || panel.which === 'lesson' && loaded!.lesson.scene.robot === 'tank');
      holding.firstElementChild!.setAttribute('aria-label', `${me.held.length} of 4 balls in the robot`);
      view.place.board({ red: s.red.total, blue: s.blue.total, clock: time || '★', title: round.name, note: part || (match ? 'You are red' : 'Tip the HIVE') });
    }
    stick(holding, 0, at);
    const mate = two() ? arena.robots[1]! : null;
    holding2.hidden = !mate;
    if (mate) {
      const say2 = fill(words.next[parking ? 'park' : whatNext(arena, 1)], { ...names, launch: hands2.kind() === 'keys' ? '/' : namesFor(hands2.kind(), jobs).launch });
      if (next2.textContent !== say2) next2.textContent = say2;
      pips2.forEach((pip, i) => pip.classList.toggle('is-on', i < mate.held.length));
      stick(holding2, 1, at);
    }
    const lines = game.telemetry();
    const nowOn = lines.map((l) => `${l.key}: ${l.value}`).join('\n');
    if (nowOn !== switches) {
      readout.hidden = panel.which !== 'lesson' || !lines.length;
      if (!readout.hidden) mount(readout, el('div', { class: 'arena-readout-name', text: 'Driver’s screen' }), ...lines.slice(0, 5).map((l) => el('div', {}, el('dt', { text: l.key }), el('dd', { text: l.value }))));
      else if (switches && lines.length < 6) { const was = switches.split('\n'); const changed = nowOn.split('\n').filter((l) => !was.includes(l)); if (changed.length === 1) tell(changed[0]!, 1300); }
      switches = nowOn;
      panel.telemetry(lines);
    }
    if (kind !== howKind) {
      howKind = kind;
      const rows = two() ? TWO_KEYS : controlRows(kind, jobs);
      mount(how, ...rows.map(([key, what]) => el('div', {}, el('dt', { text: key }), el('dd', { text: what }))));
      page.classList.toggle('is-touch', kind === 'touch');
      howUntil = Infinity; moved = false;
    }
    // The controls stay until you have used them for a few seconds.
    if (!moved && !still && hands.busy()) { moved = true; howUntil = at + 6000; }
    how.classList.toggle('is-off', at > howUntil);
    if (sayUntil && at > sayUntil) { say.classList.remove('is-on'); sayUntil = 0; }
    if (shoutUntil && at > shoutUntil) { shout.classList.remove('is-on'); shoutUntil = 0; }
    paused.hidden = !panel.editing;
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

  if (lesson) begin('free', 'lesson'); else begin(arenaSaved().met ? 'free' : 'first');
  page.addEventListener('nebula:leave', () => {
    gone = true;
    cancelAnimationFrame(raf);
    removeEventListener('keydown', onKey);
    removeEventListener('pointerdown', onDown);
    look.stop(); hands.destroy(); hands2.destroy(); sound.destroy(); panel.destroy(); view.destroy(); game.free();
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
  if (new URLSearchParams(location.search).has('watch')) Object.assign(globalThis, { nebulaArena: { game, begin, look, lookBack, openFix, calm: prefersReducedMotion() } });
  return page;
}
