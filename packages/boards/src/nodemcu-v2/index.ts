// NodeMCU DevKit 1.0, sold as "NodeMCU v2" or "Amica", seen from above with the antenna at the top, as on NodeMCU's own pinout.
// Lengths are millimetres. All places are from the board file of the NodeMCU team (Altium, NODEMCU_DEVKIT_V1.0.PcbDoc).
import type { BoardDef } from '@anu/contract';
import { A0, CHIP, CORE, FACTS, gpio, RST, WARNINGS } from '../chips/esp8266.ts';
import { ground, line, rounded, strip, type PinFacts } from '../make.ts';
import type { BoardNotes } from '../notes.ts';

const [WIDE, LONG, THICK] = [25.4, 48.26, 1.6];
const [LEFT, RIGHT, FIRST] = [1.27, 24.13, 6.35];

const power = (n: number): PinFacts => ({ id: n === 1 ? '3v3' : `3v3${'abc'[n - 1]}`, name: '3V3', kind: 'power', functions: ['3.3 V out'], volts: 3.6, amps: null, warning: 'The supply of the chip itself: 3.6 V at most. Never connect 5 V here.' });
const reserved = (n: number): PinFacts => ({ id: `rsv${n}`, name: 'RSV', kind: 'other', functions: ['reserved: not for use'], volts: null, amps: null, warning: 'Reserved by the maker. Leave it free.' });

const left = line(LEFT, FIRST, 'down', [
  A0,
  reserved(1),
  reserved(2),
  gpio(10, 'SD3'),
  gpio(9, 'SD2'),
  gpio(8, 'SD1'),
  gpio(11, 'CMD'),
  gpio(7, 'SD0'),
  gpio(6, 'CLK'),
  ground(1),
  power(1),
  { id: 'en', name: 'EN', kind: 'control', functions: ['low switches the chip off'], chip: 'CHIP_EN', volts: 3.6, amps: null, warning: 'Pulled up to 3.3 V on the board. Never give it 5 V.' },
  RST,
  ground(2),
  { id: 'vin', name: 'VIN', kind: 'power', functions: ['5 V in', 'the 5 V of USB, out'], volts: null, amps: null, warning: 'Use 5 V. The maker names no limit for this pin, and more voltage makes the regulator hot.' },
]);
const right = line(RIGHT, FIRST, 'down', [
  gpio(16, 'D0', 'the blue light on the board: low switches it on'),
  gpio(5, 'D1'),
  gpio(4, 'D2'),
  gpio(0, 'D3', 'the FLASH button'),
  gpio(2, 'D4', 'the blue light on the module: low switches it on'),
  power(2),
  ground(3),
  gpio(14, 'D5'),
  gpio(12, 'D6'),
  gpio(13, 'D7'),
  gpio(15, 'D8'),
  gpio(3, 'RX'),
  gpio(1, 'TX'),
  ground(4),
  power(3),
]);

