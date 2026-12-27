// Seeed Studio XIAO ESP32C3, seen from above with the USB socket at the top, as on Seeed's pinout. Lengths are millimetres.
// The outline, the pins and the parts are from Seeed's KiCad board file (v1.3), turned by a quarter: there USB is on the right.
import type { BoardDef } from '@anu/contract';
import { CHIP, FACTS, gpio, USUAL_AMPS } from '../chips/esp32c3.ts';
import { ground, line, rounded, strip } from '../make.ts';
import type { BoardNotes } from '../notes.ts';

const [WIDE, LONG, THICK] = [17.78, 20.955, 1.6];
const [LEFT, RIGHT, FIRST] = [1.27, 16.51, 2.921];

const left = line(LEFT, FIRST, 'down', [
  gpio(2, 'D0', { first: ['A0 in Arduino code'] }),
  gpio(3, 'D1', { first: ['A1 in Arduino code'] }),
  gpio(4, 'D2', { first: ['A2 in Arduino code'] }),
  gpio(5, 'D3'),
  gpio(6, 'D4', { first: ['I2C SDA'] }),
  gpio(7, 'D5', { first: ['I2C SCL'] }),
  gpio(21, 'D6'),
]);
const right = line(RIGHT, FIRST, 'down', [
  { id: '5v', name: '5V', kind: 'power', functions: ['the 5 V of USB, out', '5 V in, through a diode'], volts: null, amps: null, warning: 'As an input, use 5 V and put a diode between your supply and this pin, or your supply and USB work against each other.' },
  ground(1),
  { id: '3v3', name: '3V3', kind: 'power', functions: ['3.3 V out'], volts: 3.6, amps: null, warning: 'Gives 3.3 V: take less than 500 mA. Never connect 5 V here.' },
  gpio(10, 'D10', { first: ['SPI MOSI'] }),
  gpio(9, 'D9', { first: ['SPI MISO'] }),
  gpio(8, 'D8', { first: ['SPI SCK'] }),
  gpio(20, 'D7'),
]);

