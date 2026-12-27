// Runs the circuit through time. Every change (an edit, a button, a switch) rebuilds the network and
// lets the chips settle. As time passes, clusters with capacitors predict when a chip input or a
// diode is next crossed, and only then is anything worked out again. At each such moment the chips
// react in passes, one gate delay each, until nothing changes, so flip-flops see clean edges.

import type { CircuitDoc, GeneratorDoc, Id, PartDoc } from '../circuit';
import { GENERATOR_OHMS, waveOf } from '../generator';
import { BUTTON_PAIRS, LED_VF, PARTS, SEGMENT_PINS, type PartDef, type TransistorDef } from '../parts';
import { decodeBytes, encodeBytes } from '../roms';
import {
  CHIP_MODELS,
  FAMILIES,
  LOGIC_HIGH,
  supplyOf,
  type Bit,
  type BusLink,
  type ChipIO,
  type ChipModel,
  type ChipState,
  type Drive,
  type Family,
  type FamilyTraits,
  type I2cBus,
  type ProgramWatch,
} from './chips';
import { Network, type NetCurve } from './electrical';
import type { Junction } from './stepped/stepped';
import { waveAt, type Wave } from './wave';
import { boardOf, BOARDS, pinOf } from '../boards';
import { ESP32_MODEL } from './esp32/chip';
import { LCD_BACKLIGHT, LCD_MODEL, LCD_V0, lcdReading, type LcdReading } from './lcd';
import { MEGA_MODEL } from './mega';
import { NANO_MODEL } from './nano';
import { MODULE_MODELS, type ModuleState } from './modules';
import { noise } from './modules/noise';
import { PICO_MODEL } from './pico/chip';

export { decodeBytes, encodeBytes };

/** Closed switch contacts, 10 mΩ. */
const G_CONTACT = 100;
/** LED series resistance. */
const G_LED = 1 / 12;
const MAX_PASSES = 400;
/** Current at which an LED looks fully bright, and where it would start to burn out. */
const LED_FULL = 0.012;
const LED_LIMIT = 0.045;
/** Logic inputs switch this far either side of their threshold, so a slow edge can't chatter. */
const HYSTERESIS = 0.02;
/** Halfway between high and low for a chip's inputs, volts above its ground: the same for all of them. */
const middleOf = (chip: ChipRun): number => (chip.model.schmitt ? NaN : chip.fam.threshold(chip.vcc));
/** Volts above the chip's ground at which an input reading `chip.levels[pin]` flips; `middle` as `middleOf` has it. */
function switchPoint(chip: ChipRun, pin: number, middle: number): number {
  const { schmitt } = chip.model;
  if (schmitt) return (chip.levels[pin] ? schmitt.fall : schmitt.rise) * (schmitt.share ? chip.vcc : 1);
  return middle + (chip.levels[pin] ? -HYSTERESIS : HYSTERESIS);
}
/** How far a net has to move, volts, to count as having gone high or low (see `noteLevel`). */
const EDGE_SWING = 1;
/** Less than this between a chip's supply pins is no supply at all, volts. */
const NO_SUPPLY = 0.3;
/**
 * What every small-signal transistor here is made of: junctions conducting from 0.65 V (base–emitter) and
 * 0.58 V (base–collector), which leaves about 0.07 V across a saturated one. That's for one that's only switched:
 * where its real curve is gone by, its saturation current and gains say all of it.
 */
const TRANSISTOR_JUNCTIONS = { emitter: { vf: 0.65, ohms: 50 }, collector: { vf: 0.58, ohms: 5 } };

/** More than this into a base is one with no resistor to hold it back, amps: nothing here needs a tenth of it. */
const BASE_LIMIT = 0.2;

/** Whether a push button's contacts chatter as they meet and part, as a real one's do; otherwise it's a clean switch. */
export const bounces = (part: PartDoc): boolean => PARTS[part.def]?.kind === 'button' && !!((part.state ?? 0) & 1);

/** When a button's contacts change after it's pressed or let go at `at`, ending up `down`: over a millisecond or few. */
function chatterTimes(id: Id, at: number, down: boolean): number[] {
  const seed = [...id].reduce((n, c) => (n * 31 + c.charCodeAt(0)) | 0, Math.round(at * 1e6) | 0);
  const some = (k: number): number => Math.max(0, Math.min(1, 0.5 + noise(seed, k) / 5));
  const edges: number[] = [];
  // They meet at once and part again, or the other way about: the first change is now, so an even number follow.
  const times = 2 * (2 + Math.floor(some(0) * 4));
  let t = at;
  for (let k = 0; k < times; k++)
    edges.push((t += (k % 2 === (down ? 1 : 0) ? 40 : 90) * 1e-6 * (1 + 6 * some(k + 1))));
  return edges;
}

/** An inductor's winding is never quite without resistance. */
const windingOhms = (part: PartDoc): number => Math.max(part.ohms ?? 1, 1e-3);

/** Something current goes through in a part, from its pin `a` to its pin `b`, both counted from 0. */
interface Flow {
  kind: 'branch' | 'diode' | 'cap' | 'coil';
  k: number;
  a: number;
  b: number;
}

/**
 * A supply that floats, or that has reached its current limit, isn't a rail but a source of its limit's current with two
 * valves across it: one lets the rest through once it's up to its voltage, the other holds it at 0 V when a coil wants
 * more than it gives. The conductance of the valves, and of what drives a generator that floats.
 */
const [G_SUPPLY, G_SOURCE] = [1000, 1e-9];
/** Short-circuited it gives this share more than its limit: two of them in series have to agree on who gives in. */
const SUPPLY_GIVES = 1e-3;

const timesOver = (wave: Wave, times: number): Wave => ({ ...wave, dc: wave.dc * times, amp: wave.amp * times });

/** Adds a transistor (legs emitter, base, collector); returns its index in the network. */
function addTransistor(net: Network, def: TransistorDef, nets: readonly number[]): number {
  return net.addTransistor(nets[2], nets[1], nets[0], {
    ...TRANSISTOR_JUNCTIONS,
    pnp: def.pnp,
    betaF: def.beta,
    betaR: def.betaR,
    is: def.is,
  });
}

/**
 * Adds a part made only of resistance, contacts and diodes: everything but chips, capacitors,
 * transistors and power. `light` hears of each diode that glows (an LED, a segment, a bar).
 * False if the part isn't one of those.
 */
function addPassive(
  net: Network,
  part: PartDoc,
  def: PartDef,
  nets: readonly number[],
  pressed: ReadonlySet<Id>,
  light: (diode: number, segment: number) => void,
  flows: Flow[],
): boolean {
  const branch = (a: number, b: number, g: number): void => {
    flows.push({ kind: 'branch', k: net.addBranch(nets[a], nets[b], g), a, b });
  };
  const diode = (a: number, b: number, vf: number, g: number, curve?: Junction): number => {
    const k = net.addDiode(nets[a], nets[b], vf, g, curve);
    flows.push({ kind: 'diode', k, a, b });
    return k;
  };
  switch (def.kind) {
    case 'resistor':
      branch(0, 1, 1 / (part.value ?? 470));
      return true;
    case 'led':
      light(diode(0, 1, LED_VF[def.color], G_LED), -1);
      return true;
    case 'diode':
      diode(0, 1, def.vf, 1 / def.ohms, def.curve && { ...def.curve, volts: 0 });
      if (def.zener) {
        const { zenerAmps = ZENER_AMPS, zenerOhms = ZENER_OHMS } = def;
        diode(1, 0, def.zener - zenerAmps * zenerOhms, 1 / zenerOhms);
      }
      return true;
    case 'pot': {
      const ohms = part.value ?? 1e6;
      const at = (part.state ?? 500) / 1000;
      branch(0, 1, 1 / (ohms * Math.max(at, POT_END)));
      branch(1, 2, 1 / (ohms * Math.max(1 - at, POT_END)));
      return true;
    }
    case 'slide':
      branch(1, (part.state ?? 0) & 1 ? 2 : 0, G_CONTACT);
      return true;
    case 'pushswitch': {
      const pushed = ((part.state ?? 0) & 1) === 1;
      branch(1, pushed ? 2 : 0, G_CONTACT);
      branch(4, pushed ? 3 : 5, G_CONTACT);
      return true;
    }
    case 'button': {
      const [[a, b], [c, d]] = BUTTON_PAIRS;
      branch(a, b, G_CONTACT);
      branch(c, d, G_CONTACT);
      if (pressed.has(part.id) && !bounces(part)) branch(a, c, G_CONTACT);
      return true;
    }
    case 'dipswitch':
      for (let s = 0; s < def.positions; s++) {
        if (((part.state ?? 0) >> s) & 1) branch(s, 2 * def.positions - 1 - s, G_CONTACT);
      }
      return true;
    case 'display': {
      // The two common pins are joined inside; each segment is an LED to (or from) them.
      const common = 2;
      branch(2, 7, G_CONTACT);
      SEGMENT_PINS.forEach((pin, s) => {
        const [a, b] = def.common === 'cathode' ? [pin - 1, common] : [common, pin - 1];
        light(diode(a, b, LED_VF[def.color], G_LED), s);
      });
      return true;
    }
    case 'bargraph':
      // Pins 1–10 are the anodes; each bar's cathode is straight across, pin 20 down to 11.
      for (let s = 0; s < def.segments; s++)
        light(diode(s, 2 * def.segments - 1 - s, LED_VF[def.color], G_LED), s);
      return true;
    case 'network':
      for (let k = 1; k < def.pins; k++) branch(0, k, 1 / (part.value ?? 1000));
      return true;
    default:
      return false;
  }
}

/** A potentiometer's track never quite reaches zero ohms at its ends. */
const POT_END = 0.002;
/** The most a USB port gives out, amps. */
const USB_AMPS = 0.5;
/** A motor starting or a capacitor filling takes more for a moment: it counts once it has lasted this long, seconds. */
const OVERLOAD_AFTER = 0.3;
/** A Zener diode's resistance once it gives way, ohms. */
const ZENER_OHMS = 7;
/** The current at which its datasheet gives its voltage, amps (1N4733A). */
const ZENER_AMPS = 0.049;
/** A problem that is over is still listed for this long, seconds. */
const KEEP_FOR = 0.5;
/** A chip's link between two pins is kept in step this finely: smaller changes, as a share of it, are let be. */
const JOIN_CLOSE = 1e-3;
/** Supply voltage past which each family is damaged (absolute maximum ratings). */
const MAX_VCC: Record<Family, number> = {
  LS: 7,
  HC: 7,
  CMOS: 6.25,
  NE555: 18,
  AVR: 6,
  C02: 7,
  RP2040: 3.63,
  ESP32: 3.6,
  ANALOG: 32,
};
/**
 * Current one output pin can take before it's damaged (absolute maximum ratings). 74LS, the memories and
 * the 65C02 give no figure, so they get 100 mA, the top of a 74LS's short-circuit current: an LED straight
 * on one of their outputs is fine, as people often wire them.
 */
