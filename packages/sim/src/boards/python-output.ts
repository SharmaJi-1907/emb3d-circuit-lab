// Follows what a board with MicroPython prints, to know when the program ends and which line was wrong.

export interface PythonEnd {
  /** The mistake that ended it, or null when it simply came to its end or was stopped. */
  readonly error: { readonly text: string; readonly at: { readonly file: string; readonly line: number } | null } | null;
}

const TRACEBACK = 'Traceback (most recent call last):';
/** What Python prints before it waits for typing. With a main.py on the board, that is when the program is over. */
const BANNER = /^MicroPython v\S+ on /;
const AGAIN = 'MPY: soft reboot';
const PLACE = /^ {2}File "([^"]+)", line (\d+)/;
/** The longest beginning of a line that is kept. */
const LONGEST = 1000;

/** The mistake in simple words, where Python's own are hard to follow. */
function plain(error: string): string {
  const missing = /^ImportError: no module named '([^']+)'/.exec(error)?.[1];
  if (missing) return `${error}. Python on the board does not have it: add a file ${missing.replaceAll('.', '/')}.py to the project`;
  if (error.startsWith('MemoryError')) return `${error}. The memory of the board is full: use smaller lists and texts`;
  return error;
}

export class PythonOutput {
  private readonly files: ReadonlySet<string>;
  private line = '';
  private over = false;
  /** The traceback that is being printed, or the last one when nothing came after it. */
  private places: { file: string; line: number }[] | null = null;
  private error = '';

  /** `files` are the user's own: a mistake is shown where it is in one of those. */
  constructor(files: readonly string[]) {
    this.files = new Set(files);
  }

  /** The board has printed this. Gives each time the program ended in it, or started again. */
  hear(text: string): (PythonEnd | 'again')[] {
    const found: (PythonEnd | 'again')[] = [];
    const lines = (this.line + text).split('\n');
    this.line = lines.pop()!.slice(-LONGEST);
    for (const line of lines) {
      const what = this.read(line.replace(/\r$/, ''));
      if (what) found.push(what);
    }
    return found;
  }

  private read(line: string): PythonEnd | 'again' | null {
    if (line === AGAIN) {
      this.over = false;
      this.places = null;
      return 'again';
    }
    if (this.over) return null;
    if (line.endsWith(TRACEBACK)) {
      this.places = [];
      this.error = '';
      return null;
    }
    if (BANNER.test(line)) {
      this.over = true;
      const at = this.places?.findLast((p) => this.files.has(p.file)) ?? null;
      const error = this.places && this.error && !this.error.startsWith('KeyboardInterrupt') ? { text: plain(this.error), at } : null;
      this.places = null;
      return { error };
    }
    if (!this.places) return null;
    const place = PLACE.exec(line);
    if (place) this.places.push({ file: place[1]!.replace(/^\//, ''), line: Number(place[2]) });
    else if (this.error) this.places = null;
    else this.error = line;
    return null;
  }
}
