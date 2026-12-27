// What each chip does, pin by pin (pin numbers are the datasheet's, starting at 1), and how its
// inputs and outputs behave electrically for its logic family.

import type { PartDoc } from '../circuit';
import type { BoardRun } from './board/run';
import { L293D_MODEL, ULN2003A_MODEL } from './drivers';
import type { LcdState } from './lcd';
import { OPAMP_MODELS, type Amplifiers } from './opamps';
import type { I2cTarget } from './i2c';
import type { OpenReads } from './reads';

export type Bit = 0 | 1;
/** What an output pin is doing: driving low, driving high, or letting go (high impedance). */
export type Drive = Bit | null;
export type Family = 'LS' | 'HC' | 'CMOS' | 'NE555' | 'AVR' | 'C02' | 'RP2040' | 'ESP32' | 'ANALOG';

export interface FamilyTraits {
  /** High output level for a given supply voltage, and its source resistance. */
  voh: (vcc: number) => number;
  roh: number;
  vol: number;
  rol: number;
  /**
   * Bipolar TTL inputs: source ~0.4 mA when pulled low (g = 1/4kΩ to 1.6 V).
   * Above 1.6 V the junction is reverse-biased, so only a tiny leak current flows.
   */
  input: { volts: number; g: number; leak: number } | null;
  /** Input switching point for a given supply voltage, volts above the chip's ground. */
  threshold: (vcc: number) => number;
  /** Internal pull resistors, ohms; pull-ups go to the high output level. */
  pull: number;
  /**
   * The least supply it works from, volts: what its datasheet asks for, and where it goes off here. Parts
   * made for 5 V are let off a little: they carry on a bit under what they're guaranteed at.
   */
  supply: { min: number; off: number };
}

/** Inputs that switch at the same voltage whatever the supply (TTL, and parts made to be driven by it). */
const at = (volts: number) => (): number => volts;
/** CMOS inputs, which switch at about half the supply. */
const half = (vcc: number): number => vcc / 2;

export const FAMILIES: Readonly<Record<Family, FamilyTraits>> = {
  LS: {
    voh: (vcc) => vcc - 1.4,
    roh: 110,
    vol: 0.12,
    rol: 25,
    input: { volts: 1.6, g: 1 / 4000, leak: 1 / 200000 },
    threshold: at(1.3),
    pull: 20000,
    supply: { min: 4.75, off: 4 },
  },
  HC: {
    voh: (vcc) => vcc,
    roh: 45,
    vol: 0,
    rol: 30,
    input: null,
    threshold: half,
    pull: 20000,
    supply: { min: 2, off: 2 },
  },
  // The memories: 5 V parts with inputs a 74LS can drive.
  CMOS: {
    voh: (vcc) => vcc,
    roh: 100,
    vol: 0,
    rol: 50,
    input: null,
    threshold: at(1.4),
    pull: 20000,
    supply: { min: 4.5, off: 4 },
  },
  NE555: {
    voh: (vcc) => vcc - 1.7,
    roh: 12,
    vol: 0.1,
    rol: 8,
    input: null,
    threshold: half,
    pull: 20000,
    supply: { min: 4.5, off: 4 },
  },
  // The ATmega328P at a Nano's 16 MHz. Its brown-out detector resets it at 2.7 V: the fuses of the Uno, the Nano and the
  // Mega are 0xFD (Arduino's boards.txt), which is BODLEVEL 101 (ATmega328P datasheet, table 29-12). Between that and
  // 4.5 V it is outside its limits, but runs.
  AVR: {
    voh: (vcc) => vcc,
    roh: 25,
    vol: 0,
    rol: 25,
    input: null,
    threshold: half,
    pull: 35000,
    supply: { min: 4.5, off: 2.7 },
  },
  // The W65C02S: rail to rail, with outputs a little weaker than an HC gate's.
  C02: {
    voh: (vcc) => vcc,
    roh: 60,
    vol: 0,
    rol: 40,
    input: null,
    threshold: half,
    pull: 20000,
    supply: { min: 1.8, off: 1.8 },
  },
  // The RP2040's pads run from the Pico's own 3.3 V: 4 mA drive, 50 kΩ pulls.
  RP2040: {
    voh: () => 3.3,
    roh: 75,
    vol: 0,
    rol: 60,
    input: null,
    threshold: at(1.65),
    pull: 50000,
    supply: { min: 1.8, off: 1.8 },
  },
  // The ESP32's pads, on 3.3 V as well: 20 mA drive unless a program asks for another, 45 kΩ pulls.
  ESP32: {
    voh: () => 3.3,
    roh: 33,
    vol: 0,
    rol: 25,
    input: null,
    threshold: at(1.65),
    pull: 45000,
    supply: { min: 3, off: 2.43 },
  },
  // Op-amps and comparators, which have no levels: only their supply counts here (see opamps.ts).
  ANALOG: {
    voh: (vcc) => vcc,
    roh: 100,
    vol: 0,
    rol: 100,
    input: null,
    threshold: half,
    pull: 20000,
    supply: { min: 3, off: 3 },
  },
};

/** The least supply a chip works from, volts: its own, or its family's (see FamilyTraits.supply). */
export const supplyOf = (model: ChipModel): FamilyTraits['supply'] =>
  model.minVcc === undefined ? FAMILIES[model.family].supply : { min: model.minVcc, off: model.minVcc };

/**
 * What counts as high and low on a wire, volts, for everything that shows or counts levels. A 74LS output
 * lighting an LED straight off it only gets to about 1.8 V, and it's high; an open 74LS input sits at 1.6 V,
 * and it's neither.
 */
