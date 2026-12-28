import './arena.css';
import { lessonFor, loadLearn } from '../../learn/course';
import type { FriendlyError } from '../../runtime/errorTranslator';
import { el, mount } from '../dom';
import { hasGpu } from '../three/capable';
import { controlRows, moreRows } from './controls';
import type { Ctx, Playing, Section } from './ctx';
import { button } from './parts';
import { garage } from './screens/garage';
import { hub } from './screens/hub';
import { createLab } from './screens/lab';
import { invited } from './screens/duel';
import { play } from './screens/play';
import { practice, recordedScreen } from './screens/practice';
import { settingsBody } from './screens/settings';
import { createStage, type Plan, type Stage } from './stage';

/* The arena, full screen. One field stays open behind every section, so going from one to another is quick.
   Play, Practice, the Garage and the Code Lab each have an address, and Back works between them. */

const SECTIONS: readonly Section[] = ['play', 'showdown', 'practice', 'garage', 'lab'];
const TITLES: Record<Section, string> = { hub: 'Arena', play: 'Play', showdown: 'Showdown', practice: 'Practice', garage: 'Garage', lab: 'Code Lab' };
const sectionOf = (param: string | null): Section => (param === null ? 'hub' : param.startsWith('join-') ? 'play' : SECTIONS.find((s) => s === param) ?? 'lab');

/** A match nobody plays, behind the menus. */
const SHOW: Plan = { mode: 'show', id: 'show', picks: { make: 'round', make2: 'quick', level: 'hard' }, drive: '', help: false, slide: true };
/** The code in a link that a friend sent. */
const inviteIn = (param: string | null): string | null => (param?.startsWith('join-') ? param.slice(5) : null);

