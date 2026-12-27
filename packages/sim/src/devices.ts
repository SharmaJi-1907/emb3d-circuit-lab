// Which of the engine's parts each of ours is. Grounds, batteries and generators are not here: see plan.ts.
import type { NetPart } from '@anu/contract';
import { defOf, PARTS } from '@anu/parts';
import type { PartDoc } from '../vendor/bredbord/index.js';
import { BOARD_DEVICES } from './boards/devices.ts';
import { WIRING_DEVICES } from './boards/wiring.ts';
import { MODULES } from './devices-modules.ts';
import type { BoardChip } from './boards/load.ts';
import type { Loaded } from './program.ts';

/** One engine part. A part of ours can be made of more than one. */
interface Piece {
  readonly def: string | ((part: NetPart) => string);
  /** For each pin of the engine part, which of our pins it is. -1: joined to nothing. -2, -3 and so on: a point inside the part, the same for all its pieces. */
  readonly pins: readonly number[];
  /** `program` is what a board is to run. */
  readonly set?: (part: NetPart, down: boolean, program: Loaded | undefined) => Omit<PartDoc, 'id' | 'def' | 'pins'>;
  /** It is only there for a part with such props. */
  readonly when?: (part: NetPart) => boolean;
}

/** A supply inside a part, such as the USB cable of a board: from which of our pins to which. */
export interface Inside {
  readonly plus: number;
  readonly minus: number;
  readonly volts: number;
  readonly limit: number;
}

export interface Device {
  readonly pieces: readonly Piece[];
  /** Our pins that no current goes into, such as a MOSFET's gate. */
  readonly insulated?: readonly number[];
  /** Pins that are one piece of metal inside the part, such as the grounds of a board. */
  readonly joined?: readonly (readonly number[])[];
  readonly gives?: (part: NetPart) => readonly Inside[];
  readonly board?: BoardFacts;
}

/** A board that runs a program. Its pins are places in our part. */
export interface BoardFacts {
  readonly chip: BoardChip;
  /** The pin that its own light is on. Null: a pin that does not come out, so the engine says when it is lit. */
  readonly light: number | null;
  /** What its chip runs on, and with it the pins that the program works. */
  readonly supply: number;
  readonly v3: number;
  readonly ground: number;
  readonly io: readonly number[];
  /** The most volts that one of those pins may get, where that is less than half a volt above the supply. */
  readonly most?: number;
  /** What one of them is made to carry for long, and what the 3.3 V pin can give, amps. */
  readonly pinAmps: number;
  readonly v3Amps: number;
}

/** A number prop, or its default when it is missing or broken. */
export function numberOf(part: NetPart, key: string): number {
  const value = part.props[key];
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  const prop = defOf(part.type)?.props.find((p) => p.key === key);
  return prop?.kind === 'number' ? prop.default : 0;
}

const one = (def: Piece['def'], pins: readonly number[], set?: Piece['set']): Device => ({ pieces: [set ? { def, pins, set } : { def, pins }] });
const inOrder = (def: string, count: number): Device => one(def, Array.from({ length: count }, (_, i) => i));
const LED_COLOURS = ['red', 'yellow', 'green', 'blue', 'white'];

/** A real coil has losses. Without them its current would have nowhere to go when a switch opens. */
const COIL_LOSS_OHMS = 1e6;
const VOLTMETER_OHMS = 10e6;
const AMMETER_OHMS = 0.01;

const AA_VOLTS = 1.5;
/** A guess: fresh alkaline cells give a few amps for a moment. */
const AA_AMPS = 5;
/** One to four, and two when the prop is missing or broken. */
const cellsOf = (part: NetPart): number => ['1', '2', '3', '4'].indexOf(String(part.props.cells)) + 1 || 2;

/** Our two pins on the engine's changeover switch: the middle one and the far end. */
const contact = (closed: (part: NetPart, down: boolean) => boolean): Device =>
  one('slide-switch', [-1, 0, 1], (part, down) => ({ state: closed(part, down) ? 1 : 0 }));

const mosfet = (def: string): Device => ({ pieces: [{ def, pins: [0, 1, 2] }], insulated: [0] });
/** Ours are base, collector, emitter. The engine's are emitter, base, collector. */
const bipolar = (def: string): Device => one(def, [2, 0, 1]);

/** Switch 1 is the lowest bit of the engine's state. */
const dipSwitch = (count: number): Device => {
  const switches = Array.from({ length: count }, (_, i) => i);
  return one(`dip-switch-${count}`, [...switches, ...switches.map((i) => count + i)], (p) => ({ state: switches.reduce((bits, i) => bits | (p.props[`s${i + 1}`] === true ? 1 << i : 0), 0) }));
};

