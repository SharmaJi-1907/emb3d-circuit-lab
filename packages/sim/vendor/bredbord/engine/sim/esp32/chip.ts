// An ESP32 board, a NodeMCU-32S, in the circuit (see board/run.ts for how a board runs in one). The core is esp32sim's.

import { ESP32_PIN_NAMES, ESP32_POWER } from '../../parts';
import type { BoardImage, BoardSpec } from '../board/core';
import { BoardRun, stepBoard } from '../board/run';
import type { ChipModel } from '../chips';
import { ESP32_ANALOG, ESP32_GPIOS, type Esp32Core } from './core';

/** Header pin (1–38) of each bit of the core's masks. */
const PINS = ESP32_GPIOS.map((gpio) => ESP32_PIN_NAMES.findIndex((name) => name.split('/')[0] === `P${gpio}`) + 1);
const pinOf = (gpio: number): number => PINS[ESP32_GPIOS.indexOf(gpio)];
const OUTPUTS = ESP32_GPIOS.filter((gpio) => gpio < 34).map(pinOf);
const EN = ESP32_PIN_NAMES.indexOf('EN') + 1;
const GND = ESP32_POWER.gnd[2];
/** The pins with a converter to put a voltage on them, and what's in the way of it, ohms. */
const DACS = [25, 26].map((gpio) => ESP32_GPIOS.indexOf(gpio));
const DAC_OHMS = 100;

const BOARD: BoardSpec = {
  name: 'ESP32',
  pins: PINS,
  reset: EN,
  high: 0,
  analog: ESP32_ANALOG.map((gpio) => ESP32_GPIOS.indexOf(gpio)),
};

class Esp32Run extends BoardRun {
  constructor(image: BoardImage) {
    super(image, BOARD);
  }

  protected loose(): number {
    return (this.x as Esp32Core).loose();
  }

  protected override volt(bit: number, volts: number): void {
    const dac = DACS.indexOf(bit);
    if (dac < 0) return;
    if (Number.isNaN(volts)) this.io.join?.(dac, 0);
    else this.io.join?.(dac, 1 / DAC_OHMS, volts);
  }
}

/** How the board looks to the circuit. */
export const ESP32_MODEL: ChipModel = {
  family: 'ESP32',
  vcc: ESP32_POWER.v3,
  gnd: GND,
  inputs: [...PINS, EN],
  outputs: OUTPUTS,
  schmitt: { rise: 1.8, fall: 1.45 },
  // The board's own resistors: EN and the BOOT button's pin are held high.
  bias: [EN, pinOf(0)].map((pin) => ({ pin, volts: () => 3.3, g: 1 / 12000 })),
  joins: DACS.map((bit) => [PINS[bit], GND] as const),
  clocked: true,
  taps: true,
  rushes: true,
  ahead: true,
  eval(io, s) {
    stepBoard(io, s, OUTPUTS, (image) => new Esp32Run(image));
  },
};
