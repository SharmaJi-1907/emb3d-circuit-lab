// Saving a project folder so that a crash or a power cut never leaves half a file. Runs in the main process, not the window.
import { createHash, randomBytes } from 'node:crypto';
import { constants, type Stats } from 'node:fs';
import { lstat, mkdir, open, opendir, rename, rm, rmdir, stat, unlink } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import type { ProjectFiles } from '@anu/contract';
import { CIRCUIT_FILE, PROJECT_FILE } from './files.ts';
import { byName, isSketchName, MAX_SKETCH_FILE_BYTES, MAX_SKETCH_FILES, SKETCH_FOLDER, sketchNameOf, sketchPath, sketchSizeProblem, utf8Bytes } from './sketch.ts';

/** The only files we read and write in a project folder, beside the code files in `sketch`. */
export const PROJECT_FILES: readonly string[] = [CIRCUIT_FILE, PROJECT_FILE];
/** Our own corner of the project folder: unsaved work. Git leaves it out. */
export const HIDDEN = '.anu';
const AUTOSAVE = 'autosave.json';
const MAX_BYTES = 64 * 1024 * 1024;

export class DiskProblem extends Error {
  readonly reason: 'changed-on-disk' | 'failed';
  constructor(text: string, reason: 'changed-on-disk' | 'failed' = 'failed') {
    super(text);
    this.reason = reason;
  }
}

const code = (error: unknown): string | undefined => (error as NodeJS.ErrnoException | undefined)?.code;
/** For a look at something that need not be there. */
const missing = (error: unknown): null => {
  if (code(error) === 'ENOENT') return null;
  throw error;
};

/** A swap or a removal has to reach the disk too. Not every system lets a folder be opened for that. */
async function flush(folder: string): Promise<void> {
  const dir = await open(folder, 'r').catch(() => null);
  await dir?.sync().catch(() => {});
  await dir?.close();
}

/**
 * Writes every file beside its old one, makes sure all reached the disk, and only then swaps them. When something
 * goes wrong while writing, all the old files are still there and whole. A name may lead into a folder that is there.
 */
export async function writeSafely(folder: string, files: ProjectFiles): Promise<void> {
  const ready: { temporary: string; target: string }[] = [];
  try {
    for (const [name, text] of Object.entries(files)) {
      const target = join(folder, name);
      const temporary = join(dirname(target), `.${basename(target)}.${randomBytes(4).toString('hex')}.tmp`);
      const old = await stat(target).catch(() => null);
      const file = await open(temporary, 'wx');
      ready.push({ temporary, target });
      try {
        await file.writeFile(text, 'utf8');
        // A file that only its owner may read stays that way.
        if (old) await file.chmod(old.mode & 0o777);
        await file.sync();
      } finally {
        await file.close();
      }
    }
    for (const { temporary, target } of ready) await rename(temporary, target);
  } catch (error) {
    for (const { temporary } of ready) await rm(temporary, { force: true }).catch(() => {});
    throw error;
  }
  for (const changed of new Set(ready.map(({ target }) => dirname(target)))) await flush(changed);
}

async function readText(path: string): Promise<string | undefined> {
  const refused = (): DiskProblem => new DiskProblem(`${basename(path)} is not a file Anu can open.`);
  // A project from somebody else may hold a link here, which would lead to a file of the user's. A pipe is not waited for.
  const file = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK).catch((error: unknown) => {
    if (code(error) === 'ELOOP') throw refused();
    return missing(error);
  });
  if (!file) return undefined;
  try {
    const info = await file.stat();
    if (!info.isFile() || info.size > MAX_BYTES) throw refused();
    return await file.readFile('utf8');
  } finally {
    await file.close();
  }
}

/**
 * The names of the code files in a project, sorted, or null when it has no `sketch` folder. Whatever else lies in that
 * folder is not ours: it is not read, not written and not removed. More than `most` names are refused.
 */
async function codeNames(folder: string, most: number): Promise<string[] | null> {
  const dir = join(folder, SKETCH_FOLDER);
  const info = await lstat(dir).catch(missing);
  if (!info) return null;
  // A folder from somebody else may hold a link here. Following it would read and write outside the project.
  if (!info.isDirectory()) throw new DiskProblem(`${SKETCH_FOLDER} in this project is not an ordinary folder.`);
  const names: string[] = [];
  for await (const entry of await opendir(dir)) {
    if (!isSketchName(entry.name)) continue;
    names.push(entry.name);
    if (names.length > most) throw new DiskProblem(`A project can have ${MAX_SKETCH_FILES} code files at most, and this ${SKETCH_FOLDER} folder holds more.`);
  }
  return names.sort();
}

