// What the pins of each part are for, as far as the warnings need it: read from the part's own definition where it says so.
import { defOf } from '@anu/parts';

/** A chip whose inputs are watched: pins counted from 0, and how far an input may go, volts. */
export interface Watched {
  readonly inputs: readonly number[];
  readonly ground: number;
  readonly supply: number;
  /** Below its ground, and above its supply, before it is damaged. */
  readonly below: number;
  readonly above: number;
  /** Above its supply an input does no harm, but the chip no longer works. */
  readonly works?: 'to supply';
}
export interface Signals {
  readonly signals: readonly number[];
  readonly ground: number;
}

/**
 * How far an input may go below the ground of a chip, and above its supply. 74HC: its clamp diodes carry current as
 * soon as an input is outside the supply (TI SN74HC04, SCLS078H, "VI < 0 or VI > VCC"), which a diode does from about
 * half a volt. 74LS: up to 7 V whatever its supply is. LM358 and LM393: −0.3 V below, and anything above without harm
 * (TI LM358, "Input voltage, either input"), but above its supply it no longer works.
 */
const REACH: readonly (readonly [RegExp, Pick<Watched, 'below' | 'above' | 'works'>])[] = [
  [/^74hc/, { below: 0.5, above: 0.5 }],
  [/^74ls/, { below: 0.5, above: Infinity }],
  [/^lm(358|393)$/, { below: 0.3, above: Infinity, works: 'to supply' }],
];

/** Pins that are often left open on purpose, by their ids, besides outputs and the inputs of chips. `all`: one that is joined is enough. */
const SPARE: Readonly<Record<string, readonly string[] | 'all'>> = {
  'led-rgb': 'all',
  'seven-segment': 'all',
  bargraph: 'all',
  keypad: 'all',
  'resistor-network': 'all',
  'push-switch': 'all',
  'dip-switch-4': 'all',
  'dip-switch-8': 'all',
  relay: ['no1', 'com1', 'nc1', 'no2', 'com2', 'nc2'],
  'relay-module': ['no', 'com', 'nc'],
  // With four data wires, and without its light.
  'lcd-1602': ['d0', 'd1', 'd2', 'd3', 'a', 'k'],
  mpu6050: ['xda', 'ad0'],
  // Its pins for trimming the offset.
  lm741: ['null1', 'null2'],
  uln2003a: ['com'],
  // Its four grounds are one piece of metal inside.
  l293d: ['gnd2', 'gnd3', 'gnd4'],
};
/** Inputs of chips that it cannot do without. */
const NEEDED: Readonly<Record<string, readonly string[]>> = { '555': ['trig', 'thr'] };
/** The middle pin and one end are enough. */
const ONE_END: Readonly<Record<string, readonly string[]>> = { potentiometer: ['1', '2'], 'slide-switch': ['1', '2'] };

const kept = <T>(make: (type: string) => T): ((type: string) => T) => {
  const known = new Map<string, T>();
  return (type) => {
    if (!known.has(type)) known.set(type, make(type));
    return known.get(type)!;
  };
};
type Role = NonNullable<NonNullable<ReturnType<typeof defOf>>['pins'][number]['role']>;
const pinsWith = (type: string, ...roles: readonly Role[]): number[] => (defOf(type)?.pins ?? []).flatMap((p, pin) => (p.role && roles.includes(p.role) ? [pin] : []));

/** The inputs of a chip that can be damaged by a voltage outside its supply. */
export const watchedInputs = kept((type): Watched | null => {
  const reach = REACH.find(([which]) => which.test(type))?.[1];
  const [ground] = pinsWith(type, 'ground');
  const [supply] = pinsWith(type, 'power');
  return reach && ground !== undefined && supply !== undefined ? { inputs: pinsWith(type, 'input'), ground, supply, ...reach } : null;
});

/** Whether a part with these pins open still has all it needs. The engine says when an input that matters is open. */
export function enough(type: string, open: readonly number[]): boolean {
  const def = defOf(type);
  // A board is there for its pins to be used one by one.
  if (!open.length || !def || def.category === 'board') return true;
  const ids = open.map((pin) => def.pins[pin]?.id ?? '');
  if (open.length === def.pins.length) return false;
  const ends = ONE_END[type];
  if (ends) return ids.length === 1 && ends.includes(ids[0]!);
  const spare = SPARE[type];
  if (spare === 'all') return true;
  const chip = def.category === 'chip' || def.category === 'logic';
  return open.every((pin, i) => {
    const role = def.pins[pin]?.role;
    return role === 'none' || role === 'output' || (chip && role === 'input' && !NEEDED[type]?.includes(ids[i]!)) || spare?.includes(ids[i]!);
  });
}

/**
 * The pins of a part that only take or give a signal, and the pin its signals are measured from. The current of a
 * signal has to come back through that one. A transistor has its emitter or its source for that.
 */
export const signalsOf = kept((type): Signals | null => {
  const def = defOf(type);
  if (def?.category === 'transistor') return { signals: [0], ground: 2 };
  const [ground] = pinsWith(type, 'ground');
  const signals = pinsWith(type, 'input', 'output', 'both');
  // A regulator's output is a supply, and not a signal.
  return ground === undefined || !signals.length || def?.category === 'power' || /^(7805|ld1117v33)$/.test(type) ? null : { signals, ground };
});

/** The most current some pins of a part may carry for long, amps, and which way: into the part, or both. */
export interface Carries {
  readonly pins: readonly number[];
  readonly most: number;
  readonly into: boolean;
  readonly code: 'transistor-overload' | 'output-overload' | 'output-heavy';
}

/** The amps at the start of a line of its data sheet, such as `47 A with a big heatsink`. */
function ampsIn(type: string, name: string): number | null {
  const [, value, milli] = /^([\d.]+) (m?)A\b/.exec(defOf(type)?.facts?.find((f) => f.name === name)?.value ?? '') ?? [];
  return value === undefined ? null : Number(value) * (milli ? 1e-3 : 1);
}

/** What the facts of a part say about its currents, but for what the engine watches: collectors, and single outputs far over their limit. */
export const carries = kept((type): readonly Carries[] => {
  const found: Carries[] = [];
  const add = (name: string, pins: readonly number[], code: Carries['code'], into = false): void => {
    const most = ampsIn(type, name);
    if (most !== null) found.push({ pins, most, into, code });
  };
  if (defOf(type)?.category === 'transistor') add('Current', [1], 'transistor-overload');
  add('Current of the whole chip', pinsWith(type, 'power', 'ground'), 'output-overload');
  add('Current a low output takes', pinsWith(type, 'output', 'both'), 'output-heavy', true);
  return found;
});

/** Whether a part can cut off the current of a coil. Without one, a high voltage is resonance and does no harm. */
export const cuts = kept((type) => ['switch', 'transistor', 'logic', 'chip'].includes(defOf(type)?.category ?? ''));

const METERS = ['voltmeter', 'ammeter'];
/** Two-pin parts that only work with a current through them. A voltmeter in series with one is a mistake. */
export const needsCurrent = kept((type) => {
  const def = defOf(type);
  return def?.pins.length === 2 && !['power', 'switch'].includes(def.category) && !METERS.includes(type);
});
