// Messages between the window and the simulator, which runs in its own process.
// Live data is "newest wins": the simulator never lets more than MAX_WAITING frames queue up.
import type { PartId, PropValue } from './circuit.ts';
import type { DebugInfo, SourceLine } from './code.ts';

export const SIM_PROTOCOL = 1;
export const MAX_WAITING = 2;

export interface NetPart {
  readonly id: PartId;
  readonly type: string;
  /** Every value the part has, defaults filled in. */
  readonly props: Readonly<Record<string, PropValue>>;
  /** Net number for each pin, in the order of the part definition's `pins`. */
  readonly nets: readonly number[];
}

/** The circuit as the simulator needs it: no positions, no wires, only which pins are joined. */
export interface Netlist {
  /** Goes up with every change, so a late answer about an old circuit can be recognised. */
  readonly rev: number;
  readonly netCount: number;
  readonly parts: readonly NetPart[];
}

export interface ScopeSetup {
  /** Net for channel 1 and channel 2, or null when the channel is off. */
  readonly nets: readonly [number | null, number | null];
  /** Simulated seconds across the whole screen. */
  readonly window: number;
  readonly trigger: { readonly channel: 1 | 2; readonly level: number; readonly slope: 'rise' | 'fall' } | null;
}

export type ToSim =
  | { readonly type: 'load'; readonly netlist: Netlist }
  | { readonly type: 'run' }
  | { readonly type: 'pause' }
  /** Back to time zero, with every capacitor empty. */
  | { readonly type: 'reset' }
  /** Simulated seconds for each real second. 1 is real time. */
  | { readonly type: 'speed'; readonly value: number }
  | { readonly type: 'press'; readonly part: PartId; readonly down: boolean }
  /** Puts a compiled program (Intel HEX) on a virtual board and starts it. Null takes it off. It stays when the circuit changes. */
  | { readonly type: 'program'; readonly part: PartId; readonly hex: string | null; /** The program was built for debugging: it can be stopped and stepped. */ readonly debug?: DebugInfo }
  /** The lines at which the program of a board stops, before it runs them. They stay when another program comes. */
  | { readonly type: 'stops'; readonly part: PartId; readonly lines: readonly SourceLine[] }
  /**
   * For a program that is being debugged. `go`: on from where it stopped. `next`: to the next line of this function.
   * `into`: to the next line, also inside a function the line calls. `out`: until this function has finished.
   * `pause`: stops it where it is. The whole circuit stops with the program, and goes on with it.
   */
  | { readonly type: 'debug'; readonly part: PartId; readonly act: 'go' | 'next' | 'into' | 'out' | 'pause' }
  /** Text typed into the serial monitor of a virtual board. */
  | { readonly type: 'serial-in'; readonly part: PartId; readonly text: string }
  | { readonly type: 'scope'; readonly setup: ScopeSetup }
  /** The window has drawn this frame. */
  | { readonly type: 'ack'; readonly seq: number };

export type WarningLevel = 'info' | 'warn' | 'danger';
export interface Warning {
  /** Fixed name for tests and help pages, for example `led-no-resistor`. */
  readonly code: string;
  readonly level: WarningLevel;
  /** Plain words: what is wrong and what to do. */
  readonly text: string;
  readonly parts: readonly PartId[];
}

export interface ScopeTrace {
  /** Simulated time of the first sample. */
  readonly start: number;
  /** Simulated seconds between samples. */
  readonly step: number;
  /** Volts. An empty array when the channel is off. */
  readonly channels: readonly [Float32Array, Float32Array];
  readonly triggered: boolean;
}

export interface Frame {
  readonly type: 'frame';
  readonly seq: number;
  readonly rev: number;
  readonly running: boolean;
  /** Simulated seconds since the start. */
  readonly time: number;
  /** Simulated seconds per real second it is managing now. Below `speed` it cannot keep up. */
  readonly rate: number;
  /** Volts on each net against ground. NaN: nothing sets a voltage there. */
  readonly volts: Float32Array;
  /** Amps going into each pin: part after part, pin after pin (see `pinOffsets`). NaN: not known. */
  readonly amps: Float32Array;
  /** What a multimeter would show for each part, `METER_VALUES` numbers a part: see `Meter`. NaN: not known. */
  readonly meters: Float32Array;
  /** 0 to 1 for each part: how bright it looks. 0 for a part that does not glow. */
  readonly glow: Float32Array;
  readonly warnings: readonly Warning[];
  readonly scope: ScopeTrace | null;
}

/** One function that is running, as it stood when the program stopped. */
export interface DebugFrame {
  /** Where it is in the program, in bytes. For a function that called another: where it goes on afterwards. */
  readonly pc: number;
  /** The stack pointer of whoever called it: the same for as long as the function runs. */
  readonly base: number;
  /** r0 to r31 as this function has them. -1: not known, because a function it called may have used the register. */
  readonly registers: readonly number[];
}

/** Where a program that is being debugged has stopped, and what the chip holds at that moment. */
export interface DebugStop {
  /** `stop`: at a line the user marked. `step`: after going one step. `pause`: because the user asked. */
  readonly why: 'stop' | 'step' | 'pause';
  /** The functions that are running, the innermost first. Empty when that could not be worked out. */
  readonly frames: readonly DebugFrame[];
  /** The chip's memory from address 0: its registers, its ports and its RAM. */
  readonly memory: Uint8Array;
}

export type FromSim =
  | { readonly type: 'ready'; readonly protocol: number }
  | Frame
  /** What the program of a virtual board has printed since the last message. */
  | { readonly type: 'serial-out'; readonly part: PartId; readonly text: string }
  /** The program of a virtual board could not be started. */
  | { readonly type: 'program-failed'; readonly part: PartId; readonly text: string }
  /** The program of a board has stopped for the debugger, and the circuit with it. Null: it is no longer stopped (it goes on, it started again, or it could not be paused). */
  | { readonly type: 'stopped'; readonly part: PartId; readonly at: DebugStop | null }
  /** The circuit could not be simulated at all. The simulator stays alive and waits for another one. */
  | { readonly type: 'failed'; readonly rev: number; readonly text: string };

/** The places of one part's numbers in `Frame.meters`: averages and RMS values over the last whole cycles, or about 0.1 s. Volts from pin 1 to pin 2, amps into pin 1, and the watts the whole part takes in (below 0: it gives them). */
export const Meter = { meanVolts: 0, rmsVolts: 1, meanAmps: 2, rmsAmps: 3, meanWatts: 4 } as const;
export const METER_VALUES = 5;

/** Where each part's pins begin in `Frame.amps`. */
export function pinOffsets(netlist: Netlist): Map<PartId, number> {
  const offsets = new Map<PartId, number>();
  let at = 0;
  for (const part of netlist.parts) {
    offsets.set(part.id, at);
    at += part.nets.length;
  }
  return offsets;
}
