// What the pins of the ATmega32U4 can do, under the numbers that Arduino gives them. The Leonardo and the Micro share all of this
// and differ only in which pins have a header and where. From Microchip's datasheet and Arduino's pins_arduino.h (variant leonardo).
import type { Fact, Source } from '@anu/contract';
import type { PinFacts } from '../make.ts';

interface ChipPin {
  readonly chip: string;
  readonly functions: readonly string[];
  readonly warning?: string;
}

const LIGHT_13 = 'Also works the L light on the board.';

const PINS: Readonly<Record<string, ChipPin>> = {
  d0: { chip: 'PD2', functions: ['RX (serial in) of Serial1', 'interrupt INT2'] },
  d1: { chip: 'PD3', functions: ['TX (serial out) of Serial1', 'interrupt INT3'] },
  d2: { chip: 'PD1', functions: ['I2C SDA', 'interrupt INT1'], warning: 'Also the I2C data pin: with an I2C part connected it is not free for anything else.' },
  d3: { chip: 'PD0', functions: ['PWM', 'I2C SCL', 'interrupt INT0', 'OC0B'], warning: 'Also the I2C clock pin: with an I2C part connected it is not free for anything else.' },
  d4: { chip: 'PD4', functions: ['analog input A6 (ADC8)', 'ICP1'] },
  d5: { chip: 'PC6', functions: ['PWM', 'OC3A'] },
  d6: { chip: 'PD7', functions: ['PWM', 'analog input A7 (ADC10)', 'OC4D', 'T0'] },
  d7: { chip: 'PE6', functions: ['interrupt INT6', 'AIN0'] },
  d8: { chip: 'PB4', functions: ['analog input A8 (ADC11)', 'PCINT4'] },
  d9: { chip: 'PB5', functions: ['PWM', 'analog input A9 (ADC12)', 'OC1A', 'PCINT5'] },
  d10: { chip: 'PB6', functions: ['PWM', 'analog input A10 (ADC13)', 'OC1B', 'PCINT6'] },
  d11: { chip: 'PB7', functions: ['PWM', 'OC0A', 'OC1C', 'PCINT7'] },
  d12: { chip: 'PD6', functions: ['analog input A11 (ADC9)', 'T1'] },
  d13: { chip: 'PC7', functions: ['PWM', 'the L light on the board', 'OC4A', 'ICP3', 'CLKO'], warning: LIGHT_13 },
  d14: { chip: 'PB3', functions: ['SPI MISO (CIPO)', 'digital pin 14', 'PCINT3'] },
  d15: { chip: 'PB1', functions: ['SPI SCK', 'digital pin 15', 'PCINT1'] },
  d16: { chip: 'PB2', functions: ['SPI MOSI (COPI)', 'digital pin 16', 'PCINT2'] },
  d17: { chip: 'PB0', functions: ['SPI SS', 'digital pin 17', 'the RX light on the board', 'PCINT0'], warning: 'Also works the RX light on the board.' },
  a0: { chip: 'PF7', functions: ['analog input ADC7', 'digital pin 18', 'JTAG TDI'] },
  a1: { chip: 'PF6', functions: ['analog input ADC6', 'digital pin 19', 'JTAG TDO'] },
  a2: { chip: 'PF5', functions: ['analog input ADC5', 'digital pin 20', 'JTAG TMS'] },
  a3: { chip: 'PF4', functions: ['analog input ADC4', 'digital pin 21', 'JTAG TCK'] },
  a4: { chip: 'PF1', functions: ['analog input ADC1', 'digital pin 22'] },
  a5: { chip: 'PF0', functions: ['analog input ADC0', 'digital pin 23'] },
};

/** One pin of the chip as it is on a header. `like`: the pin it is the same as, when a board has it twice. */
export function io(id: string, name: string, like = id, twice?: string): PinFacts {
  const pin = PINS[like];
  if (!pin) throw new Error(`The ATmega32U4 has no pin ${like}`);
  const warning = twice ?? pin.warning;
  return {
    id,
    name,
    kind: like.startsWith('a') ? 'analog' : 'digital',
    functions: pin.functions,
    chip: pin.chip,
    // Half a volt above the 5 V supply.
    volts: 5.5,
    amps: 0.02,
    ...(warning === undefined ? {} : { warning }),
  };
}

