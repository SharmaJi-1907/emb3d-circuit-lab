// One Run for the whole window: the power of the circuit and, when a board in it has a program, that program too.
import { Signal } from '../core/signal.ts';
import type { Live } from './live.ts';

/** Why a program did not start, in one sentence, and where to put it right. */
export interface Trouble {
  /** Empty when the user said no to a question: then nothing is shown. */
  readonly text: string;
  /** What the button says that leads there. */
  readonly label?: string;
  readonly show?: () => void;
}

/** What the Code screen offers for the program of the board in the circuit. F5 there and Run here are the same thing. */
export interface Program {
  /** The circuit has a board that can run a program, and the project has code for it. */
  ready(): boolean;
  /** Builds if it is not built or was changed, loads it, and powers the circuit. Never throws. */
  run(): Promise<{ readonly ok: true } | ({ readonly ok: false } & Trouble)>;
  /** While it builds or fetches the tools for it. */
  building(): boolean;
  /** `building()` changed, or a build came further. */
  readonly changed: Signal;
  /** Stops a build that is under way. */
  stop(): void;
}

export class Run {
  /** `building` changed. */
  readonly changed = new Signal();
  private readonly live: Live;
  private readonly program: () => Program | null;
  private readonly trouble: (trouble: Trouble) => void;
  private watched: Program | null = null;
  private was = false;

  /** `program`: null while the circuit has no board, so that the Code screen is not made for nothing. */
  constructor(live: Live, program: () => Program | null, trouble: (trouble: Trouble) => void) {
    this.live = live;
    this.program = program;
    this.trouble = trouble;
  }

  get building(): boolean {
    return this.watched?.building() ?? false;
  }

  /** The Code screen exists from now on: what it builds shows on the Run button too. */
  watch(program: Program): void {
    if (this.watched === program) return;
    this.watched = program;
    program.changed.on(() => {
      // It also tells how far a build has come, which changes nothing here.
      if (this.building === this.was) return;
      this.was = this.building;
      this.changed.emit();
    });
  }

  /** Runs what stands still; stops what runs or is being built. */
  toggle(): void {
    if (this.building) return this.watched?.stop();
    if (this.live.on) return this.live.setPower(false);
    const program = this.program();
    if (!program?.ready()) return this.live.setPower(true);
    this.watch(program);
    void program.run().then((result) => {
      if (!result.ok && result.text) this.trouble(result);
    });
  }
}