export const LOGIC_HIGH = 1.7;
export const LOGIC_LOW = 0.8;

/** How a voltage reads, everywhere one is shown: on wires, pins, probes and cards. */
export function logicLevel(v: number): 'high' | 'low' | 'between' | 'floating' {
  if (!Number.isFinite(v)) return 'floating';
  return v >= LOGIC_HIGH ? 'high' : v <= LOGIC_LOW ? 'low' : 'between';
}

/**
 * Somebody who follows a microcontroller's program and can stop it: a debugger. The processor runs a little ahead of
 * the circuit, so it stops in two steps: first the processor, at the instruction, then the circuit when it has come
 * to that moment. Only then is `stopped` set.
 */
export interface ProgramWatch {
  /** By an instruction's place in the program, in words: not 0 where `asks` is called before it runs. Another array, or null, changes them. */
  marks: Uint8Array | null;
  /** True stops the program before the instruction at `pc`, in words. `data` is the chip's memory, `program` its instructions. */
  asks(pc: number, data: Uint8Array, program: Uint16Array): boolean;
  /** Where it has stopped. It stays there until this is null again and the simulator is told to `rouse` the chip. */
  stopped: { readonly pc: number; readonly data: Uint8Array; readonly program: Uint16Array } | null;
}

export interface ChipIO {
  readonly vcc: number;
  /** Circuit time, seconds. */
  readonly now: number;
  /** The part being run, for chips with settings (a microcontroller's sketch). */
  readonly part: PartDoc;
  get(pin: number): Bit;
  rose(pin: number): boolean;
  fell(pin: number): boolean;
  /** Pin voltage above the chip's ground; NaN if nothing connects to it. */
  volts(pin: number): number;
  /** Where the pin's voltage is heading, ignoring capacitors that are still charging. */
  steady(pin: number): number;
  /** How quickly it's going there: 1 / its time constant, or 0 if it's holding still. */
  rate?(pin: number): number;
  set(pin: number, value: Drive): void;
  pull?(pin: number, enabled: boolean): void;
  /** A pull-down, for chips that have them; with a pull-up as well it holds the pin as it is (a bus keeper). */
  pullDown?(pin: number, enabled: boolean): void;
  /** Circuit time of the next thing due to happen in the rest of the circuit by itself (Infinity: nothing). */
  horizon?(): number;
  /**
   * Whether a change this chip makes on `pin` can come back to it: whether another chip's input, or
   * another of its own, is on the pin's net or joined to it through parts that aren't chips (a resistor,
   * a capacitor), short of the power rails.
   */
  answers?(pin: number): boolean;
  /**
   * Whether anything but this pin is on its net: another part's pin, or somebody looking at it with a probe or a
   * scope, who doesn't count when only `parts` do.
   */
  connected?(pin: number, parts?: 'parts'): boolean;
  /** Sets link `k` of its model's `joins`: how well it conducts, siemens (0 is open), and the volts in it. */
  join?(k: number, siemens: number, volts?: number): void;
  /** The current through link `k`, amps, from its first pin to its second. */
  amps?(k: number): number;
  /** What the output of amplifier `k` of its model's `amplifiers` gives once capacitors have charged, amps; below 0 it takes. */
  gives?(k: number): number;
  /** Whether a button on the part itself (a keypad's key) is being pressed, by its name (see ModuleModel.controls). */
  pressed?(control: string): boolean;
  /** Who follows this chip's program, if anybody does. */
  readonly watch?: ProgramWatch;
  /** Buses from this chip's pins to a part that reads them whole (see `ChipModel.reads`). */
  readonly links?: readonly BusLink[];
  /** I2C buses this chip can work without the circuit's help. */
  readonly i2c?: readonly I2cBus[];
  /** Whether the wire it reads is being handed to it (`BusReader`'s 'wire'): its pin there says nothing meanwhile. */
  readonly handed?: boolean;
  /** Memory that keeps its contents without power (an EEPROM) was written. */
  wrote(): void;
  /** The clock on `pin`, if it's straight from an oscillator, or from a crystal between there and `other`. */
  clockOf?(pin: number, other?: number): Clock | undefined;
  /** Nothing but pins that only want to know its speed is on this oscillator (see `ChipModel.times`). */
  readonly unheard?: boolean;
}

/**
 * A clock whose speed is known: `hz` cycles a second, the first since the circuit began, each low and then high. Until
 * `from`, circuit time, it isn't on the wire: whoever has it on a pin keeps count of it by the time.
 */
export interface Clock {
  hz: number;
  from: number;
}

export interface ChipState {
  q: number;
  latch: number;
  addr: number;
  mem?: Uint8Array;
  /** Circuit time a microcontroller next does something by itself. */
  wake?: number;
  /** When its supply last was too low while it ran a program, circuit time, if that is why it starts now. */
  dipped?: number;
  /**
   * Of one that runs ahead, when `wake` is only how far it has got and nothing is due then: how much further than that
   * another may go before it must wait, seconds. The other hears of what this one does that much late at worst, so
   * it's the one that last broke a silence (`spoke`, circuit time) that goes, and what that one says is heard on time.
   */
  slack?: number;
  spoke?: number;
  /** A microcontroller's running sketch. */
  run?: SketchRun;
  avr?: AvrRun;
  /** A character LCD's controller. */
  lcd?: LcdState;
  /** The chip of a board that runs ahead of the circuit: a Pico's RP2040, an ESP32. */
  board?: BoardRun;
  /** What it had printed when its reset pin last stopped it: the serial monitor still shows it. */
  said?: string;
  /** A module's own state (sim/modules/), of whatever kind its model keeps. */
  module?: object;
}

