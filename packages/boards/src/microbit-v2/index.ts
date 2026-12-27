// BBC micro:bit V2, seen from the front: the display towards you, the USB socket at the top and the gold edge below.
// The pins are from the maker's table of the edge connector, checked against the schematic's pin map and two software libraries.
// The outline, the rings and the parts are from the maker's assembly drawing with sizes. That drawing shows the back too: it is turned over here.
import type { BoardDef, BoardPin, Solid } from '@anu/contract';
import { rounded, type PinFacts } from '../make.ts';
import type { BoardNotes } from '../notes.ts';

const [WIDE, LONG, THICK] = [51.6, 42, 1.6];

/** The edge has 40 places, 1.27 mm apart. A small strip takes one, a ring takes four. */
const place = (n: number): number => Math.round((1.035 + 1.27 * (n - 1)) * 1000) / 1000;
/** The middle of the gold strips, below the holes of the rings. */
const EDGE = 38.2;
const HOLES = 35.14;
const RINGS = [3.5, 11.5, 20.5, 29.5, 37.5].map(place);

const at = (n: number, pin: PinFacts): BoardPin => ({ ...pin, x: place(n), y: EDGE });

/** Pin `n` of the micro:bit and its pin on the chip. 3.6 V is 0.3 V above the 3.3 V supply of the board. */
const io = (n: number, chip: string, functions: readonly string[], warning?: string, kind: BoardPin['kind'] = 'digital'): PinFacts => ({
  id: `p${n}`,
  name: `P${n}`,
  kind,
  functions,
  chip,
  volts: 3.6,
  amps: 0.005,
  ...(warning === undefined ? {} : { warning }),
});

const ring = (n: number, chip: string): PinFacts => io(n, chip, [`analog input ${n}`, 'PWM', 'touch', 'UART'], 'The analog range is 0 to 3.3 V. A 10 megohm resistor on the board pulls it up, for touch.', 'analog');
const column = (n: number, chip: string, col: number, analog: boolean): PinFacts =>
  io(n, chip, [`column ${col} of the display`, ...(analog ? [`analog input ${n}`] : []), 'PWM', 'UART'], 'The display uses it. Switch the display off in your program before you use this pin.', analog ? 'analog' : 'digital');
const button = (n: number, chip: string, name: string): PinFacts => io(n, chip, [`button ${name}`, 'PWM', 'UART'], `Joined to button ${name}, which pulls it to GND. A 10 kilohm resistor on the board pulls it up.`);
const bus = (n: number, chip: string, name: string): PinFacts => io(n, chip, [`I2C ${name}`, 'PWM', 'UART'], 'Made for I2C: a 4.7 kilohm resistor on the board pulls it up. Use another pin for anything else.');

const supply = (id: string, functions: readonly string[]): PinFacts => ({
  id,
  name: '3V',
  kind: 'power',
  functions,
  volts: 3.6,
  amps: null,
  warning: 'Joined straight to the chips. More than 3.6 V here can destroy them. As an output it gives 190 mA at most, for all parts together.',
});
const gnd = (n: number, functions: readonly string[]): PinFacts => ({ id: `gnd${n}`, name: 'GND', kind: 'ground', functions, volts: 0, amps: null });

const pins: readonly BoardPin[] = [
  at(1, column(3, 'P0.31', 3, true)),
  at(3.5, ring(0, 'P0.02')),
  at(6, column(4, 'P0.28', 1, true)),
  at(7, button(5, 'P0.14', 'A')),
  at(8, column(6, 'P1.05', 4, false)),
  at(9, column(7, 'P0.11', 2, false)),
  at(11.5, ring(1, 'P0.03')),
  at(14, io(8, 'P0.10', ['digital in and out', 'PWM', 'UART'])),
  at(15, io(9, 'P0.09', ['digital in and out', 'PWM', 'UART'])),
  at(16, column(10, 'P0.30', 5, true)),
  at(17, button(11, 'P0.23', 'B')),
  at(18, io(12, 'P0.12', ['kept for accessibility'], 'Kept for switching an accessibility mode on and off. Do not use it for anything else.')),
  at(20.5, ring(2, 'P0.04')),
  at(23, io(13, 'P0.17', ['SPI SCK', 'PWM', 'UART'])),
  at(24, io(14, 'P0.01', ['SPI MISO', 'PWM', 'UART'])),
  at(25, io(15, 'P0.13', ['SPI MOSI', 'PWM', 'UART'])),
  at(26, io(16, 'P1.02', ['digital in and out', 'PWM', 'UART'])),
  at(27, supply('3v3a', ['3.3 V, the same as the ring beside it'])),
  at(29.5, supply('3v3', ['3.3 V out', 'supply in, 3.6 V at most'])),
  at(32, supply('3v3b', ['3.3 V, the same as the ring beside it'])),
  at(33, bus(19, 'P0.26', 'SCL')),
  at(34, bus(20, 'P1.00', 'SDA')),
  at(35, gnd(1, ['ground, the same as the ring beside it'])),
  at(37.5, gnd(2, ['ground'])),
  at(40, gnd(3, ['ground, the same as the ring beside it'])),
];

