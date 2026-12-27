// What is wrong with the circuit, in plain words. One entry for each kind of trouble, naming all the parts that have it.
import type { NetPart, PartId, Warning, WarningLevel } from '@anu/contract';
import { defOf } from '@anu/parts';
import type { Problem, SimResult } from '../vendor/bredbord/index.js';
import type { Bench } from './bench.ts';
import { onUsb } from './boards/devices.ts';
import { standsOf } from './boards/wiring.ts';
import { deviceOf, numberOf, type BoardFacts } from './devices.ts';
import { carries, cuts, enough, needsCurrent, signalsOf, watchedInputs, type Carries } from './roles.ts';

const KINDS = {
  'short-circuit': ['danger', 'The plus and minus of a supply are joined with almost nothing between them. Remove the wire or part that joins them.'],
  'led-no-resistor': ['danger', 'An LED gets too much current and would burn out. Put a resistor in series with it, or a bigger one: about 100 Ω for each volt of the supply.'],
  'voltage-spike': ['danger', 'A coil makes a big voltage spike when its current is cut off, which kills transistors. Put a diode across it with its cathode (K) on plus, or join the COM pin of a ULN2003A to that plus.'],
  'too-hot': ['danger', 'A part gets hotter than it can take. Use a lower voltage or a bigger resistance, so that less current goes through it.'],
  'too-much-volts': ['danger', 'A part gets more voltage than it can take. Use a lower supply voltage for it.'],
  'capacitor-backwards': ['danger', 'A polarised capacitor is the wrong way round and could burst. Turn it so that its + pin is on the higher voltage.'],
  'supply-backwards': ['danger', 'The supply of a part is the wrong way round. Swap its plus and minus connections.'],
  'outputs-clash': ['danger', 'An output is joined to something that pulls it the other way. Take one of the two off that wire.'],
  'output-overload': ['danger', 'A chip output has to give more current than it can. Put a bigger resistor in its way, or drive the load with a transistor.'],
  'base-no-resistor': ['danger', 'Too much current goes into the base of a transistor. Put a resistor in series with the base, for example 1 kΩ.'],
  'transistor-overload': ['danger', 'A transistor carries more current than it can. Use a bigger transistor or a load that needs less current.'],
  'input-over-supply': ['danger', 'An input of a chip or a board gets a voltage above its supply or below its ground, which damages it. Keep the signal between the two, for example with two resistors as a voltage divider.'],
  'pin-over-3v3': ['danger', 'A pin of a 3.3 V board gets more than 3.6 V, for example from a 5 V part. That damages its chip. Use two resistors as a voltage divider, or a level shifter.'],
  'relay-overload': ['danger', 'A relay switches more current than its contacts can take, so they would burn or stick. Use a load that needs less current, or a bigger relay.'],
  'no-ground': ['warn', 'This circuit has no ground, so voltages are measured from the minus of its first supply. Add a Ground and join it to that minus.'],
  'no-common-ground': ['warn', 'A signal goes between parts that have separate supplies, and their grounds are not joined. On a real table the signal then means nothing. Join the two grounds with a wire.'],
  'supply-limit': ['warn', 'A supply gives all the current it can, so its voltage drops. Look for a part or a second supply that is the wrong way round, and only then raise the current limit.'],
  'regulator-backwards': ['warn', 'A voltage regulator has more voltage on its GND or OUT pin than on its IN pin, so it cannot work. IN goes to the supply, GND to ground and OUT to the circuit.'],
  'led-backwards': ['warn', 'An LED is the wrong way round, so it stays dark. Turn it so that its anode (A) is on the plus side.'],
  'output-limit': ['warn', 'A chip output gives all the current it can, so its voltage is not what it should be. Use a load that needs less current.'],
  'output-heavy': ['warn', 'An output of a 74LS chip takes more current than it is made for, so its low may be too high for the next chip. Use a bigger resistor, or drive the load with a transistor.'],
  'pin-current': ['warn', 'A pin of the board carries more current than it is made for: 20 mA on an Arduino, 12 mA on a Pico. Use a bigger resistor, or drive the load with a transistor.'],
  'board-3v3': ['warn', 'The 3.3 V pin of the board gives more current than it is made for (50 mA on an Arduino, 300 mA on a Pico), and a real board could be damaged. Take less current from it, or use a separate 3.3 V supply.'],
  'board-restarted': ['warn', 'The voltage of a board fell so low that its program started again. Motors and servos take a lot of current when they start: give them a supply of their own, and join the two grounds.'],
  'low-supply': ['warn', 'A part gets too little voltage to work well. Raise its supply voltage.'],
  'input-open': ['warn', 'A chip has an input that is joined to nothing, so nobody can say what it does. Join it to plus, to ground or to a signal, and join the inputs of gates that you do not use to ground.'],
  'pull-up-missing': ['warn', 'Nothing holds the data wire of a DS18B20 up, so it cannot answer. Put a resistor of 4.7 kΩ from its DQ pin to the supply.'],
  'lcd-contrast': ['warn', 'The letters of an LCD are too pale to read. Turn the potentiometer at its V0 pin until V0 has 0.5 to 1 V, or turn its contrast screw.'],
  'stepper-too-fast': ['warn', 'A stepper motor misses steps, because the program is too fast for it. Let it wait 2 ms or longer between two steps, and start slowly.'],
  'stepper-order': ['warn', 'The coils of a stepper motor come on in the wrong order, so it shakes and does not turn. With the Stepper library, give its pins in the order IN1, IN3, IN2, IN4.'],
  'input-range': ['warn', 'The input voltages of an op-amp are outside the range it works in. Move them further from its supply voltages.'],
  'feedback-on-plus': ['warn', 'The output of an op-amp is joined to its + input, so it runs to one end and stays there. The wire from the output belongs on the − input: swap the two inputs.'],
  'gate-open': ['warn', 'The gate of a MOSFET is joined to nothing that holds its voltage, so it stays on or off by chance. Put a resistor of about 10 kΩ from the gate to ground (to plus for a P-channel type).'],
  'meter-in-series': ['warn', 'A voltmeter is in the way of the current, and it lets almost none through. Put it across the part you want to measure: one probe on each side of it.'],
  'not-settling': ['warn', 'This circuit switches too fast or never comes to rest, so the voltages shown may be wrong. Add a capacitor or a resistor where it goes round in a loop.'],
  'too-slow': ['warn', 'This circuit is too much work to run at full speed, so time goes slower than it should. Lower its frequencies, remove some parts, or let the program wait with delay().'],
  'no-power': ['info', 'A chip or a module has no power. Join its supply pin to plus and its ground pin to ground.'],
  'not-connected': ['info', 'A part has a pin that is joined to nothing. Connect it with a wire, or remove the part if you do not need it.'],
} as const satisfies Record<string, readonly [WarningLevel, string]>;

