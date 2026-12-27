// A compiled program, as the engine takes it.
import { ATMEGA2560, ATMEGA328P, encodeBytes, parseFirmwareHex, type PartDoc } from '../vendor/bredbord/index.js';

/** What a board of the engine is given to run: the program memory of an AVR chip, or a chip with everything in it. */
export type Loaded = Pick<PartDoc, 'firmware' | 'image'>;

/** The chips that run a compiled program as Intel HEX. */
const AVR = { atmega328p: ATMEGA328P, atmega2560: ATMEGA2560 };
export type AvrName = keyof typeof AVR;
export const isAvr = (chip: string): chip is AvrName => chip in AVR;

/** The program memory of a board's chip from Intel HEX text. Throws an Error that says what is wrong with the text. */
export function programOf(hex: string, chip: AvrName = 'atmega328p'): Loaded {
  const flash = parseFirmwareHex(hex, AVR[chip]);
  // The end of the memory is empty (0xFF), as it is wherever nothing was written.
  let used = flash.length;
  while (used > 0 && flash[used - 1] === 0xff) used--;
  return { firmware: encodeBytes(flash.subarray(0, used)) };
}
