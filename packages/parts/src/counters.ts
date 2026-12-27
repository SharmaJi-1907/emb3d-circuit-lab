// Counters and shift registers.
import type { PartDef } from '@anu/contract';
import type { ChipPin } from './chip-box.ts';
import { clock, logicParts, type LogicChip } from './logic-family.ts';

/** The inputs and outputs of a 4-bit counter. A is worth 1, D is worth 8. */
const WORTH = { a: 1, b: 2, c: 4, d: 8 } as const;
const start = (id: keyof typeof WORTH): ChipPin => [id, id.toUpperCase(), `${id.toUpperCase()} (start value)`, 'input', `The bit worth ${WORTH[id]} of the number that LOAD takes in.`];
const count = (id: keyof typeof WORTH): ChipPin => [`q${id}`, `Q${id.toUpperCase()}`, `Q${id.toUpperCase()} (output)`, 'output', `The bit worth ${WORTH[id]} of the count.`];
const LOAD = (about: string): ChipPin => ['load', 'LOAD', 'LOAD (low takes in A to D)', 'input', about, 'low'];

/** Bit `letter` of a shift register: A is the first. */
const stage = (letter: string): ChipPin => [`q${letter.toLowerCase()}`, `Q${letter}`, `Q${letter} (output)`, 'output', letter === 'A' ? 'The bit that was shifted in last.' : `Bit ${letter}: it was shifted in ${letter === 'B' ? '1 clock' : `${letter.charCodeAt(0) - 65} clocks`} before the one on QA.`];
const side = (letter: string): ChipPin => [letter.toLowerCase(), letter, `${letter} (input)`, 'input', letter === 'H' ? 'Read when SH/LD is low. It comes out first.' : 'Read when SH/LD is low.'];

const CHIPS: readonly LogicChip[] = [
  {
    number: '161',
    does: '4-bit counter',
    about: 'Counts from 0 to 15, one up at each rising edge of the clock, and shows the number as four bits.',
    words: ['counter', 'binary', 'count', 'divider', 'synchronous', '74163'],
    pins: [
      ['clr', 'CLR', 'CLR (low clears it)', 'input', 'Low makes the count 0 at once. Join it to VCC when you do not use it.', 'low'],
      ['clk', 'CLK', 'CLK (clock, rising edge)', 'input', 'It counts when this goes from low to high.', 'clock'],
      start('a'),
      start('b'),
      start('c'),
      start('d'),
      ['enp', 'ENP', 'ENP (high lets it count)', 'input', 'It counts only while ENP and ENT are both high.'],
      'GND',
      LOAD('Low takes in A to D at the next clock. Join it to VCC when you only count.'),
      ['ent', 'ENT', 'ENT (high lets it count)', 'input', 'Like ENP, and it also switches RCO. Goes to the RCO of the counter before it.'],
      count('d'),
      count('c'),
      count('b'),
      count('a'),
      ['rco', 'RCO', 'RCO (carry)', 'output', 'High while the count is 15: goes to the ENT of the next counter.'],
      'VCC',
    ],
    hc: { id: 'SCLS297', ...clock(40, 31) },
    ls: { id: 'SDLS060', file: 'sn74ls161a', ...clock(32, 25) },
  },
  {
    number: '193',
    does: '4-bit up and down counter',
    about: 'Counts from 0 to 15, up with one clock input and down with the other.',
    words: ['counter', 'binary', 'count', 'up', 'down', '74192'],
    pins: [
      start('b'),
      count('b'),
      count('a'),
      ['down', 'DOWN', 'DOWN (clock, counts down)', 'input', 'One down at each rising edge, while UP is high.', 'clock'],
      ['up', 'UP', 'UP (clock, counts up)', 'input', 'One up at each rising edge, while DOWN is high.', 'clock'],
      count('c'),
      count('d'),
      'GND',
      start('d'),
      start('c'),
      LOAD('Low takes in A to D at once. Join it to VCC when you only count.'),
      ['co', 'CO', 'CO (carry, low pulse)', 'output', 'Goes low when it counts up past 15: goes to the UP of the next counter.', 'low'],
      ['bo', 'BO', 'BO (borrow, low pulse)', 'output', 'Goes low when it counts down past 0: goes to the DOWN of the next counter.', 'low'],
      ['clr', 'CLR', 'CLR (high clears it)', 'input', 'High makes the count 0 at once. Join it to ground when you do not use it.'],
      start('a'),
      'VCC',
    ],
    hc: { id: 'SCLS122', ...clock(55, 21) },
    ls: { id: 'SDLS074', ...clock(32, 25) },
  },
  {
    number: '595',
    does: '8-bit shift register with latch',
    about: 'Turns three wires into eight outputs: bits go in one after another and appear all at once. A board can drive many LEDs with it.',
    words: ['shift register', 'serial', 'parallel', 'latch', 'expander', 'spi', 'leds', 'hc595'],
    pins: [
      stage('B'),
      stage('C'),
      stage('D'),
      stage('E'),
      stage('F'),
      stage('G'),
      stage('H'),
      'GND',
      ["qh'", "QH'", "QH' (to the next chip)", 'output', 'The last bit of the shift register: goes to the SER of a second 74HC595.'],
      ['srclr', 'SRCLR', 'SRCLR (low clears it)', 'input', 'Low empties the shift register. Join it to VCC when you do not use it.', 'low'],
      ['srclk', 'SRCLK', 'SRCLK (shift clock)', 'input', 'At each rising edge the bit on SER goes in, and all others move one on. SPI clock.', 'clock'],
      ['rclk', 'RCLK', 'RCLK (latch clock)', 'input', 'At a rising edge the eight bits appear on the outputs. Often called latch or ST_CP.', 'clock'],
      ['oe', 'OE', 'OE (low turns the outputs on)', 'input', 'High lets go of all outputs. Join it to ground when you do not use it.', 'low'],
      ['ser', 'SER', 'SER (serial data)', 'input', 'The next bit. Often called DS or data. SPI MOSI.'],
      stage('A'),
      'VCC',
    ],
    hc: { id: 'SCLS041', most: [35, 70], ...clock(38, 31) },
  },
  {
    number: '165',
    does: '8-bit input shift register',
    about: 'Reads eight inputs at once and gives them out one after another: a board can read many buttons over three wires.',
    words: ['shift register', 'serial', 'parallel', 'expander', 'inputs', 'buttons', 'spi', 'hc165'],
    pins: [
      ['sh-ld', 'SH/LD', 'SH/LD (low reads A to H)', 'input', 'Low takes in the eight inputs. High lets it shift.', 'low'],
      ['clk', 'CLK', 'CLK (clock, rising edge)', 'input', 'At each rising edge the next bit appears on QH.', 'clock'],
      side('E'),
      side('F'),
      side('G'),
      side('H'),
      ['qhn', '/QH', '/QH (opposite output)', 'output', 'Always the opposite of QH.'],
      'GND',
      ['qh', 'QH', 'QH (serial output)', 'output', 'The bits come out here: first H, then G, up to A.'],
      ['ser', 'SER', 'SER (serial input)', 'input', 'From the QH of another 74HC165. Join it to ground when there is none.'],
      side('A'),
      side('B'),
      side('C'),
      side('D'),
      ['inh', 'INH', 'INH (high stops the clock)', 'input', 'High makes it ignore CLK. Change it to high only while CLK is high. Join it to ground when you do not use it.'],
      'VCC',
    ],
    hc: { id: 'SCLS116', ...clock(50, 31) },
  },
];

export const counters: readonly PartDef[] = CHIPS.flatMap(logicParts);
