// Seeed Studio XIAO RP2040, seen from above with the USB socket at the top, as on Seeed's pinout. Lengths are millimetres.
// The outline, the pins and the parts are from Seeed's KiCad board file (v1.3), turned by a quarter: there USB is on the right.
import type { BoardDef } from '@anu/contract';
import { gp } from '../chips/rp2.ts';
import { ground, line, rounded, strip, type PinFacts } from '../make.ts';
import type { BoardNotes } from '../notes.ts';

const [WIDE, LONG, THICK] = [17.78, 21.1, 1.6];
const [LEFT, RIGHT, FIRST] = [1.27, 16.51, 2.872];

const io = (n: number, name: string, ...first: string[]): PinFacts =>
  gp(n, { name, volts: 3.6, first, ...(n >= 26 ? { warning: 'Never more than 3.3 V here: an analog pin has a diode to the 3.3 V supply.' } : {}) });

const left = line(LEFT, FIRST, 'down', [
  io(26, 'D0', 'A0 in Arduino code'),
  io(27, 'D1', 'A1 in Arduino code'),
  io(28, 'D2', 'A2 in Arduino code'),
  io(29, 'D3', 'A3 in Arduino code'),
  io(6, 'D4', 'the usual I2C SDA'),
  io(7, 'D5', 'the usual I2C SCL'),
  io(0, 'D6', 'TX of Serial1 in Arduino code'),
]);
const right = line(RIGHT, FIRST, 'down', [
  { id: '5v', name: '5V', kind: 'power', functions: ['the 5 V of USB, out', '5 V in, without USB'], volts: null, amps: null, warning: 'Use 5 V. The maker names no limit for this pin.' },
  ground(1),
  { id: '3v3', name: '3V3', kind: 'power', functions: ['3.3 V out'], volts: 3.6, amps: null, warning: 'The supply of the chip itself. Never connect 5 V here.' },
  io(3, 'D10', 'the usual SPI MOSI'),
  io(4, 'D9', 'the usual SPI MISO'),
  io(2, 'D8', 'the usual SPI SCK'),
  io(1, 'D7', 'RX of Serial1 in Arduino code'),
]);

