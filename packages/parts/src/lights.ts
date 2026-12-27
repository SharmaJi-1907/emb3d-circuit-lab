// Lights with more than one LED in them. The single LED is in basic.ts.
import type { ChoiceProp, PartDef, PinDef, Shape, Source } from '@anu/contract';
import { inRow, inTwoRows } from './body.ts';
import { facts } from './facts.ts';
import { label } from './symbol-text.ts';

const COLOURS: ChoiceProp = {
  kind: 'choice',
  key: 'colour',
  label: 'Colour',
  default: 'red',
  options: [
    { value: 'red', label: 'Red' },
    { value: 'yellow', label: 'Yellow' },
    { value: 'green', label: 'Green' },
    { value: 'blue', label: 'Blue' },
    { value: 'white', label: 'White' },
  ],
};
const COMMON: ChoiceProp = {
  kind: 'choice',
  key: 'common',
  label: 'Common pin',
  default: 'cathode',
  options: [
    { value: 'cathode', label: 'Cathode (to ground)' },
    { value: 'anode', label: 'Anode (to plus)' },
  ],
};
const COLOUR_MODEL: Source = { for: 'model: how bright and at what voltage each colour lights', title: 'Typical values for the colour, from the simulator engine (Bredbord)' };

// ---- the seven-segment digit ----

const SEGMENTS: Readonly<Record<string, string>> = { a: 'top', b: 'upper right', c: 'lower right', d: 'bottom', e: 'lower left', f: 'upper left', g: 'middle' };
/** Pin 1 to pin 10 of the real part. */
const DIGIT_ORDER = ['e', 'd', 'com1', 'c', 'dp', 'b', 'a', 'com2', 'f', 'g'];
const DIGIT_AT: Readonly<Record<string, readonly [x: number, y: number]>> = {
  ...Object.fromEntries(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'dp'].map((id, i) => [id, [-4, i - 4]])),
  com1: [4, -1],
  com2: [4, 0],
};
const digitPins = DIGIT_ORDER.map((id, i): PinDef => {
  const [x, y] = DIGIT_AT[id]!;
  if (id.startsWith('com')) return { id, name: `${i + 1}: COM (common)`, x, y, role: 'passive', about: 'Shared by all segments: to ground for a common cathode, to plus for a common anode. Both COM pins are joined inside.' };
  return { id, name: `${i + 1}: ${id.toUpperCase()} (${id === 'dp' ? 'point' : `segment, ${SEGMENTS[id]}`})`, x, y, role: 'passive', about: 'Needs a resistor of its own, 220 Ω to 1 kΩ at 5 V.' };
});
/** One bar of the digit, a thin six-sided shape as on the real one. */
const bar = (x: number, y: number, upright: boolean): Shape => {
  const [long, thick] = [0.72, 0.14];
  const along = [-long, 0, -long + thick, -thick, long - thick, -thick, long, 0, long - thick, thick, -long + thick, thick];
  return { line: along.map((v, i) => (i % 2 ? y + (upright ? along[i - 1]! : v) : x + (upright ? along[i + 1]! : v))), closed: true };
};
const digitSymbol: readonly Shape[] = [
  { line: [-3, -5, 3, -5, 3, 4, -3, 4], closed: true },
  ...digitPins.flatMap(({ id, x, y }): Shape[] => {
    const side = Math.sign(x);
    const short = id.startsWith('com') ? 'COM' : id === 'dp' ? 'DP' : id;
    return [{ line: [x, y, side * 3, y] }, label(short, side, 2.8, y, 0.7)];
  }),
  bar(0, -2.1, false),
  bar(0.85, -1.25, true),
  bar(0.85, 0.45, true),
  bar(0, 1.3, false),
  bar(-0.85, 0.45, true),
  bar(-0.85, -1.25, true),
  bar(0, -0.4, false),
  { circle: [1.45, 1.3, 0.16] },
];

// ---- the bar graph ----

const BARS = Array.from({ length: 10 }, (_, i) => i + 1);
/** Pins 1 to 10 are the anodes. The cathode of each is straight across: pin 20 down to pin 11. */
const graphPins: readonly PinDef[] = [
  ...BARS.map((n): PinDef => ({ id: `a${n}`, name: `${n}: A${n} (anode, +)`, x: -3, y: n - 5, role: 'passive', about: `The plus side of bar ${n}.` })),
  ...[...BARS].reverse().map((n): PinDef => ({ id: `k${n}`, name: `${21 - n}: K${n} (cathode, −)`, x: 3, y: n - 5, role: 'passive', about: `The minus side of bar ${n}. Each bar needs a resistor of its own.` })),
];
const graphSymbol: readonly Shape[] = [
  { line: [-2, -4.8, 2, -4.8, 2, 5.8, -2, 5.8], closed: true },
  ...BARS.flatMap((n): Shape[] => {
    const y = n - 5;
    return [{ line: [-3, y, -0.3, y] }, { line: [-0.3, y - 0.3, -0.3, y + 0.3, 0.3, y], closed: true }, { line: [0.3, y - 0.3, 0.3, y + 0.3] }, { line: [0.3, y, 3, y] }];
  }),
];

// ---- the RGB LED ----

const lamp = (y: number): Shape[] => [
  { line: [-3, y, -0.6, y] },
  { line: [-0.6, y - 0.55, -0.6, y + 0.55, 0.5, y], closed: true },
  { line: [0.5, y - 0.55, 0.5, y + 0.55] },
  { line: [0.5, y, 1.5, y] },
];

