// Boards that run a program. Drawn from above as two rows of pins, in the order they have on the real board.
import type { PartDef, PinDef, Shape, Source } from '@anu/contract';
import { inTwoRows } from './body.ts';
import { label } from './symbol-text.ts';

export type Pin = readonly [id: string, short: string, name: string, about?: string];
/** One side of the board from its top. Null leaves a row empty. */
type Side = readonly (Pin | null)[];

const TEXT = 0.7;
const HALF = 4;
/** How far the box goes above its first row of pins. */
const HEAD = 1.9;

const DIGITAL: Readonly<Record<string, Pin>> = {
  d0: ['d0', 'D0', 'D0 (RX: serial in)'],
  d1: ['d1', 'D1', 'D1 (TX: serial out)'],
  d2: ['d2', 'D2', 'D2 (interrupt)'],
  d3: ['d3', '~D3', 'D3 (PWM, interrupt)'],
  d4: ['d4', 'D4', 'D4'],
  d5: ['d5', '~D5', 'D5 (PWM)'],
  d6: ['d6', '~D6', 'D6 (PWM)'],
  d7: ['d7', 'D7', 'D7'],
  d8: ['d8', 'D8', 'D8'],
  d9: ['d9', '~D9', 'D9 (PWM)'],
  d10: ['d10', '~D10', 'D10 (PWM, SPI SS)'],
  d11: ['d11', '~D11', 'D11 (PWM, SPI MOSI)'],
  d12: ['d12', 'D12', 'D12 (SPI MISO)'],
  d13: ['d13', 'D13', 'D13 (SPI SCK, and the L light on the board)'],
};
const ANALOG: Readonly<Record<string, Pin>> = {
  a0: ['a0', 'A0', 'A0 (analog input)'],
  a1: ['a1', 'A1', 'A1 (analog input)'],
  a2: ['a2', 'A2', 'A2 (analog input)'],
  a3: ['a3', 'A3', 'A3 (analog input)'],
  a4: ['a4', 'A4', 'A4 (analog input, I2C SDA)'],
  a5: ['a5', 'A5', 'A5 (analog input, I2C SCL)'],
  a6: ['a6', 'A6', 'A6 (analog input only)'],
  a7: ['a7', 'A7', 'A7 (analog input only)'],
};
export const V5: Pin = ['5v', '5V', '5V (gives 5 V, or takes it when the board is not on USB)'];
export const V3: Pin = ['3v3', '3V3', '3.3V (gives 3.3 V, a little current only)'];
export const VIN: Pin = ['vin', 'VIN', 'VIN (7 to 12 V in, when the board is not on USB)'];
export const RESET: Pin = ['reset', 'RST', 'RESET (low starts the program again)'];
export const AREF: Pin = ['aref', 'AREF', 'AREF (analog reference)'];
export const IOREF: Pin = ['ioref', 'IOREF', 'IOREF (5 V, tells a shield the voltage of the pins)'];
export const gnd = (n: number): Pin => [`gnd${n}`, 'GND', 'GND'];

const roleOf = (id: string, name: string): NonNullable<PinDef['role']> =>
  /^a?gnd/.test(id) ? 'ground' : /^(5v\d?|3v3|vin|vbus|vsys)$/.test(id) ? 'power' : /^(reset|run|en|3v3en|aref|adcvref|gpio3[4-9])$/.test(id) || name.includes('input only') ? 'input' : id === 'ioref' ? 'output' : 'both';

const of = (all: Readonly<Record<string, Pin>>, ...ids: readonly string[]): Pin[] => ids.map((id) => all[id]!);

/** The order of `pins` is kept in projects and known to the simulator, so it is given apart from where they are drawn. */
export function drawn(title: string, order: readonly string[], left: Side, right: Side): Pick<PartDef, 'pins' | 'symbol'> {
  const rows = Math.max(left.length, right.length);
  const top = -Math.floor((rows - 1) / 2);
  const [up, down] = [top - HEAD, top + rows - 0.3];
  const symbol: Shape[] = [
    { line: [-HALF, up, HALF, up, HALF, down, -HALF, down], closed: true },
    // The USB socket, and the board's own light.
    { line: [-0.9, up, -0.9, up + 0.55, 0.9, up + 0.55, 0.9, up] },
    { text: title, at: [0, up + 1.3], size: 0.9 },
    { circle: [HALF - 0.6, up + 0.6, 0.22] },
    { text: 'L', at: [HALF - 1.2, up + 0.6], size: 0.55 },
  ];
  const placed = new Map<string, PinDef>();
  const put = (side: Side, way: -1 | 1): void =>
    side.forEach((pin, i) => {
      if (!pin) return;
      const [id, short, name, about] = pin;
      const [x, y] = [way * (HALF + 1), top + rows - side.length + i];
      placed.set(id, { id, name, x, y, role: roleOf(id, name), ...(about ? { about } : {}) });
      symbol.push({ line: [x, y, way * HALF, y] });
      symbol.push(label(short, way, HALF - 0.2, y, TEXT));
    });
  put(left, -1);
  put(right, 1);
  return { pins: order.map((id) => placed.get(id)!), symbol };
}

const IO = ['d0', 'd1', 'd2', 'd3', 'd4', 'd5', 'd6', 'd7', 'd8', 'd9', 'd10', 'd11', 'd12', 'd13', 'a0', 'a1', 'a2', 'a3', 'a4', 'a5'];
const POWER = ['5v', '3v3', 'vin', 'reset', 'aref', 'gnd1', 'gnd2'];

