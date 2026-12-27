// Teensy 4.0 by PJRC, seen from above with the USB socket at the top. Lengths are millimetres.
// The pins are from PJRC's pinout card, checked against its schematic and its Arduino core; places are from PJRC's drawing with sizes.
import type { BoardDef } from '@anu/contract';
import { ground, line, strip, type PinFacts } from '../make.ts';
import type { BoardNotes } from '../notes.ts';

const [WIDE, LONG, THICK] = [17.78, 35.56, 1.57];
const [LEFT, RIGHT, FIRST] = [1.27, 16.51, 1.27];

const INPUTS = 'The analog range is 0 to 3.3 V.';

/** Digital pin `n`: its pin on the chip, whether it can do PWM, and what else it does. */
function io(n: number, chip: string, pwm: boolean, others: readonly string[], warning?: string): PinFacts {
  const analog = n >= 14;
  const said = warning ?? (analog ? INPUTS : undefined);
  return {
    id: `d${n}`,
    name: String(n),
    kind: analog ? 'analog' : 'digital',
    functions: [...(analog ? [`analog input A${n - 14}`] : []), ...(pwm ? ['PWM'] : []), ...others, 'interrupt'],
    chip: `GPIO_${chip}`,
    // 0.3 V above the 3.3 V supply of the pins.
    volts: 3.6,
    amps: 0.004,
    ...(said === undefined ? {} : { warning: said }),
  };
}

const left = line(LEFT, FIRST, 'down', [
  { ...ground(1), name: 'G' },
  io(0, 'AD_B0_03', true, ['RX (serial in) of Serial1', 'CAN RX (CRX2)']),
  io(1, 'AD_B0_02', true, ['TX (serial out) of Serial1', 'CAN TX (CTX2)']),
  io(2, 'EMC_04', true, ['audio OUT2']),
  io(3, 'EMC_05', true, ['audio LRCLK2']),
  io(4, 'EMC_06', true, ['audio BCLK2']),
  io(5, 'EMC_08', true, ['audio IN2']),
  io(6, 'B0_10', true, ['audio OUT1D']),
  io(7, 'B1_01', true, ['RX of Serial2', 'audio OUT1A']),
  io(8, 'B1_00', true, ['TX of Serial2', 'audio IN1']),
  io(9, 'B0_11', true, ['audio OUT1C']),
  io(10, 'B0_00', true, ['SPI SS (CS)', 'audio MQSR']),
  io(11, 'B0_02', true, ['SPI MOSI', 'CAN TX (CTX1)']),
  io(12, 'B0_01', true, ['SPI MISO', 'audio MQSL']),
]);
const right = line(RIGHT, FIRST, 'down', [
  { id: 'vin', name: '5V', kind: 'power', functions: ['3.6 to 5.5 V in', 'the 5 V of USB, out'], volts: 5.5, amps: null, warning: 'Joined to the 5 V of USB. Never give it a supply of your own while the USB cable is in, unless you cut the two pads for this under the board.' },
  ground(2),
  { id: '3v3', name: '3V', kind: 'power', functions: ['3.3 V out'], volts: 3.6, amps: null, warning: 'Gives 250 mA at most. It is an output: the board is not made to get its power here.' },
  io(23, 'AD_B1_09', true, ['CAN RX (CRX1)', 'audio MCLK1']),
  io(22, 'AD_B1_08', true, ['CAN TX (CTX1)']),
  io(21, 'AD_B1_11', false, ['RX of Serial5', 'audio BCLK1']),
  io(20, 'AD_B1_10', false, ['TX of Serial5', 'audio LRCLK1']),
  io(19, 'AD_B1_00', true, ['I2C SCL']),
  io(18, 'AD_B1_01', true, ['I2C SDA']),
  io(17, 'AD_B1_06', false, ['TX of Serial4', 'second I2C, SDA1']),
  io(16, 'AD_B1_07', false, ['RX of Serial4', 'second I2C, SCL1']),
  io(15, 'AD_B1_03', true, ['RX of Serial3', 'audio S/PDIF IN']),
  io(14, 'AD_B1_02', true, ['TX of Serial3', 'audio S/PDIF OUT']),
  io(13, 'B0_03', true, ['SPI SCK', 'the orange light on the board', 'CAN RX (CRX1)'], 'Also works the orange light on the board. As an input it needs a signal strong enough for the light, and never INPUT_PULLUP.'),
]);
/** The five pins across the end of the board, between 12 and 13. */
const end = line(3.81, 34.29, 'right', [
  { id: 'vbat', name: 'VBat', kind: 'power', functions: ['3 V in from a coin cell, to keep the clock going'], volts: 3.6, amps: null, warning: 'For a 3 V coin cell only. Never connect 5 V here.' },
  { id: '3v3b', name: '3.3V', kind: 'power', functions: ['3.3 V out'], volts: 3.6, amps: null, warning: 'The same as the other 3.3 V pin: 250 mA at most for both together.' },
  ground(3),
  { id: 'program', name: 'Program', kind: 'control', functions: ['low waits for a new program, as the button does'], volts: 3.3, amps: null, warning: 'It is no reset pin: joined to GND it stops your program and waits for a new one.' },
  { id: 'onoff', name: 'On/Off', kind: 'control', functions: ['a button to GND here switches the board off and on'], chip: 'ONOFF', volts: 3.3, amps: null, warning: 'Held low for 4 seconds it switches the 3.3 V off. Half a second switches it on again.' },
]);
const usb = line(13.97, 3.81, 'down', [
  { id: 'vusb', name: 'VUSB', kind: 'power', functions: ['the 5 V of USB, out'], volts: 5.5, amps: null, warning: 'Comes straight from the USB cable, before the fuse of the board.' },
]);

