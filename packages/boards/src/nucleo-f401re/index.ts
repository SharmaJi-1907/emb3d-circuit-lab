// ST NUCLEO-F401RE (board MB1136), seen from above with the ST-LINK part and its USB socket at the top. Lengths are millimetres.
// The pins are from the tables of ST's user manual UM1724, and the places from its drawing with sizes.
import type { BoardDef, Solid } from '@anu/contract';
import { stm32, STM32_AMPS, type Stm32Options } from '../chips/stm32.ts';
import { ground, header, line, type PinFacts } from '../make.ts';
import type { BoardNotes } from '../notes.ts';

const [WIDE, LONG, THICK] = [70, 82.5, 1.6];
/** The columns of the two Arduino sides and of the four morpho rows, and the lowest pin of all of them. */
const [UNO_LEFT, UNO_RIGHT] = [10.87, 59.13];
const MORPHO = [3.25, 5.79, 64.21, 66.75] as const;
const BOTTOM = 77.46;

const io = (pin: string, options?: Stm32Options) => stm32('F401', pin, { name: pin.toUpperCase(), ...options });

/** The pins with an Arduino name, and what this board does with them. Each is on the morpho header too. */
const ARDUINO: Readonly<Record<string, { readonly name: string; readonly first?: string; readonly warning?: string }>> = {
  pa3: { name: 'D0', first: 'RX of Serial in Arduino code, from the ST-LINK', warning: 'As delivered this header pin is not joined to the chip: PA3 goes to the ST-LINK, for the serial monitor. To use it here, close solder bridge SB62 and open SB13 and SB14.' },
  pa2: { name: 'D1', first: 'TX of Serial in Arduino code, to the ST-LINK', warning: 'As delivered this header pin is not joined to the chip: PA2 goes to the ST-LINK, for the serial monitor. To use it here, close solder bridge SB63 and open SB13 and SB14.' },
  pa10: { name: 'D2' },
  pb3: { name: 'D3', warning: 'Also joined to the ST-LINK, as the trace output (SWO) of the debugger.' },
  pb5: { name: 'D4' },
  pb4: { name: 'D5' },
  pb10: { name: 'D6' },
  pa8: { name: 'D7' },
  pa9: { name: 'D8' },
  pc7: { name: 'D9' },
  pb6: { name: 'D10', first: 'the usual SPI SS' },
  pa7: { name: 'D11', first: 'the usual SPI MOSI' },
  pa6: { name: 'D12', first: 'the usual SPI MISO' },
  pa5: { name: 'D13', first: 'the usual SPI SCK, and the green light LD2: on when the pin is high', warning: 'Also works the green light LD2 on the board.' },
  pb9: { name: 'D14', first: 'the usual I2C SDA' },
  pb8: { name: 'D15', first: 'the usual I2C SCL' },
  pa0: { name: 'A0' },
  pa1: { name: 'A1' },
  pa4: { name: 'A2' },
  pb0: { name: 'A3' },
  pc1: { name: 'A4' },
  pc0: { name: 'A5' },
};

/** A pin on the Arduino header, by its Arduino name. */
function uno(name: string): PinFacts {
  const [pin, does] = Object.entries(ARDUINO).find(([, d]) => d.name === name) ?? [];
  if (!pin || !does) throw new Error(`No chip pin for ${name}`);
  return io(pin, { id: name.toLowerCase(), name, first: [...(does.first ? [does.first] : []), `the same pin as ${pin.toUpperCase()} on the morpho header`], warning: does.warning });
}