export const lights: readonly PartDef[] = [
  {
    type: 'led-rgb',
    name: 'RGB LED',
    category: 'output',
    about: 'A red, a green and a blue LED in one case. Mix them to make any colour. Each needs a resistor of its own.',
    words: ['light', 'colour', 'color', 'rgb', 'red', 'green', 'blue', 'mix', 'multicolour'],
    prefix: 'LED',
    pins: [
      { id: 'r', name: '1: R (red)', x: -3, y: -2, role: 'passive', about: 'The red light. Always through a resistor.' },
      { id: 'common', name: '2: Common', x: 3, y: 0, role: 'passive', about: 'The longest leg, shared by all three: to ground for a common cathode, to plus for a common anode.' },
      { id: 'g', name: '3: G (green)', x: -3, y: 0, role: 'passive', about: 'The green light. Always through a resistor.' },
      { id: 'b', name: '4: B (blue)', x: -3, y: 2, role: 'passive', about: 'The blue light. Always through a resistor.' },
    ],
    props: [COMMON],
    shows: 'common',
    symbol: [
      { line: [-2, -3.1, 2.2, -3.1, 2.2, 2.9, -2, 2.9], closed: true },
      ...lamp(-2),
      ...lamp(0),
      ...lamp(2),
      { line: [1.5, -2, 1.5, 2] },
      { line: [1.5, 0, 3, 0] },
      { text: 'R', at: [-1.35, -2.5], size: 0.6 },
      { text: 'G', at: [-1.35, -0.5], size: 0.6 },
      { text: 'B', at: [-1.35, 1.5], size: 0.6 },
    ],
    trust: 'model-only',
    sources: [{ for: 'pins, voltages and limits', title: 'China Young Sun LED, YSL-R596CR3G4B5C-C10 datasheet (common cathode)', url: 'https://www.sparkfun.com/datasheets/Components/YSL-R596CR3G4B5C-C10.pdf' }, COLOUR_MODEL],
    body: { shape: 'led-rgb', mounts: 'board', legs: inRow(['r', 'common', 'g', 'b']), size: [5.8, 5.8, 12] },
    facts: [
      ...facts(0, 'electrical', { 'Voltage of red': '2.0 V at 20 mA', 'Voltage of green and blue': '3.2 V at 20 mA' }),
      ...facts(0, 'limits', { 'Current of each colour': '20 mA' }),
      ...facts(0, 'package', { Case: '5 mm round, four legs. The longest is the common one' }),
    ],
    page: 'https://www.sparkfun.com/datasheets/Components/YSL-R596CR3G4B5C-C10.pdf',
  },
  {
    type: 'seven-segment',
    name: '7-segment display',
    category: 'display',
    about: 'Shows one digit with seven bars and a point. Each bar is an LED and needs a resistor of its own.',
    words: ['seven', 'segment', 'digit', 'number', 'display', 'led', '7seg', '5161as', '5161bs', 'counter'],
    prefix: 'DS',
    pins: digitPins,
    props: [COMMON, COLOURS],
    shows: 'common',
    symbol: digitSymbol,
    trust: 'model-only',
    sources: [
      { for: 'pins, size, voltage and limits. Common cathode', title: 'Kingbright SC56-11EWA datasheet', url: 'https://www.kingbrightusa.com/images/catalog/SPEC/SC56-11EWA.pdf' },
      { for: 'the same with a common anode', title: 'Kingbright SA56-11EWA datasheet', url: 'https://www.kingbrightusa.com/images/catalog/SPEC/SA56-11EWA.pdf' },
      COLOUR_MODEL,
    ],
    body: { shape: 'seven-segment', mounts: 'gap', legs: inTwoRows(DIGIT_ORDER, 6), size: [12.7, 19.05, 8] },
    facts: [
      ...facts(0, 'electrical', { 'Voltage of a segment': '1.9 V at 10 mA (red)' }),
      ...facts(0, 'limits', { 'Current of a segment': '30 mA', 'Voltage the wrong way round': '5 V' }),
      ...facts(0, 'package', { 'Height of the digit': '14.2 mm (0.56 inch)', Package: '10 pins in two rows, 15.24 mm apart' }),
    ],
    page: 'https://www.kingbrightusa.com/images/catalog/SPEC/SC56-11EWA.pdf',
  },
  {
    type: 'bargraph',
    name: 'LED bar graph',
    category: 'display',
    about: 'Ten red LED bars in a row, to show a level such as loudness or a battery. Each bar needs a resistor of its own.',
    words: ['bargraph', 'bar', 'level', 'meter', 'leds', 'segments', 'vu'],
    prefix: 'DS',
    pins: graphPins,
    props: [],
    symbol: graphSymbol,
    trust: 'model-only',
    sources: [{ for: 'pins, size, voltage and limits', title: 'Kingbright DC10EWA datasheet', url: 'https://www.kingbrightusa.com/images/catalog/SPEC/DC10EWA.pdf' }, COLOUR_MODEL],
    body: { shape: 'bargraph', mounts: 'gap', legs: inTwoRows(graphPins.map((p) => p.id)), size: [25.4, 10.16, 8] },
    facts: [
      ...facts(0, 'electrical', { 'Voltage of a bar': '1.9 V at 10 mA (red)' }),
      ...facts(0, 'limits', { 'Current of a bar': '30 mA' }),
      ...facts(0, 'package', { Package: '20 pins in two rows, fits over the gap of a breadboard' }),
    ],
    page: 'https://www.kingbrightusa.com/images/catalog/SPEC/DC10EWA.pdf',
  },
];