const MAX_OUT_AMPS: Record<Family, number> = {
  LS: 0.1,
  HC: 0.025,
  CMOS: 0.1,
  NE555: 0.2,
  AVR: 0.04,
  C02: 0.1,
  RP2040: 0.05,
  ESP32: 0.04,
  // They hold their current themselves.
  ANALOG: Infinity,
};
/** A board that has power again within this long, seconds, had a dip and wasn’t switched off. */
const RESTART = 0.05;
/** What a chip draws from its supply just being powered, amps. */
const IDLE_AMPS: Record<Family, number> = {
  LS: 0.008,
  HC: 0.00005,
  CMOS: 0.03,
  NE555: 0.003,
  AVR: 0.02,
  C02: 0.004,
  RP2040: 0.025,
  ESP32: 0.05,
  ANALOG: 0.001,
};
/** More events than this within a microsecond of circuit time means it's switching too fast to follow. */
const ZENO_EVENTS = 20000;

export interface LedReading {
  current: number;
  brightness: number;
  overCurrent: boolean;
}

export interface ChipReading {
  powered: boolean;
  problems: string[];
}

export interface Problem {
  partId?: Id;
  message: string;
  /**
   * Set for a problem that stays listed once seen (most harm the part): how bad it is (amps, volts), or 0
   * when there's no measure. It stays at its worst until the circuit changes or the power goes off, even
   * if it only happens while a blinking output is high.
   */
  keep?: number;
  /** Nothing is wrong with a part: it's why the circuit does nothing, and what to do about it (see check.ts). */
  hint?: true;
  /** The wire it's about, if it's about one. */
  wireId?: Id;
}

interface SupplyRun {
  id: Id;
  limit: number;
  plus: number;
  source: number;
  full: number;
  empty: number;
}

/** Amps into a transistor's base and collector (out of them for a PNP). */
export interface TransistorReading {
  base: number;
  collector: number;
  overCurrent: boolean;
}

/** A microcontroller board: its serial output and its little lights. */
export interface McuReading {
  serial?: string;
  /** How far its sketch is through its job, 0–1, if it has one. */
  progress?: number;
  /** The L LED (pin 13) and the TX LED; a Pico's LED (GP25). */
  led: boolean;
  tx: boolean;
  /** The last error its program reported, at a line of its code. */
  error?: { line: number; text: string } | null;
  /** Why it isn't running, or ''. */
  fault?: string;
  /** Header pins its program reads with nothing holding them high or low. */
  unheld?: readonly number[];
  /** A Nano's header pins that are inputs with their pull-up on. */
  pulled?: readonly number[];
}

export interface SimResult {
  /** Circuit time, seconds. */
  time: number;
  leds: Map<Id, LedReading>;
  /** Seven-segment displays: segments a–g, then the decimal point. Bar graphs: bar 1 first. */
  segments: Map<Id, LedReading[]>;
  chips: Map<Id, ChipReading>;
  transistors: Map<Id, TransistorReading>;
  /** Arduino Nanos, running or as they were left when the simulation stopped. */
  mcus: Map<Id, McuReading>;
  /** Boards whose supply fell so low that they started again, since the last result. */
  restarted: Set<Id>;
  /** Modules that are powered: what each one's model keeps (sim/modules/). */
  modules: Map<Id, object>;
  /** Character LCDs whose controller is powered: what's on the screen. Their backlights are in `segments`. */
  lcds: Map<Id, LcdReading>;
  problems: Problem[];
  settled: boolean;
  /** Something's wrong that only counts once it has lasted: worth reading again soon, even if nothing changes. */
  waits: boolean;
}

export interface Budget {
  /** performance.now() time to stop by. */
  deadline?: number;
  maxEvents?: number;
  /** Checked after each moment something switches: true stops the circuit right there. */
  stop?: () => boolean;
}

/** A chip while the circuit runs; it is also what the chip model reads its pins through. */
class ChipRun implements ChipIO {
  powered = false;
  state: ChipState | null = null;
  dirty = false;
  vcc = 0;
  gnd = 0;
  /** Per pin: 0 or 1 when driving, -1 when letting go. */
  readonly drives: Int8Array;
  readonly levels: Uint8Array;
  readonly prev: Uint8Array;
  readonly slots: Int32Array;
  readonly isInput: Uint8Array;
  readonly pullups: Uint8Array;
  readonly pulldowns: Uint8Array;
  readonly bias: ({ volts: (vcc: number) => number; g: number } | undefined)[] = [];
  /** The network's branch for each of its model's `joins` (a diode for a one-way one), or -1 where a pin isn't in anything. */
  private readonly joins: number[];
  /** What each of them was last set to. */
  private readonly joined: [siemens: number, volts: number][] = [];
  private readonly oneWay: ReadonlySet<number>;
  /** Its amplifiers in the network, and the slots that give each one's inputs their trickle. */
  private readonly amplifiers: { index: number; bias: number[] }[];
  links: BusLink[] = [];
  i2c: I2cBus[] = [];
  handed = false;
  watch: ProgramWatch | undefined;
  /** Its own diodes and LEDs in the network. */
  readonly diodes: { k: number; anode: number; cathode: number }[] = [];
  /** The branch that takes what it draws, on a supply that nothing holds. */
  draw = -1;

  constructor(
    readonly part: PartDoc,
    readonly model: ChipModel,
    readonly fam: FamilyTraits,
    /** Net per pin number (index 0 unused). */
    readonly nets: Int32Array,
    private readonly network: Network,
    private readonly onWrite: (id: Id) => void,
    private readonly clock: () => number,
    /** Part pins on each net. */
    private readonly users: Int32Array,
    private readonly watched: ReadonlySet<number>,
    private readonly next: (chip: ChipRun) => number,
    private readonly answering: (chip: ChipRun, pin: number) => boolean,
    private readonly held: (control: string) => boolean,
  ) {
    this.oneWay = new Set(model.oneWay);
    this.joins = (model.joins ?? []).map(([a, b], k) =>
      nets[a] < 0 || nets[b] < 0
        ? -1
        : this.oneWay.has(k)
          ? network.addValve(nets[a], nets[b])
          : network.addBranch(nets[a], nets[b], 0),
    );
    const spec = model.amplifiers;
    this.amplifiers = (spec?.units ?? []).map(({ plus, minus, out }) => ({
      index: network.addAmp(nets[plus], nets[minus], nets[out], spec!.gain, 1 / spec!.ohms, spec!),
      bias: [nets[plus], nets[minus]].map((n) => network.addSlot(n)),
    }));
    const size = nets.length;
    this.drives = new Int8Array(size).fill(-1);
    this.levels = new Uint8Array(size);
    this.prev = new Uint8Array(size);
    this.slots = new Int32Array(size).fill(-1);
    this.isInput = new Uint8Array(size);
    this.pullups = new Uint8Array(size);
    this.pulldowns = new Uint8Array(size);
    for (const p of model.inputs) this.isInput[p] = 1;
    for (const b of model.bias ?? []) this.bias[b.pin] = b;
    for (let pin = 1; pin < size; pin++) {
      const pulls = this.isInput[pin] || (!spec && model.outputs.includes(pin)) || this.bias[pin];
      if (pulls && nets[pin] >= 0) this.slots[pin] = network.addSlot(nets[pin]);
    }
  }

  get now(): number {
    return this.clock();
  }

  get(pin: number): Bit {
    return this.levels[pin] as Bit;
  }

  rose(pin: number): boolean {
    return this.prev[pin] === 0 && this.levels[pin] === 1;
  }

  fell(pin: number): boolean {
    return this.prev[pin] === 1 && this.levels[pin] === 0;
  }

  volts(pin: number): number {
    const n = this.nets[pin];
    return n < 0 ? NaN : this.network.volts[n] - this.gnd;
  }

  steady(pin: number): number {
    const n = this.nets[pin];
    return n < 0 ? NaN : this.network.steady[n] - this.gnd;
  }

  rate(pin: number): number {
    const n = this.nets[pin];
    return n < 0 ? 0 : this.network.rateAt(n, this.now);
  }

  set(pin: number, value: Drive): void {
    this.drives[pin] = value === null ? -1 : value;
  }

  pull(pin: number, enabled: boolean): void {
    this.pullups[pin] = enabled ? 1 : 0;
  }

  pullDown(pin: number, enabled: boolean): void {
    this.pulldowns[pin] = enabled ? 1 : 0;
  }

  horizon(): number {
    return this.next(this);
  }

  answers(pin: number): boolean {
    return this.answering(this, pin);
  }

  connected(pin: number, parts?: 'parts'): boolean {
    const n = this.nets[pin];
    return n >= 0 && (this.users[n] > 1 || (!parts && this.watched.has(n)));
  }

  join(k: number, siemens: number, volts = 0): void {
    if (this.joins[k] < 0) return;
    // As good as there already: let be, so a part that follows a curve settles.
    const was = this.joined[k];
    if (was && Math.abs(siemens - was[0]) <= JOIN_CLOSE * was[0]) {
      if (siemens === 0 || Math.abs(volts - was[1]) <= JOIN_CLOSE * Math.max(0.1, Math.abs(volts))) return;
    }
    this.joined[k] = [siemens, volts];
    if (this.oneWay.has(k)) this.network.setValve(this.joins[k], siemens, volts);
    else this.network.setBranch(this.joins[k], siemens, volts);
  }

  amps(k: number): number {
    if (this.joins[k] < 0) return 0;
    return this.oneWay.has(k) ? this.network.diodeCurrent(this.joins[k]) : this.network.branchCurrent(this.joins[k]);
  }

  gives(k: number): number {
    return this.network.ampCurrent(this.amplifiers[k].index, this.network.steady);
  }

  /** Gives its amplifiers their supply as it is now, or none. */
  feed(on: boolean): void {
    const spec = this.model.amplifiers;
    if (!spec) return;
    const { gnd, vcc } = this;
    const { high, low, mid, source, sink } = spec.limits(vcc);
    for (const { index, bias } of this.amplifiers) {
      this.network.setAmp(index, on ? { high: gnd + high, low: gnd + low, mid: gnd + mid, source, sink } : null);
      for (const slot of bias) this.network.setSlot(slot, on ? spec.bias / vcc : 0, gnd + vcc);
    }
  }

  /** What each of its amplifiers is doing; or puts them back to doing `does`. */
  amplifiersDo(does?: readonly number[]): number[] {
    if (does) this.amplifiers.forEach(({ index }, k) => this.network.putAmp(index, does[k]));
    return this.amplifiers.map(({ index }) => this.network.ampDoes(index));
  }

  /** What its amplifiers' outputs give, amps in all, which comes from its + supply; or with `way` −1, what they take. */
  given(settled: boolean, way: 1 | -1 = 1): number {
    const volts = settled ? this.network.steady : this.network.volts;
    return this.amplifiers.reduce(
      (sum, { index }) => sum + Math.max(0, way * this.network.ampCurrent(index, volts)),
      0,
    );
  }

