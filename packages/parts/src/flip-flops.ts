// Flip-flops and registers: chips that remember bits.
import type { PartDef } from '@anu/contract';
import type { ChipPin } from './chip-box.ts';
import { clock, logicParts, table, type LogicChip } from './logic-family.ts';

/** The pins of one of the two flip-flops in a chip. `edge` is the change of its clock that counts. */
const half = (n: 1 | 2, edge: 'rising' | 'falling') => {
  const pin = (letters: string, role: ChipPin[3], says: string, about: string, mark?: ChipPin[5]): ChipPin => {
    const name = `${n}${letters}`;
    return mark ? [name.toLowerCase(), name, `${name} (${says})`, role, about, mark] : [name.toLowerCase(), name, `${name} (${says})`, role, about];
  };
  return {
    clr: pin('CLR', 'input', 'low clears it', `Low makes ${n}Q low at once. Join it to VCC when you do not use it.`, 'low'),
    pre: pin('PRE', 'input', 'low sets it', `Low makes ${n}Q high at once. Join it to VCC when you do not use it.`, 'low'),
    clk: pin('CLK', 'input', `clock, ${edge} edge`, `When it goes ${edge === 'rising' ? 'from low to high' : 'from high to low'}, the flip-flop looks at its inputs.`, edge === 'rising' ? 'clock' : 'low-clock'),
    d: pin('D', 'input', 'data', 'The bit to remember at the next clock.'),
    j: pin('J', 'input', 'set at the clock', 'High with K low makes Q high at the next clock. J and K both high turn Q over.'),
    k: pin('K', 'input', 'clear at the clock', 'High with J low makes Q low at the next clock. J and K both high turn Q over.'),
    q: pin('Q', 'output', 'output', 'The bit it remembers.'),
    nq: [`${n}qn`, `${n}/Q`, `${n}/Q (opposite output)`, 'output', `Always the opposite of ${n}Q.`] as ChipPin,
  };
};
const [rise1, rise2, fall1, fall2] = [half(1, 'rising'), half(2, 'rising'), half(1, 'falling'), half(2, 'falling')];

const bit = (n: number, letter: 'D' | 'Q'): ChipPin =>
  letter === 'D' ? [`${n}d`, `${n}D`, `${n}D (data)`, 'input', `Bit ${n} to remember at the next clock.`] : [`${n}q`, `${n}Q`, `${n}Q (output)`, 'output', `Bit ${n} as it was at the last clock.`];
const CLOCK: ChipPin = ['clk', 'CLK', 'CLK (clock, rising edge)', 'input', 'When it goes from low to high, all bits are stored.', 'clock'];

