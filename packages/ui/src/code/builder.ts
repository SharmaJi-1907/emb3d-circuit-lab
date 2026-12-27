// Building and uploading: one piece of work at a time, and always clear about which step it is at and which one failed.
// No page here, so that it can be tested without a browser.
import type { BoardId, BuildIssue, BuildResult, CodeEvent, CodeTools, Finding, Outcome } from '@anu/contract';
import { Signal } from '../core/signal.ts';

export type Work = 'build' | 'upload' | 'examine' | 'tools';

/** The code and the board as they are now. */
export interface Source {
  readonly sketch: Readonly<Record<string, string>>;
  readonly board: BoardId;
}

export interface Uploaded {
  readonly port: string;
  readonly outcome: Outcome;
  /** A Python program that was only started, and is not kept on the board. */
  readonly tried?: true;
}

const textOf = (error: unknown): string => (error instanceof Error && error.message ? error.message : 'Something unexpected went wrong.');

const same = (a: Source, b: Source): boolean => {
  const names = Object.keys(a.sketch);
  return a.board === b.board && names.length === Object.keys(b.sketch).length && names.every((name) => a.sketch[name] === b.sketch[name]);
};

export class Builder {
  /** The work, its progress or a result changed. */
  readonly changed = new Signal();

  private readonly code: CodeTools;
  private readonly source: () => Source;
  private doing: Work | null = null;
  private told: { readonly text: string; readonly share: number | null } | null = null;
  private built: { readonly from: Source; readonly result: BuildResult; readonly debug: boolean } | null = null;
  private building: { readonly answer: Promise<BuildResult>; readonly debug: boolean } | null = null;
  private sent: Uploaded | null = null;
  /** The Python program that was started last. */
  private running: Source | null = null;
  private found: readonly Finding[] | null = null;
  private fetched: Outcome | null = null;
  /** Goes up when another project comes, so a build that ends later is known to be the old project's. */
  private project = 0;

  constructor(code: CodeTools, source: () => Source) {
    this.code = code;
    this.source = source;
  }

  /** What is going on now, or null. */
  get work(): Work | null {
    return this.doing;
  }
  /** A line about the work, and how far it is from 0 to 1 when that is known. */
  get progress(): { readonly text: string; readonly share: number | null } | null {
    return this.told;
  }
  /** The last build, also when the code has changed since. */
  get result(): BuildResult | null {
    return this.built?.result ?? null;
  }
  /** Whether the last build is of the code and the board as they are now. */
  get fresh(): boolean {
    return this.built !== null && same(this.built.from, this.source());
  }
  /** The last build, when it still is the program for the code and the board as they are now. Never one for debugging. */
  get ready(): Extract<BuildResult, { ok: true }> | null {
    return this.fresh && !this.building && !this.built?.debug && this.built?.result.ok ? this.built.result : null;
  }
  /** Whether the last build was one for debugging: a program of its own, which is never the one for a real board. */
  get forDebug(): boolean {
    return this.built?.debug ?? false;
  }
  /** How the last upload went. Forgotten with the next build. */
  get uploaded(): Uploaded | null {
    return this.sent;
  }
  /** What the connection doctor found, in the order it looked. */
  get findings(): readonly Finding[] | null {
    return this.found;
  }
  /** How fetching the build tools went, when it failed. */
  get toolsTrouble(): string | null {
    return this.fetched && !this.fetched.ok ? this.fetched.text : null;
  }

  /** Give it every event of the code tools. */
  hear(event: CodeEvent): void {
    if (event.type !== 'progress' || !this.doing) return;
    this.told = { text: event.text, share: event.share };
    this.changed.emit();
  }

