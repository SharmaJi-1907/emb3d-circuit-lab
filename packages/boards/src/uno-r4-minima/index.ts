// Arduino Uno R4 Minima, seen from above with the USB socket at the top. Lengths are millimetres.
// The pins are from Arduino's schematic and pinout, checked against the Arduino core; places and sizes are from Arduino's 3D model of the board.
import type { BoardDef } from '@anu/contract';
import { ground, line, type PinFacts } from '../make.ts';
import type { BoardNotes } from '../notes.ts';

const [LEFT, RIGHT] = [2.54, 50.8];

/** A pin of the RA4M1. All of them stand 0.3 V more than the 5 V supply, and Arduino allows 8 mA for each. */
const io = (id: string, name: string, chip: string, functions: readonly string[], warning?: string): PinFacts => ({
  id,
  name,
  kind: id.startsWith('a') ? 'analog' : 'digital',
  functions,
  chip,
  volts: 5.3,
  amps: 0.008,
  ...(warning === undefined ? {} : { warning }),
});

const SDA = ['I2C SDA', 'analog input AN021'];
const SCL = ['I2C SCL', 'analog input AN022'];

const power = line(LEFT, 27.94, 'down', [
  { id: 'boot', name: 'BOOT', kind: 'control', functions: ['chooses how the chip starts'], chip: 'P201', volts: 5.3, amps: null, warning: 'Leave it free. The chip reads it at every start to choose its mode, so a part connected here can keep your program from starting.' },
  { id: 'ioref', name: 'IOREF', kind: 'power', functions: ['tells a shield the voltage of the pins: 5 V'], volts: 5, amps: null, warning: 'Joined to 5V on the board. It is a reference, not a supply.' },
  { id: 'reset', name: 'RESET', kind: 'control', functions: ['reset: low starts the program again'], chip: 'RES', volts: 5, amps: null },
  { id: '3v3', name: '3V3', kind: 'power', functions: ['3.3 V out'], volts: 3.6, amps: 0.05, warning: 'Comes from a small regulator inside the chip. Take 50 mA at most, and never connect 5 V here.' },
  { id: '5v', name: '5V', kind: 'power', functions: ['5 V out, about 4.7 V when the board runs from USB'], volts: 5.5, amps: null, warning: 'Joined straight to the supply of the chip. Never give it more than 5 V.' },
  ground(1),
  ground(2),
  { id: 'vin', name: 'VIN', kind: 'power', functions: ['6 to 24 V in', 'the voltage of the power jack, out'], volts: 24, amps: null, warning: '6 to 24 V. A shield made for an older Uno may stand only 12 V here.' },
]);
const analog = line(LEFT, 50.8, 'down', [
  io('a0', 'A0', 'P014', ['analog input AN009', 'analog output (DAC, 12 bit)', 'digital pin 14'], 'The only pin that can give a real voltage between 0 and 5 V. The PWM pins only switch on and off very fast.'),
  io('a1', 'A1', 'P000', ['analog input AN000', 'plus input of the op amp', 'digital pin 15']),
  io('a2', 'A2', 'P001', ['analog input AN001', 'minus input of the op amp', 'digital pin 16']),
  io('a3', 'A3', 'P002', ['analog input AN002', 'output of the op amp', 'digital pin 17']),
  io('a4', 'A4', 'P101', [...SDA, 'digital pin 18'], 'The same pin as SDA.'),
  io('a5', 'A5', 'P100', [...SCL, 'digital pin 19'], 'The same pin as SCL.'),
]);
const high = line(RIGHT, 18.796, 'down', [
  io('scl', 'SCL', 'P100', [...SCL, 'digital pin 19'], 'The same pin as A5. The board has no pull-up resistors for I2C: many sensor boards bring their own, else add 4.7 kΩ to 5V.'),
  io('sda', 'SDA', 'P101', [...SDA, 'digital pin 18'], 'The same pin as A4. The board has no pull-up resistors for I2C: many sensor boards bring their own, else add 4.7 kΩ to 5V.'),
  { id: 'aref', name: 'AREF', kind: 'other', functions: ['analog reference'], chip: 'P010', volts: 5, amps: null, warning: 'Joined to 5 V through 5.1 kΩ on the board. Never connect more than 5 V here.' },
  ground(3),
  io('d13', '13', 'P111', ['SPI SCK', 'the L light on the board'], 'Also works the L light on the board.'),
  io('d12', '12', 'P110', ['SPI MISO (CIPO)']),
  io('d11', '~11', 'P109', ['PWM', 'SPI MOSI (COPI)', 'GTIOC1A']),
  io('d10', '~10', 'P112', ['PWM', 'SPI SS', 'GTIOC3B']),
  io('d9', '~9', 'P303', ['PWM', 'GTIOC7B']),
  io('d8', '8', 'P304', ['digital in and out', 'GTIOC7A']),
]);
const low = line(RIGHT, 45.72, 'down', [
  io('d7', '7', 'P107', ['digital in and out', 'GTIOC0A']),
  io('d6', '~6', 'P106', ['PWM', 'GTIOC0B']),
  io('d5', '~5', 'P102', ['PWM', 'CAN RX', 'GTIOC2B']),
  io('d4', '4', 'P103', ['CAN TX', 'GTIOC2A']),
  io('d3', '~3', 'P104', ['PWM', 'interrupt', 'GTIOC1B']),
  io('d2', '2', 'P105', ['interrupt', 'GTIOC1A']),
  io('d1', 'TX 1', 'P302', ['TX (serial out) of Serial1']),
  io('d0', 'RX 0', 'P301', ['RX (serial in) of Serial1']),
]);