const CHIPS: readonly LogicChip[] = [
  {
    number: '74',
    does: 'two D flip-flops',
    about: 'Each half remembers one bit: at the rising edge of its clock, Q becomes what D is.',
    words: ['flip-flop', 'flipflop', 'latch', 'memory', 'register', 'divider', 'toggle'],
    pins: [rise1.clr, rise1.d, rise1.clk, rise1.pre, rise1.q, rise1.nq, 'GND', rise2.nq, rise2.q, rise2.pre, rise2.clk, rise2.d, rise2.clr, 'VCC'],
    table: table('PRE CLR CLK D', 'Q /Q', 'L H X X | H L', 'H L X X | L H', 'L L X X | H H', 'H H ↑ H | H L', 'H H ↑ L | L H', 'H H L X | Q0 /Q0'),
    hc: { id: 'SCLS094', ...clock(50, 31) },
    ls: { id: 'SDLS119', file: 'sn74ls74a', ...clock(33, 25) },
  },
  {
    number: '76',
    does: 'two JK flip-flops',
    about: 'Each half can set, clear, keep or turn over one bit at the falling edge of its clock. Its supply pins are in the middle: VCC is pin 5 and GND pin 13.',
    words: ['flip-flop', 'flipflop', 'jk', 'toggle', 'counter', 'divider'],
    pins: [fall1.clk, fall1.pre, fall1.clr, fall1.j, 'VCC', fall2.clk, fall2.pre, fall2.clr, fall2.j, fall2.nq, fall2.q, fall2.k, 'GND', fall1.nq, fall1.q, fall1.k],
    table: table(
      'PRE CLR CLK J K',
      'Q /Q',
      'L H X X X | H L',
      'H L X X X | L H',
      'L L X X X | H H',
      'H H ↓ L L | Q0 /Q0',
      'H H ↓ H L | H L',
      'H H ↓ L H | L H',
      'H H ↓ H H | /Q0 Q0',
      'H H H X X | Q0 /Q0',
    ),
    ls: { id: 'SDLS121', file: 'sn5476', ...clock(45, 30) },
  },
  {
    number: '107',
    does: 'two JK flip-flops with clear',
    about: 'Each half can set, clear, keep or turn over one bit at the falling edge of its clock.',
    words: ['flip-flop', 'flipflop', 'jk', 'toggle', 'counter', 'divider', '7473'],
    pins: [fall1.j, fall1.nq, fall1.q, fall1.k, fall2.q, fall2.nq, 'GND', fall2.j, fall2.clk, fall2.clr, fall2.k, fall1.clk, fall1.clr, 'VCC'],
    table: table('CLR CLK J K', 'Q /Q', 'L X X X | L H', 'H ↓ L L | Q0 /Q0', 'H ↓ H L | H L', 'H ↓ L H | L H', 'H ↓ H H | /Q0 Q0', 'H H X X | Q0 /Q0'),
    ls: { id: 'SDLS036', file: 'sn74ls107a', ...clock(45, 30) },
  },
  {
    number: '173',
    does: '4-bit register',
    about: 'Remembers four bits, and can let go of its outputs so that several chips share the same wires.',
    words: ['register', 'memory', 'latch', 'tri-state', 'bus'],
    pins: [
      ['m', 'M', 'M (low turns the outputs on)', 'input', 'The outputs work only while M and N are both low.', 'low'],
      ['n', 'N', 'N (low turns the outputs on)', 'input', 'The outputs work only while M and N are both low.', 'low'],
      bit(1, 'Q'),
      bit(2, 'Q'),
      bit(3, 'Q'),
      bit(4, 'Q'),
      CLOCK,
      'GND',
      ['g1', 'G1', 'G1 (low lets it load)', 'input', 'New bits are stored only while G1 and G2 are both low.', 'low'],
      ['g2', 'G2', 'G2 (low lets it load)', 'input', 'New bits are stored only while G1 and G2 are both low.', 'low'],
      bit(4, 'D'),
      bit(3, 'D'),
      bit(2, 'D'),
      bit(1, 'D'),
      ['clr', 'CLR', 'CLR (high clears it)', 'input', 'High makes all four bits low at once. Join it to ground when you do not use it.'],
      'VCC',
    ],
    table: table('CLR CLK G1 G2 D', 'Q', 'H X X X X | L', 'L L X X X | Q0', 'L ↑ H X X | Q0', 'L ↑ X H X | Q0', 'L ↑ L L L | L', 'L ↑ L L H | H'),
    ls: { id: 'SDLS067', file: 'sn74ls173a', drive: [24, 2.6], ...clock(50, 30) },
  },
  {
    number: '273',
    does: '8-bit register',
    about: 'Remembers eight bits: at the rising edge of the clock, each Q becomes what its D is.',
    words: ['register', 'flip-flop', 'flipflop', 'memory', 'latch', 'octal'],
    pins: [
      ['clr', 'CLR', 'CLR (low clears it)', 'input', 'Low makes all eight bits low at once. Join it to VCC when you do not use it.', 'low'],
      bit(1, 'Q'),
      bit(1, 'D'),
      bit(2, 'D'),
      bit(2, 'Q'),
      bit(3, 'Q'),
      bit(3, 'D'),
      bit(4, 'D'),
      bit(4, 'Q'),
      'GND',
      CLOCK,
      bit(5, 'Q'),
      bit(5, 'D'),
      bit(6, 'D'),
      bit(6, 'Q'),
      bit(7, 'Q'),
      bit(7, 'D'),
      bit(8, 'D'),
      bit(8, 'Q'),
      'VCC',
    ],
    table: table('CLR CLK D', 'Q', 'L X X | L', 'H ↑ H | H', 'H ↑ L | L', 'H L X | Q0'),
    hc: { id: 'SCLS136', ...clock(50, 27) },
    ls: { id: 'SDLS090', ...clock(40, 30) },
  },
];

export const flipFlops: readonly PartDef[] = CHIPS.flatMap(logicParts);
