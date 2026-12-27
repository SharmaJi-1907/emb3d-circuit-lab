// What the pins of three STM32 chips can do: STM32F103C8 (Blue Pill), STM32F411CE (Black Pill) and STM32F401RE (Nucleo).
// The functions are those that the Arduino core has for each chip (stm32duino, PeripheralPins.c). Which pins stand 5 V is from ST's datasheets.
import type { PinFacts } from '../make.ts';

type Table = Readonly<Record<string, string>>;

const F103: Table = {
  pa0: 'ADC0 USART2_CTS TIM2_CH1',
  pa1: 'ADC1 USART2_RTS TIM2_CH2',
  pa2: 'ADC2 USART2_TX TIM2_CH3',
  pa3: 'ADC3 USART2_RX TIM2_CH4',
  pa4: 'ADC4 SPI1_SS',
  pa5: 'ADC5 SPI1_SCK',
  pa6: 'ADC6 SPI1_MISO TIM3_CH1',
  pa7: 'ADC7 SPI1_MOSI TIM1_CH1N TIM3_CH2',
  pa8: 'TIM1_CH1',
  pa9: 'USART1_TX TIM1_CH2',
  pa10: 'USART1_RX TIM1_CH3',
  pa11: 'USART1_CTS TIM1_CH4 CAN_RX USB_D-',
  pa12: 'USART1_RTS CAN_TX USB_D+',
  pa13: 'SWDIO',
  pa14: 'SWCLK',
  pa15: 'SPI1_SS TIM2_CH1',
  pb0: 'ADC8 TIM1_CH2N TIM3_CH3',
  pb1: 'ADC9 TIM1_CH3N TIM3_CH4',
  pb3: 'SPI1_SCK TIM2_CH2',
  pb4: 'SPI1_MISO TIM3_CH1',
  pb5: 'SPI1_MOSI TIM3_CH2',
  pb6: 'I2C1_SCL USART1_TX TIM4_CH1',
  pb7: 'I2C1_SDA USART1_RX TIM4_CH2',
  pb8: 'I2C1_SCL TIM4_CH3 CAN_RX',
  pb9: 'I2C1_SDA TIM4_CH4 CAN_TX',
  pb10: 'I2C2_SCL USART3_TX TIM2_CH3',
  pb11: 'I2C2_SDA USART3_RX TIM2_CH4',
  pb12: 'SPI2_SS',
  pb13: 'SPI2_SCK USART3_CTS TIM1_CH1N',
  pb14: 'SPI2_MISO USART3_RTS TIM1_CH2N',
  pb15: 'SPI2_MOSI TIM1_CH3N',
  pc13: '',
  pc14: '',
  pc15: '',
};

const F401: Table = {
  pa0: 'ADC0 USART2_CTS TIM2_CH1 TIM5_CH1',
  pa1: 'ADC1 USART2_RTS TIM2_CH2 TIM5_CH2',
  pa2: 'ADC2 USART2_TX TIM2_CH3 TIM5_CH3 TIM9_CH1',
  pa3: 'ADC3 USART2_RX TIM2_CH4 TIM5_CH4 TIM9_CH2',
  pa4: 'ADC4 SPI1_SS SPI3_SS',
  pa5: 'ADC5 SPI1_SCK TIM2_CH1',
  pa6: 'ADC6 SPI1_MISO TIM3_CH1',
  pa7: 'ADC7 SPI1_MOSI TIM1_CH1N TIM3_CH2',
  pa8: 'I2C3_SCL TIM1_CH1',
  pa9: 'USART1_TX TIM1_CH2',
  pa10: 'USART1_RX TIM1_CH3',
  pa11: 'USART6_TX USART1_CTS TIM1_CH4 USB_D-',
  pa12: 'USART6_RX USART1_RTS USB_D+',
  pa13: 'SWDIO',
  pa14: 'SWCLK',
  pa15: 'SPI1_SS SPI3_SS TIM2_CH1',
  pb0: 'ADC8 TIM1_CH2N TIM3_CH3',
  pb1: 'ADC9 TIM1_CH3N TIM3_CH4',
  pb2: '',
  pb3: 'I2C2_SDA SPI1_SCK SPI3_SCK TIM2_CH2',
  pb4: 'I2C3_SDA SPI1_MISO SPI3_MISO TIM3_CH1',
  pb5: 'SPI1_MOSI SPI3_MOSI TIM3_CH2',
  pb6: 'I2C1_SCL USART1_TX TIM4_CH1',
  pb7: 'I2C1_SDA USART1_RX TIM4_CH2',
  pb8: 'I2C1_SCL TIM4_CH3 TIM10_CH1',
  pb9: 'I2C1_SDA SPI2_SS TIM4_CH4 TIM11_CH1',
  pb10: 'I2C2_SCL SPI2_SCK TIM2_CH3',
  pb12: 'SPI2_SS',
  pb13: 'SPI2_SCK TIM1_CH1N',
  pb14: 'SPI2_MISO TIM1_CH2N',
  pb15: 'SPI2_MOSI TIM1_CH3N',
  pc0: 'ADC10',
  pc1: 'ADC11',
  pc2: 'ADC12 SPI2_MISO',
  pc3: 'ADC13 SPI2_MOSI',
  pc4: 'ADC14',
  pc5: 'ADC15',
  pc6: 'USART6_TX TIM3_CH1',
  pc7: 'USART6_RX TIM3_CH2',
  pc8: 'TIM3_CH3',
  pc9: 'I2C3_SDA TIM3_CH4',
  pc10: 'SPI3_SCK',
  pc11: 'SPI3_MISO',
  pc12: 'SPI3_MOSI',
  pc13: '',
  pc14: '',
  pc15: '',
  pd2: '',
  ph0: '',
  ph1: '',
};

