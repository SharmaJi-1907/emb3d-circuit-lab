// Screens, digits and lights that a program works.
import type { PartDef, Shape } from '@anu/contract';
import { inRow } from './body.ts';
import { facts } from './facts.ts';
import { ENGINE, ground, moduleBox, READ_THE_LETTERS, type ModulePin } from './module-box.ts';

const V5: ModulePin = ['vcc', 'VCC', 'VCC (5 V)', 'power', 'The supply: 5 V.'];
const SDA: ModulePin = ['sda', 'SDA', 'SDA (I2C data)', 'both', 'Joins the SDA pin of the board (A4 on an Uno or a Nano).'];
const SCL: ModulePin = ['scl', 'SCL', 'SCL (I2C clock)', 'input', 'Joins the SCL pin of the board (A5 on an Uno or a Nano).'];

const HD44780 = 'https://www.sparkfun.com/datasheets/LCD/HD44780.pdf';
const LCD1602 = 'https://www.waveshare.com/datasheet/LCD_en_PDF/LCD1602.pdf';
const PCF8574 = 'https://www.ti.com/lit/ds/symlink/pcf8574.pdf';
const SSD1306 = 'https://cdn-shop.adafruit.com/datasheets/SSD1306.pdf';
const WS2812B = 'https://cdn-shop.adafruit.com/datasheets/WS2812B.pdf';
const MAX7219 = 'https://www.sparkfun.com/datasheets/Components/General/COM-09622-MAX7219-MAX7221.pdf';
const TM1637 = 'https://www.makerguides.com/wp-content/uploads/2019/08/TM1637-Datasheet.pdf';

const frame = (x: number, y: number, wide: number, high: number): Shape => ({ line: [x, y, x + wide, y, x + wide, y + high, x, y + high], closed: true });
const LCD_IDS = ['vss', 'vdd', 'v0', 'rs', 'rw', 'e', 'd0', 'd1', 'd2', 'd3', 'd4', 'd5', 'd6', 'd7', 'a', 'k'];

const pixels = (type: string, name: string, about: string, words: readonly string[], shape: string, size: readonly [number, number, number], count: number, art: readonly Shape[]): PartDef => ({
  type,
  name,
  category: 'display',
  about,
  words: ['ws2812', 'ws2812b', 'neopixel', 'rgb', 'led', 'colour', 'color', 'addressable', 'lights', ...words],
  prefix: 'PX',
  ...moduleBox(
    [
      ground(),
      ['din', 'DIN', 'DIN (data in)', 'input', 'The colours come in here. Joins any digital pin.'],
      V5,
    ],
    `${count} × WS2812B`,
    { half: 4, art, right: [['dout', 'DOUT', 'DOUT (data out)', 'output', 'The colours for the next strip: joins its DIN. Leave it open if there is none.']] },
  ),
  props: [],
  trust: 'model-only',
  sources: [
    { for: 'supply, the length of its pulses, 256 steps for each colour', title: 'WorldSemi WS2812B datasheet', url: WS2812B },
    { for: 'model only: 17 mA for each colour that is full on, 0.7 mA for each chip', title: ENGINE },
  ],
  body: { shape, mounts: 'beside', legs: inRow(['gnd', 'din', 'vcc', 'dout']), size, marking: String(count) },
  facts: [
    ...facts(0, 'electrical', { 'Supply voltage': '3.5 to 5.3 V', Colours: '256 steps each of red, green and blue' }),
    ...facts(1, 'electrical', { 'Current, all white': `about ${((count * 3 * 17) / 1000).toFixed(1)} A` }),
    ...facts(0, 'timing', { 'A 0': 'high for 0.4 µs', 'A 1': 'high for 0.8 µs', 'Colours show after': '50 µs of low' }),
  ],
  page: WS2812B,
});

