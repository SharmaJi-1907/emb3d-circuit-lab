// The open project and what is picked in it. Everything that changes a project goes through `run`.
import type { Circuit, End, Point, PropValue, Sketch } from '@anu/contract';
import { propOf } from '@anu/contract';
import { clipFromText, clipOf, clipToText, Doc, newProject, Refused, type Change, type Clip, type Command, type DefOf } from '@anu/document';
import { Signal } from '../core/signal.ts';

export interface PinMark {
  readonly part: string;
  readonly pin: string;
}

export class Editor {
  /** The circuit or the name changed. */
  readonly changed = new Signal<readonly Change[]>();
  readonly pickedChanged = new Signal();
  /** Another project was opened. */
  readonly replaced = new Signal();
  /** Something could not be done. The text is for the user. */
  readonly refused = new Signal<string>();

  readonly defOf: DefOf;
  private current: Doc;
  private stop: () => void;
  private selection: ReadonlySet<string> = new Set();
  private pinMark: PinMark | null = null;
  private clip: Clip | null = null;
  private pastes = 0;
  private gestures = 0;
  /** Made by a newer Anu: look and switch on, but change nothing. */
  readOnly = false;

  constructor(defOf: DefOf) {
    this.defOf = defOf;
    this.current = new Doc(newProject(), defOf);
    this.stop = this.watch();
  }

  get doc(): Doc {
    return this.current;
  }
  get circuit(): Circuit {
    return this.current.circuit;
  }
  /** The code: file name to text. Empty when the project has none. */
  get sketch(): Sketch {
    return this.current.sketch;
  }
  get picked(): ReadonlySet<string> {
    return this.selection;
  }
  /** A pin of the picked part that is looked for, for example from the 3D Boards screen. It goes with the picking. */
  get marked(): PinMark | null {
    return this.pinMark;
  }
  /** The one picked part, if exactly one thing is picked. */
  get onlyPart(): string | undefined {
    const [id] = this.selection;
    return this.selection.size === 1 && id !== undefined && this.circuit.parts.has(id) ? id : undefined;
  }

  replace(doc: Doc, readOnly = false): void {
    this.stop();
    this.current = doc;
    this.readOnly = readOnly;
    this.stop = this.watch();
    this.pick([]);
    this.replaced.emit();
    this.changed.emit([]);
  }

  /** A name for one drag or one slide, so that all its changes are one undo step. */
  gesture(what: string): string {
    return `${what} ${++this.gestures}`;
  }

  run(name: string, commands: Command | readonly Command[], merge?: string): readonly Change[] | null {
    if (this.readOnly) {
      this.refused.emit('This project was made by a newer Anu, so it can only be looked at.');
      return null;
    }
    return this.try(name, commands, merge);
  }

  private try(name: string, commands: Command | readonly Command[], merge?: string): readonly Change[] | null {
    try {
      return this.current.run(name, commands, merge);
    } catch (error) {
      if (!(error instanceof Refused)) throw error;
      this.refused.emit(error.message);
      return null;
    }
  }

  /** Changes a switch or a slider on the circuit. Allowed in a read-only project: it is using it, not editing it. */
  operate(part: string, value: PropValue, merge?: string): void {
    const item = this.circuit.parts.get(part);
    const def = item && this.defOf(item.type);
    if (!item || !def?.controls) return;
    this.try(`Use ${item.label}`, { do: 'set-prop', part, key: def.controls, value }, merge);
  }

  /** What a click on a switch changes it to. */
  toggled(part: string): PropValue | undefined {
    const item = this.circuit.parts.get(part);
    const def = item && this.defOf(item.type);
    const prop = def?.props.find((p) => p.key === def.controls);
    if (!item || !def || !prop) return undefined;
    const now = propOf(def, item.props, prop.key);
    if (prop.kind === 'flag') return !now;
    if (prop.kind === 'choice') return prop.options[(prop.options.findIndex((o) => o.value === now) + 1) % prop.options.length]?.value;
    return now === prop.max ? prop.min : prop.max;
  }

  pick(ids: Iterable<string>): void {
    const next = new Set([...ids].filter((id) => this.has(id)));
    if (next.size === this.selection.size && [...next].every((id) => this.selection.has(id))) return;
    this.selection = next;
    if (this.onlyPart !== this.pinMark?.part) this.pinMark = null;
    this.pickedChanged.emit();
  }

  /** Picks a part and marks one of its pins. Null takes the mark off, and leaves the part picked. */
  mark(pin: PinMark | null): void {
    if (pin) this.pick([pin.part]);
    if (pin?.part === this.pinMark?.part && pin?.pin === this.pinMark?.pin) return;
    this.pinMark = pin;
    this.pickedChanged.emit();
  }

  pickAll(): void {
    const { parts, wires, junctions } = this.circuit;
    this.pick([...parts.keys(), ...wires.keys(), ...junctions.keys()]);
  }

  /** Both answer whether anything was changed. `merge`: the undo step it belongs to. */
  turn(merge?: string): boolean {
    return this.transform('Turn', 'turn', merge);
  }
  mirror(merge?: string): boolean {
    return this.transform('Mirror', 'mirror', merge);
  }
  private transform(name: string, how: 'turn' | 'mirror', merge?: string): boolean {
    return this.selection.size > 0 && this.run(name, { do: how, ids: [...this.selection] }, merge) !== null;
  }

  remove(): void {
    if (this.selection.size) this.run('Delete', { do: 'delete', ids: [...this.selection] });
  }

  /** Answers with the text for the clipboard, or null when no part is picked. */
  copy(): string | null {
    const clip = clipOf(this.circuit, this.selection);
    if (!clip.parts.length) return null;
    this.clip = clip;
    this.pastes = 0;
    return clipToText(clip);
  }

  /** `text`: from the clipboard. Without it, what was copied here last. `at`: where the middle goes. Answers what was put down. */
  paste(text?: string, at?: Point, merge?: string): readonly string[] {
    const clip = text === undefined ? this.clip : clipFromText(text, this.defOf);
    if (!clip?.parts.length) {
      this.refused.emit('There is no copied part to paste.');
      return [];
    }
    this.pastes++;
    const xs = clip.parts.map((p) => p.x);
    const ys = clip.parts.map((p) => p.y);
    const by = at
      ? { x: at.x - Math.round((Math.min(...xs) + Math.max(...xs)) / 2), y: at.y - Math.round((Math.min(...ys) + Math.max(...ys)) / 2) }
      : { x: this.pastes * 2, y: this.pastes * 2 };
    return this.putClip('Paste', clip, by, merge);
  }

  duplicate(merge?: string): readonly string[] {
    const clip = clipOf(this.circuit, this.selection);
    if (clip.parts.length) return this.putClip('Duplicate', clip, { x: 2, y: 2 }, merge);
    this.refused.emit('Pick a part first.');
    return [];
  }

  private putClip(name: string, clip: Clip, by: Point, merge?: string): readonly string[] {
    const ids = this.run(name, { do: 'paste', clip, by }, merge)?.map((c) => c.id) ?? [];
    if (ids.length) this.pick(ids);
    return ids;
  }

  setProbe(channel: 1 | 2, at: End | null): void {
    this.run(at ? `Clip channel ${channel}` : `Take off channel ${channel}`, { do: 'set-probe', channel, at });
  }

  private has(id: string): boolean {
    const c = this.circuit;
    return c.parts.has(id) || c.wires.has(id) || c.junctions.has(id);
  }

  private watch(): () => void {
    return this.current.watch((changes) => {
      this.pick(this.selection);
      this.changed.emit(changes);
    });
  }
}
