// STM32 "Blue Pill", seen from above with the USB socket at the top. Lengths are millimetres.
// Nobody signs this board: many makers copy it. The pins are from the schematic that goes with it, checked against photos and the Arduino core.
import type { BoardDef } from '@anu/contract';
import { stm32, STM32_AMPS, type Stm32Options } from '../chips/stm32.ts';
import { ground, line, strip } from '../make.ts';
import type { BoardNotes } from '../notes.ts';

const [WIDE, LONG, THICK] = [22.86, 53.34, 1.6];
const [LEFT, RIGHT, FIRST] = [3.81, 19.05, 2.54];

const io = (pin: string, options?: Stm32Options) => stm32('F103', pin, options);
const JTAG = 'A debug pin (JTAG) when the chip starts. Arduino code sets it free by itself; other code has to switch JTAG off first.';
const USB = 'Also a data line of the USB socket. Leave it free if you use USB.';
const CRYSTAL = 'The 32.768 kHz crystal of the clock is on this pin.';
const BATTERY = 'Never more than 3.6 V: a 3 V coin cell fits, a lithium battery does not.';

const three = (id: string) =>
  ({ id, name: '3.3', kind: 'power', functions: ['3.3 V out', '3.3 V in, when no other supply is connected'], volts: 3.6, amps: null, warning: 'Joined straight to the supply of the chip. Never connect 5 V here.' }) as const;

const left = line(LEFT, FIRST, 'down', [
  io('pb12'),
  io('pb13'),
  io('pb14'),
  io('pb15'),
  io('pa8'),
  io('pa9', { first: ['the usual TX (serial out)', 'loads programs through a serial adapter'] }),
  io('pa10', { first: ['the usual RX (serial in)', 'loads programs through a serial adapter'] }),
  io('pa11', { warning: USB }),
  io('pa12', { warning: `${USB} A resistor on the board pulls it up.` }),
  io('pa15', { warning: JTAG }),
  io('pb3', { warning: JTAG }),
  io('pb4', { warning: JTAG }),
  io('pb5'),
  io('pb6', { first: ['the usual I2C SCL'] }),
  io('pb7', { first: ['the usual I2C SDA'] }),
  io('pb8'),
  io('pb9'),
  { id: '5v', name: '5V', kind: 'power', functions: ['5 V in, to the 3.3 V regulator', 'the 5 V of USB, out'], volts: 5.5, amps: null, warning: 'Joined straight to USB with no protection. Never connect USB and another 5 V supply at the same time.' },
  ground(3, 'G'),
  three('3v32'),
]);
const right = line(RIGHT, FIRST, 'down', [
  ground(1, 'G'),
  ground(2, 'G'),
  three('3v3'),
  { id: 'reset', name: 'R', kind: 'control', functions: ['reset: low starts the program again'], chip: 'NRST', volts: 3.6, amps: null, warning: 'Pulled up to 3.3 V on the board. Never give it 5 V.' },
  io('pb11'),
  io('pb10'),
  io('pb1'),
  io('pb0'),
  io('pa7', { first: ['the usual SPI MOSI'] }),
  io('pa6', { first: ['the usual SPI MISO'] }),
  io('pa5', { first: ['the usual SPI SCK'] }),
  io('pa4', { first: ['the usual SPI SS'] }),
  io('pa3'),
  io('pa2'),
  io('pa1'),
  io('pa0'),
  io('pc15', { warning: CRYSTAL }),
  io('pc14', { warning: CRYSTAL }),
  io('pc13', { first: ['the light on the board: on when the pin is low'], warning: 'Also works the light on the board.' }),
  { id: 'vbat', name: 'VB', kind: 'power', functions: ['1.8 to 3.6 V in, from a battery: keeps the clock running while the board is off'], chip: 'VBAT', volts: 3.6, amps: null, warning: BATTERY },
]);
// The four pins at the end point away from the board. These are the places where they go through it.
const debug = line(7.62, 47.15, 'right', [
  { ...three('3v33'), name: '3V3' },
  io('pa13', { name: 'DIO', first: ['debugging and loading programs with an ST-LINK'] }),
  io('pa14', { name: 'CLK', first: ['debugging and loading programs with an ST-LINK'] }),
  ground(4),
]);