export type Code = keyof typeof KINDS;
const CODES = Object.keys(KINDS) as Code[];

/** What the engine calls it. */
const FROM_ENGINE: readonly (readonly [RegExp, Code])[] = [
  [/^Too much voltage: .* on .*limit 3\.3 V/, 'pin-over-3v3'],
  [/^Too much current through its contacts/, 'relay-overload'],
  [/^Too (hot|much power)/, 'too-hot'],
  [/^Shorted/, 'short-circuit'],
  [/^Supply low/, 'low-supply'],
  [/^GND \(pin 8\) isn’t connected/, 'no-power'],
  [/^Nothing holds DQ up/, 'pull-up-missing'],
  [/^Contrast too low/, 'lcd-contrast'],
  [/^Missing steps/, 'stepper-too-fast'],
  [/^Its coils come on in the wrong order/, 'stepper-order'],
  [/^(Supply too high|Too much voltage)/, 'too-much-volts'],
  [/^(Supply backwards|Backwards)/, 'supply-backwards'],
  [/^Supply too low/, 'low-supply'],
  [/^No power/, 'no-power'],
  [/^Outputs fighting| drives (high|low), wired to /, 'outputs-clash'],
  [/^Too much output current/, 'output-overload'],
  [/^At its limit/, 'output-limit'],
  [/^Too much base current/, 'base-no-resistor'],
  [/^Too much collector current/, 'transistor-overload'],
  [/^Inputs? not connected/, 'input-open'],
  [/^Inputs too (high|low)/, 'input-range'],
  [/^(Switching too fast|Doesn’t settle)/, 'not-settling'],
];