export const board: BoardDef = {
  id: 'nodemcu-v2',
  name: 'NodeMCU v2 (ESP8266)',
  about: 'A cheap Wi-Fi board with the ESP8266, also sold as NodeMCU 1.0 or "Amica". It fits a breadboard, and its pins work at 3.3 V.',
  build: 'esp8266:esp8266:nodemcuv2',
  virtual: 'information',
  size: [WIDE, LONG, THICK],
  outline: rounded(WIDE, LONG, 2.286),
  holes: [
    { x: 2.286, y: 2.286, d: 2.92 },
    { x: 23.114, y: 2.286, d: 2.92 },
    { x: 2.286, y: 45.974, d: 2.92 },
    { x: 23.114, y: 45.974, d: 2.92 },
  ],
  pins: [...left, ...right],
  solids: [
    { at: [12.7, 12], height: 0.8, material: 'chip', name: 'ESP-12E module', box: [16, 24] },
    { at: [12.7, 15], z: 0.8, height: 2.3, material: 'metal', name: 'Metal cover of the module. The ESP8266 chip and its memory are under it', text: 'ESP8266MOD', textTurn: 90, box: [12, 15] },
    { at: [12.7, 3.5], z: 0.8, height: 0.04, material: 'copper', name: 'Antenna, printed on the module. Keep metal away from it', box: [14.5, 5.6] },
    { at: [12.7, 46.4], height: 2.6, material: 'metal', name: 'USB socket (Micro-B)', box: [7.5, 5.6] },
    { at: [6.48, 45.21], height: 1.5, material: 'plastic', name: 'RST button: starts the program again', box: [2.9, 3.9] },
    { at: [18.92, 45.21], height: 1.5, material: 'plastic', name: 'FLASH button: on GPIO0 (D3), held to upload a program', box: [2.9, 3.9] },
    { at: [13.89, 38.58], height: 0.9, material: 'chip', name: 'CP2102, the chip for USB', text: 'CP2102', box: [5, 5] },
    { at: [14, 28.35], height: 1.6, material: 'chip', name: '3.3 V regulator (NCP1117)', box: [3.5, 6.5] },
    { at: [20.03, 30.02], height: 1, material: 'chip', name: 'Transistor: resets the board for an upload', box: [2.9, 1.3] },
    { at: [20.03, 37.36], height: 1, material: 'chip', name: 'Transistor: holds GPIO0 low for an upload', box: [2.9, 1.3] },
    { at: [4.9, 38.48], height: 1, material: 'chip', name: 'Diode between USB and VIN', box: [1.3, 1.8] },
    { at: [8.61, 36.25], height: 0.6, material: 'white', name: 'Blue light: on when pin D0 is low', light: { from: 'gpio16', colour: 'blue' }, box: [1.6, 0.8] },
    strip('Pin strip: A0 to VIN', THICK, left),
    strip('Pin strip: D0 to 3V3', THICK, right),
  ],
  facts: [
    { name: 'Module', value: 'ESP-12E with the chip ESP8266EX', source: 2 },
    { name: 'Program memory', value: '4 MB flash', source: 3 },
    ...FACTS,
    { name: 'Analog input', value: '1: A0, 10 bits, 0 to 3.2 V through two resistors (220 and 100 kilohm)', source: 2 },
    { name: 'Header pins', value: '30, but only 11 are free for you: D0 to D8, RX and TX. SD0 to SD3, CMD and CLK belong to the flash memory', source: 4 },
    { name: 'Serial', value: 'TX (GPIO1) and RX (GPIO3), shared with USB. D4 can send as Serial1', source: 1 },
    { name: 'Supply', value: '5 V from USB or at VIN. The regulator makes 3.3 V of it, up to 800 mA', group: 'electrical', source: 2 },
    { name: 'Lights on the board', value: 'blue on GPIO16 (D0), and usually a blue one on the module, on GPIO2 (D4). Both are on when the pin is low', source: 5 },
    { name: 'Buttons', value: 'RST starts the program again. FLASH (GPIO0) is held to upload', source: 2 },
    { name: 'USB', value: 'Micro-B socket, through a CP2102 chip', source: 2 },
    { name: 'Size', value: '48.3 x 25.4 mm', group: 'package', source: 6 },
    { name: 'Pin rows', value: '2 rows of 15 pins, 2.54 mm apart, the rows 22.86 mm apart', group: 'package', source: 6 },
  ],
  warnings: [
    ...WARNINGS,
    'SD0 to SD3, CMD and CLK belong to the flash memory that holds the program. Leave them free.',
    'The numbers on the board are not the numbers of the chip: D1 is GPIO5. In Arduino code write D1, not 1.',
  ],
  page: 'https://github.com/nodemcu/nodemcu-devkit-v1.0',
  sources: [
    CHIP,
    CORE,
    { for: 'which pin of the module goes to which header pin; the regulator, the USB chip, the buttons, the light on GPIO16 and the two resistors at A0', title: 'NodeMCU team, schematic of the DevKit 1.0', url: 'https://github.com/nodemcu/nodemcu-devkit-v1.0/blob/master/NODEMCU_DEVKIT_V1.0.PDF' },
    { for: '4 MB flash; what it is; the photo of the board, with the words printed beside the pins', title: 'NodeMCU team, DevKit 1.0 on GitHub', url: 'https://github.com/nodemcu/nodemcu-devkit-v1.0' },
    { for: 'second check of the order and names of the 30 pins', title: 'NodeMCU team, pin map of the DevKit 1.0', url: 'https://github.com/nodemcu/nodemcu-devkit-v1.0/blob/master/Documents/NODEMCU_DEVKIT_V1.0_PINMAP.png' },
    { for: 'the light on the module, on GPIO2; second check of the light on GPIO16 and of the resistors at A0', title: 'ESP8266 Arduino core, boards', url: 'https://github.com/esp8266/Arduino/blob/master/doc/boards.rst' },
    { for: 'the outline, the holes and the place of every pin and part', title: 'NodeMCU team, board file of the DevKit 1.0 (Altium)', url: 'https://github.com/nodemcu/nodemcu-devkit-v1.0/blob/master/NODEMCU_DEVKIT_V1.0.PcbDoc' },
  ],
};

/** Shown to the user beside the board. */
export const notes: BoardNotes = {
  colour: 'black',
  estimated: [
    'The size and height of the parts are usual sizes for such parts, not measured. Their places are from the maker\'s board file.',
    'The size of the module, its metal cover and its antenna are usual sizes for an ESP-12E, compared with a photo.',
    'The board is drawn 1.6 mm thick, the usual thickness. No source states it.',
    'The second blue light, on the module, is not drawn: no source shows its exact place, and not every module has it.',
    'VIN has no limit from the maker, so none is shown. 5 V is safe.',
    'The larger board that is sold as "NodeMCU v3" (LoLin) is another board: its pin rows are further apart.',
  ],
};
