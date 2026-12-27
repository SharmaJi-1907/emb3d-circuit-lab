// The compiler's messages again, for a beginner. Each rule was written from a real message of avr-gcc 7.3.0
// (arduino:avr 1.8.8, built on 2026-12-27); the tests hold those messages.

export interface Clue {
  /** The first line of the compiler's message. */
  readonly text: string;
  /** What the compiler added: "suggested alternative: 'digitalWrite'". */
  readonly notes: readonly string[];
  readonly line: number;
  readonly column: number;
  /** The file the message is about, when it is one of the sketch. */
  readonly source: string | undefined;
}

const alternative = (clue: Clue): string | undefined => {
  for (const note of clue.notes) {
    const found = /suggested alternative: '([^']+)'/.exec(note);
    if (found) return found[1];
  }
  return /did you mean '([^']+)'/.exec(clue.text)?.[1];
};
const sameButCapitals = (a: string, b: string): boolean => a !== b && a.toLowerCase() === b.toLowerCase();

/** The line with code on it before this one, when the message points at the first word of its line. */
function lineBefore(clue: Clue): number | undefined {
  if (clue.source === undefined || clue.line < 2) return undefined;
  const lines = clue.source.split('\n');
  const here = lines[clue.line - 1];
  if (here === undefined || here.slice(0, Math.max(0, clue.column - 1)).trim() !== '') return undefined;
  for (let n = clue.line - 1; n >= 1; n--) {
    const text = lines[n - 1]!.trim();
    if (text && !text.startsWith('//')) return n;
  }
  return undefined;
}

/** Names of the Arduino language that are known everywhere, so that one with other capitals, or a missing Arduino.h, is told as such. */
const ARDUINO = [
  'HIGH LOW INPUT OUTPUT INPUT_PULLUP LED_BUILTIN CHANGE RISING FALLING DEC HEX BIN OCT MSBFIRST LSBFIRST Serial String boolean byte word true false',
  'pinMode digitalWrite digitalRead analogRead analogWrite analogReference delay delayMicroseconds millis micros tone noTone pulseIn shiftOut shiftIn',
  'attachInterrupt detachInterrupt digitalPinToInterrupt interrupts noInterrupts map constrain random randomSeed min max abs pow sqrt',
].flatMap((names) => names.split(' '));