  /** Adds what goes into each of its pins just now, amps, to `out`, pin 1 at `at`. */
  into(out: Float64Array, at: number): void {
    const { network, model } = this;
    const add = (pin: number, amps: number): void => void (out[at + pin - 1] += amps);
    let gives = 0;
    let sum = 0;
    const slot = (pin: number, s: number): void => {
      const amps = network.slotCurrent(s);
      add(pin, -amps);
      sum -= amps;
      gives += Math.max(0, amps);
    };
    this.slots.forEach((s, pin) => s >= 0 && slot(pin, s));
    model.joins?.forEach(([a, b], k) => {
      const amps = this.amps(k);
      add(a, amps);
      add(b, -amps);
    });
    for (const { k, anode, cathode } of this.diodes) {
      const amps = network.diodeCurrent(k);
      add(anode, amps);
      add(cathode, -amps);
    }
    model.amplifiers?.units.forEach(({ plus, minus, out: pin }, k) => {
      const { index, bias } = this.amplifiers[k];
      const amps = network.ampCurrent(index);
      add(pin, -amps);
      sum -= amps;
      gives += Math.max(0, amps);
      slot(plus, bias[0]);
      slot(minus, bias[1]);
    });
    if (!this.powered || model.passive) return;
    const takes = this.draw >= 0 ? network.branchCurrent(this.draw) : IDLE_AMPS[model.family] + gives;
    add(model.vcc, takes);
    // All that goes in comes out again somewhere.
    add(model.gnd, -takes - sum);
  }

  pressed(control: string): boolean {
    return this.held(control);
  }

  wrote(): void {
    this.onWrite(this.part.id);
  }
}

interface Remembered {
  /** What kind of chip it was: another kind with the same id (a different circuit, put on a desk that's on) starts afresh. */
  model: ChipModel;
  state: ChipState;
  drives: Int8Array;
  levels: Uint8Array;
  prev: Uint8Array;
  pullups: Uint8Array;
  pulldowns: Uint8Array;
  amplifiers: number[];
}

/** Something that lights up: an LED, or one segment of a display. */
interface Light {
  id: Id;
  diode: number;
  /** Segment of a display (a–g, dp), or -1 for an LED. */
  segment: number;
}

/** How a part that's a chip behaves: a DIP's, or a Nano's, which is a board with a chip on it. */
/** Boards and modules with a chip on them, by kind. */
const BOARD_MODELS: Partial<Record<PartDef['kind'], ChipModel>> = {
  nano: NANO_MODEL,
  mega: MEGA_MODEL,
  pico: PICO_MODEL,
  esp32: ESP32_MODEL,
};
const modelOf = (part: PartDoc): ChipModel | undefined => {
  const kind = PARTS[part.def]?.kind;
  return (kind && BOARD_MODELS[kind]) || CHIP_MODELS[part.def] || MODULE_MODELS[part.def];
};

/** Where a part keeps what its memory holds with the power off. */
export const memoryField = (part: PartDoc): 'data' | 'eeprom' => (modelOf(part)?.eeprom ? 'eeprom' : 'data');

export class Simulator {
  /** Circuit time, seconds. */
  time = 0;

  private net: Network | null = null;
  private fixed: ReadonlyMap<number, number> = new Map();
  private chips: ChipRun[] = [];
  /** Chips that do things by themselves over time (microcontrollers). */
  private clocked: ChipRun[] = [];
  /** What each Nano last showed, kept after the power goes off like a serial monitor keeps its text. */
  private mcuLast = new Map<Id, McuReading>();
  /** Boards that lost their supply while a program ran, and when. */
  private readonly dropped = new Map<Id, number>();
  /** Who follows which Nano's program. */
  private readonly watches = new Map<Id, ProgramWatch>();
  /** Per net: chips with an input, VCC or GND there. */
  private readers: ChipRun[][] = [];
  /** Per net: chip pins whose thresholds are watched there. */
  private watched: { chip: ChipRun; pin: number }[][] = [];
  private dirty: ChipRun[] = [];
  private spare: ChipRun[] = [];
  /** Part pins on each net. */
  private users = new Int32Array(0);
  /**
   * Nets joined through parts that aren't chips, the rails apart: each net's group (see `answers`), and
   * the chip inputs in each group.
   */
  private group = new Int32Array(0);
  /** For each chip that runs ahead of the circuit, the others that do and can't hear or be heard by it. */
  private readonly strangers = new Map<ChipRun, ReadonlySet<ChipRun>>();
  private groupInputs = new Map<number, { chip: ChipRun; pin: number }[]>();
  private lights: Light[] = [];
  /** Chips on a supply that nothing holds, and what each is down as taking from it, amps (see `load`). */
  private draws: { chip: ChipRun; branch: number; amps: number }[] = [];
  /** Buttons that bounce: whether each is down, and when its contacts have yet to change before they stay so. */
  private contacts = new Map<Id, { down: boolean; edges: number[]; branch: number }>();
  private caps: { id: Id; index: number }[] = [];
  private coils: { id: Id; index: number }[] = [];
  private transistors: { id: Id; def: TransistorDef; index: number }[] = [];
  private resistors: { a: number; b: number }[] = [];
  /** What each part that isn't a chip is made of. */
  private flows = new Map<Id, Flow[]>();
  /** Power pins of boards that give only so much, and since when each has given more. */
  private feeds: { partId: Id; net: number; name: string; amps: number }[] = [];
  private overSince = new Map<number, number>();
  /** Since when each part has made more heat than it can get rid of. One switched on for a moment at a time isn't hot. */
  private hotSince = new Map<Id, number>();
  /** Problems to keep listed, seen since the last rebuild, by part and kind, each at its worst. */
  private kept = new Map<string, { problem: Problem; amount: number; at: number }>();
  /** Supplies that aren't rails (see G_SUPPLY). */
  private supplies: SupplyRun[] = [];
  /** Signal generators in use: where each puts its wave, how many times over, what its GND is at, and until when it goes on as it is. */
  private generators: { doc: GeneratorDoc; wave: Wave; drives: { k: number; times: number }[]; ground: number; until: number }[] = [];
  private oscillating = false;
  private tooFast = false;

  /** Chip state carried across edits while the power stays on, like a live breadboard. */
  private memory = new Map<Id, Remembered>();
  private capVolts = new Map<Id, number>();
  private coilAmps = new Map<Id, number>();
  /** EEPROM contents, kept through power cycles, and the document text they were last in step with. */
  private nvram = new Map<Id, { bytes: Uint8Array; source: string | undefined }>();
  private written = new Set<Id>();

  /**
   * Per net, for showing pins that switch faster than the screen: its logic level as last seen (-1
   * none yet), how many times it has gone high, when it last did, and how long it has been high in
   * all (`highFrom`: since when, while it is). Counted from the last rebuild, which bumps `generation`.
   */
  private edgeLevel = new Int8Array(0);
  /** Nets that a chip says the edges of itself: see `noteTold`. */
  private told = new Uint8Array(0);
  /** The lowest it has been since it last went low, or the highest since it last went high. */
  private edgePeak = new Float64Array(0);
  private rises = new Float64Array(0);
  private lastRise = new Float64Array(0);
  private highFrom = new Float64Array(0);
  private highTotal = new Float64Array(0);
  generation = 0;

  /** Lights are shown averaged over each frame, so fast blinking reads as dimmer, like it does to the eye. */
  private windowStart = 0;
  private windowCharge = new Float64Array(0);
  private average: Float64Array | null = null;

  reset(): void {
    this.memory.clear();
    this.capVolts.clear();
    this.coilAmps.clear();
    this.net = null;
  }

  /** Rebuilds the circuit after a change and lets it settle, carrying on from where it was. */
  update(doc: CircuitDoc, pressed: ReadonlySet<Id> = new Set()): void {
    this.keepState();
    this.pressed = pressed;
    this.kept.clear();
    // Inside each inductor, between its coil and its resistance, is a net of its own.
    let count = doc.nets;
    const inside = new Map<Id, number>();
    for (const p of doc.parts) if (PARTS[p.def]?.kind === 'inductor') inside.set(p.id, count++);
    const users = (this.users = new Int32Array(count + 1));
    for (const p of doc.parts) for (const n of p.pins) users[n]++;
    for (const { plus, minus } of doc.supplies) [plus, minus].forEach((n) => users[n]++);
    for (const { out, gnd } of doc.generators) [out, gnd].forEach((n) => users[n]++);
    const fixed = (this.fixed = doc.rails);
    this.oscillating = false;
    this.tooFast = false;
    this.chips = [];
    this.clocked = [];
    this.lights = [];
    this.caps = [];
    this.coils = [];
    this.transistors = [];
    this.resistors = [];
    this.flows = new Map();
    this.supplies = [];
    this.generators = [];
    this.feeds = [];
    this.draws = [];
    this.overSince.clear();
    this.hotSince.clear();
    for (const id of this.nvram.keys()) if (!doc.parts.some((p) => p.id === id)) this.nvram.delete(id);

    const net = (this.net = new Network(count, fixed));
    for (const g of doc.generators) {
      const [out, ground] = [fixed.get(g.out), fixed.get(g.gnd)];
      if (g.out === g.gnd || (out !== undefined && ground !== undefined)) continue;
      // With only its output held, it's its GND that moves: the wave the other way up, below what holds the output.
      const [from, way] = ground !== undefined ? [ground, 1] : [-(out ?? 0), -1];
      const { wave, until } = waveOf(g, from, this.time);
      const add = (n: number, siemens: number, times: number): { k: number; times: number } => ({
        k: net.addDrive(n, siemens, timesOver(wave, times)),
        times,
      });
      let drives: { k: number; times: number }[];
      if (ground !== undefined) drives = [add(g.out, 1 / GENERATOR_OHMS, 1)];
      else if (out !== undefined) drives = [add(g.gnd, 1 / GENERATOR_OHMS, way)];
      else {
        // Neither is on anything that holds still: its resistance is between its two pins, and what the wave would send
        // through that goes into one and out of the other.
        net.addBranch(g.out, g.gnd, 1 / GENERATOR_OHMS);
        const times = 1 / GENERATOR_OHMS / G_SOURCE;
        drives = [add(g.out, G_SOURCE, times), add(g.gnd, G_SOURCE, -times)];
      }
      this.generators.push({ doc: g, wave, ground: from, until, drives });
    }
    for (const { id, plus, minus, volts, limit } of doc.supplies) {
      if (plus === minus) continue;
      const g = (SUPPLY_GIVES * limit) / Math.max(volts, 0.1);
      const source = net.addBranch(plus, minus, g, volts + limit / g);
      const [full, empty] = [net.addValve(plus, minus), net.addValve(minus, plus)];
      // Of its limit's current all goes this way with nothing on it: then it's at its voltage exactly.
      net.setValve(full, G_SUPPLY, volts - limit / G_SUPPLY);
      net.setValve(empty, G_SUPPLY, 0);
      this.supplies.push({ id, limit, plus, source, full, empty });
    }
    const contacts: typeof this.contacts = new Map();
    this.resetEdges(count);
    this.readers = Array.from({ length: count }, () => []);
    this.watched = Array.from({ length: count }, () => []);
    const light = (id: Id) => (diode: number, segment: number) => void this.lights.push({ id, diode, segment });
    for (const part of doc.parts) {
      const def = PARTS[part.def];
      if (!def) throw new Error(`No part "${part.def}"`);
      const nets = part.pins;
      const flows: Flow[] = [];
      this.flows.set(part.id, flows);
      const feed = (pin: number, name: string, amps: number): void =>
        void this.feeds.push({ partId: part.id, net: nets[pin - 1], name, amps });
      switch (def.kind) {
        case 'resistor':
          this.resistors.push({ a: nets[0], b: nets[1] });
          addPassive(net, part, def, nets, pressed, light(part.id), flows);
          break;
        case 'transistor':
          this.transistors.push({ id: part.id, def, index: addTransistor(net, def, nets) });
          break;
        case 'inductor': {
          const middle = inside.get(part.id)!;
          net.addBranch(middle, nets[1], 1 / windingOhms(part));
          const index = net.addCoil(nets[0], middle, part.value ?? 1e-3, this.coilAmps.get(part.id) ?? 0);
          this.coils.push({ id: part.id, index });
          flows.push({ kind: 'coil', k: index, a: 0, b: 1 });
          break;
        }
        case 'capacitor': {
          const index = net.addCapacitor(nets[0], nets[1], part.value ?? 1e-6, this.capVolts.get(part.id) ?? 0);
          this.caps.push({ id: part.id, index });
          flows.push({ kind: 'cap', k: index, a: 0, b: 1 });
          break;
        }
        case 'button': {
          addPassive(net, part, def, nets, pressed, light(part.id), flows);
          if (!bounces(part)) break;
          const [[a], [c]] = BUTTON_PAIRS;
          const down = pressed.has(part.id);
          const last = this.contacts.get(part.id);
          // The branch that's there or not as the contacts chatter; pressing it is what `addPassive` leaves to this.
          const contact =
            last?.down === down
              ? last
              : { down, edges: last ? chatterTimes(part.id, this.time, down) : [], branch: -1 };
          contact.branch = net.addBranch(nets[a], nets[c], 0);
          flows.push({ kind: 'branch', k: contact.branch, a, b: c });
          contacts.set(part.id, contact);
          break;
        }
        case 'dip': {
          const model = CHIP_MODELS[def.id];
          if (model) this.addChip(part, model, nets);
          break;
        }
        case 'nano':
        case 'mega':
        case 'pico':
        case 'esp32': {
          const board = BOARDS[def.kind];
          feed(board.v5, `the ${board.name}’s ${pinOf(board, board.v5)} pin`, USB_AMPS);
          feed(board.v3, `the ${board.name}’s ${pinOf(board, board.v3)} pin`, board.amps3);
          this.addChip(part, BOARD_MODELS[def.kind]!, nets);
          break;
        }
        case 'lcd': {
          const chip = this.addChip(part, LCD_MODEL, nets);
          // The backlight: an LED behind the module's own resistor, lit or not whatever the controller does.
          const { anode, cathode, vf, ohms } = LCD_BACKLIGHT;
          const diode = net.addDiode(nets[anode - 1], nets[cathode - 1], vf, 1 / ohms);
          chip.diodes.push({ k: diode, anode, cathode });
          this.lights.push({ id: part.id, diode, segment: 0 });
          break;
        }
        case 'module': {
          const model = MODULE_MODELS[def.id];
          if (model) this.addChip(part, model, nets);
          break;
        }
        default:
          addPassive(net, part, def, nets, pressed, light(part.id), flows);
      }
    }
    this.contacts = contacts;
    this.chatter();
    this.doc = doc;
    this.readings = doc.parts.map((part) => ({ pins: part.pins.length, into: this.readingOf(part) }));
    this.linkBuses();
    this.joinGroups(doc);
    net.compile(this.time);
    net.passing = (n, v, t) => this.noteLevel(n, v, t);
    for (const chip of this.chips) this.mark(chip);
    if (!this.settle()) this.oscillating = true;
    net.predict(this.time, this.thresholdsOf);
    this.resetWindow();
    this.watcher?.();
  }

