// Chips, drawn as the real package from above: pin 1 at the top left, then down, and up again on the right.
import type { PartDef, PinDef, Shape } from '@anu/contract';

type Pin = readonly [id: string, short: string, name: string];
const TEXT = 0.7;

function box(pins: readonly Pin[], label: string, half: number): Pick<PartDef, 'pins' | 'symbol'> {
  const rows = pins.length / 2;
  // On whole squares, with the middle of the box as near (0, 0) as can be.
  const top = -Math.floor((rows - 1) / 2);
  const placed = pins.map(([id, , name], i): PinDef => {
    const left = i < rows;
    return { id, name: `${i + 1}: ${name}`, x: left ? -half - 1 : half + 1, y: top + (left ? i : pins.length - 1 - i) };
  });
  const [up, down] = [top - 1.4, top + rows - 0.3];
  const symbol: Shape[] = [
    { line: [-half, up, half, up, half, down, -half, down], closed: true },
    { arc: [0, up, 0.3, 0, 180] },
    { text: label, at: [0, up + 0.7], size: TEXT },
  ];
  placed.forEach(({ x, y }, i) => {
    const side = Math.sign(x);
    const short = pins[i]![1];
    symbol.push({ line: [x, y, side * half, y] });
    symbol.push({ text: short, at: [side * (half - 0.2 - 0.3 * TEXT * short.length), y], size: TEXT });
  });
  return { pins: placed, symbol };
}

const GATE_PINS: readonly Pin[] = [
  ['1a', '1A', '1A (input)'],
  ['1b', '1B', '1B (input)'],
  ['1y', '1Y', '1Y (output)'],
  ['2a', '2A', '2A (input)'],
  ['2b', '2B', '2B (input)'],
  ['2y', '2Y', '2Y (output)'],
  ['gnd', 'GND', 'GND'],
  ['3y', '3Y', '3Y (output)'],
  ['3a', '3A', '3A (input)'],
  ['3b', '3B', '3B (input)'],
  ['4y', '4Y', '4Y (output)'],
  ['4a', '4A', '4A (input)'],
  ['4b', '4B', '4B (input)'],
  ['vcc', 'VCC', 'VCC (2 to 6 V)'],
];
const INVERTER_PINS: readonly Pin[] = [
  ['1a', '1A', '1A (input)'],
  ['1y', '1Y', '1Y (output)'],
  ['2a', '2A', '2A (input)'],
  ['2y', '2Y', '2Y (output)'],
  ['3a', '3A', '3A (input)'],
  ['3y', '3Y', '3Y (output)'],
  ['gnd', 'GND', 'GND'],
  ['4y', '4Y', '4Y (output)'],
  ['4a', '4A', '4A (input)'],
  ['5y', '5Y', '5Y (output)'],
  ['5a', '5A', '5A (input)'],
  ['6y', '6Y', '6Y (output)'],
  ['6a', '6A', '6A (input)'],
  ['vcc', 'VCC', 'VCC (2 to 6 V)'],
];

const gates = (type: string, name: string, about: string, words: readonly string[], sheet: string, pins = GATE_PINS): PartDef => ({
  type,
  name,
  category: 'chip',
  about,
  words: ['logic', 'gate', 'chip', 'ic', 'digital', '74ls', ...words],
  prefix: 'U',
  ...box(pins, type.toUpperCase(), 2),
  props: [],
  trust: 'checked',
  sources: [{ for: 'pins, logic table, supply and output limits', title: `Texas Instruments SN${type.toUpperCase()} datasheet (${sheet})`, url: `https://www.ti.com/lit/ds/symlink/sn${type}.pdf` }],
});

