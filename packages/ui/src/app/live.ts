// The window's side of the simulator: what is sent to it, and the newest answer.
//
// A frame is numbered by net, and net numbers change with the circuit. So each circuit sent keeps its own net numbers,
// and a frame is only used when it answers the last circuit sent.
import type { BoardProgram, Circuit, DebugInfo, DebugStop, End, Frame, FromSim, Netlist, ScopeSetup, SimLink, SourceLine, ToSim } from '@anu/contract';
import { Meter, METER_VALUES, pinOffsets, SIM_PROTOCOL } from '@anu/contract';
import { endKey, netsOf, type Nets } from '@anu/document';
import { soon } from '../core/frame.ts';
import { Signal } from '../core/signal.ts';
import { planCurrents, type WireCurrents } from '../logic/currents.ts';
import type { Editor } from './editor.ts';

interface Sent {
  readonly netlist: Netlist;
  readonly nets: Nets;
  readonly offsets: ReadonlyMap<string, number>;
  readonly order: ReadonlyMap<string, number>;
  readonly currents: WireCurrents;
  readonly mark: string;
}

/** What is on the screen: a frame together with the circuit it belongs to. */
interface Shown extends Sent {
  readonly frame: Frame;
  readonly wires: ReadonlyMap<string, number>;
}

export type ProgramState = Extract<FromSim, { type: 'program-state' }>['state'];
export type ScopeSettings = Pick<ScopeSetup, 'window' | 'trigger'>;

/** If a circuit gets no answer in this time, the next one is sent anyway. */
const PATIENCE = 250;

export class Live {
  /** New values, or none any more. Called inside an animation frame when it comes from the simulator. */
  readonly changed = new Signal();
  /** Power, pause, speed, trouble, or a program put on a board or taken off. */
  readonly stateChanged = new Signal();
  /** What the program of a virtual board has printed. Not inside an animation frame, and often. */
  readonly printed = new Signal<{ readonly part: string; readonly text: string }>();
  /** A program could not be started on its board. The text is for the user. */
  readonly programFailed = new Signal<{ readonly part: string; readonly text: string }>();
  /** A Python program on a virtual board stopped with an error. */
  readonly programError = new Signal<Extract<FromSim, { type: 'program-error' }>>();
  /** A program that is being debugged stopped at a line, or is no longer stopped. See `halted`. */
  readonly debugChanged = new Signal();
  /** A pause was asked for and the program could not be paused: it is not running (its board has no power). */
  readonly notPaused = new Signal();
  /** The board whose program was asked to pause, until the simulator answers. */
  private pausing: string | null = null;

  private readonly link: SimLink;
  private readonly editor: Editor;
  private power = false;
  private stopped = false;
  private pace = 1;
  private problem: string | null = null;
  private up = false;

  private revision = 0;
  private sent: Sent | null = null;
  private sentAt = 0;
  private answered = true;
  /** The circuit changed since the last one was sent. */
  private behind = false;
  private patience: ReturnType<typeof setTimeout> | undefined;
  private shown: Shown | null = null;
  private newest: Frame | null = null;
  private toAck: number[] = [];
  private scope: ScopeSettings = { window: 0.1, trigger: null };
  private scopeSent = '';
  private readonly held = new Set<string>();
  /** The program on each virtual board. Kept here too, because a simulator that had to start again has lost them. */
  private readonly programs = new Map<string, { readonly program: BoardProgram; readonly name: string }>();
  /** What the simulator last said about each program. */
  private readonly states = new Map<string, ProgramState>();
  /** The lines at which the program of each board stops. Kept here too, like the programs. */
  private readonly stops = new Map<string, readonly SourceLine[]>();
  private stoppedAt: { readonly part: string; readonly at: DebugStop } | null = null;
  private docNets: { circuit: Circuit; nets: Nets } | null = null;

  constructor(link: SimLink, editor: Editor) {
    this.link = link;
    this.editor = editor;
    link.listen({
      message: (m) => this.hear(m),
      up: () => this.start(),
      down: (text) => this.stop(text),
    });
    editor.changed.on((changes) => {
      // Typing code changes no circuit, and neither does moving a part on the breadboard.
      if (changes.length && changes.every((c) => c.table === 'sketch' || c.table === 'bench')) return;
      for (const part of this.programs.keys()) if (!editor.circuit.parts.has(part)) this.setProgram(part, null);
      this.behind = true;
      this.offer();
    });
    editor.replaced.on(() => {
      this.setPower(false);
      for (const part of [...this.programs.keys()]) this.setProgram(part, null);
    });
  }

