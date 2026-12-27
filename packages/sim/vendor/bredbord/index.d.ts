// What we use of the engine, written by hand. check.ts proves that it matches the real thing.

export interface PartDoc {
  id: string;
  def: string;
  pins: readonly number[];
  value?: number;
  ohms?: number;
  state?: number;
  /** A compiled program for a Nano: its program memory as base64 (see `encodeBytes`). Without one it does nothing. */
  firmware?: string;
  around?: Record<string, number>;
  /** For a board with a chip of its own: a Pico or an ESP32. */
  image?: BoardImage;
}
/** What a Pico or an ESP32 runs: makes a chip, not yet powered, with the program in its flash. Another object is another program. */
export interface BoardImage {
  make(): BoardCore;
}
/** The chip of such a board. What its circuit needs of it stays inside the engine. */
export interface BoardCore {
  power(): void;
  /** Its own time, µs. */
  now(): number;
  run(us: number): void;
  /** Its serial port: whether it's there yet, a byte for it (false if it can't take one now), and what it has said. */
  listens(): boolean;
  put(byte: number): boolean;
  said(): Uint8Array;
  /** Why it can't go on, or ''. */
  readonly fault: string;
}
export interface PicoCore extends BoardCore {
  flash(): Uint8Array;
}
export interface Esp32Core extends BoardCore {
  /** A copy of what is in its flash. */
  flash(): Uint8Array;
}
/** A supply that isn't a rail: at most `limit` amps at `volts` volts, out of its + and back to its −. */
export interface SupplyDoc {
  id: string;
  plus: number;
  minus: number;
  volts: number;
  limit: number;
}
export interface GeneratorDoc {
  id: string;
  out: number;
  gnd: number;
  wave: 'sine' | 'square' | 'triangle';
  hz: number;
  /** From the bottom of the wave to its top. */
  volts: number;
  offset: number;
}
export interface CircuitDoc {
  nets: number;
  /** Nets held at a fixed voltage. */
  rails: ReadonlyMap<number, number>;
  parts: readonly PartDoc[];
  supplies: readonly SupplyDoc[];
  generators: readonly GeneratorDoc[];
}

export const GENERATOR_OHMS: number;
/** Bytes of flash on a Pico. */
export const PICO_FLASH: number;
export function makePico(core: WebAssembly.Module, rom: Uint8Array, flash: Uint8Array): PicoCore;
/** Without `compile` it goes through its program an instruction at a time, which is quicker for one that runs only once. */
export function makeEsp32(core: WebAssembly.Module, rom: Uint8Array, pieces: readonly { at: number; bytes: Uint8Array }[], compile?: boolean): Esp32Core;
/** What a DS3231 with a battery in it takes for the time of day when it starts. */
export function setWallClock(now: () => Date): void;

/** A chip that a compiled program (Intel HEX) can be for. */
export interface AvrChip {
  readonly name: string;
  /** Its program memory, bytes. */
  readonly flash: number;
}
export const ATMEGA328P: AvrChip;
export const ATMEGA2560: AvrChip;
/** The program memory of such a chip from Intel HEX text. Throws an Error that says what is wrong with the text. */
export function parseFirmwareHex(text: string, chip: AvrChip): Uint8Array;
export function encodeBytes(bytes: Uint8Array): string;

export interface NetCurve {
  at(t: number): number;
}
export interface Problem {
  partId?: string;
  message: string;
  /** How bad it was at its worst. It stays listed after it has gone. */
  keep?: number;
}
/** A light inside a part. */
export interface Light {
  current: number;
  /** 0 to 1. */
  brightness: number;
}
/** What a character LCD on its own 16 pins shows. */
export interface LcdReading {
  /** Row by row, 16 rows of 16 characters' worth of dots: bit 4 of each is the leftmost of five. */
  dots: Uint8Array;
  /** How dark the dots are that are on, and those that are off, 0 to 1. */
  contrast: number;
  ghost: number;
}
export interface SimResult {
  leds: ReadonlyMap<string, Light>;
  /** Seven-segment displays: a to g, then the point. Bar graphs, RGB LEDs and the backlight of an LCD: each of their lights. */
  segments: ReadonlyMap<string, readonly Light[]>;
  lcds: ReadonlyMap<string, LcdReading>;
  chips: ReadonlyMap<string, { powered: boolean }>;
  /**
   * Boards that have power and a program. `unheld`: header pins the program reads with nothing holding them. `fault`:
   * why a Pico or an ESP32 isn't running, or ''.
   */
  mcus: ReadonlyMap<string, { led: boolean; unheld?: readonly number[]; fault?: string }>;
  /** Boards whose supply fell so low that they started again, since the last result. */
  restarted: ReadonlySet<string>;
  /** Modules that have power: what each one's model keeps. The classes below say which it is. */
  modules: ReadonlyMap<string, object>;
  problems: readonly Problem[];
}
export interface Budget {
  /** performance.now() time to stop by. */
  deadline?: number;
  maxEvents?: number;
  /** Checked after each moment something switches: true stops the circuit right there. */
  stop?: () => boolean;
}