  /** Nets someone is watching (a scope's channels): they show every edge. */
  private watching: readonly number[] = [];
  private readonly lookedAt = new Set<number>();
  private doc: CircuitDoc | null = null;
  private pressed: ReadonlySet<string> = new Set();

  /** Says which nets are being watched. A bus on one of them is played out edge by edge, however slow that is. */
  lookAt(nets: readonly number[]): void {
    if (nets.join() === this.watching.join()) return;
    this.watching = [...nets];
    this.relink();
  }

  /** Works out again who hands what to whom. */
  private relink(): void {
    if (!this.net) return;
    this.linkBuses();
    // Each takes the wires as they are now: ones handed over till now, and ones that will be from here on.
    for (const chip of this.chips) this.mark(chip);
    if (!this.settle()) this.oscillating = true;
    this.net.predict(this.time, this.thresholdsOf);
  }

  /** Called whenever something switches (and after every rebuild), at that moment's circuit time. */
  watcher: (() => void) | null = null;

  /**
   * Called just before the circuit runs on from `from` to `to` with nothing switching in between,
   * so voltages that move smoothly (a capacitor charging) can be read along the way with
   * `netVoltsAt`. The oscilloscope uses it to draw their real curves.
   */
  between: ((from: number, to: number) => void) | null = null;

  /** A net's voltage at a time between now and the next event, for `between`: NaN if floating or off. */
  netVoltsAt(n: number, t: number): number {
    const net = this.net;
    if (!net || n < 0) return NaN;
    return net.voltsAt(n, t);
  }

  /** How quickly a net's voltage is still moving right now (1 / its time constant); 0 if it's steady. */
  netRate(n: number): number {
    const net = this.net;
    return net && n >= 0 ? net.rateAt(n, this.time) : 0;
  }

  /** How a net's voltage moves by itself till something next disturbs it, or null if it doesn't. */
  netCurve(n: number): NetCurve | null {
    return this.net && n >= 0 ? this.net.curveOf(n) : null;
  }

  /** A net's voltage right now: NaN if it's floating or the power is off. */
  netVolts(n: number): number {
    const net = this.net;
    if (!net || n < 0) return NaN;
    net.advanceTo(this.time);
    return net.volts[n];
  }

  /** Every net's voltage right now, into `out` by the nets' numbers: NaN for one that's floating or with the power off. */
  allVolts(out: Float64Array): void {
    const net = this.net;
    if (!net) return void out.fill(NaN);
    net.advanceTo(this.time);
    for (let n = 0; n < out.length; n++) out[n] = net.volts[n];
  }

  /** Runs the circuit on by `seconds`, or until the budget runs out. Returns the time actually covered. */
  advance(seconds: number, budget: Budget = {}): number {
    // Running backwards would send every capacitor's exponential the wrong way, off to infinity.
    if (!(seconds >= 0)) return 0;
    const net = this.net;
    const start = this.time;
    const target = start + seconds;
    if (!net) {
      this.time = target;
      return seconds;
    }
    const maxEvents = budget.maxEvents ?? Infinity;
    let events = 0;
    let burst = 0;
    let burstStart = start;
    for (;;) {
      const next = Math.min(net.nextEvent(), this.nextWake());
      if (next > target) break;
      if (events >= maxEvents) return this.time - start;
      if (budget.deadline !== undefined && events > 0 && performance.now() > budget.deadline) return this.time - start;
      if (next > this.time) this.between?.(this.time, next);
      this.time = Math.max(this.time, next);
      if (this.time - burstStart > 1e-6) {
        burstStart = this.time;
        burst = 0;
      } else if (++burst > ZENO_EVENTS) this.tooFast = true;
      net.advanceTo(this.time);
      net.fire(this.time, this.touched);
      if (this.contacts.size) this.chatter();
      if (this.generators.length) this.turnWaves();
      for (const chip of this.clocked) if ((chip.state?.wake ?? Infinity) <= this.time) this.mark(chip);
      if (!this.settle()) this.oscillating = true;
      net.predict(this.time, this.thresholdsOf);
      this.watcher?.();
      events++;
      if (budget.stop?.()) return this.time - start;
    }
    if (target > this.time) this.between?.(this.time, target);
    this.time = target;
    net.advanceTo(target);
    return seconds;
  }

  /** Whether anything changes as time goes by: something charging, or something about to switch. */
  get active(): boolean {
    const net = this.net;
    return !!net && (net.nextEvent() < Infinity || this.nextWake() < Infinity || net.settleTime() > this.time);
  }

  /** Whether a voltage is moving by itself just now, with nothing switching: a capacitor filling, a generator's wave. */
  get moving(): boolean {
    return !!this.net && this.net.settleTime() > this.time;
  }

  /** When the next thing is due to happen on its own (Infinity if nothing is). */
  get nextEventTime(): number {
    return this.net ? Math.min(this.net.nextEvent(), this.nextWake()) : Infinity;
  }

  /** Sets the contacts of buttons that bounce as they are by now: open and shut by turns, till they've done. */
  private chatter(): void {
    for (const contact of this.contacts.values()) {
      while (contact.edges[0] <= this.time) contact.edges.shift();
      const shut = contact.down !== (contact.edges.length % 2 === 1);
      this.net!.setBranch(contact.branch, shut ? G_CONTACT : 0);
    }
  }

  /** A wave that has come to a corner, a square one's edge or a triangle's top, goes on from there. */
  private turnWaves(): void {
    for (const g of this.generators) {
      if (g.until > this.time) continue;
      const { wave, until } = waveOf(g.doc, g.ground, this.time);
      for (const { k, times } of g.drives) this.net!.setDrive(k, timesOver(wave, times));
      g.wave = wave;
      g.until = until;
    }
  }

  /** When a microcontroller (but `except`) next does something by itself, or the network does, for `except`. */
  private nextWake(except?: ChipRun): number {
    let next = except ? (this.net?.nextEvent() ?? Infinity) : Infinity;
    for (const { edges } of this.contacts.values()) if (edges[0] < next) next = edges[0];
    for (const { until } of this.generators) if (until < next) next = until;
    for (const chip of this.clocked) {
      if (chip === except || (except && this.strangers.get(except)?.has(chip))) continue;
      const { wake = Infinity, slack = 0 } = (chip.powered && chip.state) || {};
      const until = slack && except && this.leads(except, chip) ? wake + slack : wake;
      if (until < next) next = until;
    }
    return next;
  }

  /** Whether `chip` is the one of the two that goes ahead (see `ChipState.slack`). */
  private leads(chip: ChipRun, other: ChipRun): boolean {
    const [a, b] = [chip, other].map((c) => c.state?.spoke);
    if (a === undefined || b === undefined) return false;
    return a > b || (a === b && this.chips.indexOf(chip) < this.chips.indexOf(other));
  }

  /** Has somebody follow a Nano's program, who can stop it (a debugger); null ends that. It stays through every update. */
  watch(id: Id, watch: ProgramWatch | null): void {
    if (watch) this.watches.set(id, watch);
    else this.watches.delete(id);
    for (const chip of this.chips) if (chip.part.id === id) chip.watch = watch ?? undefined;
  }

  /** A Nano whose watcher has let it go runs on from this moment. */
  rouse(id: Id): void {
    for (const chip of this.chips) if (chip.part.id === id && chip.state) chip.state.wake = this.time;
  }

