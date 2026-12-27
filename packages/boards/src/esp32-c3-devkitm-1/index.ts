// Espressif ESP32-C3-DevKitM-1, seen from above with the antenna at the top, as on Espressif's pinout. Lengths are millimetres.
// The places of the pins and parts are from Espressif's drawing with sizes (DXF).
import type { BoardDef } from '@anu/contract';
import { CHIP, FACTS, gpio, USUAL_AMPS } from '../chips/esp32c3.ts';
import { ground, line, rounded, strip, type PinFacts } from '../make.ts';
import type { BoardNotes } from '../notes.ts';

const [WIDE, LONG, THICK] = [25.4, 38.91, 1.6];
const [LEFT, RIGHT, FIRST] = [1.27, 24.13, 2.06];

const V3: PinFacts = { id: '3v3', name: '3V3', kind: 'power', functions: ['3.3 V out', '3.3 V in, without USB'], volts: 3.6, amps: null, warning: 'The supply of the chip itself: 3.6 V at most. Never connect 5 V here.' };
const V5: PinFacts = { id: '5v', name: '5V', kind: 'power', functions: ['the 5 V of USB, out', '5 V in, without USB'], volts: null, amps: null, warning: 'Use 5 V, and supply the board in one way only: USB, or this pin, or 3V3.' };

const left = line(LEFT, FIRST, 'down', [
  ground(1),
  V3,
  { ...V3, id: '3v3b' },
  gpio(2, '2'),
  gpio(3, '3'),
  ground(2),
  { id: 'reset', name: 'RST', kind: 'control', functions: ['reset: low switches the chip off', 'the RST button'], chip: 'CHIP_EN', volts: 3.6, amps: null, warning: 'Pulled up to 3.3 V on the board. Never give it 5 V.' },
  ground(3),
  gpio(0, '0'),
  gpio(1, '1'),
  gpio(10, '10'),
  ground(4),
  V5,
  { ...V5, id: '5vb' },
  ground(5),
]);
const UART = 'Also the link to the computer over USB. A part connected here can stop uploads and the serial monitor.';
const right = line(RIGHT, FIRST, 'down', [
  ground(6),
  gpio(21, 'TX', { warning: UART }),
  gpio(20, 'RX', { warning: UART }),
  ground(7),
  gpio(9, '9', { first: ['I2C SCL in Arduino code'] }),
  gpio(8, '8', { first: ['the colour light on the board', 'I2C SDA in Arduino code'], warning: 'Also works the colour light on the board.' }),
  ground(8),
  gpio(7, '7', { first: ['SPI SS in Arduino code'] }),
  gpio(6, '6', { first: ['SPI MOSI in Arduino code'] }),
  gpio(5, '5', { first: ['SPI MISO in Arduino code'] }),
  gpio(4, '4', { first: ['SPI SCK in Arduino code'] }),
  ground(9),
  gpio(18, '18'),
  gpio(19, '19'),
  ground(10),
]);

