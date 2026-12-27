// Arduino Mega 2560 R3, seen from above with the USB socket at the top. Lengths are millimetres.
// The pins, the outline and the holes are from Arduino's own board file, checked against its pinout and the Arduino core.
import type { BoardDef } from '@anu/contract';
import { ground, header, line, type PinFacts } from '../make.ts';
import type { BoardNotes } from '../notes.ts';

const [LEFT, RIGHT] = [2.54, 50.8];

/** What each digital pin is on the chip, and what it can do beside being a digital pin. */
const PINS: Readonly<Record<number, readonly [chip: string, ...can: string[]]>> = {
  0: ['PE0', 'RX (serial in)', 'PCINT8'],
  1: ['PE1', 'TX (serial out)'],
  2: ['PE4', 'PWM', 'interrupt INT4', 'OC3B'],
  3: ['PE5', 'PWM', 'interrupt INT5', 'OC3C'],
  4: ['PG5', 'PWM', 'OC0B'],
  5: ['PE3', 'PWM', 'OC3A', 'AIN1'],
  6: ['PH3', 'PWM', 'OC4A'],
  7: ['PH4', 'PWM', 'OC4B'],
  8: ['PH5', 'PWM', 'OC4C'],
  9: ['PH6', 'PWM', 'OC2B'],
  10: ['PB4', 'PWM', 'OC2A', 'PCINT4'],
  11: ['PB5', 'PWM', 'OC1A', 'PCINT5'],
  12: ['PB6', 'PWM', 'OC1B', 'PCINT6'],
  13: ['PB7', 'PWM', 'the L light on the board', 'OC0A', 'OC1C', 'PCINT7'],
  14: ['PJ1', 'TX of Serial3', 'PCINT10'],
  15: ['PJ0', 'RX of Serial3', 'PCINT9'],
  16: ['PH1', 'TX of Serial2'],
  17: ['PH0', 'RX of Serial2'],
  18: ['PD3', 'TX of Serial1', 'interrupt INT3'],
  19: ['PD2', 'RX of Serial1', 'interrupt INT2'],
  20: ['PD1', 'I2C SDA', 'interrupt INT1'],
  21: ['PD0', 'I2C SCL', 'interrupt INT0'],
  ...Object.fromEntries([0, 1, 2, 3, 4, 5, 6, 7].map((n) => [22 + n, [`PA${n}`, `AD${n}`] as const])),
  ...Object.fromEntries([7, 6, 5, 4, 3, 2, 1, 0].map((n, i) => [30 + i, [`PC${n}`, `A${n + 8} of outside memory`] as const])),
  38: ['PD7', 'T0'],
  39: ['PG2', 'ALE'],
  40: ['PG1', 'RD'],
  41: ['PG0', 'WR'],
  42: ['PL7'],
  43: ['PL6'],
  44: ['PL5', 'PWM', 'OC5C'],
  45: ['PL4', 'PWM', 'OC5B'],
  46: ['PL3', 'PWM', 'OC5A'],
  47: ['PL2', 'T5'],
  48: ['PL1', 'ICP5'],
  49: ['PL0', 'ICP4'],
  50: ['PB3', 'SPI MISO (CIPO)', 'PCINT3'],
  51: ['PB2', 'SPI MOSI (COPI)', 'PCINT2'],
  52: ['PB1', 'SPI SCK', 'PCINT1'],
  53: ['PB0', 'SPI SS', 'PCINT0'],
};

const WARNINGS: Readonly<Record<number, string>> = {
  0: 'Also the link to the computer over USB. A part connected here can stop uploads and the serial monitor.',
  1: 'Also the link to the computer over USB. A part connected here can stop uploads and the serial monitor.',
  13: 'Also works the L light on the board.',
  20: 'The same pin as SDA beside AREF. The board has a 10 kΩ pull-up resistor on it.',
  21: 'The same pin as SCL beside AREF. The board has a 10 kΩ pull-up resistor on it.',
  53: 'Keep it an output while you use SPI, also when another pin selects the part.',
};

/** 20 mA is what Arduino allows. 5.5 V is half a volt above the supply, the most the chip stands. */
const LIMITS = { volts: 5.5, amps: 0.02 } as const;