  /**
   * Builds the code as it is now. A second call while it builds waits for the same answer. `debug`: for stopping it
   * line by line on a virtual board; a build of the other kind that is going on is waited for first.
   */
  build(debug = false): Promise<BuildResult> {
    const { building } = this;
    if (building) return building.debug === debug ? building.answer : building.answer.then(() => this.build(debug));
    const from = this.source();
    const { project } = this;
    this.begin('build');
    this.sent = this.found = this.fetched = null;
    const answer = (debug ? this.code.build(from.sketch, from.board, { debug }) : this.code.build(from.sketch, from.board))
      .catch((error: unknown): BuildResult => ({ ok: false, reason: 'failed', issues: [], text: textOf(error) }))
      .then((result) => {
        // What the debugger needs is big and is the caller's: it is not kept with the result that the screen shows.
        const { debug: _, ...shown } = { debug: undefined, ...result };
        if (project === this.project) this.built = { from, result: shown, debug };
        this.building = null;
        this.end();
        return result;
      });
    this.building = { answer, debug };
    return answer;
  }

  /** Stops a build or a download. An upload is never stopped: half a program on a chip helps nobody. */
  stop(): void {
    if (this.doing === 'build' || this.doing === 'tools') void this.code.stop();
  }

  /** Builds if the code changed, then sends the program to the real board. Answers true when it arrived. */
  async upload(port: string): Promise<boolean> {
    if (this.doing && this.doing !== 'build') return false;
    // Never the program of a build for debugging: that one is not for a real board.
    const result = this.ready ?? (await this.build());
    // The build failed: its problems are on the screen, and nothing was sent.
    if (!result.ok) return false;
    const { board } = this.source();
    this.begin('upload');
    const outcome = await this.code.upload(result.program, board, port).catch((error: unknown): Outcome => ({ ok: false, text: textOf(error) }));
    this.sent = { port, outcome };
    this.found = outcome.ok ? null : (outcome.findings ?? (await this.code.examine(port, board).catch(() => null)));
    this.end();
    return outcome.ok;
  }

  /**
   * Python is not built: the files go to the real board as they are. `keep`: they stay there and start with the board.
   * Answers true when the program is on the board.
   */
  async sendPython(port: string, keep: boolean): Promise<boolean> {
    if (this.doing) return false;
    const { sketch } = this.source();
    const files = Object.fromEntries(Object.entries(sketch).filter(([name]) => name.endsWith('.py')));
    this.startPython();
    this.begin('upload');
    const outcome = await (keep ? this.code.savePython(files, port) : this.code.runPython(files, port)).catch((error: unknown): Outcome => ({ ok: false, text: textOf(error) }));
    this.sent = { port, outcome, ...(keep ? {} : { tried: true }) };
    this.found = outcome.ok ? null : (outcome.findings ?? null);
    this.end();
    return outcome.ok;
  }

  /** A Python program starts, on a real board or in the circuit. What an earlier one stopped with is forgotten. */
  startPython(): void {
    this.running = this.source();
    this.built = this.sent = this.found = this.fetched = null;
    this.changed.emit();
  }

  /** The Python program ended. The errors it stopped with are shown as the mistakes of a build are. */
  endPython(issues: readonly BuildIssue[]): void {
    const from = this.running;
    if (!from || !issues.length) return;
    this.built = { from, result: { ok: false, reason: 'errors', issues, text: issues.map((i) => i.text).join('\n') }, debug: false };
    this.changed.emit();
  }

  /** Asks the connection doctor. `port` is null when no board was found at all. */
  async examine(port: string | null): Promise<void> {
    if (this.doing) return;
    this.begin('examine');
    this.found = await this.code.examine(port, this.source().board).catch((): Finding[] => [{ check: 'cable', state: 'unknown', text: 'The connection could not be checked.' }]);
    this.end();
  }

  /** Fetches arduino-cli. The user has agreed to the download. Answers true when it is there. */
  async getTools(): Promise<boolean> {
    if (this.doing) return false;
    this.begin('tools');
    this.fetched = await this.code.getTools().catch((error: unknown): Outcome => ({ ok: false, text: textOf(error) }));
    this.end();
    return this.fetched.ok;
  }

  /** Another project: nothing that was built belongs to it. */
  forget(): void {
    this.project++;
    this.running = null;
    this.built = this.sent = this.found = this.fetched = null;
    this.changed.emit();
  }

  private begin(work: Work): void {
    this.doing = work;
    this.told = null;
    this.changed.emit();
  }

  private end(): void {
    this.doing = null;
    this.told = null;
    this.changed.emit();
  }
}