const LINK = 'Joined to the ST-LINK, which loads and debugs programs through it. Leave it free.';
const CRYSTAL = 'As delivered (board MB1136 C-02 and later) this header pin is not joined to the chip: the 32.768 kHz crystal has the pin.';
/** What the board does with the pins that are on the morpho header only. */
const ONLY_MORPHO: Readonly<Record<string, Stm32Options>> = {
  pa13: { first: ['the ST-LINK'], warning: LINK },
  pa14: { first: ['the ST-LINK'], warning: LINK },
  pb2: { first: ['BOOT1: with BOOT0 it chooses where the chip starts from'] },
  pc13: { first: ['the blue USER button B1: low while it is pressed'], warning: 'Also on the blue USER button.' },
  pc14: { warning: CRYSTAL },
  pc15: { warning: CRYSTAL },
  ph0: { first: ['the clock of the chip, 8 MHz from the ST-LINK'], warning: 'As delivered (board MB1136 C-02 and later) this header pin is not joined to the chip: the clock from the ST-LINK has the pin.' },
  ph1: { first: ['the second pin for a crystal'] },
};

/** A pin on the morpho header, by the pin of the chip. */
function morpho(pin: string): PinFacts {
  const does = ARDUINO[pin];
  if (!does) return io(pin, ONLY_MORPHO[pin]);
  return io(pin, { first: [...(does.first ? [does.first] : []), `the same pin as ${does.name} on the Arduino header`], warning: does.warning });
}

const none = (n: number): PinFacts => ({ id: `nc${n}`, name: 'NC', kind: 'other', functions: ['not connected'], volts: null, amps: null });
const power = (id: string, name: string, functions: string[], volts: number, warning: string): PinFacts => ({ id, name, kind: 'power', functions, volts, amps: null, warning });
/** The supply pins that are on both headers. `more` is the end of the id of the second one. */
const both = {
  ioref: (more = '') => power(`ioref${more}`, 'IOREF', ['tells a shield the voltage of the pins: 3.3 V'], 3.6, 'Joined to 3.3 V on the board. It is a reference, not a supply.'),
  reset: (more = ''): PinFacts => ({ id: `reset${more}`, name: 'NRST', kind: 'control', functions: ['reset: low starts the program again'], chip: 'NRST', volts: 5.5, amps: null, warning: 'Also on the black RESET button and on the ST-LINK. Pull it low only, and never drive it high.' }),
  three: (more = '') => power(`3v3${more}`, '3V3', ['3.3 V out'], 3.6, 'Gives 3.3 V: 500 mA at most, with what the board itself needs. Never connect 5 V here.'),
  five: (more = '') => power(`5v${more}`, '5V', ['5 V out'], 5.5, 'Only gives 5 V. To feed the board with 5 V, use E5V. From USB the whole board may take 300 mA.'),
  vin: (more = '') => power(`vin${more}`, 'VIN', ['7 to 12 V in'], 12, '7 to 12 V. Move the jumper JP5 to E5V first, and take the jumper JP1 off.'),
  avdd: (more = ''): PinFacts => ({ id: `aref${more}`, name: 'AVDD', kind: 'other', functions: ['analog reference (AREF)', 'the supply of the analog part of the chip'], chip: 'VDDA', volts: 3.6, amps: null, warning: 'Joined to 3.3 V as delivered. Connect another reference only after opening solder bridge SB57.' }),
};

const supply = line(UNO_LEFT, BOTTOM - 14 * 2.54, 'down', [none(1), both.ioref(), both.reset(), both.three(), both.five(), ground(1), ground(2), both.vin()]);
const analog = line(UNO_LEFT, BOTTOM - 5 * 2.54, 'down', ['A0', 'A1', 'A2', 'A3', 'A4', 'A5'].map(uno));
const low = line(UNO_RIGHT, BOTTOM, 'up', ['D0', 'D1', 'D2', 'D3', 'D4', 'D5', 'D6', 'D7'].map(uno));
// As on an Uno, there is a wider step of 0.16 inch between D7 and D8.
const high = line(UNO_RIGHT, BOTTOM - 7 * 2.54 - 4.064, 'up', [...['D8', 'D9', 'D10', 'D11', 'D12', 'D13'].map(uno), ground(3), both.avdd(), uno('D14'), uno('D15')]);

