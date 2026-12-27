// Arduino Pro Mini, 5 V and 16 MHz, by SparkFun (DEV-11113), seen from above with the six programming pins at the top, as SparkFun
// shows it: the board has no USB socket. Lengths are millimetres. Places are from SparkFun's own board file, version 14.
// Its chip is the one of the Nano, so what a pin of the chip can do is taken from there and not written a second time.
import type { BoardDef } from '@anu/contract';
import { ground, line, strip, type PinFacts } from '../make.ts';
import { board as nano } from '../nano/index.ts';
import type { BoardNotes } from '../notes.ts';

const [WIDE, LONG, THICK] = [17.78, 33.02, 0.8];
const [LEFT, RIGHT, FIRST] = [1.27, 16.51, 3.81];

/** A pin of the chip under the name this board prints. Its warning is this board's own: the Nano's speak of USB. */
function io(id: string, name: string, warning?: string): PinFacts {
  const same = nano.pins.find((p) => p.id === id);
  if (!same) throw new Error(`The Nano has no pin ${id}`);
  const { kind, chip, volts, amps } = same;
  const functions = same.functions.map((f) => (f === 'the L light on the board' ? 'the green light on the board' : f));
  return { id, name, kind, functions, ...(chip === undefined ? {} : { chip }), volts, amps, ...(warning === undefined ? {} : { warning }) };
}

const SHARED = 'Also goes to the programming pins at the top. A part connected here can stop uploads and the serial monitor.';
const ONLY_IN = 'Analog input only. It cannot be a digital pin.';
const RAW = '6 to 12 V is best, 16 V the most. The regulator is small and gives 150 mA at most. Regulated 5 V go to VCC instead.';
const VCC = 'Joined straight to the chip. Give it 5 V, never more.';

const vcc = (id: string, warning: string): PinFacts => ({ id, name: 'VCC', kind: 'power', functions: ['5 V in', '5 V out, when RAW has a supply'], volts: 5.5, amps: null, warning });
const reset = (id: string, warning?: string): PinFacts => ({
  id,
  name: 'RST',
  kind: 'control',
  functions: ['reset: low starts the program again'],
  chip: 'PC6',
  volts: 5,
  amps: null,
  ...(warning === undefined ? {} : { warning }),
});

/** The six pins for the USB adapter, from its black wire to its green one. */
const adapter = line(2.54, 1.27, 'right', [
  { ...ground(1), functions: ['ground', 'black wire of an FTDI cable'] },
  { ...ground(2), functions: ['ground', 'CTS of the USB adapter'] },
  vcc('vcc2', 'The 5 V of the USB adapter come in here. Use a 5 V adapter, and no other supply at the same time.'),
  { id: 'rxi2', name: 'RXI', kind: 'digital', functions: ['RX (serial in)', 'to TX of the USB adapter'], chip: 'PD0', volts: 5.5, amps: 0.02, warning: 'The same pin as the other RXI.' },
  { id: 'txo2', name: 'TXO', kind: 'digital', functions: ['TX (serial out)', 'to RX of the USB adapter'], chip: 'PD1', volts: 5.5, amps: 0.02, warning: 'The same pin as the other TXO.' },
  { id: 'dtr', name: 'DTR', kind: 'control', functions: ['starts the board again before an upload', 'to DTR of the USB adapter', 'green wire of an FTDI cable'], volts: 5, amps: null, warning: 'Goes to reset through a capacitor. Without it, press the reset button at the moment the upload starts.' },
]);
const left = line(LEFT, FIRST, 'down', [
  io('d1', 'TXO', SHARED),
  io('d0', 'RXI', SHARED),
  reset('reset'),
  ground(3),
  ...['2', '3', '4', '5', '6', '7', '8', '9'].map((n) => io(`d${n}`, n)),
]);
const right = line(RIGHT, FIRST, 'down', [
  { id: 'raw', name: 'RAW', kind: 'power', functions: ['6 to 12 V in'], volts: 16, amps: null, warning: RAW },
  ground(4),
  reset('reset2', 'The same pin as the other RST.'),
  vcc('vcc', VCC),
  io('a3', 'A3'),
  io('a2', 'A2'),
  io('a1', 'A1'),
  io('a0', 'A0'),
  io('d13', '13', 'Also works the green light on the board.'),
  io('d12', '12'),
  io('d11', '11'),
  io('d10', '10'),
]);
/** Four holes that stand inside, out of the grid of a breadboard. */
const inner = [
  ...line(13.589, 12.573, 'down', [io('a5', 'A5', 'Stands inside the board, so it does not reach a breadboard: solder a wire.'), io('a4', 'A4', 'Stands inside the board, so it does not reach a breadboard: solder a wire.')]),
  ...line(13.589, 22.987, 'down', [io('a7', 'A7', ONLY_IN), io('a6', 'A6', ONLY_IN)]),
];