export const board: BoardDef = {
  id: 'uno-r4-minima',
  name: 'Arduino Uno R4 Minima',
  about: 'The Uno with a modern 32-bit chip: 3 times the clock and 16 times the memory of the R3, the same places for shields and still 5 V pins. But one pin gives only 8 mA.',
  build: 'arduino:renesas_uno:minima',
  virtual: 'information',
  size: [53.34, 68.58, 1.69],
  outline: [
    [0, 1],
    [0, 65.04],
    [1, 66.04],
    [2.54, 66.04],
    [5.08, 68.58],
    [37.846, 68.58],
    [40.386, 66.04],
    [51.816, 66.04],
    [53.34, 64.516],
    [53.34, 1],
    [52.34, 0],
    [1, 0],
  ],
  holes: [
    { x: 35.56, y: 66.04, d: 3.2 },
    { x: 7.62, y: 66.04, d: 3.2 },
    { x: 50.8, y: 15.24, d: 3.2 },
    { x: 2.54, y: 13.97, d: 3.2 },
  ],
  pins: [...power, ...analog, ...high, ...low],
  solids: [
    { at: [37.87, 2.54], height: 3.17, material: 'metal', name: 'USB socket (USB-C)', box: [9.54, 6.8] },
    { at: [8.16, 5.24], height: 9.81, material: 'plastic', name: 'Power jack (2.1 x 5.5 mm)', box: [9.4, 14.4] },
    { at: [31.5, 43.5], height: 1.67, material: 'chip', name: 'R7FA4M1AB3CFM (Renesas RA4M1), the chip that runs the program and speaks USB', text: 'R7FA4M1', textTurn: 270, box: [10, 10] },
    // One long header on each side, with a closed place where the row has its gap.
    { at: [2.54, 45.71], height: 8.5, material: 'plastic', name: 'Header: power and analog inputs A0 to A5', box: [2.54, 38.6] },
    { at: [50.8, 41.13], height: 8.5, material: 'plastic', name: 'Header: pins 0 to 13, GND, AREF, SDA, SCL', box: [2.54, 47.7] },
    { at: [27.94, 64.897], height: 2.5, material: 'plastic', name: 'ICSP header (6 pins): SPI, 5 V and reset', box: [7.62, 5.08] },
    { at: [40.705, 61.635], height: 4.02, material: 'plastic', name: 'Debug port, SWD (10 thin pins, 1.27 mm apart)', box: [6.35, 3.45] },
    { at: [49.4, 6.35], height: 2.6, material: 'plastic', name: 'Reset button. Pressed twice quickly, the board waits for a new program', box: [6, 6] },
    { at: [19.78, 9.74], height: 1, material: 'chip', name: '5 V supply, ISL854102: a converter that hardly gets warm', box: [4, 3] },
    { at: [17.1, 4.84], height: 2.05, material: 'metal', name: 'Coil of the 5 V supply, 10 uH', box: [4.8, 4.8] },
    { at: [38.365, 9.74], height: 1, material: 'chip', name: 'PRTR5V0U2X: keeps shocks away from the USB pins', box: [2.31, 1.4] },
    { at: [42.16, 27.94], height: 0.8, material: 'white', name: 'L light, yellow: on when pin 13 is high', light: { from: 'd13', colour: 'yellow' }, box: [0.8, 1.6] },
    { at: [36.58, 58.42], height: 0.8, material: 'white', name: 'ON light, green: the board has power', light: { from: 'power', colour: 'green' }, box: [0.8, 1.6] },
    { at: [36.58, 27.94], height: 0.8, material: 'white', name: 'TX light, yellow: the board sends to the computer', box: [0.8, 1.6] },
    { at: [34.29, 27.94], height: 0.8, material: 'white', name: 'RX light, yellow: the computer sends to the board', box: [0.8, 1.6] },
  ],
  facts: [
    { name: 'Chip', value: 'Renesas RA4M1 (R7FA4M1AB3CFM), Arm Cortex-M4 with floating point, in a 64-pin case', source: 2 },
    { name: 'Clock', value: '48 MHz', source: 2 },
    { name: 'Program memory', value: '256 KB flash', source: 2 },
    { name: 'Working memory', value: '32 KB SRAM', source: 2 },
    { name: 'Kept memory', value: '8 KB data flash, used as EEPROM', source: 2 },
    { name: 'Voltage of the pins', value: '5 V. They stand 0.3 V more than the supply, and no more', group: 'limits', source: 4 },
    { name: 'Current of one pin', value: '8 mA at most. For what comes out of pins 0 to 13, A4 and A5 when high, Renesas allows only 4 mA', group: 'limits', source: 4 },
    { name: 'Current of all pins together', value: '60 mA at most, of which 30 mA for A0 to A3', group: 'limits', source: 4 },
    { name: '3.3 V pin', value: '50 mA at most. It comes from the USB regulator inside the chip', group: 'limits', source: 4 },
    { name: 'Supply', value: 'USB, or 6 to 24 V at the power jack or VIN', group: 'electrical', source: 2 },
    { name: '5 V from USB', value: 'about 4.7 V reach the chip: a diode takes the rest', group: 'electrical', source: 2 },
    { name: '5 V supply', value: 'ISL854102 step-down converter', group: 'electrical', source: 1 },
    { name: 'Digital pins', value: '14 (0 to 13). PWM on 3, 5, 6, 9, 10, 11. Interrupts on 2 and 3', source: 5 },
    { name: 'Analog inputs', value: '6 (A0 to A5), up to 14 bit', source: 2 },
    { name: 'Analog output', value: 'A0, up to 12 bit', source: 2 },
    { name: 'Op amp', value: 'A1 (plus), A2 (minus) and A3 (output)', source: 1 },
    { name: 'Serial', value: 'Serial is the USB cable. Serial1 is pins 0 (RX) and 1 (TX), free for your parts', source: 3 },
    { name: 'I2C', value: 'A4 (SDA) and A5 (SCL), also at the SDA and SCL pins', source: 3 },
    { name: 'SPI', value: '10 (SS), 11 (MOSI), 12 (MISO), 13 (SCK), also at the ICSP header', source: 3 },
    { name: 'CAN', value: '4 (TX) and 5 (RX), with a CAN transceiver between them and the bus', source: 3 },
    { name: 'Light on the board', value: 'L, on pin 13', source: 3 },
    { name: 'USB socket', value: 'USB-C. The chip speaks USB itself, so the board can act as a keyboard or a mouse', group: 'package', source: 2 },
    { name: 'Size', value: '68.58 x 53.34 mm', group: 'package', source: 6 },
    { name: 'Holes', value: '4 holes of 3.2 mm', group: 'package', source: 6 },
  ],
  warnings: [
    'One pin gives only 8 mA, not 20 mA as on the Uno R3. Use a resistor of 1 kΩ for a light, and a transistor for anything larger.',
    'All pins together: 60 mA at most.',
    'A pin takes 0 to 5 V only. More than 0.3 V above the supply, or less than -0.3 V, can damage the chip.',
    'The 3.3 V pin gives 50 mA at most.',
    'The power jack and VIN take 6 to 24 V.',
    'Some libraries and shields for the Uno R3 use the inside of its ATmega328P chip and do not work here.',
  ],
  page: 'https://docs.arduino.cc/hardware/uno-r4-minima/',
  sources: [
    { for: 'the name, order, chip pin and functions of every header pin; 8 mA for one pin, 60 mA for all together', title: 'Arduino UNO R4 Minima full pinout (ABX00080), updated 14 Apr 2023', url: 'https://docs.arduino.cc/resources/pinouts/ABX00080-full-pinout.pdf' },
    { for: 'which chip pin goes to which header pin; the op amp pins; no pull-up resistors for I2C; AREF joined to 5 V through 5.1 kΩ; the 3.3 V from the chip; part numbers; the colours of the lights', title: 'Arduino UNO R4 Minima schematic (ABX00080), version 1.2', url: 'https://docs.arduino.cc/resources/schematics/ABX00080-schematics.pdf' },
    { for: 'memory, clock, 6 to 24 V in, 4.7 V from USB, 8 mA for one pin, the DAC on A0; what pressing reset twice does; a drawing of the front with the way the words on the chip run', title: 'Arduino UNO R4 Minima datasheet (ABX00080), of 23 Dec 2026', url: 'https://docs.arduino.cc/resources/datasheets/ABX00080-datasheet.pdf' },
    { for: 'second check: the chip pin of every Arduino pin; the serial, I2C, SPI and CAN pins; the light on 13', title: 'ArduinoCore-renesas, variants/MINIMA (variant.cpp and pins_arduino.h)', url: 'https://github.com/arduino/ArduinoCore-renesas/tree/main/variants/MINIMA' },
    { for: 'limits: 0.3 V above the supply on a pin, 4 and 8 mA for one pin, 30 and 60 mA for groups of pins, 50 mA from the USB regulator; the functions of each chip pin; the pin that chooses how it starts', title: 'Renesas RA4M1 Group datasheet (R01DS0355EJ0110)', url: 'https://www.renesas.com/en/document/dst/ra4m1-group-datasheet' },
    { for: 'the PWM and interrupt pins, 8 mA for one pin, 48 MHz', title: 'Arduino UNO R4 Minima, tech specs', url: 'https://docs.arduino.cc/hardware/uno-r4-minima/' },
    { for: 'the size, the holes and the places of the header pins (drill file); where every part is, how large and how high, and the thickness of the board (3D model in STEP format)', title: 'Arduino UNO R4 Minima CAD files (CC BY-SA 4.0)', url: 'https://docs.arduino.cc/static/ae97aad5c05de6a565c7f93a28c04717/ABX00080-cad-files.zip' },
    { for: 'the name of the board for building', title: 'ArduinoCore-renesas, boards.txt (minima)', url: 'https://github.com/arduino/ArduinoCore-renesas/blob/main/boards.txt' },
  ],
};

/** Shown to the user beside the board. */
export const notes: BoardNotes = {
  colour: 'teal',
  estimated: [
    'Three corners of the real board are rounded. They are drawn as straight cuts.',
    'The plastic of the ICSP header is drawn 2.5 mm high, as on a usual pin header.',
    'The advice of 1 kΩ for a light is worked out: with 5 V and a red light it gives about 3 mA.',
    'The board is drawn in the blue-green of Arduino\'s own boards.',
  ],
};
