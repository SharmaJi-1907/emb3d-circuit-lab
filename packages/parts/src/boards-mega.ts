// The Arduino Mega 2560: an Uno's pins, and a double row of 32 more along its short side.
import type { PartDef } from '@anu/contract';
import { AREF, drawn, gnd, IOREF, RESET, usb, V3, V5, VIN, type Pin } from './boards.ts';

const PWM = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 44, 45, 46];
/** What else a digital pin is, from Arduino's pinout. */
const ALSO: Readonly<Record<number, string>> = {
  0: 'RX: serial in',
  1: 'TX: serial out',
  2: 'interrupt',
  3: 'interrupt',
  13: 'the L light on the board',
  14: 'TX3',
  15: 'RX3',
  16: 'TX2',
  17: 'RX2',
  18: 'TX1, interrupt',
  19: 'RX1, interrupt',
  20: 'I2C SDA, interrupt',
  21: 'I2C SCL, interrupt',
  50: 'SPI MISO',
  51: 'SPI MOSI',
  52: 'SPI SCK',
  53: 'SPI SS',
};
const digital = (n: number): Pin => {
  const pwm = PWM.includes(n);
  const also = [...(pwm ? ['PWM'] : []), ...(ALSO[n] ? [ALSO[n]] : [])].join(', ');
  return [`d${n}`, `${pwm ? '~' : ''}D${n}`, also ? `D${n} (${also})` : `D${n}`];
};
const analog = (n: number): Pin => [`a${n}`, `A${n}`, `A${n} (analog input)`];
const from = (first: number, count: number, step: number, make: (n: number) => Pin): Pin[] => Array.from({ length: count }, (_, i) => make(first + i * step));
const also5 = (n: number): Pin => [`5v${n}`, '5V', '5V (joined to the other 5V pin)'];

const ORDER = [
  ...from(0, 54, 1, digital).map(([id]) => id),
  ...from(0, 16, 1, analog).map(([id]) => id),
  ...'5v 3v3 vin reset aref gnd1 gnd2 gnd3 gnd4 gnd5 ioref 5v2 5v3'.split(' '),
];

export const boardsMega: readonly PartDef[] = [
  {
    type: 'arduino-mega',
    name: 'Arduino Mega 2560',
    category: 'board',
    about: 'A bigger Arduino for programs that need more pins or more memory. It has 54 digital pins, 16 analog inputs and 4 serial ports, and works at 5 V.',
    words: ['arduino', 'mega', '2560', 'r3', 'board', 'microcontroller', 'mcu', 'atmega2560', 'avr', 'program', 'code', 'sketch'],
    prefix: 'MEGA',
    ...drawn(
      'MEGA',
      ORDER,
      [IOREF, RESET, V3, V5, gnd(1), gnd(2), VIN, null, ...from(0, 8, 1, analog), null, ...from(8, 8, 1, analog), null, also5(2), ...from(22, 16, 2, digital), gnd(4)],
      [AREF, gnd(3), ...from(13, 6, -1, digital), null, ...from(7, 8, -1, digital), null, ...from(14, 8, 1, digital), null, also5(3), ...from(23, 16, 2, digital), gnd(5)],
    ),
    body: { shape: 'board', mounts: 'beside', legs: [], size: [101, 53, 15] },
    props: usb,
    board: 'mega',
    trust: 'checked',
    sources: [
      { for: 'pins, their order and what else they are, 20 mA from one pin, 50 mA from 3.3V', title: 'Arduino Mega 2560 Rev3 pinout (A000067)', url: 'https://docs.arduino.cc/resources/pinouts/A000067-full-pinout.pdf' },
      { for: '7 to 12 V at VIN, IOREF joined to 5V; its size, measured on the drawing there to about 1 mm', title: 'Arduino Mega 2560 Rev3 datasheet (A000067)', url: 'https://docs.arduino.cc/resources/datasheets/A000067-datasheet.pdf' },
      { for: 'which port of the chip each pin is', title: 'ArduinoCore-avr, variants/mega/pins_arduino.h', url: 'https://github.com/arduino/ArduinoCore-avr/blob/master/variants/mega/pins_arduino.h' },
      {
        for: 'the chip: registers, interrupts, 256 KB for the program, 8 KB of memory, analog inputs of 10 bits',
        title: 'Microchip ATmega640/1280/1281/2560/2561 datasheet (DS40002211A)',
        url: 'https://ww1.microchip.com/downloads/aemDocuments/documents/OTH/ProductDocuments/DataSheets/ATmega640-1280-1281-2560-2561-Datasheet-DS40002211A.pdf',
      },
      {
        for: 'how the program runs',
        title: 'The avr8js simulator at 16 MHz, set up for the ATmega2560, inside the simulator engine (Bredbord). The program starts at once, without the wait of the bootloader. Left out: the amplifier in front of the analog inputs, and the pins of the chip that the board does not bring out',
      },
      { for: 'model only: a pin drives through 25 Ω, the 3.3 V pin has a regulator that can give 800 mA, and VIN goes through a regulator simulated as a 7805', title: 'The simulator engine (Bredbord). USB gives up to 500 mA, as in the USB 2.0 standard' },
    ],
  },
];
