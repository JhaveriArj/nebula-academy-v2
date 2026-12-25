import { arenaKeys, type Control } from '../../progress/arenaStore';
import type { HandKind } from './hands';
import { CONTROL_NAMES, keyName, type Jobs } from './reads';

/* The words for the controls, for whatever the player holds and whatever the running program reads. */

type Row = [key: string, what: string, controls?: Control[]];
const PADS = {
  xbox: { left: 'Left stick', right: 'Right stick', right_trigger: 'RT', left_trigger: 'LT', right_bumper: 'RB', left_bumper: 'LB', a: 'A', b: 'B', x: 'X', y: 'Y', view: 'View', menu: 'Menu' },
  playstation: { left: 'Left stick', right: 'Right stick', right_trigger: 'R2', left_trigger: 'L2', right_bumper: 'R1', left_bumper: 'L1', a: 'Cross', b: 'Circle', x: 'Square', y: 'Triangle', view: 'Create', menu: 'Options' },
  logitech: { left: 'Left stick', right: 'Right stick', right_trigger: 'RT', left_trigger: 'LT', right_bumper: 'RB', left_bumper: 'LB', a: 'A', b: 'B', x: 'X', y: 'Y', view: 'Back', menu: 'Start' },
} as const;
const LEFT: Control[] = ['left_up', 'left_left', 'left_down', 'left_right'];
const TURN: Control[] = ['right_left', 'right_right'];

/** The first program reads the right trigger. The ones to fix, and most of the lessons', read other buttons. */
const ours = (j: Jobs) => j.launch === 'right_trigger' && j.slow === 'left_trigger' && j.sticks.left && j.sticks.right;

export interface Names { launch: string; slow: string; /** How to begin a sentence about driving forward or turning. */ drive: string; turn: string }
export function namesFor(kind: HandKind, jobs: Jobs): Names {
  if (kind === 'touch') return { launch: 'Launch', slow: 'Slow', drive: 'Push the left circle up', turn: 'Push the right circle sideways' };
  const k = (c: Control) => keyName(arenaKeys()[c][0]!);
  if (kind === 'keys') return { drive: `Hold ${k('left_up')}`, turn: `Hold ${k('right_right')}`, launch: keyName(arenaKeys().right_trigger[0]!), slow: keyName(arenaKeys().left_trigger[0]!) };
  return { drive: 'Push the left stick up', turn: 'Push the right stick sideways', launch: PADS[kind][jobs.launch as 'a'], slow: PADS[kind][jobs.slow as 'a'] };
}

/** The four things everybody needs, first. */
export function controlRows(kind: HandKind, jobs: Jobs, all = false): Row[] {
  const keys = arenaKeys(), own = !ours(jobs), k = (c: Control) => keys[c].map(keyName)[0]!;
  const name = namesFor(kind, jobs);
  const drive = !jobs.sticks.right ? 'Drive and turn' : own ? 'Left stick' : 'Drive and slide', turn = own ? 'Right stick' : 'Turn';
  const launch = own ? `Hold ${CONTROL_NAMES[jobs.launch]}` : 'Hold to aim and launch', slow = own ? `Hold ${CONTROL_NAMES[jobs.slow]}` : 'Slow';
  const rows: Row[] = kind === 'keys'
    ? [[LEFT.map(k).join(' '), drive, LEFT], [TURN.map(k).join(' '), !jobs.sticks.right ? 'Turn' : turn, TURN], [name.launch, launch, ['right_trigger']], [name.slow, slow, ['left_trigger']]]
    : kind === 'touch' ? [['Left circle', drive], ['Right circle', turn], ['Launch', launch], ['Slow', slow]]
    : [[PADS[kind].left, drive], ...(jobs.sticks.right ? [[PADS[kind].right, turn] as Row] : []), [name.launch, launch], [name.slow, slow]];
  if (own && kind !== 'touch') for (const b of jobs.more.slice(0, 4)) rows.push([kind === 'keys' ? k(b) : PADS[kind][b as 'a'] ?? CONTROL_NAMES[b], CONTROL_NAMES[b], [b]]);
  return all && !own ? [...rows, ...moreRows(kind, jobs)] : rows;
}

export function moreRows(kind: HandKind, jobs: Jobs): Row[] {
  if (kind === 'touch') return [];
  const keys = arenaKeys(), b = (c: 'x' | 'y' | 'left_bumper' | 'right_bumper') => (kind === 'keys' ? keyName(keys[c][0]!) : PADS[kind][c]);
  const code: Row[] = ours(jobs) ? [[b('y'), 'Robot drive or field drive', ['y']], [b('x'), 'Aim help on or off', ['x']], [b('right_bumper'), 'Pick-up on or off', ['right_bumper']], [b('left_bumper'), 'Spit out a ball', ['left_bumper']]] : [];
  return [...code, ...(kind === 'keys' ? [['C', 'Change camera'], ['M', 'Sound on or off'], ['V', 'Why did it do that?'], ['P', 'Replay'], ['Tab', 'Show the Java'], ['Esc', 'Menu']] as Row[] : [[PADS[kind].view, 'Change camera'], [PADS[kind].menu, 'Menu']] as Row[])];
}
