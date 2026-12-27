// One piece of work at a time: a build, a download, or removing something. They all use the same folders.
import type { Running } from './cli.ts';

/** `fetch` is anything that downloads; `change` is removing a pack or a library. */
export type Kind = 'build' | 'fetch' | 'change';

const BUSY: Readonly<Record<Kind, string>> = {
  build: 'Anu is building your code. Wait until it is finished, or stop it.',
  fetch: 'Anu is still downloading something. Wait until it is finished, or stop it.',
  change: 'Anu is still removing something. Try again in a moment.',
};

export class Job {
  readonly kind: Kind;
  /** For downloads we do ourselves. */
  readonly abort = new AbortController();
  readonly done: Promise<void>;
  stopped = false;
  private running: Running | undefined;
  private finish!: () => void;

  constructor(kind: Kind) {
    this.kind = kind;
    this.done = new Promise((resolve) => (this.finish = resolve));
  }

  /** The program doing the work now, so that `stop` reaches it. */
  attach(running: Running): void {
    this.running = running;
    if (this.stopped) running.stop();
  }

  stop(): void {
    this.stopped = true;
    this.abort.abort();
    this.running?.stop();
  }

  end(): void {
    this.finish();
  }
}

export class Work {
  private job: Job | undefined;

  /** Answers the job, or the reason why it cannot start now. A new build ends the build that is running. */
  async begin(kind: Kind): Promise<Job | string> {
    while (this.job) {
      const old = this.job;
      if (kind !== 'build' || old.kind !== 'build') return BUSY[old.kind];
      old.stop();
      await old.done;
    }
    const job = new Job(kind);
    this.job = job;
    void job.done.then(() => {
      if (this.job === job) this.job = undefined;
    });
    return job;
  }

  /** Stops a build or a download. Removing is quick and is left to finish, so that nothing stays half removed. */
  stop(): void {
    if (this.job && this.job.kind !== 'change') this.job.stop();
  }
}
