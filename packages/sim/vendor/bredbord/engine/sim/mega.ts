// The Arduino Mega 2560 (R3): its pins here are D0 to D53, A0 to A15, and then those of the power header. Which port each
// digital pin has is from the core for it (ArduinoCore-avr, variants/mega/pins_arduino.h).

import { MEGA_POWER } from '../parts';
import { arduinoModel } from './arduino';
import { ATMEGA2560, type PortBit } from './avr-chips';

/** D0 to D53, by port and bit. */
const DIGITAL =
  'e0 e1 e4 e5 g5 e3 h3 h4 h5 h6 b4 b5 b6 b7 j1 j0 h1 h0 d3 d2 d1 d0 a0 a1 a2 a3 a4 a5 a6 a7 c7 c6 c5 c4 c3 c2 c1 c0 d7 g2 g1 g0 l7 l6 l5 l4 l3 l2 l1 l0 b3 b2 b1 b0'.split(' ');
/** A0 to A15. */
const ANALOG = 'f0 f1 f2 f3 f4 f5 f6 f7 k0 k1 k2 k3 k4 k5 k6 k7'.split(' ');
const IO = [...DIGITAL, ...ANALOG];
const range = (from: number, count: number): number[] => Array.from({ length: count }, (_, i) => from + i);

/** Its other two pins that matter to the chip. */
const [RESET, AREF] = [76, 77];

export const MEGA_MODEL = arduinoModel({
  chip: ATMEGA2560,
  pins: {
    ports: IO.map((name, i) => ({ port: name[0] as PortBit[0], bit: Number(name[1]), pin: i + 1 })),
    adc: range(DIGITAL.length + 1, ANALOG.length),
    aref: AREF,
  },
  power: MEGA_POWER,
  reset: [RESET],
  all: range(1, IO.length),
  digital: range(1, DIGITAL.length),
  light: 14,
});
