// What the pins of Espressif's ESP8266EX can do (datasheet, table 2-1), and what every board with this chip says about it.
import type { Fact, Source } from '@anu/contract';
import type { PinFacts } from '../make.ts';

/** `wakes`: GPIO16 is made differently from the others and has no interrupt and no PWM. */
interface Gpio {
  readonly chip: string;
  readonly can?: readonly string[];
  readonly wakes?: true;
  readonly warning?: string;
}

const FLASH = 'Belongs to the flash memory that holds the program. Leave it free: a part here stops the board.';
const GPIOS: Readonly<Record<number, Gpio>> = {
  0: { chip: 'GPIO0', warning: 'Must be high when the board starts. Low at the start means: wait for a new program. A resistor on the board pulls it high.' },
  1: { chip: 'U0TXD', can: ['TX (serial out)'], warning: 'Also the link to the computer over USB. Must not be pulled low while the board starts, and it sends start-up messages.' },
  2: { chip: 'GPIO2', can: ['TX of Serial1 (serial out only)'], warning: 'Must be high when the board starts. A resistor on the board pulls it high.' },
  3: { chip: 'U0RXD', can: ['RX (serial in)'], warning: 'Also the link to the computer over USB. A part connected here can stop uploads.' },
  4: { chip: 'GPIO4', can: ['I2C SDA'] },
  5: { chip: 'GPIO5', can: ['I2C SCL'] },
  6: { chip: 'SDIO_CLK', can: ['clock of the flash memory'], warning: FLASH },
  7: { chip: 'SDIO_DATA_0', can: ['data of the flash memory'], warning: FLASH },
  8: { chip: 'SDIO_DATA_1', can: ['data of the flash memory'], warning: FLASH },
  9: { chip: 'SDIO_DATA_2', can: ['data of the flash memory'], warning: 'Joined to the flash memory. It is free only when the flash works in DIO mode, so use another pin if you can.' },
  10: { chip: 'SDIO_DATA_3', can: ['data of the flash memory'], warning: 'Joined to the flash memory. It is free only when the flash works in DIO mode, so use another pin if you can.' },
  11: { chip: 'SDIO_CMD', can: ['select of the flash memory'], warning: FLASH },
  12: { chip: 'MTDI', can: ['SPI MISO'] },
  13: { chip: 'MTCK', can: ['SPI MOSI', 'RX after Serial.swap()'] },
  14: { chip: 'MTMS', can: ['SPI SCK'] },
  15: { chip: 'MTDO', can: ['SPI SS', 'TX after Serial.swap()'], warning: 'Must be low when the board starts. A resistor on the board pulls it low, so never add a pull-up resistor.' },
  16: { chip: 'XPD_DCDC', can: ['wakes the chip from deep sleep when it is joined to RST'], wakes: true, warning: 'No interrupt and no PWM on this pin. It has a pull-down resistor inside, but no pull-up.' },
};

/** One GPIO with what is printed beside it, and what this board does with it. */
export function gpio(n: number, name: string, ...first: string[]): PinFacts {
  const pin = GPIOS[n];
  if (!pin) throw new Error(`The ESP8266 has no GPIO${n}`);
  const flash = n >= 6 && n <= 11;
  return {
    id: `gpio${n}`,
    name,
    kind: flash ? 'other' : 'digital',
    functions: [...first, ...(pin.can ?? []), ...(flash || pin.wakes ? [] : ['PWM', 'interrupt'])],
    chip: pin.chip,
    volts: 3.6,
    amps: 0.012,
    ...(pin.warning === undefined ? {} : { warning: pin.warning }),
  };
}

/** The analog input behind the two resistors that NodeMCU and D1 mini have. */
export const A0: PinFacts = {
  id: 'a0',
  name: 'A0',
  kind: 'analog',
  functions: ['analog input, 0 to 3.2 V'],
  chip: 'TOUT',
  volts: 3.2,
  amps: 0,
  warning: 'Analog input only, 3.2 V at most. The chip itself takes 1 V: two resistors on the board divide the voltage.',
};

export const RST: PinFacts = { id: 'reset', name: 'RST', kind: 'control', functions: ['reset: low starts the program again'], chip: 'EXT_RSTB', volts: 3.6, amps: null, warning: 'Pulled up to 3.3 V on the board. Never give it 5 V.' };

/** The facts of the chip. They need `CHIP` and `CORE` as the first two sources of the board. */
export const FACTS: readonly Fact[] = [
  { name: 'Processor', value: '1 core of 32 bits, 80 MHz, up to 160 MHz', source: 0 },
  { name: 'Working memory', value: '80 KB for the data of your program. With Wi-Fi on, about 50 KB are free', source: 1 },
  { name: 'Radio', value: 'Wi-Fi 802.11 b/g/n at 2.4 GHz. No Bluetooth', source: 0 },
  { name: 'Voltage of the pins', value: '3.3 V. They are not made for 5 V: 3.6 V is the most', group: 'limits', source: 0 },
  { name: 'Current of one pin', value: '12 mA at most', group: 'limits', source: 0 },
  { name: 'Current with Wi-Fi', value: 'about 80 mA on average, and up to 170 mA while it sends', group: 'electrical', source: 0 },
  { name: 'Start-up pins', value: 'GPIO0 and GPIO2 must be high and GPIO15 low when the board starts', group: 'limits', source: 0 },
  { name: 'PWM', value: 'made by the program, 1 kHz as set at the start. The chip has no part of its own for it', source: 1 },
  { name: 'I2C', value: 'GPIO4 (SDA) and GPIO5 (SCL), and other pins if you choose them', source: 1 },
  { name: 'SPI', value: 'GPIO12 (MISO), GPIO13 (MOSI), GPIO14 (SCK) and GPIO15 (SS)', source: 0 },
];

export const CHIP: Source = {
  for: 'what every pin of the chip can do; 3.6 V at most on a pin, 12 mA for one pin; 1 V at most at the analog input; start-up pins; processor, radio and currents; about 50 KB free with Wi-Fi',
  title: 'Espressif, ESP8266EX datasheet',
  url: 'https://www.espressif.com/sites/default/files/documentation/0a-esp8266ex_datasheet_en.pdf',
};
export const CORE: Source = {
  for: 'the usual pins of Serial, Serial1 and Wire in Arduino code; interrupts on every pin but GPIO16; PWM made by the program; pins of the flash memory',
  title: 'ESP8266 Arduino core, reference, boards.txt and variants',
  url: 'https://github.com/esp8266/Arduino/blob/master/doc/reference.rst',
};

export const WARNINGS: readonly string[] = [
  'The pins work at 3.3 V. More than 3.6 V on a pin can damage the chip, so never connect 5 V to one.',
  'D3, D4 and D8 are read when the board starts. A part that pulls D3 or D4 low, or D8 high, stops the board from starting.',
  'One pin gives 12 mA at most. That is enough for a small light with a resistor, but not for a relay or a motor.',
  'TX and RX are also the link to the computer over USB.',
];
