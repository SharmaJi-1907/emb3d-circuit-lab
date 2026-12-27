// The Arduino Nano: which header pin is which Arduino pin, and its chip model. It runs a compiled program, or none.

import { arduinoModel } from './arduino';
import type { AvrPins } from './avr';
import { ATMEGA328P } from './avr-chips';

/** Header pin (1–30) of Arduino pins D0–D13, then A0–A7. */
const HEADER = [2, 1, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 19, 20, 21, 22, 23, 24, 25, 26];
/** Header pins of the 5V output, the two grounds, the 3.3 V output, and VIN, which is where to power it without USB. */
export const NANO_POWER = { v5: 27, gnd: [4, 29], v3: 17, vin: 30 } as const;
/** Arduino pin that lights the on-board L LED. */
const LED_PIN = 13;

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

export const NANO_MODEL = arduinoModel({
  chip: ATMEGA328P,
  pins: NANO_PINS,
  power: NANO_POWER,
  reset: [3, 28],
  all: HEADER,
  digital: HEADER.slice(0, 14),
  light: HEADER[LED_PIN],
});
