import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import shared from '../content/learn/lines.json';
import { canRead, explainIn } from '../src/club/lines';
import { numberAt } from '../src/club/numbers';

const at = (marked: string) => { const column = marked.indexOf('|'), line = marked.replace('|', ''), n = numberAt(line, column); return n && line.slice(n.from, n.to); };

describe('the number under a click', () => {
  it.each([
    ['sleep(10|00);', '1000'], ['sleep(|1000);', '1000'], ['sleep(1000|);', '1000'], ['x.setPower(0|.5);', '0.5'], ['x.setPower(-0.|5);', '-0.5'], ['x.setPower(|-0.5);', '-0.5'],
    ['int a = b - |5;', '5'], ['int a = 5 - 3|;', '3'], ['return -|1;', '-1'], ['a = 1|e-3;', '1e-3'], ['f(1, -2|0);', '-20'], ['x < 1_0|00', '1_000'],
  ])('%s picks %s', (line, number) => expect(at(line)).toBe(number));
  it.each(['mo|tor2.stop();', 'motor2|.stop();', '// wait 20|00', '"step 1|"', 'sle|ep(1000);', 'sleep(1000);|'])('%s picks nothing', (line) => expect(at(line)).toBeNull());
  it('finds every number in every lesson from every place inside it', () => {
    const root = new URL('../content/learn/', import.meta.url);
    let seen = 0;
    for (const dir of readdirSync(root).filter((d) => /^\d/.test(d))) for (const file of readdirSync(new URL(`${dir}/`, root)).filter((f) => f.endsWith('.java')))
      for (const line of readFileSync(new URL(`${dir}/${file}`, root), 'utf8').split('\n')) {
        const code = line.replace(/\/\/.*/, '').replace(/"[^"]*"/g, (s) => ' '.repeat(s.length));
        for (const m of code.matchAll(/(?<![\w.])-?\d[\d.]*/g)) {
          const from = m.index + (/[\w)] -$/.test(code.slice(0, m.index + 1)) ? 1 : 0), to = m.index + m[0].length;
          for (let c = from; c <= to; c++) expect(numberAt(line, c), `${dir}/${file}: ${line}`).toEqual({ from, to });
          seen++;
        }
      }
    expect(seen).toBeGreaterThan(1000);
  });
});

describe('explaining only what Java can read', () => {
  const program = (...body: string[]) => `public class A extends LinearOpMode {\npublic void runOpMode() {\nDcMotor leftDrive = hardwareMap.get(DcMotor.class, "leftDrive");\nwaitForStart();\n${body.join('\n')}\n}\n}`;
  it.each(['sleep(two seconds);', 'sleep(two);', 'sleep();', 'sleep(2000', 'leftDrive.setPower(half);', 'leftDrive.setPower(0.5)', 'int time = ;'])('says nothing about %s', (line) => {
    expect(explainIn(program(line, 'sleep(1);'), 5, shared)).toEqual({ readable: false, says: null });
  });
  it('still explains the good lines around a broken one', () => {
    const code = program('sleep(two seconds);', 'int time = 5;', 'sleep(time);', 'sleep(2000);');
    expect(canRead(code, 5)).toBe(false);
    expect([6, 7, 8].map((n) => explainIn(code, n, shared).readable)).toEqual([true, true, true]);
    expect(explainIn(code, 8, shared).says).toContain('2000 milliseconds');
  });
  it('a name whose own line is broken is not blamed on the lines that use it', () => {
    expect(canRead(program('int time = ;', 'sleep(time);'), 6)).toBe(true);
  });
  it('a note about a mistake is only for a broken line', () => {
    const book = [{ match: 'sleep(*)', says: 'No ; here.', broken: true }];
    expect(explainIn(program('sleep(5)'), 5, book).says).toBe('No ; here.');
  });
});