/**
 * How a part reads a bus: words clocked in on the rising edge (serial, 8 bits, while `select` is low), or I2S; or a
 * wire that says it all by how long its pulses last, which is its clock and its data both.
 */
export interface BusReader {
  mode: 'serial' | 'i2s' | 'wire';
  clock: number;
  data: number;
  /** The chip select (serial), or the word select (I2S); 0 for none. */
  select: number;
  /** The other pins that say what its words mean: a screen's RES and DC, in that order. */
  also?: readonly number[];
}

/**
 * A bus from a microcontroller straight to a part that reads it, when the wires carry nothing else: the
 * microcontroller hands it words instead of putting every edge on the circuit. Pins are the
 * microcontroller's; `select` is 0 when the part's select isn't on one of them.
 */
export interface BusLink {
  mode: BusReader['mode'];
  clock: number;
  data: number;
  select: number;
  /**
   * A serial byte; or an I2S sample, `channel` 0 left, 1 right, MSB at bit 31; or the level a wire has gone to. `at`
   * is when it was sent, in circuit seconds: a run of words between two changes on the chip's other pins can come at
   * once.
   */
  deliver(value: number, channel: number, bits: number, at: number): void;
  /** A 'wire' to nowhere: `data` has nothing on it, and what's delivered is only counted. */
  bare?: boolean;
}

/**
 * An I2C bus with nothing on it but one microcontroller, parts with a port on it and their pull-ups, and nobody
 * looking at its wires: the microcontroller works the ports itself, and the wires stay at rest.
 */
export interface I2cBus {
  /** The microcontroller's pins. */
  sda: number;
  scl: number;
  /** The ports of the parts on it that have power. */
  ports(): I2cTarget[];
  /** How often its wires would have gone high, and how long they'd have been low, for whoever asks how they switch. */
  tally(sda: { rises: number; low: number }, scl: { rises: number; low: number }): void;
}

/** A sketch part way through: what it was started from, where it's up to, and what it printed. */
export interface SketchRun {
  key: string;
  steps: Iterator<number, void>;
  /** The pins it works through, pointed at the chip as it is now (it's rebuilt with every edit). */
  board: { io: ChipIO };
  serial: string;
  /** How far through its job it is, 0–1, if it has one. */
  progress?: number;
  /** Circuit time its TX light stays on until. */
  txUntil: number;
  /** The pins it has read with nothing holding them. */
  readonly open: OpenReads;
}

/** A compiled AVR program attached to a clocked chip. */
export interface AvrRun {
  key: string;
  serial: string;
  txUntil: number;
  readonly open: OpenReads;
  progress?: number;
  /** How long until it next does something, seconds. */
  step(io: ChipIO): number;
  /** See `ChipModel.crossings`. */
  crossings(pin: number): readonly number[];
  /** Text typed into its serial monitor. */
  type(text: string): void;
  /** What it has printed since this was last called. */
  takeSerial(): string;
}