export const displays: readonly PartDef[] = [
  {
    type: 'lcd-1602-i2c',
    name: 'LCD 16 × 2 (I2C)',
    category: 'display',
    about: 'Shows two lines of 16 letters, on two wires. I2C address 0x27.',
    words: ['lcd', 'screen', '1602', '16x2', 'text', 'display', 'i2c', 'pcf8574', 'hd44780', 'letters'],
    prefix: 'LCD',
    ...moduleBox([ground(), V5, SDA, SCL], 'LCD 16 × 2', { half: 5, art: [frame(-1.6, -0.6, 6, 2.2)] }),
    props: [{ kind: 'number', key: 'contrast', label: 'Contrast screw', unit: '%', default: 84, min: 0, max: 100, live: true }],
    control: 'slide',
    controls: 'contrast',
    trust: 'checked',
    sources: [
      { for: 'the commands, the letters and their timing', title: 'Hitachi HD44780U datasheet', url: HD44780 },
      { for: 'the chip on its back that turns I2C into the pins of the LCD', title: 'Texas Instruments PCF8574 datasheet (SCPS068)', url: PCF8574 },
      { for: 'size, 5 V', title: 'Waveshare LCD1602 specification', url: LCD1602 },
      { for: 'model only: the usual board at address 0x27, with pull-ups, and a contrast screw', title: ENGINE },
    ],
    body: { shape: 'lcd-1602', mounts: 'beside', legs: inRow(['gnd', 'vcc', 'sda', 'scl']), size: [80, 36, 19], marking: 'I2C' },
    facts: [
      ...facts(2, 'electrical', { 'Supply voltage': '5 V' }),
      ...facts(1, 'electrical', { 'Supply voltage of its I2C chip': '2.5 to 6 V' }),
      ...facts(0, 'timing', { 'One letter': '37 µs, then 4 µs', 'Clear the screen': '1.52 ms' }),
    ],
    page: LCD1602,
  },
  {
    type: 'lcd-1602',
    name: 'LCD 16 × 2 (16 pins)',
    category: 'display',
    about: 'Shows two lines of 16 letters. Needs six pins of the board, and a potentiometer for the contrast.',
    words: ['lcd', 'screen', '1602', '16x2', 'text', 'display', 'parallel', 'hd44780', 'liquidcrystal', 'letters'],
    prefix: 'LCD',
    ...moduleBox(
      [
        ['vss', 'VSS', 'VSS (ground)', 'ground', '0 V. Join it to the ground of the circuit.'],
        ['vdd', 'VDD', 'VDD (5 V)', 'power', 'The supply: 5 V.'],
        ['v0', 'V0', 'V0 (contrast)', 'input', 'Sets how dark the letters are. Join it to the middle of a 10 kΩ potentiometer between 5 V and ground. Letters show at about 0.5 to 1 V.'],
        ['rs', 'RS', 'RS (command or letter)', 'input', 'Low: a command comes. High: a letter comes.'],
        ['rw', 'RW', 'RW (read or write)', 'input', 'Low: the board writes. Mostly it is joined to ground.'],
        ['e', 'E', 'E (now)', 'input', 'The LCD takes what is on its data pins when this falls from high to low.'],
        ...[0, 1, 2, 3].map((n): ModulePin => [`d${n}`, `D${n}`, `D${n} (data ${n})`, 'both', 'Only needed with 8 data wires. Leave it open with 4.']),
        ...[4, 5, 6, 7].map((n): ModulePin => [`d${n}`, `D${n}`, `D${n} (data ${n})`, 'both', 'Data. Joins any digital pin.']),
        ['a', 'A', 'A (light +)', 'power', 'Plus of the light behind the screen: 5 V through a resistor of 220 Ω.'],
        ['k', 'K', 'K (light −)', 'ground', 'Minus of the light behind the screen: ground.'],
      ],
      'LCD 16 × 2',
      { half: 5, art: [frame(-1.8, -1.6, 6.2, 2.4)] },
    ),
    props: [],
    trust: 'checked',
    sources: [
      { for: 'the commands, the letters and their timing', title: 'Hitachi HD44780U datasheet', url: HD44780 },
      { for: 'pins, 5 V, size', title: 'Waveshare LCD1602 specification', url: LCD1602 },
      { for: 'model only: how dark the letters are at each contrast voltage, and the light behind them', title: ENGINE },
    ],
    body: { shape: 'lcd-1602', mounts: 'board', legs: inRow(LCD_IDS), size: [80, 36, 14] },
    facts: [...facts(1, 'electrical', { 'Supply voltage': '5 V' }), ...facts(0, 'timing', { 'One letter': '37 µs, then 4 µs', 'Clear the screen': '1.52 ms' })],
    page: LCD1602,
  },
  {
    type: 'oled-ssd1306',
    name: 'OLED screen 128 × 64',
    category: 'display',
    about: `A small sharp screen of 128 by 64 dots that light up by themselves. I2C address 0x3C.${READ_THE_LETTERS}`,
    words: ['oled', 'screen', 'ssd1306', 'display', 'graphics', 'pixels', 'i2c', '0.96', 'dots'],
    prefix: 'OLED',
    ...moduleBox([ground(), ['vcc', 'VCC', 'VCC (3.3 or 5 V)', 'power', 'The supply: 3.3 or 5 V.'], SCL, SDA], 'OLED', { half: 4, art: [frame(-1, -0.6, 4.4, 2.4)] }),
    props: [],
    trust: 'model-only',
    sources: [
      { for: 'its commands, 128 × 64 dots, I2C', title: 'Solomon Systech SSD1306 datasheet', url: SSD1306 },
      { for: 'model only: the usual 0.96 inch board with 4 pins, address 0x3C, for 3.3 or 5 V. Scrolling and fading are not simulated', title: ENGINE },
    ],
    body: { shape: 'oled', mounts: 'board', legs: inRow(['gnd', 'vcc', 'scl', 'sda']), size: [27.3, 27.8, 4], marking: 'SSD1306' },
    facts: facts(0, 'electrical', { Dots: '128 × 64', 'Supply voltage of the chip': '1.65 to 3.3 V' }),
    page: SSD1306,
  },
  pixels('pixel-strip', 'Colour LED strip (8 × WS2812B)', 'Eight lights of any colour, all worked by one pin.', ['strip', 'stick', 'bar'], 'pixel-strip', [51.1, 10.2, 3], 8, Array.from({ length: 4 }, (_, i) => frame(-1.3 + 1.1 * i, 1.8, 0.7, 0.7))),
  pixels('pixel-ring', 'Colour LED ring (16 × WS2812B)', 'Sixteen lights of any colour in a ring, all worked by one pin.', ['ring', 'circle', 'clock'], 'pixel-ring', [44.5, 44.5, 3], 16, [{ circle: [0.6, 1.2, 1] }, { circle: [0.6, 1.2, 0.6] }]),
  {
    type: 'led-matrix',
    name: 'LED matrix 8 × 8 (MAX7219)',
    category: 'display',
    about: `Sixty-four red lights in a square, worked by three pins. More of them can follow each other.${READ_THE_LETTERS}`,
    words: ['matrix', 'max7219', 'dot', '8x8', 'led', 'display', 'spi', 'sign'],
    prefix: 'MX',
    ...moduleBox(
      [
        V5,
        ground(),
        ['din', 'DIN', 'DIN (data in)', 'input', 'What to show comes in here, bit by bit.'],
        ['cs', 'CS', 'CS (take it)', 'input', 'Low while 16 bits come in. When it goes high, the chip takes them.'],
        ['clk', 'CLK', 'CLK (clock)', 'input', 'Each rise takes one bit from DIN.'],
      ],
      '8 × 8 LEDs',
      { half: 4, art: [0, 1, 2].flatMap((y) => [0, 1, 2].map((x): Shape => ({ circle: [-0.6 + 0.8 * x, 0.1 + 0.8 * y, 0.22] }))), right: [['dout', 'DOUT', 'DOUT (data out)', 'output', 'Joins DIN of the next matrix. Leave it open if there is none.']] },
    ),
    props: [],
    trust: 'model-only',
    sources: [
      { for: 'supply, its commands, 16 steps of brightness, 10 MHz', title: 'Maxim MAX7219/MAX7221 datasheet', url: MAX7219 },
      { for: 'model only: the usual board with one 8 × 8 matrix of 32 mm', title: ENGINE },
    ],
    body: { shape: 'led-matrix', mounts: 'beside', legs: inRow(['vcc', 'gnd', 'din', 'cs', 'clk', 'dout']), size: [32, 32, 14], marking: 'MAX7219' },
    facts: [...facts(0, 'electrical', { 'Supply voltage': '4 to 5.5 V', Brightness: '16 steps' }), ...facts(0, 'timing', { Clock: 'up to 10 MHz' })],
    page: MAX7219,
  },
  {
    type: 'four-digits',
    name: 'Clock display (TM1637)',
    category: 'display',
    about: `Four digits with a colon between them, on two wires. Good for a clock or a counter.${READ_THE_LETTERS}`,
    words: ['tm1637', 'digits', 'clock', 'seven-segment', '7-segment', 'numbers', 'display', 'counter', 'time'],
    prefix: 'DS',
    ...moduleBox(
      [
        ['clk', 'CLK', 'CLK (clock)', 'input', 'Joins any digital pin.'],
        ['dio', 'DIO', 'DIO (data)', 'both', 'Joins any digital pin.'],
        V5,
        ground(),
      ],
      'TM1637',
      { half: 4, art: [{ text: '88:88', at: [1, 0.5], size: 1.5 }] },
    ),
    props: [],
    trust: 'model-only',
    sources: [
      { for: 'supply, how its two wires work, brightness', title: 'Titan Micro TM1637 datasheet', url: TM1637 },
      { for: 'model only: the usual board with 4 digits, a colon and pull-ups', title: ENGINE },
    ],
    body: { shape: 'four-digits', mounts: 'beside', legs: inRow(['clk', 'dio', 'vcc', 'gnd']), size: [42, 24, 12], marking: 'TM1637' },
    facts: [...facts(0, 'electrical', { 'Supply voltage': '5 V' }), ...facts(0, 'limits', { 'Supply voltage': '7 V' })],
    page: TM1637,
  },
];