function digital(n: number, name?: string): PinFacts {
  const [chip, ...can] = PINS[n] ?? [];
  const warning = WARNINGS[n];
  return {
    id: `d${n}`,
    name: name ?? (can.includes('PWM') ? `~${n}` : `${n}`),
    kind: 'digital',
    functions: can.length ? can : ['digital pin'],
    ...(chip ? { chip } : {}),
    ...LIMITS,
    ...(warning ? { warning } : {}),
  };
}
/** The second place of an I2C pin, beside AREF as on the Uno. */
const again = (name: 'SDA' | 'SCL', n: 20 | 21): PinFacts => ({ ...digital(n, name), id: name.toLowerCase(), warning: `The same pin as ${n}.` });
const JTAG: Readonly<Record<number, string>> = { 4: 'TCK', 5: 'TMS', 6: 'TDO', 7: 'TDI' };
const analog = (n: number): PinFacts => ({
  id: `a${n}`,
  name: `A${n}`,
  kind: 'analog',
  functions: [`analog input ADC${n}`, `digital pin ${54 + n}`, ...(n >= 8 ? [`PCINT${n + 8}`] : []), ...(JTAG[n] ? [`JTAG ${JTAG[n]}`] : [])],
  chip: n < 8 ? `PF${n}` : `PK${n - 8}`,
  ...LIMITS,
});
const from = (first: number, last: number): number[] => Array.from({ length: Math.abs(last - first) + 1 }, (_, i) => first + (last > first ? i : -i));

const five = (id: string): PinFacts => ({ id, name: '5V', kind: 'power', functions: ['5 V out', '5 V in, when no other supply is connected'], volts: 5.5, amps: null, warning: 'Joined straight to the supply of the chip, with no regulator in between. Never give it more than 5 V.' });

const power = line(LEFT, 27.94, 'down', [
  { id: 'nc', name: 'NC', kind: 'other', functions: ['not connected'], volts: null, amps: null },
  { id: 'ioref', name: 'IOREF', kind: 'power', functions: ['tells a shield the voltage of the pins: 5 V'], volts: 5, amps: null, warning: 'Joined to 5V on the board. It is a reference, not a supply.' },
  { id: 'reset', name: 'RESET', kind: 'control', functions: ['reset: low starts the program again'], chip: 'RESET', volts: 5, amps: null },
  { id: '3v3', name: '3V3', kind: 'power', functions: ['3.3 V out'], volts: 3.3, amps: 0.05, warning: 'Gives 50 mA at most.' },
  five('5v'),
  ground(1),
  ground(2),
  { id: 'vin', name: 'VIN', kind: 'power', functions: ['7 to 12 V in', 'the voltage of the power jack, out'], volts: 12, amps: null, warning: '7 to 12 V. Less is not enough for a steady 5 V, and more heats the regulator.' },
]);
const lowAnalog = line(LEFT, 50.8, 'down', from(0, 7).map(analog));
const highAnalog = line(LEFT, 73.66, 'down', from(8, 15).map(analog));
const high = line(RIGHT, 18.796, 'down', [
  again('SCL', 21),
  again('SDA', 20),
  { id: 'aref', name: 'AREF', kind: 'other', functions: ['analog reference'], chip: 'AREF', volts: 5, amps: null, warning: 'Connect a voltage here (0 to 5 V) only after analogReference(EXTERNAL). Otherwise the chip can be damaged.' },
  ground(3),
  ...from(13, 8).map((n) => digital(n)),
]);
const low = line(RIGHT, 45.72, 'down', from(7, 0).map((n) => digital(n, { 0: 'RX0 0', 1: 'TX0 1' }[n])));
const serial = line(
  RIGHT,
  68.58,
  'down',
  from(14, 21).map((n, i) => digital(n, `${['TX3', 'RX3', 'TX2', 'RX2', 'TX1', 'RX1', 'SDA', 'SCL'][i]} ${n}`)),
);
/** The double row at the end: the even pins, and below them the odd ones. */
const even = line(RIGHT, 93.98, 'left', [five('5v2'), ...from(0, 15).map((i) => digital(22 + 2 * i)), ground(4)]);
const odd = line(RIGHT, 96.52, 'left', [five('5v3'), ...from(0, 15).map((i) => digital(23 + 2 * i)), ground(5)]);

