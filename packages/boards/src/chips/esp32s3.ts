// What the pins of Espressif's ESP32-S3 can do (user guide of the DevKitC-1 and datasheet, tables 2-1 to 2-9).
import type { PinFacts } from '../make.ts';

const START = 'Read when the board starts.';
const OCTAL = 'Not free on boards with octal memory (R8 or R16V in the name, such as N16R8): there it is joined to the memory in the module, and a part here stops the board.';
const ADC2 = 'Its analog input (ADC2) is shared with Wi-Fi: when Wi-Fi is on, use GPIO1 to 10 for analog inputs.';

/** What a pin can do besides being an analog or touch input, and what to look out for. */
interface Special {
  readonly chip?: string;
  readonly can?: readonly string[];
  readonly warning?: string;
}
const SPECIAL: Readonly<Record<number, Special>> = {
  0: { can: ['the BOOT button'], warning: `${START} It must be high then. Low at the start means: wait for a new program.` },
  3: { warning: `${START} It chooses where debugging signals come from. Better use another pin.` },
  9: { can: ['FSPIHD'] },
  10: { can: ['FSPICS0'] },
  11: { can: ['FSPID'] },
  12: { can: ['FSPICLK'] },
  13: { can: ['FSPIQ'] },
  14: { can: ['FSPIWP'] },
  15: { chip: 'XTAL_32K_P', can: ['U0RTS'] },
  16: { chip: 'XTAL_32K_N', can: ['U0CTS'] },
  17: { can: ['U1TXD'] },
  18: { can: ['U1RXD'] },
  19: { can: ['USB D-', 'U1RTS'], warning: 'Joined to the socket marked USB. Leave it free when you use that socket.' },
  20: { can: ['USB D+', 'U1CTS'], warning: 'Joined to the socket marked USB. Leave it free when you use that socket.' },
  35: { can: ['FSPID'], warning: OCTAL },
  36: { can: ['FSPICLK'], warning: OCTAL },
  37: { can: ['FSPIQ'], warning: OCTAL },
  38: { can: ['FSPIWP'] },
  39: { chip: 'MTCK', can: ['JTAG MTCK'] },
  40: { chip: 'MTDO', can: ['JTAG MTDO'] },
  41: { chip: 'MTDI', can: ['JTAG MTDI'] },
  42: { chip: 'MTMS', can: ['JTAG MTMS'] },
  43: { chip: 'U0TXD', can: ['TX (serial out)'], warning: 'Also the link to the computer over the socket marked UART. It sends start-up messages.' },
  44: { chip: 'U0RXD', can: ['RX (serial in)'], warning: 'Also the link to the computer over the socket marked UART. A part connected here can stop uploads.' },
  45: { warning: `${START} It must be low or free then: it can set the voltage of the memory.` },
  46: { warning: `${START} It must be low or free then, or no new program can be uploaded.` },
  47: { chip: 'SPICLK_P', warning: 'Works at 1.8 V, not 3.3 V, on boards with N32R16V in the name.' },
  48: { chip: 'SPICLK_N', warning: 'Works at 1.8 V, not 3.3 V, on boards with N32R16V in the name.' },
};

/** One GPIO with what is printed beside it, and what this board does with it. */
export function gpio(n: number, name = String(n), first: readonly string[] = [], extra?: string): PinFacts {
  const pin = SPECIAL[n] ?? {};
  // GPIO1 to 10 are the ten inputs of ADC1, and 11 to 20 those of ADC2. The first 14 feel a touch as well.
  const analog = n >= 1 && n <= 20;
  const second = analog && n > 10;
  const warning = [pin.warning, second ? ADC2 : undefined, extra].filter((w) => w !== undefined).join(' ');
  return {
    id: `gpio${n}`,
    name,
    kind: analog ? 'analog' : 'digital',
    functions: [
      ...first,
      ...(analog ? [`analog input ADC${second ? 2 : 1}_CH${second ? n - 11 : n - 1}`] : []),
      ...(n >= 1 && n <= 14 ? [`touch TOUCH${n}`] : []),
      ...(pin.can ?? []),
      'PWM',
    ],
    chip: pin.chip ?? `GPIO${n}`,
    volts: 3.6,
    amps: 0.028,
    ...(warning === '' ? {} : { warning }),
  };
}
