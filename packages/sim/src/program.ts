// A compiled program, as the engine takes it.
import { encodeBytes, parseFirmwareHex } from '../vendor/bredbord/index.js';

/** The program memory of a board's chip (ATmega328P) from Intel HEX text. Throws an Error that says what is wrong with the text. */
export function programOf(hex: string): string {
  const flash = parseFirmwareHex(hex);
  // The end of the memory is empty (0xFF), as it is wherever nothing was written.
  let used = flash.length;
  while (used > 0 && flash[used - 1] === 0xff) used--;
  return encodeBytes(flash.subarray(0, used));
}