const notAFile = (name: string): DiskProblem => new DiskProblem(`${sketchPath(name)} is not an ordinary file, so Anu leaves it alone.`);

/** What is in the place of a code file: nothing (null), or an ordinary file. Anything else, such as a link, is refused. */
async function codeFile(dir: string, name: string): Promise<Stats | null> {
  const info = await lstat(join(dir, name)).catch(missing);
  if (info && !info.isFile()) throw notAFile(name);
  return info;
}

/** The text of a code file that `codeFile` has seen. Bytes that are not UTF-8 become replacement marks. */
async function readCode(dir: string, name: string): Promise<string> {
  // A link put there since the look is not followed, and a pipe is not waited for. Windows has neither of these two flags.
  const file = await open(join(dir, name), constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK).catch((error: unknown) => {
    throw code(error) === 'ELOOP' ? notAFile(name) : error;
  });
  try {
    const info = await file.stat();
    if (!info.isFile()) throw notAFile(name);
    const problem = sketchSizeProblem([[sketchPath(name), info.size]]);
    if (problem) throw new DiskProblem(problem);
    return (await file.readFile()).toString('utf8');
  } finally {
    await file.close();
  }
}

/** The code files among some project files, as the disk would hold them, sorted. */
const codeOf = (files: ProjectFiles): [string, string][] =>
  Object.entries(files)
    // Half a character cannot be stored. The disk gives a replacement mark back, so the fingerprint has to expect one.
    .flatMap(([path, text]): [string, string][] => (sketchNameOf(path) === undefined ? [] : [[sketchNameOf(path)!, text.toWellFormed()]]))
    .sort(byName);

/** A fingerprint of what is on disk, to notice that another program changed it. */
export const stampOf = (files: ProjectFiles): string =>
  createHash('sha256').update(JSON.stringify([...PROJECT_FILES.map((name) => files[name] ?? null), ...codeOf(files)])).digest('hex');

export async function readProject(folder: string): Promise<{ files: Record<string, string>; stamp: string }> {
  const files: Record<string, string> = {};
  for (const name of PROJECT_FILES) {
    const text = await readText(join(folder, name));
    if (text !== undefined) files[name] = text;
  }
  const dir = join(folder, SKETCH_FOLDER);
  for (const name of (await codeNames(folder, MAX_SKETCH_FILES)) ?? []) {
    if (await codeFile(dir, name)) files[sketchPath(name)] = await readCode(dir, name);
  }
  // Measured as text, which is what the window gets: bytes that were not UTF-8 have grown.
  const problem = sketchSizeProblem(codeOf(files).map(([name, text]) => [sketchPath(name), utf8Bytes(text)]));
  if (problem) throw new DiskProblem(problem);
  return { files, stamp: stampOf(files) };
}

/**
 * Saves into a folder, which is made if needed. `expected` is the stamp from the last read or save; when the disk
 * holds something else, nothing is written. Leave it out to overwrite. Answers with the new stamp.
 */
