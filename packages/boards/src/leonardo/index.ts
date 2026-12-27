// Arduino Leonardo, seen from above with the USB socket at the top. Lengths are millimetres.
// The pins, the outline and the holes are from Arduino's own board file (Rev3d), checked against its pinout and the Arduino core.
import type { BoardDef } from '@anu/contract';
import { AREF, CHIP_FACTS, CHIP_SOURCES, CHIP_WARNINGS, FIVE, io, RESET, THREE } from '../chips/atmega32u4.ts';
import { ground, header, line } from '../make.ts';
import type { BoardNotes } from '../notes.ts';

const [LEFT, RIGHT] = [2.54, 50.8];

const power = line(LEFT, 27.94, 'down', [
  { id: 'nc', name: 'NC', kind: 'other', functions: ['not connected'], volts: null, amps: null },
  { id: 'ioref', name: 'IOREF', kind: 'power', functions: ['tells a shield the voltage of the pins: 5 V'], volts: 5, amps: null, warning: 'Joined to 5V on the board. It is a reference, not a supply.' },
  { ...RESET, id: 'reset', name: 'RESET' },
  THREE,
  FIVE,
  ground(1),
  ground(2),
  { id: 'vin', name: 'VIN', kind: 'power', functions: ['7 to 12 V in', 'the voltage of the power jack, out'], volts: 12, amps: null, warning: '7 to 12 V. Less is not enough for a steady 5 V, and more heats the regulator.' },
]);
const analog = line(LEFT, 50.8, 'down', ['A0', 'A1', 'A2', 'A3', 'A4', 'A5'].map((name) => io(name.toLowerCase(), name)));
const high = line(RIGHT, 18.796, 'down', [
  io('scl', 'SCL', 'd3', 'The same pin as 3.'),
  io('sda', 'SDA', 'd2', 'The same pin as 2.'),
  { ...AREF, id: 'aref', name: 'AREF' },
  ground(3),
  io('d13', '~13'),
  io('d12', '12'),
  io('d11', '~11'),
  io('d10', '~10'),
  io('d9', '~9'),
  io('d8', '8'),
]);
const low = line(RIGHT, 45.72, 'down', [io('d7', '7'), io('d6', '~6'), io('d5', '~5'), io('d4', '4'), io('d3', '~3'), io('d2', '2'), io('d1', 'TX 1'), io('d0', 'RX 0')]);

const FIRST = CHIP_SOURCES.length;

