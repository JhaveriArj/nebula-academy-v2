import type { Diagnostic } from './java/diagnostics';
import { ALL_NATIVE_CLASSES, findNativeClass, nativeFields, nativeMethods } from '../ftc-mock/registry';

/* javac names a line and a rule. For the slips beginners make most, the line itself says more: a unit after a
   number, a word where a sign belongs, a name with no quotation marks. This looks at that line and says so.
   It only ever explains an error Java already found. When nothing here fits, it returns null. */

export interface Said { headline: string; fix: string }

const blank = (m: string) => m.replace(/[^\n]/g, ' ');
/** The program with its notes blanked and the words in quotation marks emptied, so every place still counts. */
const plain = (source: string) => source.replace(/"(?:\\.|[^"\\\n])*"|\/\/[^\n]*|\/\*[\s\S]*?\*\//g, (m) => (m[0] === '"' ? `"${blank(m.slice(2))}"` : blank(m)));
const count = (text: string, c: string) => text.split(c).length - 1;
const same = (a: string, b: string) => a.toLowerCase().replace(/_/g, '') === b.toLowerCase().replace(/_/g, '');
const PAD = nativeFields(findNativeClass('Gamepad')!).map((f) => f.name);
const TYPES = '(?:int|double|long|float|boolean|String)';
const UNITS = 'cm|mm|ms|m|s|sec|secs|seconds?|deg|degrees?|in|inch|inches';

