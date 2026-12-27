// The serial monitor, through `arduino-cli monitor`: what the board sends comes out, what the user types goes in.
import type { CodeEvent, Outcome } from '@anu/contract';
import { NO_TOOLS, type Cli, type Running } from '@anu/build';
import type { UsbPort } from './ports.ts';

/** The speeds `arduino-cli monitor --describe` lists for a serial port (arduino-cli 1.5.1, serial-monitor 0.15.0). */
export const BAUDS: readonly number[] = [300, 600, 750, 1200, 2400, 4800, 9600, 19200, 31250, 38400, 57600, 74880, 115200, 230400, 250000, 460800, 500000, 921600, 1000000, 2000000];

/** A port that cannot be opened says so at once. One that is still open after this long is taken as open. */
const OPEN_AFTER_MS = 600;
/** Text is passed on in pieces this far apart, so that a board that never stops talking does not flood the window. */
const EVERY_MS = 40;
const MAX_WAITING = 256 * 1024;
const SKIPPED = '\n[Some text was skipped: the board sends faster than Anu can show it.]\n';

export class Monitor {
  private readonly cli: Cli;
  private readonly tell: (event: CodeEvent) => void;
  private readonly hide: (text: string) => string;
  private now: { readonly port: string; readonly running: Running; ours: boolean; opened: boolean } | undefined;
  private waiting: string[] = [];
  private size = 0;
  private skipped = false;
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(cli: Cli, tell: (event: CodeEvent) => void, hide: (text: string) => string) {
    this.cli = cli;
    this.tell = tell;
    this.hide = hide;
  }

  /** The `Port.id` that is open, if one is. */
  get port(): string | undefined {
    return this.now?.port;
  }

  async open(port: UsbPort, baud: number): Promise<Outcome> {
    await this.close();
    let said = '';
    let first: (() => void) | undefined;
    const running = await this.cli.run(['monitor', '--no-color', '--quiet', '--port', port.path, '--protocol', 'serial', '--config', `baudrate=${baud}`], {
      input: true,
      onOut: (text) => {
        this.take(text);
        first?.();
      },
      onErr: (text) => void (said = `${said}${text}`.slice(-2000)),
    });
    if (!running) return { ok: false, text: NO_TOOLS };
    const mine = { port: port.id, running, ours: false, opened: false };
    this.now = mine;
    void running.done.then((ended) => {
      if (this.now !== mine) return;
      this.now = undefined;
      this.flush();
      // Closed by the board or the system, not by the user. A port that never opened is told as the answer to `open`.
      if (!mine.ours && mine.opened) this.tell({ type: 'serial-closed', text: reason(this.hide(ended.failed ?? said)) });
    });
    const opened = await Promise.race([
      running.done.then(() => false),
      new Promise<true>((resolve) => {
        first = () => resolve(true);
        setTimeout(() => resolve(true), OPEN_AFTER_MS).unref();
      }),
    ]);
    first = undefined;
    mine.opened = opened;
    return opened ? { ok: true } : { ok: false, text: reason(this.hide(said)) };
  }

  write(text: string): void {
    this.now?.running.write(text);
  }

  /** `because` is told to the window when it was not the user who closed it. */
  async close(because?: string): Promise<void> {
    const open = this.now;
    if (!open) return;
    open.ours = true;
    this.now = undefined;
    open.running.stop();
    await open.running.done;
    this.flush();
    if (because !== undefined) this.tell({ type: 'serial-closed', text: because });
  }

  private take(text: string): void {
    this.waiting.push(text);
    this.size += text.length;
    // The newest text is what the user wants to see, so the oldest goes.
    while (this.size > MAX_WAITING && this.waiting.length > 1) {
      this.size -= this.waiting.shift()!.length;
      this.skipped = true;
    }
    this.timer ??= setTimeout(() => this.flush(), EVERY_MS);
  }

  private flush(): void {
    clearTimeout(this.timer);
    this.timer = undefined;
    if (!this.waiting.length) return;
    const text = `${this.skipped ? SKIPPED : ''}${this.waiting.join('')}`;
    this.waiting = [];
    this.size = 0;
    this.skipped = false;
    this.tell({ type: 'serial', text });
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
