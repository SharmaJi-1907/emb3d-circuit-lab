// Puts the user's files on a board with MicroPython, over its serial port, as an editor on a computer does it.
import type { BoardCore } from '../../vendor/bredbord/index.js';

export interface PythonFile {
  readonly name: string;
  readonly text: string;
}

/** What starts by itself. */
export const MAIN = 'main.py';
/** How long the chip runs at a time, µs of its own time, and how long the computer works on it before it looks at other things, ms. */
const [SLICE, WORK_MS] = [1000, 8];
/** How long the board may take for an answer, µs of its own time. */
const PATIENCE = 10e6;
/** Bytes of a file in one go. The board has little memory for what it is told. */
const PIECE = 1024;
const NAME = /^[\w-][\w.-]*(\/[\w-][\w.-]*)*$/;

/** The keys of MicroPython's "raw" prompt: stop what runs, go there, and do what was typed. */
const [STOP, RAW, DO] = ['\x03', '\x01', '\x04'];

const BACKSLASH = 0x5c;
const QUOTE = 0x27;
/** Python's way to write these bytes. */
const literal = (bytes: Uint8Array): string =>
  `b'${Array.from(bytes, (b) => (b >= 0x20 && b < 0x7f && b !== BACKSLASH && b !== QUOTE ? String.fromCharCode(b) : `\\x${b.toString(16).padStart(2, '0')}`)).join('')}'`;

/** Saves `files` on `chip`, which has MicroPython in its flash and no power yet. Throws an Error that says why it did not work. */
export async function saveFiles(chip: BoardCore, files: readonly PythonFile[], signal: AbortSignal): Promise<void> {
  if (!files.some((f) => f.name === MAIN)) throw new Error(`there is no ${MAIN}, the file that a board with Python starts`);
  const wrong = files.find((f) => !NAME.test(f.name));
  if (wrong) throw new Error(`a board cannot take a file called “${wrong.name}”. Use only letters, numbers, - and _ in its name`);

  const text = new TextDecoder();
  let said = '';
  let worked = performance.now();
  const go = async (): Promise<void> => {
    chip.run(SLICE);
    said += text.decode(chip.said(), { stream: true });
    if (chip.fault) throw new Error(chip.fault);
    if (performance.now() - worked < WORK_MS) return;
    await new Promise((resolve) => setTimeout(resolve));
    signal.throwIfAborted();
    worked = performance.now();
  };
  /** Runs on until the board has said `what`, and gives all that it said. */
  const hear = async (what: string): Promise<string> => {
    const until = chip.now() + PATIENCE;
    while (!said.includes(what)) {
      if (chip.now() > until) throw new Error('Python on the board did not answer');
      await go();
    }
    const all = said;
    said = '';
    return all;
  };
  const type = async (what: string): Promise<void> => {
    for (const byte of new TextEncoder().encode(what)) while (!chip.put(byte)) await go();
  };
  /** Has the board do some Python. */
  const run = async (code: string): Promise<void> => {
    await type(code + DO);
    // It answers: OK, what was printed, 4, the error if there was one, 4, ">".
    const error = (await hear('\x04>')).split('\x04')[1]?.trim().split('\n').at(-1);
    if (error) throw new Error(/ENOSPC|Errno 28/.test(error) ? 'the files are too big for the memory of the board' : `the board could not save the files (${error})`);
  };

  chip.power();
  await hear('>>> ');
  await type(`\r${STOP}${STOP}${RAW}`);
  await hear('exit\r\n>');
  const folders = new Set(files.flatMap(({ name }) => name.split('/').slice(0, -1).map((_, i, all) => all.slice(0, i + 1).join('/'))));
  if (folders.size) await run(`import os\n${[...folders].map((f) => `os.mkdir('${f}')`).join('\n')}`);
  for (const { name, text: content } of files) {
    const bytes = new TextEncoder().encode(content);
    await run(`f=open('${name}','wb')`);
    for (let at = 0; at < bytes.length; at += PIECE) await run(`f.write(${literal(bytes.subarray(at, at + PIECE))})`);
    await run('f.close()');
  }
}