export interface ChipModel {
  family: Family;
  vcc: number;
  gnd: number;
  /** Pins that read the circuit (bidirectional pins appear in both lists). */
  inputs: readonly number[];
  /** Pins that can drive, including tri-state and open-collector ones. */
  outputs: readonly number[];
  /** What a pin that pulls low by a transistor of its own has across it, if that's not what its family's outputs have. */
  sinks?: Readonly<Record<number, { vol: number; rol: number }>>;
  /** Fixed internal pulls while powered, like the 555's divider on its control pin. */
  bias?: readonly { pin: number; volts: (vcc: number) => number; g: number }[];
  /**
   * For inputs read as voltages: where (volts above the chip's ground) the pin starts doing
   * something different. Other inputs switch at the family's threshold.
   */
  thresholds?(pin: number, io: ChipIO): readonly number[];
  /** More voltages it's to hear of an input passing, on top of where it switches: a Nano's analog comparator's. */
  crossings?(pin: number, s: ChipState): readonly number[];
  /**
   * Schmitt-trigger inputs: an input reads high once it climbs above `rise` and low once it falls
   * below `fall` (volts above the chip's ground), and holds its last reading in between. A floating
   * input reads high.
   */
  schmitt?: { rise: number; fall: number; /** They are shares of its supply, not volts. */ share?: true };
  eval(io: ChipIO, s: ChipState): void;
  /** Fresh state at power-up. */
  init?(): Partial<ChipState>;
  /** Bytes of memory that keep their contents with the power off (EEPROMs). */
  nonvolatile?: number;
  /** The pin that lights the board's own LED. */
  light?: number;
  /** The same, for a microcontroller's own EEPROM: kept in the part's `eeprom`. */
  eeprom?: number;
  /** Does things by itself as time passes (a microcontroller): `state.wake` says when next. */
  clocked?: boolean;
  /** The least supply it works from, volts, if that isn't its family's (see `supplyOf`). */
  minVcc?: number;
  /** And the most it stands. */
  maxVcc?: number;
  /** The op-amps or comparators in it. The circuit works them itself, so their pins aren't `inputs` it reads. */
  amplifiers?: Amplifiers;
  /**
   * A bus it can take whole: when only a microcontroller's pins are on the other end of its wires, it's
   * handed words through `word` instead of following edges in `eval` (which it still does otherwise).
   */
  reads?: BusReader;
  word?(io: ChipIO, s: ChipState, value: number, channel: number, bits: number, at: number): void;
  /**
   * A part with no supply of its own, such as a motor or a light sensor: it goes whenever anything has power, and
   * reads voltages from 0 V. Its `vcc` and `gnd` are 0. It's evaluated again whenever the voltage on one of its
   * `inputs` moves.
   */
  passive?: boolean;
  /**
   * Links between two of its pins that current flows through, set with `io.join`: a relay's contacts, a motor's
   * winding, a resistance that follows the light. Without power they're open, or as `rest` leaves them.
   */
  joins?: readonly (readonly [number, number])[];
  /** The two pins it makes a sound of the voltage across, for a module whose `sound` is an `Ear`. */
  hears?: readonly [number, number];
  /**
   * Which of its `joins`, by number, only carry current from their first pin to their second, and only past the
   * volts they're set with: a driver's output transistors and the diodes round them.
   */
  oneWay?: readonly number[];
  /** Sets its `joins` as they are without power: the contact a relay rests on. */
  rest?(io: ChipIO): void;
  /** LEDs of its own straight across two of its pins; what each gives is in `SimResult.segments`, in this order. */
  leds?: readonly { anode: number; cathode: number; vf: number; ohms: number }[];
  /** Diodes of its own across its pins that give no light: a MOSFET's body diode, a driver's clamps. */
  diodes?: readonly { anode: number; cathode: number; vf: number; ohms: number }[];
  /** Its port on an I2C bus (see i2c.ts). */
  i2c?: { sda: number; scl: number; port(s: ChipState): I2cTarget };
  /** A microcontroller that can hand such a bus over (it's given `io.links` and `io.i2c`). */
  taps?: boolean;
  /** Pins it can keep to itself when they change very fast with nothing on them: it's given links for those too. */
  bares?: readonly number[];
  /** Its buses go too fast to follow, so they're handed over even while somebody looks at them. */
  rushes?: boolean;
  /** Runs its program ahead of the circuit, as far as that can't matter. */
  ahead?: boolean;
  /** Its outputs follow from its inputs and nothing else: gates, decoders, buffers. */
  logic?: boolean;
  /** Inputs that are often left with nothing on them, and no harm done. */
  spare?: readonly number[];
  /** Inputs that stay as they last were when nothing drives them: it has a weak holder on each. */
  holds?: readonly number[];
  /** While this pin is at this level, nothing on its other inputs matters to it. */
  still?: { pin: number; level: Bit };
  /** Inputs that only want to know how fast the clock on them goes (see `ChipIO.clockOf`). */
  times?: readonly number[];
}

const bits = (io: ChipIO, pins: readonly number[]): number => pins.reduce((acc, p, i) => acc | (io.get(p) << i), 0);
const put = (io: ChipIO, pins: readonly number[], value: number | null): void =>
  pins.forEach((p, i) => io.set(p, value === null ? null : (((value >> i) & 1) as Bit)));
const not = (b: Bit): Bit => (b ? 0 : 1);

/** RAM wakes up holding whatever it likes. */
function randomMemory(words: number, mask: number): Uint8Array {
  return Uint8Array.from({ length: words }, () => Math.floor(Math.random() * 256) & mask);
}

/** One flip-flop of a 74LS74/76/107: [clock, preset, clear, D or J, K, Q, Q̄]. Preset 0 = none; K 0 = a D flip-flop. */
type FlipFlopPins = readonly [number, number, number, number, number, number, number];

function flipFlops(io: ChipIO, s: ChipState, ffs: readonly FlipFlopPins[], edge: 'rise' | 'fall'): void {
  ffs.forEach(([clk, pre, clr, j, k, q, nq], i) => {
    const bit = 1 << i;
    const clear = !io.get(clr);
    const preset = pre > 0 && !io.get(pre);
    if (clear && preset) {
      // Both forced at once: Q and Q̄ both go high until one lets go.
      io.set(q, 1);
      io.set(nq, 1);
      return;
    }
    if (clear) s.q &= ~bit;
    else if (preset) s.q |= bit;
    else if (edge === 'rise' ? io.rose(clk) : io.fell(clk)) {
      if (!k) s.q = io.get(j) ? s.q | bit : s.q & ~bit;
      else if (io.get(j) && io.get(k)) s.q ^= bit;
      else if (io.get(j)) s.q |= bit;
      else if (io.get(k)) s.q &= ~bit;
    }
    const v: Bit = s.q & bit ? 1 : 0;
    io.set(q, v);
    io.set(nq, not(v));
  });
}

/** The 555's comparators switch at its control voltage (normally two thirds of VCC) and at half of it. */
function control555(io: ChipIO): number {
  const v = io.steady(5);
  return Number.isFinite(v) ? v : (2 * io.vcc) / 3;
}

/** Quad 2-input gates: [a, b, y] for each gate. */
function quad(op: (a: Bit, b: Bit) => Bit, gates: readonly (readonly [number, number, number])[]): ChipModel {
  return {
    family: 'LS',
    vcc: 14,
    gnd: 7,
    inputs: gates.flatMap(([a, b]) => [a, b]),
    outputs: gates.map(([, , y]) => y),
    logic: true,
    eval(io) {
      for (const [a, b, y] of gates) io.set(y, op(io.get(a), io.get(b)));
    },
  };
}

