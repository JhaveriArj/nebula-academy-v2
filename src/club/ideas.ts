import type * as A from '../runtime/java/ast';
import { lex } from '../runtime/java/lexer';
import { parse } from '../runtime/java/parser';

/* What a program is made of, read from the parsed Java and from the lines that ran. Never from the text:
   a name can be any name, a sum can be written any way, and a note or a word on the screen is not code.
   Lessons use these to see whether an idea was used, and to explain a run. Only the robot decides whether a job is done. */

/** What was noticed while the program ran. */
export interface Ran { lines: ReadonlySet<number>; /** How often the question of the if or loop on a line was yes, and no. */ answers: ReadonlyMap<number, { yes: number; no: number }>; waits: readonly number[]; /** The lines whose answer was no because the time was up, in order. */ late: readonly number[] }

type Node = A.Stmt | A.Expr;
const isNode = (v: unknown): v is Node => typeof v === 'object' && v !== null && 't' in v;
const STATEMENTS = new Set(['block', 'localVar', 'expr', 'if', 'while', 'doWhile', 'for', 'forEach', 'return', 'break', 'continue', 'throw', 'empty', 'switch', 'localType']);

/** Every statement and expression below this one, itself included. `own` stays out of the statements inside it. */
function* below(node: unknown, own = false, top = true): Generator<Node> {
  if (Array.isArray(node)) { for (const n of node) yield* below(n, own, false); return; }
  if (typeof node !== 'object' || node === null) return;
  if (isNode(node)) { if (own && !top && STATEMENTS.has(node.t)) return; yield node; }
  for (const v of Object.values(node)) if (typeof v === 'object') yield* below(v, own, false);
}

interface Method { decl: A.MethodDecl; owner: A.TypeDecl; main: boolean }
interface Program { unit: A.CompilationUnit; methods: Method[]; /** Everything a name was ever set to. */ sets: Map<string, A.Expr[]>; numbers: Set<string> }
const NUMBER = new Set(['int', 'long', 'double', 'float', 'short', 'byte', 'Integer', 'Double', 'Long', 'Float']);

function read(source: string): Program | null {
  try {
    const { unit, diagnostics } = parse(source);
    if (diagnostics.some((d) => d.severity === 'error')) return null;
    const methods: Method[] = [], sets = new Map<string, A.Expr[]>(), numbers = new Set<string>();
    const put = (name: string, e: A.Expr | null) => { const list = sets.get(name) ?? []; if (e) list.push(e); sets.set(name, list); };
    const visit = (t: A.TypeDecl, outer: boolean) => {
      const main = outer && t.superclass !== null;
      for (const f of t.fields) { if (NUMBER.has(f.type.name)) numbers.add(f.name); put(f.name, f.init); }
      for (const decl of t.methods) methods.push({ decl, owner: t, main });
      for (const n of t.nested) visit(n, false);
    };
    for (const t of unit.types) visit(t, true);
    for (const n of below(unit)) {
      if (n.t === 'localVar') for (const d of n.decls) { if (NUMBER.has(n.type.name)) numbers.add(d.name); put(d.name, d.init); }
      if (n.t === 'assign') { const name = nameOf(n.target); if (name) put(name, n.op === '=' ? n.value : n); }
      // Handing a number to a method gives it another name.
      if (n.t === 'call') for (const m of methods) if (m.decl.name === n.name && m.decl.params.length === n.args.length) m.decl.params.forEach((p, i) => { if (NUMBER.has(p.type.name)) numbers.add(p.name); put(p.name, n.args[i]!); });
    }
    return { unit, methods, sets, numbers };
  } catch { return null; } // Far too tangled to read. The run itself says so.
}
const nameOf = (e: A.Expr): string | null => (e.t === 'name' || e.t === 'field' ? e.name : e.t === 'cast' ? nameOf(e.operand) : null);

/** Where a number came from: the names, the sums and the methods on the way to it. */
function trace(p: Program, from: A.Expr) {
  const names = new Set<string>(), sums = new Set<A.Expr>(), methods = new Set<string>(), sensors = new Set<string>(), seen = new Set<A.Expr>();
  const go = (e: A.Expr, inSum: boolean): void => {
    if (seen.has(e)) return;
    seen.add(e);
    const name = nameOf(e);
    if (name && (e.t === 'name' || e.t === 'field')) {
      if (p.numbers.has(name)) names.add(name);
      for (const to of p.sets.get(name) ?? []) go(to, false);
      return;
    }
    if (e.t === 'call') {
      const own = p.methods.filter((m) => m.decl.name === e.name && m.decl.params.length === e.args.length && m.decl.returnType?.name !== 'void');
      if (own.length) methods.add(e.name); else sensors.add(e.name);
      for (const m of own) for (const n of below(m.decl.body)) if (n.t === 'return' && n.value) go(n.value, false);
      for (const a of e.args) go(a, false);
      return;
    }
    // time *= 1000 is a sum written short.
    const sum = (e.t === 'binary' && ['+', '-', '*', '/', '%'].includes(e.op)) || (e.t === 'assign' && e.op !== '=');
    if (sum && !inSum && [...below(e)].some((n) => (n.t === 'name' || n.t === 'field') && p.numbers.has(n.name) || n.t === 'call')) sums.add(e);
    for (const v of Object.values(e)) for (const x of Array.isArray(v) ? v : [v]) if (isNode(x)) go(x as A.Expr, inSum || sum);
  };
  go(from, false);
  return { names, sums, methods, sensors };
}

