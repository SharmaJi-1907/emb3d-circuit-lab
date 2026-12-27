import { expect, it } from 'vitest';
import { hintFor } from '../src/index.ts';

const hint = (text: string, more: { notes?: string[]; line?: number; column?: number; source?: string } = {}): string | undefined =>
  hintFor({ text, notes: more.notes ?? [], line: more.line ?? 1, column: more.column ?? 1, source: more.source });

// Every message here is what avr-gcc 7.3.0 really said about a sketch with that mistake (see test/samples).
it('says on which line the semicolon is missing', () => {
  const source = 'void setup() {\n  pinMode(13, OUTPUT)\n\n  // then\n  Serial.begin(9600);\n}\n';
  expect(hint("expected ';' before 'Serial'", { line: 5, column: 3, source })).toBe('A semicolon ; is missing at the end of line 2. Every statement ends with one.');
  expect(hint("expected ',' or ';' before 'void'", { line: 2, column: 1, source: 'int led = 13\nvoid setup() {}' })).toContain('end of line 1');
  // In the middle of a line the place is on that line itself.
  expect(hint("expected ';' before 'x'", { line: 1, column: 9, source: 'int a = 1 x;' })).toContain('just before this place');
  expect(hint("expected ';' before 'x'")).toContain('just before this place');
});

it('tells wrong capitals from an unknown name', () => {
  expect(hint("'digitalwrite' was not declared in this scope", { notes: ["suggested alternative: 'digitalWrite'"] })).toBe('Capital letters count: write digitalWrite, not digitalwrite.');
  expect(hint("'HIGHH' was not declared in this scope", { notes: ["suggested alternative: 'HIGH'"] })).toBe('Anu does not know the name HIGHH. Did you mean HIGH?');
  // The compiler's own guess for "foo" was "feof". That would only confuse.
  expect(hint("'foo' was not declared in this scope", { notes: ["suggested alternative: 'feof'"] })).toContain('The name foo is not known here');
  expect(hint("'x' was not declared in this scope")).toContain('int x = 0;');
  expect(hint("'class HardwareSerial' has no member named 'Println'; did you mean 'println'?")).toBe('Capital letters count: write println, not Println.');
  expect(hint("'string' does not name a type")).toContain('String');
});

it('never tells a beginner to declare what the Arduino language has, or what a library makes', () => {
  const at = (source: string, name: string, line = 1): string => hint(`'${name}' was not declared in this scope`, { source, line, column: source.split('\n')[line - 1]!.indexOf(name) + 1 })!;
  expect(at('digitalWrite(13, high);', 'high')).toBe('Capital letters count: write HIGH, not high.');
  expect(at('pinMode(3, output);', 'output')).toBe('Capital letters count: write OUTPUT, not output.');
  expect(at('  digitalWrite(pin, HIGH);', 'digitalWrite')).toContain('#include <Arduino.h>');
  expect(at('  Servo arm;', 'Servo')).toContain('#include <Servo.h>');
  expect(at('  blink(3);', 'blink')).toContain('There is no function called blink here');
  expect(at('  arm.attach(9);', 'arm')).toContain('made above this line');
  expect(at('  delay(x);', 'x')).toContain('int x = 0;');
  for (const [source, name] of [['  Servo arm;', 'Servo'], ['  blink(3);', 'blink'], ['  arm.attach(9);', 'arm'], ['f(high);', 'high']] as const) expect(at(source, name)).not.toContain(' = 0;');
});

it.each([
  ["expected '}' at end of input", 'closing brace } is missing'],
  ["expected declaration before '}' token", 'one closing brace } too many'],
  ["a function-definition is not allowed here before '{' token", 'closing brace } is missing above'],
  ['Servoo.h: No such file or directory', 'The file Servoo.h was not found'],
  ["stray '\\342' in program", 'curly quote'],
  ['missing terminating " character', 'never closed'],
  ["undefined reference to `setup'", 'void setup() { }'],
  ["undefined reference to `helper()'", 'its code was not found'],
  ["redefinition of 'int a'", 'int a is made twice'],
  ["conflicting declaration 'float b'", 'made twice'],
  ["too few arguments to function 'void g(int)'", 'Too few values'],
  ["'else' without a previous 'if'", 'has no if before it'],
  ['suggest parentheses around assignment used as truth value [-Wparentheses]', 'write =='],
  ['no return statement in function returning non-void [-Wreturn-type]', 'has no return'],
  ["return-statement with a value, in function returning 'void' [-fpermissive]", 'gives nothing back'],
  ['multi-character character constant [-Wmultichar]', 'Single quotes hold one character'],
  ["invalid conversion from 'const char*' to 'int' [-fpermissive]", 'double quotes'],
  ["expected primary-expression before 'void'", 'Something is missing'],
  ['character constant too long for its type', 'Single quotes hold one character'],
  ["expected constructor, destructor, or type conversion before '(' token", 'outside every function'],
  ["assignment of read-only variable 'led'", 'made with const'],
  ['multiple definition of `count\'', 'made in two of your files'],
  ["cannot convert 'String' to 'int' in initialization", '.toInt()'],
  ["unused variable 'unused' [-Wunused-variable]", 'never used'],
  ['text section exceeds available space in board', 'too big for this board'],
  ['data section exceeds available space in board', 'F()'],
])('knows: %s', (message, part) => {
  expect(hint(message)).toContain(part);
});

it('says nothing when it does not know the mistake', () => {
  expect(hint("size of array 'big' is too large")).toBeUndefined();
  expect(hint('')).toBeUndefined();
});