export const board: BoardDef = {
  id: 'xiao-esp32c3',
  name: 'Seeed XIAO ESP32C3',
  about: 'A board as small as a thumb with the ESP32-C3: Wi-Fi, Bluetooth LE and 11 pins that work at 3.3 V. It can charge a lithium battery.',
  build: 'esp32:esp32:XIAO_ESP32C3',
  virtual: 'information',
  size: [WIDE, LONG, THICK],
  outline: rounded(WIDE, LONG, 1.905),
  holes: [],
  pins: [...left, ...right],
  solids: [
    { at: [8.89, 1.8], height: 3.2, material: 'metal', name: 'USB socket (USB-C)', box: [9, 7.3] },
    { at: [8.85, 12.2], height: 1.6, material: 'metal', name: 'Metal cover. The ESP32-C3 chip, its crystal and the 3.3 V regulator are under it', text: 'XIAO-ESP32-C3', textTurn: 0, box: [13.1, 11] },
    { at: [4.445, 19.43], height: 1.2, material: 'plastic', name: 'B button (BOOT): on GPIO9 (D9), held to upload a program', box: [3.2, 2.6] },
    { at: [13.335, 19.43], height: 1.2, material: 'plastic', name: 'R button (RESET): starts the program again', box: [3.2, 2.6] },
    { at: [8.89, 19.55], height: 1, material: 'gold', name: 'Socket for the antenna that comes with the board (U.FL)', box: [2.6, 2.6] },
    { at: [14.6, 0.62], height: 0.5, material: 'white', name: 'Red light: a battery is charging', box: [1, 0.5] },
    { at: [4.445, 10.16], z: -1.65, height: 0.05, material: 'gold', name: 'Battery, plus (a pad under the board)', box: [2, 1] },
    { at: [4.445, 8.255], z: -1.65, height: 0.05, material: 'gold', name: 'Battery, minus (a pad under the board)', box: [2, 1] },
    strip('Pin strip: D0 to D6', THICK, left),
    strip('Pin strip: 5V to D7', THICK, right),
  ],
  facts: [
    { name: 'Chip', value: 'ESP32-C3', source: 1 },
    { name: 'Program memory', value: '4 MB flash. 1310720 bytes are free for the program with the usual settings', source: 4 },
    ...FACTS,
    { name: 'Analog inputs', value: '4, of 12 bits: D0 to D3. D3 (ADC2) is not reliable, so use D0, D1 or D2', source: 1 },
    { name: 'Header pins', value: '14: 11 GPIO, 5V, 3V3 and GND', source: 1 },
    { name: 'Serial', value: 'Serial is the USB. TX is D6 (GPIO21) and RX is D7 (GPIO20)', source: 1 },
    { name: 'I2C', value: 'D4 (SDA, GPIO6) and D5 (SCL, GPIO7)', source: 1 },
    { name: 'SPI', value: 'D8 (SCK), D9 (MISO) and D10 (MOSI)', source: 1 },
    { name: '3.3 V pin', value: '500 mA at most', group: 'limits', source: 1 },
    { name: 'Supply', value: '5 V from USB, or a lithium battery of 3.7 V at the pads under the board', group: 'electrical', source: 1 },
    { name: 'Light on the board', value: 'red, for charging only. There is no light for your program', source: 2 },
    { name: 'Buttons', value: 'R starts the program again. B (BOOT, GPIO9) is held to upload', source: 1 },
    { name: 'USB', value: 'USB-C socket, straight to the chip', source: 2 },
    { name: 'Size', value: '21 x 17.8 mm', group: 'package', source: 1 },
    { name: 'Pin rows', value: '2 rows of 7 pins, 2.54 mm apart, the rows 15.24 mm apart', group: 'package', source: 2 },
  ],
  warnings: [
    'The pins work at 3.3 V. More than 3.6 V on a pin can damage the chip, so never connect 5 V to one.',
    'D0, D8 and D9 (GPIO2, 8 and 9) are read when the board starts. A part that pulls one of them low can stop the board from starting or from taking a program.',
    'Put the antenna on before you use Wi-Fi or Bluetooth: the board has none of its own.',
    'The numbers on the board are not the numbers of the chip: D4 is GPIO6. In Arduino code write D4, not 4.',
  ],
  page: 'https://wiki.seeedstudio.com/XIAO_ESP32C3_Getting_Started/',
  sources: [
    CHIP,
    { for: 'the name, order and use of the 14 pins; the supply, the buttons, the battery and the size', title: 'Seeed Studio wiki, XIAO ESP32C3', url: 'https://wiki.seeedstudio.com/XIAO_ESP32C3_Getting_Started/' },
    { for: 'the outline and the places of all pins and parts; second check of which pin of the chip goes where', title: 'Seeed Studio, XIAO ESP32C3 v1.3, KiCad files', url: 'https://files.seeedstudio.com/wiki/XIAO_WiFi/Resources/XIAO_ESP32C3_v1.3_KiCad_260116.zip' },
    { for: 'third check of the pins: D0 to D10, SDA, SCL, TX, RX and SPI in Arduino code', title: 'arduino-esp32, variants/XIAO_ESP32C3/pins_arduino.h', url: 'https://github.com/espressif/arduino-esp32/blob/master/variants/XIAO_ESP32C3/pins_arduino.h' },
    { for: 'the name of the board for building; 1310720 bytes for the program', title: 'arduino-esp32, boards.txt', url: 'https://github.com/espressif/arduino-esp32/blob/master/boards.txt' },
  ],
};

/** Shown to the user beside the board. */
export const notes: BoardNotes = {
  colour: 'black',
  estimated: [
    'The metal cover and the USB socket are measured on Seeed\'s picture of the board, to about 0.2 mm. All other places are from Seeed\'s board file.',
    'The heights of the parts are usual sizes for such parts, not measured.',
    'The board comes with loose pin strips. It is drawn with them under the board, as it is used in a breadboard.',
    'The 5V pin has no limit from the maker, so none is shown. 5 V is safe.',
    'Seeed\'s page says 500 mA in one place and 700 mA in another for the 3V3 pin. The lower number is used.',
  ],
  usualAmps: USUAL_AMPS,
};