/** The engine has a display of each colour for each kind of common pin. The red ones have no colour in their name. */
const digit = (part: NetPart): string => {
  const colour = LED_COLOURS.find((c) => c === part.props.colour && c !== 'red');
  return `7seg-${part.props.common === 'anode' ? 'ca' : 'cc'}${colour ? `-${colour}` : ''}`;
};

/** Logic chips have the engine's names, and their pins in its order: from pin 1. */
const LOGIC = Object.fromEntries(PARTS.filter((def) => def.category === 'logic').map((def) => [def.type, inOrder(def.type.toUpperCase(), def.pins.length)]));

export const DEVICES: Readonly<Record<string, Device>> = {
  resistor: one('resistor', [0, 1], (p) => ({ value: Math.max(1e-3, numberOf(p, 'ohms')) })),
  potentiometer: one('pot', [0, 1, 2], (p) => ({ value: Math.max(1, numberOf(p, 'ohms')), state: 10 * numberOf(p, 'position') })),
  capacitor: one('cap-ceramic', [0, 1], (p) => ({ value: numberOf(p, 'farads') })),
  'capacitor-polarised': one('cap-electrolytic', [0, 1], (p) => ({ value: numberOf(p, 'farads') })),
  inductor: {
    pieces: [
      { def: 'inductor', pins: [0, 1], set: (p) => ({ value: numberOf(p, 'henries'), ohms: numberOf(p, 'ohms') }) },
      { def: 'resistor', pins: [0, 1], set: () => ({ value: COIL_LOSS_OHMS }) },
    ],
  },
  'resistor-network': one('resistor-network', [0, 1, 2, 3, 4, 5, 6, 7, 8], (p) => ({ value: Math.max(1e-3, numberOf(p, 'ohms')) })),
  'battery-aa': { pieces: [], gives: (p) => [{ plus: 0, minus: 1, volts: AA_VOLTS * cellsOf(p), limit: AA_AMPS }] },
  led: one((p) => `led-${LED_COLOURS.find((c) => c === p.props.colour) ?? 'red'}`, [0, 1]),
  'led-rgb': one((p) => (p.props.common === 'anode' ? 'rgb-led-ca' : 'rgb-led'), [0, 1, 2, 3]),
  'seven-segment': one(digit, [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]),
  bargraph: inOrder('bargraph', 20),
  '1n4148': inOrder('1N4148', 2),
  '1n4007': inOrder('1N4007', 2),
  '1n5819': inOrder('1N5819', 2),
  'zener-3v3': inOrder('1N4728A', 2),
  'zener-5v1': inOrder('1N4733A', 2),
  'zener-12v': inOrder('1N4742A', 2),
  '2n3904': bipolar('2N3904'),
  '2n3906': bipolar('2N3906'),
  '2n2222': bipolar('2N2222'),
  '2n7000': mosfet('2N7000'),
  irf520: mosfet('IRF520'),
  irlz44n: mosfet('IRLZ44N'),
  irf9540: mosfet('IRF9540'),
  'push-button': contact((_, down) => down),
  switch: contact((p) => p.props.closed === true),
  'slide-switch': one('slide-switch', [0, 1, 2], (p) => ({ state: p.props.right === true ? 1 : 0 })),
  'push-switch': one('push-switch', [0, 1, 2, 3, 4, 5], (p) => ({ state: p.props.pressed === true ? 1 : 0 })),
  'dip-switch-4': dipSwitch(4),
  'dip-switch-8': dipSwitch(8),
  '555': inOrder('NE555', 8),
  lm358: inOrder('LM358', 8),
  mcp6002: inOrder('MCP6002', 8),
  tl072: inOrder('TL072', 8),
  lm741: inOrder('LM741', 8),
  lm393: inOrder('LM393', 8),
  '7805': inOrder('L7805', 3),
  // The engine's pins are GND, OUT, IN.
  ld1117v33: one('LD1117V33', [1, 2, 0]),
  ...LOGIC,
  'motor-dc': one('motor-dc', [0, 1], (p) => ({ around: { load: numberOf(p, 'load') } })),
  buzzer: inOrder('buzzer-active', 2),
  voltmeter: one('resistor', [0, 1], () => ({ value: VOLTMETER_OHMS })),
  ammeter: one('resistor', [0, 1], () => ({ value: AMMETER_OHMS })),
  ...BOARD_DEVICES,
  ...WIRING_DEVICES,
  ...MODULES,
};

export const deviceOf = (type: string): Device | undefined => (Object.hasOwn(DEVICES, type) ? DEVICES[type] : undefined);

/** Parts worked out in plan.ts and bench.ts, not made of engine parts. */
const OWN = ['ground', 'battery', 'generator'];

/** Whether the simulator knows this type of part. One it doesn't know is left out of the circuit. */
export const supports = (type: string): boolean => OWN.includes(type) || Object.hasOwn(DEVICES, type);
