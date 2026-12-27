// The user's code files: which names they may have and how big they may be. The commands, the file format and the disk
// all use these same rules, so a name that one of them accepts is never refused by another.

export const SKETCH_FOLDER = 'sketch';
/** The main file of an Arduino program. */
export const MAIN_SKETCH = 'sketch.ino';
/**
 * What a program can begin with. A project has one main file, and the others can only exist beside it. When there are
 * two of these names, the first in this list is the main file: `main.cpp` beside a `sketch.ino` is an ordinary file.
 */
export const MAIN_FILES = [MAIN_SKETCH, 'main.c', 'main.cpp', 'main.S', 'main.py', 'main.rs'] as const;
export type MainFile = (typeof MAIN_FILES)[number];
export const MAX_SKETCH_FILES = 64;
/** For one file, in bytes as UTF-8. */
export const MAX_SKETCH_FILE_BYTES = 1024 * 1024;
/** For all the files together. */
export const MAX_SKETCH_BYTES = 8 * 1024 * 1024;

const MAX_NAME = 63;
// No folders, no hidden files, no spaces, and only kinds of file that a program for a board is made of. `.S` has a capital: the compiler takes `.s` for something else.
const NAME = /^[A-Za-z0-9_][A-Za-z0-9_.-]*\.(ino|h|c|cpp|S|py|rs)$/;
/** arduino-cli puts all the .ino files together in a file of this name, over the user's own. */
const MADE_BY_BUILD = `${MAIN_SKETCH}.cpp`;
// Windows cannot make a file with one of these names, whatever comes after the first dot.
const DEVICE = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/;

/** A name that looks right, but that Windows or the build keeps for itself. */
export const isTakenName = (name: string): boolean => name.toLowerCase() === MADE_BY_BUILD || DEVICE.test(name.slice(0, name.indexOf('.')).toLowerCase());

export const isSketchName = (name: unknown): name is string =>
  typeof name === 'string' && name.length <= MAX_NAME && NAME.test(name) && !name.includes('..') && !isTakenName(name);

/** The file a program begins with, or undefined when there is none. */
export function mainOf(names: Iterable<string>): MainFile | undefined {
  const all = new Set(names);
  return MAIN_FILES.find((name) => all.has(name));
}

/** Version 1 of the format knew only `sketch.ino` with .ino, .h, .c and .cpp files beside it. An Anu of that time would leave the other files out. */
export function needsVersion2(names: Iterable<string>): boolean {
  const all = [...names];
  return all.some((name) => /\.(S|py|rs)$/.test(name)) || (all.length > 0 && !all.includes(MAIN_SKETCH));
}

/** A code file's name among the project's files. */
export const sketchPath = (name: string): string => `${SKETCH_FOLDER}/${name}`;

/** The other way round: the code file's name, or undefined when this is not a code file. */
export function sketchNameOf(path: string): string | undefined {
  const name = path.startsWith(`${SKETCH_FOLDER}/`) ? path.slice(SKETCH_FOLDER.length + 1) : undefined;
  return isSketchName(name) ? name : undefined;
}

/** How big a text is on disk. */
export const utf8Bytes = (text: string): number => new TextEncoder().encode(text).length;

/** What is wrong with the number or the sizes of some code files, in plain words. Undefined when they fit. */
export function sketchSizeProblem(sizes: readonly (readonly [name: string, bytes: number])[]): string | undefined {
  if (sizes.length > MAX_SKETCH_FILES) return `A project can have ${MAX_SKETCH_FILES} code files at most.`;
  let all = 0;
  for (const [name, bytes] of sizes) {
    if (bytes > MAX_SKETCH_FILE_BYTES) return `${name} is too big. A code file can be 1 MB at most.`;
    all += bytes;
  }
  return all > MAX_SKETCH_BYTES ? 'The code is too big. All the code files together can be 8 MB at most.' : undefined;
}

/** The order code files are kept and written in, so the same project always gives the same files. */
export const byName = (p: readonly [string, unknown], q: readonly [string, unknown]): number => (p[0] < q[0] ? -1 : p[0] > q[0] ? 1 : 0);
