// Gates and buffers: chips whose outputs follow from their inputs at once.
import type { PartDef } from '@anu/contract';
import type { ChipPin } from './chip-box.ts';
import { logicParts, table, type LogicChip } from './logic-family.ts';

/** The pins of a chip of gates, from names such as `1A` (an input) and `1Y` (an output). */
const gatePins = (names: string): LogicChip['pins'] =>
  names.split(' ').map((name): ChipPin | 'GND' | 'VCC' => {
    if (name === 'GND' || name === 'VCC') return name;
    const [gate, letter] = [name[0], name.slice(1)];
    if (letter === 'Y') return [name.toLowerCase(), name, `${name} (output)`, 'output', `The output of gate ${gate}.`];
    if (letter === 'OE') return [name.toLowerCase(), name, `${name} (low turns it on)`, 'input', `Low lets buffer ${gate} work. High lets go of its output.`, 'low'];
    return [name.toLowerCase(), name, `${name} (input)`, 'input', `Input ${letter} of gate ${gate}. Join it to ground when you do not use the gate.`];
  });

const TWO_IN = gatePins('1A 1B 1Y 2A 2B 2Y GND 3Y 3A 3B 4Y 4A 4B VCC');
const NOR_TWO_IN = gatePins('1Y 1A 1B 2Y 2A 2B GND 3A 3B 3Y 4A 4B 4Y VCC');
const THREE_IN = gatePins('1A 1B 2A 2B 2C 2Y GND 3Y 3A 3B 3C 1Y 1C VCC');
const ONE_IN = gatePins('1A 1Y 2A 2Y 3A 3Y GND 4Y 4A 5Y 5A 6Y 6A VCC');
const BUFFERS = gatePins('1OE 1A 1Y 2OE 2A 2Y GND 3Y 3A 3OE 4Y 4A 4OE VCC');

const delay = (typical: number, most: number): { timing: Readonly<Record<string, string>> } => ({ timing: { Delay: `${typical} ns, ${most} ns at most (with a 4.5 V supply, 25 °C)` } });

