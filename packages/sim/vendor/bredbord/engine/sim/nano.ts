// The Arduino Nano: which header pin is which Arduino pin, and its chip model. It runs a compiled program, or none.

import type { PartDoc } from '../circuit';
import { decodeBytes } from '../roms';
import { AvrFirmwareRun, EEPROM_BYTES, FLASH_BYTES, type AvrPins } from './avr';
import type { ChipModel } from './chips';

/** Header pin (1–30) of Arduino pins D0–D13, then A0–A7. */
const HEADER = [2, 1, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 19, 20, 21, 22, 23, 24, 25, 26];
/** Header pins of the 5V output, the two grounds, the 3.3 V output, and VIN, which is where to power it without USB. */
export const NANO_POWER = { v5: 27, gnd: [4, 29], v3: 17, vin: 30 } as const;
/** Arduino pin that lights the on-board L LED. */
const LED_PIN = 13;

/** Strict Intel HEX parser for ATmega program memory. */
export function parseFirmwareHex(text: string): Uint8Array {
  const out = new Uint8Array(FLASH_BYTES).fill(0xff);
  let base = 0;
  let ended = false;
  let records = 0;
  for (const [lineNumber, raw] of text.split(/\r?\n/).entries()) {
    const line = raw.trim();
    if (!line) continue;
    if (ended) throw new Error(`Intel HEX data after EOF at line ${lineNumber + 1}`);
    if (!/^:[0-9a-fA-F]+$/.test(line) || line.length < 11 || (line.length - 1) % 2) {
      throw new Error(`Invalid Intel HEX record at line ${lineNumber + 1}`);
    }
    const bytes = Uint8Array.from(
      line
        .slice(1)
        .match(/../g)!
        .map((pair) => parseInt(pair, 16)),
    );
    const count = bytes[0];
    if (bytes.length !== count + 5) throw new Error(`Intel HEX byte count mismatch at line ${lineNumber + 1}`);
    if (bytes.reduce((sum, byte) => (sum + byte) & 0xff, 0) !== 0)
      throw new Error(`Intel HEX checksum error at line ${lineNumber + 1}`);
    const address = (bytes[1] << 8) | bytes[2];
    const type = bytes[3];
    const data = bytes.subarray(4, 4 + count);
    if (type === 0) {
      const at = base + address;
      if (at + data.length > out.length) throw new Error(`Firmware exceeds ATmega328P flash at line ${lineNumber + 1}`);
      out.set(data, at);
      records++;
    } else if (type === 1) {
      if (count !== 0 || address !== 0) throw new Error(`Invalid Intel HEX EOF record at line ${lineNumber + 1}`);
      ended = true;
    } else if (type === 2) {
      if (count !== 2) throw new Error(`Invalid Intel HEX segment record at line ${lineNumber + 1}`);
      base = ((data[0] << 8) | data[1]) << 4;
    } else if (type === 4) {
      if (count !== 2) throw new Error(`Invalid Intel HEX linear address record at line ${lineNumber + 1}`);
      base = ((data[0] << 8) | data[1]) << 16;
    } else if (type !== 3 && type !== 5) {
      throw new Error(`Unsupported Intel HEX record type ${type} at line ${lineNumber + 1}`);
    }
  }
  if (!ended) throw new Error('Intel HEX file has no EOF record');
  if (!records) throw new Error('Intel HEX file contains no program data');
  return out;
}

export function firmwareBytes(part: PartDoc): Uint8Array | null {
  if (!part.firmware) return null;
  try {
    return decodeBytes(part.firmware, FLASH_BYTES);
  } catch {
    return null;
  }
}

/** The ATmega328P's ports on the header: Arduino pins 0–7 are port D, 8–13 port B and A0–A5 port C. */
export const NANO_PINS: AvrPins = {
  ports: HEADER.slice(0, 20).map((pin, n) => ({
    port: n < 8 ? 'd' : n < 14 ? 'b' : 'c',
    bit: n < 8 ? n : n < 14 ? n - 8 : n - 14,
    pin,
  })),
  adc: HEADER.slice(14),
  aref: 18,
};
/** Either of these held low keeps the processor in reset. */
const RESET = [3, 28] as const;

export const NANO_MODEL: ChipModel = {
  family: 'AVR',
  vcc: NANO_POWER.v5,
  gnd: NANO_POWER.gnd[1],
  inputs: [...HEADER, ...RESET],
  outputs: HEADER,
  clocked: true,
  taps: true,
  bares: HEADER.slice(0, 14),
  ahead: true,
  eeprom: EEPROM_BYTES,
  crossings: (pin, s) => s.avr?.crossings(pin) ?? [],
  eval(io, s) {
    for (const pin of RESET) io.pull?.(pin, true);
    if (RESET.some((pin) => !io.get(pin))) {
      s.said = (s.avr ?? s.run)?.serial ?? s.said;
      s.run = s.avr = undefined;
      for (const pin of HEADER) {
        io.set(pin, null);
        io.pull?.(pin, false);
      }
      s.wake = Infinity;
      return;
    }
    if (io.part.firmware) {
      s.run = undefined;
      const key = io.part.firmware;
      if (s.avr?.key !== key) {
        const flash = firmwareBytes(io.part);
        s.avr = flash
          ? new AvrFirmwareRun(key, flash, NANO_PINS, { bytes: s.mem!, wrote: () => io.wrote() })
          : undefined;
        if (s.avr) s.avr.serial = s.said ?? '';
      }
      s.wake = s.avr ? io.now + s.avr.step(io) : Infinity;
      return;
    }
    // No program: every pin is an input.
    s.run = s.avr = undefined;
    for (const pin of HEADER) {
      io.set(pin, null);
      io.pull?.(pin, false);
    }
    s.wake = Infinity;
  },
};

/** Arduino pin 13's header pin, which the L LED follows. */
export const NANO_LED_HEADER = HEADER[LED_PIN];