export const chips: readonly PartDef[] = [
  {
    type: '555',
    name: '555 timer',
    category: 'chip',
    about: 'Makes pulses, blinks and tones. Two resistors and a capacitor set how fast.',
    words: ['ne555', 'lm555', 'timer', 'astable', 'monostable', 'oscillator', 'blink', 'chip', 'ic'],
    prefix: 'U',
    ...box(
      [
        ['gnd', 'GND', 'GND'],
        ['trig', 'TRIG', 'TRIG (trigger)'],
        ['out', 'OUT', 'OUT (output)'],
        ['reset', 'RESET', 'RESET (low stops it)'],
        ['ctrl', 'CTRL', 'CTRL (control)'],
        ['thr', 'THR', 'THR (threshold)'],
        ['dis', 'DIS', 'DIS (discharge)'],
        ['vcc', 'VCC', 'VCC (4.5 to 16 V)'],
      ],
      '555',
      3,
    ),
    props: [],
    trust: 'checked',
    sources: [{ for: 'pins, thresholds at 1/3 and 2/3 of VCC, discharge pin voltage', title: 'Texas Instruments LM555 datasheet (SNAS548)', url: 'https://www.ti.com/lit/ds/symlink/lm555.pdf' }],
  },
  {
    type: 'lm358',
    name: 'LM358 double op-amp',
    category: 'chip',
    about: 'Two amplifiers that work from one supply. Two resistors set the gain.',
    words: ['op-amp', 'opamp', 'operational', 'amplifier', 'comparator', 'gain', 'chip', 'ic', 'lm324'],
    prefix: 'U',
    ...box(
      [
        ['out1', 'OUT1', 'OUT1 (output 1)'],
        ['in1-', 'IN1−', 'IN1− (inverting input 1)'],
        ['in1+', 'IN1+', 'IN1+ (input 1)'],
        ['v-', 'V−', 'V− (ground)'],
        ['in2+', 'IN2+', 'IN2+ (input 2)'],
        ['in2-', 'IN2−', 'IN2− (inverting input 2)'],
        ['out2', 'OUT2', 'OUT2 (output 2)'],
        ['v+', 'V+', 'V+ (3 to 32 V)'],
      ],
      'LM358',
      3,
    ),
    props: [],
    trust: 'checked',
    sources: [{ for: 'pins, 0.3 V/µs, output limits. Its bandwidth is simulated as 1 MHz; the datasheet has 0.7 to 1.2 MHz', title: 'Texas Instruments LM358 datasheet', url: 'https://www.ti.com/lit/ds/symlink/lm358.pdf' }],
  },
  {
    type: '7805',
    name: '7805 regulator (5 V)',
    category: 'chip',
    about: 'Turns 7 V or more into a steady 5 V, up to 1.5 A. The rest becomes heat.',
    words: ['regulator', 'l7805', 'lm7805', 'voltage', 'linear', '5v', 'power'],
    prefix: 'U',
    pins: [
      { id: 'in', name: 'IN (7 V or more)', x: -3, y: 0 },
      { id: 'gnd', name: 'GND', x: 0, y: 2 },
      { id: 'out', name: 'OUT (5 V)', x: 3, y: 0 },
    ],
    symbol: [
      { line: [-3, 0, -2, 0] },
      { line: [-2, -1.4, 2, -1.4, 2, 1.2, -2, 1.2], closed: true },
      { line: [2, 0, 3, 0] },
      { line: [0, 1.2, 0, 2] },
      { text: '7805', at: [0, -0.9], size: TEXT },
      { text: 'IN', at: [-1.45, 0], size: TEXT },
      { text: 'OUT', at: [1.25, 0], size: TEXT },
      { text: 'GND', at: [0, 0.75], size: TEXT },
    ],
    props: [],
    trust: 'checked',
    sources: [{ for: 'pins, 2 V dropout, 50 °C/W without a heatsink', title: 'STMicroelectronics L78 datasheet', url: 'https://www.st.com/resource/en/datasheet/l78.pdf' }],
  },
  gates('74hc00', '74HC00 four NAND gates', 'Each output (Y) is low only when both its inputs (A and B) are high.', ['nand'], 'SCLS181'),
  gates('74hc04', '74HC04 six inverters', 'Each output (Y) is the opposite of its input (A).', ['not', 'inverter'], 'SCLS078', INVERTER_PINS),
  gates('74hc08', '74HC08 four AND gates', 'Each output (Y) is high only when both its inputs (A and B) are high.', ['and'], 'SCLS081'),
  gates('74hc32', '74HC32 four OR gates', 'Each output (Y) is high when one or both of its inputs (A and B) are high.', ['or'], 'SCLS200'),
  gates('74hc86', '74HC86 four XOR gates', 'Each output (Y) is high when its two inputs (A and B) are different.', ['xor', 'exclusive'], 'SCLS100'),
];
