// MicroPython on a real board, over its raw REPL: the way a computer talks to it, without the prompts and the echo that are
// for people. The steps are those of MicroPython's own tool
// (https://docs.micropython.org/en/latest/reference/repl.html#raw-mode-and-raw-paste-mode, tools/mpremote/transport_serial.py 1.29).
// Tested with a pretend board only. Not yet tried on a real one.
import { createHash } from 'node:crypto';
import type { BuildIssue, CodeEvent } from '@anu/contract';
import { isSketchName, pythonError } from '@anu/document';
import type { Flow } from './flow.ts';
import type { Line } from './line.ts';

/** All that is needed of a line: a test puts a simulated chip in its place. */
export type PythonLine = Pick<Line, 'closed' | 'listen' | 'write'>;

/** The most text that can stand between the two marks at the end of a program: its errors. */
const MOST_ERRORS = 64 * 1024;
const MOST_HEARD = 1024 * 1024;
const [RAW, PLAIN, INTERRUPT, END] = ['\x01', '\x02', '\x03', '\x04'];
const READY = 'raw REPL; CTRL-B to exit\r\n';
/** Asks for the way with a brake: the board says how much it can take, and when it can take more. MicroPython has it since 1.14. */
const PASTE = '\x05A\x01';
const [PASTE_YES, PASTE_NO, MORE] = ['R\x01', 'R\x00', '\x01'];
const PROMPT = '\r\n>>> ';
const ANSWER_MS = 5000;
/** A board that has just been plugged in, or that restarts when its port is opened, needs a moment. */
const TRIES = 4;
const TRY_MS = 1500;
/** An older MicroPython has no brake, so it gets what is sent in pieces with a pause between them. */
const PIECE = 256;
const PIECE_MS = 20;
const KEPT = 8 * 1024;

export class PythonTrouble extends Error {}
const SILENT = 'The board does not answer as MicroPython does. If it has no MicroPython yet, put it on with "MicroPython…". If it has, press RESET on the board and try again.';

/** A text as Python writes bytes, with nothing in it that could end the quotes. */
export const bytesLiteral = (bytes: Uint8Array): string =>
  `b'${[...bytes].map((byte) => (byte >= 32 && byte < 127 && byte !== 0x27 && byte !== 0x5c ? String.fromCharCode(byte) : `\\x${byte.toString(16).padStart(2, '0')}`)).join('')}'`;

/** What the board runs to say what it holds: the checksum of a file, or nothing when it has none. */
const HASH = `import os, hashlib, binascii
def _anu(n):
    h = hashlib.sha256()
    try:
        with open(n, 'rb') as f:
            while True:
                b = f.read(256)
                if not b:
                    break
                h.update(b)
    except OSError:
        return ''
    return binascii.hexlify(h.digest()).decode()
`;

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

export class PythonBoard {
  private readonly line: PythonLine;
  private readonly flow: Flow;
  private readonly tell: (event: CodeEvent) => void;
  private readonly decoder = new TextDecoder();
  /** `quiet`: we talk to the board. `raw`: the user's program runs, and its end is marked. `open`: everything goes to the user. */
  private mode: 'quiet' | 'raw' | 'open' = 'quiet';
  /** One letter for each byte: what the board says about its brake is not text. */
  private heard = '';
  /** How far what is kept after the end of a program was searched for the mark that ends its errors. */
  private searched = 0;
  private wake: (() => void) | undefined;
  private files: ReadonlySet<string> = new Set();
  /** A program that starts with the board runs, and nobody has said yet that it ended. */
  private watching = false;

  constructor(line: PythonLine, flow: Flow, tell: (event: CodeEvent) => void) {
    this.line = line;
    this.flow = flow;
    this.tell = tell;
    line.listen((bytes) => this.hear(Buffer.from(bytes).toString('latin1')));
    void line.closed.then(() => this.wake?.());
  }

  /** Copies the other files to the board and starts main.py. It answers as soon as the program runs. */
  async run(files: ReadonlyMap<string, string>): Promise<void> {
    const main = files.get('main.py');
    if (main === undefined) throw new PythonTrouble('There is no main.py to run.');
    await this.enter();
    await this.copy(new Map([...files].filter(([name]) => name !== 'main.py')));
    await this.enter();
    this.files = new Set(files.keys());
    await this.send(main);
    // From here on the board's words are the program's.
    this.mode = 'raw';
    this.searched = 0;
    this.hear('');
  }