  /** Presses a Nano's reset button: its sketch starts over at the next update. */
  restart(id: Id): void {
    for (const chip of this.chips) {
      if (chip.part.id !== id || !chip.state) continue;
      chip.state.run = undefined;
      chip.state.board = undefined;
      chip.state.avr = undefined;
      chip.state.said = undefined;
    }
    this.mcuLast.delete(id);
  }

  /** Forgets which pins programs have read with nothing holding them: the wiring has changed. */
  forgetReads(): void {
    for (const { state } of this.clocked) (state?.avr ?? state?.run)?.open.clear();
  }

  /** Text typed into a running Nano's serial monitor. */
  type(id: Id, text: string | Uint8Array): void {
    const state = this.chips.find((c) => c.part.id === id)?.state;
    if (typeof text === 'string') (state?.avr ?? state?.board)?.type(text);
  }

  /** What a Nano's program has printed since this was last called. */
  takeSerial(id: Id): string {
    const state = this.chips.find((c) => c.part.id === id)?.state;
    return (state?.avr ?? state?.board)?.takeSerial() ?? '';
  }

  /** Forgets the averages of the last frame: until the circuit runs on, lights show how bright they are at this moment. */
  still(): void {
    const net = this.net;
    if (!net) return;
    net.advanceTo(this.time);
    this.windowStart = this.time;
    this.lights.forEach((light, i) => (this.windowCharge[i] = net.dQ[light.diode]));
    this.average = null;
  }

  /** Ends a frame: lights show how bright they were on average since the last one. */
  frame(): void {
    const net = this.net;
    if (!net) return;
    net.advanceTo(this.time);
    const span = this.time - this.windowStart;
    if (span <= 0) return;
    if (!this.average || this.average.length !== this.lights.length)
      this.average = new Float64Array(this.lights.length);
    this.lights.forEach((light, i) => {
      const q = net.dQ[light.diode];
      this.average![i] = (q - this.windowCharge[i]) / span;
      this.windowCharge[i] = q;
    });
    this.windowStart = this.time;
  }

  /** Readings as of now. */
  snapshot(): SimResult {
    const net = this.net;
    net?.advanceTo(this.time);
    this.waits = false;
    const problems: Problem[] = [];
    const leds = new Map<Id, LedReading>();
    const segments = new Map<Id, LedReading[]>();
    const chips = new Map<Id, ChipReading>();
    const transistors = new Map<Id, TransistorReading>();
    const mcus = new Map<Id, McuReading>();
    const restarted = new Set<Id>();
    for (const [id, at] of this.dropped) {
      if (this.chips.some((c) => c.part.id === id && c.powered)) restarted.add(id);
      else if (this.time - at < RESTART) continue;
      this.dropped.delete(id);
    }
    const modules = new Map<Id, object>();
    const lcds = new Map<Id, LcdReading>();
    if (net) {
      this.lights.forEach((light, i) => {
        const current = this.average ? this.average[i] : net.diodeCurrent(light.diode);
        const reading = {
          current,
          brightness: Math.min(1, (Math.max(0, current) / LED_FULL) ** 0.55),
          overCurrent: current > LED_LIMIT,
        };
        if (light.segment < 0) leds.set(light.id, reading);
        else {
          let list = segments.get(light.id);
          if (!list) segments.set(light.id, (list = []));
          list[light.segment] = reading;
        }
      });
      for (const t of this.transistors) {
        const { base, collector } = net.transistorCurrents(t.index);
        const reading = { base, collector, overCurrent: collector > t.def.maxAmps };
        transistors.set(t.id, reading);
        if (reading.overCurrent) {
          problems.push({
            partId: t.id,
            message: `Too much collector current: ${(collector * 1000).toFixed(0)} mA, limit ${t.def.maxAmps * 1000} mA.`,
            keep: collector,
          });
        }
        if (base > BASE_LIMIT)
          problems.push({
            partId: t.id,
            message: `Too much base current: ${(base * 1000).toFixed(0)} mA. Put a resistor in line with its base, such as 1 kΩ.`,
            keep: base,
          });
      }
      this.overloads(problems);
      for (const chip of this.chips)
        chips.set(chip.part.id, { powered: chip.powered, problems: [] });
      for (const chip of this.chips) {
        const vcc = chip.model.passive ? 0 : net.volts[chip.nets[chip.model.vcc]] - chip.gnd;
        const limit = chip.model.maxVcc ?? MAX_VCC[chip.model.family];
        if (chip.powered && vcc > limit) {
          problems.push({
            partId: chip.part.id,
            message: `Supply too high: ${vcc.toFixed(1)} V, limit ${limit} V.`,
            keep: vcc,
          });
        }
      }
      // Some boards' pins aren't 5 V tolerant. Only a real voltage counts: a pin joined to nothing has none.
      for (const chip of this.chips) {
        const board = boardOf(PARTS[chip.part.def]);
        if (!chip.powered || !board?.most) continue;
        let worst = { pin: 0, volts: board.most };
        for (const [i, name] of board.pins.entries()) {
          if (!board.io.test(name) && !board.reset?.test(name)) continue;
          const pin = i + 1;
          const volts = net.volts[chip.nets[pin]] - chip.gnd;
          if (volts > worst.volts) worst = { pin, volts };
        }
        if (worst.pin)
          problems.push({
            partId: chip.part.id,
            message: `Too much voltage: ${worst.volts.toFixed(1)} V on ${pinOf(board, worst.pin)}, limit 3.3 V.`,
            keep: worst.volts,
          });
      }
      for (const chip of this.clocked) {
        const { board } = chip.state ?? {};
        const run = chip.state?.run ?? chip.state?.avr;
        if (!chip.powered || !(run || board)) continue;
        const reading: McuReading = board
          ? {
              led: board.led,
              tx: false,
              fault: board.fault,
              unheld: board.unheld,
            }
          : {
              serial: run!.serial,
              progress: run!.progress,
              led: chip.volts(chip.model.light!) > 2.5,
              tx: run!.txUntil > this.time,
              unheld: run!.open.pins,
              pulled: chip.model.outputs.filter((pin) => chip.pullups[pin] && chip.drives[pin] < 0),
            };
        mcus.set(chip.part.id, reading);
        this.mcuLast.set(chip.part.id, { ...reading, led: false, tx: false });
      }
      for (const chip of this.chips) {
        if (!chip.powered) continue;
        const module = chip.state?.module as ModuleState | undefined;
        if (!module) continue;
        modules.set(chip.part.id, module);
        const { heat, ...trouble } = module.trouble?.() ?? { message: '' };
        if (trouble.message && (this.staysHot(chip.part.id, !!heat) || !heat))
          problems.push({ partId: chip.part.id, ...trouble });
      }
      for (const chip of this.chips) {
        const lcd = chip.model === LCD_MODEL && chip.powered ? chip.state?.lcd : undefined;
        if (!lcd) continue;
        const v0 = chip.volts(LCD_V0);
        const reading = lcdReading(lcd, chip.vcc - v0, this.time);
        lcds.set(chip.part.id, reading);
        if (reading.contrast < 0.05)
          problems.push({ partId: chip.part.id, message: `Contrast too low: V0 is at ${v0.toFixed(1)} V.` });
      }
      // Outputs on a rail or fighting each other have a message of their own already.
      const clashes = this.diagnose(chips, problems);
      for (const chip of this.chips) {
        if (!chip.powered) continue;
        const worst = this.outputAmps(chip, clashes);
        const limit = MAX_OUT_AMPS[chip.model.family];
        if (worst.amps > limit)
          problems.push({
            partId: chip.part.id,
            message: `Too much output current: ${(worst.amps * 1000).toFixed(0)} mA on pin ${worst.pin}, limit ${limit * 1000} mA.`,
            keep: worst.amps,
          });
      }
      if (this.tooFast) problems.push({ message: 'Switching too fast to simulate.' });
      else if (this.oscillating) problems.push({ message: 'Doesn’t settle: a logic loop keeps flipping.' });
      this.keepListed(problems);
    }
    return {
      time: this.time,
      leds,
      segments,
      chips,
      transistors,
      mcus: net ? mcus : new Map(this.mcuLast),
      restarted,
      modules,
      lcds,
      problems,
      settled: !this.oscillating && !this.tooFast,
      waits: this.waits,
    };
  }

  /** What goes into every pin of every part just now, amps, into `out`: part after part as in the document, pin after pin. */
  pinAmps(out: Float64Array): void {
    out.fill(0);
    let at = 0;
    for (const { pins, into } of this.readings) {
      into(out, at);
      at += pins;
    }
  }

  /** How to read what goes into each part's pins. */
  private readings: { pins: number; into(out: Float64Array, at: number): void }[] = [];

  private readingOf(part: PartDoc): (out: Float64Array, at: number) => void {
    const net = this.net!;
    const chip = this.chips.find((c) => c.part === part);
    if (chip) return (out, at) => chip.into(out, at);
    const t = this.transistors.find((x) => x.id === part.id);
    if (t) {
      const way = t.def.pnp ? -1 : 1;
      return (out, at) => {
        const { base, collector } = net.transistorCurrents(t.index);
        out[at] = -way * (base + collector);
        out[at + 1] = way * base;
        out[at + 2] = way * collector;
      };
    }
    const flows = this.flows.get(part.id) ?? [];
    return (out, at) => {
      for (const { kind, k, a, b } of flows) {
        const amps =
          kind === 'branch'
            ? net.branchCurrent(k)
            : kind === 'diode'
              ? net.diodeCurrent(k)
              : kind === 'cap'
                ? net.capacitorCurrent(k)
                : net.coilCurrent(k);
        out[at + a] += amps;
        out[at + b] -= amps;
      }
    };
  }

  /** What a generator would have between its OUT and its GND with nothing on it, volts, just now. */
  openVolts(g: GeneratorDoc): number {
    const run = this.generators.find((x) => x.doc.id === g.id);
    return run ? waveAt(run.wave, this.time) - run.ground : waveAt(waveOf(g, 0, this.time).wave, this.time);
  }

  /** What a supply that isn't a rail gives just now, amps out of its +, and whether that's all it can. */
  given(id: Id): { amps: number; limited: boolean } | null {
    const s = this.supplies.find((x) => x.id === id);
    const { net } = this;
    if (!s || !net) return null;
    if (!Number.isFinite(this.netVolts(s.plus))) return { amps: 0, limited: false };
    const spare = net.diodeCurrent(s.full);
    const amps = net.diodeCurrent(s.empty) - net.branchCurrent(s.source) - spare;
    return { amps, limited: !(spare > 1e-9) };
  }

  /**
   * The output pin carrying the most current, once capacitors have charged: the moment a capacitor on an
   * output charges takes a surge that does a chip no harm.
   */
  private outputAmps(chip: ChipRun, skip: ReadonlySet<number>): { pin: number; amps: number } {
    const steady = this.net!.steady;
    const { fam } = chip;
    let worst = { pin: 0, amps: 0 };
    for (let pin = 1; pin < chip.slots.length; pin++) {
      const d = chip.drives[pin];
      if (chip.slots[pin] < 0 || d < 0 || skip.has(chip.nets[pin])) continue;
      const v = steady[chip.nets[pin]];
      const { vol, rol } = chip.model.sinks?.[pin] ?? fam;
      const amps = d ? (chip.gnd + fam.voh(chip.vcc) - v) / fam.roh : (v - chip.gnd - vol) / rol;
      if (amps > worst.amps) worst = { pin, amps };
    }
    return worst;
  }