export const board: BoardDef = {
  id: 'xiao-rp2040',
  name: 'Seeed XIAO RP2040',
  about: 'A board as small as a thumb with the RP2040, the chip of the Raspberry Pi Pico: 11 pins that work at 3.3 V, 4 of them analog inputs.',
  build: 'rp2040:rp2040:seeed_xiao_rp2040',
  virtual: 'information',
  size: [WIDE, LONG, THICK],
  outline: rounded(WIDE, LONG, 2.032),
  holes: [],
  pins: [...left, ...right],
  solids: [
    { at: [8.89, 1.87], height: 3.2, material: 'metal', name: 'USB socket (USB-C)', box: [9, 7.3] },
    { at: [8.94, 12.69], height: 1.6, material: 'metal', name: 'Metal cover. The RP2040 chip, its flash memory, its crystal and the 3.3 V supply are under it', text: 'XIAO-RP2040', textTurn: 0, box: [12.6, 10.6] },
    { at: [4.83, 19.66], height: 1.2, material: 'plastic', name: 'R button (RESET): starts the program again', box: [3.2, 2.6] },
    { at: [12.95, 19.66], height: 1.2, material: 'plastic', name: 'B button (BOOT): hold it while you connect USB to load a program', box: [3.2, 2.6] },
    { at: [8.89, 19.66], height: 0.6, material: 'white', name: 'Colour light (WS2812): data on GPIO12, switched on by GPIO11', box: [2.7, 2.4] },
    { at: [14.56, 3.02], height: 0.6, material: 'white', name: 'User light in three colours: red on GPIO17, green on GPIO16, blue on GPIO25. Low switches them on', box: [1, 1] },
    { at: [14.66, 5.34], height: 0.5, material: 'white', name: 'Red light: the board has power', light: { from: 'power', colour: 'red' }, box: [0.5, 1] },
    strip('Pin strip: D0 to D6', THICK, left),
    strip('Pin strip: 5V to D7', THICK, right),
  ],
  facts: [
    { name: 'Chip', value: 'RP2040', source: 0 },
    { name: 'Processor', value: '2 cores (Arm Cortex-M0+), up to 133 MHz', source: 0 },
    { name: 'Program memory', value: '2 MB flash', source: 0 },
    { name: 'Working memory', value: '264 KB SRAM', source: 0 },
    { name: 'Voltage of the pins', value: '3.3 V. They do not stand 5 V: 3.6 V is the most', group: 'limits', source: 1 },
    { name: 'Current of one pin', value: '4 mA as set at the start, up to 12 mA at the strongest setting', group: 'electrical', source: 1 },
    { name: 'Current of all pins together', value: '50 mA at most', group: 'limits', source: 1 },
    { name: 'Supply', value: '5 V from USB or at the 5V pin', group: 'electrical', source: 0 },
    { name: 'Header pins', value: '14: 11 GPIO, 5V, 3V3 and GND', source: 0 },
    { name: 'Analog inputs', value: '4, of 12 bits: D0 to D3', source: 0 },
    { name: 'PWM', value: 'on every GPIO', source: 1 },
    { name: 'Serial', value: 'Serial is the USB. Serial1 is D6 (TX) and D7 (RX)', source: 3 },
    { name: 'I2C', value: 'D4 (SDA, GPIO6) and D5 (SCL, GPIO7)', source: 0 },
    { name: 'SPI', value: 'D8 (SCK), D9 (MISO) and D10 (MOSI)', source: 0 },
    { name: 'Lights on the board', value: 'red for power, a user light in three colours (GPIO17, 16 and 25, on when low) and a WS2812 colour light on GPIO12', source: 0 },
    { name: 'Buttons', value: 'R starts the program again. B is held while you connect USB, and the board shows up as a disk for programs', source: 0 },
    { name: 'USB', value: 'USB-C socket, straight to the chip', source: 2 },
    { name: 'Size', value: '21 x 17.8 mm', group: 'package', source: 0 },
    { name: 'Pin rows', value: '2 rows of 7 pins, 2.54 mm apart, the rows 15.24 mm apart', group: 'package', source: 2 },
  ],
  warnings: [
    'The pins work at 3.3 V. More than 3.6 V on a pin can damage the chip, so never connect 5 V to one.',
    'All pins together: 50 mA at most. Give a motor, a relay or many lights their own supply and a transistor.',
    'The user light works the other way round: LOW switches it on.',
    'The numbers on the board are not the numbers of the chip: D4 is GPIO6. In Arduino code write D4, not 4.',
  ],
  page: 'https://wiki.seeedstudio.com/XIAO-RP2040/',
  sources: [
    { for: 'the name, order and use of the 14 pins; memory, supply, lights, buttons and size', title: 'Seeed Studio wiki, XIAO RP2040', url: 'https://wiki.seeedstudio.com/XIAO-RP2040/' },
    { for: 'what every pin of the chip can do; 3.6 V at most on a pin (0.3 V above its supply), 2 to 12 mA for one pin, 50 mA for all pins together', title: 'Raspberry Pi, RP2040 datasheet (tables 2 and 646)', url: 'https://datasheets.raspberrypi.com/rp2040/rp2040-datasheet.pdf' },
    { for: 'the outline and the places of all pins and parts; second check of the order of the pins', title: 'Seeed Studio, XIAO RP2040 v1.3, KiCad files', url: 'https://files.seeedstudio.com/wiki/XIAO-RP2040/res/XIAO_RP2040_v1.3_SCH&PCB_20260304.zip' },
    { for: 'the name of the board for building; third check of the pins of Serial1, Wire, SPI and the lights', title: 'arduino-pico (Earle F. Philhower), boards.txt and variants/seeed_xiao_rp2040', url: 'https://github.com/earlephilhower/arduino-pico/blob/master/variants/seeed_xiao_rp2040/pins_arduino.h' },
  ],
};

/** Shown to the user beside the board. */
export const notes: BoardNotes = {
  colour: 'black',
  estimated: [
    'The size of the USB socket, the buttons and the metal cover are estimated. Their places are from Seeed\'s board file.',
    'The heights of the parts are usual sizes for such parts, not measured.',
    'The board comes with loose pin strips. It is drawn with them under the board, as it is used in a breadboard.',
    'The 5V pin has no limit from the maker, so none is shown. 5 V is safe.',
    'The two colour lights have no pin of their own on the headers, so the model never lights them.',
  ],
  usualAmps: 'The strongest setting of a pin, not a hard limit: Raspberry Pi gives a limit for all pins together only.',
};
