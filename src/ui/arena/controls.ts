import { arenaKeys, LEFT_KEYS, RIGHT_KEYS, tankKeys, type Control } from '../../progress/arenaStore';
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

export interface Names { launch: string; slow: string; arm: string; let: string; send: string; /** How to begin a sentence about driving forward or turning. */ drive: string; turn: string }
export function namesFor(kind: HandKind, jobs: Jobs): Names {
  if (kind === 'touch') return { launch: 'Launch', slow: 'Slow', arm: 'Lift', let: 'Let go', send: 'Send NECTAR', drive: 'Push the left circle up', turn: 'Push the right circle sideways' };
  const k = (c: Control) => keyName(arenaKeys()[c][0]!);
  if (kind === 'keys') return { drive: `Hold ${k('left_up')}`, turn: `Hold ${k('right_right')}`, launch: keyName(arenaKeys().right_trigger[0]!), slow: keyName(arenaKeys().left_trigger[0]!), arm: k('a'), let: k('b'), send: 'N' };
  return { drive: 'Push the left stick up', turn: 'Push the right stick sideways', launch: PADS[kind][jobs.launch as 'a'], slow: PADS[kind][jobs.slow as 'a'], arm: PADS[kind].a, let: PADS[kind].b, send: 'D-pad up' };
}

/** For one of two people at this computer: three rows, small enough for half a screen. */
export function halfRows(person: 0 | 1, kind: HandKind): [key: string, what: string][] {
  if (kind !== 'keys' && kind !== 'touch') return [[PADS[kind].left, 'Drive'], [PADS[kind].right, 'Turn'], [PADS[kind].right_trigger, 'Hold to launch']];
  const keys = person ? RIGHT_KEYS : LEFT_KEYS, k = (all: readonly Control[]) => all.map((c) => keyName(keys[c][0]!)).join(' ');
  return [[k(LEFT), 'Drive'], [k(TURN), 'Turn'], [k(['right_trigger']), 'Hold to launch']];
}

/** The four things everybody needs, first. */
export function controlRows(kind: HandKind, jobs: Jobs, all = false, arm = false): Row[] {
  const keys = arenaKeys(), own = !ours(jobs), k = (c: Control) => keys[c].map(keyName)[0]!;
  const name = namesFor(kind, jobs);
  if (jobs.lesson) {
    const { sticks, tank, uses } = jobs, t = tankKeys(), show = (...c: Control[]) => c.map((x) => keyName((tank ? t : keys)[x][0]!)).join(' ');
    const at = kind === 'keys' ? null : kind === 'touch' ? ['Left circle', 'Right circle'] : [PADS[kind].left, PADS[kind].right];
    return [
      ...(sticks.left ? [[at?.[0] ?? (tank ? show('left_up', 'left_down') : show(...LEFT)), tank ? 'Left wheels' : 'Left stick']] as Row[] : []),
      ...(sticks.right ? [[at?.[1] ?? (tank ? show('right_up', 'right_down') : show(...TURN)), tank ? 'Right wheels' : 'Right stick']] as Row[] : []),
      ...(uses.launch ? [[name.launch, 'Hold to launch']] as Row[] : []), ...(uses.slow ? [[name.slow, CONTROL_NAMES[jobs.slow]]] as Row[] : []),
      ...jobs.more.slice(0, 4).map((b) => [kind === 'keys' ? k(b) : kind === 'touch' ? CONTROL_NAMES[b] : PADS[kind][b as 'a'] ?? CONTROL_NAMES[b], b === 'right_bumper' ? 'Pick up' : CONTROL_NAMES[b]] as Row)];
  }
  const drive = !jobs.sticks.right ? 'Drive and turn' : own ? 'Left stick' : 'Drive and slide', turn = own ? 'Right stick' : 'Turn';
  const launch = own ? `Hold ${CONTROL_NAMES[jobs.launch]}` : 'Hold to aim and launch', slow = own ? `Hold ${CONTROL_NAMES[jobs.slow]}` : 'Slow';
  const rows: Row[] = kind === 'keys'
    ? [[LEFT.map(k).join(' '), drive, LEFT], [TURN.map(k).join(' '), !jobs.sticks.right ? 'Turn' : turn, TURN], [name.launch, launch, ['right_trigger']], [name.slow, slow, ['left_trigger']]]
    : kind === 'touch' ? [['Left circle', drive], ['Right circle', turn], ['Launch', launch], ['Slow', slow]]
    : [[PADS[kind].left, drive], ...(jobs.sticks.right ? [[PADS[kind].right, turn] as Row] : []), [name.launch, launch], [name.slow, slow]];
  if (!own && arm && jobs.more.includes('a')) rows.push([name.arm, 'Hold to lift the arm', ['a']], [name.let, 'Let go of the ball', ['b']], [name.send, 'Send in a NECTAR']);
  if (own && kind !== 'touch') for (const b of jobs.more.slice(0, 4)) rows.push([kind === 'keys' ? k(b) : PADS[kind][b as 'a'] ?? CONTROL_NAMES[b], CONTROL_NAMES[b], [b]]);
  return all && !own ? [...rows, ...moreRows(kind, jobs)] : rows;
}

export function moreRows(kind: HandKind, jobs: Jobs): Row[] {
  if (kind === 'touch') return [];
  const keys = arenaKeys(), b = (c: 'a' | 'b' | 'x' | 'y' | 'left_bumper' | 'right_bumper') => (kind === 'keys' ? keyName(keys[c][0]!) : PADS[kind][c]);
  const code: Row[] = ours(jobs) ? [[b('a'), 'Hold to lift the arm', ['a']], [b('b'), 'Let go of the ball', ['b']], [b('y'), 'Robot drive or field drive', ['y']], [b('x'), 'Aim help on or off', ['x']], [b('right_bumper'), 'Pick-up on or off', ['right_bumper']], [b('left_bumper'), 'Spit out a ball', ['left_bumper']]] : [];
  return [...code, ...(kind === 'keys' ? [['N', 'Send in a NECTAR'], ['C', 'Change camera'], ['H', 'Hide or show the controls'], ['M', 'Sound on or off'], ['Esc', 'Pause']] as Row[] : [['D-pad up', 'Send in a NECTAR'], [PADS[kind].view, 'Change camera'], [PADS[kind].menu, 'Pause']] as Row[])];
}