/** The heat each part can take for long in a room at 25 °C, watts: from its datasheet, or the usual size of its kind. */
const WATTS: Readonly<Record<string, number>> = {
  resistor: 0.25,
  // Bourns PTV09.
  potentiometer: 0.05,
  '1n4148': 0.5,
  '1n4007': 1.1,
  'zener-3v3': 1.3,
  'zener-5v1': 1.3,
  'zener-12v': 1.3,
  '2n3904': 0.625,
  '2n3906': 0.625,
  '2n2222': 0.625,
  '2n7000': 0.4,
  'resistor-network': 1.13,
  // TO-220 without a heatsink.
  irf520: 2,
  irlz44n: 2.4,
  speaker: 0.5,
  irf9540: 2.4,
  '7805': 2,
};
/** The most a common 5 mm LED can take for long, amps. */
const LED_AMPS = 0.03;
/** Parts with more than one LED in them, each of which needs its resistor, and what each LED can take for long, amps. */
const LED_GROUPS: Readonly<Record<string, number>> = { 'led-rgb': 0.02, 'seven-segment': LED_AMPS, bargraph: LED_AMPS };
/** A little over what a part is made for is no danger yet. For an absolute maximum there is no margin. */
const MADE_FOR_MARGIN = 1.1;
/** Drain to source, volts: just under where each MOSFET breaks down. */
const DRAIN_VOLTS: Readonly<Record<string, number>> = { irlz44n: 53, irf9540: 97, '2n7000': 58, irf520: 97 };
/** The most and the least volts from one pin to another (counted from 0) that a part is made for, from its datasheet. */
const LIMITS: Readonly<Record<string, readonly { from: number; to: number; most?: number; least?: number; either?: true }[]>> = {
  irlz44n: [{ from: 0, to: 2, most: 16, either: true }],
  irf9540: [{ from: 0, to: 2, most: 20, either: true }],
  '2n7000': [{ from: 0, to: 2, most: 20, either: true }],
  irf520: [{ from: 0, to: 2, most: 20, either: true }],
  // Collector to emitter, and the base the wrong way: there it breaks down like a zener diode.
  '2n3904': [{ from: 1, to: 2, most: 40 }, { from: 2, to: 0, most: 6 }],
  '2n2222': [{ from: 1, to: 2, most: 40 }, { from: 2, to: 0, most: 6 }],
  '2n3906': [{ from: 2, to: 1, most: 40 }, { from: 0, to: 2, most: 5 }],
  // Below 7 V it can no longer hold 5 V. Below 1 V it is simply off.
  '7805': [{ from: 0, to: 1, most: 35, least: 7 }],
  ld1117v33: [{ from: 0, to: 1, most: 15 }],
  '1n4148': [{ from: 1, to: 0, most: 75 }],
  '1n4007': [{ from: 1, to: 0, most: 1000 }],
  '1n5819': [{ from: 1, to: 0, most: 40 }],
  lm741: [{ from: 6, to: 3, most: 36 }],
  l293d: [7, 15].map((from) => ({ from, to: 3, most: 36 })),
  // Its seven inputs, and its seven outputs.
  uln2003a: [...[0, 1, 2, 3, 4, 5, 6].map((from) => ({ from, to: 7, most: 30 })), ...[9, 10, 11, 12, 13, 14, 15].map((from) => ({ from, to: 7, most: 50 }))],
  '555': [{ from: 7, to: 0, most: 16 }],
};
/** A pin of an ATmega328P may be this far outside its supply, volts (datasheet, absolute maximum ratings). */
const BOARD_PIN_OVER = 0.5;
/** The pins of a relay module, counted from 0, and how far S may be above +, volts: a supply on USB is easily some tenths lower than a pin. */
const RELAY_MODULE = { signal: 0, plus: 1, minus: 2, over: 1 };
/** Comparators are not among them: with one, a resistor from its output to its + input is right. */
const DUAL_AMPS = ['lm358', 'mcp6002', 'tl072'];
/** Their two halves: output, − input and + input, counted from 0. */
const AMPS = [
  { out: 0, minus: 1, plus: 2 },
  { out: 6, minus: 5, plus: 4 },
];
/** Below this a part is off, and not short of voltage. */
const OFF_VOLTS = 1;
/** A coil's voltage is a spike above this, and above this many times all supplies together. */
const [SPIKE_VOLTS, SPIKE_TIMES] = [60, 4];
/** When to look for one after something has switched, seconds. */
const [FIRST_LOOK, LAST_LOOK] = [10e-9, 1e-3];