export const board: BoardDef = {
  id: 'mega',
  name: 'Arduino Mega 2560 R3',
  about: 'The big brother of the Uno: 54 digital pins, 16 analog inputs, 4 serial ports and 8 times the memory. It works at 5 V, and most Uno shields fit.',
  build: 'arduino:avr:mega',
  virtual: 'program',
  size: [53.34, 101.6, 1.6],
  outline: [
    [0, 1],
    [0, 98.06],
    [1, 99.06],
    [2.54, 99.06],
    [5.08, 101.6],
    [37.846, 101.6],
    [40.386, 99.06],
    [51.816, 99.06],
    [53.34, 97.536],
    [53.34, 1],
    [52.34, 0],
    [1, 0],
  ],
  holes: [
    { x: 2.54, y: 13.97, d: 3.2 },
    { x: 50.8, y: 15.24, d: 3.2 },
    { x: 7.62, y: 66.04, d: 3.2 },
    { x: 35.56, y: 66.04, d: 3.2 },
    { x: 50.8, y: 90.17, d: 3.2 },
    { x: 2.54, y: 96.52, d: 3.2 },
  ],
  pins: [...power, ...lowAnalog, ...highAnalog, ...high, ...low, ...serial, ...even, ...odd],
  solids: [
    { at: [38.1, 1.535], height: 10.9, material: 'metal', name: 'USB socket (type B)', box: [11.8, 15.75] },
    { at: [7.798, 4.94], height: 11, material: 'plastic', name: 'Power jack (2.1 x 5.5 mm)', box: [8.99, 13.49] },
    { at: [28.346, 50.8], height: 1, material: 'chip', name: 'ATmega2560, the chip that runs the program', text: 'ATMEGA2560', textTurn: 90, box: [14, 14] },
    header('Header: power', power),
    header('Header: analog inputs A0 to A7', lowAnalog),
    header('Header: analog inputs A8 to A15', highAnalog),
    header('Header: pins 8 to 13, GND, AREF, SDA, SCL', high),
    header('Header: pins 0 to 7', low),
    header('Header: serial ports 1 to 3, and I2C', serial),
    header('Header: pins 22 to 53, 5V and GND', [...even, ...odd]),
    { at: [27.94, 64.897], height: 2.5, material: 'plastic', name: 'ICSP header of the chip (6 pins)', box: [7.62, 5.08] },
    { at: [46.228, 18.288], height: 2.5, material: 'plastic', name: 'ICSP header of the USB chip (6 pins)', box: [5.08, 7.62] },
    { at: [48.769, 6.223], height: 2, material: 'plastic', name: 'Reset button', box: [6, 6] },
    { at: [34.798, 19.939], height: 1, material: 'chip', name: 'ATmega16U2, the chip for USB', box: [5, 5] },
    { at: [26.035, 18.415], height: 3.5, material: 'metal', name: '16 MHz crystal of the USB chip', box: [4.57, 11.4] },
    { at: [14.605, 38.354], height: 1, material: 'metal', name: '16 MHz resonator, the clock of the chip', box: [3.2, 1.6] },
    { at: [17.78, 8.636], height: 1.6, material: 'chip', name: '5 V regulator (LD1117)', box: [6.5, 3.5] },
    { at: [25.171, 27.94], height: 1.1, material: 'chip', name: '3.3 V regulator (LP2985)', box: [1.6, 2.9] },
    { at: [21.336, 18.415], height: 1, material: 'chip', name: 'LMV358: works the L light and chooses between USB and the jack', box: [3, 3] },
    { at: [9.144, 18.415], height: 5.4, material: 'metal', name: 'Capacitor, 47 uF', round: 6.2 },
    { at: [9.144, 25.527], height: 5.4, material: 'metal', name: 'Capacitor, 47 uF', round: 6.2 },
    { at: [26.67, 4.445], height: 1, material: 'chip', name: 'USB fuse, 500 mA, resets itself', box: [4.5, 3.2] },
    { at: [42.164, 27.94], height: 0.8, material: 'white', name: 'L light, yellow: on when pin 13 is high', light: { from: 'd13', colour: 'yellow' }, box: [1.25, 2] },
    { at: [36.83, 76.2], height: 0.8, material: 'white', name: 'ON light, green: the board has power', light: { from: 'power', colour: 'green' }, box: [1.25, 2] },
    { at: [36.576, 27.94], height: 0.8, material: 'white', name: 'TX light, yellow: the board sends to the computer', box: [1.25, 2] },
    { at: [34.29, 27.94], height: 0.8, material: 'white', name: 'RX light, yellow: the computer sends to the board', box: [1.25, 2] },
  ],
  facts: [
    { name: 'Chip', value: 'ATmega2560, in a TQFP-100 case', source: 1 },
    { name: 'Clock', value: '16 MHz, from a ceramic resonator', source: 1 },
    { name: 'Program memory', value: '256 KB flash. 253952 bytes are free for the program, the rest holds the bootloader', source: 5 },
    { name: 'Working memory', value: '8 KB SRAM', source: 4 },
    { name: 'Kept memory', value: '4 KB EEPROM', source: 4 },
    { name: 'Voltage of the pins', value: '5 V', group: 'electrical', source: 1 },
    { name: 'Current of one pin', value: '20 mA at most. The chip is damaged above 40 mA', group: 'limits', source: 0 },
    { name: 'Current of all pins together', value: '200 mA at most through a supply pin of the chip', group: 'limits', source: 4 },
    { name: '3.3 V pin', value: '50 mA at most', group: 'limits', source: 0 },
    { name: 'Supply', value: 'USB, or 7 to 12 V at the power jack or VIN', group: 'electrical', source: 2 },
    { name: 'USB fuse', value: '500 mA, resets itself (MF-MSMF050-2)', group: 'electrical', source: 1 },
    { name: 'Regulators', value: 'LD1117 for 5 V, LP2985 for 3.3 V', group: 'electrical', source: 1 },
    { name: 'Digital pins', value: '54 (0 to 53). PWM on 2 to 13 and 44 to 46. Interrupts on 2, 3 and 18 to 21', source: 3 },
    { name: 'Analog inputs', value: '16 (A0 to A15)', source: 0 },
    { name: 'Serial', value: '4 ports: 0 and 1 (shared with USB), Serial1 on 18 and 19, Serial2 on 16 and 17, Serial3 on 14 and 15', source: 0 },
    { name: 'I2C', value: '20 (SDA) and 21 (SCL), also at the SDA and SCL pins. Not on A4 and A5 as on the Uno', source: 0 },
    { name: 'SPI', value: '50 (MISO), 51 (MOSI), 52 (SCK) and 53 (SS), also at the ICSP header. Not on 10 to 13 as on the Uno', source: 0 },
    { name: 'Light on the board', value: 'L, on pin 13', source: 0 },
    { name: 'USB', value: 'type B socket, through an ATmega16U2 chip', source: 1 },
    { name: 'Size', value: '101.6 x 53.34 mm', group: 'package', source: 1 },
    { name: 'Holes', value: '6 holes of 3.2 mm', group: 'package', source: 1 },
  ],
  warnings: [
    'Keep each pin at or below 20 mA. 40 mA is the limit of the chip: more can damage it for good.',
    'A pin takes 0 to 5 V only. More than 0.5 V above the supply, or less than -0.5 V, can damage the chip.',
    'The 3.3 V pin gives 50 mA at most.',
    'Pins 0 (RX) and 1 (TX) are also the link to the computer over USB. Serial1, Serial2 and Serial3 are free.',
    'I2C and SPI are on other pins than on the Uno. A shield that uses A4, A5 or 10 to 13 for them does not work here.',
    'The power jack and VIN take 7 to 12 V.',
  ],
  page: 'https://docs.arduino.cc/hardware/mega-2560/',
  sources: [
    { for: 'the name, order and chip pin of every header pin and what it can do; 20 mA for one pin, 50 mA from the 3.3 V pin', title: 'Arduino MEGA 2560 Rev3 full pinout (A000067), updated 16 Dec 2020', url: 'https://docs.arduino.cc/resources/pinouts/A000067-full-pinout.pdf' },
    { for: 'the outline, the holes and where every pin and part is; part numbers; the colours of the lights; headers 8.5 mm high; IOREF joined to 5V; the pull-up resistors of I2C; the USB fuse', title: 'Arduino MEGA 2560 Rev3 CAD files, MEGA2560_Rev3e.brd (Eagle board file, CC BY-SA 4.0)', url: 'https://docs.arduino.cc/hardware/mega-2560/' },
    { for: '7 to 12 V at VIN and at the jack', title: 'Arduino MEGA 2560 Rev3 datasheet (A000067)', url: 'https://docs.arduino.cc/resources/datasheets/A000067-datasheet.pdf' },
    { for: 'second check of the chip pin of every Arduino pin; the PWM pins (0 and 1 are none, though the pinout marks them), the interrupt pins, I2C and SPI', title: 'ArduinoCore-avr, variants/mega/pins_arduino.h', url: 'https://github.com/arduino/ArduinoCore-avr/blob/master/variants/mega/pins_arduino.h' },
    { for: 'limits that must never be passed: 40 mA for one pin, 200 mA for a supply pin, 0.5 V above the supply on a pin; memory', title: 'Microchip ATmega640/1280/1281/2560/2561 datasheet (2549)', url: 'https://ww1.microchip.com/downloads/en/devicedoc/atmel-2549-8-bit-avr-microcontroller-atmega640-1280-1281-2560-2561_datasheet.pdf' },
    { for: 'room for the program: 253952 bytes', title: 'ArduinoCore-avr, boards.txt (mega)', url: 'https://github.com/arduino/ArduinoCore-avr/blob/master/boards.txt' },
    { for: 'AREF takes 0 to 5 V only, and only after analogReference(EXTERNAL)', title: 'Arduino language reference, analogReference()', url: 'https://docs.arduino.cc/language-reference/en/functions/analog-io/analogReference/' },
  ],
};

/** Shown to the user beside the board. */
export const notes: BoardNotes = {
  colour: 'teal',
  estimated: [
    'The board is drawn 1.6 mm thick, the usual thickness. Arduino does not state it.',
    'The heights of the parts are usual sizes for such parts, not measured: USB socket 10.9 mm, power jack 11 mm, capacitors 5.4 mm, crystal 3.5 mm, reset button 2 mm, the small chips and lights about 1 mm.',
    'The two ICSP headers are a usual 2.54 mm pin header: the plastic part is 2.5 mm high.',
    'Three corners of the real board are rounded by 1 mm. They are drawn as straight cuts.',
    'The words on the chip run the way its first pin lies in the board file. No photo was used.',
  ],
};
