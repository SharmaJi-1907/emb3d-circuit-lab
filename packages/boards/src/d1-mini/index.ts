// LOLIN (Wemos) D1 mini V3.1.0, seen from above with the antenna at the top, as on the maker's pictures. Lengths are millimetres.
// This version has D0 to D8 printed on it, as the older ones have. The newer V4.0.0 has USB-C and prints the numbers of the chip,
// with every pin in the same place: so the outline and the pins are from the maker's drawing of V4.0.0, the only one with sizes.
import type { BoardDef } from '@anu/contract';
import { A0, CHIP, CORE, FACTS, gpio, RST, WARNINGS } from '../chips/esp8266.ts';
import { ground, line, quarter, strip } from '../make.ts';
import type { BoardNotes } from '../notes.ts';

const [WIDE, LONG, THICK] = [25.4, 34.3, 1];
const [LEFT, RIGHT, FIRST] = [1.27, 24.13, 7.71];

const left = line(LEFT, FIRST, 'down', [
  RST,
  A0,
  gpio(16, 'D0'),
  gpio(14, 'D5'),
  gpio(12, 'D6'),
  gpio(13, 'D7'),
  gpio(15, 'D8'),
  { id: '3v3', name: '3V3', kind: 'power', functions: ['3.3 V out'], volts: 3.6, amps: null, warning: 'The supply of the chip itself: 3.6 V at most. Never connect 5 V here.' },
]);
const right = line(RIGHT, FIRST, 'down', [
  gpio(1, 'TX'),
  gpio(3, 'RX'),
  gpio(5, 'D1'),
  gpio(4, 'D2'),
  gpio(0, 'D3'),
  gpio(2, 'D4', 'the blue light on the board: low switches it on'),
  ground(1),
  { id: '5v', name: '5V', kind: 'power', functions: ['5 V in', 'the 5 V of USB, out'], volts: null, amps: null, warning: 'Use 5 V. The maker names no limit for this pin.' },
]);

