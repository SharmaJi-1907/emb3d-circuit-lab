// Turns what arduino-cli says about a build into issues the window can show: file names as in the sketch, no real paths.
import { isAbsolute, normalize, relative, sep } from 'node:path';
import type { BuildIssue } from '@anu/contract';
import { MAIN_SKETCH, mainOf } from '@anu/document';
import { hintFor } from './hints.ts';

const MAX_ISSUES = 200;
const MAX_TEXT = 600;

type Json = Record<string, unknown>;
const isObject = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v);
const text = (v: unknown): string => (typeof v === 'string' ? v : '');
const whole = (v: unknown): number => (typeof v === 'number' && Number.isSafeInteger(v) && v > 0 ? v : 0);

export interface Where {
  /** The folder the sketch was written to for this build. */
  readonly folder: string;
  readonly sketch: ReadonlyMap<string, string>;
  readonly hide: (text: string) => string;
  /** Files that were built with one line more at their top than the user wrote. */
  readonly shifted?: ReadonlySet<string>;
}

/** The file's name in the sketch, or null when it is not one of the sketch's files. */
function nameIn(where: Where, path: string): string | null {
  if (!path) return null;
  const name = relative(where.folder, path);
  return !name.includes(sep) && !name.startsWith('..') && where.sketch.has(name) ? name : null;
}

const short = (s: string): string => (s.length > MAX_TEXT ? `${s.slice(0, MAX_TEXT)}…` : s);
const firstLine = (s: string): string => s.split('\n', 1)[0]!.trim();

/** Without a main() of the user's own, Arduino's is taken, and that one looks for setup() and loop(). */
const noMain = (said: string, { sketch }: Where): string | undefined =>
  /`(setup|loop)'/.test(said) && !sketch.has(MAIN_SKETCH)
    ? `The program has no place to begin. In C or C++, write  int main(void) { … }  in ${mainOf(sketch.keys())}. In assembly, write the label  main:  and the line  .global main  above it.`
    : undefined;

/** `result` is what `arduino-cli compile --json` printed. */
export function issuesOf(result: Json, where: Where): BuildIssue[] {
  const issues: BuildIssue[] = [];
  const seen = new Set<string>();
  /** The lines with a character that C++ does not know. */
  const strange = new Set<string>();
  const add = (issue: BuildIssue): void => {
    const key = JSON.stringify([issue.level, issue.file, issue.line, issue.column, issue.text]);
    if (seen.has(key) || issues.length >= MAX_ISSUES) return;
    seen.add(key);
    issues.push(issue);
  };
  const builder = isObject(result.builder_result) ? result.builder_result : {};
  for (const item of Array.isArray(builder.diagnostics) ? builder.diagnostics : []) {
    if (!isObject(item)) continue;
    const severity = text(item.severity);
    const level = severity === 'ERROR' || severity === 'FATAL' ? 'error' : severity === 'WARNING' ? 'warning' : undefined;
    if (!level) continue;
    const file = nameIn(where, text(item.file));
    // A warning inside a board pack or a library is not the beginner's to fix.
    if (level === 'warning' && file === null) continue;
    const said = firstLine(text(item.message));
    const [line, column] = file === null ? [0, 0] : [Math.max(0, whole(item.line) - (where.shifted?.has(file) ? 1 : 0)), whole(item.column)];
    const notes = (Array.isArray(item.notes) ? item.notes : []).map((note) => (isObject(note) ? firstLine(text(note.message)) : ''));
    // A curly quote is three strange characters to the compiler, and what stands in the quotes is no name.
    const here = `${file}:${line}`;
    if (/^stray '/.test(said) && file !== null) {
      if (strange.has(here)) continue;
      strange.add(here);
    }
    const hint =
      strange.has(here) && /was not declared in this scope/.test(said)
        ? 'This comes from the strange character on the same line. Mend that one first.'
        : hintFor({ text: said, notes, line, column, source: file === null ? undefined : where.sketch.get(file) });
    // An error somewhere else still says where, without the folders above it.
    const path = text(item.file);
    const place = file === null && path ? `${where.hide(isAbsolute(path) ? normalize(path) : path)}${whole(item.line) ? `:${whole(item.line)}` : ''}: ` : '';
    add({ level, file, line, column, text: short(where.hide(`${place}${said}`)), ...(hint === undefined ? {} : { hint }) });
  }
  // The compiler gives a text that is never closed as a warning and as an error, at the same place.
  const told = new Set(issues.filter((i) => i.level === 'error').map((i) => `${i.file}:${i.line}:${i.column}:${i.text}`));
  const once = issues.filter((i) => i.level === 'error' || !told.has(`${i.file}:${i.line}:${i.column}:${i.text}`));
  issues.splice(0, issues.length, ...once);
  // The assembler and the step that joins the compiled files do not give their errors as data, only as text.
  for (const raw of text(result.compiler_err).split('\n')) {
    const found = /^(.+\.S):(\d+): (Error|Warning): (.+)$/.exec(raw.trim());
    const file = found && nameIn(where, found[1]!);
    if (!found || file === null) continue;
    const hint = hintFor({ text: found[4]!, notes: [], line: Number(found[2]), column: 1, source: where.sketch.get(file) });
    add({ level: found[3] === 'Error' ? 'error' : 'warning', file, line: Number(found[2]), column: 1, text: short(where.hide(found[4]!)), ...(hint === undefined ? {} : { hint }) });
  }
  for (const raw of text(result.compiler_err).split('\n')) {
    const found = /(undefined reference to `[^']+'|multiple definition of `[^']+')/.exec(raw);
    if (!found) continue;
    const hint = noMain(found[1]!, where) ?? hintFor({ text: found[1]!, notes: [], line: 0, column: 0, source: undefined });
    add({ level: 'error', file: null, line: 0, column: 0, text: found[1]!, ...(hint === undefined ? {} : { hint }) });
  }
  if (result.success !== true && !issues.some((issue) => issue.level === 'error')) {
    const said = short(where.hide(text(result.error).replace(/^Error during build: /, '').trim()));
    // Only what we know to be about the code, such as a program that is too big. Anything else is told as the build's own text.
    const hint = hintFor({ text: said, notes: [], line: 0, column: 0, source: undefined });
    if (hint !== undefined) add({ level: 'error', file: null, line: 0, column: 0, text: said, hint });
  }
  return issues;
}

/** How much of the board's two kinds of memory the program uses. Zero when arduino-cli did not say. */
export function sizesOf(result: Json): { flash: { used: number; of: number }; memory: { used: number; of: number } } {
  const builder = isObject(result.builder_result) ? result.builder_result : {};
  const section = (name: string): { used: number; of: number } => {
    const found = (Array.isArray(builder.executable_sections_size) ? builder.executable_sections_size : []).find((s) => isObject(s) && s.name === name);
    return isObject(found) ? { used: whole(found.size), of: whole(found.max_size) } : { used: 0, of: 0 };
  };
  return { flash: section('text'), memory: section('data') };
}