/** For an error in how a line is written. */
export function readLine(d: Diagnostic, source: string): Said | null {
  const lines = plain(source).split('\n'), at = d.line, line = lines[at - 1] ?? '', text = line.trim();
  const say = (headline: string, fix: string): Said => ({ headline, fix });
  const above = (() => { for (let i = at - 2; i >= 0; i--) if (lines[i]!.trim()) return { n: i + 1, text: lines[i]!.trim() }; return { n: 0, text: '' }; })();

  if (d.code === 'illegal.char') {
    const c = d.symbol ?? '';
    if (/["'“”‘’«»`]/.test(c)) return null;
    if (/[\\÷∕⁄]/.test(c)) return say(`Line ${at} has a ${c} where Java wants a /.`, 'Divided by is written /, the slash that leans to the right.');
    if (/[×✕·•]/.test(c)) return say(`Line ${at} has a ${c} where Java wants a *.`, 'Times is written *.');
    if (/[–—−]/.test(c)) return say(`Line ${at} has a long dash on it.`, 'A minus is the short one: -');
    return say(`Line ${at} has a character Java does not understand: ${c}`, `Take out the ${c}. Java wants only the number or the name.`);
  }

  let m: RegExpExecArray | null;
  if ((m = /\b(If|Else|While|For|IF|ELSE|WHILE|FOR)\b(?=\s*[({]|\s+if\b)/.exec(line))) return say(`Line ${at} has ${m[1]} with a capital letter.`, `Java writes ${m[1]!.toLowerCase()} in small letters.`);
  if (/\belse\b(?!\s*(?:if\b|\{|$))/.test(line) && /\belse\b[^;]*[<>=(][^;]*\{?\s*$/.test(line)) return say(`The else on line ${at} has a question after it.`, 'An else has no question. It runs when the answer to the if was no. Write: } else {');
  if (/\bthen\b/.test(line)) return say(`Line ${at} has the word then.`, 'Java has no word then. Take it out.');
  if (/=<|=>/.test(line)) return say(`Line ${at} has ${/=<|=>/.exec(line)![0]} on it.`, 'Java writes it <= or >=, with the = last.');
  if ((m = new RegExp(`(^|[^\\w.])(\\d[\\d._]*)\\s*(${UNITS})\\b`).exec(line))) return say(`Line ${at} has ${m[3]} after a number.`, `Take out ${m[3]}. Java wants only the number: ${m[2]}`);
  if ((m = /\b(\d+),(\d+)\b/.exec(line))) return say(`Line ${at} has a comma inside a number.`, m[2]!.length === 3 ? `Write ${m[1]}${m[2]}, with no comma.` : `Java writes a decimal with a point: ${m[1]}.${m[2]}`);
  if (/\d\s*%\s*[);]/.test(line)) return say(`Line ${at} has a % after a number.`, /setPower/.test(line) ? 'Power goes from 0 to 1, so 50% is written 0.5.' : 'Take out the %. Java wants only the number.');
  if ((m = /\bO(\.\d+)/i.exec(line))) return say(`Line ${at} has the letter O where a zero belongs.`, `Write 0${m[1]}, with the number 0.`);
  if (/[\w)]\s+x\s+[\w(]/.test(line) && !new RegExp(`${TYPES}\\s+x\\b`).test(source)) return say(`Line ${at} has an x where Java wants a *.`, 'Times is written *.');
  if ((m = /[\w)]\s+(and|or)\s+[\w(!]/.exec(line))) return say(`Line ${at} has the word ${m[1]}.`, 'Java writes and as &&, and or as ||.');
  if ((m = new RegExp(`\\b(${TYPES})\\s+-\\s*(\\w+)`).exec(line))) return say(`The new name on line ${at} has a minus in front.`, `A name has no minus. Put it after the = instead: ${m[1]} ${m[2]} = -`);
  if (/\.\s*-/.test(line)) return say(`Line ${at} has a minus right after a dot.`, 'After a dot comes a name. Put the - in front of the whole thing, such as -gamepad1.left_stick_y.');
  if (/-\s*[;)]/.test(line) && !/--\s*[;)]/.test(line)) return say(`Something is missing after the - on line ${at}.`, 'A minus goes in front of the number or the name, such as -0.3.');
  if ((m = /([+*/])\s*[;)]/.exec(line)) && !/\+\+/.test(line)) return say(`Something is missing after the ${m[1]} on line ${at}.`, `A ${m[1]} needs something on both sides.`);
  if (/\(\s*\)?[^()]*;\s*\)/.test(line) && !/\bfor\b/.test(line)) return say(`Line ${at} has a ; inside the ( ).`, 'The ; goes at the very end of the line, after the ).');
  if ((m = /^(?:public\s+|private\s+)?(?:void|int|double|boolean)\s+(\w+)\s*\([^{;]*\)\s*;\s*(\{?)$/.exec(text)) && (m[2] || /^\{/.test(lines.slice(at).find((l) => l.trim())?.trim() ?? ''))) return say(`There is a ; after the name of the method on line ${at}.`, `Take it out, so the { } belongs to ${m[1]}.`);
  if ((m = /^void\s+(\w+)\s*\([^{]*\)\s*;/.exec(text))) return say(`Line ${at} has the word void in front of a call.`, `void is only for writing a method. To use one, leave it out: ${m[1]}();`);
  if ((m = new RegExp(`^(?:public\\s+|private\\s+)?(?:void|${TYPES})\\s+(\\w+)\\s*\\([^;=]*$`).exec(text)) && d.code === 'expected' && /';'|'\)'|'\.class'/.test(d.message)) return say(`Line ${at} starts a new method inside another one.`, `Close the first method with a } before it. Then write ${m[1]} below that }.`);
  if ((m = new RegExp(`^(?:final\\s+)?(${TYPES})\\s+(\\w+)\\s*==`).exec(text))) return say(`Line ${at} has two = signs where it needs one.`, `One = gives a name its number: ${m[1]} ${m[2]} =`);
  if ((m = new RegExp(`^(${TYPES})\\s+(\\w+)\\s*([-+*/])=`).exec(text))) return say(`Line ${at} has ${m[3]}= after a new name.`, `A new name gets its number with one = alone: ${m[1]} ${m[2]} =`);
  if ((m = new RegExp(`^(${TYPES})\\s+(\\w+)\\s+([\\w"][\\w.]*)\\s*(=)?`).exec(text))) {
    return m[4] ? say(`The new name on line ${at} has a space in it.`, `A name is one word. Write ${m[2]}${m[3]![0]!.toUpperCase()}${m[3]!.slice(1)}, here and everywhere else.`)
      : say(`Line ${at} is missing an = after ${m[2]}.`, `Write it like this: ${m[1]} ${m[2]} = ${m[3]}`);
  }
  if (/;$/.test(text) && (m = new RegExp(`\\w\\s*\\(\\s*(${TYPES})\\s+(\\w+)`).exec(line))) return say(`Line ${at} has the word ${m[1]} inside the ( ).`, `${m[1]} is only for making a name. To use the name, write it alone: ${m[2]}`);
  if (/^\}?\s*else\b/.test(text) && d.code === 'illegal.start.of.expression') {
    for (let i = at - 2; i >= 0; i--) {
      const l = lines[i]!.trim();
      if (!/^\}?\s*(?:else\s+)?if\s*\(/.test(l)) continue;
      return /\)\s*;/.test(l) && !/\{/.test(l) || /\)\s*;\s*\{/.test(l) ? say(`The if on line ${i + 1} ended at its ;`, `Take out that ; so the { } and the else on line ${at} belong to the if.`)
        : say(`The else on line ${at} has no if to belong to.`, 'Put one pair of { } around all the lines of the if, and nothing between that } and the else.');
    }
    return say(`The else on line ${at} has no if to belong to.`, 'An else comes right after the } of an if.');
  }
  if (d.code === 'unsupported.feature' && /initializer/.test(d.message) && (m = /(\w+)\s*\([^)]*\)\s*;$/.exec(above.text))) return say(`There is a ; after the name of the method on line ${above.n}.`, `Take it out, so the { } belongs to ${m[1]}.`);

  if (count(line, ')') > count(line, '(')) return say(`Line ${at} has one ) too many.`, 'Count the ( and ) on this line. There should be one ) for every (.');
  if (d.code === 'illegal.start.of.expression' && count(line, '(') > count(line, ')') && /;$/.test(text)) return say(`Line ${at} has an opening ( that never closes.`, 'Count the ( and ) on this line. There should be one ) for every (.');
  if (d.code === 'expected' && /<identifier>|<type>/.test(d.message) || d.code === 'class.expected' || d.code === 'illegal.start.of.type') {
    if ((m = /^(?:public\s+|private\s+)?(\w+)\s*\(([^)]*)\)\s*\{?$/.exec(text)) && !/^(?:if|while|for|switch)$/.test(m[1]!)) return say(`${m[1]} on line ${at} needs a word in front that says what it gives back.`, `If it gives nothing back, write void: void ${m[1]}(${m[2]}) {`);
    if ((m = new RegExp(`(?:void|${TYPES})\\s+(\\w+)\\s*\\(\\s*(\\w+)\\s*\\)`).exec(line))) return say(`${m[2]} on line ${at} needs a type in front.`, `Say what kind of thing it is: ${m[1]}(int ${m[2]})`);
    if (/^(?:if|while|for|return)\b|^[\w.]+\s*(?:\(|=|\+\+|--)/.test(text)) return say(`Line ${at} is outside runOpMode, so the robot cannot run it.`, 'Look above it for a } that closes too early. Move that } below your last line.');
  }
  if (d.code === 'expected' && /'\)' expected/.test(d.message) && count(line, '(') === count(line, ')')) {
    const real = source.split('\n')[at - 1] ?? '', before = real.slice(0, d.column - 1).trimEnd(), word = /^(?:"[^"]*"|[\w.]+|\S)/.exec(real.slice(d.column - 1).trimStart())?.[0] ?? '';
    if (word.startsWith('"') || before.endsWith('"') || before.endsWith('.class')) return say(`A comma is missing before ${word} on line ${at}.`, 'Things inside the ( ) have a comma between them.');
    return say(word ? `Java did not expect ${word} on line ${at}.` : `Something inside the ( ) on line ${at} is not finished.`, 'Look right before it. A sign may be missing, such as && or * or a comma.');
  }
  if (d.code === 'expected' && /';' expected/.test(d.message) && /[;{]$/.test(text)) {
    if ((m = /^(\w+)\s*,\s*([a-z]\w*)\s*\(/.exec(text))) return say(`Line ${at} has a comma where a dot belongs.`, `A dot joins a part to its command: ${m[1]}.${m[2]}`);
    const split = [...text.matchAll(/([A-Za-z]\w*) +(?=(\w+))/g)].find(([, a, b]) => new RegExp(`\\b${a}${b}\\b`).test(lines.join('\n')));
    if (split) return say(`There is a space inside ${split[1]}${split[2]} on line ${at}.`, `A name is one word: ${split[1]}${split[2]}`);
    if ((m = /^([a-z]\w*) +([a-z]\w*)\s*\(/.exec(text)) && new RegExp(`\\b${m[1]}\\s*[.=]`).test(lines.join('\n'))) return say(`A dot is missing on line ${at}.`, `A dot joins a part to its command: ${m[1]}.${m[2]}`);
  }
  if (d.code === 'expected' && /';' expected/.test(d.message) && /[;{]$/.test(text)) return say(`Java got lost in the middle of line ${at}.`, 'Look for a space inside a name, or a sign that is missing, such as = or *.');
  return null;
}

/** For a name nobody knows. `close` is a name that is nearly the same, when there is one. */
export function readName(d: Diagnostic, source: string): Said | null {
  const name = d.symbol ?? '', at = d.line, code = plain(source), lines = code.split('\n'), line = lines[at - 1] ?? '';
  const say = (fix: string, headline = `The robot does not know ${name} on line ${at}.`): Said => ({ headline, fix });
  const command = /method/.test(d.detail?.[0] ?? ''), kind = /class/.test(d.detail?.[0] ?? ''), where = /(?:class|interface) (\w+)/.exec(d.detail?.[1] ?? '')?.[1] ?? '';
  const mine = new RegExp(`\\bclass\\s+${where}\\b`).test(code), written = new RegExp(`(?:void|\\w+)\\s+${name}\\s*\\([^;)]*\\)\\s*(?:throws\\s+\\w+\\s*)?\\{`).test(code);
  const target = new RegExp(`([\\w.]+)\\s*\\.\\s*${name}\\b`).exec(line)?.[1];
  const knows = ALL_NATIVE_CLASSES.filter((c) => !c.fqn.startsWith('java.') && nativeMethods(c).some((m) => m.name === name));
  if (kind) return null;

  const pads = PAD.some((f) => same(f, name)) && !!target?.startsWith('gamepad');
  // Only a capital letter is off. The spelling suggestion says that best.
  if (!pads && [...code.matchAll(/[A-Za-z_]\w*/g)].some(([w]) => w !== name && w.toLowerCase() === name.toLowerCase())) return null;
  const minus = new RegExp(`\\b(${TYPES})\\s+-\\s*${name}\\s*=`).exec(line);
  if (minus) return say(`A name has no minus. Put it after the = instead: ${minus[1]} ${name} = -`, `The new name on line ${at} has a minus in front.`);
  const run = ALL_NATIVE_CLASSES.flatMap((c) => nativeMethods(c)).map((m) => m.name).filter((n) => n.length > 5 && name.endsWith(n) && name !== n).sort((a, b) => b.length - a.length)[0];
  if (run && new RegExp(`\\b${name.slice(0, -run.length)}\\b`).test(code)) return say(`A dot is missing: ${name.slice(0, -run.length)}.${run}`);
  if (/^[oO]$/.test(name) && !command) return say('A zero is the number 0. It looks a lot like the letter O.', `Line ${at} has the letter ${name} where a zero belongs.`);
  if (!command) {
    const pad = PAD.find((f) => f === name) ?? PAD.find((f) => same(f, name));
    if (pad && !(target ?? '').startsWith('gamepad') && pad === name) return say(`Write gamepad1. in front of it, with the dot: gamepad1.${pad}`);
    if (pad && pad !== name && (target?.startsWith('gamepad') || name.length > 3)) return say(`Did you mean ${target?.startsWith('gamepad') ? '' : 'gamepad1.'}${pad}? Capital letters and _ have to match.`);
    const joined = /^gamepad([12])(.+)$/.exec(name);
    if (joined && PAD.some((f) => same(f, joined[2]!))) return say(`A dot is missing: gamepad${joined[1]}.${PAD.find((f) => same(f, joined[2]!))}`);
    if (/^(?:DEGREES|RADIANS)$/.test(name)) return say(`Write AngleUnit.${name}`);
    if (/^(?:CM|MM|INCH|METER)$/.test(name)) return say(`Write DistanceUnit.${name}`);
    // time() belongs to a stopwatch. With nothing in front, time is a name for a number.
    if (written || (knows.length && (target || name !== 'time'))) {
      if (new RegExp(`${name}\\s*-\\s*\\(`).test(line)) return say(`The ( goes right after ${name}, and the minus goes inside: ${name}(-0.5)`, `Line ${at} has a minus between ${name} and its (.`);
      if (new RegExp(`${name}\\s*=[^=]`).test(line)) return say(`${name} is a command. Put the number in ( ): ${target ? `${target}.` : ''}${name}(0);`, `Line ${at} uses = with ${name}.`);
      return say(`${name} is a command, so it needs ( ) after it.`, `${name} on line ${at} has no ( ) after it.`);
    }
    if (/hardwareMap\s*\.\s*(?:\w+\s*\.\s*)?get\s*\(/.test(line)) return say(`The robot's name for a part goes in quotation marks: "${name}"`, `${name} on line ${at} has no quotation marks.`);
    const first = new RegExp(`^\\s*${name}\\s*=\\s*([^=;][^;]*)`).exec(line)?.[1], made = new RegExp(`\\b(int|double|long|float|boolean|String|[A-Z]\\w*)\\s+${name}\\s*[=;:,]`);
    const line0 = lines.findIndex((l) => made.test(l));
    if (first && line0 < 0) return say(`A new name needs its type in front the first time: ${/\.\d|getDistance|getYaw/.test(first) || [...first.matchAll(/[A-Za-z_]\w*/g)].some(([w]) => new RegExp(`\\bdouble\\s+${w}\\b`).test(code)) ? 'double' : 'int'} ${name} = ${first.trim()};`, `${name} on line ${at} is a new name with no type.`);
    if (line0 >= 0 && line0 + 1 < at) return say(`${name} only lives inside the { } where line ${line0 + 1} made it. Move this line in there, or make ${name} further up, before that {.`);
    if (line0 >= at) return say(`${name} is made on line ${line0 + 1}, which is too late. Move that line above line ${at}.`);
    if (/\.\s*add(?:Data|Line)\s*\(/.test(line) && !target) return say(`Words for the screen go inside quotation marks: "${name}"`, `${name} on line ${at} has no quotation marks.`);
    return null;
  }

  if (target && mine && where) return say(written ? `${name} is written, but not inside class ${where}. Move it inside the { } of class ${where}.` : `Write ${name} inside the { } of class ${where}.`, `class ${where} has no method called ${name}.`);
  if (target && !mine && where && knows.length && !knows.some((c) => c.simple === where)) {
    const has = knows[0]!.simple;
    return say(/^set/.test(name) && nativeMethods(findNativeClass(where)!).some((m) => m.name === 'setPower') ? `A ${where} takes setPower.` : `Ask a part that has it. A ${has} knows ${name}.`, `${target} on line ${at} is a ${where}, and a ${where} does not know ${name}.`);
  }
  if (!target && !written && knows.length) {
    if (knows.some((c) => c.simple === 'LinearOpMode' || c.simple === 'OpMode')) return say(`Only the main class knows ${name}. Use it there, inside runOpMode.`);
    const part = /DistanceSensor/.test(knows[0]!.simple) ? 'distanceSensor' : /Telemetry/.test(knows[0]!.simple) ? 'telemetry' : /IMU/.test(knows[0]!.simple) ? 'imu' : /Servo/.test(knows[0]!.simple) && name === 'setPosition' ? 'clawServo' : /^(?:DcMotor|DcMotorSimple|DcMotorEx|CRServo)$/.test(knows[0]!.simple) ? 'leftDrive' : null;
    if (part) return say(`${name} belongs to a part of the robot. Write the part in front, with the dot, such as ${part}.${name}`, `Line ${at} does not say which part should do ${name}.`);
  }
  return null;
}
