// WeAct "Black Pill" with the STM32F411CEU6, version 3.1, seen from above with the USB socket at the top. Lengths are millimetres.
// Pins, size and places are from WeAct's schematic and its drawing of the board (turned a quarter to the right).
import type { BoardDef } from '@anu/contract';
import { stm32, STM32_AMPS, type Stm32Options } from '../chips/stm32.ts';
import { ground, line, strip } from '../make.ts';
import type { BoardNotes } from '../notes.ts';

const [WIDE, LONG, THICK] = [20.78, 52.81, 1.6];
const [LEFT, RIGHT, FIRST] = [2.78, 18, 1.39];
/** The corners are cut off. */
const CUT = 0.48;

const io = (pin: string, options?: Stm32Options) => stm32('F411', pin, options);
const USB = 'Also a data line of the USB socket. Leave it free if you use USB.';
const CRYSTAL = 'The 32.768 kHz crystal of the clock is on this pin.';
const FLASH = 'A flash chip can be soldered under the board, and this pin then works it.';

const three = (id: string, name = '3V3') =>
  ({ id, name, kind: 'power', functions: ['3.3 V out', '3.3 V in, when no other supply is connected'], volts: 3.6, amps: null, warning: 'Joined straight to the supply of the chip. Never connect 5 V here.' }) as const;
const five = (id: string) =>
  ({ id, name: '5V', kind: 'power', functions: ['5 V in, to the 3.3 V regulator', 'the 5 V of USB, out, a little less because of a diode'], volts: 5.5, amps: null, warning: 'Never lead it to a pin of the chip that takes 3.3 V only (A0, B5 and the analog inputs).' }) as const;

const left = line(LEFT, FIRST, 'down', [
  io('pb12'),
  io('pb13'),
  io('pb14'),
  io('pb15'),
  io('pa8'),
  io('pa9', { first: ['the usual TX (serial out)'] }),
  io('pa10', { first: ['the usual RX (serial in)'] }),
  io('pa11', { warning: USB }),
  io('pa12', { warning: USB }),
  io('pa15'),
  io('pb3'),
  io('pb4'),
  io('pb5'),
  io('pb6', { first: ['the usual I2C SCL'] }),
  io('pb7', { first: ['the usual I2C SDA'] }),
  io('pb8'),
  io('pb9'),
  five('5v2'),
  ground(2, 'G'),
  three('3v32'),
]);
const right = line(RIGHT, FIRST, 'down', [
  five('5v'),
  ground(1, 'G'),
  three('3v3'),
  io('pb10'),
  io('pb2', { first: ['BOOT1: with the BOOT0 button it chooses where the chip starts from'], warning: 'A resistor on the board pulls it low. Keep it low while the board starts with BOOT0 pressed.' }),
  io('pb1'),
  io('pb0'),
  io('pa7', { first: ['the usual SPI MOSI'], warning: FLASH }),
  io('pa6', { first: ['the usual SPI MISO'], warning: FLASH }),
  io('pa5', { first: ['the usual SPI SCK'], warning: FLASH }),
  io('pa4', { first: ['the usual SPI SS'], warning: FLASH }),
  io('pa3'),
  io('pa2'),
  io('pa1'),
  io('pa0', { first: ['the KEY button: low while it is pressed'], warning: 'Also on the KEY button. Use INPUT_PULLUP to read the button.' }),
  { id: 'reset', name: 'R', kind: 'control', functions: ['reset: low starts the program again'], chip: 'NRST', volts: 5.5, amps: null, warning: 'Also on the NRST button. Pull it low only, and never drive it high.' },
  io('pc15', { warning: CRYSTAL }),
  io('pc14', { warning: CRYSTAL }),
  io('pc13', { first: ['the blue light on the board: on when the pin is low'], warning: 'Also works the blue light on the board.' }),
  { id: 'vbat', name: 'VB', kind: 'power', functions: ['a battery, in: keeps the clock running while the board is off'], volts: 3.6, amps: null, warning: 'Goes to the chip through a diode. Never more than 3.6 V: a 3 V coin cell fits, a lithium battery does not.' },
]);
const debug = line(6.67, 45.9, 'right', [
  three('3v33'),
  io('pa13', { name: 'DIO', first: ['debugging and loading programs with an ST-LINK'] }),
  io('pa14', { name: 'SCK', first: ['debugging and loading programs with an ST-LINK'] }),
  ground(3),
]);

