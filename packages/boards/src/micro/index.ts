// Arduino Micro, seen from above with the USB socket at the top. Lengths are millimetres.
// The pins, the outline and the holes are from Arduino's own board file (Rev1j), checked against its pinout and the Arduino core.
import type { BoardDef } from '@anu/contract';
import { AREF, CHIP_FACTS, CHIP_SOURCES, CHIP_WARNINGS, FIVE, io, RESET, THREE } from '../chips/atmega32u4.ts';
import { ground, line, strip, type PinFacts } from '../make.ts';
import type { BoardNotes } from '../notes.ts';

const [LEFT, RIGHT, FIRST_PIN, THICK] = [1.27, 16.51, 3.81, 1.6];
const nc = (n: number): PinFacts => ({ id: `nc${n}`, name: 'NC', kind: 'other', functions: ['not connected'], volts: null, amps: null });

const left = line(LEFT, FIRST_PIN, 'down', [
  io('d13', '~D13'),
  THREE,
  { ...AREF, id: 'aref', name: 'REF' },
  ...['A0', 'A1', 'A2', 'A3', 'A4', 'A5'].map((name) => io(name.toLowerCase(), name)),
  nc(1),
  nc(2),
  FIVE,
  { ...RESET, id: 'reset' },
  ground(1),
  { id: 'vin', name: 'VIN', kind: 'power', functions: ['7 to 12 V in'], volts: 12, amps: null, warning: 'Arduino\'s tech specs say 7 to 12 V, its pinout says 6 to 9 V. With 7 to 9 V you are safe either way, and the small regulator stays cooler.' },
  io('d14', 'MISO'),
  io('d15', 'SCK'),
]);
const right = line(RIGHT, FIRST_PIN, 'down', [
  io('d12', 'D12'),
  io('d11', '~D11'),
  io('d10', '~D10'),
  io('d9', '~D9'),
  io('d8', 'D8'),
  io('d7', 'D7'),
  io('d6', '~D6'),
  io('d5', '~D5'),
  io('d4', 'D4'),
  io('d3', '~D3'),
  io('d2', 'D2'),
  ground(2),
  { ...RESET, id: 'reset2', warning: 'The same pin as the other RST.' },
  io('d0', 'RX'),
  io('d1', 'TX'),
  io('d17', 'SS'),
  io('d16', 'MOSI'),
]);

const FIRST = CHIP_SOURCES.length;