  /** Copies every file to the board and restarts it, so that main.py runs as it will whenever the board gets power. */
  async save(files: ReadonlyMap<string, string>): Promise<void> {
    if (!files.has('main.py')) throw new PythonTrouble('There is no main.py to keep on the board.');
    await this.enter();
    await this.copy(files);
    this.files = new Set(files.keys());
    await this.write(PLAIN);
    await this.until('>>> ');
    this.heard = '';
    this.mode = 'open';
    this.watching = true;
    await this.write(END);
  }

  /** Ctrl-C, twice: the first may only wake a program that sleeps. */
  async stop(): Promise<void> {
    await this.write(`\r${INTERRUPT}${INTERRUPT}`);
  }

  type(text: string): void {
    void this.write(text).catch(() => {});
  }

  private write(text: string): Promise<void> {
    return this.line.write(new TextEncoder().encode(text));
  }

  private hear(text: string): void {
    if (this.mode === 'open') {
      const words = this.words(text);
      this.flow.take(words);
      if (this.watching) this.watch(words);
      return;
    }
    this.heard += text;
    // A board that sends without end while an answer is waited for: the answer is short, and at the end.
    if (this.mode !== 'raw' && this.heard.length > MOST_HEARD) this.heard = this.heard.slice(-MOST_HEARD);
    if (this.mode === 'raw') this.pass();
    this.wake?.();
  }

  /** What the board says as text. A letter such as ü may come in two halves. */
  private words(bytes: string): string {
    return this.decoder.decode(Buffer.from(bytes, 'latin1'), { stream: true });
  }

  /** The program's words go to the user, up to the mark that ends them. The errors come after it, and then one more mark. */
  private pass(): void {
    const end = this.heard.indexOf(END);
    if (end < 0) {
      this.flow.take(this.words(this.heard));
      this.heard = '';
      return;
    }
    this.flow.take(this.words(this.heard.slice(0, end)));
    if (end > 0) this.searched = 0;
    this.heard = this.heard.slice(end);
    // What was searched before for the second mark is not searched again.
    const last = this.heard.indexOf(END, Math.max(1, this.searched));
    this.searched = this.heard.length;
    if (last < 0) {
      if (this.heard.length <= MOST_ERRORS) return;
      // Errors are never this long: the program printed the mark itself, and goes on. It is only listened to from now on.
      this.flow.take(this.words(this.heard.slice(1)));
      this.searched = 0;
      this.heard = '';
      this.mode = 'open';
      return;
    }
    const errors = this.words(this.heard.slice(1, last));
    this.searched = 0;
    this.heard = '';
    this.mode = 'open';
    this.flow.take(errors);
    this.ended(errors);
    // Back to the way for people, so that the user can go on typing Python.
    this.type(PLAIN);
  }

  /** A program that started with the board has ended when the prompt is there. */
  private watch(text: string): void {
    this.heard = `${this.heard}${text}`.slice(-KEPT);
    if (!this.heard.includes(PROMPT)) return;
    this.watching = false;
    const from = this.heard.lastIndexOf('Traceback (most recent call last)');
    const errors = from < 0 ? '' : this.heard.slice(from, this.heard.indexOf(PROMPT, from));
    this.heard = '';
    // After an error the board says which MicroPython it is, and then shows the prompt.
    this.ended(errors.split(/\r?\nMicroPython v/)[0]!);
  }

  private ended(errors: string): void {
    const issue: BuildIssue | null = pythonError(errors, this.files);
    this.flow.flush();
    this.tell({ type: 'python-ended', issues: issue ? [issue] : [] });
  }

  /** Waits until the board has said this, and answers with everything before it. */
  private until(words: string, most = ANSWER_MS): Promise<string> {
    return this.wait(() => {
      const at = this.heard.indexOf(words);
      return at < 0 ? undefined : { said: this.heard.slice(0, at), used: at + words.length };
    }, most);
  }

  /** Waits for so many bytes. */
  private bytes(count: number): Promise<string> {
    return this.wait(() => (this.heard.length < count ? undefined : { said: this.heard.slice(0, count), used: count }), ANSWER_MS);
  }