  get on(): boolean {
    return this.power;
  }
  get paused(): boolean {
    return this.stopped;
  }
  get speed(): number {
    return this.pace;
  }
  /** Why there are no live values although the power is on. */
  get trouble(): string | null {
    return this.problem;
  }
  /** The frame on the screen, or null when there is nothing live to show. */
  get frame(): Frame | null {
    return this.shown?.frame ?? null;
  }
  /** Who is joined to whom in the circuit as it is now. Also without power. */
  get nets(): Nets {
    const circuit = this.editor.circuit;
    if (this.docNets?.circuit !== circuit) this.docNets = { circuit, nets: netsOf(circuit, this.editor.defOf, 0) };
    return this.docNets.nets;
  }

  setPower(on: boolean): void {
    if (this.power === on) return;
    this.power = on;
    this.stopped = false;
    this.problem = on && !this.up ? 'Starting the simulator…' : null;
    this.held.clear();
    this.letGo();
    if (on) this.begin();
    else {
      if (this.up) this.link.send({ type: 'pause' });
      this.forget();
    }
    this.stateChanged.emit();
  }

  setPaused(paused: boolean): void {
    if (!this.power || this.stopped === paused) return;
    this.stopped = paused;
    if (this.up) this.link.send({ type: paused ? 'pause' : 'run' });
    // The circuit and the program only ever go on together.
    if (!paused) this.letGo();
    this.stateChanged.emit();
  }

  reset(): void {
    if (this.power && this.up) this.link.send({ type: 'reset' });
  }

  setSpeed(value: number): void {
    this.pace = value;
    if (this.power && this.up) this.link.send({ type: 'speed', value });
    this.stateChanged.emit();
  }

  press(part: string, down: boolean): void {
    if (!this.power || down === this.held.has(part)) return;
    if (down) this.held.add(part);
    else this.held.delete(part);
    if (this.up) this.link.send({ type: 'press', part, down });
    // The picture shows a held button as closed.
    this.changed.emit();
  }
  isPressed(part: string): boolean {
    return this.held.has(part);
  }
  /** The buttons held down now, as one word: it changes when one of them does. */
  get pressed(): string {
    return [...this.held].join();
  }

  /** Puts a program on a virtual board, or takes it off with null. A text is Intel HEX. `name` is what the user calls it. */
  setProgram(part: string, given: string | BoardProgram | null, name = '', debug?: DebugInfo): void {
    const program = typeof given === 'string' ? ({ kind: 'hex', hex: given, ...(debug ? { debug } : {}) } as const) : given;
    this.states.delete(part);
    if (program === null) {
      if (!this.programs.delete(part)) return;
    } else this.programs.set(part, { program, name });
    // With the power off the simulator may not know the board yet. It gets the program when the power comes on.
    if (this.up && (this.power || program === null)) this.link.send(programFor(part, program));
    if (this.stoppedAt?.part === part) this.letGo();
    this.stateChanged.emit();
  }
  /** What the debugger knows about the program on a board, or undefined when that program was not built for debugging. */
  debugOn(part: string): DebugInfo | undefined {
    const program = this.programs.get(part)?.program;
    return program?.kind === 'hex' ? program.debug : undefined;
  }

  /** The lines at which the program of a board stops, before it runs them. */
  setStops(part: string, lines: readonly SourceLine[]): void {
    this.stops.set(part, lines);
    if (this.up && this.power) this.link.send({ type: 'stops', part, lines });
  }

  /** Where a program stopped for the debugger, with what the chip holds. Null: no program is stopped. */
  get halted(): { readonly part: string; readonly at: DebugStop } | null {
    return this.stoppedAt;
  }

  /** Goes on, takes a step, or pauses a program that is being debugged. The circuit stops and goes with it. */
  debug(part: string, act: Extract<ToSim, { type: 'debug' }>['act']): void {
    if (!this.power || !this.up || !this.debugOn(part)) return;
    this.link.send({ type: 'debug', part, act });
    this.pausing = act === 'pause' ? part : null;
    if (act === 'pause') return;
    this.stopped = false;
    this.letGo();
    this.stateChanged.emit();
  }

