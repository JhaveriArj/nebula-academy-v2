/* Finds the number under a click, so that a tap picks up all of it. Without this, clicking in 1000 and
   typing 5000 gives 10500000. */

const TOKENS = /"(?:\\.|[^"\\])*"?|\/\/.*|[A-Za-z_]\w*|(?:\d[\d_]*(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?[fFdDlL]?/g;

/** Where the number that touches this column starts and ends, or null. A minus that belongs to the
    number comes with it, as in setPower(-0.5). In 5 - 3 the minus is a sum, so it stays out. */
export function numberAt(line: string, column: number): { from: number; to: number } | null {
  for (const m of line.matchAll(TOKENS)) {
    if (!/^[.\d]/.test(m[0])) continue;
    const to = m.index + m[0].length, before = line.slice(0, m.index);
    const from = /(?:^|[(,=<>+*/%&|?:[{]|\breturn)\s*-$/.test(before) ? m.index - 1 : m.index;
    if (column >= from && column <= to) return { from, to };
  }
  return null;
}