/** Heat and light are averaged over about this long, seconds of circuit time. */
const AVERAGE = 0.3;
/** How long something has to go on before it counts, seconds of circuit time. The rest count at once. */
const DELAY: Partial<Record<Code, number>> = { 'input-over-supply': 0.02, 'input-range': 0.02, 'regulator-backwards': 0.2, 'gate-open': 0.02, 'pin-current': 0.02, 'board-3v3': 0.02, 'too-much-volts': 0.02, 'low-supply': 0.1, 'too-hot': 0.2, 'supply-limit': 0.05, 'short-circuit': 0.02, 'led-backwards': 0.2, 'capacitor-backwards': 0.1, 'transistor-overload': 0.02, 'output-overload': 0.02 };
/** A warning stays this long after its cause has gone, milliseconds, so that a blinking circuit doesn't make it flicker. */
const HOLD_MS = 2500;
/** The same after the user has changed the circuit. */
const HOLD_AFTER_EDIT_MS = 400;

function loose(parts: readonly NetPart[]): PartId[] {
  const pins = new Map<number, number>();
  for (const p of parts) for (const n of p.nets) pins.set(n, (pins.get(n) ?? 0) + 1);
  return parts
    .filter((p) => {
      const open = p.nets.flatMap((n, pin) => (pins.get(n) === 1 ? [pin] : []));
      return !enough(p.type, open);
    })
    .map((p) => p.id);
}

/** Voltmeters with a part that gets its current only through them. */
function inSeries(parts: readonly NetPart[]): PartId[] {
  const pins = new Map<number, NetPart[]>();
  for (const p of parts) for (const n of p.nets) pins.set(n, [...(pins.get(n) ?? []), p]);
  return parts
    .filter((meter) => {
      if (meter.type !== 'voltmeter') return false;
      return meter.nets.some((net, pin) => {
        const here = pins.get(net)!;
        const other = here.find((p) => p !== meter);
        // Across a part, its other pin is on the meter's other probe.
        return here.length === 2 && other !== undefined && needsCurrent(other.type) && !other.nets.includes(meter.nets[1 - pin]!);
      });
    })
    .map((p) => p.id);
}

/** Op-amps with the output of a half straight on its + input and not on its − input. */
const onPlus = (parts: readonly NetPart[]): PartId[] => parts.filter((p) => DUAL_AMPS.includes(p.type) && AMPS.some(({ out, minus, plus }) => p.nets[out] === p.nets[plus] && p.nets[out] !== p.nets[minus])).map((p) => p.id);

/** Parts with a coil that a transistor may switch, and the places of the two ends of the coil. */
const COILS: Readonly<Record<string, readonly [number, number]>> = { relay: [0, 1], 'motor-dc': [0, 1] };
/** The outputs of a ULN2003A and the pin its diodes go to, counted from 0. */
const ULN = { outputs: [9, 10, 11, 12, 13, 14, 15], com: 8 };
/** Transistors with such a coil at their collector or drain and no diode across it, and those coils. The engine's motors and relays make no spike. */
function undamped(parts: readonly NetPart[]): PartId[] {
  const across = new Set(parts.filter((p) => defOf(p.type)?.category === 'diode').map((p) => [...p.nets].sort((a, b) => a - b).join()));
  const open = (net: number): boolean => parts.reduce((pins, p) => pins + p.nets.filter((n) => n === net).length, 0) === 1;
  const switched = parts.flatMap((p) => {
    if (defOf(p.type)?.category === 'transistor') return [{ id: p.id, nets: [p.nets[1]!] }];
    return p.type === 'uln2003a' && open(p.nets[ULN.com]!) ? [{ id: p.id, nets: ULN.outputs.map((pin) => p.nets[pin]!) }] : [];
  });
  return parts.flatMap((p) => {
    const ends = COILS[p.type]?.map((pin) => p.nets[pin]!);
    if (!ends || ends[0] === ends[1] || across.has([...ends].sort((a, b) => a - b).join())) return [];
    const by = switched.filter((q) => q.nets.some((net) => ends.includes(net)));
    return by.length ? [p.id, ...by.map((q) => q.id)] : [];
  });
}

const SUPPLIES = new Set(['battery', 'generator']);