export const board: BoardDef = {
  id: 'esp32-c3-devkitm-1',
  name: 'ESP32-C3-DevKitM-1',
  about: 'Espressif\'s own small board with the ESP32-C3: Wi-Fi, Bluetooth LE, 15 pins that work at 3.3 V, and a colour light.',
  build: 'esp32:esp32:esp32c3',
  virtual: 'information',
  size: [WIDE, LONG, THICK],
  outline: rounded(WIDE, LONG, 1),
  holes: [],
  pins: [...left, ...right],
  solids: [
    { at: [12.66, 2.97], height: 0.8, material: 'chip', name: 'ESP32-C3-MINI-1 module. Its antenna is the end that stands out over the board: keep metal away from it', box: [13.2, 16.6] },
    { at: [12.66, 5.6], z: 0.8, height: 1.6, material: 'metal', name: 'Metal cover of the module. The ESP32-C3 chip with its memory is under it', text: 'ESP32-C3-MINI-1', textTurn: 0, box: [12.2, 10.4] },
    { at: [12.7, 36.8], height: 2.6, material: 'metal', name: 'USB socket (Micro-B)', box: [7.5, 5.6] },
    { at: [5, 35.75], height: 1.5, material: 'plastic', name: 'Boot button: on GPIO9, held to upload a program', box: [3, 4] },
    { at: [20.3, 35.75], height: 1.5, material: 'plastic', name: 'RST button: starts the program again', box: [3, 4] },
    { at: [10.4, 25.7], height: 0.9, material: 'chip', name: 'CP2102N, the chip for USB', text: 'CP2102N', box: [5, 5] },
    { at: [11.8, 18.41], height: 1.6, material: 'chip', name: '3.3 V regulator (SGM2212)', box: [3.5, 6.5] },
    { at: [20.22, 25.3], height: 1, material: 'chip', name: 'Transistor: holds GPIO9 low for an upload', box: [2.9, 1.3] },
    { at: [20.22, 29.2], height: 1, material: 'chip', name: 'Transistor: resets the board for an upload', box: [2.9, 1.3] },
    { at: [8.2, 30.3], height: 1, material: 'chip', name: 'Diode between USB and 5V', box: [2.7, 1.6] },
    { at: [19.43, 16.84], height: 1.4, material: 'white', name: 'Colour light: on GPIO8. It takes data (WS2812), not just high and low', box: [3.5, 2.8] },
    { at: [4.52, 29.67], height: 0.6, material: 'white', name: 'Red light: the board has power', light: { from: 'power', colour: 'red' }, box: [0.8, 1.6] },
    strip('Pin strip: GND to GND, on the left', THICK, left),
    strip('Pin strip: GND to GND, on the right', THICK, right),
  ],
  facts: [
    { name: 'Module', value: 'ESP32-C3-MINI-1', source: 1 },
    { name: 'Program memory', value: '4 MB flash, inside the chip. 1310720 bytes are free for the program with the usual settings', source: 5 },
    ...FACTS,
    { name: 'Analog inputs', value: '6, of 12 bits: ADC1 on GPIO0 to 4, and ADC2 on GPIO5, which is not reliable', source: 0 },
    { name: 'Header pins', value: '30: 15 GPIO, RST, 2 of 3.3 V, 2 of 5 V and 10 GND', source: 1 },
    { name: 'Serial', value: 'TX (GPIO21) and RX (GPIO20), shared with USB', source: 4 },
    { name: 'I2C', value: 'GPIO8 (SDA) and GPIO9 (SCL) in Arduino code. Both are start-up pins, so other pins can be the better choice', source: 4 },
    { name: 'SPI', value: 'GPIO4 (SCK), GPIO5 (MISO), GPIO6 (MOSI) and GPIO7 (SS) in Arduino code', source: 4 },
    { name: 'Supply', value: '5 V from USB or at 5V, or 3.3 V at 3V3: only one of them at a time', group: 'electrical', source: 1 },
    { name: 'Lights on the board', value: 'red for power, and one of any colour on GPIO8: use rgbLedWrite in Arduino code', source: 1 },
    { name: 'Buttons', value: 'RST starts the program again. Boot (GPIO9) is held to upload', source: 1 },
    { name: 'USB', value: 'Micro-B socket, through a CP2102N chip. GPIO18 and 19 are the USB of the chip itself, and go to header pins only', source: 2 },
    { name: 'Size', value: '38.91 x 25.4 mm. The antenna stands out over the board by about 5 mm more', group: 'package', source: 3 },
    { name: 'Pin rows', value: '2 rows of 15 pins, 2.54 mm apart, the rows 22.86 mm apart', group: 'package', source: 3 },
  ],
  warnings: [
    'The pins work at 3.3 V. More than 3.6 V on a pin can damage the chip, so never connect 5 V to one.',
    'GPIO2, GPIO8 and GPIO9 are read when the board starts. A part that pulls one of them low can stop the board from starting or from taking a program.',
    'TX and RX are also the link to the computer over USB.',
    'Supply the board in one way only: USB, or the 5V pin, or the 3V3 pin.',
    'Keep metal away from the end that stands out over the board: the antenna is there.',
  ],
  page: 'https://docs.espressif.com/projects/esp-dev-kits/en/latest/esp32c3/esp32-c3-devkitm-1/user_guide.html',
  sources: [
    CHIP,
    { for: 'the name, order and use of the 30 pins; what is on the board; the ways to supply it; the colour light on GPIO8', title: 'Espressif, ESP32-C3-DevKitM-1 user guide', url: 'https://docs.espressif.com/projects/esp-dev-kits/en/latest/esp32c3/esp32-c3-devkitm-1/user_guide.html' },
    { for: 'second check of the order of the pins; the regulator, the USB chip, the lights, the buttons, and that GPIO18 and 19 are not joined to the USB socket', title: 'Espressif, schematic of the ESP32-C3-DevKitM-1', url: 'https://dl.espressif.com/dl/schematics/SCH_ESP32-C3-DEVKITM-1_V1_20200915A.pdf' },
    { for: 'the size, and the places of the pins and parts; the words printed beside the pins', title: 'Espressif, drawing with sizes of the ESP32-C3-DevKitM-1', url: 'https://dl.espressif.com/dl/schematics/DIMENSION_ESP32-C3-DEVKITM-1_V1_20200915AA.dxf' },
    { for: 'the usual pins of Serial, Wire and SPI in Arduino code; the light', title: 'arduino-esp32, variants/esp32c3/pins_arduino.h', url: 'https://github.com/espressif/arduino-esp32/blob/master/variants/esp32c3/pins_arduino.h' },
    { for: 'the name of the board for building; 1310720 bytes for the program', title: 'arduino-esp32, boards.txt', url: 'https://github.com/espressif/arduino-esp32/blob/master/boards.txt' },
    { for: 'the size of the module: 13.2 x 16.6 x 2.4 mm', title: 'Espressif, ESP32-C3-MINI-1 datasheet', url: 'https://www.espressif.com/sites/default/files/documentation/esp32-c3-mini-1_datasheet_en.pdf' },
  ],
};

/** Shown to the user beside the board. */
export const notes: BoardNotes = {
  colour: 'black',
  estimated: [
    'The places of the parts are from Espressif\'s drawing. Their heights, and the sizes of the buttons and the USB socket, are usual sizes for such parts.',
    'The size of the metal cover is estimated from pictures. The module itself is from its datasheet.',
    'The board is drawn 1.6 mm thick, the usual thickness. No source states it.',
    'The 5V pins have no limit from the maker, so none is shown. 5 V is safe.',
    'The colour light can have any colour, so the model never lights it.',
  ],
  usualAmps: USUAL_AMPS,
};