  private letGo(): void {
    if (!this.stoppedAt) return;
    this.stoppedAt = null;
    this.debugChanged.emit();
  }
  /** The name of the program on a board, or undefined when it has none. */
  programOn(part: string): string | undefined {
    return this.programs.get(part)?.name;
  }

  /** Whether a program is still being put on its board, runs, or came to its end. Undefined: the simulator has not said, or the power is off. */
  programState(part: string): ProgramState | undefined {
    return this.power ? this.states.get(part) : undefined;
  }

  /** The programs on the boards, as one word: it changes when one of them does. */
  get loaded(): string {
    return [...this.programs].map(([part, program]) => `${part}:${program.name}`).join();
  }

  /** Text typed into the serial monitor, for the program of a virtual board. */
  type(part: string, text: string): void {
    if (this.power && this.up && this.programs.has(part)) this.link.send({ type: 'serial-in', part, text });
  }

  setScope(settings: ScopeSettings): void {
    this.scope = settings;
    if (this.power && this.up) this.sendScope();
  }

  /** Volts against ground. NaN when nobody knows. */
  volts(end: End): number {
    const net = this.shown?.nets.of(end);
    return net === undefined ? NaN : (this.shown?.frame.volts[net] ?? NaN);
  }

  /** Amps from the wires into this pin. */
  amps(part: string, pin: string): number {
    const slot = this.shown && slotOf(this.shown, this.editor, part, pin);
    return slot === undefined || slot === null ? NaN : (this.shown?.frame.amps[slot] ?? NaN);
  }

  /** Amps in a wire, from its end `a` to its end `b`. */
  wireAmps(wire: string): number {
    return this.shown?.wires.get(wire) ?? NaN;
  }

  glow(part: string): number {
    const at = this.shown?.order.get(part);
    return at === undefined ? 0 : (this.shown?.frame.glow[at] ?? 0);
  }

  /** What a multimeter on this part would show: an average or an RMS value over the last cycles. NaN when nobody knows. */
  meter(part: string, value: keyof typeof Meter): number {
    const at = this.shown?.order.get(part);
    return at === undefined ? NaN : (this.shown?.frame.meters?.[at * METER_VALUES + Meter[value]] ?? NaN);
  }

  private hear(message: FromSim): void {
    if (message.type === 'ready') {
      if (message.protocol !== SIM_PROTOCOL) this.fail('This simulator belongs to another version of Anu. Please install Anu again.');
      return;
    }
    if (message.type === 'serial-out') {
      // The simulator tells the state of a new program before its first text. What comes earlier is from the program before.
      if (this.power && this.states.has(message.part)) this.printed.emit(message);
      return;
    }
    if (message.type === 'program-state') {
      if (!this.programs.has(message.part)) return;
      this.states.set(message.part, message.state);
      this.stateChanged.emit();
      return;
    }
    if (message.type === 'program-error') {
      if (this.power && this.programs.has(message.part)) this.programError.emit(message);
      return;
    }
    if (message.type === 'program-failed') {
      if (this.programs.delete(message.part)) this.stateChanged.emit();
      this.programFailed.emit(message);
      return;
    }
    if (message.type === 'stopped') {
      if (!this.power || !this.debugOn(message.part)) return;
      if (!message.at && !this.stoppedAt && this.pausing === message.part) this.notPaused.emit();
      this.pausing = null;
      this.stoppedAt = message.at && { part: message.part, at: message.at };
      // The simulator has paused the circuit with the program.
      if (message.at) this.stopped = true;
      this.debugChanged.emit();
      this.stateChanged.emit();
      return;
    }
    if (message.type === 'frame') this.toAck.push(message.seq);
    const current = this.power && message.rev === this.sent?.netlist.rev;
    if (current) this.answered = true;
    if (message.type === 'failed') {
      if (current) this.fail(message.text);
    } else if (current) this.newest = message;
    soon(this.take, 'take');
    if (current && this.behind) this.offer();
  }

  private readonly take = (): void => {
    const frame = this.newest;
    this.newest = null;
    if (frame && this.sent && frame.rev === this.sent.netlist.rev) {
      const hadTrouble = this.problem !== null;
      this.problem = null;
      this.shown = { ...this.sent, frame, wires: this.sent.currents(frame.amps) };
      if (hadTrouble) this.stateChanged.emit();
      this.changed.emit();
    }
    soon(this.acknowledge, 'done');
  };

