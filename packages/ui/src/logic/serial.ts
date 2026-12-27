// What a board prints: kept as lines, never more than a fixed number of them, so that a program which prints without
// end cannot fill the memory or slow the window. And the numbers in those lines, for the plotter.

/** Lines kept. Older ones are dropped. */
export const MOST_LINES = 2000;
/** Letters kept of one line. A program that never sends a line end would otherwise make one endless line. */
export const MOST_LETTERS = 1000;

export class SerialLog {
  /** The last one is the line that is still being printed. */
  private lines: string[] = [''];
  /** How many lines were dropped because there were too many. */
  dropped = 0;
  /** Goes up with every change, so a reader knows whether to look again. */
  version = 0;
  private readonly finished: (line: string) => void;
  /** A carriage return was the last thing seen: a line feed right after it belongs to the same line end. */
  private afterReturn = false;

  /** `finished` is called with every line once it is complete. */
  constructor(finished: (line: string) => void = () => {}) {
    this.finished = finished;
  }

  add(text: string): void {
    if (!text) return;
    this.version++;
    let line = this.lines.pop() ?? '';
    for (const piece of text.split(/(\r\n|\n|\r)/)) {
      if (piece === '\n' && this.afterReturn) {
        this.afterReturn = false;
        continue;
      }
      if (piece === '') continue;
      this.afterReturn = piece === '\r';
      if (piece === '\n' || piece === '\r' || piece === '\r\n') {
        this.lines.push(line);
        this.finished(line);
        line = '';
      } else if (line.length < MOST_LETTERS) {
        line += piece.slice(0, MOST_LETTERS - line.length);
        if (line.length === MOST_LETTERS) line += '…';
      }
    }
    this.lines.push(line);
    const over = this.lines.length - MOST_LINES;
    if (over > 0) {
      this.lines.splice(0, over);
      this.dropped += over;
    }
  }

  clear(): void {
    this.lines = [''];
    this.dropped = 0;
    this.afterReturn = false;
    this.version++;
  }

  get count(): number {
    return this.lines.length - (this.lines.at(-1) === '' ? 1 : 0);
  }

  get text(): string {
    return this.lines.join('\n');
  }
}

export interface Numbers {
  /** A name for each number, when the line gave one: `temp:21.5`. */
  readonly names: readonly (string | null)[];
  readonly values: readonly number[];
}

const NUMBER = /^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i;

/** The numbers of a line such as `512`, `1.5, 2.5`, `1\t2` or `temp:21.5 hum:40`. Null when it is not a line of numbers. */
export function numbersOf(line: string): Numbers | null {
  const pieces = line.trim().split(/[\s,;]+/).filter(Boolean);
  if (!pieces.length || pieces.length > MOST_SERIES) return null;
  const names: (string | null)[] = [];
  const values: number[] = [];
  for (const piece of pieces) {
    const at = piece.lastIndexOf(':');
    const [name, number] = at < 0 ? [null, piece] : [piece.slice(0, at) || null, piece.slice(at + 1)];
    if (!NUMBER.test(number)) return null;
    names.push(name);
    values.push(Number(number));
  }
  return { names, values };
}

/** Lines the plotter can draw at once. More could not be told apart. */
export const MOST_SERIES = 4;
/** Points across the plot. */
export const MOST_POINTS = 300;

/** The last points of each series of numbers. */
export class Plot {
  /** One row for each line of numbers: NaN where a line had fewer numbers than others. */
  private rows: number[][] = [];
  names: (string | null)[] = [];
  version = 0;

  add(line: string): void {
    const found = numbersOf(line);
    if (!found) return;
    this.version++;
    found.names.forEach((name, i) => (this.names[i] = name ?? this.names[i] ?? null));
    this.rows.push([...found.values]);
    if (this.rows.length > MOST_POINTS) this.rows.shift();
  }

  clear(): void {
    this.rows = [];
    this.names = [];
    this.version++;
  }

  /** How many series there are. */
  get series(): number {
    return this.rows.reduce((most, row) => Math.max(most, row.length), 0);
  }

  /** The points of one series, oldest first. NaN where a line did not have it. */
  points(series: number): number[] {
    return this.rows.map((row) => row[series] ?? NaN);
  }

  /** The newest value of each series. */
  get last(): readonly number[] {
    return this.rows.at(-1) ?? [];
  }

  /** The lowest and the highest value on the plot, widened to round numbers. Null when there is nothing to plot. */
  get range(): readonly [low: number, high: number] | null {
    let [low, high] = [Infinity, -Infinity];
    for (const row of this.rows) {
      for (const v of row) {
        if (v < low) low = v;
        if (v > high) high = v;
      }
    }
    if (low > high) return null;
    return roundRange(low, high);
  }
}

/** Widens a range to numbers that read well: 0 to 1000 and not 13 to 987. */
export function roundRange(low: number, high: number): readonly [number, number] {
  const span = high - low || Math.abs(high) || 1;
  const step = 10 ** Math.floor(Math.log10(span));
  const unit = [1, 2, 5, 10].map((k) => (k * step) / 10).findLast((u) => span / u >= 4) ?? step / 10;
  const [a, b] = [Math.floor(low / unit) * unit, Math.ceil(high / unit) * unit];
  return [Number(a.toPrecision(12)), Number((a === b ? b + unit : b).toPrecision(12))];
}

/** Round numbers between `low` and `high` for the lines of a plot: 250, 500, 750 and not 325, 550, 775. About `most` of them. */
export function ticks(low: number, high: number, most: number): number[] {
  const rough = (high - low) / Math.max(1, most);
  if (!(rough > 0)) return [low];
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10].map((k) => k * power).find((s) => s >= rough * (1 - 1e-9)) ?? 10 * power;
  const list: number[] = [];
  for (let k = Math.ceil(low / step - 1e-9); k * step <= high + step * 1e-9; k++) list.push(Number((k * step).toPrecision(12)));
  return list;
}
