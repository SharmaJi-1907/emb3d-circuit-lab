// Stops the program of a virtual board at lines of the user's code and takes it on step by step. It only decides where
// the program stops; reading the variables is the window's work, from what `stopped` hands it.
//
// The program was built so that every line of the user's own code starts at an address of its own (`DebugInfo.lines`).
// A step is "run on to the next such address that fits": for the next line, one in the same function or in one that
// called it; for going into a function, any; for leaving one, the first after the function has gone back to its
// caller. Which function is which is told by the stack pointer its caller had (`DebugFrame.base`), which stays the
// same for as long as a function runs.
import type { DebugFrame, DebugFunction, DebugInfo, DebugStop, DebugUnwind, SourceLine, ToSim } from '@anu/contract';
import type { ProgramWatch } from '../vendor/bredbord/index.js';

/** The program memory of an ATmega328P in instructions (words), and where its memory ends. */
const WORDS = 0x4000;
const MEMORY = 0x900;
const [SPL, SPH] = [0x5d, 0x5e];
/** Registers a function may use without putting them back, by the compiler's rules. */
const SCRATCH = [0, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 30, 31];
const MOST_FRAMES = 32;
/** How far up the stack the way back is looked for, in a function that does not say where it is. */
const LOOK_UP = 24;
/** A pause waits this many instructions at most for a place where the program can be read well. */
const SETTLE = 4000;

/** In `marks`: a line begins here; the user wants a stop here; a function being left goes back to here. */
const [LINE, STOP, BACK] = [1, 2, 4];

type Act = Extract<ToSim, { type: 'debug' }>['act'];

interface Step {
  readonly how: 'next' | 'into' | 'out' | 'pause';
  /**
   * The function of the user's that the step is counted from, by its base; once that has gone back, the next one of the
   * user's above it. Infinity: there is none (loop() has gone back to the board's own code), and any line will do.
   */
  base: number;
  /** Where the function goes back to, in words, or -1; and the base of the next one of the user's above it. */
  readonly back: number;
  readonly outer: number;
  /** It has gone back. */
  left: boolean;
  tries: number;
}

/** The newest of `sorted` that starts at or before `address` and has not ended there. */
function covering<T extends { readonly from: number; readonly to: number }>(sorted: readonly T[], address: number): T | undefined {
  let [low, high] = [0, sorted.length - 1];
  while (low < high) {
    const middle = (low + high + 1) >> 1;
    if (sorted[middle]!.from <= address) low = middle;
    else high = middle - 1;
  }
  const found = sorted[low];
  return found && found.from <= address && address < found.to ? found : undefined;
}

/** Whether the instruction before word `at` is a call, so that `at` is somewhere a function goes back to. */
function afterCall(program: Uint16Array, at: number): boolean {
  if (at < 1 || at >= program.length) return false;
  const before = program[at - 1]!;
  return (before & 0xf000) === 0xd000 || before === 0x9509 || (at >= 2 && (program[at - 2]! & 0xfe0e) === 0x940e);
}

const MOST = { lines: 50_000, functions: 5000, unwind: 50_000, saved: 64 };

/** Throws unless `list` is a list of things whose `fields` are whole numbers that fit an address. */
function rows(list: unknown, most: number, fields: readonly string[]): void {
  const whole = (value: unknown): boolean => Number.isInteger(value) && Math.abs(value as number) <= 2 ** 32;
  const good = Array.isArray(list) && list.length <= most && list.every((row: unknown) => typeof row === 'object' && row !== null && fields.every((field) => whole((row as Record<string, unknown>)[field])));
  if (!good) throw new Error('what was built for debugging cannot be read');
}

function check(info: DebugInfo): void {
  rows(info?.lines, MOST.lines, ['file', 'line', 'address']);
  rows(info.functions, MOST.functions, ['from', 'to', 'file']);
  rows(info.unwind, MOST.unwind, ['from', 'to', 'register', 'offset']);
  for (const row of info.unwind) rows(row.saved, MOST.saved, ['0', '1']);
}

export class Debugger {
  /** What the engine is given to stop the program with. */
  readonly watch: ProgramWatch;
  private readonly functions: readonly DebugFunction[];
  private readonly unwind: readonly DebugUnwind[];
  private readonly info: DebugInfo;
  /** For every instruction: `LINE`, `STOP` and `BACK`. */
  private readonly marks = new Uint8Array(WORDS);
  private stops = false;
  private step: Step | null = null;
  private why: DebugStop['why'] = 'stop';