  private readonly acknowledge = (): void => {
    if (this.up) for (const seq of this.toAck) this.link.send({ type: 'ack', seq });
    this.toAck = [];
  };

  private start(): void {
    this.up = true;
    this.toAck = [];
    if (this.power) {
      this.problem = null;
      this.begin();
      this.stateChanged.emit();
    }
  }

  private stop(text: string): void {
    this.up = false;
    this.toAck = [];
    this.letGo();
    if (this.power) this.fail(text);
  }

  private fail(text: string): void {
    this.problem = text;
    this.forgetValues();
    this.stateChanged.emit();
  }

  private begin(): void {
    if (!this.up) return;
    this.sent = null;
    this.answered = true;
    this.offer();
    // Every program starts from its beginning when the power comes on.
    for (const [part, lines] of this.stops) this.link.send({ type: 'stops', part, lines });
    this.states.clear();
    for (const [part, { program }] of this.programs) this.link.send(programFor(part, program));
    this.letGo();
    this.link.send({ type: 'speed', value: this.pace });
    this.link.send({ type: 'reset' });
    if (!this.stopped) this.link.send({ type: 'run' });
  }

  private forget(): void {
    this.sent = null;
    this.newest = null;
    clearTimeout(this.patience);
    this.forgetValues();
  }

  private forgetValues(): void {
    this.shown = null;
    this.changed.emit();
  }

  /**
   * Sends the circuit if it differs from the last one sent. While that one has no answer yet it waits: otherwise
   * dragging a slider would send circuits faster than answers come, and no answer would ever be about the newest.
   */
  private offer(): void {
    if (!this.power || !this.up) return;
    if (!this.answered) {
      const left = this.sentAt + PATIENCE - performance.now();
      if (left > 0) {
        clearTimeout(this.patience);
        this.patience = setTimeout(() => this.offer(), left);
        return;
      }
    }
    this.behind = false;
    const circuit = this.editor.circuit;
    const nets = netsOf(circuit, this.editor.defOf, this.revision + 1);
    // Moving things about changes no connection. Then the simulator need not know, only our own drawing does.
    const loose = [...circuit.junctions.keys()].map((junction) => nets.of({ junction }));
    const wires = [...circuit.wires.values()].map((w) => [w.id, endKey(w.a), endKey(w.b)]);
    const mark = JSON.stringify([nets.netlist.parts, loose, [...circuit.junctions.keys()], wires]);
    if (this.sent?.mark === mark) {
      this.sendScope();
      return;
    }
    this.revision++;
    const { netlist } = nets;
    const offsets = pinOffsets(netlist);
    const order = new Map(netlist.parts.map((p, i) => [p.id, i]));
    const slot = (part: string, pin: string): number | undefined => slotOf({ offsets }, this.editor, part, pin);
    this.sent = { netlist, nets, offsets, order, currents: planCurrents(circuit, slot), mark };
    this.sentAt = performance.now();
    this.answered = false;
    this.scopeSent = '';
    this.link.send({ type: 'load', netlist });
    this.sendScope();
  }

  private sendScope(): void {
    if (!this.sent) return;
    const probes = [...this.editor.circuit.probes.values()];
    const net = (channel: 1 | 2): number | null => {
      const probe = probes.find((p) => p.channel === channel);
      return (probe && this.sent?.nets.of(probe.at)) ?? null;
    };
    const setup: ScopeSetup = { nets: [net(1), net(2)], ...this.scope };
    const mark = JSON.stringify(setup);
    if (mark === this.scopeSent) return;
    this.scopeSent = mark;
    this.link.send({ type: 'scope', setup });
  }
}

const programFor = (part: string, program: BoardProgram | null): ToSim =>
  program === null || program.kind === 'hex' ? { type: 'program', part, hex: program?.hex ?? null, ...(program?.debug ? { debug: program.debug } : {}) } : { type: 'program', part, program };

function slotOf(from: { offsets: ReadonlyMap<string, number> }, editor: Editor, part: string, pin: string): number | undefined {
  const base = from.offsets.get(part);
  const type = editor.circuit.parts.get(part)?.type;
  const at = type === undefined ? -1 : (editor.defOf(type)?.pins.findIndex((p) => p.id === pin) ?? -1);
  return base === undefined || at < 0 ? undefined : base + at;
}

