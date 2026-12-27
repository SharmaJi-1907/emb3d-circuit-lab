// The one place where a project changes. Screens, shortcuts, tests and later the AI all call `run`.
import type { Circuit, Project, Sketch } from '@anu/contract';
import { applyChanges, applySketch, isFileCommand, plan, planFile, type Change, type Command } from './edits.ts';
import type { DefOf } from './geometry.ts';
import { makeId, type MakeId } from './ids.ts';

export const emptyCircuit = (): Circuit => ({ parts: new Map(), wires: new Map(), junctions: new Map(), probes: new Map(), bench: new Map() });

export const newProject = (name = 'Untitled', id = makeId()): Project => ({ id, name, circuit: emptyCircuit(), sketch: new Map() });

interface Step {
  readonly name: string;
  readonly changes: readonly Change[];
  /** Commands with the same key, one after another, are one undo step: a slider being dragged. */
  readonly merge: string | undefined;
  /** The IDs of the parts in their order before a step that took some away: undo puts them back where they were, not at the end. The breadboard places parts in this order. */
  readonly order?: readonly string[];
}

const MAX_UNDO = 1000;

export class Doc {
  private state: Project;
  private past: Step[] = [];
  private future: Step[] = [];
  private savedAt: Step | undefined;
  /** False once the saved state can no longer be reached by undo or redo. */
  private savedReachable = true;
  /** False once the oldest steps were dropped. */
  private reachesStart = true;
  private readonly listeners = new Set<(changes: readonly Change[]) => void>();

  readonly defOf: DefOf;
  private readonly newId: MakeId;

  constructor(project: Project, defOf: DefOf, newId: MakeId = makeId) {
    this.state = project;
    this.defOf = defOf;
    this.newId = newId;
  }

  get project(): Project {
    return this.state;
  }
  get circuit(): Circuit {
    return this.state.circuit;
  }
  /** The code: file name to text. */
  get sketch(): Sketch {
    return this.state.sketch;
  }
  get undoName(): string | undefined {
    return this.past.at(-1)?.name;
  }
  get redoName(): string | undefined {
    return this.future.at(-1)?.name;
  }
  /** Whether there is anything a save would write. */
  get dirty(): boolean {
    return !this.savedReachable || this.past.at(-1) !== this.savedAt;
  }

  /** Does the commands as one undo step: all of them, or none. Throws `Refused`. */
  run(name: string, commands: Command | readonly Command[], merge?: string): readonly Change[] {
    let { circuit, sketch } = this.state;
    const total = new Map<string, Change>();
    for (const command of 'do' in commands ? [commands] : commands) {
      const changes = isFileCommand(command) ? planFile(sketch, command) : plan(circuit, command, this.defOf, this.newId);
      circuit = applyChanges(circuit, changes);
      sketch = applySketch(sketch, changes);
      gather(total, changes);
    }
    const changes = settled(total);
    if (!changes.length) return changes;
    const last = this.past.at(-1);
    const order = changes.some((c) => c.table === 'parts' && !c.after) ? [...this.state.circuit.parts.keys()] : undefined;
    if (merge !== undefined && last?.merge === merge && !this.future.length && last !== this.savedAt) {
      const both = new Map<string, Change>();
      gather(both, last.changes);
      gather(both, changes);
      this.past[this.past.length - 1] = { name, changes: settled(both), merge, order: last.order ?? order };
    } else {
      this.past.push({ name, changes, merge, order });
    }
    if (this.future.length) {
      if (this.savedReachable && this.savedAt && this.future.includes(this.savedAt)) this.savedReachable = false;
      this.future = [];
    }
    if (this.past.length > MAX_UNDO) {
      const dropped = this.past.shift();
      this.reachesStart = false;
      if (this.savedReachable && (this.savedAt === undefined || this.savedAt === dropped)) this.savedReachable = false;
    }
    this.become(circuit, sketch, changes);
    return changes;
  }

  undo(): boolean {
    const step = this.past.pop();
    if (!step) return false;
    this.future.push(step);
    const back = step.changes.map((c) => ({ ...c, before: c.after, after: c.before }) as Change);
    const circuit = applyChanges(this.circuit, back);
    this.become(step.order ? { ...circuit, parts: inOrder(circuit.parts, step.order) } : circuit, applySketch(this.sketch, back), back);
    return true;
  }

  redo(): boolean {
    const step = this.future.pop();
    if (!step) return false;
    this.past.push(step);
    this.become(applyChanges(this.circuit, step.changes), applySketch(this.sketch, step.changes), step.changes);
    return true;
  }

  /** Call this before writing the files, and what it answers when they are written: the user may go on working meanwhile. */
  beginSave(): () => void {
    const step = this.past.at(-1);
    return () => {
      this.savedAt = step;
      // The step may be gone: joined with a later one, or cut off by an undo and a new change.
      this.savedReachable = step ? this.past.includes(step) || this.future.includes(step) : this.reachesStart;
    };
  }

  /** For work brought back after a crash: it differs from what is on disk. */
  markUnsaved(): void {
    this.savedReachable = false;
  }

  /** The name comes from the folder it is saved in, so it is not part of undo. */
  rename(name: string): void {
    this.state = { ...this.state, name };
    this.tell([]);
  }

  /** Called after every change. Answers with a function that stops it. */
  watch(listener: (changes: readonly Change[]) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private become(circuit: Circuit, sketch: Sketch, changes: readonly Change[]): void {
    this.state = { ...this.state, circuit, sketch };
    this.tell(changes);
  }

  private tell(changes: readonly Change[]): void {
    for (const listener of [...this.listeners]) listener(changes);
  }
}

/** The same items, those named in `order` first and in that order. */
function inOrder<T>(items: ReadonlyMap<string, T>, order: readonly string[]): Map<string, T> {
  const rank = new Map(order.map((id, i) => [id, i]));
  return new Map([...items].sort(([a], [b]) => (rank.get(a) ?? order.length) - (rank.get(b) ?? order.length)));
}

/** Adds changes to a set where each item appears once: its first `before` and its last `after`. */
function gather(total: Map<string, Change>, changes: readonly Change[]): void {
  for (const c of changes) {
    // With the table, because a file may have any name, also one that a part has as its ID.
    const key = `${c.table} ${c.id}`;
    const old = total.get(key);
    total.set(key, old ? ({ ...c, before: old.before } as Change) : c);
  }
}

const settled = (total: ReadonlyMap<string, Change>): Change[] => [...total.values()].filter((c) => c.before !== c.after);