  /** Throws when `info` is not what a build gives: it comes through the window. */
  constructor(info: DebugInfo, stops: readonly SourceLine[] = []) {
    check(info);
    this.info = info;
    const byStart = <T extends { readonly from: number }>(list: readonly T[]): T[] => [...list].sort((a, b) => a.from - b.from);
    this.functions = byStart(info.functions);
    this.unwind = byStart(info.unwind);
    for (const line of info.lines) if (line.start && this.inProgram(line.address)) this.marks[line.address >> 1]! |= LINE;
    this.watch = { marks: null, stopped: null, asks: (pc, data, program) => this.asks(pc, data, program) };
    this.setStops(stops);
  }

  private inProgram(address: number): boolean {
    return Number.isInteger(address) && address >= 0 && address < 2 * WORDS;
  }

  /** The lines at which the program stops before it runs them. A line without code of its own is left out. */
  setStops(lines: readonly SourceLine[]): void {
    const wanted = new Set(lines.map((l) => `${l.file}:${l.line}`));
    for (let i = 0; i < WORDS; i++) this.marks[i]! &= ~STOP;
    this.stops = false;
    for (const line of this.info.lines) {
      if (!line.start || !this.inProgram(line.address) || !wanted.has(`${line.file}:${line.line}`)) continue;
      this.marks[line.address >> 1]! |= STOP;
      this.stops = true;
    }
    this.publish();
  }

  /** Hands the engine the instructions it has to ask about: all that are marked during a step, otherwise only the stops, and without stops none. */
  private publish(): void {
    const { step, marks } = this;
    if (step?.how === 'pause') this.watch.marks = new Uint8Array(WORDS).fill(1);
    else if (step) this.watch.marks = marks.slice();
    else this.watch.marks = this.stops ? marks.map((m) => m & STOP) : null;
  }

  /** Whether the program is stopped now. */
  get stopped(): boolean {
    return this.watch.stopped !== null;
  }

  /** The program starts from its beginning: nothing of where it was holds any more. */
  restart(): void {
    this.end();
    this.watch.stopped = null;
  }

  /** Where the program has stopped, for the window. Null when it runs. */
  stop(): DebugStop | null {
    const at = this.watch.stopped;
    return at && { why: this.why, frames: this.frames(at.pc, at.data, at.program).frames, memory: at.data.slice() };
  }

  /**
   * Lets a stopped program go on, or stops a running one at the next place where it can be read well. Answers whether
   * there is anything to wait for. The caller rouses the chip.
   */
  act(act: Act): boolean {
    const at = this.watch.stopped;
    if (act === 'pause') {
      if (at) return false;
      this.step = { how: 'pause', base: Infinity, back: -1, outer: Infinity, left: false, tries: 0 };
      this.publish();
      return true;
    }
    if (!at) return false;
    this.end();
    if (act !== 'go') {
      // Counted from the innermost function of the user's own: inside a library there is nothing to step through.
      const frames = this.frames(at.pc, at.data, at.program).frames;
      const users = frames.map((f, i) => this.isUsers(i ? f.pc - 1 : f.pc));
      const from = users.indexOf(true);
      const back = from >= 0 && frames[from + 1] ? frames[from + 1]!.pc >> 1 : -1;
      if (back >= 0) this.marks[back]! |= BACK;
      this.step = { how: act, base: frames[from]?.base ?? Infinity, back, outer: frames[users.indexOf(true, from + 1)]?.base ?? Infinity, left: false, tries: 0 };
      this.publish();
    }
    this.watch.stopped = null;
    return true;
  }

  /** Gives up a pause that found nothing to stop: the board has no power, or its program does not run. */
  giveUp(): void {
    if (this.step?.how !== 'pause') return;
    this.end();
  }

  private end(): void {
    if (this.step && this.step.back >= 0) this.marks[this.step.back]! &= ~BACK;
    this.step = null;
    this.publish();
  }

  private isUsers(address: number): boolean {
    return (covering(this.functions, address)?.file ?? -1) >= 0;
  }

  /** Asked by the engine before a marked instruction runs: whether the program stops there. */
  private asks(pc: number, data: Uint8Array, program: Uint16Array): boolean {
    const mark = this.marks[pc] ?? 0;
    const { step } = this;
    const stops = mark & STOP ? 'stop' : step && this.fits(step, pc, mark, data, program) ? (step.how === 'pause' ? 'pause' : 'step') : null;
    if (!stops) return false;
    this.why = stops;
    this.end();
    return true;
  }