/** Somebody who follows a Nano's program and can stop it: see `ProgramWatch` in engine/sim/chips.ts. */
export interface ProgramWatch {
  /** By an instruction's place in the program, in words: not 0 where `asks` is called before it runs. Another array, or null, changes them. */
  marks: Uint8Array | null;
  /** True stops the program before the instruction at `pc`, in words. `data` is the chip's memory, `program` its instructions. */
  asks(pc: number, data: Uint8Array, program: Uint16Array): boolean;
  /** Where it has stopped, once the circuit has come to the same moment. It stays there until this is null again and the chip is roused. */
  stopped: { readonly pc: number; readonly data: Uint8Array; readonly program: Uint16Array } | null;
}

export class Simulator {
  time: number;
  /** Called after everything that switches, and after every rebuild. */
  watcher: (() => void) | null;
  /** Called just before the circuit runs on from `from` to `to` with nothing switching in between. */
  between: ((from: number, to: number) => void) | null;
  reset(): void;
  /** `pressed`: buttons held down on modules, each as the part's id, `:` and the button (`k1:5`). */
  update(doc: CircuitDoc, pressed?: ReadonlySet<string>): void;
  /** Runs on. Answers how many seconds it managed. */
  advance(seconds: number, budget?: Budget): number;
  lookAt(nets: readonly number[]): void;
  netVolts(net: number): number;
  /** Every net's voltage right now, into `out` by the nets' numbers: NaN where nothing sets one. */
  allVolts(out: Float64Array): void;
  netVoltsAt(net: number, t: number): number;
  netCurve(net: number): NetCurve | null;
  /** When the next thing switches by itself: Infinity if nothing will. */
  readonly nextEventTime: number;
  /** Whether a voltage is moving by itself just now, with nothing switching. */
  readonly moving: boolean;
  /** Has somebody follow a Nano's program; null ends that. It stays through every `update` and `restart`. */
  watch(id: string, watch: ProgramWatch | null): void;
  /** A Nano whose watcher has let it go runs on from this moment. */
  rouse(id: string): void;
  /** A Nano's program starts again at the next `update`. */
  restart(id: string): void;
  /** Text typed into the serial monitor of a Nano whose program is running. */
  type(id: string, text: string): void;
  /** What a Nano's program has printed since this was last called. */
  takeSerial(id: string): string;
  /** Forgets the averages of the last frame: until the circuit runs on, lights show how bright they are at this moment. */
  still(): void;
  /** Ends a frame: lights show how bright they were on average since the last one. */
  frame(): void;
  snapshot(): SimResult;
  /** Amps into every pin of every part, part after part as in the document. */
  pinAmps(out: Float64Array): void;
  /** What a generator would have between its OUT and its GND with nothing on it, volts. */
  openVolts(generator: GeneratorDoc): number;
  given(id: string): { amps: number; limited: boolean } | null;
}

// The models in `SimResult.modules` that keep something to be seen or heard. The engine makes them.
export abstract class Ssd1306 {
  /** 0 to 1: 0 while it is off. */
  readonly glow: number;
  /** Whether a dot of its 128 × 64 is lit. */
  lit(x: number, y: number): boolean;
}
export abstract class Lcd1602I2c {
  /** Its backlight, 0 to 1. */
  readonly glow: number;
  reading(): LcdReading;
}
export abstract class Pixels {
  /** Red, green and blue of each light, 0 to 255. */
  readonly colors: Uint8Array;
  /** What is left of its red, and of its green and blue, with too little voltage: 0 to 1. */
  readonly dim: readonly [red: number, others: number];
}
export abstract class Max7219 {
  /** A byte a row, the top one first, bit 7 at the left. */
  readonly rows: Uint8Array;
  readonly level: number;
}
export abstract class Tm1637 {
  /** The bars of each digit: a in bit 0 up to g in bit 6. Bit 7 of the second is the colon. */
  readonly shown: Uint8Array;
  readonly level: number;
}
export abstract class Servo {
  /** Degrees, 0 to 180. */
  readonly angle: number;
}
export abstract class Stepper {
  readonly degrees: number;
}
export abstract class Motor {
  readonly turns: number;
}
export abstract class ActiveBuzzer {
  readonly beeping: boolean;
}
/** A passive buzzer or a loudspeaker. */
export abstract class Sounder {
  /** The tone it makes at this circuit time, or null. */
  tone(now: number): { readonly hz: number; readonly loud: number } | null;
}
