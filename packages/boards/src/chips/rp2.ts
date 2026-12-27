// What the pins of Raspberry Pi's RP2040 and RP2350A can do. For GPIO 0 to 29 the two chips agree in what is named here (RP2040
// datasheet, table 2; RP2350 datasheet, section 1.2.3), and it follows a pattern, so it is worked out here and not typed out.
import type { PinFacts } from '../make.ts';

const SPI = ['RX (MISO)', 'CSn (SS)', 'SCK', 'TX (MOSI)'] as const;
const UART = ['TX (serial out)', 'RX (serial in)', 'CTS', 'RTS'] as const;
/** The first pin that an analog input can be on. */
const ADC0 = 26;

export interface Rp2Options {
  /** What is printed beside it. Without one: GP and the number. */
  readonly name?: string;
  /** The most volts it can take. */
  readonly volts: number;
  /** What this board does with the pin, before what the chip can do. */
  readonly first?: readonly string[];
  readonly warning?: string;
}

export function gp(n: number, { name = `GP${n}`, volts, first = [], warning }: Rp2Options): PinFacts {
  const block = Math.floor(n / 4);
  const analog = n >= ADC0;
  return {
    id: `gp${n}`,
    name,
    kind: analog ? 'analog' : 'digital',
    functions: [
      ...first,
      ...(analog ? [`analog input ADC${n - ADC0}`] : []),
      `I2C${Math.floor(n / 2) % 2} ${n % 2 ? 'SCL' : 'SDA'}`,
      `SPI${Math.floor(block / 2) % 2} ${SPI[n % 4]}`,
      // The serial port changes after 4 pins, and then after every 8: 0, 1, 1, 0, 0, 1, 1, 0.
      `UART${Math.floor((block + 1) / 2) % 2} ${UART[n % 4]}`,
      'PWM',
      `PWM${Math.floor(n / 2) % 8} ${n % 2 ? 'B' : 'A'}`,
      'PIO',
    ],
    chip: `GPIO${n}`,
    volts,
    // The strongest setting of a pin. It is no hard limit.
    amps: 0.012,
    ...(warning === undefined ? {} : { warning }),
  };
}