/** Triple 3-input gates: [a, b, c, y] for each gate. */
function triple(
  op: (a: Bit, b: Bit, c: Bit) => Bit,
  gates: readonly (readonly [number, number, number, number])[],
): ChipModel {
  return {
    family: 'LS',
    vcc: 14,
    gnd: 7,
    inputs: gates.flatMap(([a, b, c]) => [a, b, c]),
    outputs: gates.map(([, , , y]) => y),
    logic: true,
    eval(io) {
      for (const [a, b, c, y] of gates) io.set(y, op(io.get(a), io.get(b), io.get(c)));
    },
  };
}

/**
 * 74LS47 segment patterns for BCD 0–15 as the segments that light (a–g). Its 6 and 9 have no tails (TI's
 * 74LS247 is the one that draws them), and 10–15 are the chip's odd shapes.
 */
const SEGMENTS_47 = [
  'abcdef',
  'bc',
  'abdeg',
  'abcdg',
  'bcfg',
  'acdfg',
  'cdefg',
  'abc',
  'abcdefg',
  'abcfg',
  'deg',
  'cdg',
  'bfg',
  'adfg',
  'defg',
  '',
].map((lit) => [...lit].reduce((mask, seg) => mask | (1 << (seg.charCodeAt(0) - 97)), 0));
/** 74LS47 output pins for segments a–g. */
const SEGMENT_PINS_47 = [13, 12, 11, 10, 9, 15, 14] as const;

const STANDARD_GATES = [
  [1, 2, 3],
  [4, 5, 6],
  [9, 10, 8],
  [12, 13, 11],
] as const;
const NOR_GATES = [
  [2, 3, 1],
  [5, 6, 4],
  [8, 9, 10],
  [11, 12, 13],
] as const;
const INVERTERS = [
  [1, 2],
  [3, 4],
  [5, 6],
  [9, 8],
  [11, 10],
  [13, 12],
] as const;
/** The 74LS10, 11 and 27 share a pinout. */
const TRIPLE_GATES = [
  [1, 2, 13, 12],
  [3, 4, 5, 6],
  [9, 10, 11, 8],
] as const;
/** Quad tri-state buffers: [enable (active low), a, y]. */
const BUFFERS = [
  [1, 2, 3],
  [4, 5, 6],
  [10, 9, 8],
  [13, 12, 11],
] as const;

/**
 * What a gate chip's gates are, for drawing them: each gate's input pins, its output pin, and an enable pin (active
 * low). An op-amp's or a comparator's are drawn the same way, its inputs − then +.
 */
export interface GateLayout {
  gate: 'and' | 'nand' | 'or' | 'nor' | 'xor' | 'not' | 'buffer' | 'amp';
  /** Inputs with hysteresis (the 74LS14). */
  schmitt?: boolean;
  gates: readonly { inputs: readonly number[]; output: number; enable?: number }[];
}

const two = (gates: readonly (readonly [number, number, number])[]): GateLayout['gates'] =>
  gates.map(([a, b, y]) => ({ inputs: [a, b], output: y }));
const three = TRIPLE_GATES.map(([a, b, c, y]) => ({ inputs: [a, b, c], output: y }));
const inverters = INVERTERS.map(([a, y]) => ({ inputs: [a], output: y }));

export const GATE_LAYOUTS: Readonly<Record<string, GateLayout>> = {
  '74LS00': { gate: 'nand', gates: two(STANDARD_GATES) },
  '74LS02': { gate: 'nor', gates: two(NOR_GATES) },
  '74LS08': { gate: 'and', gates: two(STANDARD_GATES) },
  '74LS32': { gate: 'or', gates: two(STANDARD_GATES) },
  '74LS86': { gate: 'xor', gates: two(STANDARD_GATES) },
  '74LS10': { gate: 'nand', gates: three },
  '74LS11': { gate: 'and', gates: three },
  '74LS27': { gate: 'nor', gates: three },
  '74LS04': { gate: 'not', gates: inverters },
  '74LS14': { gate: 'not', schmitt: true, gates: inverters },
  '74LS125': { gate: 'buffer', gates: BUFFERS.map(([g, a, y]) => ({ inputs: [a], output: y, enable: g })) },
  ...Object.fromEntries(
    Object.entries(OPAMP_MODELS).map(([id, { amplifiers }]): [string, GateLayout] => [
      id,
      { gate: 'amp', gates: amplifiers!.units.map(({ plus, minus, out }) => ({ inputs: [minus, plus], output: out })) },
    ]),
  ),
};

const hexInverter: ChipModel = {
  family: 'LS',
  vcc: 14,
  gnd: 7,
  inputs: INVERTERS.map(([a]) => a),
  outputs: INVERTERS.map(([, y]) => y),
  logic: true,
  eval(io) {
    for (const [a, y] of INVERTERS) io.set(y, not(io.get(a)));
  },
};

