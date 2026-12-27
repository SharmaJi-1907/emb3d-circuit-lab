// Builds the user's code with arduino-cli, in Anu's own folder, and answers with what a beginner can use.
import { randomUUID } from 'node:crypto';
import { mkdir, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';
import type { BoardId, BuildIssue, BuildResult, CodeEvent, DebugInfo } from '@anu/contract';
import { isSketchName, languageOf, MAIN_SKETCH, mainOf, sketchSizeProblem, utf8Bytes, whyNot } from '@anu/document';
import { hider, readJson, type Cli } from './cli.ts';
import { canDebug, DEBUG_PROPERTIES, debugInfoOf, getsLine, UNOPTIMISED } from './debug.ts';
import { Bad } from './debug-elf.ts';
import { issuesOf, sizesOf } from './issues.ts';
import type { Work } from './work.ts';

const BOARD = /^[A-Za-z0-9_][A-Za-z0-9_.-]*(?::[A-Za-z0-9_][A-Za-z0-9_.-]*){2}(?::[A-Za-z0-9_.=,-]+)?$/;
/** Such as `arduino:avr:uno`, with the board's options after a fourth colon. */
export const isBoard = (board: unknown): board is BoardId => typeof board === 'string' && board.length <= 200 && BOARD.test(board);

export const NO_TOOLS = 'The build tools (arduino-cli) are not on this computer yet.';
const MAX_HEX = 8 * 1024 * 1024;
const MAX_ELF = 16 * 1024 * 1024;
const MAX_UF2 = 16 * 1024 * 1024;

/** The kinds of file arduino-cli builds. The others of a project (Python, Rust) are never given to it. */
const BUILT = /\.(ino|h|c|cpp|S)$/;
/** Whether a board's chip takes Intel HEX, and is one that Anu may have a virtual board for. */
const takesHex = (board: BoardId): boolean => /^[^:]+:avr:/.test(board);
/** Whether the pack makes a file for the board's own drive. */
const takesUf2 = (board: BoardId): boolean => /^[^:]+:(mbed_)?rp2040:/.test(board);

/**
 * Files that some packs hand to the compiler as options: `build_opt.h` (esp32 3.3.12 and STM32, in their platform.txt),
 * and `<sketch>.globals.h` (esp8266). An option can start any program.
 */
const OPTIONS = /^build[_.]opt|\.globals\.h$/i;

/** What is wrong with the code as a whole, in plain words. Undefined when it can be built. */
export function sketchProblem(sketch: ReadonlyMap<string, string>): string | undefined {
  const main = mainOf(sketch.keys());
  if (main === undefined) return `There is no code to build yet: the main file, such as ${MAIN_SKETCH}, is missing.`;
  if (main === 'main.py') return 'A Python program is not built: the board reads it as it is. It needs MicroPython on the board.';
  const options = [...sketch.keys()].find((name) => OPTIONS.test(name));
  if (options !== undefined) return `Anu does not build a project with ${options}. For some boards that file is no code: it gives orders to the build tools, and they can run any program on this computer.`;
  for (const [name, text] of sketch) if (!isSketchName(name) || typeof text !== 'string') return 'One of the code files has a name Anu does not build.';
  return sketchSizeProblem([...sketch].map(([name, text]) => [name, utf8Bytes(text)]));
}

const failed = (reason: Extract<BuildResult, { ok: false }>['reason'], text: string, issues: readonly BuildIssue[] = []): BuildResult => ({ ok: false, reason, issues, text });

/** A file the build made, or undefined when there is none or it is bigger than it can rightly be. */
async function readUpTo(path: string, most: number): Promise<Buffer | undefined> {
  const size = await stat(path).then((info) => info.size, () => undefined);
  return size !== undefined && size <= most ? readFile(path) : undefined;
}

/**
 * arduino-cli builds in a copy of the sketch, keeps it to be quicker the next time, and never takes a file out of it. So
 * a file that the user has deleted or renamed would be built again: after `main.cpp` became `main.c` there would be two
 * main(). What belongs to the files of now stays: `x.cpp`, and `x.cpp.o` and `x.cpp.d` that were made from it.
 */
async function clearOld(copy: string, files: ReadonlyMap<string, string>): Promise<void> {
  for (const name of await readdir(copy).catch(() => [] as string[])) {
    const source = name.replace(/\.(o|d)$/, '');
    if (!files.has(source) && !source.startsWith(`${MAIN_SKETCH}.cpp`)) await rm(join(copy, name), { recursive: true, force: true });
  }
}

export class Builder {
  private readonly cli: Cli;
  private readonly work: Work;
  private readonly tell: (event: CodeEvent) => void;
  private readonly hide: (text: string) => string;
  /** The last good build. `upload` may only use this one. */
  private program: { readonly id: string; readonly board: BoardId } | undefined;

  constructor(cli: Cli, work: Work, tell: (event: CodeEvent) => void) {
    this.cli = cli;
    this.work = work;
    this.tell = tell;
    this.hide = hider(cli.folders);
  }

  /** The folder with the built program, when `program` is the last good build and was built for this board. */
  programFolder(program: string, board: BoardId): string | undefined {
    return this.program && this.program.id === program && this.program.board === board ? this.cli.folders.out : undefined;
  }

  /** `debug`: built to be stopped line by line on a virtual board. Such a build is never the one `programFolder` gives for an upload. */
  async build(sketch: ReadonlyMap<string, string>, board: BoardId, options: { readonly debug?: boolean } = {}): Promise<BuildResult> {
    const language = languageOf(sketch.keys());
    // The same words as where a language is chosen: the board may have been changed since.
    const problem = isBoard(board) ? (sketchProblem(sketch) ?? (language && whyNot(language.id, board))) : 'That is not the name of a board.';
    if (problem !== undefined) return failed('failed', problem);
    if ((await this.cli.path()) === undefined) return failed('no-tools', NO_TOOLS);
    const job = await this.work.begin('build');
    if (typeof job === 'string') return failed('failed', job);
    // The old program is gone as soon as a new build starts, whatever becomes of it.
    this.program = undefined;
    const { folders } = this.cli;
    const debug = options.debug === true && canDebug(board);
    const out = debug ? folders.debug : folders.out;
    const shifted = new Set(debug ? [...sketch.keys()].filter(getsLine) : []);
    try {
      this.tell({ type: 'progress', text: 'Building your code…', share: null });
      // Only the files of this build are in the folder: a file the user deleted must not be built.
      await rm(folders.sketch, { recursive: true, force: true });
      await mkdir(folders.sketch, { recursive: true, mode: 0o700 });
      // arduino-cli wants a sketch.ino. Beside an empty one, a main() of the user's own takes the place of Arduino's.
      const files = new Map([[MAIN_SKETCH, ''], ...[...sketch].filter(([name]) => BUILT.test(name))]);
      for (const [name, text] of files) await writeFile(join(folders.sketch, name), shifted.has(name) ? `${UNOPTIMISED}\n${text}` : text, { flag: 'wx', mode: 0o600 });
      await clearOld(join(out, 'sketch'), files);
      const hex = join(out, `${MAIN_SKETCH}.hex`);
      const elf = join(out, `${MAIN_SKETCH}.elf`);
      const uf2 = join(out, `${MAIN_SKETCH}.uf2`);
      await rm(elf, { force: true });
      await rm(hex, { force: true });
      await rm(uf2, { force: true });
      if (job.stopped) return failed('stopped', 'The build was stopped.');
      const properties = debug ? DEBUG_PROPERTIES.flatMap((property) => ['--build-property', property]) : [];
      const running = await this.cli.run(['compile', '--json', '--no-color', '--fqbn', board, '--warnings', 'more', '--build-path', out, ...properties, '--', folders.sketch]);
      if (!running) return failed('no-tools', NO_TOOLS);
      job.attach(running);
      const ended = await running.done;
      if (ended.stopped || job.stopped) return failed('stopped', 'The build was stopped.');
      if (ended.failed !== undefined) return failed('failed', ended.failed);
      const result = readJson(ended.out);
      if (!result) return failed('failed', this.hide(ended.err.trim().slice(0, 600)) || 'arduino-cli gave an answer Anu could not read.');
      const issues = issuesOf(result, { folder: folders.sketch, sketch, hide: this.hide, shifted });
      if (result.success !== true) {
        const said = typeof result.error === 'string' ? result.error : '';
        if (/platform not installed/i.test(said)) return failed('no-pack', 'The pack for this board is not installed yet.');
        const errors = issues.filter((issue) => issue.level === 'error');
        if (errors.length) return failed('errors', errors.length === 1 ? 'There is 1 error in your code.' : `There are ${errors.length} errors in your code.`, issues);
        return failed('failed', this.hide(said.replace(/^Error during build: /, '').trim().slice(0, 600)) || 'The build failed, and arduino-cli did not say why.', issues);
      }
      const program = takesHex(board) ? ((await readUpTo(hex, MAX_HEX))?.toString('utf8') ?? null) : null;
      if (!debug) {
        const drive = takesUf2(board) ? await readUpTo(uf2, MAX_UF2) : undefined;
        this.program = { id: randomUUID(), board };
        return { ok: true, program: this.program.id, hex: program, ...(drive ? { uf2: new Uint8Array(drive) } : {}), issues, ...sizesOf(result) };
      }
      const info = await this.debugInfo(elf, [folders.sketch, join(out, 'sketch')], sketch, shifted);
      if (!info) return failed('failed', 'The program was built, but Anu could not read what it needs to debug it.', issues);
      // Its ticket is new and nobody keeps it: an upload with it is refused.
      return { ok: true, program: randomUUID(), hex: program, issues, ...sizesOf(result), debug: info };
    } catch (error) {
      return failed('failed', `The build could not be prepared (${(error as NodeJS.ErrnoException).code ?? 'unknown'}).`);
    } finally {
      job.end();
    }
  }

  /** What the debugger needs, read from the program file. `folders` are where the compiler saw the user's files. */
  private async debugInfo(elf: string, folders: readonly string[], sketch: ReadonlyMap<string, string>, shifted: ReadonlySet<string>): Promise<DebugInfo | undefined> {
    const file = await readUpTo(elf, MAX_ELF);
    if (!file) return undefined;
    const nameOf = (path: string): string | null => {
      for (const folder of folders) {
        const name = relative(folder, path);
        if (name && !name.includes(sep) && !name.startsWith('..') && sketch.has(name)) return name;
      }
      return null;
    };
    try {
      return debugInfoOf(file, { nameOf, shifted });
    } catch (error) {
      if (error instanceof Bad) return undefined;
      throw error;
    }
  }
}