const CHIPS: readonly LogicChip[] = [
  {
    number: '00',
    does: 'four NAND gates',
    about: 'Each output (Y) is low only when both its inputs (A and B) are high.',
    words: ['gate', 'nand'],
    pins: TWO_IN,
    half: 2,
    gate: 'nand',
    table: table('A B', 'Y', 'H H | L', 'L X | H', 'X L | H'),
    hc: { id: 'SCLS181', ...delay(9, 18) },
    ls: { id: 'SDLS025' },
  },
  {
    number: '02',
    does: 'four NOR gates',
    about: 'Each output (Y) is high only when both its inputs (A and B) are low.',
    words: ['gate', 'nor'],
    pins: NOR_TWO_IN,
    half: 2,
    gate: 'nor',
    table: table('A B', 'Y', 'H X | L', 'X H | L', 'L L | H'),
    hc: { id: 'SCLS076', ...delay(9, 18) },
    ls: { id: 'SDLS027' },
  },
  {
    number: '04',
    does: 'six inverters',
    about: 'Each output (Y) is the opposite of its input (A).',
    words: ['gate', 'not', 'inverter'],
    pins: ONE_IN,
    half: 2,
    gate: 'not',
    table: table('A', 'Y', 'H | L', 'L | H'),
    hc: { id: 'SCLS078', ...delay(9, 19) },
    ls: { id: 'SDLS029' },
  },
  {
    number: '08',
    does: 'four AND gates',
    about: 'Each output (Y) is high only when both its inputs (A and B) are high.',
    words: ['gate', 'and'],
    pins: TWO_IN,
    half: 2,
    gate: 'and',
    table: table('A B', 'Y', 'H H | H', 'L X | L', 'X L | L'),
    hc: { id: 'SCLS081', ...delay(10, 20) },
    ls: { id: 'SDLS033' },
  },
  {
    number: '10',
    does: 'three NAND gates with 3 inputs',
    about: 'Each output (Y) is low only when all three of its inputs (A, B and C) are high.',
    words: ['gate', 'nand', 'triple'],
    pins: THREE_IN,
    half: 2,
    gate: 'nand',
    table: table('A B C', 'Y', 'H H H | L', 'L X X | H', 'X L X | H', 'X X L | H'),
    hc: { id: 'SCLS083', ...delay(10, 19) },
    ls: { id: 'SDLS035' },
  },
  {
    number: '11',
    does: 'three AND gates with 3 inputs',
    about: 'Each output (Y) is high only when all three of its inputs (A, B and C) are high.',
    words: ['gate', 'and', 'triple'],
    pins: THREE_IN,
    half: 2,
    gate: 'and',
    table: table('A B C', 'Y', 'H H H | H', 'L X X | L', 'X L X | L', 'X X L | L'),
    hc: { id: 'SCLS084', ...delay(10, 20) },
    ls: { id: 'SDLS131' },
  },
  {
    number: '14',
    does: 'six Schmitt-trigger inverters',
    about: 'Each output (Y) is the opposite of its input (A). It switches cleanly also when the input changes slowly, so it is good for buttons and simple oscillators.',
    words: ['gate', 'not', 'inverter', 'schmitt', 'trigger', 'debounce', 'hysteresis'],
    pins: ONE_IN,
    half: 2,
    gate: 'schmitt',
    table: table('A', 'Y', 'H | L', 'L | H'),
    hc: {
      id: 'SCLS085',
      ...delay(12, 25),
      levels: { 'An input is high from': '3.13 V (with a 4.5 V supply)', 'An input is low up to': '0.9 V (with a 4.5 V supply)', 'On the way up it switches at': '1.55 to 3.13 V (4.5 V supply)', 'On the way down it switches at': '0.9 to 2.45 V (4.5 V supply)' },
    },
    ls: { id: 'SDLS049', levels: { 'An input is high from': '1.9 V', 'An input is low up to': '0.5 V', 'On the way up it switches at': '1.4 to 1.9 V', 'On the way down it switches at': '0.5 to 1 V' } },
  },
  {
    number: '27',
    does: 'three NOR gates with 3 inputs',
    about: 'Each output (Y) is high only when all three of its inputs (A, B and C) are low.',
    words: ['gate', 'nor', 'triple'],
    pins: THREE_IN,
    half: 2,
    gate: 'nor',
    table: table('A B C', 'Y', 'H X X | L', 'X H X | L', 'X X H | L', 'L L L | H'),
    hc: { id: 'SCLS088', ...delay(10, 18) },
    ls: { id: 'SDLS089' },
  },
  {
    number: '32',
    does: 'four OR gates',
    about: 'Each output (Y) is high when one or both of its inputs (A and B) are high.',
    words: ['gate', 'or'],
    pins: TWO_IN,
    half: 2,
    gate: 'or',
    table: table('A B', 'Y', 'H X | H', 'X H | H', 'L L | L'),
    hc: { id: 'SCLS200', ...delay(10, 20) },
    ls: { id: 'SDLS100' },
  },
  {
    number: '86',
    does: 'four XOR gates',
    about: 'Each output (Y) is high when its two inputs (A and B) are different.',
    words: ['gate', 'xor', 'exclusive'],
    pins: TWO_IN,
    half: 2,
    gate: 'xor',
    table: table('A B', 'Y', 'L L | L', 'L H | H', 'H L | H', 'H H | L'),
    hc: { id: 'SCLS100', ...delay(12, 20) },
    ls: { id: 'SDLS124', file: 'sn74ls86a' },
  },
  {
    number: '125',
    does: 'four switchable buffers',
    about: 'Each output (Y) follows its input (A) while its enable (OE) is low, and lets go of the wire while it is high.',
    words: ['buffer', 'tri-state', 'three-state', 'driver', 'bus', 'level'],
    pins: BUFFERS,
    half: 2,
    gate: 'buffer',
    table: table('OE A', 'Y', 'L H | H', 'L L | L', 'H X | Z'),
    hc: { id: 'SCLS104', most: [35, 70] },
    ls: { id: 'SDLS044', file: 'sn74ls125a', drive: [24, 2.6] },
  },
];

export const gates: readonly PartDef[] = CHIPS.flatMap(logicParts);