export const board: BoardDef = {
  id: 'blackpill',
  name: 'WeAct Black Pill (STM32F411CEU6)',
  about: 'A small, strong board: an STM32F411 at 100 MHz with 512 KB of flash, 32 pins that work at 3.3 V, 10 analog inputs, USB-C and a button.',
  build: 'STMicroelectronics:stm32:GenF4:pnum=BLACKPILL_F411CE',
  virtual: 'information',
  size: [WIDE, LONG, THICK],
  outline: [
    [CUT, 0],
    [WIDE - CUT, 0],
    [WIDE, CUT],
    [WIDE, LONG - CUT],
    [WIDE - CUT, LONG],
    [CUT, LONG],
    [0, LONG - CUT],
    [0, CUT],
  ],
  holes: [],
  pins: [...left, ...right, ...debug],
  solids: [
    { at: [10.4, 3], height: 3.2, material: 'metal', name: 'USB socket (USB-C)', box: [9, 7.7] },
    { at: [14.8, 9.9], height: 0.9, material: 'chip', name: 'Diode between USB and the 5V pins', box: [1.25, 1.7] },
    { at: [11.2, 10.4], height: 1, material: 'chip', name: 'Two diodes: the clock runs from the board or from the battery at VB', box: [2.9, 1.3] },
    { at: [12.8, 15.1], height: 2, material: 'plastic', name: 'NRST button: starts the program again', box: [3.3, 4.2] },
    { at: [8.1, 15.1], height: 2, material: 'plastic', name: 'BOOT0 button: hold it, press and release NRST, and the board waits for a program', box: [3.3, 4.2] },
    { at: [10.5, 26.3], height: 0.6, angle: 45, material: 'chip', name: 'STM32F411CEU6, the chip that runs the program', text: 'STM32F411', textTurn: 315, box: [7, 7] },
    { at: [13, 35.5], height: 0.8, material: 'metal', name: '25 MHz crystal, the clock of the chip', box: [3.2, 2.5] },
    { at: [8.66, 35.5], height: 0.8, material: 'metal', name: '32.768 kHz crystal, for a clock that knows the time', box: [3.2, 1.5] },
    { at: [8.5, 41], height: 2, material: 'plastic', name: 'KEY button: joins A0 to ground', box: [3.3, 4.2] },
    { at: [12.3, 41.3], height: 1.1, material: 'chip', name: '3.3 V regulator (ME6231)', box: [2.9, 1.5] },
    { at: [15.35, 41.7], height: 0.6, material: 'white', name: 'C13 light, blue: on when pin C13 is low', light: { from: 'pc13', colour: 'blue' }, box: [0.8, 1.6] },
    { at: [5.45, 41.7], height: 0.6, material: 'white', name: 'PWR light, red: the board has 3.3 V', light: { from: 'power', colour: 'red' }, box: [0.8, 1.6] },
    strip('Pin strip: B12 to 3V3', THICK, left),
    strip('Pin strip: 5V to VB', THICK, right),
  ],
  facts: [
    { name: 'Chip', value: 'STM32F411CEU6, in a UFQFPN48 case', source: 1 },
    { name: 'Processor', value: '1 core (Arm Cortex-M4 with floating point), up to 100 MHz', source: 0 },
    { name: 'Program memory', value: '512 KB flash', source: 0 },
    { name: 'Working memory', value: '128 KB SRAM', source: 0 },
    { name: 'Crystals', value: '25 MHz for the chip, 32.768 kHz for the clock', source: 1 },
    { name: 'Voltage of the pins', value: '3.3 V. They stand 5 V, but not A0 and B5, and not a pin that is read as an analog input: 3.6 V is the most there', group: 'limits', source: 0 },
    { name: 'Current of one pin', value: '8 mA as usual, 20 mA with a weaker signal, 3 mA for C13 to C15. The chip can be damaged above 25 mA', group: 'limits', source: 0 },
    { name: 'Current of all pins together', value: '120 mA at most', group: 'limits', source: 0 },
    { name: '3.3 V pins', value: '500 mA at most, with what the board itself needs, and less when the regulator gets hot', group: 'limits', source: 5 },
    { name: 'Supply', value: 'USB, or 5 V at a 5V pin, or 3.3 V at a 3V3 pin', group: 'electrical', source: 6 },
    { name: 'Supply of the chip', value: '1.7 to 3.6 V', group: 'electrical', source: 0 },
    { name: 'Header pins', value: '40: 32 for signals, and 8 for the supply, ground and reset. 4 more are for debugging', source: 1 },
    { name: 'Analog inputs', value: '10: A0 to A7, B0 and B1, of 12 bits', source: 0 },
    { name: 'PWM', value: 'on 25 of the 32 pins. Two pins with the same PWM name always do the same', source: 3 },
    { name: 'Interrupts', value: 'on every pin. Pins with the same number, such as A0 and B0, share one: use only one of them', source: 0 },
    { name: 'Serial', value: 'A9 (TX) and A10 (RX), and also A2 and A3, A11 and A12', source: 3 },
    { name: 'I2C', value: 'B7 (SDA) and B6 (SCL), and two more on other pins', source: 3 },
    { name: 'SPI', value: 'A4 (SS), A5 (SCK), A6 (MISO) and A7 (MOSI), and four more on other pins', source: 3 },
    { name: 'Lights on the board', value: 'blue on C13, on when the pin is LOW. Red: the board has power', source: 1 },
    { name: 'Buttons', value: 'KEY on A0, NRST (reset) and BOOT0', source: 1 },
    { name: 'Loading a program', value: 'over USB: hold BOOT0, press and release NRST, then release BOOT0. Or with an ST-LINK at the debug pins', source: 4 },
    { name: 'USB', value: 'USB-C socket, straight to the chip at A11 and A12', source: 1 },
    { name: 'Room for more memory', value: 'a place for a flash chip under the board. It comes empty', source: 1 },
    { name: 'Size', value: '52.81 x 20.78 mm, 1.6 mm thick', group: 'package', source: 2 },
    { name: 'Pin rows', value: '2 rows of 20 pins, 2.54 mm apart, the rows 15.22 mm apart', group: 'package', source: 2 },
  ],
  warnings: [
    'The pins work at 3.3 V. A0 and B5 do not stand 5 V, and no pin does while it is an analog input.',
    'Never connect 5 V to a 3V3 pin: it goes straight to the chip.',
    'Keep each pin at or below 20 mA, and all of them together below 120 mA.',
    'C13, C14 and C15 are weak: 3 mA at most, and only to pull low.',
    'A11 and A12 are the USB lines. Leave them free if you use USB.',
    'Version 3.1 has a diode between USB and the 5V pins. Older versions may not: there, never connect USB and another 5 V supply at the same time.',
  ],
  page: 'https://github.com/WeActStudio/WeActStudio.MiniSTM32F4x1',
  sources: [
    { for: 'what the pins of the chip can do; which stand 5 V, and that no analog input does; the limits of the currents; 3 mA for PC13 to PC15; memory, clock and supply; the way the words on the chip run', title: 'ST, STM32F411xC/xE datasheet (DS10314, revision 8)', url: 'https://www.st.com/resource/en/datasheet/stm32f411ce.pdf' },
    { for: 'the order of the 40 header pins and of the debug pins; the lights and their colours, the buttons, the diodes, the crystals, USB and the place for a flash chip', title: 'WeAct Studio, MiniF4x1Cx V3.1 schematic', url: 'https://github.com/WeActStudio/WeActStudio.MiniSTM32F4x1/blob/master/Hardware/MiniF4x1Cx_V31%20SchDoc.pdf' },
    { for: 'the size, the distance of the pin rows, the outline and the places of all pins and parts', title: 'WeAct Studio, MiniF4x1Cx V3.1 board shape', url: 'https://github.com/WeActStudio/WeActStudio.MiniSTM32F4x1/tree/master/Hardware' },
    { for: 'the name of the board for building; PWM, serial, I2C and SPI of every pin; the usual pins in Arduino code; the light and the button', title: 'Arduino core for STM32 (stm32duino), boards.txt and variants/STM32F4xx/F411C(C-E)(U-Y)', url: 'https://github.com/stm32duino/Arduino_Core_STM32/tree/main/variants/STM32F4xx/F411C(C-E)(U-Y)' },
    { for: 'how to load a program, 1.6 mm thick, what is different in each version; its pinout picture by Richard Balint as a second check of the pins that stand 5 V', title: 'WeAct Studio, MiniSTM32F4x1 (README)', url: 'https://github.com/WeActStudio/WeActStudio.MiniSTM32F4x1' },
    { for: 'what the 3.3 V regulator gives', title: 'ME6231 datasheet, in the files of WeAct Studio', url: 'https://github.com/WeActStudio/WeActStudio.MiniSTM32F4x1/blob/master/Datasheet/ME6231A33M3G.PDF' },
    { for: 'second check of the order and names of all pins, and how the board can be supplied (version 2.0)', title: 'STM32-base, WeAct Black Pill V2.0', url: 'https://stm32-base.org/boards/STM32F411CEU6-WeAct-Black-Pill-V2.0' },
  ],
};

/** Shown to the user beside the board. */
export const notes: BoardNotes = {
  colour: 'black',
  estimated: [
    'The places of the parts are read from WeAct\'s drawing, to about 0.2 mm. It gives numbers only for the size and the distance of the pin rows.',
    'The heights of the parts are usual sizes for such parts, not measured.',
    'The board comes with loose pin strips. It is drawn with the two long ones, as it is used in a breadboard, and without the one for debugging.',
    'It is drawn as version 3.1. Older versions and copies have other small parts, but the same pins.',
  ],
  usualAmps: STM32_AMPS,
};