const row = (column: 0 | 1 | 2 | 3, pins: readonly (string | PinFacts)[]) => line(MORPHO[column], BOTTOM - 18 * 2.54, 'down', pins.map((p) => (typeof p === 'string' ? morpho(p) : p)));
const cn7odd = row(0, [
  'pc10',
  'pc12',
  power('vdd', 'VDD', ['3.3 V, the supply of the chip'], 3.6, 'The supply of the chip itself. Never connect 5 V here.'),
  { id: 'boot0', name: 'BOOT0', kind: 'control', functions: ['high while the board starts: the chip waits for a program instead of running yours'], chip: 'BOOT0', volts: null, amps: null, warning: 'A resistor on the board pulls it low. Leave it free, or join it to VDD beside it with a jumper.' },
  none(2),
  none(3),
  'pa13',
  'pa14',
  'pa15',
  ground(4),
  'pb7',
  'pc13',
  'pc14',
  'pc15',
  'ph0',
  'ph1',
  power('vbat', 'VBAT', ['the supply of the clock while the board is off'], 3.6, 'Joined to 3.3 V as delivered. Connect a battery only after opening solder bridge SB45.'),
  'pc2',
  'pc3',
]);
const cn7even = row(1, [
  'pc11',
  'pd2',
  power('e5v', 'E5V', ['5 V in, from your own supply'], 5.25, '4.75 to 5.25 V, up to 500 mA. Move the jumper JP5 to E5V first, and take the jumper JP1 off.'),
  ground(5),
  none(4),
  both.ioref('2'),
  both.reset('2'),
  both.three('2'),
  both.five('2'),
  ground(6),
  ground(7),
  both.vin('2'),
  none(5),
  'pa0',
  'pa1',
  'pa4',
  'pb0',
  'pc1',
  'pc0',
]);
const cn10odd = row(2, ['pc9', 'pb8', 'pb9', both.avdd('2'), ground(8), 'pa5', 'pa6', 'pa7', 'pb6', 'pc7', 'pa9', 'pa8', 'pb10', 'pb4', 'pb5', 'pb3', 'pa10', 'pa2', 'pa3']);
const cn10even = row(3, [
  'pc8',
  'pc6',
  'pc5',
  power('u5v', 'U5V', ['the 5 V of USB, out'], 5.5, 'Has 5 V only while the USB cable is connected. From USB the whole board may take 300 mA.'),
  none(6),
  'pa12',
  'pa11',
  'pb12',
  none(7),
  ground(9),
  'pb2',
  'pb1',
  'pb15',
  'pb14',
  'pb13',
  { id: 'agnd', name: 'AGND', kind: 'ground', functions: ['ground for the analog inputs'], volts: 0, amps: null },
  'pc4',
  none(8),
  none(9),
]);

/** A jumper that sits on two pins of a header. */
const jumper = (name: string, x: number, y: number, upright = false): Solid => ({ at: [x, y], z: 3.2, height: 5.9, material: 'plastic', name, box: upright ? [2.4, 5] : [5, 2.4] });
/** Bare pins on the board, `across` from left to right and `down` from top to bottom. */
const bare = (name: string, x: number, y: number, across: number, down: number): Solid => ({ at: [x, y], height: 2.54, material: 'plastic', name, box: [across * 2.54, down * 2.54] });