export const board: BoardDef = {
  id: 'leonardo',
  name: 'Arduino Leonardo',
  about: 'As large as an Uno, but its ATmega32U4 chip speaks USB itself, so it can act as a keyboard or a mouse. 5 V pins, 20 of them digital, 12 of them analog inputs too.',
  build: 'arduino:avr:leonardo',
  virtual: 'information',
  size: [53.34, 68.58, 1.6],
  outline: [
    [0, 1],
    [0, 65.04],
    [1, 66.04],
    [2.54, 66.04],
    [5.08, 68.58],
    [37.846, 68.58],
    [40.386, 66.04],
    [51.816, 66.04],
    [53.34, 64.516],
    [53.34, 1],
    [52.34, 0],
    [1, 0],
  ],
  holes: [
    { x: 35.56, y: 66.04, d: 3.2 },
    { x: 7.62, y: 66.04, d: 3.2 },
    { x: 50.8, y: 15.24, d: 3.2 },
    { x: 2.54, y: 13.97, d: 3.2 },
  ],
  pins: [...power, ...analog, ...high, ...low],
  solids: [
    { at: [38.1, 1.7], height: 2.6, material: 'metal', name: 'USB socket (Micro-B)', box: [7.12, 5.08] },
    { at: [7.798, 4.94], height: 11, material: 'plastic', name: 'Power jack (2.1 x 5.5 mm)', box: [8.99, 13.49] },
    { at: [16.51, 46.99], height: 1, material: 'chip', name: 'ATmega32U4, the chip that runs the program and speaks USB', text: 'ATMEGA32U4', textTurn: 270, box: [10, 10] },
    header('Header: power', power),
    header('Header: analog inputs A0 to A5', analog),
    header('Header: pins 8 to 13, GND, AREF, SDA, SCL', high),
    header('Header: pins 0 to 7', low),
    { at: [27.94, 64.897], height: 2.5, material: 'plastic', name: 'ICSP header (6 pins). SPI is only here', box: [7.62, 5.08] },
    { at: [49.403, 6.35], height: 2, material: 'plastic', name: 'Reset button', box: [5.78, 5.96] },
    { at: [28.575, 48.895], height: 0.8, material: 'metal', name: '16 MHz crystal, the clock of the chip', box: [3.21, 2.5] },
    { at: [17.145, 16.51], height: 1.6, material: 'chip', name: '5 V regulator (NCP1117)', box: [6.55, 3.56] },
    { at: [17.145, 24.765], height: 1.1, material: 'chip', name: '3.3 V regulator (LP2985)', box: [2.9, 1.6] },
    { at: [34.29, 20.955], height: 1, material: 'chip', name: 'LMV358: works the L light and chooses between USB and the jack', box: [3, 3] },
    { at: [43.815, 12.7], height: 1, material: 'chip', name: 'USB fuse, 500 mA, resets itself', box: [3.2, 2.94] },
    { at: [7.62, 17.78], height: 1.9, material: 'metal', name: 'Capacitor, 10 uF', box: [2.8, 3.5] },
    { at: [7.62, 25.4], height: 1.9, material: 'metal', name: 'Capacitor, 10 uF', box: [2.8, 3.5] },
    { at: [16.51, 4.445], height: 0.8, material: 'white', name: 'ON light, green: the board has power', light: { from: 'power', colour: 'green' }, box: [1.25, 2] },
    { at: [20.32, 4.445], height: 0.8, material: 'white', name: 'L light, yellow: on when pin 13 is high', light: { from: 'd13', colour: 'yellow' }, box: [1.25, 2] },
    { at: [24.13, 4.445], height: 0.8, material: 'white', name: 'TX light, yellow: the board sends to the computer', box: [1.25, 2] },
    { at: [27.94, 4.445], height: 0.8, material: 'white', name: 'RX light, yellow: the computer sends to the board', box: [1.25, 2] },
  ],
  facts: [
    { name: 'Chip', value: 'ATmega32U4, in a 44-pin case', source: FIRST },
    ...CHIP_FACTS,
    { name: 'SPI', value: 'only at the ICSP header, not on pins 10 to 13 as on the Uno', source: FIRST },
    { name: 'Supply', value: 'USB, or 7 to 12 V at the power jack or VIN', group: 'electrical', source: FIRST + 1 },
    { name: 'USB fuse', value: '500 mA, resets itself (MF-MSMF050-2)', group: 'electrical', source: FIRST },
    { name: 'Regulators', value: 'NCP1117 for 5 V, LP2985 for 3.3 V', group: 'electrical', source: FIRST },
    { name: 'Light on the board', value: 'L, on pin 13', source: 1 },
    { name: 'USB socket', value: 'Micro-B', group: 'package', source: FIRST },
    { name: 'Size', value: '68.58 x 53.34 mm', group: 'package', source: FIRST },
    { name: 'Holes', value: '4 holes of 3.2 mm', group: 'package', source: FIRST },
    { name: 'Weight', value: '20 g', group: 'package', source: FIRST + 1 },
  ],
  warnings: [
    ...CHIP_WARNINGS,
    'SPI is only at the ICSP header. A shield that looks for it on pins 11, 12 and 13 does not work here.',
    'The power jack and VIN take 7 to 12 V.',
  ],
  page: 'https://docs.arduino.cc/hardware/leonardo/',
  sources: [
    ...CHIP_SOURCES,
    { for: 'the outline, the holes and where every pin and part is; the words printed beside the pins; part numbers; the colours of the lights; headers 8.5 mm high; IOREF joined to 5V; where SPI goes; the USB fuse', title: 'Arduino Leonardo CAD files, Leonardo_Rev3d.brd and .sch (Eagle, CC BY-SA 4.0)', url: 'https://docs.arduino.cc/static/fd50e8f3be44a3217bbfd5d123295bdf/A000057-cad-files.zip' },
    { for: '7 to 12 V in, memory, 20 digital pins, 12 analog inputs, 7 PWM pins, the light on pin 13, 20 g; it recommends only 10 mA for one pin', title: 'Arduino Leonardo, tech specs', url: 'https://docs.arduino.cc/hardware/leonardo/' },
    { for: 'second check of the distances between the header pins and of the outline, which are the same as on the Uno', title: 'KiCad footprint library, Module.pretty/Arduino_UNO_R3.kicad_mod', url: 'https://gitlab.com/kicad/libraries/kicad-footprints/-/blob/master/Module.pretty/Arduino_UNO_R3.kicad_mod' },
  ],
};

/** Shown to the user beside the board. */
export const notes: BoardNotes = {
  colour: 'teal',
  estimated: [
    'The board is drawn 1.6 mm thick, the usual thickness. Arduino does not state it.',
    'The heights of the parts are usual sizes for such parts, not measured: USB socket 2.6 mm, power jack 11 mm, reset button 2 mm, capacitors 1.9 mm, the chips and lights about 1 mm.',
    'The ICSP header is a usual 2.54 mm pin header: the plastic part is 2.5 mm high.',
    'Which way the words on the chip run is worked out from where its pin 1 is.',
    'Three corners of the real board are rounded by 1 mm. They are drawn as straight cuts.',
    'Arduino gives two currents for one pin: 20 mA at most on its pinout, 10 mA in its tech specs. The first is used here.',
    'The board is drawn in the blue-green of Arduino\'s own boards. Copies come in other colours.',
  ],
};
