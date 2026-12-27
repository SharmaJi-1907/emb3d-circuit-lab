// What a board prints, passed on in pieces: a board that never stops talking must not flood the window.
import type { CodeEvent } from '@anu/contract';

/** The pieces are this far apart. */
const EVERY_MS = 40;
const MAX_WAITING = 256 * 1024;
const SKIPPED = '\n[Some text was skipped: the board sends faster than Anu can show it.]\n';

export class Flow {
  private readonly tell: (event: CodeEvent) => void;
  private waiting: string[] = [];
  private size = 0;
  private skipped = false;
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(tell: (event: CodeEvent) => void) {
    this.tell = tell;
  }

  take(text: string): void {
    if (!text) return;
    // Also one piece alone can be too much.
    const piece = text.length > MAX_WAITING ? text.slice(-MAX_WAITING) : text;
    this.skipped ||= piece !== text;
    this.waiting.push(piece);
    this.size += piece.length;
    // The newest text is what the user wants to see, so the oldest goes.
    while (this.size > MAX_WAITING && this.waiting.length > 1) {
      this.size -= this.waiting.shift()!.length;
      this.skipped = true;
    }
    this.timer ??= setTimeout(() => this.flush(), EVERY_MS);
  }

  /** Everything that waits goes out now: something else is about to be told. */
  flush(): void {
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
