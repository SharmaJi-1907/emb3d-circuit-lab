// Which of the engine's parts each of ours is. Grounds, batteries and generators are not here: see plan.ts.
import type { NetPart } from '@anu/contract';
import { defOf } from '@anu/parts';
import type { PartDoc } from '../vendor/bredbord/index.js';

/** One engine part. A part of ours can be made of more than one. */
interface Piece {
  readonly def: string | ((part: NetPart) => string);
  /** For each pin of the engine part, which of our pins it is. -1: joined to nothing. */
  readonly pins: readonly number[];
  /** `program` is what a board is to run: see `programOf`. */
  readonly set?: (part: NetPart, down: boolean, program: string | undefined) => Omit<PartDoc, 'id' | 'def' | 'pins'>;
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
  /** For a board that runs a program: the pin of its own light, its 5 V, its ground, and the pins the program works. */
  readonly board?: { readonly light: number; readonly supply: number; readonly v3: number; readonly ground: number; readonly io: readonly number[] };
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

/** Our two pins on the engine's changeover switch: the middle one and the far end. */
const contact = (closed: (part: NetPart, down: boolean) => boolean): Device =>
  one('slide-switch', [-1, 0, 1], (part, down) => ({ state: closed(part, down) ? 1 : 0 }));

const mosfet = (def: string): Device => ({ pieces: [{ def, pins: [0, 1, 2] }], insulated: [0] });
/** Ours are base, collector, emitter. The engine's are emitter, base, collector. */
const bipolar = (def: string): Device => one(def, [2, 0, 1]);

/** The 30 pins of the engine's Arduino Nano, by the ids of ours. The Uno has the same chip on it. */
const NANO = 'd1 d0 reset gnd1 d2 d3 d4 d5 d6 d7 d8 d9 d10 d11 d12 d13 3v3 aref a0 a1 a2 a3 a4 a5 a6 a7 5v reset gnd1 vin'.split(' ');
/** USB gives 5 V and at most this, amps (USB 2.0). */
const USB = { volts: 5, limit: 0.5 };
export const onUsb = (part: NetPart): boolean => part.props.usb !== false;

/**
 * An Arduino with an ATmega328P. On USB its 5V pin is held at 5 V. Without, it runs on what its 5V pin gets, or on
 * VIN through a regulator. The 3.3 V pin has a regulator of its own behind the 5 V.
 */
function board(type: string): Device {
  const ids = defOf(type)!.pins.map((p) => p.id);
  const at = (id: string): number => ids.indexOf(id);
  const all = (...list: readonly string[]): number[] => list.map(at).filter((pin) => pin >= 0);
  const [v5, gnd] = [at('5v'), at('gnd1')];
  return {
    pieces: [
      { def: 'nano', pins: NANO.map(at), set: (_, __, program) => (program === undefined ? {} : { firmware: program }) },
      // The engine's pins are GND, OUT, IN, and IN, GND, OUT.
      { def: 'LD1117V33', pins: [gnd, at('3v3'), v5] },
      { def: 'L7805', pins: [at('vin'), gnd, v5], when: (p) => !onUsb(p) },
    ],
    joined: [all('gnd1', 'gnd2', 'gnd3'), all('5v', 'ioref')],
    gives: (p) => (onUsb(p) ? [{ plus: v5, minus: gnd, ...USB }] : []),
    board: { light: at('d13'), supply: v5, v3: at('3v3'), ground: gnd, io: ids.flatMap((id, pin) => (/^[da]\d+$/.test(id) ? [pin] : [])) },
  };
}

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
  led: one((p) => `led-${LED_COLOURS.find((c) => c === p.props.colour) ?? 'red'}`, [0, 1]),
  '1n4148': inOrder('1N4148', 2),
  '1n4007': inOrder('1N4007', 2),
  'zener-5v1': inOrder('1N4733A', 2),
  '2n3904': bipolar('2N3904'),
  '2n3906': bipolar('2N3906'),
  irlz44n: mosfet('IRLZ44N'),
  irf9540: mosfet('IRF9540'),
  'push-button': contact((_, down) => down),
  switch: contact((p) => p.props.closed === true),
  '555': inOrder('NE555', 8),
  lm358: inOrder('LM358', 8),
  '7805': inOrder('L7805', 3),
  '74hc00': inOrder('74HC00', 14),
  '74hc04': inOrder('74HC04', 14),
  '74hc08': inOrder('74HC08', 14),
  '74hc32': inOrder('74HC32', 14),
  '74hc86': inOrder('74HC86', 14),
  'motor-dc': one('motor-dc', [0, 1], (p) => ({ around: { load: numberOf(p, 'load') } })),
  buzzer: inOrder('buzzer-active', 2),
  voltmeter: one('resistor', [0, 1], () => ({ value: VOLTMETER_OHMS })),
  ammeter: one('resistor', [0, 1], () => ({ value: AMMETER_OHMS })),
  'arduino-uno': board('arduino-uno'),
  'arduino-nano': board('arduino-nano'),
};

export const deviceOf = (type: string): Device | undefined => (Object.hasOwn(DEVICES, type) ? DEVICES[type] : undefined);

/** Parts worked out in plan.ts and bench.ts, not made of engine parts. */
const OWN = ['ground', 'battery', 'generator'];

/** Whether the simulator knows this type of part. One it doesn't know is left out of the circuit. */
export const supports = (type: string): boolean => OWN.includes(type) || Object.hasOwn(DEVICES, type);