  private fits(step: Step, pc: number, mark: number, data: Uint8Array, program: Uint16Array): boolean {
    if (step.how === 'pause') {
      // In the user's own code it goes on to where a line begins, a few instructions away: in the middle of a line a
      // function may be giving back the room its variables were in. Elsewhere, to where the way back to main() is clear.
      const good = this.isUsers(2 * pc) ? (mark & LINE) !== 0 : this.frames(pc, data, program).whole;
      return good || ++step.tries > SETTLE;
    }
    const sp = data[SPL]! | (data[SPH]! << 8);
    // The function has gone back when the stack is as its caller had it. From then on the step is its caller's:
    // the same function running once more (the next interrupt, a second call in the same line) is not where it goes.
    if (mark & BACK && pc === step.back && !step.left && sp >= step.base) [step.left, step.base] = [true, step.outer];
    if (!(mark & LINE)) return false;
    const row = covering(this.unwind, 2 * pc);
    const base = row ? (row.register === 32 ? sp : data[28]! | (data[29]! << 8)) + row.offset : NaN;
    // Out of a function whose way back is not known: to whatever lies above it.
    if (step.how === 'out' && !step.left && step.base !== Infinity) return step.back < 0 && base > step.base;
    if (base >= step.base) return true;
    // Deeper: a function this one called, or an interrupt that came in between. A step never goes into an interrupt by itself.
    return (step.how === 'into' || step.base === Infinity) && !this.interrupts(pc, data, program, step.base);
  }

  /** Whether an interrupt handler is among the functions that run above the one with this base. */
  private interrupts(pc: number, data: Uint8Array, program: Uint16Array, base: number): boolean {
    for (const frame of this.frames(pc, data, program).frames) {
      if (frame.base >= base) return false;
      if (covering(this.functions, frame.pc)?.interrupt) return true;
    }
    return false;
  }

  /**
   * The functions that are running, the innermost first, each with the registers as it has them. `whole`: the way was
   * found back to main(), so every one of them is right.
   */
  private frames(pc: number, data: Uint8Array, program: Uint16Array): { frames: DebugFrame[]; whole: boolean } {
    const frames: DebugFrame[] = [];
    const registers = Array.from(data.subarray(0, 32));
    let at: number = 2 * pc;
    let sp: number = data[SPL]! | (data[SPH]! << 8);
    // A function that called another is one instruction before the place it goes on at.
    let called: boolean = false;
    while (frames.length < MOST_FRAMES) {
      const where: number = called ? at - 1 : at;
      const fn: DebugFunction | undefined = covering(this.functions, where);
      const row: DebugUnwind | undefined = covering(this.unwind, where);
      let base: number;
      if (row) {
        const from = row.register === 32 ? sp : registers[28]! < 0 || registers[29]! < 0 ? NaN : registers[28]! | (registers[29]! << 8);
        base = from + row.offset;
      } else {
        // Code that does not say how it keeps its stack (written by hand, in a library): the nearest thing on the stack that is a place after a call.
        base = NaN;
        for (let look = sp + 1; look <= sp + LOOK_UP && look + 1 < MEMORY && Number.isNaN(base); look++) {
          const back = (data[look]! << 8) | data[look + 1]!;
          if (afterCall(program, back) && covering(this.unwind, 2 * back - 1)) base = look + 1;
        }
        registers.fill(-1);
      }
      if (!(base > sp) || base >= MEMORY) return { frames, whole: false };
      frames.push({ pc: at, base, registers: [...registers] });
      if (fn?.name === 'main') return { frames, whole: true };
      const back: number = (data[base - 1]! << 8) | data[base]!;
      // An interrupt handler goes back to wherever the program was, not to a place after a call.
      if (back >= program.length || !(fn?.interrupt || afterCall(program, back))) return { frames, whole: false };
      for (const [register, offset] of row?.saved ?? []) {
        const kept = data[base + offset];
        if (register >= 0 && register < 32 && kept !== undefined) registers[register] = kept;
      }
      if (!fn?.interrupt) for (const register of SCRATCH) registers[register] = -1;
      sp = base;
      at = 2 * back;
      called = !fn?.interrupt;
    }
    return { frames, whole: false };
  }
}