/** The program as a list of plain steps: no notes, no spacing, and 0.50 is 0.5. Where a line is broken makes no difference. */
export function steps(source: string): string[] {
  const out: string[] = [];
  let now = '';
  for (const t of lex(source).tokens) {
    if (t.kind === 'eof') break;
    const text = typeof t.value === 'number' ? String(t.value) : t.kind === 'string' ? JSON.stringify(t.value) : t.text;
    if (text === '{' || text === '}' || text === ';') { if (now.trim()) out.push(now.trim()); now = ''; if (text !== ';') out.push(text); } else now += `${text} `;
  }
  if (now.trim()) out.push(now.trim());
  return out;
}
/** How many steps are new, gone or different, whatever order they are in. A bracket alone does not count. */
export function changedSteps(now: string, before: string): number {
  const old = steps(before).filter((s) => s.length > 1), mine = steps(now).filter((s) => s.length > 1);
  const extra = mine.filter((s) => { const i = old.indexOf(s); if (i >= 0) old.splice(i, 1); return i < 0; });
  return Math.max(extra.length, old.length);
}
export const sameProgram = (a: string, b: string): boolean => steps(a).join('\n') === steps(b).join('\n');

const NOTHING = {
  parses: false, usesIf: false, usesElse: false, usesLoop: false, emptyIf: 0, emptyLoop: 0, endlessLoop: 0, loopSkipped: 0, notStarted: 0, stuckName: '', waitNamed: false, waitSums: 0, waitMethod: '',
  loopNamed: false, loopSums: 0, newRan: '', newWaiting: '', newPart: '', mostInputs: 0, askedPower: 0, sleeps: false, screenCalls: '', reads: '', connects: '', unusedNames: '', changedNames: '',
};