export async function saveProject(folder: string, files: ProjectFiles, expected?: string): Promise<string> {
  for (const [name, text] of Object.entries(files)) {
    const fine = PROJECT_FILES.includes(name) || (sketchNameOf(name) !== undefined && typeof text === 'string');
    if (!fine) throw new DiskProblem(`Anu does not write "${name}".`);
  }
  const wanted = codeOf(files);
  const problem = sketchSizeProblem(wanted.map(([name, text]) => [sketchPath(name), utf8Bytes(text)]));
  if (problem) throw new DiskProblem(problem);
  if (expected !== undefined && (await readProject(folder)).stamp !== expected)
    throw new DiskProblem('Another program changed this project after you opened it.', 'changed-on-disk');
  await mkdir(folder, { recursive: true });
  const dir = join(folder, SKETCH_FOLDER);
  // Everything is looked at before anything is written, so that a refusal leaves the folder as it was.
  const before = await codeNames(folder, MAX_SKETCH_FILES);
  const changed: [string, string][] = [];
  for (const [name, text] of wanted) {
    const old = before && (await codeFile(dir, name));
    // A file that already says this is left alone. One that was not UTF-8 and was not edited keeps its bytes that way.
    const same = old && old.size <= MAX_SKETCH_FILE_BYTES && (await readCode(dir, name)) === text;
    if (!same) changed.push([sketchPath(name), text]);
  }
  if (!before && wanted.length) await mkdir(dir);
  let removed = false;
  try {
    // The code first, anu.json last: a new folder becomes a project only when anu.json arrives, and by then it is complete.
    await writeSafely(folder, Object.fromEntries([...changed, ...PROJECT_FILES.flatMap((name) => (files[name] === undefined ? [] : [[name, files[name]]]))]));
    removed = await removeOldCode(folder, new Set(wanted.map(([name]) => name)));
  } finally {
    // An empty folder for code would only be in the way. One with anything in it is refused by the system and stays.
    await rmdir(dir).catch(() => {});
  }
  if (removed) for (const touched of [dir, folder]) await flush(touched);
  return stampOf(files);
}

/**
 * Removes the code files that are no longer in the project: the user deleted or renamed them in Anu. Only ordinary
 * files with a code file's name go. Answers whether any did.
 */
async function removeOldCode(folder: string, wanted: ReadonlySet<string>): Promise<boolean> {
  const dir = join(folder, SKETCH_FOLDER);
  // The old files and the new ones together, at the most.
  const now = (await codeNames(folder, 2 * MAX_SKETCH_FILES)) ?? [];
  let removed = false;
  for (const name of now) {
    if (wanted.has(name) || !(await lstat(join(dir, name)).catch(missing))?.isFile()) continue;
    const renamed = [...wanted].find((other) => other.toLowerCase() === name.toLowerCase());
    // Where capital letters do not count (Windows, macOS), blink.h renamed to Blink.h is still one file under its old
    // name. Removing it would lose the code, so it gets its new name instead.
    if (renamed !== undefined && !now.includes(renamed)) await rename(join(dir, name), join(dir, renamed));
    else await unlink(join(dir, name));
    removed = true;
  }
  return removed;
}

/** Whether something is already here that saving would replace, so that "save as" can ask first. */
export async function holdsProject(folder: string): Promise<boolean> {
  for (const name of [...PROJECT_FILES, SKETCH_FOLDER]) if (await lstat(join(folder, name)).catch(() => null)) return true;
  return false;
}

/** A folder from somebody else may hold a link in place of our corner. Following it would write outside the project. */
async function corner(folder: string): Promise<string> {
  const hidden = join(folder, HIDDEN);
  const info = await lstat(hidden).catch(() => null);
  if (info && !info.isDirectory()) throw new DiskProblem(`${HIDDEN} in this project is not an ordinary folder.`);
  return hidden;
}

/** Unsaved work goes to its own file and never over the project. `folder` is the project or our own data folder. */
export async function writeAutosave(folder: string, files: ProjectFiles): Promise<void> {
  const hidden = await corner(folder);
  // Not the folders above it: a project that was moved away must not come back as an empty one.
  await mkdir(hidden).catch((error: unknown) => {
    if (code(error) !== 'EEXIST') throw error;
  });
  await writeSafely(hidden, { [AUTOSAVE]: JSON.stringify(files) });
  if ((await readText(join(hidden, '.gitignore'))) === undefined) await writeSafely(hidden, { '.gitignore': '*\n' });
}

export async function readAutosave(folder: string): Promise<ProjectFiles | undefined> {
  const text = await readText(join(await corner(folder), AUTOSAVE));
  if (text === undefined) return undefined;
  try {
    const json: unknown = JSON.parse(text);
    if (typeof json !== 'object' || json === null) return undefined;
    const files = Object.entries(json).filter(([name, value]) => (PROJECT_FILES.includes(name) || sketchNameOf(name) !== undefined) && typeof value === 'string');
    return files.length ? (Object.fromEntries(files) as Record<string, string>) : undefined;
  } catch {
    return undefined;
  }
}

/** Only after a save, or when the user said to throw it away. */
export async function dropAutosave(folder: string): Promise<void> {
  await unlink(join(await corner(folder), AUTOSAVE)).catch((error: unknown) => {
    if (code(error) !== 'ENOENT') throw error;
  });
}
