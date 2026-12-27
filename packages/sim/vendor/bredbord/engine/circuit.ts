// The circuit as the engine takes it.

import type { BoardImage } from './sim/board/core';

export type Id = string;


/** The longest code a part can have, in characters. */
export const SOURCE_MAX = 250_000;
/** The most of what a microcontroller has printed that's kept, characters: the start goes first. */
export const SERIAL_KEEP = 12_000;

/** A component. `pins[i]` is the net that pin i + 1 is on (LEDs: anode, then cathode). */
export interface PartDoc {
  id: Id;
  def: string;
  pins: readonly number[];
  /** Ohms for resistors and potentiometers, farads for capacitors, millimetres across for LEDs. */
  value?: number;
  /** An inductor's winding resistance, ohms; its `value` is in henries. */
  ohms?: number;
  /** Switch positions as bits (power module, DIP and slide switches), or a potentiometer's knob (0–1000). */
  state?: number;
  /** What an EEPROM holds, base64. */
  data?: string;
  /** Initial contents for volatile RAM chips, as base64; this does not make them non-volatile. */
  initialMemory?: string;
  /** Compiled ATmega328P program memory, base64. */
  firmware?: string;
  /** What a board with another chip runs, ready to start. It is compared by identity: another object is another program. */
  image?: BoardImage;
  /** What a microcontroller's own EEPROM holds, base64. */
  eeprom?: string;
  /** Original firmware filename, for the Nano inspector. */
  firmwareName?: string;
  /** The code written for it in the Code editor, as last typed: what the part holds may be older. */
  source?: string;
  /** What's round a sensor for it to notice, by `Sense.key` (parts.ts), where someone has set it. */
  around?: Record<string, number>;
  /** A microcontroller's USB cable is out: it goes on what's wired to its VIN or VSYS, or to its 5V or 3V3 pin. */
  unplugged?: true;
}

/** What a part holds and how it's set, apart from where it is. */
export type PartContents = Omit<PartDoc, 'id' | 'def' | 'pins' | 'value'>;

/** A supply that isn't a rail: at most `limit` amps at `volts` volts, out of its + and back to its −. */
export interface SupplyDoc {
  id: Id;
  plus: number;
  minus: number;
  volts: number;
  limit: number;
}

/** A signal generator: a wave out of `out`, above whatever `gnd` is on. */
export interface GeneratorDoc {
  id: Id;
  out: number;
  gnd: number;
  wave: 'sine' | 'square' | 'triangle';
  /** Cycles a second. */
  hz: number;
  /** From the bottom of the wave to its top. */
  volts: number;
  /** How far the middle of the wave is above its GND, volts. */
  offset: number;
}

/** A circuit as plain numbers: which of `nets` nets each pin is on, and which nets are held at what voltage. */
export interface CircuitDoc {
  nets: number;
  /** 0 V, and whatever supplies hold against it. */
  rails: ReadonlyMap<number, number>;
  parts: readonly PartDoc[];
  supplies: readonly SupplyDoc[];
  generators: readonly GeneratorDoc[];
}