const BASE_MODELS: Readonly<Record<string, ChipModel>> = {
  '74LS00': quad((a, b) => not((a & b) as Bit), STANDARD_GATES),
  '74LS02': quad((a, b) => not((a | b) as Bit), NOR_GATES),
  '74LS08': quad((a, b) => (a & b) as Bit, STANDARD_GATES),
  '74LS32': quad((a, b) => (a | b) as Bit, STANDARD_GATES),
  '74LS86': quad((a, b) => (a ^ b) as Bit, STANDARD_GATES),

  // The 74HC ones have the same pins as the 74LS ones, and CMOS inputs and outputs.
  '74HC00': { ...quad((a, b) => not((a & b) as Bit), STANDARD_GATES), family: 'HC' },
  '74HC04': { ...hexInverter, family: 'HC' },
  '74HC08': { ...quad((a, b) => (a & b) as Bit, STANDARD_GATES), family: 'HC' },
  '74HC32': { ...quad((a, b) => (a | b) as Bit, STANDARD_GATES), family: 'HC' },
  '74HC86': { ...quad((a, b) => (a ^ b) as Bit, STANDARD_GATES), family: 'HC' },

  '74LS10': triple((a, b, c) => not((a & b & c) as Bit), TRIPLE_GATES),
  '74LS11': triple((a, b, c) => (a & b & c) as Bit, TRIPLE_GATES),
  '74LS27': triple((a, b, c) => not((a | b | c) as Bit), TRIPLE_GATES),

  '74LS04': hexInverter,

  // Hex inverter with Schmitt-trigger inputs: switches up at about 1.6 V and down at about 0.8 V.
  '74LS14': { ...hexInverter, schmitt: { rise: 1.6, fall: 0.8 } },

  // Quad buffer: Y follows A while its enable is low, and lets go of the line while it is high.
  '74LS125': {
    family: 'LS',
    vcc: 14,
    gnd: 7,
    inputs: BUFFERS.flatMap(([g, a]) => [g, a]),
    outputs: BUFFERS.map(([, , y]) => y),
    logic: true,
    eval(io) {
      for (const [g, a, y] of BUFFERS) io.set(y, io.get(g) ? null : io.get(a));
    },
  },

  // Dual D flip-flop, rising edge, with preset and clear (active low).
  '74LS74': {
    family: 'LS',
    vcc: 14,
    gnd: 7,
    inputs: [1, 2, 3, 4, 10, 11, 12, 13],
    outputs: [5, 6, 9, 8],
    eval(io, s) {
      flipFlops(
        io,
        s,
        [
          [3, 4, 1, 2, 0, 5, 6],
          [11, 10, 13, 12, 0, 9, 8],
        ],
        'rise',
      );
    },
  },

  // Dual JK flip-flop, falling edge, with preset and clear. VCC is pin 5 and GND pin 13 on this one.
  '74LS76': {
    family: 'LS',
    vcc: 5,
    gnd: 13,
    inputs: [1, 2, 3, 4, 16, 6, 7, 8, 9, 12],
    outputs: [15, 14, 11, 10],
    eval(io, s) {
      flipFlops(
        io,
        s,
        [
          [1, 2, 3, 4, 16, 15, 14],
          [6, 7, 8, 9, 12, 11, 10],
        ],
        'fall',
      );
    },
  },

  // Dual JK flip-flop, falling edge, with clear.
  '74LS107': {
    family: 'LS',
    vcc: 14,
    gnd: 7,
    inputs: [1, 4, 12, 13, 8, 11, 9, 10],
    outputs: [3, 2, 5, 6],
    eval(io, s) {
      flipFlops(
        io,
        s,
        [
          [12, 0, 13, 1, 4, 3, 2],
          [9, 0, 10, 8, 11, 5, 6],
        ],
        'fall',
      );
    },
  },

  // Dual 2-to-4 decoder: the selected output of each half goes low while its G is low.
  '74LS139': {
    family: 'LS',
    vcc: 16,
    gnd: 8,
    inputs: [1, 2, 3, 15, 14, 13],
    outputs: [4, 5, 6, 7, 12, 11, 10, 9],
    logic: true,
    eval(io) {
      const halves = [
        [1, 2, 3, [4, 5, 6, 7]],
        [15, 14, 13, [12, 11, 10, 9]],
      ] as const;
      for (const [g, a, b, ys] of halves) {
        const selected = io.get(a) | (io.get(b) << 1);
        ys.forEach((y, i) => io.set(y, !io.get(g) && i === selected ? 0 : 1));
      }
    },
  },

  // 16 × 4 RAM: with ME low, WE low writes D1–D4 and WE high reads the word back inverted. Outputs let go otherwise.
  '74LS189': {
    family: 'LS',
    vcc: 16,
    gnd: 8,
    inputs: [1, 15, 14, 13, 2, 3, 4, 6, 10, 12],
    outputs: [5, 7, 9, 11],
    init: () => ({ mem: randomMemory(16, 15) }),
    eval(io, s) {
      const address = bits(io, [1, 15, 14, 13]);
      const selected = !io.get(2);
      const writing = !io.get(3);
      if (selected && writing) s.mem![address] = bits(io, [4, 6, 10, 12]);
      put(io, [5, 7, 9, 11], selected && !writing ? ~s.mem![address] & 15 : null);
    },
  },

  // 3-to-8 decoder: the selected output goes low while G1 is high and G2A, G2B are low.
  '74LS138': {
    family: 'LS',
    vcc: 16,
    gnd: 8,
    inputs: [1, 2, 3, 4, 5, 6],
    outputs: [15, 14, 13, 12, 11, 10, 9, 7],
    logic: true,
    eval(io) {
      const enabled = io.get(6) && !io.get(4) && !io.get(5);
      const selected = bits(io, [1, 2, 3]);
      [15, 14, 13, 12, 11, 10, 9, 7].forEach((p, i) => io.set(p, enabled && i === selected ? 0 : 1));
    },
  },

  // Quad 2-to-1 mux: Y = A when S is low, B when S is high; G (active low) forces all Y low.
  '74LS157': {
    family: 'LS',
    vcc: 16,
    gnd: 8,
    inputs: [1, 2, 3, 5, 6, 10, 11, 13, 14, 15],
    outputs: [4, 7, 9, 12],
    logic: true,
    eval(io) {
      const mux = [
        [2, 3, 4],
        [5, 6, 7],
        [11, 10, 9],
        [14, 13, 12],
      ] as const;
      for (const [a, b, y] of mux) io.set(y, io.get(15) ? 0 : io.get(1) ? io.get(b) : io.get(a));
    },
  },

  // Dual 4-to-1 mux: B and A (shared by both halves) pick which C input each Y copies; G (active low) forces its Y low.
  '74HC153': {
    family: 'HC',
    vcc: 16,
    gnd: 8,
    inputs: [1, 2, 3, 4, 5, 6, 10, 11, 12, 13, 14, 15],
    outputs: [7, 9],
    logic: true,
    eval(io) {
      const selected = io.get(14) | (io.get(2) << 1);
      const halves = [
        [1, [6, 5, 4, 3], 7],
        [15, [10, 11, 12, 13], 9],
      ] as const;
      for (const [g, c, y] of halves) io.set(y, io.get(g) ? 0 : io.get(c[selected]));
    },
  },

  // 4-bit synchronous counter: async clear, synchronous load, counts when ENP and ENT are high.
  '74LS161': {
    family: 'LS',
    vcc: 16,
    gnd: 8,
    inputs: [1, 2, 3, 4, 5, 6, 7, 9, 10],
    outputs: [14, 13, 12, 11, 15],
    eval(io, s) {
      if (!io.get(1)) s.q = 0;
      else if (io.rose(2)) {
        if (!io.get(9)) s.q = bits(io, [3, 4, 5, 6]);
        else if (io.get(7) && io.get(10)) s.q = (s.q + 1) & 15;
      }
      put(io, [14, 13, 12, 11], s.q);
      io.set(15, io.get(10) && s.q === 15 ? 1 : 0);
    },
  },

  // Up/down counter: CLR (active high) and LOAD (active low) act at once, the count goes up on a rising edge
  // of UP while DOWN is high, and down on a rising edge of DOWN while UP is high. CO and BO (active low)
  // pulse low with the clock input at the top and bottom of the count, so they chain into the next stage's UP and DOWN.
  '74LS193': {
    family: 'LS',
    vcc: 16,
    gnd: 8,
    inputs: [15, 1, 10, 9, 5, 4, 11, 14],
    outputs: [3, 2, 6, 7, 12, 13],
    eval(io, s) {
      if (io.get(14)) s.q = 0;
      else if (!io.get(11)) s.q = bits(io, [15, 1, 10, 9]);
      else if (io.rose(5) && io.get(4)) s.q = (s.q + 1) & 15;
      else if (io.rose(4) && io.get(5)) s.q = (s.q + 15) & 15;
      put(io, [3, 2, 6, 7], s.q);
      io.set(12, s.q === 15 && !io.get(5) ? 0 : 1);
      io.set(13, s.q === 0 && !io.get(4) ? 0 : 1);
    },
  },

  // BCD to 7-segment decoder with open-collector, active-low outputs: a lit segment sinks current, an unlit one lets go.
  // BI/RBO (pin 4) low blanks everything; otherwise LT low lights everything; otherwise RBI low blanks a zero and pulls
  // RBO low to blank the next digit along. s.q remembers that the chip itself is holding pin 4 low.
  '74LS47': {
    family: 'LS',
    vcc: 16,
    gnd: 8,
    inputs: [7, 1, 2, 6, 3, 4, 5],
    outputs: [...SEGMENT_PINS_47, 4],
    eval(io, s) {
      const blanked = !io.get(4) && !s.q;
      const lampTest = !io.get(3);
      const rippleBlank = !lampTest && !io.get(5) && bits(io, [7, 1, 2, 6]) === 0;
      const lit = blanked ? 0 : lampTest ? 127 : rippleBlank ? 0 : SEGMENTS_47[bits(io, [7, 1, 2, 6])];
      SEGMENT_PINS_47.forEach((pin, i) => io.set(pin, (lit >> i) & 1 ? 0 : null));
      s.q = rippleBlank && !blanked ? 1 : 0;
      io.set(4, s.q ? 0 : null);
    },
  },

  // 4-bit register: loads on the clock edge when G1 and G2 are low; outputs only while M and N are low.
  '74LS173': {
    family: 'LS',
    vcc: 16,
    gnd: 8,
    inputs: [1, 2, 7, 9, 10, 11, 12, 13, 14, 15],
    outputs: [3, 4, 5, 6],
    eval(io, s) {
      if (io.get(15)) s.q = 0;
      else if (io.rose(7) && !io.get(9) && !io.get(10)) s.q = bits(io, [14, 13, 12, 11]);
      put(io, [3, 4, 5, 6], !io.get(1) && !io.get(2) ? s.q : null);
    },
  },

  // Bus transceiver: with OE low, copies A to B (DIR high) or B to A (DIR low).
  '74LS245': {
    family: 'LS',
    vcc: 20,
    gnd: 10,
    inputs: [1, 19, 2, 3, 4, 5, 6, 7, 8, 9, 18, 17, 16, 15, 14, 13, 12, 11],
    outputs: [2, 3, 4, 5, 6, 7, 8, 9, 18, 17, 16, 15, 14, 13, 12, 11],
    logic: true,
    eval(io) {
      const A = [2, 3, 4, 5, 6, 7, 8, 9];
      const B = [18, 17, 16, 15, 14, 13, 12, 11];
      if (io.get(19)) {
        put(io, A, null);
        put(io, B, null);
      } else if (io.get(1)) {
        put(io, A, null);
        put(io, B, bits(io, A));
      } else {
        put(io, B, null);
        put(io, A, bits(io, B));
      }
    },
  },

  // Octal D flip-flop with async clear (active low).
  '74LS273': {
    family: 'LS',
    vcc: 20,
    gnd: 10,
    inputs: [1, 11, 3, 4, 7, 8, 13, 14, 17, 18],
    outputs: [2, 5, 6, 9, 12, 15, 16, 19],
    eval(io, s) {
      if (!io.get(1)) s.q = 0;
      else if (io.rose(11)) s.q = bits(io, [3, 4, 7, 8, 13, 14, 17, 18]);
      put(io, [2, 5, 6, 9, 12, 15, 16, 19], s.q);
    },
  },

  // 4-bit full adder.
  '74LS283': {
    family: 'LS',
    vcc: 16,
    gnd: 8,
    inputs: [5, 3, 14, 12, 6, 2, 15, 11, 7],
    outputs: [4, 1, 13, 10, 9],
    eval(io) {
      const sum = bits(io, [5, 3, 14, 12]) + bits(io, [6, 2, 15, 11]) + io.get(7);
      put(io, [4, 1, 13, 10, 9], sum);
    },
  },

  // Shift register with output latch: SER shifts in on SRCLK, RCLK copies to the outputs.
  '74HC595': {
    family: 'HC',
    vcc: 16,
    gnd: 8,
    inputs: [10, 11, 12, 13, 14],
    outputs: [15, 1, 2, 3, 4, 5, 6, 7, 9],
    eval(io, s) {
      if (io.rose(12)) s.latch = s.q;
      if (!io.get(10)) s.q = 0;
      else if (io.rose(11)) s.q = ((s.q << 1) | io.get(14)) & 0xff;
      put(io, [15, 1, 2, 3, 4, 5, 6, 7], io.get(13) ? null : s.latch);
      io.set(9, ((s.q >> 7) & 1) as Bit);
    },
  },

  // Parallel-load shift register: while SH/LD is low, A–H are copied in at once (QH shows H). With SH/LD high, a
  // rising edge of CLK while INH (the datasheet's CLK INH) is low shifts SER into A and every bit one place on towards
  // H. Inside, the two clock pins are ORed, so a rising INH while CLK is low shifts too: the datasheet calls them
  // interchangeable.
  '74HC165': {
    family: 'HC',
    vcc: 16,
    gnd: 8,
    inputs: [1, 2, 3, 4, 5, 6, 10, 11, 12, 13, 14, 15],
    outputs: [7, 9],
    eval(io, s) {
      const was = (pin: number): number => (io.rose(pin) ? 0 : io.fell(pin) ? 1 : io.get(pin));
      const clocked = (io.get(2) | io.get(15)) === 1 && (was(2) | was(15)) === 0;
      if (!io.get(1)) s.q = bits(io, [11, 12, 13, 14, 3, 4, 5, 6]);
      else if (clocked) s.q = ((s.q << 1) | io.get(10)) & 0xff;
      const qh = ((s.q >> 7) & 1) as Bit;
      io.set(9, qh);
      io.set(7, not(qh));
    },
  },

  // 555 timer, from real pin voltages: TRIG below a third of VCC sets it, THR above two thirds resets it,
  // RESET low forces it off. DIS is open collector, pulling low whenever the output is low.
  NE555: {
    family: 'NE555',
    vcc: 8,
    gnd: 1,
    inputs: [2, 4, 5, 6],
    outputs: [3, 7],
    // 80 mV at 4.5 mA and 180 mV at 15 mA, typical (TI LM555, SNAS548D, "Pin 7 Sat").
    sinks: { 7: { vol: 0.037, rol: 9.52 } },
    bias: [{ pin: 5, volts: (vcc) => (2 * vcc) / 3, g: 1 / 3333 }],
    thresholds(pin, io) {
      const upper = control555(io);
      return pin === 2 ? [upper / 2] : pin === 6 ? [upper] : pin === 4 ? [0.7] : [];
    },
    eval(io, s) {
      const upper = control555(io);
      if (io.volts(4) < 0.7) s.q = 0;
      else if (io.volts(2) < upper / 2) s.q = 1;
      else if (io.volts(6) > upper) s.q = 0;
      io.set(3, s.q ? 1 : 0);
      io.set(7, s.q ? null : 0);
    },
  },

  L293D: L293D_MODEL,
  ...OPAMP_MODELS,
  ULN2003A: ULN2003A_MODEL,
};

/** 74HC chips that do the same on the same pins as their 74LS twin, with CMOS inputs and outputs. The 74HC14 has thresholds of its own. */
const HC_TWINS = ['02', '10', '11', '27', '74', '125', '138', '139', '157', '161', '193', '245', '273'] as const;

export const CHIP_MODELS: Readonly<Record<string, ChipModel>> = {
  ...BASE_MODELS,
  ...Object.fromEntries(
    HC_TWINS.map((no): [string, ChipModel] => [`74HC${no}`, { ...BASE_MODELS[`74LS${no}`], family: 'HC' }]),
  ),
  // 2.5 V and 1.6 V on a supply of 4.5 V (TI SN74HC14, typical).
  '74HC14': { ...hexInverter, family: 'HC', schmitt: { rise: 0.55, fall: 0.36, share: true } },
};