/** A part on the back of the board. */
const back = (x: number, y: number, height: number, solid: Omit<Extract<Solid, { box: unknown }>, 'at' | 'height' | 'z'>): Solid => ({ at: [x, y], z: Math.round((-THICK - height) * 1000) / 1000, height, ...solid });

const press = (x: number, name: string): Solid[] => [
  { at: [x, 21], height: 3.9, material: 'metal', name, box: [6, 6] },
  { at: [x, 21], z: 3.9, height: 0.65, material: 'plastic', name, round: 3.5 },
];

/** The display: 25 small red lights, 4 mm apart. */
const display = [0, 1, 2, 3, 4].flatMap((row) => [0, 1, 2, 3, 4].map((col): Solid => ({ at: [17.8 + 4 * col, 14 + 4 * row], height: 0.6, material: 'white', name: `Display: red light in row ${row + 1}, column ${col + 1}`, box: [0.8, 1.6] })));

export const board: BoardDef = {
  id: 'microbit-v2',
  name: 'BBC micro:bit V2',
  about: 'A board for learning, with a display of 25 lights, two buttons, a microphone, a speaker, and motion and compass sensors. Crocodile clips fit on its five large rings.',
  build: 'sandeepmistry:nRF5:BBCmicrobitV2',
  virtual: 'information',
  size: [WIDE, LONG, THICK],
  outline: rounded(WIDE, LONG, 3),
  holes: [...RINGS.map((x) => ({ x, y: HOLES, d: 4 })), { x: 1.54, y: 21.04, d: 1 }, { x: 50.06, y: 21.04, d: 1 }],
  pins,
  solids: [
    ...press(5.86, 'Button A'),
    ...press(45.74, 'Button B'),
    ...display,
    { at: [25.8, 7.95], height: 0.05, material: 'gold', name: 'The logo: a touch sensor', box: [8.7, 4.9] },
    { at: [35.4, 8.8], height: 0.1, material: 'white', name: 'Microphone light: red while the microphone listens', box: [1.2, 1.8] },
    ...RINGS.map((x, i): Solid => ({ at: [x, 39.5], height: 0.05, material: 'gold', name: `Ring ${['0', '1', '2', '3V', 'GND'][i]}, for a crocodile clip or a 4 mm plug`, box: [4.9, 3.8] })),
    back(25.93, 2.08, 2.7, { material: 'metal', name: 'USB socket (Micro-B), on the back', box: [8, 5.5] }),
    back(16.27, 3.11, 4.55, { material: 'plastic', name: 'Reset and power button, on the back', box: [6, 6] }),
    back(6.97, 4.22, 5.5, { material: 'plastic', name: 'Battery socket (JST), for 2 AAA cells, on the back', box: [7.9, 7.6] }),
    back(39.61, 16.83, 0.85, { angle: 45, material: 'chip', name: 'Nordic nRF52833, the chip that runs the program and has the radio, on the back', box: [7, 7] }),
    back(10.81, 17.72, 0.65, { angle: 45, material: 'chip', name: 'Interface chip: it speaks USB and loads the program, on the back', box: [5, 5] }),
    back(25.81, 20.23, 3, { angle: 45, material: 'plastic', name: 'Speaker, on the back', box: [8.5, 8.5] }),
    back(33.39, 10.71, 1.1, { angle: 315, material: 'metal', name: 'Microphone, on the back. It listens through a tiny hole', box: [3.8, 3] }),
    back(42.7, 29.91, 1, { material: 'chip', name: 'LSM303AGR, the motion sensor and compass, on the back', box: [2, 2] }),
    back(46.11, 22.42, 0.6, { angle: 315, material: 'gold', name: '32 MHz crystal, the clock of the chip, on the back', box: [3.2, 2.5] }),
    back(33.1, 2.04, 0.6, { material: 'white', name: 'Red light: the board has power, on the back', light: { from: 'power', colour: 'red' }, box: [0.8, 1.6] }),
    back(20.84, 1.7, 0.6, { material: 'white', name: 'Yellow light: the board is connected to USB, on the back', box: [0.8, 1.6] }),
  ],
  facts: [
    { name: 'Chip', value: 'Nordic nRF52833, Arm Cortex-M4 with fast floating point', source: 1 },
    { name: 'Clock', value: '64 MHz', source: 1 },
    { name: 'Program memory', value: '512 KB flash', source: 1 },
    { name: 'Working memory', value: '128 KB RAM', source: 1 },
    { name: 'Radio', value: 'Bluetooth 5.1 Low Energy, and a simple radio from micro:bit to micro:bit, both at 2.4 GHz', source: 1 },
    { name: 'Voltage of the pins', value: '3.3 V. A pin stands 0.3 V more than the supply and no more, so never 5 V', group: 'limits', source: 0 },
    { name: 'Current of one pin', value: '5 mA when the program sets it to high drive, about 1 mA otherwise', group: 'limits', source: 0 },
    { name: '3V ring as an output', value: '190 mA at most for all your parts together', group: 'limits', source: 2 },
    { name: 'Supply', value: 'USB, a battery of 3 V, or 1.7 to 3.6 V at the 3V ring', group: 'electrical', source: 3 },
    { name: 'Regulator', value: '3.3 V, 300 mA with what the board itself needs', group: 'electrical', source: 3 },
    { name: 'Edge connector', value: '25 strips: 5 rings and 20 small ones, 1.27 mm apart. Only the front has signals. The rings are joined to the back', source: 0 },
    { name: 'Printed names', value: 'only 0, 1, 2, 3V and GND are printed, on the rings. P0 is the ring 0', source: 0 },
    { name: 'Free pins', value: 'P0, P1, P2, P8, P9 and P13 to P16. The others also work the display, the buttons or I2C', source: 0 },
    { name: 'PWM', value: 'on 3 pins at the same time, of any you choose', source: 0 },
    { name: 'Analog inputs', value: '6: P0, P1, P2, P3, P4 and P10. 10 bit: 0 to 1023', source: 1 },
    { name: 'Touch', value: 'P0, P1, P2 and the logo', source: 0 },
    { name: 'I2C', value: 'P20 (SDA) and P19 (SCL)', source: 0 },
    { name: 'SPI', value: 'P13 (SCK), P14 (MISO), P15 (MOSI)', source: 0 },
    { name: 'Display', value: '25 red lights in 5 rows of 5. It can also measure how bright the room is', source: 1 },
    { name: 'Sensors', value: 'motion and compass (LSM303AGR), microphone, and temperature inside the chip', source: 1 },
    { name: 'Speaker', value: 'on the back. It plays the same sound as the pin you choose', source: 1 },
    { name: 'USB socket', value: 'Micro-B. A program is copied to the board as to a USB stick', group: 'package', source: 2 },
    { name: 'Size', value: '51.6 x 42 mm, 11.65 mm deep with all parts. The board itself is 1.6 mm thick', group: 'package', source: 4 },
    { name: 'Rings', value: 'holes of 4 mm, for a banana plug or a crocodile clip', group: 'package', source: 1 },
  ],
  warnings: [
    'No pin stands 5 V. The limit is 0.3 V above the supply of the board.',
    'The 3V ring goes straight to the chips. Never give it more than 3.6 V: a full LiPo battery (4.2 V) is too much.',
    'One pin gives only a few mA. Use a transistor for a motor or anything larger than a small light.',
    'Do not let a crocodile clip on a ring touch the small strip beside it.',
    'Never join 3V and GND, not even for a moment.',
  ],
  page: 'https://tech.microbit.org/hardware/2-0-revision/',
  sources: [
    { for: 'the order, the chip pin and the functions of every pin on the edge; the resistors; the volts and amps of a pin; 3 PWM pins at a time', title: 'Micro:bit Educational Foundation, Edge connector and pinout (V2 table)', url: 'https://tech.microbit.org/hardware/edge-connector/' },
    { for: 'chip, memory, radio, display, buttons, sensors, speaker, microphone, 1.27 mm between the strips', title: 'Micro:bit Educational Foundation, Hardware description, V2', url: 'https://tech.microbit.org/hardware/2-0-revision/' },
    { for: 'second check: which pin of the chip goes to which pin of the edge; 190 mA for your parts; the depth with all parts', title: 'Micro:bit Educational Foundation, Schematics and V2 pin map', url: 'https://tech.microbit.org/hardware/schematic/' },
    { for: 'the supply range, the regulator, the 3V ring, the red light', title: 'Micro:bit Educational Foundation, Power supply', url: 'https://tech.microbit.org/hardware/power-supply/' },
    { for: 'drawing with sizes: the outline, the thickness, the rings, the display, the buttons and every part on the back', title: 'Micro:bit Educational Foundation, micro:bit V2 assembly drawing (PDF)', url: 'https://tech.microbit.org/hardware/assets/Microbit_V2_Assembly.pdf' },
    { for: 'part numbers and the colours of the lights', title: 'Micro:bit Educational Foundation, V2.00 bill of materials', url: 'https://github.com/microbit-foundation/microbit-v2-hardware/tree/main/V2.00' },
    { for: 'second check: the chip pin of P0 to P16, and the name of the board for building', title: 'Arduino core for Nordic nRF5 boards, boards.txt and the BBCmicrobitV2 variant', url: 'https://github.com/sandeepmistry/arduino-nRF5' },
  ],
};

/** Shown to the user beside the board. */
export const notes: BoardNotes = {
  colour: 'black',
  estimated: [
    'The heights of the USB socket, the chips, the microphone and the crystal are usual sizes. The buttons, the battery socket and the speaker have their true heights.',
    'The USB socket is drawn 0.7 mm over the edge of the board.',
    'The gold of the rings is drawn below the holes only. The small dents in the lower edge, one under each ring, are left out.',
    'The logo is drawn as a rectangle. It really has round ends.',
    'The place of the microphone light is read from the maker\'s picture of the front.',
    'The drawing is of version V2.00. Later ones (V2.2) have another interface chip.',
    'The maker gives 190 mA in most places and 270 mA in others for the 3V ring. The smaller number is used here.',
  ],
  usualAmps: 'What a pin gives when the program sets it to high drive. Without that it is about 1 mA.',
};