/** Parts with a signal between them and no way back for its current: their grounds, each with a supply, are not joined. */
function apart(parts: readonly NetPart[]): PartId[] {
  const above = new Map<number, number>();
  const top = (net: number): number => {
    let n = net;
    while (above.has(n)) n = above.get(n)!;
    return n;
  };
  const join = (a: number, b: number): void => {
    const [x, y] = [top(a), top(b)];
    if (x !== y) above.set(x, y);
  };
  /** Boards on USB hang on the same computer, whose sockets share their ground. */
  let computer: number | undefined;
  const ends: { id: PartId; ground: number; signals: number[] }[] = [];
  const supplied: number[] = [];
  /** All ground symbols are one. */
  let earth: number | undefined;
  for (const part of parts) {
    if (part.type === 'ground') join((earth ??= part.nets[0]!), part.nets[0]!);
    const board = deviceOf(part.type)?.board;
    const known = board ? { signals: board.io, ground: board.ground } : signalsOf(part.type);
    const signals = new Set(known?.signals);
    // A voltmeter lets nothing through that could count as a way back.
    const [first, ...rest] = part.type === 'voltmeter' ? [] : part.nets.filter((_, pin) => !signals.has(pin));
    if (first !== undefined) for (const net of rest) join(first, net);
    if (SUPPLIES.has(part.type)) supplied.push(part.nets[0]!);
    if (!known) continue;
    const ground = part.nets[known.ground]!;
    ends.push({ id: part.id, ground, signals: known.signals.flatMap((pin) => part.nets[pin] ?? []) });
    if (!board || !onUsb(part)) continue;
    supplied.push(ground);
    if (computer === undefined) computer = ground;
    else join(computer, ground);
  }
  const live = new Set(supplied.map(top));
  const found = new Set<PartId>();
  /** On each piece of signal wire: the parts there and the ground of each. A supply on it is a ground of its own. */
  const wires = new Map<number, { id: PartId; ground: number }[]>();
  for (const { id, ground, signals } of ends)
    for (const net of new Set(signals.map(top))) {
      const at = top(ground);
      if (net === at || !live.has(at)) continue;
      if (live.has(net)) found.add(id);
      wires.set(net, [...(wires.get(net) ?? []), { id, ground: at }]);
    }
  for (const here of wires.values()) if (new Set(here.map((e) => e.ground)).size > 1) for (const { id } of here) found.add(id);
  return [...found];
}

interface Watched {
  readonly part: NetPart;
  /** Where its pins begin in `Bench.amps`. */
  readonly at: number;
  /** Averages. */
  watts: number;
  forward: number;
  across: number;
}

/** Pins with a limit to their current, their places in `Bench.amps`, and what each carries on average, amps. */
interface Carrying {
  readonly part: NetPart;
  readonly limit: Carries;
  readonly places: readonly number[];
  readonly amps: number[];
}

/** A board, the places of the pins its program works in `Bench.amps`, and the most that one of them carried since the last frame, amps. */
interface Board {
  readonly id: PartId;
  readonly pins: readonly number[];
  most: number;
  /** Its 3.3 V pin in `Bench.amps`, and the most that came out of it. */
  readonly v3: number;
  mostV3: number;
  /** The nets of those pins, of its 5 V and of its ground. */
  readonly nets: readonly number[];
  readonly supply: number;
  readonly ground: number;
  readonly facts: BoardFacts;
}

interface Trouble {
  readonly code: Code;
  readonly part: PartId;
  /** Circuit time at which it began. */
  readonly since: number;
  seen: number;
  shown: boolean;
}

export class Warnings {
  private bench: Bench | null = null;
  private watched: Watched[] = [];
  /** The parts whose voltages have limits, boards without a program among them, or that are more than one LED. */
  private checked: NetPart[] = [];
  private boards: Board[] = [];
  private carrying: Carrying[] = [];
  private fixed: { code: Code; parts: PartId[] }[] = [];
  private spikes: Set<PartId> = new Set();
  /** LEDs with another diode across them the other way round: one of the two is always dark. */
  private paired: Set<PartId> = new Set();
  private last = NaN;
  /** When the user last changed the circuit, milliseconds. */
  private edited = -Infinity;
  private readonly troubles = new Map<string, Trouble>();