/** What the STM32F411 has more than the STM32F401 on the same pin. */
const MORE_ON_F411: Table = {
  pa1: 'SPI4_MOSI',
  pa10: 'SPI5_MOSI',
  pa11: 'SPI4_MISO',
  pa12: 'SPI5_MISO',
  pa15: 'USART1_TX',
  pb0: 'SPI5_SCK',
  pb1: 'SPI5_SS',
  pb3: 'USART1_RX',
  pb8: 'I2C3_SDA SPI5_MOSI',
  pb9: 'I2C2_SDA',
  pb12: 'SPI3_SCK SPI4_SS',
  pb13: 'SPI4_SCK',
};

const F411: Table = Object.fromEntries(Object.entries(F401).map(([pin, can]) => [pin, `${can} ${MORE_ON_F411[pin] ?? ''}`]));

const CHIPS = {
  F103: { can: F103, only3v3: new Set(['pa0', 'pa1', 'pa2', 'pa3', 'pa4', 'pa5', 'pa6', 'pa7', 'pb0', 'pb1', 'pb5', 'pc13', 'pc14', 'pc15']) },
  F401: { can: F401, only3v3: new Set<string>() },
  F411: { can: F411, only3v3: new Set(['pa0', 'pb5']) },
} as const;

/** The most that a pin stands: 5.5 V on a pin that ST calls 5 V tolerant, 0.3 V above the 3.3 V supply on any other. */
const [TOLERANT, PLAIN] = [5.5, 3.6];
/** PC13, PC14 and PC15 are fed through a small switch in the chip. */
const WEAK: ReadonlySet<string> = new Set(['pc13', 'pc14', 'pc15']);

/** "TIM2_CH1" as a person reads it. */
function word(short: string): string {
  if (short.startsWith('ADC')) return `analog input ${short}`;
  if (short.startsWith('TIM')) return `PWM ${short.replace('_', ' ')}`;
  if (short === 'SWDIO') return 'data of the debug port (SWDIO)';
  if (short === 'SWCLK') return 'clock of the debug port (SWCLK)';
  return short.replace('_', ' ').replace(/ TX$/, ' TX (serial out)').replace(/ RX$/, short.startsWith('CAN') ? ' RX' : ' RX (serial in)');
}

const GROUPS = ['ADC', 'I2C', 'SPI', 'USART', 'TIM'] as const;
const rank = (short: string): number => {
  const at = GROUPS.findIndex((g) => short.startsWith(g));
  return at < 0 ? GROUPS.length : at;
};

export interface Stm32Options {
  /** Its id on the board. Without one: the pin of the chip, `pb7`. */
  readonly id?: string;
  /** What is printed beside it. Without one: `B7`, as on the small boards. */
  readonly name?: string;
  /** What this board does with the pin, before what the chip can do. */
  readonly first?: readonly string[];
  /** What to know on this board, before what the chip asks for. */
  readonly warning?: string;
}

export function stm32(chip: keyof typeof CHIPS, pin: string, { id = pin, name = pin.slice(1).toUpperCase(), first = [], warning }: Stm32Options = {}): PinFacts {
  const { can, only3v3 } = CHIPS[chip];
  const words = (can[pin] ?? '').split(' ').filter(Boolean).sort((a, b) => rank(a) - rank(b));
  const analog = words.some((w) => w.startsWith('ADC'));
  const plain = only3v3.has(pin);
  const warnings = [
    ...(warning === undefined ? [] : [warning]),
    ...(plain ? ['Never give it 5 V: 3.6 V is the most this pin stands.'] : []),
    ...(!plain && analog ? ['Stands 5 V only as a digital pin. As an analog input it takes 0 to 3.3 V.'] : []),
    ...(WEAK.has(pin) ? ['A weak pin: 3 mA at most, and it may only pull low. It must not feed a light.'] : []),
  ];
  return {
    id,
    name,
    kind: analog ? 'analog' : 'digital',
    functions: [...first, ...(words.some((w) => w.startsWith('TIM')) ? ['PWM'] : []), ...words.map(word), 'interrupt'],
    chip: pin.toUpperCase(),
    volts: plain ? PLAIN : TOLERANT,
    amps: WEAK.has(pin) ? 0.003 : 0.02,
    ...(warnings.length ? { warning: warnings.join(' ') } : {}),
  };
}

/** Why `amps` is 20 mA: for `notes.usualAmps`. */
export const STM32_AMPS = 'ST lets a pin work up to 20 mA (3 mA for PC13, PC14 and PC15). More than 25 mA can damage the chip.';
