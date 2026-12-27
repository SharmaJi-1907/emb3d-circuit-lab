// What the pins of Espressif's ESP32-C3 can do (datasheet, tables 2-1 and 2-4), and what every board with this chip says about it.
import type { Fact, Source } from '@anu/contract';
import type { PinFacts } from '../make.ts';

/** `chip` only where the chip calls the pin something else. */
interface Gpio {
  readonly chip?: string;
  readonly can?: readonly string[];
  readonly warning?: string;
}

const GPIOS: Readonly<Record<number, Gpio>> = {
  0: { chip: 'XTAL_32K_P', can: ['analog input ADC1_CH0'] },
  1: { chip: 'XTAL_32K_N', can: ['analog input ADC1_CH1'] },
  2: { can: ['analog input ADC1_CH2', 'FSPIQ'], warning: 'Read when the board starts, and should be high then. A part that pulls it low can stop the board from starting.' },
  3: { can: ['analog input ADC1_CH3'] },
  4: { chip: 'MTMS', can: ['analog input ADC1_CH4', 'FSPIHD', 'JTAG MTMS'] },
  5: { chip: 'MTDI', can: ['analog input ADC2_CH0', 'FSPIWP', 'JTAG MTDI'], warning: 'Its analog input (ADC2) is not reliable, and does not work on some versions of the chip. Use GPIO0 to 4 for analog inputs.' },
  6: { chip: 'MTCK', can: ['FSPICLK', 'JTAG MTCK'] },
  7: { chip: 'MTDO', can: ['FSPID', 'JTAG MTDO'] },
  8: { warning: 'Read when the board starts. Low while you upload with the BOOT button, it stops the upload.' },
  9: { can: ['the BOOT button'], warning: 'Must be high when the board starts. Low at the start means: wait for a new program.' },
  10: { can: ['FSPICS0'] },
  18: { can: ['USB D-'] },
  19: { can: ['USB D+'] },
  20: { chip: 'U0RXD', can: ['RX (serial in)'] },
  21: { chip: 'U0TXD', can: ['TX (serial out)'], warning: 'Sends start-up messages when the board starts.' },
};

export interface C3Options {
  /** What this board does with the pin, before what the chip can do. */
  readonly first?: readonly string[];
  /** Said after what the chip has to say. */
  readonly warning?: string;
}

/** One GPIO with what is printed beside it. */
export function gpio(n: number, name: string, { first = [], warning }: C3Options = {}): PinFacts {
  const pin = GPIOS[n];
  if (!pin) throw new Error(`GPIO${n} of the ESP32-C3 is on no board here`);
  const warnings = [pin.warning, warning].filter((w) => w !== undefined).join(' ');
  return {
    id: `gpio${n}`,
    name,
    kind: n <= 5 ? 'analog' : 'digital',
    functions: [...first, ...(pin.can ?? []), 'PWM'],
    chip: pin.chip ?? `GPIO${n}`,
    volts: 3.6,
    amps: 0.028,
    ...(warnings === '' ? {} : { warning: warnings }),
  };
}

/** The facts of the chip. They need `CHIP` as the first source of the board. */
export const FACTS: readonly Fact[] = [
  { name: 'Processor', value: '1 core (32-bit RISC-V), up to 160 MHz', source: 0 },
  { name: 'Working memory', value: '400 KB SRAM', source: 0 },
  { name: 'Radio', value: 'Wi-Fi 802.11 b/g/n at 2.4 GHz and Bluetooth 5 LE. No classic Bluetooth', source: 0 },
  { name: 'Voltage of the pins', value: '3.3 V. They are not made for 5 V: 3.6 V is the most', group: 'limits', source: 0 },
  { name: 'Current of one pin', value: 'about 40 mA out and 28 mA in, at the strongest setting', group: 'electrical', source: 0 },
  { name: 'Current of all pins together', value: '1000 mA at most', group: 'limits', source: 0 },
  { name: 'Start-up pins', value: 'GPIO2, GPIO8 and GPIO9 are read when the board starts', group: 'limits', source: 0 },
  { name: 'PWM', value: '6 channels, on any GPIO', source: 0 },
];

export const CHIP: Source = {
  for: 'what every pin of the chip can do; 3.6 V at most on a pin (0.3 V above its supply); 40 mA out and 28 mA in at the strongest setting; 1000 mA for all pins; start-up pins; processor, memory and radio',
  title: 'Espressif, ESP32-C3 Series datasheet v2.5',
  url: 'https://www.espressif.com/sites/default/files/documentation/esp32-c3_datasheet_en.pdf',
};

export const USUAL_AMPS = 'What a pin usually takes at its strongest setting, not a hard limit: Espressif gives a limit for all pins together only.';
