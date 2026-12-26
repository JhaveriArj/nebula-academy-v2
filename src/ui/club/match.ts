import match from '../../../content/season/practice-match/match.json';
import source from '../../../content/season/practice-match/PracticeAuto.java?raw';
import season from '../../../content/season/biobuzz.json';
import shared from '../../../content/arena/shared-lines.json';
import { play } from '../../club/client';
import type { ClubRun, Scene } from '../../club/types';
import { el, mount } from '../dom';
import { createBench } from './bench';

/* A scored run on the BIOBUZZ field: a real program, run by the same engine as the lessons. */

export function matchPage(): HTMLElement {
  const scene = match.scene as Scene;
  const status = el('p', { class: 'visually-hidden', role: 'status' });
  const result = el('div', { 'aria-live': 'polite' });
  let run: ClubRun | null = null;

  const bench = createBench({ scene, books: [match.lines, shared], label: 'Java code for the practice auto', foldAbove: 'public void runOpMode', onRun: () => void start() });
  bench.code.setCode(source, false);

  const go = el('button', { type: 'button', class: 'btn btn-go', text: 'Run the auto', onclick: () => void start() });
  const slow = el('button', { type: 'button', class: 'btn', text: 'Slow motion', disabled: true, onclick: () => { page.dataset.show = 'field'; paintTabs(); bench.slow(); } });

  async function start(): Promise<void> {
    mount(result);
    try {
      run ??= await play(source, scene);
    } catch {
      mount(result, el('p', { class: 'says', text: 'The robot did not start. Press Run the auto to try again.' }));
      return;
    }
    bench.load(run);
    if (matchMedia('(max-width: 899px)').matches) requestAnimationFrame(() => bench.viewPanel.scrollIntoView({ block: 'center' }));
    slow.disabled = false;
    page.dataset.show = 'field';
    paintTabs();
    bench.play(() => {
      const s = run!.frames.at(-1)!.game!.score;
      mount(result, el('p', { class: 'says says-yes' }, el('strong', { text: `${s.total} points. ` }), `LEAVE ${s.leave}, HIVE TIP ${s.tipPoints}, PARK ${s.park}.`));
      status.textContent = `The run scored ${s.total} points.`;
    });
  }

  const tabs = (['code', 'field'] as const).map((name) => el('button', { type: 'button', class: 'tab', text: name === 'code' ? 'Code' : 'Field', onclick: () => { page.dataset.show = name; paintTabs(); } }));
  const paintTabs = () => tabs.forEach((t, i) => t.setAttribute('aria-pressed', String((i === 0) === (page.dataset.show === 'code'))));

  const page = el('div', { class: 'lesson match', 'data-show': 'field' },
    el('div', { class: 'lesson-top' }, el('h1', { class: 'lesson-title', text: match.title }), el('a', { class: 'btn', href: '#/drive', text: 'Drive it yourself' })),
    el('div', { class: 'lesson-body' },
      el('div', { class: 'work' },
        el('section', { class: 'task', 'aria-label': 'About this run' },
          el('p', { text: match.ask }), result,
          el('ol', { class: 'parts' }, ...match.parts.map((p) => el('li', {}, el('code', { text: `${p.method}()` }), el('span', { text: p.says })))),
          el('details', {}, el('summary', { text: 'How this differs from a real match' }), el('ul', { class: 'differs' }, ...match.differs.map((d) => el('li', { text: d }))),
            el('p', { class: 'quiet' }, `Points and field sizes come from the ${season.name} game manual, checked on ${new Date(`${season.checkedOn}T12:00:00`).toLocaleDateString('en-US', { dateStyle: 'long' })}. `, el('a', { href: season.source, rel: 'noopener noreferrer', text: 'Open the manual' })))),
        el('div', { class: 'tabs', role: 'group', 'aria-label': 'Show' }, ...tabs),
        bench.codePanel,
        el('div', { class: 'runbar' }, go, slow)),
      bench.viewPanel),
    status);
  paintTabs();
  page.addEventListener('nebula:leave', () => bench.destroy());
  return page;
}
