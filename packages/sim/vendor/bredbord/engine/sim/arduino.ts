// An Arduino with an AVR chip, as a chip model: it runs a compiled program, or none. Which header pin is which is told
// by the board (nano.ts, mega.ts).

import type { PartDoc } from '../circuit';
import { decodeBytes } from '../roms';
import { AvrFirmwareRun, type AvrPins } from './avr';
import { ATMEGA328P, type AvrChip } from './avr-chips';
import type { ChipModel } from './chips';

/** Strict Intel HEX parser for the program memory of a chip. */
export function parseFirmwareHex(text: string, chip: Pick<AvrChip, 'name' | 'flash'> = ATMEGA328P): Uint8Array {
  const out = new Uint8Array(chip.flash).fill(0xff);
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
      if (at + data.length > out.length) throw new Error(`Firmware exceeds ${chip.name} flash at line ${lineNumber + 1}`);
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

function firmwareBytes(part: PartDoc, size: number): Uint8Array | null {
  if (!part.firmware) return null;
  try {
    return decodeBytes(part.firmware, size);
  } catch {
    return null;
  }
}

/**
 * How long the chip stays in reset after its supply was too low, seconds: 16K clocks and 65 ms, by its fuses (0xFF in
 * Arduino's boards.txt; ATmega328P datasheet, start-up times of the low power crystal oscillator). The first start of a
 * circuit has no such wait.
 */
const START_UP = 0.065 + 16384 / 16e6;

export interface ArduinoBoard {
  readonly chip: AvrChip;
  readonly pins: AvrPins;
  readonly power: { readonly v5: number; readonly gnd: readonly number[] };
  /** Any of these held low keeps the processor in reset. */
  readonly reset: readonly number[];
  /** Its digital and analog pins, and of those the digital ones. */
  readonly all: readonly number[];
  readonly digital: readonly number[];
  /** The pin that lights the on-board L LED. */
  readonly light: number;
}

export function arduinoModel({ chip, pins, power, reset, all, digital, light }: ArduinoBoard): ChipModel {
  return {
    family: 'AVR',
    vcc: power.v5,
    gnd: power.gnd[1],
    inputs: [...all, ...reset],
    outputs: all,
    clocked: true,
    taps: true,
    bares: digital,
    ahead: true,
    light,
    eeprom: chip.eeprom,
    crossings: (pin, s) => s.avr?.crossings(pin) ?? [],
    eval(io, s) {
      for (const pin of reset) io.pull?.(pin, true);
      const starts = (s.dipped ?? -Infinity) + START_UP;
      const held = reset.some((pin) => !io.get(pin));
      if (held || io.now < starts) {
        s.said = (s.avr ?? s.run)?.serial ?? s.said;
        s.run = s.avr = undefined;
        for (const pin of all) {
          io.set(pin, null);
          io.pull?.(pin, false);
        }
        s.wake = held ? Infinity : starts;
        return;
      }
      if (io.part.firmware) {
        s.run = undefined;
        const key = io.part.firmware;
        if (s.avr?.key !== key) {
          const flash = firmwareBytes(io.part, chip.flash);
          s.avr = flash
            ? new AvrFirmwareRun(key, flash, chip, pins, { bytes: s.mem!, wrote: () => io.wrote() })
            : undefined;
          if (s.avr) s.avr.serial = s.said ?? '';
        }
        s.wake = s.avr ? io.now + s.avr.step(io) : Infinity;
        return;
      }
      // No program: every pin is an input.
      s.run = s.avr = undefined;
      for (const pin of all) {
        io.set(pin, null);
        io.pull?.(pin, false);
      }
      s.wake = Infinity;
    },
  };
}
