// The serial monitor, through `arduino-cli monitor`: what the board sends comes out, what the user types goes in.
import type { CodeEvent, Outcome } from '@anu/contract';
import { NO_TOOLS, type Cli, type Running } from '@anu/build';
import { Flow } from './flow.ts';
import type { UsbPort } from './ports.ts';

/** The speeds `arduino-cli monitor --describe` lists for a serial port (arduino-cli 1.5.1, serial-monitor 0.15.0). */
export const BAUDS: readonly number[] = [300, 600, 750, 1200, 2400, 4800, 9600, 19200, 31250, 38400, 57600, 74880, 115200, 230400, 250000, 460800, 500000, 921600, 1000000, 2000000];

/** A port that cannot be opened says so at once. One that is still open after this long is taken as open. */
const OPEN_AFTER_MS = 600;

interface Open {
  readonly port: string;
  readonly running: Running;
  ours: boolean;
  opened: boolean;
}

/** What came from the helper while the port opens. */
interface Heard {
  said: string;
  first: (() => void) | undefined;
}

export class Monitor {
  private readonly cli: Cli;
  private readonly tell: (event: CodeEvent) => void;
  private readonly hide: (text: string) => string;
  private now: Open | undefined;
  /** The helper is being started and can't be stopped yet. */
  private starting: { readonly port: string; readonly done: Promise<Open | undefined> } | undefined;
  private readonly flow: Flow;

  private readonly openAfter: number;

  constructor(cli: Cli, tell: (event: CodeEvent) => void, hide: (text: string) => string, openAfter = OPEN_AFTER_MS) {
    this.cli = cli;
    this.tell = tell;
    this.hide = hide;
    this.openAfter = openAfter;
    this.flow = new Flow(tell);
  }

  /** The `Port.id` that is open or just opening, if one is. */
  get port(): string | undefined {
    return this.now?.port ?? this.starting?.port;
  }

  /** `whyNot` is asked at the very last moment: a reason means that the port stays closed. */
  async open(port: UsbPort, baud: number, whyNot: () => string | undefined): Promise<Outcome> {
    do await this.close(); while (this.port !== undefined);
    const reasonNot = whyNot();
    if (reasonNot !== undefined) return { ok: false, text: reasonNot };
    const heard: Heard = { said: '', first: undefined };
    const done = this.start(port, baud, heard);
    this.starting = { port: port.id, done };
    const mine = await done.finally(() => (this.starting = undefined));
    if (!mine) return { ok: false, text: NO_TOOLS };
    const opened = await Promise.race([
      mine.running.done.then(() => false),
      new Promise<true>((resolve) => {
        heard.first = () => resolve(true);
        setTimeout(() => resolve(true), this.openAfter).unref();
      }),
    ]);
    heard.first = undefined;
    mine.opened = opened;
    if (opened) return { ok: true };
    return { ok: false, text: mine.ours ? 'The serial monitor was closed before it was open.' : reason(this.hide(heard.said)) };
  }

  private async start(port: UsbPort, baud: number, heard: Heard): Promise<Open | undefined> {
    const running = await this.cli.run(['monitor', '--no-color', '--quiet', '--port', port.path, '--protocol', 'serial', '--config', `baudrate=${baud}`], {
      input: true,
      onOut: (text) => {
        this.flow.take(text);
        heard.first?.();
      },
      onErr: (text) => void (heard.said = `${heard.said}${text}`.slice(-2000)),
    });
    if (!running) return undefined;
    const mine: Open = { port: port.id, running, ours: false, opened: false };
    this.now = mine;
    void running.done.then((ended) => {
      if (this.now !== mine) return;
      this.now = undefined;
      this.flow.flush();
      // Closed by the board or the system, not by the user. A port that never opened is told as the answer to `open`.
      if (!mine.ours && mine.opened) this.tell({ type: 'serial-closed', text: reason(this.hide(ended.failed ?? heard.said)) });
    });
    return mine;
  }

  write(text: string): void {
    this.now?.running.write(text);
  }

  /** `because` is told to the window when it was not the user who closed it. */
  async close(because?: string): Promise<void> {
    // One that is just starting is waited for: else it would open the port after it was closed.
    await this.starting?.done;
    const open = this.now;
    if (!open) return;
    open.ours = true;
    this.now = undefined;
    open.running.stop();
    await open.running.done;
    this.flow.flush();
    if (because !== undefined) this.tell({ type: 'serial-closed', text: because });
  }
}

/** Why the port closed or did not open, for a beginner. */
function reason(said: string): string {
  if (/permission denied/i.test(said)) return 'You are not allowed to use this port. The connection doctor says how to fix that.';
  if (/busy|in use|access is denied/i.test(said)) return 'Another program is using this port. Close its serial monitor and try again.';
  if (/monitor .*not found|no monitor available|not installed/i.test(said)) return 'The serial monitor needs a helper that comes with the first board pack. Install a board pack first.';
  if (/no such file|not found|invalid serial port|port closed|device not configured/i.test(said)) return 'The port is gone. Was the board unplugged?';
  const last = said.trim().split('\n').at(-1)?.trim().slice(0, 300) ?? '';
  return last ? `The serial monitor closed: ${last}` : 'The serial monitor closed. Was the board unplugged?';
}
