// A serial line of our own, with everything `arduino-cli monitor` cannot do: bytes as they are, the two signals that
// restart a board, and another speed while the port is open. It uses Arduino's own helper for the serial monitor, which
// is on this computer already and works on Linux and Windows. We speak with it as arduino-cli does
// (https://arduino.github.io/arduino-cli/latest/pluggable-monitor-specification/, tried with version 0.15.0): commands
// go to its input as lines, answers come as JSON, and the bytes of the port go over a connection to a place of ours.
import { readdir } from 'node:fs/promises';
import { createServer, type Server, type Socket } from 'node:net';
import { join } from 'node:path';
import { envFor, start as startProcess, type Cli, type Running, type Start } from '@anu/build';
import { setImmediate as nextTurn } from 'node:timers/promises';
import { isPortId, type UsbPort } from './ports.ts';

export const NO_HELPER = 'This needs the helper for serial ports that comes with the build tools. Get the build tools first: press Build once, and Anu offers them.';
const ANSWER_MS = 8000;

/** Where the helper is: the newest version that arduino-cli has fetched. */
export async function findHelper(data: string, platform: NodeJS.Platform = process.platform): Promise<string | undefined> {
  const folder = join(data, 'packages', 'builtin', 'tools', 'serial-monitor');
  const versions = (await readdir(folder).catch(() => [] as string[])).filter((name) => /^\d+\.\d+\.\d+$/.test(name));
  const newest = versions.sort((a, b) => a.localeCompare(b, 'en', { numeric: true })).at(-1);
  return newest && join(folder, newest, platform === 'win32' ? 'serial-monitor.exe' : 'serial-monitor');
}

/** Takes whole JSON answers off the front of a text. The helper writes them one after the other, over several lines. */
export function takeAnswers(text: string): { readonly answers: readonly Record<string, unknown>[]; readonly rest: string } {
  const answers: Record<string, unknown>[] = [];
  let [depth, begin, end, quoted] = [0, 0, 0, false];
  for (let i = 0; i < text.length; i++) {
    const letter = text[i];
    if (quoted) {
      if (letter === '\\') i++;
      else if (letter === '"') quoted = false;
    } else if (letter === '"') quoted = true;
    else if (letter === '{' && depth++ === 0) begin = i;
    else if (letter === '}' && --depth === 0) {
      answers.push(JSON.parse(text.slice(begin, i + 1)) as Record<string, unknown>);
      end = i + 1;
    }
  }
  return { answers, rest: text.slice(end) };
}

export class LineTrouble extends Error {}

export class Line {
  readonly port: UsbPort;
  /** Ends when the port is closed: by us, or because the board is gone. Then it says why. */
  readonly closed: Promise<string | undefined>;
  private readonly running: Running;
  private readonly socket: Socket;
  private readonly ask: (command: string) => Promise<void>;
  private readonly finish: (why?: string) => void;
  private listener: ((bytes: Uint8Array) => void) | undefined;
  private early: Uint8Array[] = [];

  private constructor(port: UsbPort, running: Running, socket: Socket, ask: (command: string) => Promise<void>, end: { closed: Promise<string | undefined>; finish: (why?: string) => void }) {
    this.port = port;
    this.running = running;
    this.socket = socket;
    this.ask = ask;
    this.closed = end.closed;
    this.finish = end.finish;
    socket.on('data', (bytes) => {
      const piece = new Uint8Array(bytes);
      if (this.listener) this.listener(piece);
      else this.early.push(piece);
    });
    socket.on('close', () => end.finish('The port is gone. Was the board unplugged?'));
    socket.on('error', () => {});
  }