  private async wait(look: () => { readonly said: string; readonly used: number } | undefined, most: number): Promise<string> {
    const last = Date.now() + most;
    let gone = false;
    void this.line.closed.then(() => (gone = true));
    for (;;) {
      const found = look();
      if (found) {
        this.heard = this.heard.slice(found.used);
        return found.said;
      }
      const left = last - Date.now();
      if (gone) throw new PythonTrouble('The port is gone. Was the board unplugged?');
      if (left <= 0) throw new PythonTrouble(SILENT);
      let timer: ReturnType<typeof setTimeout> | undefined;
      await new Promise<void>((resolve) => {
        this.wake = resolve;
        timer = setTimeout(resolve, left);
      });
      clearTimeout(timer);
    }
  }

  /** Stops whatever runs, and restarts MicroPython without starting main.py: nothing of an earlier program is left in it. */
  private async enter(): Promise<void> {
    this.mode = 'quiet';
    this.watching = false;
    for (let n = 1; ; n++) {
      this.heard = '';
      await this.write(`\r${INTERRUPT}${INTERRUPT}`);
      await sleep(50);
      await this.write(`\r${RAW}`);
      try {
        await this.until(READY, TRY_MS);
        break;
      } catch (error) {
        if (n >= TRIES || (error instanceof PythonTrouble && error.message !== SILENT)) throw error;
      }
    }
    await this.until('>');
    await this.write(END);
    await this.until('soft reboot\r\n');
    await this.until(READY);
    await this.until('>');
  }

  /** Sends a program in raw mode, and answers when the board has taken all of it. */
  private async send(code: string): Promise<void> {
    const bytes = new TextEncoder().encode(code);
    await this.write(PASTE);
    const can = await this.bytes(2);
    if (can === PASTE_YES) return this.paste(bytes);
    // One that never heard of it greets again.
    if (can !== PASTE_NO) await this.until('>');
    for (let at = 0; at < bytes.length; at += PIECE) {
      await this.line.write(bytes.subarray(at, at + PIECE));
      await sleep(PIECE_MS);
    }
    await this.write(END);
    await this.until('OK');
  }

  private async paste(bytes: Uint8Array): Promise<void> {
    const size = Buffer.from(await this.bytes(2), 'latin1').readUInt16LE();
    let room = size;
    for (let at = 0; at < bytes.length; ) {
      while (room === 0 || this.heard) {
        const mark = await this.bytes(1);
        if (mark === MORE) room += size;
        // The board has read enough: there is a mistake in it.
        else if (mark === END) return this.write(END);
        else throw new PythonTrouble(SILENT);
      }
      const piece = bytes.subarray(at, at + room);
      await this.line.write(piece);
      at += piece.length;
      room -= piece.length;
    }
    await this.write(END);
    await this.until(END);
  }

  /** Runs a few lines of ours, and answers with what they print. */
  private async ask(code: string): Promise<string> {
    await this.send(code);
    const said = await this.until(END);
    const errors = await this.until(END);
    await this.until('>');
    if (errors.trim()) throw new PythonTrouble(`The board could not do that. It said: ${errors.trim().split(/\r?\n/).at(-1)!.slice(0, 200)}`);
    return said;
  }

  /** Writes the files that are not on the board yet in the same words, and checks that they arrived. */
  private async copy(files: ReadonlyMap<string, string>): Promise<void> {
    if (!files.size) return;
    await this.ask(HASH);
    for (const [name, text] of files) {
      if (!isSketchName(name)) throw new PythonTrouble('One of the files has a name Anu does not send.');
      const bytes = new TextEncoder().encode(text);
      const wanted = createHash('sha256').update(bytes).digest('hex');
      const holds = async (file: string): Promise<boolean> => (await this.ask(`print(_anu('${file}'))`)).trim() === wanted;
      if (await holds(name)) continue;
      this.tell({ type: 'progress', text: `Sending ${name} to the board…`, share: 0 });
      // First under another name: a cable that is pulled out half-way must not leave half a program.
      await this.ask(`_f = open('${name}.new', 'wb')`);
      for (let at = 0; at < bytes.length; at += PIECE) {
        await this.ask(`_f.write(${bytesLiteral(bytes.subarray(at, at + PIECE))})`);
        this.tell({ type: 'progress', text: `Sending ${name} to the board…`, share: Math.min(1, (at + PIECE) / bytes.length) });
      }
      await this.ask('_f.close()');
      if (!(await holds(`${name}.new`))) throw new PythonTrouble(`${name} did not arrive as it was sent. Try again, with another cable if it happens again.`);
      await this.ask(`try:\n    os.remove('${name}')\nexcept OSError:\n    pass\nos.rename('${name}.new', '${name}')`);
    }
  }
}