export function ideas(source: string, starter: string, ran: Ran): typeof NOTHING {
  const p = read(source);
  if (!p) return NOTHING;
  const all = [...below(p.unit)], did = (n: Node) => ran.lines.has(n.line);
  const list = (names: Iterable<string>) => [...new Set(names)].join(' ');
  /** What a line itself does, without the lines inside its { }. */
  const ownOf = (s: Node) => [...below(s, true)];
  const doneNodes = all.filter((n) => STATEMENTS.has(n.t) && n.t !== 'block' && did(n)).flatMap(ownOf);
  const calls = doneNodes.filter((n): n is A.CallExpr => n.t === 'call');

  const waits = calls.filter((c) => c.name === 'sleep' && c.args.length > 0).map((c) => trace(p, c.args[0]!));
  const loops = all.filter((n): n is A.WhileStmt | A.DoWhileStmt | A.ForStmt => (n.t === 'while' || n.t === 'doWhile' || n.t === 'for') && n.cond !== null);
  // A loop that asks a clock is a way of waiting too.
  const ranLoops = loops.filter(did).map((l) => ({ loop: l, ...trace(p, l.cond!) }));
  const timed = ranLoops.filter((l) => [...l.sensors].some((s) => /^(getRuntime|seconds|milliseconds|time|nanoTime|currentTimeMillis)$/.test(s)));
  const waiting = [...waits, ...timed];

  const before = read(starter), old = new Set((before?.methods ?? []).map((m) => `${m.owner.name}.${m.decl.name}`));
  const fresh = p.methods.filter((m) => !old.has(`${m.owner.name}.${m.decl.name}`));
  // stop(); on its own is the program's own stop. wheels.stop(); is the one a part knows.
  const within = new Map<A.TypeDecl, Set<Node>>();
  const inside = (m: Method, c: Node) => { let own = within.get(m.owner); if (!own) within.set(m.owner, own = new Set(below([m.owner.methods, m.owner.constructors]))); return own.has(c); };
  const called = (m: Method) => calls.some((c) => c.name === m.decl.name && c.args.length === m.decl.params.length && (m.main || c.target !== null || inside(m, c)));
  const stuck = ranLoops.find(({ loop }) => {
    const cond = [...below(loop.cond)], names = cond.filter((n): n is A.NameExpr => n.t === 'name' && p.numbers.has(n.name)).map((n) => n.name);
    if (!names.length || cond.some((n) => n.t === 'call' && n.name !== 'opModeIsActive' && n.name !== 'isStopRequested') || (ran.answers.get(loop.line)?.yes ?? 0) < 50) return false;
    const inside = [...below(loop)];
    return !inside.some((n) => (n.t === 'assign' && names.includes(nameOf(n.target) ?? '')) || ((n.t === 'postfix' || n.t === 'prefix') && names.includes(nameOf(n.operand) ?? '')) || (n.t === 'call' && p.methods.some((m) => m.decl.name === n.name)));
  });
  /* A loop that used up all the time while there was more to do below it. The later loop is asked one time after that,
     and its answer is no, so without this it would get the blame. */
  const last = ran.late.map((line) => loops.find((l) => l.line === line)).find(Boolean), endless = last && ran.answers.get(last.line)!.yes > 0 ? last : undefined, home = endless && p.methods.map((m) => [...below(m.decl.body)]).find((b) => b.includes(endless));
  const ownNodes = new Set(endless ? below(endless) : []);
  const runs = (n: Node) => (n.t === 'while' || n.t === 'doWhile' || n.t === 'for') || (n.t === 'call' && n.name === 'setPower' && !(n.args[0]?.t === 'literal' && Number(n.args[0].value) === 0));
  const moreToDo = !!home && home.slice(home.indexOf(endless!)).some((n) => !ownNodes.has(n) && runs(n));
  const first = (q: Program | null, name: string) => { const e = q?.sets.get(name)?.[0]; return e?.t === 'literal' ? String(e.value) : e?.t === 'unary' && e.operand.t === 'literal' ? `${e.op}${e.operand.value}` : null; };
  const used = new Set(all.filter((n): n is A.NameExpr | A.FieldAccess => n.t === 'name' || n.t === 'field').map((n) => n.name));

  return {
    parses: true,
    usesIf: all.some((n) => n.t === 'if' || n.t === 'ternary' || n.t === 'switch'),
    usesElse: all.some((n) => (n.t === 'if' && n.otherwise !== null) || n.t === 'ternary'),
    usesLoop: loops.length > 0,
    /** The line of an if or a loop that a ; ended before it did anything. */
    emptyIf: all.find((n) => n.t === 'if' && n.then.t === 'empty')?.line ?? 0,
    emptyLoop: loops.find((l) => l.body.t === 'empty' && did(l))?.line ?? 0,
    /** A loop that never ended, so the robot never got to the work below it. */
    endlessLoop: moreToDo ? endless!.line : 0,
    /** A loop whose question was no the first time, so nothing in it ran. */
    loopSkipped: loops.find((l) => l.t !== 'doWhile' && did(l) && ran.answers.get(l.line)?.yes === 0)?.line ?? 0,
    /** The line of a loop that asked opModeIsActive() in a program with no waitForStart(). */
    notStarted: all.some((n) => n.t === 'call' && n.name === 'waitForStart') ? 0 : loops.find((l) => l.t !== 'doWhile' && did(l) && ran.answers.get(l.line)?.yes === 0 && [...below(l.cond!)].some((n) => n.t === 'call' && n.name === 'opModeIsActive'))?.line ?? 0,
    /** A name that a loop kept asking about while nothing gave it a new number. */
    stuckName: stuck ? [...below(stuck.loop.cond)].flatMap((n) => (n.t === 'name' && p.numbers.has(n.name) ? [n.name] : []))[0]! : '',
    waitNamed: waiting.some((w) => w.names.size > 0),
    waitSums: new Set(waiting.flatMap((w) => [...w.sums])).size,
    waitMethod: list(waiting.flatMap((w) => [...w.methods])),
    loopNamed: ranLoops.some((l) => l.names.size > 0),
    loopSums: new Set(ranLoops.flatMap((l) => [...l.sums])).size,
    /** Methods the learner wrote: the ones that ran, the ones nothing called, and the ones in a part's own class that ran. */
    newRan: list(fresh.filter(called).map((m) => m.decl.name)),
    newWaiting: list(fresh.filter((m) => !called(m)).map((m) => m.decl.name)),
    newPart: list(fresh.filter((m) => !m.main && called(m)).map((m) => m.decl.name)),
    mostInputs: Math.max(0, ...p.methods.filter(called).map((m) => m.decl.params.length)),
    /** The biggest number typed as a power. A motor takes 1 at the most, so 50 looks the same as 1 on the field. */
    askedPower: Math.max(0, ...calls.filter((c) => c.name === 'setPower').map((c) => { const e = c.args[0], n = e?.t === 'unary' ? e.operand : e; return n?.t === 'literal' ? Math.abs(Number(n.value)) || 0 : 0; })),
    sleeps: calls.some((c) => c.name === 'sleep'),
    /** What it did with the driver's screen: addData, addLine, update. */
    screenCalls: list(calls.filter((c) => c.target && nameOf(c.target) === 'telemetry').map((c) => c.name)),
    /** The sticks and buttons it reads, and the parts it asks the robot for. */
    reads: list(all.flatMap((n) => (n.t === 'field' && nameOf(n.target) === 'gamepad1' ? [n.name] : []))),
    connects: all.flatMap((n) => (n.t === 'call' && n.name === 'get' && n.target && (nameOf(n.target) === 'hardwareMap' || (n.target.t === 'field' && nameOf(n.target.target) === 'hardwareMap')) && n.args.at(-1)?.t === 'literal' ? [String((n.args.at(-1) as A.Literal).value)] : [])).join(' '),
    unusedNames: list([...p.numbers].filter((n) => !used.has(n))),
    /** Names whose first number is not the one they came with. */
    changedNames: list([...p.numbers].filter((n) => { const a = first(before, n), b = first(p, n); return a !== null && b !== null && a !== b; })),
  };
}
