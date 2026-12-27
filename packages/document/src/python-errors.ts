// What MicroPython says when a program stops with an error, read for the window: the file, the line, and what to do.
import type { BuildIssue } from '@anu/contract';

const RULES: readonly (readonly [pattern: RegExp, hint: (found: RegExpExecArray) => string])[] = [
  [/^NameError: name '([^']+)' isn't defined/, ([, name]) => `The name ${name} is not known here. Check the spelling and the capital letters. If it comes from a module, import it at the top.`],
  [/^IndentationError/, () => 'The spaces at the start of this line do not fit the lines around it. Lines that belong together begin at the same column.'],
  [/^SyntaxError/, () => 'Python cannot read this line. Look for a missing colon : after if, while, for or def, for missing spaces before a line that belongs to one of them, or for a bracket or quote that is not closed, here or on the line above.'],
  [/^ImportError: no module named '([^']+)'/, ([, name]) => `There is no module called ${name} on the board. Check the spelling, or add ${name}.py to the project.`],
  [/^AttributeError: .* has no attribute '([^']+)'/, ([, name]) => `There is no ${name} here. Check the spelling and the capital letters.`],
  [/^TypeError: function takes (\d+) positional arguments but (\d+) were given/, ([, wants, got]) => `This function takes ${wants} values, and ${got} were given.`],
  [/^TypeError: unsupported types/, () => 'These two kinds of value cannot be used together. To put a number into a text, write str(number).'],
  [/^ZeroDivisionError/, () => 'Something is divided by zero here.'],
  [/^IndexError/, () => 'The list is shorter than this place in it. The first place is 0.'],
  [/^MemoryError/, () => 'The board has no memory left. Keep fewer or smaller lists and texts.'],
  [/^ValueError: invalid pin/, () => 'The board has no pin with that name or number.'],
];

/** Undefined when we do not know this kind of mistake. */
export function pythonHint(error: string): string | undefined {
  for (const [pattern, hint] of RULES) {
    const found = pattern.exec(error);
    if (found) return hint(found);
  }
  return undefined;
}

/**
 * The error at the end of a traceback, at the innermost line that is in one of the user's files. A program that was
 * sent to the board and not kept there is called `<stdin>` in a traceback: that is `main.py`. Null: it holds no error.
 */
export function pythonError(traceback: string, files: ReadonlySet<string>): BuildIssue | null {
  const lines = traceback.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  const text = lines.at(-1);
  // The user stopped it, or the program ended itself: no mistake.
  if (text === undefined || !/^[A-Za-z_][\w.]*(:|$)/.test(text) || /^(KeyboardInterrupt|SystemExit)\b/.test(text)) return null;
  let at: { file: string; line: number } | undefined;
  for (const line of lines) {
    const found = /^File "([^"]+)", line (\d+)/.exec(line);
    if (!found) continue;
    const name = found[1] === '<stdin>' || found[1] === '<string>' ? 'main.py' : found[1]!.replace(/^\//, '');
    if (files.has(name)) at = { file: name, line: Number(found[2]) };
  }
  const hint = pythonHint(text);
  return { level: 'error', file: at?.file ?? null, line: at?.line ?? 0, column: 1, text: text.slice(0, 600), ...(hint === undefined ? {} : { hint }) };
}