export const RESET: Omit<PinFacts, 'id'> = { name: 'RST', kind: 'control', functions: ['reset: low starts the program again'], chip: 'RESET', volts: 5, amps: null };
export const AREF: Omit<PinFacts, 'id' | 'name'> = {
  kind: 'other',
  functions: ['analog reference'],
  chip: 'AREF',
  volts: 5,
  amps: null,
  warning: 'Connect a voltage here (0 to 5 V) only after analogReference(EXTERNAL). Otherwise the chip can be damaged.',
};
export const FIVE: PinFacts = {
  id: '5v',
  name: '5V',
  kind: 'power',
  functions: ['5 V out', '5 V in, when no other supply is connected'],
  volts: 5.5,
  amps: null,
  warning: 'Joined straight to the supply of the chip, with no regulator in between. Never give it more than 5 V.',
};
export const THREE: PinFacts = { id: '3v3', name: '3V3', kind: 'power', functions: ['3.3 V out'], volts: 3.3, amps: 0.05, warning: 'Gives 50 mA at most.' };

/** The sources that every board with this chip has. They come first in a board's list, in this order. */
export const CHIP_SOURCES: readonly Source[] = [
  {
    for: 'what every pin of the chip can do; memory; 40 mA for one pin and 200 mA for all together must never be passed; 0.5 V above the supply on a pin at most',
    title: 'Microchip (Atmel) ATmega16U4/ATmega32U4 datasheet, 7766J',
    url: 'https://ww1.microchip.com/downloads/en/DeviceDoc/Atmel-7766-8-bit-AVR-ATmega16U4-32U4_Datasheet.pdf',
  },
  {
    for: 'the chip pin of every Arduino pin, second check of the pinout; the PWM, interrupt, I2C, SPI and analog pins; the RX and TX lights',
    title: 'ArduinoCore-avr, variants/leonardo/pins_arduino.h (the Micro uses it too)',
    url: 'https://github.com/arduino/ArduinoCore-avr/blob/master/variants/leonardo/pins_arduino.h',
  },
  {
    for: 'the name of the board for building; room for the program: 28672 bytes; 16 MHz',
    title: 'ArduinoCore-avr, boards.txt (leonardo, micro)',
    url: 'https://github.com/arduino/ArduinoCore-avr/blob/master/boards.txt',
  },
  {
    for: 'AREF takes 0 to 5 V only, and only after analogReference(EXTERNAL)',
    title: 'Arduino language reference, analogReference()',
    url: 'https://docs.arduino.cc/language-reference/en/functions/analog-io/analogReference/',
  },
  {
    for: '20 mA for one pin and 50 mA from the 3.3 V pin at most; the order, chip pin and functions of the pins of the Leonardo',
    title: 'Arduino Leonardo full pinout (A000057), updated 25 Nov 2025',
    url: 'https://docs.arduino.cc/resources/pinouts/A000057-full-pinout.pdf',
  },
];

/** Facts that are the same on every board with this chip. Their sources are in `CHIP_SOURCES`. */
export const CHIP_FACTS: readonly Fact[] = [
  { name: 'Clock', value: '16 MHz, from a crystal', source: 2 },
  { name: 'Program memory', value: '32 KB flash. 28672 bytes are free for the program, the rest holds the bootloader', source: 2 },
  { name: 'Working memory', value: '2.5 KB SRAM', source: 0 },
  { name: 'Kept memory', value: '1 KB EEPROM', source: 0 },
  { name: 'USB', value: 'inside the chip itself, so the board can act as a keyboard or a mouse', source: 0 },
  { name: 'Voltage of the pins', value: '5 V. They stand 0.5 V more than the supply, and no more', group: 'limits', source: 0 },
  { name: 'Current of one pin', value: '20 mA at most. The chip is damaged above 40 mA', group: 'limits', source: 4 },
  { name: 'Current of all pins together', value: '200 mA at most', group: 'limits', source: 0 },
  { name: '3.3 V pin', value: '50 mA at most', group: 'limits', source: 4 },
  { name: 'PWM', value: '7 pins: 3, 5, 6, 9, 10, 11 and 13', source: 1 },
  { name: 'Interrupts', value: 'on 0, 1, 2, 3 and 7', source: 1 },
  { name: 'Analog inputs', value: '12: A0 to A5, and A6 to A11 on the digital pins 4, 6, 8, 9, 10 and 12', source: 1 },
  { name: 'Serial', value: 'Serial is the USB cable. Serial1 is pins 0 (RX) and 1 (TX), free for your parts', source: 1 },
  { name: 'I2C', value: '2 (SDA) and 3 (SCL)', source: 1 },
];

/** Warnings that hold for every board with this chip. */
export const CHIP_WARNINGS: readonly string[] = [
  'Keep each pin at or below 20 mA. 40 mA is the limit of the chip: more can damage it for good.',
  'All pins together: 200 mA at most.',
  'A pin takes 0 to 5 V only. More than 0.5 V above the supply, or less than -0.5 V, can damage the chip.',
  'The 3.3 V pin gives 50 mA at most.',
  'I2C is on pins 2 and 3, not on A4 and A5 as on the Uno.',
  'A program that acts as a keyboard or mouse all the time makes it hard to upload the next one. Let it start only when a button is pressed.',
];
