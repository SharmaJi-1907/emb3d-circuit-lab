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

/** What a virtual board is to run. */
export type BoardProgram =
  /** Intel HEX, for a board with an AVR chip. `debug`: it was built for debugging, so it can be stopped and stepped. */
  | { readonly kind: 'hex'; readonly hex: string; readonly debug?: DebugInfo }
  /** A UF2 file, for a board with an RP2040. */
  | { readonly kind: 'uf2'; readonly bytes: Uint8Array }
  /** The user's own files for a board that runs MicroPython. `main.py` is what starts; the others can be imported. */
  | { readonly kind: 'python'; readonly files: readonly { readonly name: string; readonly text: string }[] };

export type ToSim =
  | { readonly type: 'load'; readonly netlist: Netlist }
  | { readonly type: 'run' }
  | { readonly type: 'pause' }
  /** Back to time zero, with every capacitor empty. */
  | { readonly type: 'reset' }
  /** Simulated seconds for each real second. 1 is real time. */
  | { readonly type: 'speed'; readonly value: number }
  /** `key`: which button of a part that has more than one, by its name: a keypad's `7` or `A`, a joystick's `stick`, a remote control's `up`. */
  | { readonly type: 'press'; readonly part: PartId; readonly down: boolean; readonly key?: string }
  /** Puts a compiled program (Intel HEX) on a virtual board and starts it. Null takes it off. It stays when the circuit changes. */
  | { readonly type: 'program'; readonly part: PartId; readonly hex: string | null; /** The program was built for debugging: it can be stopped and stepped. */ readonly debug?: DebugInfo }
  /** The same for any kind of program. */
  | { readonly type: 'program'; readonly part: PartId; readonly program: BoardProgram | null }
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

/**
 * What a display shows. Seven-segment: `wide` 8 (a to g, then the point) for each digit; the point of the second of
 * four digits is the colon of a clock. Bar graph: a dot a bar. RGB: 3 for each light. A pixel screen: its pixels, row
 * by row; for a character LCD how dark each dot is, 80 × 16 without the gaps between the characters, and its
 * backlight is in `Frame.glow`.
 */
export interface Shown {
  readonly part: PartId;
  readonly wide: number;
  readonly high: number;
  /** 0 dark, 255 brightest: `wide` × `high` of them, or three times as many (red, green, blue) when `colour`. */
  readonly dots: Uint8Array;
  readonly colour?: boolean;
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
  /** Only parts with a display. */
  readonly shown: readonly Shown[];
  /** Only parts that turn: degrees now, for a motor since the start. */
  readonly turned: readonly { readonly part: PartId; readonly degrees: number }[];
  /** Only parts that make a sound at this moment: its tone in hertz and how loud it is, 0 to 1. */
  readonly sounds?: readonly { readonly part: PartId; readonly hz: number; readonly loud: number }[];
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
  /**
   * `loading`: Python and the user's files are being put on the board, and the circuit waits for it. `running`: the
   * program has started. `ended`: a Python program came to its end, or stopped with an error.
   */
  | { readonly type: 'program-state'; readonly part: PartId; readonly state: 'loading' | 'running' | 'ended' }
  /** The program stopped because of a mistake in it. `at`: the user's file and the line, when that is known. */
  | { readonly type: 'program-error'; readonly part: PartId; readonly text: string; readonly at: { readonly file: string; readonly line: number } | null }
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