  /** The circuit has changed. `now` is `performance.now()`. */
  load(bench: Bench, now: number): void {
    const before = new Map(this.watched.map((w) => [w.part.id, w]));
    const carried = new Map(this.carrying.map((c) => [`${c.part.id} ${c.part.type} ${c.limit.code}`, c.amps]));
    this.bench = bench;
    this.watched = [];
    this.carrying = [];
    this.boards = [];
    this.checked = bench.netlist.parts.filter(({ type }) => type in LED_GROUPS || type in LIMITS || type === 'relay-module' || watchedInputs(type) || standsOf(type));
    let at = 0;
    for (const part of bench.netlist.parts) {
      const board = deviceOf(part.type)?.board;
      if (board) {
        const io = board.io.filter((pin) => pin < part.nets.length);
        this.boards.push({ id: part.id, pins: io.map((pin) => at + pin), most: 0, v3: at + board.v3, mostV3: 0, nets: io.map((pin) => part.nets[pin]!), supply: part.nets[board.supply]!, ground: part.nets[board.ground]!, facts: board });
      }
      if (part.type in WATTS || part.type === 'led' || part.type === 'capacitor-polarised') {
        const old = before.get(part.id);
        const same = old?.part.type === part.type ? old : undefined;
        this.watched.push({ part, at, watts: same?.watts ?? 0, forward: same?.forward ?? 0, across: same?.across ?? 0 });
      }
      for (const limit of carries(part.type)) this.carrying.push({ part, limit, places: limit.pins.map((pin) => at + pin), amps: carried.get(`${part.id} ${part.type} ${limit.code}`) ?? limit.pins.map(() => 0) });
      at += part.nets.length;
    }
    this.fixed = [
      { code: 'no-ground' as const, parts: [...bench.plan.ungrounded] },
      { code: 'no-common-ground' as const, parts: apart(bench.netlist.parts) },
      { code: 'not-connected' as const, parts: loose(bench.netlist.parts) },
      { code: 'meter-in-series' as const, parts: inSeries(bench.netlist.parts) },
      { code: 'feedback-on-plus' as const, parts: onPlus(bench.netlist.parts) },
      { code: 'voltage-spike' as const, parts: undamped(bench.netlist.parts) },
    ].filter(({ parts }) => parts.length);
    const here = new Set(bench.netlist.parts.map((p) => p.id));
    for (const [key, t] of this.troubles) if (t.part && !here.has(t.part)) this.troubles.delete(key);
    this.edited = now;
    const diodes = bench.netlist.parts.filter((p) => p.type === 'led' || p.type === '1n4148' || p.type === '1n4007');
    const ways = new Set(diodes.map((p) => p.nets.join()));
    this.paired = new Set(diodes.filter((p) => ways.has([...p.nets].reverse().join())).map((p) => p.id));
    this.spikes.clear();
    bench.onQuiet = this.spikeWatch(bench);
  }

  clear(): void {
    this.troubles.clear();
    this.watched = [];
    this.carrying = [];
    this.last = NaN;
  }

  /** Looks for spikes right after something has switched: they are over long before the next frame. */
  private spikeWatch(bench: Bench): ((from: number, to: number) => void) | null {
    const { parts } = bench.netlist;
    const coils = parts.filter((p) => p.type === 'inductor');
    if (!coils.length || !parts.some((p) => cuts(p.type))) return null;
    const supplies = parts.reduce((sum, p) => sum + (p.type === 'battery' || p.type === 'generator' ? Math.abs(numberOf(p, 'volts')) : 0), 0);
    const most = Math.max(SPIKE_VOLTS, SPIKE_TIMES * supplies);
    const pairs = [
      ...coils.map((p) => ({ ids: [p.id], a: p.nets[0]!, b: p.nets[1]!, most })),
      ...parts
        .filter((p) => p.type in DRAIN_VOLTS)
        .map((p) => ({ ids: [p.id, ...coils.filter((c) => c.nets.includes(p.nets[1]!)).map((c) => c.id)], a: p.nets[1]!, b: p.nets[2]!, most: DRAIN_VOLTS[p.type]! })),
    ];
    return (from, to) => {
      for (let after = FIRST_LOOK; after < LAST_LOOK; after *= 1.5) {
        const t = Math.min(to, from + after);
        for (const { ids, a, b, most } of pairs) if (Math.abs(bench.voltsAt(a, t) - bench.voltsAt(b, t)) > most) for (const id of ids) this.spikes.add(id);
        if (t === to) return;
      }
    };
  }