/** What the code does with a name at the place of the message. */
function useOf(clue: Clue, name: string): 'call' | 'type' | 'object' | 'value' {
  const line = clue.source?.split('\n')[clue.line - 1] ?? '';
  const after = line.slice(Math.max(0, clue.column - 1));
  if (!after.startsWith(name)) return 'value';
  const rest = after.slice(name.length);
  if (/^\s*\(/.test(rest)) return 'call';
  if (/^\s*\./.test(rest)) return 'object';
  return /^\s+[A-Za-z_]\w*\s*(?:[;=([,]|$)/.test(rest) ? 'type' : 'value';
}

function unknownName(clue: Clue, name: string): string {
  if (ARDUINO.includes(name)) return `${name} belongs to the Arduino language, which this file does not know yet. Put this line at its top: #include <Arduino.h>`;
  const arduino = ARDUINO.find((known) => sameButCapitals(name, known));
  if (arduino) return `Capital letters count: write ${arduino}, not ${name}.`;
  switch (useOf(clue, name)) {
    case 'call':
      return `There is no function called ${name} here. Check the spelling and the capital letters. If you wrote it yourself, see that a closing brace } is not missing above it. If it comes from a library, put its #include at the top.`;
    case 'type':
      return `${name} is not a kind of thing that is known here. If it comes from a library, put its #include at the top, often #include <${name}.h>. Check the spelling and the capital letters too.`;
    case 'object':
      return `${name} is not known here. Check the spelling and the capital letters, and that it is made above this line. If the line that makes it has a mistake of its own, mend that one first.`;
    default:
      return `The name ${name} is not known here. Check the spelling and the capital letters. A variable has to be declared above the place where it is used, for example: int ${/^[A-Za-z_]\w*$/.test(name) ? name : 'x'} = 0;`;
  }
}

type Rule = readonly [pattern: RegExp, hint: (clue: Clue, found: RegExpExecArray) => string | undefined];

const RULES: readonly Rule[] = [
  [
    /^expected (?:',' or )?';' before/,
    (clue) => {
      const before = lineBefore(clue);
      return before === undefined
        ? 'A semicolon ; is missing just before this place. Every statement ends with one.'
        : `A semicolon ; is missing at the end of line ${before}. Every statement ends with one.`;
    },
  ],
  [
    /^'([^']+)' was not declared in this scope/,
    (clue, [, name]) => {
      const other = alternative(clue);
      if (other && sameButCapitals(name!, other)) return `Capital letters count: write ${other}, not ${name}.`;
      // The compiler's guess is often far off ("foo" → "feof"), so it is only passed on when it is near.
      if (other && near(name!, other)) return `Anu does not know the name ${name}. Did you mean ${other}?`;
      return unknownName(clue, name!);
    },
  ],
  // The same in plain C, which has its own words for it.
  [/^'([^']+)' undeclared/, (clue, [, name]) => unknownName(clue, name!)],
  [/^unknown type name '([^']+)'/, (_clue, [, name]) => `${name} is not a kind of value that is known here. Check the spelling and the capital letters, and that its #include stands at the top.`],
  [/^implicit declaration of function '([^']+)'/, (_clue, [, name]) => `The function ${name} is not known yet at this line. Check the spelling, put the #include it comes from at the top, or write it above the place where it is used.`],
  [
    /^expected '=', ',', ';', 'asm' or '__attribute__' before/,
    (clue) => {
      const before = lineBefore(clue);
      return before === undefined ? 'Something is missing just before this place, often a semicolon ;.' : `Something is missing at the end of line ${before}, often a semicolon ;.`;
    },
  ],
  [
    /has no member named '([^']+)'/,
    (clue, [, name]) => {
      const other = alternative(clue);
      if (other && sameButCapitals(name!, other)) return `Capital letters count: write ${other}, not ${name}.`;
      return other ? `There is no ${name} here. Did you mean ${other}?` : `There is no ${name} here. Check the spelling and the capital letters.`;
    },
  ],
  [/^expected '\}' at end of input/, () => 'A closing brace } is missing. Every { needs its own }. Look for the function or the if that was never closed.'],
  [/^expected declaration before '\}' token/, () => 'There is one closing brace } too many here. Remove it, or add the { that it belongs to.'],
  [/^a function-definition is not allowed here/, () => 'A function starts here inside another one. A closing brace } is missing above this line.'],
  [/^(?:avr|util)\/\w+\.h: No such file/, () => 'This file is only there for boards with an AVR chip, such as the Uno, Nano and Mega. Choose one of those, or begin a new program for this board.'],
  [/^(.+\.h(?:pp)?): No such file or directory/, (_clue, [, file]) => `The file ${file} was not found. If it belongs to a library, install that library first. Check the spelling too: capital letters count.`],
  [/^stray '\\\d+' in program/, () => 'There is a character here that C++ does not know, often a curly quote or a special space copied from a web page or a document. Type the line again by hand.'],
  [/^missing terminating (["']) character/, (_clue, [, mark]) => `A text was opened with ${mark} and never closed. Add the closing ${mark} on the same line.`],
  [
    /undefined reference to `(setup|loop)'/,
    (_clue, [, name]) => `Every program needs a function called ${name}. Add:  void ${name}() { }`,
  ],
  [/undefined reference to `([^']+)'/, (_clue, [, name]) => `${name} is used, but its code was not found. Is the function written anywhere, and is its library installed?`],
  [
    /^(?:redefinition of|redeclaration of|conflicting declaration) '([^']+)'/,
    (_clue, [, what]) => `${what} is made twice. A name can be declared only once in the same place: remove one, or give it another name.`,
  ],
  [/^too (few|many) arguments to function '([^']+)'/, (_clue, [, which, what]) => `Too ${which} values are given in the brackets. The function is: ${what}`],
  [/^'else' without a previous 'if'/, () => 'This else has no if before it. Look for a semicolon ; straight after the if (...), or a } that closes too early.'],
  [/^suggest parentheses around assignment used as truth value/, () => 'A single = puts a value into a variable. To compare two values, write ==.'],
  [/^lvalue required as left operand of assignment/, () => 'Only a variable can stand on the left of =. To compare two values, write ==.'],
  [/^no return statement in function returning non-void|^control reaches end of non-void function/, () => 'This function promises to give a value back, but has no return. Add a return, or make the function void.'],
  [/^return-statement with a value, in function returning 'void'/, () => 'A void function gives nothing back. Remove the value after return, or change void to the kind of value, such as int.'],
  [/^invalid conversion from 'const char\*' to '(?:int|char|byte|long|float|double|unsigned[^']*)'/, () => 'A text in double quotes was given where a number or one character is needed. For one character use single quotes: \'a\'.'],
  [/^'([^']+)' does not name a type/, (_clue, [, name]) => (name === 'string' ? 'Capital letters count: the Arduino text type is String.' : `${name} is not a kind of value that C++ knows here. Check the spelling and the capital letters. Code other than declarations must be inside a function.`)],
  [/^(?:multi-character character constant|character constant too long for its type)/, () => "Single quotes hold one character: 'a'. For a text, use double quotes: \"hello\"."],
  [/^expected constructor, destructor, or type conversion before '\(' token/, () => 'This line stands outside every function. Only declarations may stand there: move it into setup() or loop(). If it should be inside one already, a closing brace } comes too early above it.'],
  [/^assignment of read-only variable '([^']+)'/, (_clue, [, name]) => `${name} was made with const, so its value can never change. Take the word const away where it is made, or use another variable.`],
  [/^multiple definition of `([^']+)'/, (_clue, [, name]) => `${name} is made in two of your files. Keep it in one of them. In the other, write extern before it and give it no value, for example: extern int ${/^[A-Za-z_]\w*$/.test(name!) ? name : 'x'};`],
  [/^cannot convert 'String' to '(?:int|long int|float|double)'/, () => 'A String is a text, not a number. To get the number in it, write .toInt() or .toFloat() after its name.'],
  [/^expected '\)' before/, () => 'A closing bracket ) is missing before this place.'],
  [/^expected '\(' before/, () => 'An opening bracket ( is missing before this place.'],
  [/^expected unqualified-id before/, () => 'The compiler expected a name here. Often there is a stray character or a semicolon ; too many just before.'],
  [/^expected primary-expression before/, () => 'Something is missing just before this place: a value, a name, or a closing quote or bracket earlier on.'],
  [/^unused variable '([^']+)'/, (_clue, [, name]) => `The variable ${name} is made but never used. This is allowed; remove it if you do not need it.`],
  // The assembler's own (avr-as 2.26).
  [/^unknown opcode `([^']+)'/, (_clue, [, name]) => `The chip has no instruction called ${name}. Check the spelling. A label needs a colon after its name: ${name}:`],
  [/^register number above 15 required/, () => 'This instruction works only with the registers r16 to r31. Use one of those.'],
  [/^(?:`,' required|garbage at end of line)/, () => 'The assembler did not expect this. Two values after an instruction have a comma between them, and a remark begins with a semicolon ;.'],
  [/^(?:operand out of range|constant value required|number must be)/, () => 'This value does not fit the instruction. Look up which values it takes: ldi takes 0 to 255, and sbi and cbi take an address up to 0x1F and a bit from 0 to 7.'],
  [/text section exceeds available space in board/, () => 'The program is too big for this board. Remove libraries you do not need, or choose a board with more program space.'],
  [/data section exceeds available space in board/, () => 'The program needs more memory (RAM) than this board has. Make arrays smaller, and wrap fixed texts in F(), as in Serial.println(F("hello")).'],
];

/** One edit apart, or the same but for capitals: near enough to offer. */
function near(a: string, b: string): boolean {
  if (a.toLowerCase() === b.toLowerCase()) return true;
  if (Math.abs(a.length - b.length) > 1 || Math.min(a.length, b.length) < 3) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  let j = 0;
  while (j < a.length - i && j < b.length - i && a[a.length - 1 - j] === b[b.length - 1 - j]) j++;
  return Math.max(a.length, b.length) - i - j <= 1;
}

/** Undefined when we do not know this kind of mistake: better no hint than a wrong one. */
export function hintFor(clue: Clue): string | undefined {
  for (const [pattern, hint] of RULES) {
    const found = pattern.exec(clue.text);
    if (found) return hint(clue, found);
  }
  return undefined;
}