  private waits = false;

  /** Whether what has gone on since then has gone on for long enough to matter. */
  private lasted(since: number): boolean {
    const enough = this.time - since >= OVERLOAD_AFTER;
    if (!enough) this.waits = true;
    return enough;
  }

  /** Whether something that's `hot` right now has been since long enough ago to matter. */
  private staysHot(id: Id, hot: boolean): boolean {
    if (!hot) {
      this.hotSince.delete(id);
      return false;
    }
    const since = this.hotSince.get(id) ?? this.time;
    this.hotSince.set(id, since);
    return this.lasted(since);
  }

  /** Power pins giving more than their board can, for longer than it takes something to start. */
  private overloads(problems: Problem[]): void {
    const shared = (n: number): boolean => this.feeds.filter((f) => f.net === n).length > 1;
    for (const { partId, net, name, amps } of this.feeds) {
      const now = shared(net) ? 0 : this.supplyCurrent(net, true);
      if (!(now > amps)) {
        this.overSince.delete(net);
        continue;
      }
      const since = this.overSince.get(net) ?? this.time;
      this.overSince.set(net, since);
      if (!this.lasted(since)) continue;
      const shown = now < 1 ? `${(now * 1000).toFixed(0)} mA` : `${now.toFixed(1)} A`;
      problems.push({
        partId,
        message: `Too much current from ${name}: ${shown}, limit ${amps * 1000} mA.`,
        keep: now,
      });
    }
  }

  /**
   * Current out of a supply's + terminal: what flows through everything wired to it, plus what
   * chips powered from it draw, idle and through their outputs.
   */
  private supplyCurrent(plus: number, settled = false): number {
    const net = this.net!;
    let amps = net.outflow(plus, settled);
    for (const chip of this.chips) {
      if (!chip.powered || chip.model.passive || chip.nets[chip.model.vcc] !== plus) continue;
      amps += IDLE_AMPS[chip.model.family];
      for (const slot of chip.slots) if (slot >= 0) amps += Math.max(0, net.slotCurrent(slot, settled));
      amps += chip.given(settled);
    }
    return Math.max(0, amps);
  }

  /** EEPROM contents the circuit wrote since the last call, base64, for saving with the document. */
  takeWrites(): Map<Id, string> {
    const out = new Map<Id, string>();
    for (const id of this.written) {
      const entry = this.nvram.get(id);
      if (!entry) continue;
      entry.source = encodeBytes(entry.bytes);
      out.set(id, entry.source);
    }
    this.written.clear();
    return out;
  }

  /** What a memory chip holds right now: an EEPROM's contents, or a powered RAM's. */
  memoryOf(part: PartDoc): Uint8Array | null {
    const model = modelOf(part);
    if (model?.nonvolatile) return this.eeprom(part).bytes;
    return this.chips.find((c) => c.part.id === part.id)?.state?.mem ?? null;
  }

  // ---- internals ----

  private addChip(part: PartDoc, model: ChipModel, nets: readonly number[]): ChipRun {
    const net = this.net!;
    const { pressed } = this;
    const chip = new ChipRun(
      part,
      model,
      FAMILIES[model.family],
      Int32Array.from([-1, ...nets]),
      net,
      (id) => this.written.add(id),
      () => this.time,
      this.users,
      this.lookedAt,
      (c) => this.nextWake(c),
      (c, pin) => this.answers(c, pin),
      (control) => pressed.has(`${part.id}:${control}`),
    );
    chip.watch = this.watches.get(part.id);
    for (const { anode, cathode, vf, ohms } of model.diodes ?? [])
      chip.diodes.push({ k: net.addDiode(chip.nets[anode], chip.nets[cathode], vf, 1 / ohms), anode, cathode });
    model.leds?.forEach(({ anode, cathode, vf, ohms }, segment) => {
      const diode = net.addDiode(chip.nets[anode], chip.nets[cathode], vf, 1 / ohms);
      chip.diodes.push({ k: diode, anode, cathode });
      this.lights.push({ id: part.id, diode, segment });
    });
    const remembered = this.memory.get(part.id);
    if (remembered?.model === model) {
      chip.powered = true;
      chip.state = remembered.state;
      chip.drives.set(remembered.drives);
      chip.levels.set(remembered.levels);
      chip.prev.set(remembered.prev);
      chip.pullups.set(remembered.pullups);
      chip.pulldowns.set(remembered.pulldowns);
      chip.amplifiersDo(remembered.amplifiers);
      if (model.nonvolatile || model.eeprom) chip.state.mem = this.eeprom(part).bytes;
    }
    const watch = (pin: number, threshold: boolean): void => {
      const n = chip.nets[pin];
      if (n < 0) return;
      if (!this.readers[n].includes(chip)) this.readers[n].push(chip);
      if (threshold) this.watched[n].push({ chip, pin });
    };
    for (const pin of model.inputs) watch(pin, true);
    if (!model.passive) {
      watch(model.vcc, true);
      watch(model.gnd, false);
    }
    this.chips.push(chip);
    if (model.clocked) this.clocked.push(chip);
    const [plus, minus] = [chip.nets[model.vcc], chip.nets[model.gnd]];
    if (!model.passive && plus !== minus && !this.fixed.has(plus)) {
      chip.draw = net.addBranch(plus, minus, 0);
      this.draws.push({ chip, branch: chip.draw, amps: 0 });
    }
    // Start from what it was driving, so the first solve already has its outputs in.
    const gnd = net.volts[chip.nets[model.gnd]];
    const vcc = net.volts[chip.nets[model.vcc]] - gnd;
    this.applySlots(chip, vcc, gnd);
    if (chip.powered && vcc > supplyOf(model).off) {
      chip.gnd = gnd;
      chip.vcc = vcc;
      chip.feed(true);
    }
    return chip;
  }

  /**
   * A part that reads a bus whole, wired only to a microcontroller's pins: the microcontroller hands it
   * words. Its clock and data (and an I2S word select) must each be on a net of just the two pins.
   */
  private linkBuses(): void {
    const watched = this.lookedAt;
    watched.clear();
    for (const n of this.watching) watched.add(n);
    for (const chip of this.chips) {
      chip.links = [];
      chip.i2c = [];
      chip.handed = false;
    }
    const at = new Map<number, { chip: ChipRun; pin: number }[]>();
    for (const chip of this.chips)
      chip.nets.forEach((n, pin) => {
        if (n < 0 || pin === 0) return;
        let list = at.get(n);
        if (!list) at.set(n, (list = []));
        list.push({ chip, pin });
      });
    this.linkI2c(at, watched);
    for (const reader of this.chips) {
      const reads = reader.model.reads;
      if (!reads || !reader.model.word) continue;
      const wire = reads.mode === 'wire';
      // The pin on the other end of `pin`'s net, if it's alone there with it; on a wire read by its pulses, also from
      // the far side of a resistor in it, as strips of LEDs are often given.
      const net = (pin: number): number => {
        const n = reader.nets[pin];
        const r = wire && this.users[n] === 2 ? this.resistors.find(({ a, b }) => a === n || b === n) : undefined;
        return r ? (r.a === n ? r.b : r.a) : n;
      };
      const other = (pin: number): { chip: ChipRun; pin: number } | null => {
        const n = net(pin);
        if (n < 0 || this.users[n] !== 2) return null;
        const there = at.get(n)?.find((m) => m.chip !== reader);
        return there?.chip.model.taps && there.chip.model.outputs.includes(there.pin) ? there : null;
      };
      const clock = other(reads.clock);
      const data = other(reads.data);
      const select = reads.select ? other(reads.select) : null;
      if (!clock || !data || data.chip !== clock.chip) continue;
      const mcu = clock.chip;
      if (reads.mode === 'i2s' && select?.chip !== mcu) continue;
      // A chip can follow four buses; a wire read by its pulses takes none of those places, and comes after them.
      const taps = mcu.links.filter((l) => l.mode !== 'wire').length;
      if (!wire && taps >= 4) continue;
      // A Pico's go too fast to follow at all; a Nano's can be, for someone who wants to see them, and any such wire.
      const ends = [reader.nets[reads.clock], reader.nets[reads.data], net(reads.data)];
      if ((!mcu.model.rushes || wire) && ends.some((n) => watched.has(n))) continue;
      // What's high for one is only high for the other if they stand on the same ground.
      const [here, there] = [reader, mcu].map(({ nets, model }) => this.fixed.get(nets[model.gnd]));
      if (wire && (here === undefined || here !== there)) continue;
      reader.handed = true;
      mcu.links.splice(wire ? mcu.links.length : taps, 0, {
        mode: reads.mode,
        clock: clock.pin,
        data: data.pin,
        select: select?.chip === mcu ? select.pin : 0,
        deliver: (value, channel, bits, at) => {
          if (wire) for (const n of ends) this.noteTold(n, value, at);
          if (reader.powered && reader.state) reader.model.word!(reader, reader.state, value, channel, bits, at);
        },
      });
    }
    for (const chip of this.chips)
      for (const pin of chip.model.bares ?? []) {
        const n = chip.nets[pin];
        if (n < 0 || this.users[n] !== 1 || watched.has(n)) continue;
        const deliver = (level: number, _channel: number, _bits: number, at: number): void =>
          this.noteTold(n, level, at);
        chip.links.push({ mode: 'wire', clock: pin, data: pin, select: 0, deliver, bare: true });
      }
    // The circuit counts those itself till it's told again.
    const { told } = this;
    this.told = new Uint8Array(this.users.length);
    told.forEach((was, n) => {
      if (!was || n >= this.edgeLevel.length) return;
      if (this.edgeLevel[n] === 1) this.highTotal[n] += this.time - this.highFrom[n];
      this.edgeLevel[n] = -1;
      this.noteLevel(n);
    });
  }

  /** Counts net `n` going to `level`, as the chip that hands it over says, which can be a little ahead. */
  private noteTold(n: number, level: number, at: number): void {
    const was = this.edgeLevel[n];
    this.told[n] = 1;
    if (was === level) return;
    if (was === 1) this.highTotal[n] += at - this.highFrom[n];
    else if (was === 0) {
      this.rises[n]++;
      this.lastRise[n] = at;
    }
    if (level) this.highFrom[n] = at;
    this.edgeLevel[n] = level;
  }