export const board: BoardDef = {
  id: 'nucleo-f401re',
  name: 'ST Nucleo-F401RE',
  about: 'The board of ST itself: an STM32F401 at 84 MHz, headers for Arduino shields, almost every pin of the chip on the morpho headers, and an ST-LINK that loads and debugs programs.',
  build: 'STMicroelectronics:stm32:Nucleo_64:pnum=NUCLEO_F401RE',
  virtual: 'information',
  size: [WIDE, LONG, THICK],
  // With the two slots at the sides, where the ST-LINK part can be broken off.
  outline: [
    [1.5, 0],
    [68.5, 0],
    [70, 1.5],
    [70, 24.45],
    [53.65, 24.45],
    [53.65, 25.45],
    [70, 25.45],
    [70, 79.1],
    [68.6, 80.5],
    [48.45, 80.5],
    [46.5, 82.5],
    [13.5, 82.5],
    [11.55, 80.5],
    [1.4, 80.5],
    [0, 79.1],
    [0, 25.45],
    [16, 25.45],
    [16, 24.45],
    [0, 24.45],
    [0, 1.5],
  ],
  holes: [
    { x: 10.87, y: 27.93, d: 3.2 },
    { x: 59.13, y: 29.2, d: 3.2 },
    { x: 43.89, y: 80, d: 3.2 },
  ],
  pins: [...supply, ...analog, ...high, ...low, ...cn7odd, ...cn7even, ...cn10odd, ...cn10even],
  solids: [
    { at: [47.1, 3.1], height: 4, material: 'metal', name: 'USB socket (Mini-B) of the ST-LINK: power, loading, debugging and the serial monitor', box: [7.7, 9.2] },
    { at: [35, 15.2], height: 1.4, material: 'chip', name: 'STM32F103CB, the chip of the ST-LINK', text: 'ST-LINK', textTurn: 90, box: [7, 7] },
    { at: [25.4, 16.6], height: 3.5, material: 'metal', name: '8 MHz crystal of the ST-LINK. It gives the clock to the main chip too', box: [4.5, 10.9] },
    bare('CN2: both jumpers on, the ST-LINK works on this board. Off: on another board at CN4', 22.3, 6.45, 1, 4),
    jumper('Jumper of CN2', 22.3, 3.91, true),
    jumper('Jumper of CN2', 22.3, 8.99, true),
    bare('CN4: debug connector (SWD) for another board', 8.3, 15.2, 1, 6),
    bare('CN3: serial port of the ST-LINK (TX, RX)', 12.1, 20.95, 1, 2),
    bare('JP1: a jumper here only when the board takes less than 100 mA from USB', 34.4, 2.5, 2, 1),
    { at: [60.3, 6.3], height: 1.5, material: 'white', name: 'LD1 light, red and green: what the ST-LINK is doing', box: [3, 2.8] },
    { at: [26.7, 29.1], height: 3.4, material: 'plastic', name: 'USER button B1, blue: PC13 is low while it is pressed', box: [6.2, 6.2] },
    { at: [26.7, 29.1], z: 3.4, height: 1.6, material: 'plastic', name: 'USER button B1, blue: PC13 is low while it is pressed', round: 3.5 },
    { at: [43.3, 29.1], height: 3.4, material: 'plastic', name: 'RESET button B2, black: starts the program again', box: [6.2, 6.2] },
    { at: [43.3, 29.1], z: 3.4, height: 1.6, material: 'plastic', name: 'RESET button B2, black: starts the program again', round: 3.5 },
    { at: [29, 36.7], height: 1.6, material: 'chip', name: '5 V regulator (LD1117), for VIN', box: [3.5, 6.5] },
    { at: [21, 38.7], height: 2, material: 'chip', name: 'Capacitor of the 5 V supply', box: [4.5, 3] },
    { at: [45.7, 39.2], height: 0.9, material: 'chip', name: '3.3 V regulator (LD39050), 500 mA', box: [3, 3] },
    bare('JP5: where the 5 V come from, USB (U5V) or your own supply (E5V)', 45.8, 34.9, 3, 1),
    jumper('Jumper of JP5, on U5V: the board runs from USB', 47.07, 34.9),
    bare('JP6 (IDD): take the jumper off to measure the current of the chip', 34.4, 41.2, 2, 1),
    jumper('Jumper of JP6: the chip has power only with it', 34.4, 41.2),
    { at: [22.8, 44.3], height: 0.8, material: 'white', name: 'LD3 light, red: the board has 5 V', light: { from: 'power', colour: 'red' }, box: [1.6, 0.8] },
    { at: [44.4, 43.1], height: 0.8, material: 'white', name: 'LD2 light, green: on when D13 is high', light: { from: 'd13', colour: 'green' }, box: [1.6, 0.8] },
    { at: [32.6, 58.3], height: 1.4, material: 'chip', name: 'STM32F401RET6, the chip that runs the program', text: 'STM32F401', textTurn: 0, box: [10, 10] },
    { at: [20.4, 73.4], height: 2.5, material: 'chip', name: '32.768 kHz crystal, for a clock that knows the time', box: [8, 3.8] },
    header('CN6: Arduino header, power', supply),
    header('CN8: Arduino header, analog inputs A0 to A5', analog),
    header('CN5: Arduino header, D8 to D15', high),
    header('CN9: Arduino header, D0 to D7', low),
    header('CN7: ST morpho header, left', [...cn7odd, ...cn7even], 2.54),
    header('CN10: ST morpho header, right', [...cn10odd, ...cn10even], 2.54),
  ],
  facts: [
    { name: 'Chip', value: 'STM32F401RET6, in an LQFP64 case', source: 1 },
    { name: 'Processor', value: '1 core (Arm Cortex-M4 with floating point), up to 84 MHz', source: 1 },
    { name: 'Program memory', value: '512 KB flash', source: 1 },
    { name: 'Working memory', value: '96 KB SRAM', source: 1 },
    { name: 'Voltage of the pins', value: '3.3 V. As digital pins they stand 5 V. A pin that is read as an analog input does not: 3.6 V is the most there', group: 'limits', source: 1 },
    { name: 'Current of one pin', value: '8 mA as usual, 20 mA with a weaker signal, 3 mA for PC13 to PC15. The chip can be damaged above 25 mA', group: 'limits', source: 1 },
    { name: 'Current of all pins together', value: '120 mA at most', group: 'limits', source: 1 },
    { name: 'Current from USB', value: '300 mA at most for the board and all that is on it', group: 'limits', source: 0 },
    { name: '3.3 V pins', value: '500 mA at most, with what the board itself needs', group: 'limits', source: 0 },
    { name: 'Supply', value: 'USB, or 7 to 12 V at VIN, or 4.75 to 5.25 V at E5V. Set the jumper JP5 for the one you use', group: 'electrical', source: 0 },
    { name: 'Supply of the chip', value: '1.7 to 3.6 V', group: 'electrical', source: 1 },
    { name: 'Arduino header', value: '32 pins in the places of an Uno R3: D0 to D15, A0 to A5 and the supply', source: 0 },
    { name: 'ST morpho headers', value: '2 of 38 pins each (CN7 and CN10). The pins of the Arduino header are there again under their chip names', source: 0 },
    { name: 'Analog inputs', value: '16, of 12 bits: A0 to A5, and more on the morpho headers', source: 1 },
    { name: 'PWM', value: 'on D2 to D15, A0, A1 and A3, and on some morpho pins. The board marks only D3, D5, D6, D9, D10 and D11. Two pins with the same PWM name always do the same', source: 2 },
    { name: 'Interrupts', value: 'on every pin. Pins with the same number, such as PA0 and PB0, share one: use only one of them', source: 1 },
    { name: 'Serial', value: 'Serial goes over the ST-LINK to USB. For your own parts use D8 (TX) and D2 (RX), the serial port USART1 of the chip', source: 0 },
    { name: 'I2C', value: 'D14 (SDA) and D15 (SCL). As delivered A4 and A5 are analog inputs only, not I2C as on an Uno', source: 0 },
    { name: 'SPI', value: 'D10 (SS), D11 (MOSI), D12 (MISO) and D13 (SCK)', source: 0 },
    { name: 'Lights on the board', value: 'LD2 green on D13, LD3 red for power, LD1 for the ST-LINK', source: 0 },
    { name: 'Buttons', value: 'B1 (blue) on PC13, B2 (black) for reset', source: 0 },
    { name: 'USB', value: 'Mini-B socket, to the ST-LINK/V2-1 on the board and not to the main chip', source: 0 },
    { name: 'Loading a program', value: 'over USB through the ST-LINK. No button to press', source: 0 },
    { name: 'Clock', value: '8 MHz from the ST-LINK, and a 32.768 kHz crystal (board MB1136 C-02 and later)', source: 0 },
    { name: 'Size', value: '82.5 x 70 mm', group: 'package', source: 0 },
    { name: 'Parts of the board', value: 'the ST-LINK part at the top can be broken off. The lower part is then 57.54 mm long', group: 'package', source: 0 },
  ],
  warnings: [
    'The pins work at 3.3 V. An analog input takes 3.6 V at most, and an Arduino shield made for 5 V can give more.',
    'D0 and D1 are not joined to the chip as delivered: they serve the serial monitor. Use D8 and D2 for a serial part.',
    'Keep each pin at or below 20 mA, and all of them together below 120 mA.',
    'From USB the board and all that is on it may take 300 mA. For more, use VIN or E5V and move the jumper JP5.',
    'With your own supply, switch that on first and connect USB after it.',
    'PA13 and PA14 belong to the ST-LINK. A program that uses them can stop loading and debugging.',
  ],
  page: 'https://www.st.com/en/evaluation-tools/nucleo-f401re.html',
  sources: [
    { for: 'the name, order and chip pin of every header pin; the supply and its limits; the lights, buttons, jumpers and solder bridges; the size, the holes and the drawing with sizes', title: 'ST, STM32 Nucleo-64 boards (MB1136) user manual (UM1724, revision 17)', url: 'https://www.st.com/resource/en/user_manual/um1724-stm32-nucleo64-boards-mb1136-stmicroelectronics.pdf' },
    { for: 'pins that stand 5 V, but not as analog inputs; the limits of the currents; 3 mA for PC13 to PC15; memory, clock, supply and case of the chip', title: 'ST, STM32F401xD/xE datasheet (DS10086, revision 5)', url: 'https://www.st.com/resource/en/datasheet/stm32f401re.pdf' },
    { for: 'the name of the board for building; second check of the chip pin of every Arduino pin; PWM, serial, I2C, SPI and analog inputs of every pin', title: 'Arduino core for STM32 (stm32duino), boards.txt and variants/STM32F4xx/F401R(B-C-D-E)T', url: 'https://github.com/stm32duino/Arduino_Core_STM32/tree/main/variants/STM32F4xx/F401R(B-C-D-E)T' },
    { for: 'which solder bridges are open as delivered; the buttons with their colours, the resistors at PC13 and BOOT0, the regulators and the crystals', title: 'ST, MB1136-DEFAULT-C04 board schematic', url: 'https://www.st.com/resource/en/schematic_pack/mb1136-default-c04_schematic.pdf' },
    { for: 'second check of the size, of the holes and of the places of the 76 morpho pins', title: 'KiCad footprint ST_Morpho_Connector_64_STLink_MountingHoles, by Arnaud Sibourg', url: 'https://github.com/arnaudsibourg/KiCAD-Footprint-Nucleo-64' },
  ],
};

/** Shown to the user beside the board. */
export const notes: BoardNotes = {
  colour: 'white',
  estimated: [
    'The places of the parts are read from the drawing in the user manual, to about 0.2 mm. The drawing gives numbers for the headers, the holes and the edges.',
    'The board is drawn 1.6 mm thick with holes of 3.2 mm, the usual sizes, and the heights of the parts are usual ones.',
    'The metal pins of the morpho headers really stand out under the board as well. Only the upper half is drawn.',
    'Two more slots between the ST-LINK part and the rest are not drawn, nor are the round corners.',
  ],
  usualAmps: STM32_AMPS,
};
