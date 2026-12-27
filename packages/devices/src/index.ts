// The real-board half of the contract's `CodeTools`: ports, the serial monitor, uploading and the connection doctor.
import { dirname, join } from 'node:path';
import type { BoardId, CodeEvent, Finding, Outcome, Port } from '@anu/contract';
import { hider, isBoard, NO_TOOLS, type Tools } from '@anu/build';
import { examine, sameBoard, type Evidence } from './doctor.ts';
import { bridgeOf, isPortId, LINUX, mayUse, usbDevices, usbPorts, type System, type UsbPort } from './ports.ts';
import { BAUDS, Monitor } from './serial.ts';

export { examine, readUpload, type Evidence, type Known } from './doctor.ts';
export { bridgeOf, BRIDGES, isPortId, LINUX, mayUse, usbDevices, usbPorts, type System, type UsbDevice, type UsbPort } from './ports.ts';
export { BAUDS, Monitor } from './serial.ts';

/** How often the list of ports is looked at again while the window listens. Reading /sys costs next to nothing. */
const LOOK_EVERY_MS = 1500;

export interface DevicesOptions {
  readonly tools: Tools;
  readonly tell: (event: CodeEvent) => void;
  /** Tests give folders of their own in place of /sys and /dev. */
  readonly system?: System;
  readonly platform?: NodeJS.Platform;
}

export class Devices {
  private readonly tools: Tools;
  private readonly tell: (event: CodeEvent) => void;
  private readonly system: System;
  private readonly platform: NodeJS.Platform;
  private readonly monitor: Monitor;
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
    this.monitor = new Monitor(options.tools.cli, options.tell, this.hide);
  }

  /** True from the moment an upload starts until it has ended. Anu must not close meanwhile. */
  get uploading(): boolean {
    return this.busy;
  }

  /** Only Linux so far: there the system itself says what is plugged in, without any port being opened. */
  private async found(): Promise<UsbPort[]> {
    const ports = this.platform === 'linux' ? await usbPorts(this.system) : [];
    // Once it was unplugged, the next board on this port may be another one.
    if (this.evidence && !ports.some((port) => sameBoard(port, this.evidence!.port))) this.evidence = undefined;
    return ports;
  }

  async ports(): Promise<readonly Port[]> {
    const boards = await this.tools.usbBoards();
    return (await this.found()).map((port) => {
      const board = boards.find((b) => b.vid === port.vid && b.pid === port.pid);
      const chip = bridgeOf(port);
      const what = board?.name ?? (chip === undefined ? port.product || 'USB serial device' : /^[A-Z]/.test(chip) ? `USB serial chip ${chip}` : chip);
      return { id: port.id, name: `${what} (${port.id})`, board: board?.board ?? null };
    });
  }

  /** Tells the window whenever a board is plugged in or taken out. */
  watch(): void {
    this.watcher ??= setInterval(() => {
      void this.ports().then((ports) => {
        const seen = JSON.stringify(ports);
        if (seen !== this.lastSeen && this.watcher) this.tell({ type: 'ports', ports });
        this.lastSeen = seen;
      }, () => {});
    }, LOOK_EVERY_MS);
    this.watcher.unref();
  }

  async examine(port: string | null, board: BoardId): Promise<readonly Finding[]> {
    if ((port !== null && !isPortId(port)) || !isBoard(board)) throw new Error('That cannot be examined.');
    return examine(port, board, {
      system: this.platform === 'linux' ? this.system : undefined,
      ports: await this.found(),
      devices: this.platform === 'linux' ? await usbDevices(this.system) : [],
      boards: await this.tools.usbBoards(),
      monitor: this.monitor.port,
      evidence: this.evidence,
    });
  }

  /**
   * Puts the last good build on the board. Only ever because the user pressed Upload for this port. Once started it
   * is never stopped and never tried again by Anu: an upload that is cut off can leave a board without a program.
   */
  async upload(program: string, board: BoardId, portId: string): Promise<Outcome> {
    if (!isBoard(board) || !isPortId(portId) || typeof program !== 'string') return { ok: false, text: 'That cannot be uploaded.' };
    if (this.busy) return { ok: false, text: 'An upload is already running. Wait until it is finished.' };
    const folder = this.tools.programFolder(program, board);
    if (folder === undefined) return { ok: false, text: 'Build the code for this board first: there is no program from the last build to upload.' };
    const port = (await this.found()).find((p) => p.id === portId);
    if (!port) return { ok: false, text: 'That port is no longer there. Was the board unplugged?', findings: await this.examine(portId, board) };
    if ((await mayUse(port)) === 'no') return { ok: false, text: 'You are not allowed to use this port.', findings: await this.examine(portId, board) };
    this.busy = true;
    try {
      if (this.monitor.port === portId) await this.monitor.close('The serial monitor was closed for the upload.');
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
    if (this.busy) return { ok: false, text: 'An upload is running. Open the serial monitor when it is finished.' };
    const port = (await this.found()).find((p) => p.id === portId);
    if (!port) return { ok: false, text: 'That port is no longer there. Was the board unplugged?' };
    return this.monitor.open(port, baud);
  }

  writeSerial(text: string): void {
    this.monitor.write(text);
  }

  closeSerial(): Promise<void> {
    return this.monitor.close();
  }

  /** When Anu closes. An upload goes on to its end. */
  async close(): Promise<void> {
    clearInterval(this.watcher);
    this.watcher = undefined;
    await this.monitor.close();
  }
}
