// Boards that only feed a circuit. No program runs in them, so no pin but those of the supply does anything.
import { BOARDS } from '@anu/boards';
import type { NetPart } from '@anu/contract';
import { defOf } from '@anu/parts';
import type { Device } from '../devices.ts';
import { onUsb, USB } from './devices.ts';

interface Feed {
  /** The pin with the 5 V of USB. */
  readonly v5: string;
  readonly v3?: string;
  /** Takes a higher voltage, and a regulator makes 5 V of it when there is no USB. */
  readonly high?: string;
  /** The Pico family: USB goes through a diode to this pin, and from there to its own kind of regulator. */
  readonly battery?: string;
  /** What IOREF is joined to: it tells a shield the voltage of the pins. */
  readonly ioref?: 'v5' | 'v3';
}

const ARDUINO: Feed = { v5: '5v', v3: '3v3', high: 'vin', ioref: 'v5' };
const SMALL: Feed = { v5: '5v', v3: '3v3' };
const PICO: Feed = { v5: 'vbus', v3: '3v3', battery: 'vsys' };
const FEEDS: Readonly<Record<string, Feed>> = {
  'arduino-leonardo': ARDUINO,
  'arduino-micro': ARDUINO,
  'arduino-uno-r4': ARDUINO,
  'arduino-pro-mini': { v5: 'vcc', high: 'raw' },
  'esp32-s3-devkitc-1': SMALL,
  'esp32-c3-devkitm-1': SMALL,
  'nodemcu-v2': { v5: 'vin', v3: '3v3' },
  'd1-mini': SMALL,
  'xiao-esp32c3': SMALL,
  'xiao-rp2040': SMALL,
  'pico-w': PICO,
  'pico-2': PICO,
  'pico-2-w': PICO,
  'teensy-40': { v5: 'vin', v3: '3v3' },
  'blue-pill': SMALL,
  'black-pill': SMALL,
  'nucleo-f401re': { ...ARDUINO, ioref: 'v3' },
};

function feeding(type: string, { v5: five, v3, high, battery, ioref }: Feed): Device {
  const pins = defOf(type)?.pins ?? [];
  const at = (id: string): number => {
    const pin = pins.findIndex((p) => p.id === id);
    if (pin < 0) throw new Error(`${type} has no pin ${id}`);
    return pin;
  };
  const all = (test: (id: string, role: string | undefined) => boolean): number[] => pins.flatMap((p, i) => (test(p.id, p.role) ? [i] : []));
  const grounds = all((_, role) => role === 'ground');
  const v5 = at(five);
  const gnd = grounds[0];
  if (gnd === undefined) throw new Error(`${type} has no ground`);
  const powered = (p: NetPart): boolean => defOf(type)?.props.some((prop) => prop.key === 'usb') === true && onUsb(p);
  // The engine's pins are GND, OUT, IN for the LD1117V33, and IN, GND, OUT for the other two.
  const pieces: Device['pieces'][number][] = [];
  if (battery !== undefined) pieces.push({ def: '1N5819', pins: [v5, at(battery)] });
  if (v3 !== undefined) pieces.push(battery === undefined ? { def: 'LD1117V33', pins: [gnd, at(v3), v5] } : { def: 'RT6150B-33', pins: [at(battery), gnd, at(v3)] });
  if (high !== undefined) pieces.push({ def: 'L7805', pins: [at(high), gnd, v5], when: (p) => !powered(p) });
  return {
    pieces,
    // Each group is one piece of metal on the board.
    joined: [
      grounds,
      all((id) => /^3v3[a-z0-9]?$/.test(id) || (id === 'ioref' && ioref === 'v3')),
      all((id) => id === five || /^(5v|vcc)[a-z0-9]?$/.test(id) || (id === 'ioref' && ioref === 'v5')),
    ].filter((group) => group.length > 1),
    gives: (p) => (powered(p) ? [{ plus: v5, minus: gnd, ...USB }] : []),
  };
}

/** What the pins of such a board stand. No program works them, so all that can go wrong with one is its voltage. */
export interface Stands {
  /** Places in our part, like the pins. */
  readonly ground: number;
  /** Its pins work at 3.3 V, and not at 5 V. */
  readonly low: boolean;
  /** The most volts that each pin stands against the ground. */
  readonly pins: readonly { readonly pin: number; readonly most: number }[];
}

/** The absolute maximum of 3.3 V chips and of 5 V chips. A lower limit in the board data is where a pin stops to measure, not where it breaks. */
const [LOW_MOST, HIGH_MOST] = [3.6, 5.5];

function standing(type: string, { v3, ioref }: Feed): Stands {
  const def = defOf(type);
  const board = BOARDS.find((b) => b.id === def?.board);
  if (!def || !board) throw new Error(`${type} has no board data`);
  const low = v3 !== undefined && ioref !== 'v5';
  const pins = board.pins.flatMap(({ id, kind, volts }) => {
    const pin = def.pins.findIndex((p) => p.id === id);
    if (pin < 0 || volts === null || kind === 'ground') return [];
    // The pins that take a supply have limits of their own. The 3.3 V of a 3.3 V board is the supply of its chip.
    if (kind === 'power' && !(low && volts <= LOW_MOST)) return [];
    return [{ pin, most: Math.max(volts, low ? LOW_MOST : HIGH_MOST) }];
  });
  return { ground: def.pins.findIndex((p) => p.role === 'ground'), low, pins };
}

const STANDS: ReadonlyMap<string, Stands> = new Map(Object.entries(FEEDS).map(([type, feed]) => [type, standing(type, feed)]));
export const standsOf = (type: string): Stands | undefined => STANDS.get(type);

export const WIRING_DEVICES: Readonly<Record<string, Device>> = Object.fromEntries(Object.entries(FEEDS).map(([type, feed]) => [type, feeding(type, feed)]));
