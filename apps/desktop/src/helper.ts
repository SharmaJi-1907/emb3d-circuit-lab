// Keeps the simulator process running: starts it, notices when it dies or stops answering, and starts it again.
export interface Child {
  ping(): void;
  /** Ends it at once, also when it is stuck in a loop. */
  kill(): void;
}
export interface Events {
  readonly pong: () => void;
  readonly exit: () => void;
}
interface Options {
  /** Starts a new process and connects it to the window. */
  readonly start: (on: Events) => Child;
  readonly down: (text: string) => void;
  readonly now?: () => number;
}

export const PING_MS = 1000;
/** Counted in pings and not in time, because a sleeping laptop would look like a stuck process. */
export const MISSED_PINGS = 5;
export const MAX_RESTARTS = 3;
const RESTART_WINDOW_MS = 60_000;
/** After giving up it still tries now and then: the user may have undone what was wrong. */
export const TRY_AGAIN_MS = 10_000;

export class Helper {
  private readonly options: Options;
  private child: Child | undefined;
  private timer: ReturnType<typeof setInterval> | undefined;
  private missed = 0;
  private starts: number[] = [];
  private stopped = false;
  private again: ReturnType<typeof setTimeout> | undefined;

  constructor(options: Options) {
    this.options = options;
  }

  /** Also when the page has loaded anew: the count begins again. */
  begin(): void {
    this.stopped = false;
    this.starts = [];
    this.launch();
    this.timer ??= setInterval(() => this.check(), PING_MS);
  }

  stop(): void {
    this.stopped = true;
    clearTimeout(this.again);
    clearInterval(this.timer);
    this.timer = undefined;
    const child = this.child;
    this.child = undefined;
    child?.kill();
  }

  private launch(): void {
    clearTimeout(this.again);
    const old = this.child;
    this.child = undefined;
    old?.kill();
    this.missed = 0;
    const child: Child = this.options.start({
      pong: () => {
        if (this.child === child) this.missed = 0;
      },
      exit: () => {
        if (this.child === child) this.lost();
      },
    });
    this.child = child;
  }

  private check(): void {
    if (!this.child) return;
    if (this.missed >= MISSED_PINGS) {
      const child = this.child;
      this.lost();
      child.kill();
      return;
    }
    this.missed++;
    this.child.ping();
  }

  private lost(): void {
    this.child = undefined;
    if (this.stopped) return;
    const now = (this.options.now ?? Date.now)();
    this.starts = this.starts.filter((at) => now - at < RESTART_WINDOW_MS);
    if (this.starts.length >= MAX_RESTARTS) {
      this.options.down('The simulator keeps stopping with this circuit. Your work is safe. Undo your last change. Anu tries again every 10 seconds.');
      this.again = setTimeout(() => this.launch(), TRY_AGAIN_MS);
      return;
    }
    this.starts.push(now);
    this.options.down('The simulator stopped and is starting again. Your work is safe.');
    this.launch();
  }
}
