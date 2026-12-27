// Fails to compile when index.d.ts says something the engine doesn't.
import * as engine from './engine/sim/simulator';
import * as generator from './engine/generator';
import type { ActiveBuzzer } from './engine/sim/modules/buzzer';
import type { Lcd1602I2c } from './engine/sim/modules/lcd1602-i2c';
import type { Max7219 } from './engine/sim/modules/max7219';
import type { Motor } from './engine/sim/modules/motor';
import type { Pixels } from './engine/sim/modules/pixels';
import type { Servo } from './engine/sim/modules/servo';
import type { Sounder } from './engine/sim/modules/sounders';
import type { Ssd1306 } from './engine/sim/modules/ssd1306';
import type { Stepper } from './engine/sim/modules/stepper';
import type { Tm1637 } from './engine/sim/modules/tm1637';
import * as arduino from './engine/sim/arduino';
import * as chips from './engine/sim/avr-chips';
import * as roms from './engine/roms';
import * as clock from './engine/sim/modules/ds3231';
import * as esp32 from './engine/sim/esp32/core';
import * as pico from './engine/sim/pico/core';
import type * as told from './index.js';

export const simulator: new () => told.Simulator = engine.Simulator;
export const ohms: typeof told.GENERATOR_OHMS = generator.GENERATOR_OHMS;
export const parse: typeof told.parseFirmwareHex = arduino.parseFirmwareHex;
export const avrs: (typeof told.ATMEGA2560)[] = [chips.ATMEGA2560, chips.ATMEGA328P];
export const encode: typeof told.encodeBytes = roms.encodeBytes;
export const flash: typeof told.PICO_FLASH = pico.PICO_FLASH;
export const wall: typeof told.setWallClock = clock.setWallClock;
export const madePico: typeof told.makePico = pico.makePico;
export const madeEsp32: typeof told.makeEsp32 = esp32.makeEsp32;

type Fits<Real extends Told, Told> = Real;
export type Models = [
  Fits<ActiveBuzzer, told.ActiveBuzzer>,
  Fits<Lcd1602I2c, told.Lcd1602I2c>,
  Fits<Max7219, told.Max7219>,
  Fits<Motor, told.Motor>,
  Fits<Pixels, told.Pixels>,
  Fits<Servo, told.Servo>,
  Fits<Sounder, told.Sounder>,
  Fits<Ssd1306, told.Ssd1306>,
  Fits<Stepper, told.Stepper>,
  Fits<Tm1637, told.Tm1637>,
];
