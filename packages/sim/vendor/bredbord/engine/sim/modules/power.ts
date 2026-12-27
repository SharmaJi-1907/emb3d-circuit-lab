// Three-legged power parts in a TO-220: a MOSFET that a logic level switches, and voltage regulators.
//
// Neither has a supply of its own: they're links between their pins, set again whenever a voltage on them moves. A
// curve is followed by its tangent where it's at, so the circuit round it settles in a few steps.

import type { ChipIO, ChipModel, ChipState } from '../chips';
import type { ModuleState } from './index';

// ---- MOSFETs: gate, drain, source ----

const [GATE, DRAIN, SOURCE] = [1, 2, 3];
interface MosfetSpec {
  /** Where it starts to conduct, volts from gate to source (source to gate in a P-channel one), and how steeply, A/V². */
  vth: number;
  k: number;
  /** The most it holds off from drain to source, volts; past that it conducts all the same. */
  most: number;
  /** P-channel: every voltage and current in it is the other way round. */
  p?: true;
}
/** Its slope once it's holding the current rather than the voltage, as a share of that current for each volt. */
const LAMBDA = 0.01;
const LEAK = 1e-9;
/** Volts past `vth` from gate to source, and shares of that from drain to source, to look at it again at. */
const GATES = [0, 0.05, 0.1, 0.2, 0.3, 0.5, 0.8, 1.3, 2.3];
const DRAINS = [1, 0.5, 0.25, 0.1, 0.03, 0.01];
/** The heat a TO-220 gets rid of with nothing bolted to it, watts. */
const BARE_WATTS = 2.5;

class Mosfet implements ModuleState {
  /** Gate to source, volts: with nothing on the gate it stays as it was, since nothing drains it. */
  vgs = 0;
  volts = 0;
  amps = 0;
  /**
   * How much of a change from drain to source is there from gate to source too, 0 to 1: none with its source on
   * ground, all of it with its drain on + and a load under its source. Its tangent has to have that in it.
   */
  follows = 0;
  at = NaN;
  /** The most there has been across it that it couldn't hold off, volts. */
  struck = 0;
  constructor(readonly vth: number) {}

  says(): string {
    if (this.vgs <= this.vth) return 'Off';
    return this.volts < 0.3 ? 'On' : 'Partly on';
  }
  trouble(): { message: string; keep: number; heat?: true } | null {
    if (this.struck)
      return {
        message: `Voltage spike: ${this.struck.toFixed(0)} V, more than it stands. Put a diode across the coil.`,
        keep: this.struck,
      };
    const watts = Math.abs(this.volts * this.amps);
    if (watts <= BARE_WATTS) return null;
    const message = `Too hot: ${watts.toFixed(1)} W, limit ${BARE_WATTS} W without a heatsink.`;
    return { message, keep: watts, heat: true };
  }
}

const mosfet = ({ vth, k, most, p }: MosfetSpec, way = p ? -1 : 1): ChipModel => ({
  family: 'HC',
  vcc: 0,
  gnd: 0,
  passive: true,
  inputs: [GATE, DRAIN, SOURCE],
  outputs: [],
  joins: [[DRAIN, SOURCE]],
  // The diode every power MOSFET has in it, from source to drain; from drain to source in a P-channel one.
  diodes: [
    { anode: p ? DRAIN : SOURCE, cathode: p ? SOURCE : DRAIN, vf: 0.7, ohms: 0.02 },
    { anode: p ? SOURCE : DRAIN, cathode: p ? DRAIN : SOURCE, vf: most, ohms: 0.05 },
  ],
  // One of its pins moving slowly, by a capacitor, is looked at again at each of these.
  thresholds: (pin, io) => {
    const [g, s] = [io.volts(GATE), io.volts(SOURCE)];
    if (!Number.isFinite(s) || (pin !== GATE && !Number.isFinite(g))) return [];
    if (pin === DRAIN)
      return [s + way * 0.95 * most].concat(
        way * (g - s) > vth ? DRAINS.map((share) => s + share * (g - s - way * vth)) : [],
      );
    return GATES.map((v) => way * (vth + v)).map((v) => (pin === GATE ? s + v : g - v));
  },
  init: () => ({ module: new Mosfet(vth) }),
  eval(io, s) {
    const m = s.module as Mosfet;
    const [g, d, src] = [GATE, DRAIN, SOURCE].map((pin) => io.volts(pin));
    const [on, across] = [way * (g - src), way * (d - src)];
    const [vgs, volts] = [Number.isFinite(on) ? on : m.vgs, Number.isFinite(across) ? across : 0];
    // Looked at again in the same moment, what has moved is what it did itself.
    if (io.now === m.at && Math.abs(volts - m.volts) > 1e-6)
      m.follows = Math.max(0, Math.min(1, (vgs - m.vgs) / (volts - m.volts)));
    [m.vgs, m.volts, m.at] = [vgs, volts, io.now];
    if (volts > 0.95 * most) m.struck = Math.max(m.struck, volts);
    m.amps = way * io.amps!(0);
    const over = m.vgs - vth;
    if (over <= 0) return io.join!(0, LEAK);
    const v = Math.max(0, m.volts);
    // Under `over` volts it's a resistance that rises with the current; past that the current hardly grows.
    const holding = (k / 2) * over * over;
    const amps = v < over ? k * (over * v - (v * v) / 2) : holding * (1 + LAMBDA * (v - over));
    const slope =
      (v < over ? Math.max(k * (over - v), LAMBDA * holding) : LAMBDA * holding) + m.follows * k * Math.min(v, over);
    io.join!(0, slope, way * (v - amps / slope));
  },
});
/** The IRLZ44N: 25 mΩ at 5 V, as its datasheet has it. */
export const MOSFET_MODEL = mosfet({ vth: 1.7, k: 12, most: 55 });
/** The 2N7000: a threshold of 2.1 V and 1.2 Ω at 10 V, typical in onsemi's datasheet (NDS7002A/D). */
export const M2N7000_MODEL = mosfet({ vth: 2.1, k: 0.105, most: 60 });
/** The IRF520: a threshold of 2 to 4 V, and 0.27 Ω at 10 V and 5.5 A, as Vishay's datasheet (91017) has it. */
export const IRF520_MODEL = mosfet({ vth: 3, k: 0.592, most: 100 });
/** The IRF9540: a threshold of 2 to 4 V, and 0.2 Ω at 10 V, as Vishay's datasheet (91078, rev. C) has it. */
export const IRF9540_MODEL = mosfet({ vth: 3, k: 0.714, most: 100, p: true });