  /** Takes a reading of every part that can get too hot or stand the wrong way round. */
  measure(): void {
    const { bench } = this;
    if (!bench || !(this.watched.length || this.boards.length || this.carrying.length)) return;
    bench.read();
    for (const board of this.boards) {
      for (const at of board.pins) board.most = Math.max(board.most, Math.abs(bench.amps[at]!));
      board.mostV3 = Math.max(board.mostV3, -bench.amps[board.v3]!);
    }
    // The first reading counts for little: a motor starts and a capacitor fills with a surge that does no harm.
    const share = Number.isNaN(this.last) ? 0 : 1 - Math.exp(-Math.max(0, bench.time - this.last) / AVERAGE);
    this.last = bench.time;
    for (const { limit, places, amps } of this.carrying)
      for (const [i, at] of places.entries()) amps[i]! += share * ((limit.into ? Math.max(0, bench.amps[at]!) : Math.abs(bench.amps[at]!)) - amps[i]!);
    for (const w of this.watched) {
      const { nets } = w.part;
      let watts = 0;
      for (let i = 0; i < nets.length; i++) watts += (bench.volts(nets[i]!) || 0) * bench.amps[w.at + i]!;
      w.watts += share * (watts - w.watts);
      w.forward += share * (bench.amps[w.at]! - w.forward);
      w.across += share * ((bench.volts(nets[0]!) - bench.volts(nets[1]!) || 0) - w.across);
    }
  }

  /** Everything wrong at this moment, before it is known whether it lasts. */
  private now(result: SimResult, slow: boolean): Map<Code, Set<PartId>> {
    const found = new Map<Code, Set<PartId>>();
    const add = (code: Code, part: PartId): void => void (found.get(code) ?? found.set(code, new Set()).get(code)!).add(part);
    for (const s of this.bench!.supplies()) if (s.limited) add(s.collapsed ? 'short-circuit' : 'supply-limit', s.id);
    for (const { part, watts, forward, across } of this.watched) {
      if (watts > WATTS[part.type]!) add('too-hot', part.id);
      if (part.type === 'led' && (result.leds.get(part.id)?.current ?? 0) > LED_AMPS) add('led-no-resistor', part.id);
      if (part.type === 'led' && forward < 1e-4 && across < -1 && !this.paired.has(part.id)) add('led-backwards', part.id);
      if (part.type === 'capacitor-polarised' && across < -1) add('capacitor-backwards', part.id);
    }
    const volts = (net: number): number => this.bench!.volts(net);
    for (const { id, type, nets } of this.checked) {
      const most = LED_GROUPS[type];
      if (most !== undefined && result.segments.get(id)?.some((light) => light.current > MADE_FOR_MARGIN * most)) add('led-no-resistor', id);
      for (const { from, to, most = Infinity, least = 0, either } of LIMITS[type] ?? []) {
        const between = volts(nets[from]!) - volts(nets[to]!);
        const is = either ? Math.abs(between) : between;
        if (is > most) add('too-much-volts', id);
        else if (is > OFF_VOLTS && is < least) add('low-supply', id);
      }
      // The engine gives no voltage for a net that nothing holds.
      if (type in DRAIN_VOLTS && !Number.isFinite(volts(nets[0]!))) add('gate-open', id);
      if (type === '7805' && Math.max(volts(nets[1]!), volts(nets[2]!)) - volts(nets[0]!) > OFF_VOLTS) add('regulator-backwards', id);
      if (type === 'relay-module') {
        const [signal, across] = [volts(nets[RELAY_MODULE.signal]!), volts(nets[RELAY_MODULE.plus]!)].map((v) => v - volts(nets[RELAY_MODULE.minus]!)) as [number, number];
        if (across < -OFF_VOLTS) add('supply-backwards', id);
        else if (across > OFF_VOLTS && signal > across + RELAY_MODULE.over) add('input-over-supply', id);
      }
      const board = standsOf(type);
      if (board) {
        const ground = volts(nets[board.ground]!);
        if (board.pins.some(({ pin, most }) => volts(nets[pin]!) - ground > most)) add(board.low ? 'pin-over-3v3' : 'input-over-supply', id);
        else if (board.pins.some(({ pin }) => volts(nets[pin]!) < ground - BOARD_PIN_OVER)) add('input-over-supply', id);
      }
      const chip = watchedInputs(type);
      if (!chip) continue;
      const [ground, supply] = [volts(nets[chip.ground]!), volts(nets[chip.supply]!)];
      // Without power or the wrong way round it has bigger trouble, which the engine names.
      if (!(supply >= ground)) continue;
      for (const pin of chip.inputs) {
        const input = volts(nets[pin]!);
        if (input < ground - chip.below || input > supply + chip.above) add('input-over-supply', id);
        else if (chip.works && input > supply) add('input-range', id);
      }
    }
    for (const board of this.boards) {
      if (board.most > board.facts.pinAmps) add('pin-current', board.id);
      if (board.mostV3 > board.facts.v3Amps) add('board-3v3', board.id);
      board.most = board.mostV3 = 0;
      const [ground, supply] = [volts(board.ground), volts(board.supply)];
      const { most } = board.facts;
      if (most !== undefined && board.nets.some((net) => volts(net) - ground > most)) add('pin-over-3v3', board.id);
      else if (board.nets.some((net) => volts(net) < ground - BOARD_PIN_OVER || volts(net) > supply + BOARD_PIN_OVER)) add('input-over-supply', board.id);
    }
    for (const id of result.restarted) add('board-restarted', id);
    for (const id of this.spikes) add('voltage-spike', id);
    this.spikes.clear();
    for (const problem of result.problems) {
      const code = codeOf(problem);
      // A part of ours can be more than one of the engine's, which then have `~` and a number after its id.
      if (code) add(code, problem.partId?.split('~')[0] ?? '');
    }
    // Outputs that fight have a warning of their own.
    const clash = found.get('outputs-clash');
    for (const { part, limit, amps } of this.carrying) if (!clash?.has(part.id) && Math.max(...amps) > (limit.code === 'output-heavy' ? MADE_FOR_MARGIN : 1) * limit.most) add(limit.code, part.id);
    // While it goes round and round, the engine stops in the middle of a change, where the currents of the outputs mean nothing.
    if (found.has('not-settling')) for (const code of ['output-overload', 'output-heavy'] as const) found.delete(code);
    if (slow && !found.has('not-settling')) add('too-slow', '');
    return found;
  }

