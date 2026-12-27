// One animation frame for the whole window, so nothing is drawn twice and nothing is drawn when nothing changed.

/** In this order: take the newest data, draw it, then say that it was drawn. */
export type Phase = 'take' | 'draw' | 'done';
const PHASES: readonly Phase[] = ['take', 'draw', 'done'];

const waiting: Record<Phase, Set<() => void>> = { take: new Set(), draw: new Set(), done: new Set() };
let asked = false;

/** Runs `job` once in the next frame. Asked for during a frame, a later phase of that same frame still counts. */
export function soon(job: () => void, phase: Phase = 'draw'): void {
  waiting[phase].add(job);
  if (asked) return;
  asked = true;
  requestAnimationFrame(run);
}

function run(): void {
  for (const phase of PHASES) {
    const jobs = [...waiting[phase]];
    waiting[phase].clear();
    for (const job of jobs) {
      try {
        job();
      } catch (error) {
        // Reported like any other error, but the rest of the window goes on being drawn.
        queueMicrotask(() => {
          throw error;
        });
      }
    }
  }
  asked = PHASES.some((phase) => waiting[phase].size > 0);
  if (asked) requestAnimationFrame(run);
}