export const board: BoardDef = {
  id: 'micro',
  name: 'Arduino Micro',
  about: 'The Leonardo made small, for a breadboard. Its ATmega32U4 chip speaks USB itself, so it can act as a keyboard or a mouse. 5 V pins.',
  build: 'arduino:avr:micro',
  virtual: 'information',
  size: [17.78, 48.26, THICK],
  holes: [
    { x: 1.27, y: 1.27, d: 1.2 },
    { x: 16.51, y: 1.27, d: 1.2 },
    { x: 1.27, y: 46.99, d: 1.2 },
    { x: 16.51, y: 46.99, d: 1.2 },
  ],
  pins: [...left, ...right],
  solids: [
    { at: [8.89, 1.7], height: 2.6, material: 'metal', name: 'USB socket (Micro-B)', box: [7.12, 5.08] },
    { at: [8.89, 21.59], height: 0.9, angle: 45, material: 'chip', name: 'ATmega32U4, the chip that runs the program and speaks USB', text: 'ATMEGA32U4', textTurn: 315, box: [7, 7] },
    { at: [5.08, 43.18], height: 2.5, material: 'plastic', name: 'ICSP header (6 pins)', box: [5.08, 7.62] },
    { at: [11.557, 43.053], height: 2, material: 'plastic', name: 'Reset button', box: [4, 5.7] },
    { at: [13.462, 29.845], height: 0.8, material: 'metal', name: '16 MHz crystal, the clock of the chip', box: [2.5, 3.21] },
    { at: [5.207, 33.401], height: 1.9, material: 'metal', name: 'Capacitor, 22 uF', box: [2.8, 3.5] },
    { at: [8.89, 13.97], height: 0.8, material: 'white', name: 'L light, green: on when pin 13 is high', light: { from: 'd13', colour: 'green' }, box: [2, 1.25] },
    { at: [13.208, 33.655], height: 0.8, material: 'white', name: 'TX light, yellow: the board sends to the computer', box: [2, 1.25] },
    { at: [13.208, 35.56], height: 0.8, material: 'white', name: 'RX light, yellow: the computer sends to the board', light: { from: 'd17', colour: 'yellow' }, box: [2, 1.25] },
    { at: [8.89, 2.921], z: -2.4, height: 0.8, material: 'white', name: 'ON light, blue: the board has power (under the board)', light: { from: 'power', colour: 'blue' }, box: [2, 1.25] },
    { at: [10.287, 34.163], z: -3.2, height: 1.6, material: 'chip', name: '5 V regulator, NCP1117 (under the board)', box: [3.56, 6.55] },
    { at: [4.572, 4.699], z: -2.7, height: 1.1, material: 'chip', name: '3.3 V regulator, LP2985 (under the board)', box: [2.9, 1.6] },
    { at: [12.573, 13.081], z: -2.6, height: 1, material: 'chip', name: 'USB fuse, 500 mA, resets itself (under the board)', box: [3.2, 2.94] },
    strip('Pin strip: D13 to SCK', THICK, left),
    strip('Pin strip: D12 to MOSI', THICK, right),
  ],
  facts: [
    { name: 'Chip', value: 'ATmega32U4, in a flat 44-pin case (QFN) of 7 x 7 mm', source: FIRST + 1 },
    ...CHIP_FACTS,
    { name: 'SPI', value: 'SS, MOSI, MISO and SCK have their own pins (17, 16, 14 and 15), also at the ICSP header', source: FIRST },
    { name: 'Supply', value: 'USB, or 7 to 12 V at VIN', group: 'electrical', source: FIRST + 2 },
    { name: 'USB fuse', value: '500 mA, resets itself (MF-MSMF050-2)', group: 'electrical', source: FIRST + 1 },
    { name: 'Regulators', value: 'NCP1117 for 5 V, LP2985 for 3.3 V, both under the board', group: 'electrical', source: FIRST + 1 },
    { name: 'Light on the board', value: 'L, on pin 13', source: 1 },
    { name: 'USB socket', value: 'Micro-B', group: 'package', source: FIRST + 1 },
    { name: 'Size', value: '48.26 x 17.78 mm, without the USB socket', group: 'package', source: FIRST + 1 },
    { name: 'Pin rows', value: '2 rows of 17 pins, 15.24 mm apart, for a breadboard', group: 'package', source: FIRST + 1 },
    { name: 'Weight', value: '13 g', group: 'package', source: FIRST + 2 },
  ],
  warnings: [
    ...CHIP_WARNINGS,
    'SPI has its own pins beside the ICSP header. It is not on pins 10 to 13 as on the Uno and the Nano.',
    'SS (pin 17) also works the RX light on the board.',
    'VIN takes 7 to 12 V. Better stay at 7 to 9 V: the regulator is small.',
  ],
  page: 'https://docs.arduino.cc/hardware/micro/',
  sources: [
    ...CHIP_SOURCES,
    { for: 'the name, order and chip pin of every pin; their functions; 50 mA from the 3.3 V pin; it says 6 to 9 V at VIN, and 40 mA for one pin, which is where the chip breaks', title: 'Arduino Micro full pinout (A000053), updated 10 Nov 2020', url: 'https://docs.arduino.cc/resources/pinouts/A000053-full-pinout.pdf' },
    { for: 'the outline, the holes and where every pin and part is; the words printed beside the pins; part numbers; the colours of the lights; which parts are under the board', title: 'Arduino Micro CAD files, Micro_Rev1j.brd and .sch (Eagle, CC BY-SA 4.0)', url: 'https://docs.arduino.cc/static/fbaf4379bdbabd0510bf198934d2d6c8/A000053-cad-files.zip' },
    { for: '7 to 12 V in, memory, 20 digital pins, 12 analog inputs, 7 PWM pins, the light on pin 13, 48 x 18 mm, 13 g; it recommends only 10 mA for one pin', title: 'Arduino Micro, tech specs', url: 'https://docs.arduino.cc/hardware/micro/' },
  ],
};

/** Shown to the user beside the board. */
export const notes: BoardNotes = {
  colour: 'teal',
  estimated: [
    'The board is drawn 1.6 mm thick, the usual thickness. Arduino does not state it.',
    'The heights of the parts are usual sizes for such parts, not measured: USB socket 2.6 mm, reset button 2 mm, capacitor 1.9 mm, the chips and lights about 1 mm.',
    'The plastic of the pin strips and of the ICSP header is drawn about 2.5 mm high, as on a usual pin header.',
    'Which way the words on the chip run is worked out from where its pin 1 is.',
    'Arduino gives three currents for one pin of this chip: 40 mA on the older pinout of the Micro, 20 mA on the newer one of the Leonardo, 10 mA in its tech specs. 20 mA is used here.',
    'The board is drawn in the blue-green of Arduino\'s own boards. Copies come in other colours.',
  ],
};