  /** Finds the I2C buses a microcontroller can work by itself: see I2cBus. */
  private linkI2c(at: ReadonlyMap<number, { chip: ChipRun; pin: number }[]>, watched: ReadonlySet<number>): void {
    // Pull-ups are all that may be on one besides: resistors from it to a rail, with nothing on the way.
    const pulls = new Map<number, number>();
    this.doc?.parts.forEach((part) => {
      if (PARTS[part.def]?.kind !== 'resistor') return;
      const [a, b] = part.pins;
      for (const [n, to] of [
        [a, b],
        [b, a],
      ])
        if ((this.fixed.get(to) ?? 0) > LOGIC_HIGH) pulls.set(n, (pulls.get(n) ?? 0) + 1);
    });
    const found = new Set<string>();
    for (const first of this.chips) {
      const port = first.model.i2c;
      if (!port) continue;
      const [sda, scl] = [first.nets[port.sda], first.nets[port.scl]];
      const key = `${sda}|${scl}`;
      if (sda < 0 || scl < 0 || sda === scl || found.has(key) || watched.has(sda) || watched.has(scl)) continue;
      found.add(key);
      const on = [at.get(sda) ?? [], at.get(scl) ?? []];
      const parts = on[0].flatMap(({ chip, pin }) => (chip.model.i2c?.sda === pin ? [chip] : []));
      const mcus = on.map((list) => list.filter(({ chip }) => chip.model.taps));
      const [data, clock] = [mcus[0][0], mcus[1][0]];
      if (!data || data.chip !== clock?.chip || mcus.some((list) => list.length !== 1)) continue;
      // Each part has both its pins on it, does nothing else a bus would have to wait for, and nothing else is there.
      const alone = parts.every(
        ({ model, nets }) =>
          nets[model.i2c!.scl] === scl && model.outputs.every((p) => p === model.i2c!.sda || this.users[nets[p]] < 2),
      );
      const users = (n: number): number => this.users[n] - (pulls.get(n) ?? 0);
      if (!alone || users(sda) !== parts.length + 1 || users(scl) !== parts.length + 1) continue;
      data.chip.i2c.push({
        sda: data.pin,
        scl: clock.pin,
        ports: () => parts.flatMap((p) => (p.powered && p.state ? [p.model.i2c!.port(p.state)] : [])),
        tally: (onSda, onScl) => {
          for (const [n, { rises, low }] of [
            [sda, onSda],
            [scl, onScl],
          ] as const) {
            if (rises) this.lastRise[n] = this.time;
            this.rises[n] += rises;
            this.highTotal[n] -= low;
          }
        },
      });
    }
  }

  /** Works out which nets the parts that aren't chips join, and which chip inputs are on each. */
  private joinGroups(doc: CircuitDoc): void {
    const group = (this.group = Int32Array.from({ length: this.users.length }, (_, i) => i));
    const root = (n: number): number => {
      while (group[n] !== n) n = group[n] = group[group[n]];
      return n;
    };
    const chipIds = new Set(this.chips.map((c) => c.part.id));
    for (const chip of this.chips)
      for (const [a, b] of chip.model.joins ?? []) {
        const [x, y] = [chip.nets[a], chip.nets[b]];
        if (x >= 0 && y >= 0 && !this.fixed.has(x) && !this.fixed.has(y)) group[root(x)] = root(y);
      }
    // What an op-amp's inputs do comes out of it.
    for (const chip of this.chips)
      for (const { plus, minus, out } of chip.model.amplifiers?.units ?? []) {
        const nets = [plus, minus, out].map((pin) => chip.nets[pin]).filter((n) => !this.fixed.has(n));
        for (let i = 1; i < nets.length; i++) group[root(nets[i])] = root(nets[0]);
      }
    doc.parts.forEach((part) => {
      if (chipIds.has(part.id)) return;
      const nets = part.pins.filter((n) => !this.fixed.has(n));
      for (let i = 1; i < nets.length; i++) group[root(nets[i])] = root(nets[0]);
    });
    for (let n = 0; n < group.length; n++) group[n] = root(n);
    this.findStrangers();
    const inputs = (this.groupInputs = new Map());
    for (const chip of this.chips)
      for (const pin of chip.model.inputs) {
        const n = chip.nets[pin];
        if (n < 0 || this.fixed.has(n)) continue;
        let list = inputs.get(group[n]);
        if (!list) inputs.set(group[n], (list = []));
        list.push({ chip, pin });
      }
  }

  /** Finds the chips running ahead of the circuit that nothing leads from one to the other of, not even through others. */
  private findStrangers(): void {
    this.strangers.clear();
    const ahead = this.chips.filter((c) => c.model.ahead);
    if (ahead.length < 2) return;
    const reach = [...this.group];
    const root = (n: number): number => {
      while (reach[n] !== n) n = reach[n] = reach[reach[n]];
      return n;
    };
    const netsOf = (chip: ChipRun): number[] => [...chip.nets].filter((n, pin) => pin && n >= 0 && !this.fixed.has(n));
    for (const chip of this.chips) {
      if (chip.model.ahead) continue;
      const [first, ...rest] = netsOf(chip);
      for (const n of rest) reach[root(n)] = root(first);
    }
    const circles = new Map(ahead.map((chip) => [chip, new Set(netsOf(chip).map(root))]));
    for (const [chip, circle] of circles)
      this.strangers.set(
        chip,
        new Set(ahead.filter((other) => other !== chip && ![...circle].some((n) => circles.get(other)!.has(n)))),
      );
  }

  private answers(chip: ChipRun, pin: number): boolean {
    const n = chip.nets[pin];
    if (n < 0 || this.fixed.has(n)) return false;
    // Another input of its own, or a chip that could drive something in answer: a screen that only reads can't.
    return !!this.groupInputs
      .get(this.group[n])
      ?.some((m) => (m.chip === chip ? m.pin !== pin : m.chip.model.outputs.length > 0));
  }

  private eeprom(part: PartDoc): { bytes: Uint8Array; source: string | undefined } {
    let entry = this.nvram.get(part.id);
    const saved = part[memoryField(part)];
    if (!entry || entry.source !== saved) {
      const model = modelOf(part);
      entry = { bytes: decodeBytes(saved, model?.nonvolatile ?? model?.eeprom ?? 0), source: saved };
      this.nvram.set(part.id, entry);
      const chip = this.chips.find((c) => c.part.id === part.id);
      if (chip?.state) chip.state.mem = entry.bytes;
    }
    return entry;
  }

  private keepState(): void {
    const net = this.net;
    if (!net) return;
    net.advanceTo(this.time);
    this.capVolts.clear();
    for (const c of this.caps) this.capVolts.set(c.id, net.capacitorVolts(c.index));
    this.coilAmps.clear();
    for (const c of this.coils) this.coilAmps.set(c.id, net.coilCurrent(c.index));
    this.memory.clear();
    for (const chip of this.chips) {
      if (chip.powered && chip.state) {
        this.memory.set(chip.part.id, {
          model: chip.model,
          state: chip.state,
          drives: chip.drives.slice(),
          levels: chip.levels.slice(),
          prev: chip.prev.slice(),
          pullups: chip.pullups.slice(),
          pulldowns: chip.pulldowns.slice(),
          amplifiers: chip.amplifiersDo(),
        });
      }
    }
  }

  private resetWindow(): void {
    this.windowStart = this.time;
    this.windowCharge = new Float64Array(this.lights.length);
    this.average = null;
  }

  private mark(chip: ChipRun): void {
    if (chip.dirty) return;
    chip.dirty = true;
    this.dirty.push(chip);
  }

  private readonly touched = (n: number): void => {
    for (const chip of this.readers[n]) this.mark(chip);
    this.noteLevel(n);
  };

  private resetEdges(count: number): void {
    this.edgeLevel = new Int8Array(count).fill(-1);
    this.edgePeak = new Float64Array(count);
    this.rises = new Float64Array(count);
    this.lastRise = new Float64Array(count).fill(NaN);
    this.highFrom = new Float64Array(count);
    this.highTotal = new Float64Array(count);
    this.generation++;
  }

  /**
   * Counts net `n` going high or low. It goes high by getting to a logic high and a volt or more up from
   * where it was, and low by the same the other way, so a TTL output held down to 1.8 V by an LED counts,
   * and so does a timing capacitor swinging between 1/3 and 2/3 of the supply, but a level that only
   * sags under a load doesn't. Floating changes nothing.
   */
  private noteLevel(n: number, v = this.net!.volts[n], at = this.time): void {
    if (Number.isNaN(v)) return;
    const was = this.edgeLevel[n];
    if (was >= 0 && this.told[n]) return;
    const high = v >= LOGIC_HIGH;
    if (was < 0) {
      this.edgeLevel[n] = high ? 1 : 0;
      this.edgePeak[n] = v;
      this.highFrom[n] = at;
    } else if (was === 1) {
      if (!high && v <= this.edgePeak[n] - EDGE_SWING) {
        this.highTotal[n] += at - this.highFrom[n];
        this.edgeLevel[n] = 0;
        this.edgePeak[n] = v;
      } else if (v > this.edgePeak[n]) this.edgePeak[n] = v;
    } else if (high && v >= this.edgePeak[n] + EDGE_SWING) {
      this.rises[n]++;
      this.lastRise[n] = this.highFrom[n] = at;
      this.edgeLevel[n] = 1;
      this.edgePeak[n] = v;
    } else if (v < this.edgePeak[n]) this.edgePeak[n] = v;
  }

  /** How many nets the edges are counted on (0 with the power off). */
  get edgeNets(): number {
    return this.rises.length;
  }

  /** Net `n`'s edge count so far: times it went high, when it last did (NaN never), seconds spent high. */
  edges(n: number): { rises: number; lastRise: number; high: number } {
    const high = this.highTotal[n] + (this.edgeLevel[n] === 1 ? this.time - this.highFrom[n] : 0);
    return { rises: this.rises[n], lastRise: this.lastRise[n], high };
  }

  /** Lets the chips react, a gate delay at a time, until nothing changes. False if it never stops. */
  private settle(): boolean {
    const net = this.net!;
    let loads = 0;
    for (let pass = 0; pass < MAX_PASSES; pass++) {
      net.solveDirty(this.time, this.touched);
      if (!this.dirty.length) {
        if (!this.draws.length || ++loads > 8 || !this.load()) return true;
        continue;
      }
      // Every chip in a pass sees the same voltages, then they all change together.
      const list = this.dirty;
      this.dirty = this.spare;
      this.spare = list;
      if (pass >= MAX_PASSES / 2) {
        // Gates that feed each other and all change together go round for ever, which no real ones do: no two are
        // equally fast. From here on one output changes at a time, so two gates that hold each other come to rest.
        const [first, ...others] = list;
        first.dirty = false;
        this.step(first, true);
        this.dirty.unshift(...others);
      } else
        for (const chip of list) {
          chip.dirty = false;
          this.step(chip);
        }
      list.length = 0;
    }
    for (const chip of this.dirty) chip.dirty = false;
    this.dirty.length = 0;
    return false;
  }