export const board: BoardDef = {
  id: 'bluepill',
  name: 'STM32 Blue Pill (F103C8T6)',
  about: 'A very cheap, fast board without a known maker: an STM32F103 at 72 MHz with 32 pins that work at 3.3 V, 10 analog inputs, USB and CAN.',
  build: 'STMicroelectronics:stm32:GenF1:pnum=BLUEPILL_F103C8',
  virtual: 'information',
  size: [WIDE, LONG, THICK],
  holes: [],
  pins: [...left, ...right, ...debug],
  solids: [
    { at: [11.43, 2.35], height: 2.6, material: 'metal', name: 'USB socket (Micro-B)', box: [7.5, 6.3] },
    { at: [14.5, 14.2], height: 2.54, material: 'plastic', name: 'BOOT0 and BOOT1: two jumpers choose where the chip starts from', box: [5.08, 7.62] },
    { at: [15.77, 12.93], z: 3.2, height: 5.9, material: 'plastic', name: 'Jumper of BOOT0, on 0: the chip starts your program', box: [2.4, 5] },
    { at: [13.23, 12.93], z: 3.2, height: 5.9, material: 'plastic', name: 'Jumper of BOOT1, on 0', box: [2.4, 5] },
    { at: [8.7, 15.1], height: 1.6, material: 'plastic', name: 'RESET button', box: [5, 5] },
    { at: [11.45, 26.9], height: 1.4, angle: 45, material: 'chip', name: 'STM32F103C8T6, the chip that runs the program', text: 'STM32F103', textTurn: 315, box: [7, 7] },
    { at: [11.3, 35.8], height: 3.5, material: 'metal', name: '8 MHz crystal, the clock of the chip', text: '8.000', textTurn: 0, box: [10.9, 4.5] },
    { at: [11.1, 41.4], height: 2.5, material: 'chip', name: '32.768 kHz crystal, for a clock that knows the time', box: [8, 3.3] },
    { at: [14.9, 45.2], height: 0.8, material: 'white', name: 'PWR light: the board has 3.3 V', light: { from: 'power', colour: 'red' }, box: [1.9, 1.1] },
    { at: [7.5, 45.2], height: 0.8, material: 'white', name: 'PC13 light: on when pin C13 is low', light: { from: 'pc13', colour: 'green' }, box: [1.9, 1.1] },
    { at: [11.43, 50.2], height: 3.1, material: 'plastic', name: 'Debug header (SWD), for an ST-LINK', box: [10.1, 2.4] },
    ...debug.map((pin) => ({ at: [pin.x, 52.25] as const, z: 1.2, height: 0.64, material: 'gold' as const, name: `Debug pin ${pin.name}`, box: [0.64, 10.2] as const })),
    strip('Pin strip: B12 to 3.3', THICK, left),
    strip('Pin strip: G to VB', THICK, right),
  ],
  facts: [
    { name: 'Chip', value: 'STM32F103C8T6, in an LQFP48 case', source: 1 },
    { name: 'Processor', value: '1 core (Arm Cortex-M3), up to 72 MHz', source: 0 },
    { name: 'Program memory', value: '64 KB flash', source: 0 },
    { name: 'Working memory', value: '20 KB SRAM', source: 0 },
    { name: 'Crystals', value: '8 MHz for the chip, 32.768 kHz for the clock', source: 1 },
    { name: 'Voltage of the pins', value: '3.3 V. A0 to A7, B0, B1, B5 and C13 to C15 stand 3.6 V at most. The others stand 5 V', group: 'limits', source: 0 },
    { name: 'Current of one pin', value: '8 mA as usual, 20 mA with a weaker signal, 3 mA for C13 to C15. The chip can be damaged above 25 mA', group: 'limits', source: 0 },
    { name: 'Current of all pins together', value: '150 mA at most, with what the chip itself needs', group: 'limits', source: 0 },
    { name: '3.3 V pins', value: '300 mA at most, with what the board itself needs (regulator TX6211B; other makers use other regulators)', group: 'limits', source: 2 },
    { name: 'Supply', value: 'USB, or 5 V at the 5V pin, or 3.3 V at a 3.3 pin', group: 'electrical', source: 2 },
    { name: 'Supply of the chip', value: '2.0 to 3.6 V', group: 'electrical', source: 0 },
    { name: 'Header pins', value: '40: 32 for signals, and 8 for the supply, ground and reset. 4 more are for debugging', source: 1 },
    { name: 'Analog inputs', value: '10: A0 to A7, B0 and B1, of 12 bits', source: 0 },
    { name: 'PWM', value: 'on 25 of the 32 pins. Two pins with the same PWM name always do the same', source: 3 },
    { name: 'Interrupts', value: 'on every pin. Pins with the same number, such as A0 and B0, share one: use only one of them', source: 0 },
    { name: 'Serial', value: 'A9 (TX) and A10 (RX), and also A2 and A3, B10 and B11', source: 3 },
    { name: 'I2C', value: 'B7 (SDA) and B6 (SCL), and a second one on B11 (SDA) and B10 (SCL)', source: 3 },
    { name: 'SPI', value: 'A4 (SS), A5 (SCK), A6 (MISO) and A7 (MOSI), and a second one on B12 to B15', source: 3 },
    { name: 'Light on the board', value: 'on C13. It is on when the pin is LOW', source: 1 },
    { name: 'Loading a program', value: 'with an ST-LINK at the debug header, or through a serial adapter at A9 and A10 with BOOT0 on 1. Through USB only after a USB bootloader was put on the board', source: 0 },
    { name: 'USB', value: 'Micro-B socket, straight to the chip at A11 and A12', source: 1 },
    { name: 'USB resistor', value: 'R10 should be 1.5 kilohm. Many boards have 4.7 or 10 kilohm there, and some computers then do not find the board', source: 2 },
    { name: 'Copies of the chip', value: 'Some boards have a copy of the chip that only looks like one from ST. Some copies do not work properly', source: 4 },
    { name: 'Size', value: '53.34 x 22.86 mm', group: 'package', source: 5 },
    { name: 'Pin rows', value: '2 rows of 20 pins, 2.54 mm apart, the rows 15.24 mm apart', group: 'package', source: 5 },
  ],
  warnings: [
    'The pins work at 3.3 V. A0 to A7, B0, B1, B5 and C13 to C15 can be damaged by 5 V.',
    'The 5V pin is joined straight to USB. Never connect USB and another 5 V supply at the same time.',
    'Never connect 5 V to a 3.3 pin: it goes straight to the chip.',
    'Keep each pin at or below 20 mA, and all of them together below 150 mA.',
    'C13, C14 and C15 are weak: 3 mA at most, and only to pull low.',
    'Many boards have a wrong USB resistor (R10) or a copy of the chip. If USB does not work, that is often the reason.',
  ],
  page: 'https://stm32-base.org/boards/STM32F103C8T6-Blue-Pill',
  sources: [
    { for: 'what the pins of the chip can do, which stand 5 V, 3.6 V on the others; the limits of the currents; 3 mA for PC13 to PC15; memory, clock and supply; loading through USART1; 1.5 kilohm at USB D+', title: 'ST, STM32F103x8/xB datasheet (DS5319, revision 20)', url: 'https://www.st.com/resource/en/datasheet/stm32f103c8.pdf' },
    { for: 'the order of the 40 header pins and of the debug header; the light at PC13, the jumpers, the crystals, USB and the 5V pin', title: 'Schematic of the STM32F103C8T6 board (vcc-gnd.com, 2016), at STM32-base', url: 'https://stm32-base.org/assets/pdf/boards/original-schematic-STM32F103C8T6-Blue_Pill.pdf' },
    { for: 'second check of all pin names; the regulator and its 300 mA; the wrong USB resistor; the warning about the 5V pin; the photos from which the places of the parts and the way of the chip are read', title: 'STM32-base, STM32F103C8T6 Blue Pill', url: 'https://stm32-base.org/boards/STM32F103C8T6-Blue-Pill' },
    { for: 'the name of the board for building; PWM, serial, I2C, SPI and CAN of every pin; the usual pins in Arduino code; the debug pins that Arduino code sets free', title: 'Arduino core for STM32 (stm32duino), boards.txt and variants/STM32F1xx/F103C8T_F103CB(T-U)', url: 'https://github.com/stm32duino/Arduino_Core_STM32/tree/main/variants/STM32F1xx/F103C8T_F103CB(T-U)' },
    { for: 'copies of the chip on Blue Pill boards, and what they do wrong', title: 'Greaseweazle wiki, STM32 Fakes', url: 'https://github.com/keirf/greaseweazle/wiki/STM32-Fakes' },
    { for: 'the size of the board and the places of the 40 header pins', title: 'KiCad footprint library, proposed BluePill.kicad_mod (merge request 1917)', url: 'https://gitlab.com/kicad/libraries/kicad-footprints/-/merge_requests/1917' },
  ],
};

/** Shown to the user beside the board. */
export const notes: BoardNotes = {
  colour: 'blue',
  estimated: [
    'Many makers build this board, and each does it a little differently. It is drawn as on the photos of STM32-base.',
    'The places and sizes of the parts are read from a photo, to about 0.4 mm. Only the size of the board and the two rows of pins are from a drawing.',
    'The board is drawn 1.6 mm thick, the usual thickness, and the heights of the parts are usual sizes for such parts.',
    'The colours of the two lights are the common ones, red for power and green for C13. Some boards have others.',
    'The 3.3 V regulator is on the underside and is not drawn. The debug pins are drawn as bars that point away from the board.',
  ],
  usualAmps: STM32_AMPS,
};