export const usb: PartDef['props'] = [{ kind: 'flag', key: 'usb', label: 'Powered by USB', default: true }];

const CHIP: Source = {
  for: 'the chip: what each pin does, 40 mA at the very most from one pin, pull-ups of 20 to 50 kΩ (simulated as 35 kΩ), analog inputs of 10 bits',
  title: 'Microchip ATmega48A/PA/88A/PA/168A/PA/328/P datasheet (DS40002061)',
  url: 'https://ww1.microchip.com/downloads/en/DeviceDoc/ATmega48A-PA-88A-PA-168A-PA-328-P-DS-DS40002061B.pdf',
};
const MODEL: readonly Source[] = [
  { for: 'how the program runs', title: 'The avr8js simulator of the ATmega328P at 16 MHz, inside the simulator engine (Bredbord). The program starts at once, without the wait of the bootloader' },
  {
    for: 'model only: a pin drives through 25 Ω, the board itself takes 20 mA, the 3.3 V pin has a regulator that can give 800 mA. Arduino allows 50 mA, and Anu warns above that, and VIN goes through a regulator simulated as a 7805',
    title: 'The simulator engine (Bredbord). USB gives up to 500 mA, as in the USB 2.0 standard',
  },
];

export const boards: readonly PartDef[] = [
  {
    type: 'arduino-uno',
    name: 'Arduino Uno',
    category: 'board',
    about: 'A small computer that runs your program. It has 14 digital pins and 6 analog inputs, and works at 5 V.',
    words: ['arduino', 'uno', 'r3', 'board', 'microcontroller', 'mcu', 'atmega328p', 'avr', 'program', 'code', 'sketch'],
    prefix: 'UNO',
    ...drawn(
      'UNO',
      [...IO, ...POWER, 'gnd3', 'ioref'],
      [IOREF, RESET, V3, V5, gnd(1), gnd(2), VIN, null, ...of(ANALOG, 'a0', 'a1', 'a2', 'a3', 'a4', 'a5')],
      [AREF, gnd(3), ...of(DIGITAL, 'd13', 'd12', 'd11', 'd10', 'd9', 'd8'), null, ...of(DIGITAL, 'd7', 'd6', 'd5', 'd4', 'd3', 'd2', 'd1', 'd0')],
    ),
    body: { shape: 'board', mounts: 'beside', legs: [], size: [68.6, 53.4, 15] },
    props: usb,
    board: 'uno',
    trust: 'checked',
    sources: [
      { for: 'pins and their order', title: 'Arduino UNO R3 pinout (A000066)', url: 'https://docs.arduino.cc/resources/pinouts/A000066-full-pinout.pdf' },
      { for: '7 to 12 V at VIN, IOREF joined to 5V', title: 'Arduino UNO R3 datasheet (A000066)', url: 'https://docs.arduino.cc/resources/datasheets/A000066-datasheet.pdf' },
      { for: '20 mA from one pin', title: 'Arduino UNO R3, tech specs', url: 'https://docs.arduino.cc/hardware/uno-rev3/' },
      CHIP,
      ...MODEL,
    ],
  },
  {
    type: 'arduino-nano',
    name: 'Arduino Nano',
    category: 'board',
    about: 'A small computer that runs your program, like the Uno but smaller. It has 14 digital pins and 8 analog inputs, and works at 5 V.',
    words: ['arduino', 'nano', 'board', 'microcontroller', 'mcu', 'atmega328p', 'avr', 'program', 'code', 'sketch'],
    prefix: 'NANO',
    ...drawn(
      'NANO',
      [...IO, 'a6', 'a7', ...POWER],
      [DIGITAL.d13!, V3, AREF, ...of(ANALOG, 'a0', 'a1', 'a2', 'a3', 'a4', 'a5', 'a6', 'a7'), V5, RESET, gnd(1), VIN],
      [...of(DIGITAL, 'd12', 'd11', 'd10', 'd9', 'd8', 'd7', 'd6', 'd5', 'd4', 'd3', 'd2'), gnd(2), null, ...of(DIGITAL, 'd0', 'd1')],
    ),
    // Seen from above with its USB socket on the right: both sides from the other end. RESET is there twice.
    body: {
      shape: 'board',
      mounts: 'gap',
      legs: inTwoRows('d1 d0 reset gnd2 d2 d3 d4 d5 d6 d7 d8 d9 d10 d11 d12 d13 3v3 aref a0 a1 a2 a3 a4 a5 a6 a7 5v reset gnd1 vin'.split(' '), 6),
      size: [43.2, 17.8, 7],
    },
    props: usb,
    board: 'nano',
    trust: 'checked',
    sources: [
      { for: 'pins and their order. Its second RESET pin is left out', title: 'Arduino Nano pinout (A000005)', url: 'https://docs.arduino.cc/resources/pinouts/A000005-full-pinout.pdf' },
      { for: 'power from USB or from VIN', title: 'Arduino Nano datasheet (A000005)', url: 'https://docs.arduino.cc/resources/datasheets/A000005-datasheet.pdf' },
      { for: '7 to 12 V at VIN, 20 mA from one pin', title: 'Arduino Nano, tech specs', url: 'https://docs.arduino.cc/hardware/nano/' },
      CHIP,
      ...MODEL,
    ],
  },
];
