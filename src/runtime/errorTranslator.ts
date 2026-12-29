import { formatDiagnostic, type Diagnostic, type JavaThrow } from './java/diagnostics';
import type { MissingImport } from './java/imports';
import { findBraceProblem } from './java/braces';
import { readLine, readName } from './lineSense';
import { ALL_NATIVE_CLASSES, nativeMethods } from '../ftc-mock/registry';
import type { RunStopReason } from './java/interpreter';

/* Turns a compiler diagnostic or a Java exception into something a nine-year-old can act
   on, while keeping the real text available behind "Show the real error".

   Voice rules from CLAUDE.md: the robot got confused, never the kid was wrong. No
   "simply", "just", "easy" or "obviously". Every message carries the line number and
   the likely fix, because "cannot find symbol" on its own teaches nothing. */

export interface FriendlyError {
  kind: 'compile' | 'runtime' | 'limit';
  /** One sentence, readable by a beginner. */
  headline: string;
  /** The likely fix, or null when we genuinely cannot guess. */
  fix: string | null;
  line: number | null;
  column: number | null;
  /** The original javac or JVM text, for the "Show the real error" toggle. */
  raw: string;
}

/** Syntax errors an unbalanced brace can cause, usually far from the brace itself. */
const BRACE_SYMPTOMS = new Set<Diagnostic['code']>([
  'expected', 'illegal.start.of.expression', 'illegal.start.of.type', 'premature.eof', 'class.expected',
]);

/** The file javac would name: Java requires it to match the public class. */
export function javaFileName(source: string): string {
  const name =
    /\bpublic\s+(?:(?:final|abstract|static)\s+)*class\s+(\w+)/.exec(source)?.[1] ??
    /\bclass\s+(\w+)/.exec(source)?.[1] ??
    'Main';
  return `${name}.java`;
}