  /** The list for a frame. `now` is `performance.now()`. */
  list(result: SimResult, slow: boolean, running: boolean, now: number): Warning[] {
    const { bench, troubles } = this;
    if (!bench) return [];
    for (const [code, parts] of this.now(result, slow))
      for (const part of parts) {
        const key = `${code} ${part}`;
        const trouble = troubles.get(key) ?? { code, part, since: bench.time, seen: now, shown: false };
        trouble.seen = now;
        trouble.shown ||= bench.time - trouble.since >= (DELAY[code] ?? 0);
        troubles.set(key, trouble);
      }
    const hold = now - this.edited < HOLD_MS ? HOLD_AFTER_EDIT_MS : HOLD_MS;
    // At a pause everything can be looked at again, but for a spike: that was a moment, and stays until the circuit changes.
    const over = (t: Trouble): boolean => (running ? now - t.seen > hold : t.code !== 'voltage-spike' || this.edited > t.seen);
    for (const [key, t] of troubles) if (t.seen !== now && (!t.shown || over(t))) troubles.delete(key);
    const order = new Map(bench.netlist.parts.map((p, i) => [p.id, i]));
    const parts = new Map<Code, PartId[]>(this.fixed.map((f) => [f.code, f.parts]));
    for (const t of troubles.values()) if (t.shown) parts.set(t.code, [...(parts.get(t.code) ?? []), ...(t.part ? [t.part] : [])]);
    // The bigger trouble says it all.
    const short = parts.get('short-circuit');
    if (short) parts.set('supply-limit', (parts.get('supply-limit') ?? []).filter((id) => !short.includes(id)));
    const open = parts.get('not-connected');
    if (open) parts.set('gate-open', (parts.get('gate-open') ?? []).filter((id) => !open.includes(id)));
    const swapped = parts.get('regulator-backwards');
    if (swapped) parts.set('supply-backwards', (parts.get('supply-backwards') ?? []).filter((id) => !swapped.includes(id)));
    const dead = parts.get('no-power');
    if (dead && open) parts.set('not-connected', open.filter((id) => !dead.includes(id)));
    const most = parts.get('output-overload');
    if (most) for (const code of ['pin-current', 'output-heavy'] as const) parts.set(code, (parts.get(code) ?? []).filter((id) => !most.includes(id)));
    return CODES.flatMap((code): Warning[] => {
      const list = parts.get(code);
      if (!list || (!list.length && code !== 'too-slow' && code !== 'not-settling')) return [];
      const [level, text] = KINDS[code];
      return [{ code, level, text, parts: [...new Set(list)].sort((a, b) => order.get(a)! - order.get(b)!) }];
    });
  }
}

const codeOf = ({ message }: Problem): Code | undefined => FROM_ENGINE.find(([says]) => says.test(message))?.[1];