export const board: BoardDef = {
  id: 'd1-mini',
  name: 'LOLIN (Wemos) D1 mini',
  about: 'A very small Wi-Fi board with the ESP8266 and 11 pins that work at 3.3 V. Many small boards ("shields") fit on top of it.',
  build: 'esp8266:esp8266:d1_mini',
  virtual: 'information',
  size: [WIDE, LONG, THICK],
  outline: [
    ...quarter(4, 4, 4, 180),
    ...quarter(WIDE - 4, 4, 4, 270),
    ...quarter(WIDE - 1, LONG - 1, 1, 0),
    // The USB socket sits in a gap of the edge.
    [18.2, LONG],
    [18.2, 33.2],
    [9, 33.2],
    [9, LONG],
    ...quarter(2.9, LONG - 1, 1, 90),
    // The step beside the reset button.
    [1.9, 27.5],
    [0, 26.6],
  ],
  holes: [
    { x: 2.8, y: 3.3, d: 2.2 },
    { x: 22.4, y: 31.3, d: 2.4 },
  ],
  pins: [...left, ...right],
  solids: [
    { at: [14, 2.8], height: 0.04, material: 'copper', name: 'Antenna, printed on the board. Keep metal away from it', box: [14.4, 5] },
    { at: [12.35, 12.8], height: 0.9, angle: 45, textTurn: 45, material: 'chip', name: 'ESP8266EX, the chip that runs the program', text: 'ESP8266EX', box: [5, 5] },
    { at: [18.2, 9.3], height: 0.8, angle: 37, material: 'metal', name: '26 MHz crystal, the clock of the chip', box: [3.2, 2.5] },
    { at: [18, 22.1], height: 1.8, material: 'chip', name: 'Flash memory, 4 MB', box: [5.3, 5.3] },
    { at: [5.85, 20.7], height: 1.1, material: 'chip', name: '3.3 V regulator (ME6211)', box: [2.9, 1.6] },
    { at: [9.25, 22.4], height: 0.9, material: 'chip', name: 'Two transistors: they start the board for an upload', box: [1.3, 2] },
    { at: [10.35, 25.7], height: 1, material: 'chip', name: 'Diode between USB and 5V', box: [2.5, 1.4] },
    { at: [6.1, 25.6], height: 0.6, material: 'chip', name: 'Fuse, 0.5 A', box: [2.4, 1.3] },
    { at: [8.6, 18.75], height: 0.6, material: 'white', name: 'Blue light: LED_BUILTIN, on when pin D4 is low', light: { from: 'gpio2', colour: 'blue' }, box: [1.6, 0.8] },
    { at: [13.65, 30.9], height: 2.6, material: 'metal', name: 'USB socket (Micro-B)', box: [7.5, 5.8] },
    { at: [3.1, 30.7], height: 1.6, material: 'plastic', name: 'RESET button: starts the program again', box: [2.3, 4.6] },
    { at: [10.2, 21.7], z: -2.7, height: 1.6, material: 'chip', name: 'CH340C, the chip for USB (under the board)', text: 'CH340C', box: [3.9, 9.9] },
    strip('Pin strip: RST to 3V3', THICK, left),
    strip('Pin strip: TX to 5V', THICK, right),
  ],
  facts: [
    { name: 'Chip', value: 'ESP8266EX, straight on the board', source: 2 },
    { name: 'Program memory', value: '4 MB flash', source: 2 },
    ...FACTS,
    { name: 'Analog input', value: '1: A0, 10 bits, 0 to 3.2 V through two resistors (220 and 100 kilohm)', source: 3 },
    { name: 'Header pins', value: '16: 11 GPIO, A0, RST, 5V, 3V3 and GND', source: 2 },
    { name: 'Serial', value: 'TX (GPIO1) and RX (GPIO3), shared with USB. D4 can send as Serial1', source: 1 },
    { name: 'Supply', value: '5 V from USB or at the 5V pin. A regulator makes 3.3 V of it', group: 'electrical', source: 3 },
    { name: 'Light on the board', value: 'blue, on GPIO2 (D4), on when the pin is low: use LED_BUILTIN in your code', source: 3 },
    { name: 'Button', value: 'RESET starts the program again. Uploads need no button', source: 3 },
    { name: 'USB', value: 'Micro-B socket, through a CH340C chip. Version 4 has USB-C', source: 3 },
    { name: 'Size', value: '34.2 x 25.6 mm, 3 g', group: 'package', source: 2 },
    { name: 'Pin rows', value: '2 rows of 8 pins, 2.54 mm apart, the rows 22.86 mm apart', group: 'package', source: 4 },
  ],
  warnings: [
    ...WARNINGS,
    'The numbers on the board are not the numbers of the chip: D1 is GPIO5. In Arduino code write D1, not 1.',
    'Version 4 of this board prints the numbers of the chip instead: 5 where this one says D1. The pins are in the same places.',
    'Deep sleep wakes up only when D0 is joined to RST. Two pads under the board (SLEEP) do that.',
  ],
  page: 'https://www.wemos.cc/en/latest/d1/d1_mini.html',
  sources: [
    CHIP,
    CORE,
    { for: 'the name and use of every pin; 4 MB flash, size and weight; the photos of both sides, from which the places of the parts and the holes are read', title: 'WEMOS, LOLIN D1 mini V3.1.0', url: 'https://www.wemos.cc/en/latest/d1/d1_mini_3.1.0.html' },
    { for: 'second check of the order of the 16 pins; the regulator, the USB chip, the fuse, the light on GPIO2 and the two resistors at A0', title: 'WEMOS, schematic of the D1 mini V3', url: 'https://www.wemos.cc/en/latest/_static/files/sch_d1_mini_v3.0.0.pdf' },
    { for: 'the outline and the places of the pins, with sizes (V4.0.0, which has them in the same places)', title: 'WEMOS, drawing with sizes of the D1 mini V4.0.0', url: 'https://www.wemos.cc/en/latest/_static/files/dim_d1_mini_v4.0.0.pdf' },
    { for: 'what version 4 prints beside the pins; its USB-C socket', title: 'WEMOS, LOLIN D1 mini', url: 'https://www.wemos.cc/en/latest/d1/d1_mini.html' },
  ],
};

/** Shown to the user beside the board. */
export const notes: BoardNotes = {
  colour: 'blue',
  estimated: [
    'This is version 3.1.0. The maker has a drawing with sizes only for version 4: the outline and the pins are from there, and the maker\'s photo of version 3.1.0 agrees to about 0.2 mm.',
    'The places of the parts and of the two holes are read from the maker\'s photos, to about 0.3 mm.',
    'The maker says 25.6 mm wide in the text and 25.4 mm in the drawing. The drawing is used.',
    'The board is drawn 1 mm thick, the number beside the antenna in the schematic.',
    'The heights of the parts are usual sizes for such parts, not measured.',
    'The colour of the light is from the schematic of version 4.',
    'Copies by other makers can differ in their parts and their size.',
    'The board comes with loose pin strips. It is drawn with them under the board, as it is used in a breadboard.',
  ],
};