export const board: BoardDef = {
  id: 'teensy40',
  name: 'Teensy 4.0',
  about: 'A very fast board of the size of a thumb: 600 MHz, made for sound, light and USB projects. 24 pins on a breadboard, 3.3 V only.',
  build: 'teensy:avr:teensy40',
  virtual: 'information',
  size: [WIDE, LONG, THICK],
  holes: [],
  pins: [...left, ...right, ...end, ...usb],
  solids: [
    { at: [8.89, 2.1], height: 2.5, material: 'metal', name: 'USB socket (Micro-B)', box: [7.5, 5.6] },
    { at: [8.94, 17.15], height: 1.2, material: 'chip', name: 'NXP i.MX RT1062, the chip that runs the program', text: 'MIMXRT1062', textTurn: 0, box: [10, 10] },
    { at: [8.89, 30.48], height: 2.5, material: 'plastic', name: 'Program button. It is no reset button: it waits for a new program', box: [3, 4.6] },
    { at: [12.7, 8.85], height: 0.8, material: 'chip', name: 'MKL02, the chip that loads the program', box: [3, 3] },
    { at: [5.55, 24], height: 0.6, material: 'chip', name: 'Flash memory, 2 MB (W25Q16)', box: [3, 2] },
    { at: [4.2, 5.95], height: 0.8, material: 'chip', name: '3.3 V regulator (TLV75733P)', box: [2, 2] },
    { at: [8.2, 8.4], height: 1, material: 'chip', name: 'Transistor that protects the supply', box: [1.4, 2.9] },
    { at: [5.5, 26.9], height: 1, material: 'metal', name: 'Coil of the supply of the chip, 4.7 uH', box: [2.6, 2] },
    { at: [12.2, 24.9], height: 0.6, material: 'gold', name: '24 MHz crystal, the clock of the chip', box: [2.5, 2] },
    { at: [12.2, 29.4], height: 0.6, material: 'gold', name: '32.768 kHz crystal, for the time of day', box: [1.5, 3.2] },
    { at: [12.7, 32.2], height: 0.6, material: 'white', name: 'Orange light: on when pin 13 is high', light: { from: 'd13', colour: 'yellow' }, box: [1.6, 0.8] },
    { at: [12.7, 5.8], height: 0.6, material: 'white', name: 'Red light: bright while a program is loaded, dim when the board waits for one', box: [1.6, 0.8] },
    strip('Pin strip: G to 12', THICK, left),
    strip('Pin strip: 5V to 13', THICK, right),
  ],
  facts: [
    { name: 'Chip', value: 'NXP i.MX RT1062, Arm Cortex-M7 with fast floating point', source: 0 },
    { name: 'Clock', value: '600 MHz', source: 1 },
    { name: 'Program memory', value: '2 MB flash, of which 1984 KB are free for the program', source: 1 },
    { name: 'Working memory', value: '1024 KB RAM, half of it as fast as the processor', source: 1 },
    { name: 'Kept memory', value: '1080 bytes of EEPROM, kept in the flash', source: 1 },
    { name: 'Voltage of the pins', value: '3.3 V. They do not stand 5 V', group: 'limits', source: 1 },
    { name: 'Current of one pin', value: '4 mA is the most that PJRC recommends', group: 'limits', source: 1 },
    { name: '3.3 V pin', value: '250 mA at most', group: 'limits', source: 1 },
    { name: 'Supply', value: 'USB, or 3.6 to 5.5 V at the 5V pin', group: 'electrical', source: 0 },
    { name: 'Current it needs', value: 'about 100 mA at 600 MHz', group: 'electrical', source: 1 },
    { name: 'USB fuse', value: '500 mA', group: 'electrical', source: 2 },
    { name: 'Digital pins', value: '40, of which 24 are on the edge. 16 more are flat pads under the board: 24 to 33, and 34 to 39 for an SD card', source: 1 },
    { name: 'PWM', value: '0 to 15, 18, 19, 22 and 23 (31 with the pads under the board)', source: 3 },
    { name: 'Interrupts', value: 'on every digital pin', source: 0 },
    { name: 'Analog inputs', value: '14: A0 to A9 on pins 14 to 23, and 4 under the board. 10 bit, up to 12 bit', source: 1 },
    { name: 'Serial', value: 'Serial is the USB cable. 7 more ports: Serial1 is pins 0 (RX) and 1 (TX)', source: 1 },
    { name: 'I2C', value: '18 (SDA) and 19 (SCL). A second one: 17 (SDA1) and 16 (SCL1)', source: 0 },
    { name: 'SPI', value: '10 (SS), 11 (MOSI), 12 (MISO), 13 (SCK)', source: 3 },
    { name: 'Lights on the board', value: 'orange on pin 13. The red one is for loading programs', source: 1 },
    { name: 'USB socket', value: 'Micro-B, 480 Mbit/s. It can act as a keyboard, a mouse, a MIDI or a sound device', group: 'package', source: 1 },
    { name: 'Size', value: '35.56 x 17.78 mm, 1.57 mm thick', group: 'package', source: 4 },
    { name: 'Pin rows', value: '2 rows of 14 pins, 15.24 mm apart, for a breadboard. The pins are not soldered on when you buy it', group: 'package', source: 4 },
  ],
  warnings: [
    'No pin stands 5 V. More than 3.3 V on a pin can damage the chip: use a level shifter for 5 V parts.',
    'One pin gives only a few mA (4 mA is recommended). Use a transistor for anything larger than a small light.',
    'Never connect a supply of your own to the 5V pin while the USB cable is in: both are joined.',
    'The button does not start the program again. It waits for a new one.',
    'The 3.3 V pins give 250 mA at most.',
  ],
  page: 'https://www.pjrc.com/store/teensy40.html',
  sources: [
    { for: 'the name, order and functions of every pin; 3.6 to 5.5 V in, 250 mA at the 3.3 V pin; no pin stands 5 V; the meaning of the red light; the way the words on the chip run', title: 'PJRC, Teensy 4.0 pinout cards (10a and 10b, revision 2)', url: 'https://www.pjrc.com/teensy/pinout.html' },
    { for: 'memory, clock, 4 mA for one pin, 0 to 3.3 V on every pin, the number of pins of each kind, the light on 13, VIN and VUSB, On/Off, what each part is', title: 'PJRC, Teensy 4.0 development board', url: 'https://www.pjrc.com/store/teensy40.html' },
    { for: 'second check: which pin of the chip goes to which pin of the board; part numbers; the fuse; the two lights', title: 'PJRC, Teensy 4.0 schematic', url: 'https://www.pjrc.com/teensy/schematic.html' },
    { for: 'second check: the chip pin of every Arduino pin; the PWM, I2C, SPI and analog pins', title: 'PJRC, Teensy core for Arduino, teensy4/pins_arduino.h and core_pins.h', url: 'https://github.com/PaulStoffregen/cores/tree/master/teensy4' },
    { for: 'drawing with sizes: the outline, the thickness, the place of all 34 pins, of the USB socket and of the button', title: 'PJRC, Teensy 4.0 dimensions', url: 'https://www.pjrc.com/teensy/dimensions_teensy40.png' },
    { for: 'where the chips, crystals and lights are', title: 'PJRC, Teensy 4.0 component locations (top side)', url: 'https://www.pjrc.com/teensy/parts_placement_teensy40_top.png' },
    { for: 'the limit of a pin: 0.3 V above the 3.3 V supply', title: 'NXP, i.MX RT1060 crossover processors datasheet (IMXRT1060CEC, revision 4)', url: 'https://www.pjrc.com/teensy/IMXRT1060CEC_rev4.pdf' },
    { for: 'the name of the board for building', title: 'PJRC, Teensy package 1.62.0 for the Arduino boards manager, boards.txt', url: 'https://www.pjrc.com/teensy/package_teensy_index.json' },
  ],
};

/** Shown to the user beside the board. */
export const notes: BoardNotes = {
  colour: 'green',
  estimated: [
    'The chips, crystals and lights are read from PJRC\'s picture of the part places and from a photo, to about half a millimetre. Their heights are usual sizes, not measured.',
    'The two pin strips are drawn under the board, as most people solder them. The board comes without them.',
    'The plastic of the pin strips is drawn 2.54 mm high, as on a usual pin strip.',
    'The light on pin 13 is orange. It is drawn yellow.',
    'The flat pads under the board (pins 24 to 39 and the second USB) are not drawn.',
  ],
  usualAmps: 'What PJRC recommends as the most for one pin, not a hard limit of the chip.',
};