  /** One gate delay for one chip. With `single`, only the first of a logic chip's outputs that would change does. */
  private step(chip: ChipRun, single = false): void {
    const { model, fam } = chip;
    const net = this.net!;
    const gnd = model.passive ? 0 : net.volts[chip.nets[model.gnd]];
    const vcc = model.passive ? 0 : net.volts[chip.nets[model.vcc]] - gnd;
    if (!model.passive && !(vcc > supplyOf(model).off)) {
      if (chip.powered || chip.state) {
        if (chip.state?.avr || chip.state?.run || chip.state?.board) this.dropped.set(chip.part.id, this.time);
        chip.powered = false;
        chip.state = null;
        chip.drives.fill(-1);
        chip.feed(false);
        this.applySlots(chip, 0, 0);
        this.rewatch(chip);
      }
      model.joins?.forEach((_, k) => chip.join(k, 0));
      model.rest?.(chip);
      return;
    }
    chip.gnd = gnd;
    chip.vcc = vcc;
    chip.feed(true);
    // A Schmitt input floating in its dead band should read high, like a floating TTL input, so start high.
    if (model.schmitt && !chip.powered) chip.levels.fill(1);
    chip.prev.set(chip.levels);
    const middle = middleOf(chip);
    for (const pin of model.inputs) {
      const v = chip.volts(pin);
      if (Number.isFinite(v)) chip.levels[pin] = v > switchPoint(chip, pin, middle) ? 1 : 0;
      // A floating TTL input reads high; a floating CMOS input is anyone's guess, call it low.
      else if (!chip.powered || !model.holds?.includes(pin)) chip.levels[pin] = fam.input ? 1 : 0;
    }
    if (!chip.powered || !chip.state) {
      chip.powered = true;
      const initial = model.init?.() ?? {};
      // A volatile RAM part may carry a base64 power-on image. This seeds its
      // contents once at power-up; normal writes still change the live RAM.
      if (initial.mem && chip.part.initialMemory && !model.nonvolatile) {
        const mask = chip.part.def === '74LS189' ? 0x0f : 0xff;
        initial.mem = Uint8Array.from(
          decodeBytes(chip.part.initialMemory, initial.mem.length),
          (value) => value & mask,
        );
      }
      chip.state = { q: 0, latch: 0, addr: 0, ...initial, dipped: this.dropped.get(chip.part.id) };
      if (model.nonvolatile || model.eeprom) chip.state.mem = this.eeprom(chip.part).bytes;
      // Waking up isn't an edge.
      chip.prev.set(chip.levels);
    }
    const before = single && model.logic ? chip.drives.slice() : null;
    model.eval(chip, chip.state);
    if (before) {
      const changed = model.outputs.filter((pin) => chip.drives[pin] !== before[pin]);
      for (const pin of changed.slice(1)) chip.drives[pin] = before[pin];
      if (changed.length > 1) this.mark(chip);
    }
    this.applySlots(chip, vcc, gnd);
    this.rewatch(chip);
  }

  /**
   * What each chip takes from a supply that nothing holds, such as a regulator's output, so that what's behind it
   * feels it: a resistance that takes as much. True if any of it has changed enough to matter.
   */
  private load(): boolean {
    let changed = false;
    for (const d of this.draws) {
      const { chip, branch } = d;
      let amps = 0;
      if (chip.powered) {
        amps = IDLE_AMPS[chip.model.family] + chip.given(false);
        for (const slot of chip.slots) if (slot >= 0) amps += Math.max(0, this.net!.slotCurrent(slot));
      }
      if (Math.abs(amps - d.amps) <= Math.max(1e-4, 0.02 * d.amps) && amps > 0 === d.amps > 0) continue;
      d.amps = amps;
      changed = true;
      this.net!.setBranch(branch, amps && amps / chip.vcc);
    }
    return changed;
  }

  /** Its thresholds may have moved (hysteresis, the 555's control voltage): predict again where it's watched. */
  private rewatch(chip: ChipRun): void {
    for (const pin of chip.model.inputs) {
      const n = chip.nets[pin];
      if (n >= 0) this.net!.watchChanged(n);
    }
  }

  /** Chip outputs, TTL inputs and internal pulls, as Thevenin sources on their nets. */
  private applySlots(chip: ChipRun, vcc: number, gnd: number): void {
    const net = this.net!;
    const { fam } = chip;
    const on = chip.powered && Number.isFinite(vcc) && Number.isFinite(gnd);
    for (let pin = 1; pin < chip.slots.length; pin++) {
      const s = chip.slots[pin];
      if (s < 0) continue;
      const d = chip.drives[pin];
      const bias = chip.bias[pin];
      if (!on) net.setSlot(s, 0, 0);
      else if (d === 1) net.setSlot(s, 1 / fam.roh, gnd + fam.voh(vcc));
      else if (d === 0) {
        const { vol, rol } = chip.model.sinks?.[pin] ?? fam;
        net.setSlot(s, 1 / rol, gnd + vol);
      } else if (chip.pullups[pin] || chip.pulldowns[pin]) {
        // Both at once hold the pin where it is.
        const up = chip.pulldowns[pin] ? chip.pullups[pin] && chip.levels[pin] : 1;
        net.setSlot(s, 1 / fam.pull, up ? gnd + fam.voh(vcc) : gnd);
      } else if (chip.isInput[pin] && fam.input) {
        const knee = gnd + fam.input.volts;
        net.setSlot(s, chip.volts(pin) > knee ? fam.input.leak : fam.input.g, knee);
      } else if (bias) net.setSlot(s, bias.g, gnd + bias.volts(vcc));
      else net.setSlot(s, 0, 0);
    }
  }

  /** Where each watched pin on a net switches, for predicting when a capacitor gets there. */
  private readonly thresholdsOf = (n: number, out: number[]): void => {
    const volts = this.net!.volts;
    for (const { chip, pin } of this.watched[n]) {
      const gnd = chip.model.passive ? 0 : volts[chip.nets[chip.model.gnd]];
      if (!Number.isFinite(gnd) || (chip.model.passive && !chip.model.thresholds)) continue;
      if (pin === chip.model.vcc) {
        out.push(gnd + supplyOf(chip.model).off);
        continue;
      }
      if (!chip.powered) continue;
      if (chip.model.thresholds) for (const v of chip.model.thresholds(pin, chip)) out.push(gnd + v);
      else {
        // Several of a family on one net switch at the same voltage: it's looked for once.
        const at = gnd + switchPoint(chip, pin, middleOf(chip));
        if (!out.includes(at)) out.push(at);
      }
      if (chip.model.crossings && chip.state) for (const v of chip.model.crossings(pin, chip.state)) out.push(gnd + v);
    }
  };

  /**
   * Remembers each problem to keep at its worst and puts back the ones not happening right now, so a
   * problem that comes and goes with a fast output stays listed instead of flickering. One that is over goes.
   */
  private keepListed(problems: Problem[]): void {
    const now = new Set<string>();
    for (let i = 0; i < problems.length; i++) {
      const p = problems[i];
      if (p.keep === undefined) continue;
      // Same part, same kind of problem. A measured one's kind is its message up to the reading.
      const key = `${p.partId ?? ''}|${p.keep > 0 ? p.message.split(':')[0] : p.message}`;
      const kept = this.kept.get(key);
      if (!kept || p.keep > kept.amount) this.kept.set(key, { problem: p, amount: p.keep, at: this.time });
      else {
        problems[i] = kept.problem;
        kept.at = this.time;
      }
      now.add(key);
    }
    for (const [key, kept] of this.kept) {
      if (now.has(key)) continue;
      if (this.time - kept.at > KEEP_FOR) this.kept.delete(key);
      else problems.push(kept.problem);
    }
  }

  /** Whether a chip with power, other than this one, has an output on a net, on now or not. */
  private canDrive(net: number, but: ChipRun): boolean {
    return this.chips.some(
      (chip) => chip !== but && chip.powered && chip.model.outputs.some((pin) => chip.nets[pin] === net),
    );
  }

  /** Finds chips without power, inputs left open and outputs that clash. Returns the nets of the clashes. */
  private diagnose(readings: Map<Id, ChipReading>, problems: Problem[]): Set<number> {
    const clashes = new Set<number>();
    const volts = this.net!.volts;
    const drivers = new Map<number, { chip: ChipRun; pin: number; value: number }[]>();
    for (const chip of this.chips) {
      const def = PARTS[chip.part.def];
      const reading = readings.get(chip.part.id);
      if (!reading) continue;
      if (def?.kind !== 'dip' && def?.kind !== 'nano' && def?.kind !== 'mega' && def?.kind !== 'lcd' && def?.kind !== 'module') continue;
      if (!chip.powered) {
        const { vcc: plus, gnd: minus } = chip.model;
        const [plusName, minusName] = [plus, minus].map((pin) => def.pinNames[pin - 1]);
        const across = volts[chip.nets[plus]] - volts[chip.nets[minus]];
        const backwards = across <= -NO_SUPPLY;
        const msg = backwards
          ? `Supply backwards: ${plusName} (pin ${plus}) is on − and ${minusName} (pin ${minus}) is on +.`
          : across >= NO_SUPPLY
            ? `Supply too low: ${across.toFixed(1)} V, needs ${supplyOf(chip.model).min} V.`
            : `No power. ${plusName} is pin ${plus}, ${minusName} is pin ${minus}.`;
        reading.problems.push(msg);
        // The wrong way round harms it, so that one stays listed.
        problems.push({ partId: chip.part.id, message: msg, ...(backwards ? { keep: -across } : {}) });
        continue;
      }
      if (def.kind === 'lcd' || def.kind === 'module') continue;
      if (def.kind === 'dip' && !chip.fam.input && chip.model.family !== 'NE555' && !chip.model.passive) {
        // One that another chip can drive is wired: a bus nobody is on just now, as between two clocks.
        const floating = chip.model.inputs.filter(
          (pin) =>
            chip.drives[pin] < 0 &&
            !Number.isFinite(volts[chip.nets[pin]]) &&
            !chip.model.spare?.includes(pin) &&
            !this.canDrive(chip.nets[pin], chip),
        );
        if (floating.length) {
          const msg = `Input${floating.length > 1 ? 's' : ''} not connected: pin${floating.length > 1 ? 's' : ''} ${floating.join(', ')}.`;
          reading.problems.push(msg);
          problems.push({ partId: chip.part.id, message: msg });
        }
      }
      for (const pin of chip.model.outputs) {
        const value = chip.drives[pin];
        if (value < 0) continue;
        const n = chip.nets[pin];
        const list = drivers.get(n);
        if (list) list.push({ chip, pin, value });
        else drivers.set(n, [{ chip, pin, value }]);
      }
    }
    const name = (d: { chip: ChipRun; pin: number }): string => `${d.chip.part.def} pin ${d.pin}`;
    for (const [n, list] of drivers) {
      const supply = this.fixed.get(n);
      if (supply !== undefined) {
        // An output wired straight to a rail fights the power supply whenever it disagrees.
        for (const d of list) {
          const plus = supply > d.chip.gnd;
          if ((plus ? 1 : 0) === d.value) continue;
          const msg = `${name(d)} drives ${d.value ? 'high' : 'low'}, wired to ${plus ? '+' : '−'}.`;
          readings.get(d.chip.part.id)!.problems.push(msg);
          problems.push({ partId: d.chip.part.id, message: msg, keep: 0 });
          clashes.add(n);
        }
        continue;
      }
      const high = list.find((d) => d.value === 1);
      const low = list.find((d) => d.value === 0);
      if (!high || !low) continue;
      const msg = `Outputs fighting: ${name(high)} high, ${name(low)} low.`;
      for (const d of [high, low]) readings.get(d.chip.part.id)!.problems.push(msg);
      problems.push({ partId: high.chip.part.id, message: msg, keep: 0 });
      clashes.add(n);
    }
    return clashes;
  }
}