/** `param` is a section, or a lesson whose finished program opens in the Code Lab. */
export async function arenaPage(param: string | null = null): Promise<HTMLElement> {
  const page = el('div', { class: 'arena' });
  if (!hasGpu()) {
    mount(page, el('div', { class: 'arena-sorry' }, el('h1', { text: 'This browser cannot draw the arena' }), el('p', { text: 'The arena needs a graphics chip that this browser cannot reach. The lessons work here, and so does the scored run.' }), el('div', { class: 'row' }, el('a', { class: 'btn btn-go', href: '#/learn', text: 'Go to the lessons' }), el('a', { class: 'btn', href: '#/drive/scored-run', text: 'Watch a scored run' }))));
    return page;
  }
  const loading = el('div', { class: 'arena-loading', role: 'status' }, el('p', { text: 'Opening the arena' }), el('span')), sheet = el('section', { class: 'sheet', tabindex: '-1' }), dialog = el('dialog', { class: 'arena-card' });
  mount(page, loading);
  let now: Section = 'hub', playing: Playing | null = null, leaving: (() => void)[] = [], gone = false, hidden: Element | null = null, tapeOver: (() => void) | null = null;
  let stage: Stage, begun = false;
  const lab = () => (theLab ??= createLab(ctx));
  let theLab: ReturnType<typeof createLab> | null = null;

  const clean = () => { const all = leaving; leaving = []; for (const f of all) f(); };
  const ctx: Ctx = {
    get stage() { return stage; }, recorded: null, open: null, online: null,
    go(to) { const hash = to === 'hub' ? '#/drive' : `#/drive/${to}`; if (location.hash !== hash) history.pushState(null, '', hash); enter(to); },
    sheet(size, name, ...nodes) {
      clean(); playing = null;
      sheet.className = `sheet is-${size}`; sheet.setAttribute('aria-label', name); sheet.hidden = false; page.classList.add('has-sheet');
      mount(sheet, ...nodes.filter((n): n is Node => !!n));
      sheet.scrollTop = 0;
      stage.room('');
      if (!sheet.contains(document.activeElement)) sheet.focus({ preventScroll: true });
      return sheet;
    },
    play(p) {
      clean(); playing = p; tapeOver = null; hideSheet();
      const wrong = stage.begin(p.plan);
      if (wrong) stage.hud.say(`That preset has a problem, so your robot stays still. ${wrong}`, 7000, 'bad');
    },
    watch(moments, pace = 1) { hidden = sheet; sheet.hidden = true; page.classList.remove('has-sheet'); if (!stage.replay(moments, true, pace)) back(); },
    tape(t, done) { clean(); hideSheet(); playing = null; tapeOver = done; stage.watch(t); },
    ask(title, body, ...buttons) { card(title, [typeof body === 'string' ? el('p', { text: body }) : body], ...buttons); },
    settings() { card('Settings', [settingsBody(stage)], { text: 'Done', main: true }); },
    backdrop() { if (!begun || stage.plan.mode !== 'show') stage.begin({ ...SHOW }); begun = true; },
    clear() { clean(); playing = null; hideSheet(); },
    leave(f) { leaving.push(f); },
  };
  function hideSheet(): void { sheet.hidden = true; sheet.replaceChildren(); page.classList.remove('has-sheet'); stage.room(''); }
  function back(): void { if (hidden) { sheet.hidden = false; page.classList.add('has-sheet'); hidden = null; sheet.focus({ preventScroll: true }); } }

  function card(title: string, body: Node[], ...buttons: { text: string; go?: () => void; main?: boolean }[]): void {
    mount(dialog, el('h2', { text: title }), ...body, el('div', { class: 'row' }, ...buttons.map((b) => button(b.text, () => { dialog.close(); b.go?.(); }, !!b.main))));
    if (!dialog.open) dialog.showModal();
    dialog.scrollTop = 0;
    dialog.querySelector<HTMLElement>('.btn-go')?.focus({ preventScroll: true });
  }
  dialog.addEventListener('close', () => { if (stage.paused && !gone) stage.paused = false; });

  function pause(): void {
    if (dialog.open) return;
    if (now === 'lab' || now === 'showdown') return;
    if (playing?.plan.net) {
      const p = playing;
      card('The match goes on', [el('p', { text: 'An online match cannot be paused, because your friend is still playing.' }), el('div', { class: 'row' }, button('Settings', () => card('Settings', [settingsBody(stage)], { text: 'Back to the match', main: true })))], { text: 'Carry on', main: true }, { text: p.quit.text, go: p.quit.go });
      return;
    }
    stage.paused = true;
    const p = playing, hands = stage.hands, kind = hands.kind(), rows = [...controlRows(kind, hands.now, false, true), ...moreRows(kind, hands.now)].filter(([k], i, all) => all.findIndex(([o]) => o === k) === i), tip = stage.game.tip;
    const slow = p?.plan.mode === 'practice' ? button(stage.pace < 1 ? 'Full speed' : 'Half speed', () => { stage.pace = stage.pace < 1 ? 1 : 0.5; dialog.close(); }) : null;
    card('Paused', [...(p?.more?.() ?? []), el('div', { class: 'row' }, ...(p?.again ? [button('Start again', () => { dialog.close(); p.again!(); })] : []), slow ?? '', tip.length > 25 ? button('Watch the last TIP', () => { dialog.close(); stage.paused = false; stage.replay(tip, true, 0.5); }) : '', button('Settings', () => { card('Settings', [settingsBody(stage)], { text: 'Back to the match', main: true }); })),
      el('details', { class: 'arena-moments', open: true }, el('summary', { text: 'Controls' }), el('dl', { class: 'keys' }, ...rows.map(([k, what]) => el('div', {}, el('dt', { text: k }), el('dd', { text: what })))))],
      { text: 'Carry on', main: true }, { text: p ? p.quit.text : 'Leave', go: () => { stage.pace = 1; if (p) p.quit.go(); else { const f = tapeOver; tapeOver = null; if (f) enter('play'); else ctx.go('hub'); } } });
  }

  try {
    stage = await createStage({
      over() { if (tapeOver) { const f = tapeOver; tapeOver = null; f(); return; } if (now === 'lab') { lab().over(); return; } playing?.over(); },
      pause, recorded: (lines) => recordedScreen(ctx, lines),
      broke(e: FriendlyError | null) { if (now === 'lab') { lab().broke(e); return; } if (e) stage.hud.say(`Your preset stopped. ${e.headline} Open it in the Code Lab to fix it.`, 7000, 'bad'); },
      editing: () => now === 'lab' && lab().editing,
      line: (n) => lab().lineOf(n), showLine: (n) => lab().point(n),
      replayed() { back(); if (now === 'lab') lab().shown(); },
      frame() { if (now === 'lab') theLab?.frame(); },
    });
  } catch (e) { page.dispatchEvent(new CustomEvent('nebula:leave')); throw e; }
  mount(page, stage.element, sheet, dialog, loading, el('p', { class: 'arena-turn', text: 'Turn your phone sideways to drive.' }));

  function enter(to: Section, lesson: Awaited<ReturnType<typeof loadLearn>> | null = null, invite: string | null = null): void {
    ctx.online?.(); ctx.online = null;
    if (dialog.open) dialog.close();
    if (stage.replaying) stage.stopReplay();
    if (now === 'lab' && to !== 'lab') theLab?.close();
    hidden = null; tapeOver = null;
    stage.paused = false; stage.stepping = false; stage.pace = 1;
    now = to;
    page.dataset.section = to;
    document.title = `${TITLES[to]} · Nebula Academy`;
    if (to === 'hub') hub(ctx); else if (to === 'showdown') openShowdown(); else if (to === 'play') { if (invite) invited(ctx, invite); else play(ctx); } else if (to === 'practice') practice(ctx); else if (to === 'garage') garage(ctx); else lab().open(lesson);
  }
  /** Showdown is loaded when somebody opens it. */
  function openShowdown(): void {
    clean(); playing = null; hideSheet(); stage.begin({ ...SHOW });
    void import('./showdown').then((m) => { if (!gone && now === 'showdown') m.showdown(ctx); }).catch(() => ctx.ask('Showdown did not load', 'Check your connection and try again.', { text: 'OK', go: () => ctx.go('hub'), main: true }));
  }
  const lessonOf = async (p: string | null) => (p && lessonFor(p) ? loadLearn(p) : null);
  page.addEventListener('nebula:route', (e) => {
    const to = (e as CustomEvent<string | null>).detail;
    e.preventDefault();
    void lessonOf(to).then((l) => { if (!gone) enter(sectionOf(to), l, inviteIn(to)); });
  });
  page.addEventListener('nebula:leave', () => { if (gone) return; gone = true; ctx.online?.(); clean(); theLab?.destroy(); stage.destroy(); });
  const lesson = await lessonOf(param);
  requestAnimationFrame(() => { if (gone) return; enter(sectionOf(param), lesson, inviteIn(param)); void stage.ready().then(() => { loading.remove(); page.classList.add('is-ready'); }); });
  if (new URLSearchParams(location.search).has('watch')) Object.assign(globalThis, { nebulaArena: { stage, ctx, get game() { return stage.game; }, get arena() { return stage.game.arena; } } });
  return page;
}