export const board: BoardDef = {
  id: 'pro-mini',
  name: 'Arduino Pro Mini (5 V, 16 MHz)',
  about: 'An Uno the size of a stamp, to build into things. It has no USB: a small USB adapter on its six top pins loads the program. 14 digital pins and 8 analog inputs at 5 V.',
  build: 'arduino:avr:pro',
  virtual: 'information',
  size: [WIDE, LONG, THICK],
  holes: [],
  pins: [...adapter, ...left, ...right, ...inner],
  solids: [
    { at: [8.89, 19.05], height: 1, angle: 45, material: 'chip', name: 'ATmega328P, the chip that runs the program', text: 'ATMEGA328P', textTurn: 45, box: [7, 7] },
    { at: [9.017, 30.353], height: 1.5, material: 'plastic', name: 'Reset button', box: [5.08, 5.08] },
    { at: [4.242, 13.995], height: 1, material: 'metal', name: '16 MHz resonator, the clock of the chip', box: [1.3, 3.2] },
    { at: [8.89, 8.839], height: 1.1, material: 'chip', name: '5 V regulator (MIC5205), 150 mA', box: [2.9, 1.6] },
    { at: [4.699, 6.985], height: 1.6, material: 'gold', name: 'Capacitor, 10 uF', box: [1.6, 3.2] },
    { at: [13.208, 8.89], height: 1.6, material: 'gold', name: 'Capacitor, 10 uF', box: [1.6, 3.2] },
    { at: [8.915, 11.151], height: 0.6, material: 'white', name: 'Power light, red: the board has power', light: { from: 'power', colour: 'red' }, box: [0.8, 1.6] },
    { at: [13.716, 31.293], height: 0.6, material: 'white', name: 'Green light: on when pin 13 is high', light: { from: 'd13', colour: 'green' }, box: [0.8, 1.6] },
    strip('Pin strip: TXO to 9', THICK, left),
    strip('Pin strip: RAW to 10', THICK, right),
  ],
  facts: [
    { name: 'Chip', value: 'ATmega328P, in a flat 32-pin case', source: 1 },
    { name: 'Clock', value: '16 MHz, from a resonator', source: 2 },
    { name: 'Program memory', value: '32 KB flash. 30720 bytes are free for the program, the rest holds the bootloader', source: 4 },
    { name: 'Working memory', value: '2 KB SRAM', source: 0 },
    { name: 'Kept memory', value: '1 KB EEPROM', source: 0 },
    { name: 'How to program it', value: 'with a USB to serial adapter for 5 V (such as the FTDI Basic) on the six pins at the top. In Arduino it is "Arduino Pro or Pro Mini", ATmega328P (5V, 16 MHz)', source: 2 },
    { name: 'USB', value: 'none on the board', source: 2 },
    { name: 'Voltage of the pins', value: '5 V. They stand 0.5 V more than the supply, and no more', group: 'limits', source: 5 },
    { name: 'Current of one pin', value: '20 mA. The chip is damaged above 40 mA', group: 'limits', source: 0 },
    { name: 'Current of all pins together', value: '200 mA at most, and 150 mA when the board runs from RAW', group: 'limits', source: 0 },
    { name: 'Supply', value: '5 V at VCC, or 6 to 12 V at RAW', group: 'electrical', source: 0 },
    { name: 'Regulator', value: 'MIC5205 for 5 V, 150 mA at most', group: 'electrical', source: 1 },
    { name: 'Digital pins', value: '14 (0 to 13). PWM on 3, 5, 6, 9, 10, 11. Interrupts on 2 and 3', source: 3 },
    { name: 'Analog inputs', value: '8 (A0 to A7). A6 and A7 are analog inputs only', source: 0 },
    { name: 'Serial', value: 'pins 0 (RXI) and 1 (TXO), shared with the programming pins', source: 0 },
    { name: 'I2C', value: 'A4 (SDA) and A5 (SCL)', source: 0 },
    { name: 'SPI', value: '10 (SS), 11 (MOSI), 12 (MISO), 13 (SCK)', source: 0 },
    { name: 'Lights on the board', value: 'red for power, green on pin 13', source: 0 },
    { name: 'Size', value: '33.02 x 17.78 mm, 0.8 mm thin', group: 'package', source: 1 },
    { name: 'Pin rows', value: '2 rows of 12 pins, 15.24 mm apart, for a breadboard. The pins are not soldered on when you buy it', group: 'package', source: 1 },
    { name: 'Weight', value: 'less than 2 g', group: 'package', source: 2 },
  ],
  warnings: [
    'It has no USB. You need a USB to serial adapter to load a program. Use one for 5 V.',
    'There is a twin for 3.3 V and 8 MHz that looks the same. Look at the back of the board before you connect it.',
    'Keep each pin at or below 20 mA. 40 mA is the limit of the chip: more can damage it for good.',
    'A pin takes 0 to 5 V only. More than 0.5 V above the supply, or less than -0.5 V, can damage the chip.',
    'VCC goes straight to the chip: 5 V, never more. A battery of 6 to 12 V goes to RAW.',
    'There is no 3.3 V pin.',
    'A6 and A7 are analog inputs only.',
    'Copies of this board may have A4 to A7 and the programming pins in other places. Read what is printed on yours.',
  ],
  page: 'https://www.sparkfun.com/products/11113',
  sources: [
    { for: 'the name, order, chip pin and functions of every pin; 20 mA for one pin, 200 mA for all, 150 mA from the regulator; 5 to 16 V at RAW, 6 to 12 V recommended; memory; the colours of the lights; the board with its programming pins at the top', title: 'SparkFun, Arduino Pro Mini 16 MHz / 5 V (DEV-11113) pinout card, version 2', url: 'https://github.com/sparkfun/Arduino_Pro_Mini_328/blob/master/Documentation/ProMini16MHzv2.pdf' },
    { for: 'second check of the order of the pins; the outline and where every pin and part is; the words printed beside the pins; part numbers', title: 'SparkFun, Arduino-Pro-Mini.brd and .sch, version 14 (Eagle)', url: 'https://github.com/sparkfun/Arduino_Pro_Mini_328/tree/master/Hardware' },
    { for: 'no USB on the board, the FTDI Basic adapter for programming, 0.8 mm thick, less than 2 g, 150 mA at most, up to 12 V in, no pins soldered on', title: 'SparkFun, Arduino Pro Mini 328 - 5V/16MHz', url: 'https://www.sparkfun.com/products/11113' },
    { for: 'the chip pin of every Arduino pin, the PWM and interrupt pins', title: 'ArduinoCore-avr, variants/standard/pins_arduino.h', url: 'https://github.com/arduino/ArduinoCore-avr/blob/master/variants/standard/pins_arduino.h' },
    { for: 'the name of the board for building; room for the program: 30720 bytes; 16 MHz', title: 'ArduinoCore-avr, boards.txt (pro)', url: 'https://github.com/arduino/ArduinoCore-avr/blob/master/boards.txt' },
    { for: 'limits that must never be passed: 40 mA for one pin, 200 mA for all pins together, 0.5 V above the supply on a pin', title: 'Microchip ATmega48A/PA/88A/PA/168A/PA/328/P datasheet (DS40002061B)', url: 'https://ww1.microchip.com/downloads/en/DeviceDoc/ATmega48A-PA-88A-PA-168A-PA-328-P-DS-DS40002061B.pdf' },
  ],
};

/** Shown to the user beside the board. */
export const notes: BoardNotes = {
  colour: 'blue',
  estimated: [
    'The heights of the parts are usual sizes for such parts, not measured.',
    'The two pin strips are drawn under the board, as most people solder them. The board comes without them.',
    'The plastic of the pin strips is drawn 2.54 mm high, as on a usual pin strip.',
    'Which way the words on the chip run is worked out from where its pin 1 is.',
    'This is SparkFun\'s own board. Copies were not checked.',
  ],
};