// ---- the regulators ----

interface Pins {
  in: number;
  gnd: number;
  out: number;
}
/** Its links, as `joins` has them: what passes through it, what holds its output, and what it takes at its input. */
const [PASS, OUT, DRAW] = [0, 1, 2];
/**
 * The current it needs for itself, amps, whatever its input: 4.2 mA for a 7805 (TI µA7805, SLVS056P, "bias current",
 * typical). The same is taken for the others. Anu: this was a resistance of 2 kΩ, which made it 15 mA at 30 V.
 */
const IDLE_AMPS = 0.0042;
const OUT_G = 50;
/** An output this close to where it's going counts as there, volts: a milliamp's worth. */
const SETTLED = 1e-3 / OUT_G;
/** Its output this far under its GND is no longer a short circuit but a supply the wrong way round, volts. */
const BACKWARDS = 0.5;
/** Under this many volts, with more than so many amps or none that last, its output is shorted. */
const [SHORTED, MUCH] = [0.1, 0.2];
/** The soonest and the longest till it looks again at a current that changes little by little, seconds. */
const [SOONEST, LONGEST] = [1e-4, 5e-3];
/** A change of less than this share of all it can give is hardly one. */
const HARDLY = 0.01;
/** As near as it gets to its input, less what it loses, volts: the last of it would take for ever. */
const NEARLY = 0.1;
/**
 * It starts this often in one moment at most. With its output pulled under its GND, or that of a switching one shorted,
 * and an input that can't give enough, it would start and stop for ever: then it rests for `LONGEST` and tries again.
 */
const TRIES = 4;
/** How much of what a switching one takes in it gives out. */
const SWITCHER = 0.85;

export class Regulator implements ModuleState {
  vin = 0;
  vout = 0;
  amps = 0;
  state: 'off' | 'even' | 'low' | 'full' = 'off';
  /** Something else holds its output up, higher than it would. */
  held = false;
  /** What it gave when it last looked, and when that was; and how long it leaves it, while that hardly changes. */
  gave = 0;
  at = -Infinity;
  every = SOONEST;
  /** When its input last fell to nothing under it, and how often in that moment. */
  fell = -Infinity;
  falls = 0;
  rests = false;
  constructor(readonly volts: number) {}

  says(): string {
    if (this.state === 'off') return 'No input';
    if (this.state === 'low') return `Input too low: giving ${this.vout.toFixed(1)} V`;
    return `Giving ${this.vout.toFixed(1)} V, ${(this.amps * 1000).toFixed(0)} mA`;
  }
  trouble(): { message: string; keep: number; heat?: true } | null {
    if (this.vout < -BACKWARDS) return { message: `Backwards: its output is ${(-this.vout).toFixed(1)} V under its GND.`, keep: -this.vout };
    if (this.vout < SHORTED && (this.rests || this.amps > MUCH)) return { message: 'Shorted: its output is joined to its GND.', keep: this.amps };
    const watts = (this.vin - this.vout) * this.amps;
    if (watts <= BARE_WATTS) return null;
    const message = `Too hot: ${watts.toFixed(1)} W, limit ${BARE_WATTS} W without a heatsink.`;
    return { message, keep: watts, heat: true };
  }
}

/**
 * A regulator for `volts` that needs its input `drop` volts over that, and gives at most `limit` amps. With `boosts`
 * it's a switching one, which works from that many volts up and takes less current the more volts it's given.
 */