export function translateDiagnostic(d: Diagnostic, source: string): FriendlyError {
  const raw = formatDiagnostic(d, javaFileName(source), source);
  const at = d.line;
  const base = { kind: 'compile' as const, line: at, column: d.column, raw };

  if (BRACE_SYMPTOMS.has(d.code)) {
    const brace = findBraceProblem(source);
    if (brace?.kind === 'extra') {
      return {
        ...base,
        line: brace.line,
        column: brace.column,
        headline: `Line ${brace.line} has an extra } that the robot did not expect.`,
        fix: 'Each } closes the nearest open {. Delete this one, or add the { it was meant to close.',
      };
    }
    if (brace?.kind === 'missing') {
      return {
        ...base,
        line: brace.line,
        column: brace.column,
        headline: `The { on line ${brace.line} never gets its closing }.`,
        fix: 'Add a } where that block ends. Each { that opens a class, a method or a loop needs one } to close it.',
      };
    }
  }

  const seen = BRACE_SYMPTOMS.has(d.code) || d.code === 'illegal.char' || d.code === 'unsupported.feature' ? readLine(d, source) : null;
  if (seen) return { ...base, ...seen };

  switch (d.code) {
    case 'expected': {
      const token = /'(.+?)' expected/.exec(d.message)?.[1];
      if (token === ';') {
        return {
          ...base,
          headline: `Line ${at} needs a semicolon at the end.`,
          fix: 'Every instruction you give the robot finishes with a ; so it knows where one step stops and the next begins.',
        };
      }
      if (token === ')') {
        return {
          ...base,
          headline: `Line ${at} has an opening ( that never closes.`,
          fix: 'Count the ( and ) on this line. There should be one ) for every (.',
        };
      }
      if (token === '}') {
        return {
          ...base,
          headline: `Line ${at} needs a closing } brace.`,
          fix: 'Every { that opens a block needs a } to close it.',
        };
      }
      return {
        ...base,
        headline: `Line ${at} is missing a ${token ?? 'piece of punctuation'}.`,
        fix: `Java was looking for ${token ?? 'something'} here.`,
      };
    }

    case 'premature.eof':
      return {
        ...base,
        headline: 'Your program ends before all its braces are closed.',
        fix: 'Scroll to the bottom and count the } braces. Each { that opens a class, a method or a loop needs one.',
      };

    case 'unclosed.string.literal':
      return {
        ...base,
        headline: `A piece of text on line ${at} is missing its closing quote mark.`,
        fix: 'Text the robot says always has a " at the start and a " at the end, like "Hello".',
      };

    case 'unclosed.comment':
      return {
        ...base,
        headline: `The note you started on line ${at} never finishes.`,
        fix: 'A /* note needs a */ to close it.',
      };

    case 'illegal.char':
      return {
        ...base,
        headline: `Line ${at} has a character Java does not understand: ${d.symbol ?? ''}`,
        fix: 'This often happens when a smart quote (" or ") is pasted in. Retype it with a straight " instead.',
      };

    case 'illegal.start.of.expression':
      return {
        ...base,
        headline: `Line ${at} starts in a way Java did not expect.`,
        fix: 'Check the line above for a missing semicolon or an extra bracket, because that is usually where this really begins.',
      };

    case 'not.stmt': {
      const two = /^\s*(\w+)\s*==\s*(.*)$/.exec(source.split('\n')[at - 1] ?? '');
      return two
        ? { ...base, headline: `Line ${at} has two = signs where it needs one.`, fix: `== asks a question. One = gives a name its number: ${two[1]} = ${two[2]}` }
        : { ...base, headline: `Line ${at} does not tell the robot to do anything.`, fix: 'A line needs a command, such as sleep(500); or a name that gets a number, such as speed = 50;' };
    }

    case 'class.expected':
      return {
        ...base,
        headline: `Line ${at} is outside any class.`,
        fix: 'All your code lives inside the class { } block. Check that you have not closed a } too early.',
      };

    case 'cant.resolve':
    case 'cant.resolve.location':
    case 'cant.resolve.method': {
      const what = d.detail?.[0] ?? '';
      const symbol = d.symbol ?? 'that name';
      const known = readName(d, source);
      if (known) return { ...base, ...known };
      const isMethod = /method/.test(what);
      const isClass = /class/.test(what);
      const suggestion = suggest(symbol, source, isClass ? TYPE_WORDS : isMethod ? COMMANDS : []);
      const noun = isMethod ? 'a command called' : isClass ? 'a kind of thing called' : 'anything called';
      return {
        ...base,
        headline: `The robot does not know ${noun} ${symbol} on line ${at}.`,
        fix: suggestion
          ? `Did you mean ${suggestion}? ${suggestion.toLowerCase() === symbol.toLowerCase() ? `Java notices capital letters, so ${symbol} and ${suggestion} are different names.` : 'The spelling has to match, letter by letter.'}`
          : isMethod && lonely(symbol, source)
            ? new RegExp(`^\\s*${symbol}\\s*\\(\\s*\\)\\s*;`, 'm').test(source)
              ? `Nobody has written ${symbol} yet. Below the } that ends runOpMode, add: void ${symbol}() { } with its lines inside.`
              : `Nobody has written ${symbol} yet. Write that method below the } that ends runOpMode. If it gives back a number, it starts with int or double.`
            : isMethod
            ? 'Check the spelling. Then compare the line with one that works, because each robot part only knows certain commands.'
            : `Make sure ${symbol} is created above this line, and that it is spelled the same in both places.`,
      };
    }

    case 'incompatible.types': {
      const line = source.split('\n')[at - 1] ?? '', tiny = /\bsleep\s*\(\s*(\d*\.\d+)\s*\)/.exec(line);
      if (tiny && Number(tiny[1]) < 20) return { ...base, headline: `Line ${at} asks sleep to wait ${tiny[1]}.`, fix: `sleep counts in milliseconds. One second is 1000, so ${tiny[1]} seconds is ${Math.round(Number(tiny[1]) * 1000)}.` };
      if (d.expected === 'String' && /\.\s*addData\s*\(/.test(line)) return { ...base, headline: `addData on line ${at} starts with a number.`, fix: 'A word comes first, in quotation marks, then a comma, then the number: addData("Wall", distance)' };
      const found = friendlyType(d.found ?? '');
      const expected = friendlyType(d.expected ?? '');
      return {
        ...base,
        headline: `Line ${at} expects ${expected} but was given ${found}.`,
        fix: fixForTypes(d.found ?? '', d.expected ?? ''),
      };
    }

    case 'arg.length.mismatch': {
      const name = d.symbol ?? 'that method';
      const found = /found:\s+(\d+)/.exec(d.detail?.join('\n') ?? '')?.[1];
      const required = /required:\s+(.*)/.exec(d.detail?.join('\n') ?? '')?.[1];
      const line = source.split('\n')[at - 1] ?? '';
      const split = /\b(\d+),\s*(\d+)\b/.exec(line);
      return {
        ...base,
        headline: `${name} on line ${at} was given ${found ?? 'the wrong number of'} ${found === '1' ? 'thing' : 'things'} to work with.`,
        ...(split && Number(found) > 1 && !/addData/.test(name) ? { fix: `A comma splits a number in two. Write ${split[1]}${split[2]} for a whole number, or ${split[1]}.${split[2]} with a point.` } : name === 'addData' ? { fix: 'It needs a word, a comma and a value: addData("Wall", distance)' } : {
        fix:
          required && required !== 'no arguments'
            ? /^(?:DistanceUnit|AngleUnit)$/.test(required) ? `Say which unit you want: ${name}(${required}.${required === 'AngleUnit' ? 'DEGREES' : 'CM'})` : `${name} needs ${required.split(',').map(friendlyType).join(', then ')}.`
            : `${name} does not take anything in its ( ).`,
        }),
      };
    }

    case 'unexpected.ret.val':
      return {
        ...base,
        headline: `Line ${at} gives an answer back, but its method says void, which means it gives nothing back.`,
        fix: 'If the method should hand back a number, change void to the type of that number, like int or double. If not, take the value off the return.',
      };

    case 'missing.ret.stmt':
      return {
        ...base,
        headline: `The method that ends on line ${at} promises to give an answer back, and one way through it does not.`,
        fix: 'Any method that is not void has to finish with a return. Check that every path through it ends in one, including inside if and else.',
      };

    case 'already.defined':
      return {
        ...base,
        headline: `Line ${at} makes ${d.symbol ?? 'that name'} a second time.`,
        fix: /method/.test(d.message) ? 'Two methods cannot share a name. Take one out, or give it another name.'
          : new RegExp(`\\b(int|double|long|float|boolean|String)\\s+${d.symbol}\\s*=`).test(source.split('\n')[at - 1] ?? '') ? `To give ${d.symbol} something new, take out the word ${new RegExp(`\\b([A-Za-z]\\w*)\\s+${d.symbol}\\s*=`).exec(source.split('\n')[at - 1] ?? '')![1]}. Or pick another name.` : 'Each one needs its own name. Change the name on this line, or take the line out.',
      };

    case 'operator.cant.be.applied': {
      const types = (d.found ?? '').split(','), line = source.split('\n')[at - 1] ?? '';
      const odd = types.find((t) => !['int', 'double', 'long', 'float', 'char', '?'].includes(t)) ?? '';
      const name = new RegExp(`\\b${odd}\\s+(\\w+)`).exec(source)?.[1] ?? '';
      if (types.length === 1 && odd === 'void') return { ...base, headline: `The minus on line ${at} is in front of a command.`, fix: 'Put it in front of the number, inside the ( ): setPower(-0.3)' };
      if (odd === 'void') return { ...base, headline: `The ${d.symbol} on line ${at} is outside the ( ).`, fix: `A command gives nothing back to add up. Put the ${d.symbol} and what comes after it inside the ( ).` };
      if (odd === 'String') return { ...base, headline: `Line ${at} has text in quotation marks where a number belongs.`, fix: 'A name in quotation marks is only a word. Take the quotation marks off.' };
      if (odd === 'boolean') return { ...base, headline: `Line ${at} mixes a yes or no with a number.`, fix: 'Ask one thing at a time, and join two questions with &&, such as: distance > 20 && distance < 60' };
      const part = name && line.includes(name) ? name : `This ${odd}`;
      return { ...base, headline: `${part} on line ${at} is a part, not a number.`, fix: odd === 'DistanceSensor' ? `Ask it for its number: ${part}.getDistance(DistanceUnit.CM)` : `Ask it for its number with a dot, such as ${part}.${/Motor/.test(odd) ? 'getCurrentPosition()' : 'and a command that starts with get'}` };
    }

    case 'unsupported.feature':
      // These messages are already written for a kid, in the parser.
      return { ...base, headline: d.message, fix: null };

    case 'no.main.method':
      return {
        ...base,
        headline: 'Nebula cannot find an OpMode to run.',
        fix: 'A program the robot can run has a class that extends OpMode or LinearOpMode. Check that the class line still says extends.',
      };

    default:
      return { ...base, headline: d.message, fix: null };
  }
}

export function translateThrow(t: JavaThrow, source: string): FriendlyError {
  const raw = [
    `Exception in thread "main" ${t.exceptionClass}${t.message ? ': ' + t.message : ''}`,
    ...t.stack,
  ].join('\n');
  const base = { kind: 'runtime' as const, line: t.line, column: null, raw };
  const at = t.line;

  switch (t.exceptionClass) {
    case 'NullPointerException': {
      const name = /'(.+?)'/.exec(t.message ?? '')?.[1];
      return {
        ...base,
        headline: name
          ? `The robot tried to use ${name} on line ${at}, but ${name} was never connected to a real part.`
          : `The robot tried to use a part on line ${at} that was never connected.`,
        fix: name
          ? `Add a line like ${name} = hardwareMap.get(DcMotor.class, "${name}"); before you use it, inside init() or before waitForStart().`
          : 'Each part needs a hardwareMap.get line before the robot can use it.',
      };
    }

    case 'ArithmeticException':
      return {
        ...base,
        headline: `Line ${at} asked the robot to divide by zero.`,
        fix: 'Check the number you are dividing by. If it comes from a variable, add an if to make sure it is not 0 first.',
      };

    case 'ArrayIndexOutOfBoundsException': {
      const m = /Index (-?\d+) out of bounds for length (\d+)/.exec(t.message ?? '');
      return {
        ...base,
        headline: m
          ? `Line ${at} asked for slot ${m[1]} of a list that only has ${m[2]}.`
          : `Line ${at} asked for a slot that is not in the list.`,
        fix: m
          ? `Slots are counted from 0, so a list of ${m[2]} has slots 0 to ${Number(m[2]) - 1}.`
          : 'Slots are counted from 0, so the last one is one less than the length.',
      };
    }

    case 'StringIndexOutOfBoundsException':
      return {
        ...base,
        headline: `Line ${at} asked for a letter that is past the end of the text.`,
        fix: 'Letters are counted from 0, so the last letter of a 5-letter word is number 4.',
      };

    case 'IllegalArgumentException':
      return {
        ...base,
        headline: t.message ?? `Line ${at} was given something it cannot use.`,
        fix: 'Device names have to match the robot configuration exactly, including capital letters.',
      };

    case 'NumberFormatException':
      return {
        ...base,
        headline: `The text on line ${at} is not a number, so the robot could not read it as one.`,
        fix: 'Integer.parseInt only works on text that is all digits, like "42". A space or a letter stops it.',
      };

    case 'StackOverflowError':
      return {
        ...base,
        headline: 'A method kept calling itself and never stopped.',
        fix: `Look at line ${at}. If a method calls itself, it needs an if that stops it at some point.`,
      };

    case 'ClassCastException':
      return {
        ...base,
        headline: t.message ?? `Line ${at} mixed up two different kinds of thing.`,
        fix: 'Check that the value is the kind this line expects. A condition in an if has to be true or false, not a number.',
      };

    case 'NoSuchFieldError':
    case 'NoSuchMethodError':
      return {
        ...base,
        headline: t.message ?? `The robot could not find something on line ${at}.`,
        fix: suggest(lastWord(t.message ?? ''), source)
          ? `Did you mean ${suggest(lastWord(t.message ?? ''), source)}?`
          : 'Check the spelling, including capital letters.',
      };

    case 'IllegalAccessError': {
      const line = source.split('\n')[at - 1] ?? '', name = /Gamepad\.(\w+)/.exec(t.message ?? '')?.[1];
      if (!name) return { ...base, headline: `The robot got confused on line ${at}.`, fix: t.message ?? null };
      return { ...base, headline: `Line ${at} tries to change ${name}. Only the driver's hands can do that.`, fix: /--|\+\+/.test(line) ? 'Two minuses together count a number down. Take both off, or keep only one.' : `One = sets a value. To ask about ${name}, leave the = out: if (gamepad1.${name})` };
    }

    case 'InstantiationException':
      return {
        ...base,
        headline: t.message ?? `Line ${at} tried to build a part with new.`,
        fix: 'Parts of the robot come from hardwareMap.get, not from new. The robot already has them.',
      };

    default:
      return {
        ...base,
        headline: `The robot got confused on line ${at}: ${t.exceptionClass}.`,
        fix: t.message ?? null,
      };
  }
}

/** A run asks for SDK imports, as Android Studio will. The raw text is what javac
 *  prints for the same mistake. */
export function translateMissingImport(missing: MissingImport, source: string): FriendlyError {
  const className = javaFileName(source).replace(/\.java$/, '');
  const small = `${missing.name[0]!.toLowerCase()}${missing.name.slice(1)}`;
  const slip = ['telemetry', 'hardwareMap'].includes(small) && new RegExp(`\\b${missing.name}\\s*\\.`).test(source.split('\n')[missing.line - 1] ?? '');
  return {
    kind: 'compile',
    headline: `The robot does not know a kind of thing called ${missing.name} on line ${missing.line}.`,
    fix: slip ? `Write ${small} with a small ${small[0]}.` : `Add this line near the top, with the other import lines: import ${missing.fqn}; Android Studio needs it too.`,
    line: missing.line,
    column: null,
    raw: `${className}.java:${missing.line}: error: cannot find symbol\n  symbol:   class ${missing.name}\n  location: class ${className}`,
  };
}

/** Why a run was stopped early. For 'wait', `ms` is how long the program asked to wait. */
export function translateLimit(reason: RunStopReason, ms: number, line: number): FriendlyError {
  const base = { kind: 'limit' as const, line, column: null, raw: `execution stopped: ${reason}` };
  switch (reason) {
    case 'steps':
    case 'time':
      return {
        ...base,
        headline: `The loop around line ${line} never finishes, so the robot is still waiting.`,
        fix: 'Something inside the loop has to change the answer to its question, or it repeats forever. If you did not mean to repeat anything, take the loop out.',
      };
    case 'simTime':
      return {
        ...base,
        headline: `The robot ran for ${Math.round(ms / 1000)} seconds and the loop around line ${line} is still going.`,
        fix: 'Give the loop a condition that becomes false: a timer, an encoder target, or a sensor reading. Your code is safe and nothing was lost.',
      };
    case 'wait':
      return { ...base, headline: `You told it to wait for ${Math.round(ms / 1000).toLocaleString('en-US')} seconds.`, fix: 'Try a smaller number.' };
    case 'stopped':
      return { ...base, headline: 'You stopped the robot.', fix: null };
    default:
      return { ...base, headline: 'The robot stopped.', fix: null };
  }
}

/* ------------------------------------------------------------- utilities */

function friendlyType(t: string): string {
  switch (t) {
    case 'int': return 'a whole number (int)';
    case 'long': return 'a whole number (long)';
    case 'double': return 'a number with a decimal point (double)';
    case 'float': return 'a number with a decimal point (float)';
    case 'boolean': return 'true or false (boolean)';
    case 'char': return 'a single letter (char)';
    case 'String': return 'text (String)';
    case '<null>': return 'nothing (null)';
    default: return t.endsWith('[]') ? `a list of ${friendlyType(t.slice(0, -2))}` : `a ${t}`;
  }
}

function fixForTypes(found: string, expected: string): string {
  if (found === 'String' && ['int', 'double', 'long', 'float'].includes(expected)) {
    return 'Words in quotation marks are text. Take the quotation marks off.';
  }
  if ((found === 'double' || found === 'float') && expected === 'long') {
    return 'A wait is a whole number of milliseconds. Take off the part after the point, make its name with int, or write (long) in front of it.';
  }
  if ((found === 'double' || found === 'float') && expected === 'int') {
    return `Numbers with a decimal point do not fit in an int. Either change int to double, or write (int) in front to cut the decimal part off.`;
  }
  if (expected === 'boolean' && ['int', 'double', 'float', 'long', 'char'].includes(found)) {
    return 'A condition has to be true or false. To compare two numbers, use == (two equals signs) or < or >. One = puts a value into a variable.';
  }
  if (found === 'boolean' && (expected === 'int' || expected === 'double')) {
    return 'true and false are not numbers. If you wanted 1 and 0, use an if to pick one.';
  }
  if (expected === 'String') {
    return 'Wrap it in quote marks to make it text, or use String.valueOf(...) to turn a number into text.';
  }
  return `Change the type on the left to match, or change the value on the right.`;
}

/** What a robot program can always use, even when this one does not have it yet. */
const ROBOT_WORDS = ['sleep', 'waitForStart', 'opModeIsActive', 'getRuntime', 'setPower', 'setPosition', 'setVelocity', 'getVelocity', 'getCurrentPosition', 'getDistance', 'getRobotYawPitchRollAngles', 'getYaw', 'telemetry', 'addData', 'addLine', 'update', 'hardwareMap', 'gamepad1'];

const TYPE_WORDS = ['int', 'double', 'boolean', 'String'];
/** Every command a robot part has. */
const COMMANDS = [...new Set(ALL_NATIVE_CLASSES.filter((c) => !c.fqn.startsWith('java.')).flatMap((c) => nativeMethods(c)).map((m) => m.name))];

/** Closest identifier in the kid's own source, for "did you mean". */
function suggest(symbol: string, source: string, more: string[] = []): string | null {
  if (!symbol || symbol.length < 3) return null;
  // A word in a note or in quotation marks is not a name.
  const code = source.replace(/"(?:\\.|[^"\\\n])*"|\/\/[^\n]*|\/\*[\s\S]*?\*\//g, ' ');
  const names = new Set([...ROBOT_WORDS, ...(code.match(/[A-Za-z_$][A-Za-z0-9_$]*/g) ?? []), ...more]);
  names.delete(symbol);
  let best: string | null = null;
  let bestScore = Infinity;
  for (const n of names) {
    if (Math.abs(n.length - symbol.length) > 3) continue;
    const d = editDistance(symbol.toLowerCase(), n.toLowerCase());
    // Only suggest something genuinely close, or a pure capitalisation difference.
    const limit = symbol.length <= 5 ? 1 : 2;
    if (d <= limit && d < bestScore) {
      bestScore = d;
      best = n;
    }
  }
  return best;
}

function editDistance(a: string, b: string): number {
  const prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  const cur = new Array<number>(b.length + 1).fill(0);
  for (let i = 1; i <= a.length; i++) {
    cur[0] = i;
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(
        prev[j]! + 1,
        cur[j - 1]! + 1,
        prev[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
    }
    for (let j = 0; j <= b.length; j++) prev[j] = cur[j]!;
  }
  return prev[b.length]!;
}

/** Called on its own, with no robot part in front, so it is a method of the learner's. */
const lonely = (name: string, source: string) => new RegExp(`(^|[^.\\w$])${name.replace(/\W/g, '\\$&')}\\s*\\(`).test(source);

const lastWord = (s: string) => s.match(/[A-Za-z_$][A-Za-z0-9_$]*$/)?.[0] ?? '';
