// What each board runs, from the message with the program until it ends. Some programs are only ready after a while.
import type { BoardProgram, FromSim, PartId } from '@anu/contract';
import type { SimResult } from '../../vendor/bredbord/index.js';
import { deviceOf } from '../devices.ts';
import { isAvr, programOf, type Loaded } from '../program.ts';
import type { Assets } from './assets.ts';
import { load } from './load.ts';
import { PythonOutput } from './python-output.ts';

interface Around {
  readonly send: (message: FromSim) => void;
  /** Which part this is, or undefined when it is not in the circuit now. */
  readonly typeOf: (part: PartId) => string | undefined;
  /** The program of this board is ready to start. */
  readonly ready: (part: PartId) => void;
}

export class BoardPrograms {
  /** The programs as the engine takes them. */
  readonly loaded = new Map<PartId, Loaded>();
  /** Programs that nothing has been done for yet, because their board is not in the circuit. */
  private readonly asked = new Map<PartId, BoardProgram>();
  private readonly busy = new Map<PartId, AbortController>();
  private readonly pythons = new Map<PartId, readonly string[]>();
  private readonly outputs = new Map<PartId, PythonOutput>();
  /** Boards whose program has crashed, as the window was told. */
  private readonly crashed = new Set<PartId>();
  private readonly assets: Assets;
  private readonly around: Around;

  constructor(assets: Assets, around: Around) {
    this.assets = assets;
    this.around = around;
  }

  /** Whether a board is getting its program now. */
  get loading(): boolean {
    return this.busy.size > 0;
  }
  /** Whether this board has a program that is not ready yet. */
  waits(part: PartId): boolean {
    return this.busy.has(part) || this.asked.has(part);
  }

  /** Gives a board a program, or none. False when nothing has changed by it, or when it failed, which the window was told. */
  set(part: PartId, program: BoardProgram | null): boolean {
    const type = this.around.typeOf(part);
    if (program?.kind === 'hex' && type !== undefined) return this.setHex(part, type, program.hex);
    const had = this.drop(part);
    if (!program) return had;
    this.asked.set(part, program);
    this.look();
    return true;
  }

  /** A compiled program needs no time, so it starts at once. One that can't be used leaves what was there. */
  private setHex(part: PartId, type: string, hex: string): boolean {
    try {
      const board = deviceOf(type)?.board;
      if (!board) throw new Error('this part is not a board that runs programs');
      if (!isAvr(board.chip)) throw new Error('this board does not take Intel HEX files, which are for boards with an AVR chip');
      const loaded = programOf(hex, board.chip);
      this.drop(part);
      this.loaded.set(part, loaded);
      this.running(part);
      return true;
    } catch (error) {
      this.failed(part, error);
      return false;
    }
  }

  /** The debugger knows the memory of this chip only. */
  canDebug(part: PartId): boolean {
    const type = this.around.typeOf(part);
    return type === undefined || deviceOf(type)?.board?.chip === 'atmega328p';
  }

  /** Starts to load the programs whose board is there now. */
  look(): void {
    for (const [part, program] of this.asked) {
      const type = this.around.typeOf(part);
      if (type === undefined) continue;
      this.asked.delete(part);
      if (program.kind === 'hex') {
        this.setHex(part, type, program.hex);
        continue;
      }
      const chip = deviceOf(type)?.board?.chip;
      if (chip) void this.load(part, chip, program);
      else this.failed(part, new Error('this part is not a board that runs programs'));
    }
  }

  private async load(part: PartId, chip: Parameters<typeof load>[0], program: BoardProgram): Promise<void> {
    const stop = new AbortController();
    this.busy.set(part, stop);
    this.around.send({ type: 'program-state', part, state: 'loading' });
    try {
      const loaded = await load(chip, program, this.assets, stop.signal);
      if (stop.signal.aborted) return;
      this.busy.delete(part);
      this.loaded.set(part, loaded);
      if (program.kind === 'python') this.pythons.set(part, program.files.map((f) => f.name));
      this.running(part);
      this.around.ready(part);
    } catch (error) {
      if (stop.signal.aborted) return;
      this.busy.delete(part);
      this.failed(part, error);
    }
  }

  /** Takes the program of a board away. True if it had one. */
  private drop(part: PartId): boolean {
    this.busy.get(part)?.abort();
    this.outputs.delete(part);
    this.pythons.delete(part);
    this.crashed.delete(part);
    const had = [this.busy.delete(part), this.asked.delete(part), this.loaded.delete(part)];
    return had.includes(true);
  }

  failed(part: PartId, error: unknown): void {
    this.around.send({ type: 'program-failed', part, text: `The program can't be started: ${error instanceof Error ? error.message : String(error)}` });
  }

  private running(part: PartId): void {
    this.crashed.delete(part);
    const files = this.pythons.get(part);
    if (files) this.outputs.set(part, new PythonOutput(files));
    this.around.send({ type: 'program-state', part, state: 'running' });
  }

  /** The circuit starts from the beginning, and every program with it. */
  again(): void {
    for (const part of this.loaded.keys()) this.running(part);
  }

  /** The program of a board has printed this. */
  printed(part: PartId, text: string): void {
    for (const what of this.outputs.get(part)?.hear(text) ?? []) {
      if (what !== 'again' && what.error) this.around.send({ type: 'program-error', part, ...what.error });
      this.around.send({ type: 'program-state', part, state: what === 'again' ? 'running' : 'ended' });
    }
  }

  /** Looks whether a chip has stopped for good, and whether one that had is running again after a reset. */
  check(mcus: SimResult['mcus']): void {
    for (const [part, { fault }] of mcus) {
      if (fault && !this.crashed.has(part)) {
        this.crashed.add(part);
        this.around.send({ type: 'program-error', part, text: `The program crashed: ${fault}`, at: null });
        this.around.send({ type: 'program-state', part, state: 'ended' });
      } else if (!fault && this.crashed.has(part)) this.running(part);
    }
  }
}