  /** Throws `LineTrouble` with a reason for the user. */
  static async open(cli: Cli, port: UsbPort, baud: number, start: Start = startProcess): Promise<Line> {
    // The port's name becomes part of a line of text to the helper.
    if (!isPortId(port.id) || /[\s"]/.test(port.path)) throw new LineTrouble('That port cannot be opened.');
    const helper = await findHelper(cli.folders.data);
    if (helper === undefined) throw new LineTrouble(NO_HELPER);
    let finish!: (why?: string) => void;
    const closed = new Promise<string | undefined>((resolve) => (finish = resolve));
    const waiting: { resolve: (answer: Record<string, unknown>) => void; reject: (error: Error) => void }[] = [];
    let said = '';
    const running = start(helper, [], envFor(cli.folders, false), {
      input: true,
      onOut: (text) => {
        let taken: ReturnType<typeof takeAnswers>;
        try {
          taken = takeAnswers(said + text);
        } catch {
          return finish('The helper for serial ports answered something Anu could not read.');
        }
        said = taken.rest.slice(-64 * 1024);
        for (const answer of taken.answers) {
          // This one comes by itself, when the board was pulled out.
          if (answer.eventType === 'port_closed') finish('The port is gone. Was the board unplugged?');
          else waiting.shift()?.resolve(answer);
        }
      },
      onErr: () => {},
    });
    void running.done.then(({ failed }) => {
      const why = failed === undefined ? 'The helper for serial ports stopped.' : 'The helper for serial ports could not be started.';
      for (const { reject } of waiting.splice(0)) reject(new LineTrouble(why));
      finish(why);
    });
    const ask = async (command: string): Promise<void> => {
      let timer: ReturnType<typeof setTimeout> | undefined;
      const answer = await new Promise<Record<string, unknown>>((resolve, reject) => {
        waiting.push({ resolve, reject });
        timer = setTimeout(() => reject(new LineTrouble('The port did not answer in time.')), ANSWER_MS);
        running.write(`${command}\n`);
      }).finally(() => clearTimeout(timer));
      if (answer.error === true) throw new LineTrouble(reason(typeof answer.message === 'string' ? answer.message : ''));
    };
    let server: Server | undefined;
    try {
      await ask('HELLO 1 "Anu"');
      await ask(`CONFIGURE baudrate ${baud}`);
      let guests = 0;
      // The helper can only connect by TCP: its `OPEN` does net.Dial("tcp", …), so a pipe or a socket in our own folder
      // is no way (pluggable-monitor-protocol-handler, monitor.go). The place is open for this one connection only.
      server = createServer();
      const socket = new Promise<Socket>((resolve) => server!.on('connection', (guest) => (guests++ === 0 ? resolve(guest) : guest.destroy())));
      await new Promise<void>((resolve, reject) => server!.once('error', reject).listen(0, '127.0.0.1', resolve));
      const address = server.address();
      if (typeof address !== 'object' || address === null) throw new LineTrouble('The port could not be opened.');
      await ask(`OPEN 127.0.0.1:${address.port} ${port.path}`);
      const connection = await Promise.race([socket, closed.then((why) => Promise.reject(new LineTrouble(why ?? 'The port could not be opened.')))]);
      // The helper says OK after it has connected, so by now it stands in line at the latest. Once the line is empty, one
      // guest can only be the helper. If another program was quicker, or came too, nobody knows who is who.
      await nextTurn();
      await nextTurn();
      if (guests !== 1) throw new LineTrouble('Another program tried to listen to the port, so it was closed.');
      connection.setNoDelay(true);
      return new Line(port, running, connection, ask, { closed, finish });
    } catch (error) {
      running.stop();
      throw error instanceof LineTrouble ? error : new LineTrouble('The port could not be opened.');
    } finally {
      server?.close();
    }
  }

  /** Who gets the bytes from now on. What came before anybody listened is given first. */
  listen(on: (bytes: Uint8Array) => void): void {
    this.listener = on;
    for (const piece of this.early.splice(0)) on(piece);
  }

  write(bytes: Uint8Array): Promise<void> {
    return new Promise((resolve, reject) => this.socket.write(bytes, (error) => (error ? reject(new LineTrouble('The port is gone. Was the board unplugged?')) : resolve())));
  }

  /** The two signals most boards use to restart, and to wait for a new program. True: set. */
  async signals({ dtr, rts }: { readonly dtr?: boolean | undefined; readonly rts?: boolean | undefined }): Promise<void> {
    if (dtr !== undefined) await this.ask(`CONFIGURE dtr ${dtr ? 'on' : 'off'}`);
    if (rts !== undefined) await this.ask(`CONFIGURE rts ${rts ? 'on' : 'off'}`);
  }

  baud(speed: number): Promise<void> {
    return this.ask(`CONFIGURE baudrate ${speed}`);
  }

  async close(): Promise<void> {
    this.finish();
    this.socket.destroy();
    this.running.stop();
    await this.running.done;
  }
}

function reason(said: string): string {
  if (/permission denied/i.test(said)) return 'You are not allowed to use this port. The connection doctor says how to fix that.';
  if (/busy|access is denied/i.test(said)) return 'Another program is using this port. Close its serial monitor and try again.';
  if (/no such file|not found|invalid serial port/i.test(said)) return 'The port could not be opened. Was the board unplugged?';
  return `The port did not do what was asked: ${said.slice(0, 200)}`;
}
