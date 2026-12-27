// The real-board half of the contract's `CodeTools`: ports, the serial monitor, uploading and the connection doctor.
import { readdir, readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import type { BoardId, CodeEvent, Finding, Firmware, Outcome, Port } from '@anu/contract';
import { hider, isBoard, NO_TOOLS, type Tools } from '@anu/build';
import { isSketchName, sketchSizeProblem, utf8Bytes } from '@anu/document';
import { examine, sameBoard, type Evidence } from './doctor.ts';
import { Drives, isDriveId, rootsOf, type Roots } from './drives.ts';
import { writeEsp } from './esp.ts';
import { FIRMWARE, type KnownFirmware } from './firmware.ts';
import { Flow } from './flow.ts';
import { Line, LineTrouble } from './line.ts';
import { bridgeOf, isPortId, LINUX, mayUse, usbDevices, usbPorts, windowsPorts, type System, type UsbPort } from './ports.ts';
import { PythonBoard, PythonTrouble } from './python.ts';
import { BAUDS, Monitor } from './serial.ts';

export { examine, readUpload, type Evidence, type Known } from './doctor.ts';
export { drivesIn, Drives, isDriveId, rootsOf, type Roots } from './drives.ts';
export { FIRMWARE, type KnownFirmware } from './firmware.ts';
export { findHelper, takeAnswers } from './line.ts';
export { bridgeOf, BRIDGES, isPortId, LINUX, mayUse, usbDevices, usbPorts, type System, type UsbDevice, type UsbPort } from './ports.ts';
export { BAUDS, Monitor } from './serial.ts';

/** How often the list of ports is looked at again while the window listens. Reading /sys costs next to nothing. */
const LOOK_EVERY_MS = 1500;
/** MicroPython's speed on boards with a USB serial chip. Where the chip itself has the USB port, the speed means nothing. */
const PYTHON_BAUD = 115_200;
/** The largest UF2 file for a Pico: its 2 MB of flash, 256 bytes in each block of 512. */
const MAX_UF2 = 4 * 1024 * 1024;

export interface DevicesOptions {
  readonly tools: Tools;
  readonly tell: (event: CodeEvent) => void;
  /** Tests give folders of their own in place of /sys and /dev. */
  readonly system?: System;
  readonly platform?: NodeJS.Platform;
  /** Where the drives of boards are looked for. */
  readonly roots?: Roots;
  /** How long a port without a word counts as opening, ms. A test on a busy computer waits for the answer itself. */
  readonly openAfter?: number;
  /** Tests give small files of their own. */
  readonly firmware?: readonly KnownFirmware[];
}

const BUSY = 'An upload is already running. Wait until it is finished.';
const NOT_NOW = 'An upload is running. Open the serial monitor when it is finished.';
const GONE = 'That port is no longer there. Was the board unplugged?';

/** Why it did not work, when we know. Anything else is a fault of ours, and is shown as one. */
function refusal(error: unknown): Outcome {
  if (error instanceof LineTrouble || error instanceof PythonTrouble) return { ok: false, text: error.message };
  throw error;
}

export class Devices {
  private readonly tools: Tools;
  private readonly tell: (event: CodeEvent) => void;
  private readonly system: System;
  private readonly platform: NodeJS.Platform;
  private readonly monitor: Monitor;
  private readonly drives: Drives;
  private readonly known: readonly KnownFirmware[];
  private readonly flow: Flow;
  /** The board that runs Python over a line of our own. Then the monitor of arduino-cli is closed. */
  private python: { readonly board: PythonBoard; readonly line: Line } | undefined;
  private readonly hide: (text: string) => string;
  private evidence: Evidence | undefined;
  private busy = false;
  private watcher: ReturnType<typeof setInterval> | undefined;
  private lastSeen = '';

  constructor(options: DevicesOptions) {
    this.tools = options.tools;
    this.tell = options.tell;
    this.system = options.system ?? LINUX;
    this.platform = options.platform ?? process.platform;
    this.hide = hider(options.tools.cli.folders);
    this.drives = new Drives(options.roots ?? rootsOf(this.platform));
    this.known = options.firmware ?? FIRMWARE;
    this.flow = new Flow(options.tell);
    this.monitor = new Monitor(options.tools.cli, options.tell, this.hide, options.openAfter);
  }

  /** True while something is written to a board. Anu must not close meanwhile. */
  get uploading(): boolean {
    return this.busy;
  }

  /** The system itself says what is plugged in, without any port being opened. */
  private async found(): Promise<UsbPort[]> {
    const ports = this.platform === 'linux' ? await usbPorts(this.system) : this.platform === 'win32' ? await windowsPorts(this.tools.cli) : [];
    // Once it was unplugged, the next board on this port may be another one.
    if (this.evidence && !ports.some((port) => sameBoard(port, this.evidence!.port))) this.evidence = undefined;
    return ports;
  }

  async ports(): Promise<readonly Port[]> {
    const boards = await this.tools.usbBoards();
    const drives = (await this.drives.look()).map((id): Port => ({ id, name: 'Raspberry Pi Pico, waiting for a program (drive RPI-RP2)', board: 'arduino:mbed_rp2040:pico', drive: true }));
    const ports = (await this.found()).map((port): Port => {
      const board = boards.find((b) => b.vid === port.vid && b.pid === port.pid);
      const chip = bridgeOf(port);
      const what = board?.name ?? (chip === undefined ? port.product || 'USB serial device' : /^[A-Z]/.test(chip) ? `USB serial chip ${chip}` : chip);
      return { id: port.id, name: `${what} (${port.id})`, board: board?.board ?? null };
    });
    return [...ports, ...drives];
  }

  /** Tells the window whenever a board is plugged in or taken out. */
  watch(): void {
    // On Windows a look takes longer than the time between two of them.
    let looking = false;
    this.watcher ??= setInterval(() => {
      if (looking) return;
      looking = true;
      void this.ports().then((ports) => {
        const seen = JSON.stringify(ports);
        if (seen !== this.lastSeen && this.watcher) this.tell({ type: 'ports', ports });
        this.lastSeen = seen;
      }, () => {}).finally(() => (looking = false));
    }, LOOK_EVERY_MS);
    this.watcher.unref();
  }

  async examine(port: string | null, board: BoardId): Promise<readonly Finding[]> {
    if (isDriveId(port)) return [{ check: 'cable', state: 'ok', text: 'The board is there and waits for a program: it shows itself as a drive. Press Upload, or put MicroPython on it.' }];
    if ((port !== null && !isPortId(port)) || !isBoard(board)) throw new Error('That cannot be examined.');
    return examine(port, board, {
      system: this.platform === 'linux' || this.platform === 'win32' ? this.system : undefined,
      windows: this.platform === 'win32',
      ports: await this.found(),
      devices: this.platform === 'linux' ? await usbDevices(this.system) : [],
      boards: await this.tools.usbBoards(),
      monitor: this.openPort,
      evidence: this.evidence,
    });
  }

  /**
   * Puts the last good build on the board. Only ever because the user pressed Upload for this port. Once started it
   * is never stopped and never tried again by Anu: an upload that is cut off can leave a board without a program.
   */
  async upload(program: string, board: BoardId, portId: string): Promise<Outcome> {
    if (!isBoard(board) || !(isPortId(portId) || isDriveId(portId)) || typeof program !== 'string') return { ok: false, text: 'That cannot be uploaded.' };
    if (this.busy) return { ok: false, text: BUSY };
    const folder = this.tools.programFolder(program, board);
    if (folder === undefined) return { ok: false, text: 'Build the code for this board first: there is no program from the last build to upload.' };
    // Before the first wait: nothing else may start on the port while it is looked at.
    this.busy = true;
    try {
      if (isDriveId(portId)) return await this.copyProgram(folder, portId);
      const port = (await this.found()).find((p) => p.id === portId);
      if (!port) return { ok: false, text: GONE, findings: await this.examine(portId, board) };
      if ((await mayUse(port)) === 'no') return { ok: false, text: 'You are not allowed to use this port.', findings: await this.examine(portId, board) };
      if (this.openPort === portId) await this.letGo('The serial monitor was closed for the upload.');
      this.tell({ type: 'progress', text: 'Uploading to the board. Do not unplug it.', share: null });
      // No programmer and no fuses: only the program is written, as the pack's own upload recipe does it.
      const running = await this.tools.cli.run(['upload', '--no-color', '--fqbn', board, '--port', port.path, '--protocol', 'serial', '--input-dir', folder], { leaveAlone: join(dirname(folder), 'upload.log') });
      if (!running) return { ok: false, text: NO_TOOLS };
      const ended = await running.done;
      const output = ended.out;
      const ok = ended.code === 0 && ended.failed === undefined;
      this.evidence = { port, board, ok, output };
      if (ok) return { ok: true };
      const last = this.hide(ended.failed ?? output).trim().split('\n').filter((line) => line.trim()).at(-1)?.trim().slice(0, 300);
      return { ok: false, text: `The upload did not go through.${last ? ` The upload tool said: ${last}` : ''}`, findings: await this.examine(portId, board) };
    } finally {
      this.busy = false;
    }
  }

  async openSerial(portId: string, baud: number): Promise<Outcome> {
    if (!isPortId(portId) || !BAUDS.includes(baud)) return { ok: false, text: 'That port or speed cannot be opened.' };
    if (this.busy) return { ok: false, text: NOT_NOW };
    const port = (await this.found()).find((p) => p.id === portId);
    if (!port) return { ok: false, text: GONE };
    await this.letGo();
    // Something may have started to write to the board while the port was looked at.
    return this.monitor.open(port, baud, () => (this.busy || this.python ? NOT_NOW : undefined));
  }

  writeSerial(text: string): void {
    if (this.python) this.python.board.type(text);
    else this.monitor.write(text);
  }

  closeSerial(): Promise<void> {
    // While files are copied to the board, the line is ours. It is open for the user afterwards.
    return this.busy ? Promise.resolve() : this.letGo();
  }

  /** Copies the other files to the board and starts main.py, without keeping it there. */
  runPython(files: ReadonlyMap<string, string>, portId: string): Promise<Outcome> {
    return this.withPython(files, portId, (board, own) => board.run(own));
  }

  /** Keeps every file on the board, so that main.py runs whenever the board gets power. */
  savePython(files: ReadonlyMap<string, string>, portId: string): Promise<Outcome> {
    return this.withPython(files, portId, (board, own) => board.save(own));
  }

  async stopPython(): Promise<Outcome> {
    if (!this.python || this.busy) return { ok: false, text: 'No Python program runs on a board.' };
    return this.python.board.stop().then((): Outcome => ({ ok: true }), refusal);
  }

  firmware(): readonly Firmware[] {
    return this.known.map(({ id, name, version, download, by, boards }) => ({ id, name, version, download, by, boards }));
  }

  /** Downloads MicroPython and writes it over what is on the board. Only ever because the user pressed for it, for this board and this port. */
  async installFirmware(id: string, portId: string): Promise<Outcome> {
    const wanted = this.known.find((f) => f.id === id);
    if (!wanted || !(wanted.by === 'drive' ? isDriveId(portId) : isPortId(portId))) return { ok: false, text: 'That cannot be put on a board.' };
    if (this.busy) return { ok: false, text: BUSY };
    // Looked at before the download: nobody should wait for a file that has nowhere to go.
    const port = wanted.by === 'port' ? await this.usable(portId) : undefined;
    if (typeof port === 'string') return { ok: false, text: port };
    const bytes = await this.tools.fetchFile(wanted.file);
    if (typeof bytes === 'string') return { ok: false, text: bytes };
    // Another press may have come in while it was downloading.
    if (this.busy) return { ok: false, text: BUSY };
    this.busy = true;
    const text = 'Writing MicroPython to the board. Do not unplug it.';
    this.tell({ type: 'progress', text, share: null });
    try {
      if (!port) return await this.drives.write(portId, bytes);
      await this.letGo('The serial monitor was closed to write the firmware.');
      const line = await Line.open(this.tools.cli, port, PYTHON_BAUD);
      try {
        return await writeEsp(line, { bytes, address: wanted.address ?? 0, chip: wanted.chip ?? '' }, (share) => this.tell({ type: 'progress', text, share }));
      } finally {
        await line.close();
      }
    } catch (error) {
      return refusal(error);
    } finally {
      this.busy = false;
    }
  }

  /** The `Port.id` that Anu has open, if one is. */
  private get openPort(): string | undefined {
    return this.python?.line.port.id ?? this.monitor.port;
  }

  /** Closes the port that is open. `because` is told to the window when it was not the user who closed it. */
  private async letGo(because?: string): Promise<void> {
    const open = this.python;
    this.python = undefined;
    if (!open) return this.monitor.close(because);
    await open.line.close();
    this.flow.flush();
    if (because !== undefined) this.tell({ type: 'serial-closed', text: because });
  }

  /** The port with this name, or the reason why it cannot be used. */
  private async usable(portId: string): Promise<UsbPort | string> {
    const port = (await this.found()).find((p) => p.id === portId);
    if (!port) return GONE;
    return (await mayUse(port)) === 'no' ? 'You are not allowed to use this port. The connection doctor says how to fix that.' : port;
  }

  private async withPython(files: ReadonlyMap<string, string>, portId: string, work: (board: PythonBoard, files: ReadonlyMap<string, string>) => Promise<void>): Promise<Outcome> {
    if (isDriveId(portId)) return { ok: false, text: 'This board waits for a new program. Put MicroPython on it first, then choose its port.' };
    const own = new Map([...files].filter(([name]) => isSketchName(name) && name.endsWith('.py')));
    const problem = isPortId(portId) ? sketchSizeProblem([...own].map(([name, text]) => [name, utf8Bytes(text)])) : 'That is not a port.';
    if (problem !== undefined) return { ok: false, text: problem };
    if (this.busy) return { ok: false, text: BUSY };
    this.busy = true;
    try {
      const port = await this.usable(portId);
      if (typeof port === 'string') return { ok: false, text: port };
      const board = this.python?.line.port.id === portId ? this.python.board : await this.greet(port);
      await work(board, own);
      return { ok: true };
    } catch (error) {
      await this.letGo();
      return refusal(error);
    } finally {
      this.busy = false;
    }
  }

  private async greet(port: UsbPort): Promise<PythonBoard> {
    await this.letGo();
    this.tell({ type: 'progress', text: 'Talking to the board…', share: null });
    const line = await Line.open(this.tools.cli, port, PYTHON_BAUD);
    const python = { line, board: new PythonBoard(line, this.flow, this.tell) };
    this.python = python;
    void line.closed.then((why) => {
      if (this.python !== python) return;
      this.python = undefined;
      this.flow.flush();
      void line.close();
      this.tell({ type: 'serial-closed', text: why ?? GONE });
    });
    return python.board;
  }

  /** For a Pico that waits as a drive: the build made the very file it takes. */
  private async copyProgram(folder: string, drive: string): Promise<Outcome> {
    const name = (await readdir(folder).catch(() => [] as string[])).find((file) => file.endsWith('.uf2'));
    const bytes = name === undefined ? undefined : await readFile(join(folder, name));
    if (!bytes || bytes.length > MAX_UF2) return { ok: false, text: 'The last build made no program for this board. Choose Raspberry Pi Pico as the board and build again.' };
    this.tell({ type: 'progress', text: 'Copying the program to the board. Do not unplug it.', share: null });
    return this.drives.write(drive, bytes);
  }

  /** When Anu closes. An upload goes on to its end. */
  async close(): Promise<void> {
    clearInterval(this.watcher);
    this.watcher = undefined;
    if (!this.busy) await this.letGo();
  }
}