export function regulator(pins: Pins, volts: number, drop: number, limit: number, boosts?: number): ChipModel {
  const TINY = 1e-6;
  /** What it loses at the least, before what it loses by its current. */
  const least = Math.max(0, drop - 0.3);
  /** The input it stops at, and the one that's enough for all of its voltage. */
  const stops = boosts ?? 1.5;
  const enough = boosts ?? volts + least;
  return {
    family: 'HC',
    vcc: 0,
    gnd: 0,
    passive: true,
    inputs: [pins.in, pins.gnd, pins.out],
    outputs: [],
    joins: [
      [pins.in, pins.out],
      [pins.out, pins.gnd],
      [pins.in, pins.gnd],
    ],
    oneWay: [PASS],
    clocked: true,
    // With capacitors about, its output and its input get to where it does something else by and by.
    thresholds: (pin, io) => {
      const [vin, gnd, vout] = [pins.in, pins.gnd, pins.out].map((p) => io.volts(p));
      if (pin === pins.in) return [gnd + stops, gnd + enough, vout + least].filter(Number.isFinite);
      return pin === pins.out ? [gnd + volts, vin - least].filter(Number.isFinite) : [];
    },
    init: () => ({ module: new Regulator(volts) }),
    eval(io: ChipIO, s: ChipState) {
      const r = s.module as Regulator;
      const gnd = io.volts(pins.gnd);
      const vin = (r.vin = io.volts(pins.in) - gnd || 0);
      const vout = (r.vout = io.volts(pins.out) - gnd || 0);
      const given = r.state === 'even' ? -io.amps!(OUT) : io.amps!(PASS);
      r.amps = Math.max(0, given);
      const was = r.state;
      const giving = was === 'even' || was === 'full';
      // An input that can't give so much falls to nothing under it: then it's to make do with less.
      const rests = r.falls >= TRIES && io.now < r.fell + LONGEST;
      // One that gives makes do with less, also with its output shorted.
      const gives = giving || (was === 'low' && vin > 0 && given > IDLE_AMPS);
      r.rests = rests;
      if (rests) r.state = 'off';
      else if (!(vin > stops)) r.state = gives && boosts === undefined ? 'low' : 'off';
      // Shorted, or near it: it gives what it can and no more, until its output is up to all it can have.
      else if (was === 'full' ? vout < (vin >= enough ? volts : vin - least - NEARLY) : given > limit) r.state = 'full';
      else r.state = vin >= enough && (was !== 'low' || vout >= volts) ? 'even' : 'low';
      const { state } = r;
      if (state === 'off' && was !== 'off') {
        r.falls = io.now === r.fell ? r.falls + 1 : 1;
        r.fell = io.now;
      }
      // Something else holding its output up: nothing flows back through it.
      r.held = state === 'even' && was === 'even' && (r.held ? vout > volts + 1e-6 : given < -1e-6);
      // Currents that hold still, and yet get less if the input falls: what feeds it may be at a limit of its own.
      if (state === 'low') io.join!(PASS, 2, least);
      else if (state === 'full') io.join!(PASS, limit / Math.max(NEARLY, vin - vout - least), least);
      else io.join!(PASS, 0);
      // Short of input it still draws a little from its output, which with nothing on it would be nowhere otherwise.
      if (state === 'low') io.join!(OUT, TINY, 0);
      else io.join!(OUT, state === 'even' ? (r.held ? TINY : OUT_G) : 0, volts);
      // What it gives out comes in at its input.
      const taken = boosts ? (r.amps * volts) / (vin * SWITCHER) : r.amps;
      const from = boosts ? 0 : least;
      const draws = state === 'even' ? taken / (vin - from) : 0;
      // Below the input it stops at, it takes less and less.
      const idle = IDLE_AMPS / Math.max(vin, stops);
      io.join!(DRAW, idle + draws, (draws * from) / (idle + draws));
      // While a capacitor on its output fills, it takes less and less.
      const moves = io.rate?.(pins.out) ?? 0;
      const far = Math.abs(io.steady(pins.out) - io.volts(pins.out)) > SETTLED;
      const next = Math.max(SOONEST, Math.min(LONGEST, (state === 'full' ? 0.1 : 0.3) / moves));
      if (io.now > r.at) {
        // An amplifier's current is never still, and never much. Anything sudden is seen as it happens.
        const calm = state === 'even' && was === 'even' && Math.abs(r.amps - r.gave) < HARDLY * limit;
        r.every = calm ? Math.min(LONGEST, 2 * r.every) : SOONEST;
        [r.gave, r.at] = [r.amps, io.now];
      }
      s.wake = (state === 'even' || state === 'full') && (moves || far) ? io.now + Math.max(next, r.every) : Infinity;
      // Nothing round it moves with its output straight on a supply: then nobody else has it look at what it gives.
      if (state !== was) s.wake = io.now + SOONEST;
      if (rests) s.wake = r.fell + LONGEST;
    },
  };
}

export const L7805_MODEL = regulator({ in: 1, gnd: 2, out: 3 }, 5, 2, 1.5);
export const LD1117V33_MODEL = regulator({ in: 3, gnd: 1, out: 2 }, 3.3, 1.1, 0.8);
/** The switching regulator on a Pico: from 1.8 V up, 800 mA. */
export const RT6150_MODEL = regulator({ in: 1, gnd: 2, out: 3 }, 3.3, 0, 0.8, 1.8);
