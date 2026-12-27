// A Raspberry Pi Pico in the circuit (see board/run.ts for how a board runs in one): its RP2040 is the rp2040-wasm
// package's core, with its block compiler and boot ROM. It's powered over USB from a computer that opens its serial port.

import { PICO_PIN_NAMES, PICO_POWER } from '../../parts';
import type { BoardImage, BoardSpec } from '../board/core';
import { BoardRun, stepBoard } from '../board/run';
import type { ChipModel } from '../chips';
import { VBUS_SENSE } from './core';

/** Header pin (1–40) of each GPIO; 0 for those only on the board: 23 (power save), 24 (VBUS sense), 25 (LED), 29 (VSYS/3). */
const PICO_GPIO_PIN: readonly number[] = Array.from({ length: 30 }, (_, g) => PICO_PIN_NAMES.indexOf(`GP${g}`) + 1);
const OUTPUTS = PICO_GPIO_PIN.filter((pin) => pin > 0);
const RUN = PICO_PIN_NAMES.indexOf('RUN') + 1;

const BOARD: BoardSpec = {
  name: 'Pico',
  pins: PICO_GPIO_PIN,
  reset: RUN,
  high: 1 << VBUS_SENSE,
  // Inputs 0–2 are GP26–28; 3 is VSYS through a divider of 3.
  analog: [26, 27, 28],
};

class PicoRun extends BoardRun {
  constructor(image: BoardImage) {
    super(image, BOARD);
  }

  /** They all start with a pull-down, so one without is one the program set up to read. */
  protected loose(): number {
    const { oe, up, down } = this.pins;
    return ~(oe | up | down);
  }
}

/** How the board looks to the circuit. */
export const PICO_MODEL: ChipModel = {
  family: 'RP2040',
  vcc: PICO_POWER.v3,
  gnd: PICO_POWER.gnd[7],
  inputs: [...OUTPUTS, RUN],
  outputs: OUTPUTS,
  // Schmitt inputs at 3.3 V.
  schmitt: { rise: 1.8, fall: 1.45 },
  // RUN has the chip's own pull-up to 3.3 V.
  bias: [{ pin: RUN, volts: () => 3.3, g: 1 / 50000 }],
  clocked: true,
  taps: true,
  rushes: true,
  ahead: true,
  eval(io, s) {
    stepBoard(io, s, OUTPUTS, (image) => new PicoRun(image));
  },
};
