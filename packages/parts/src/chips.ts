// Timers, amplifiers and voltage regulators. Logic chips are in gates.ts and logic.ts.
import type { Fact, PartDef, PinDef } from '@anu/contract';
import { dip, to220 } from './body.ts';
import { chipBox, type ChipPin } from './chip-box.ts';
import { facts } from './facts.ts';

const TEXT = 0.7;
const DIP8 = { Package: 'DIP-8 (300 mil), fits over the gap of a breadboard' };

const TIMER_PINS: readonly ChipPin[] = [
  ['gnd', 'GND', 'GND', 'ground', '0 V. All other voltages are measured from here.'],
  ['trig', 'TRIG', 'TRIG (trigger)', 'input', 'Below 1/3 of VCC it makes the output high.'],
  ['out', 'OUT', 'OUT (output)', 'output', 'The pulses come out here. It can drive an LED with a resistor.'],
  ['reset', 'RESET', 'RESET (low stops it)', 'input', 'Low holds the output low. Join it to VCC when you do not use it.', 'low'],
  ['ctrl', 'CTRL', 'CTRL (control)', 'input', 'Moves the two switching points. Usually left with 10 nF to ground.'],
  ['thr', 'THR', 'THR (threshold)', 'input', 'Above 2/3 of VCC it makes the output low again.'],
  ['dis', 'DIS', 'DIS (discharge)', 'output', 'Pulls to ground while the output is low, to empty the capacitor.'],
  ['vcc', 'VCC', 'VCC (4.5 to 16 V)', 'power', 'The supply. Put 100 nF close to it.'],
];

/** The pins nearly every double amplifier and comparator has. */
const doubleAmp = (ground: string, supply: string, out = 'The output of the first amplifier.'): readonly ChipPin[] => [
  ['out1', 'OUT1', 'OUT1 (output 1)', 'output', out],
  ['in1-', 'IN1−', 'IN1− (inverting input 1)', 'input', 'When it is higher than IN1+, output 1 goes low.'],
  ['in1+', 'IN1+', 'IN1+ (input 1)', 'input', 'When it is higher than IN1−, output 1 goes high.'],
  ['v-', 'V−', ground, 'ground', 'Ground, or the minus supply when there are two supplies.'],
  ['in2+', 'IN2+', 'IN2+ (input 2)', 'input', 'When it is higher than IN2−, output 2 goes high.'],
  ['in2-', 'IN2−', 'IN2− (inverting input 2)', 'input', 'When it is higher than IN2+, output 2 goes low.'],
  ['out2', 'OUT2', 'OUT2 (output 2)', 'output', out.replace('first', 'second')],
  ['v+', 'V+', supply, 'power', 'The plus supply. Put 100 nF close to it.'],
];
const SINGLE_AMP: readonly ChipPin[] = [
  ['null1', 'NULL', 'NULL (offset null)', 'passive', 'For setting the output to exactly 0 V. Leave it open when you do not need that.'],
  ['in-', 'IN−', 'IN− (inverting input)', 'input', 'When it is higher than IN+, the output goes low.'],
  ['in+', 'IN+', 'IN+ (input)', 'input', 'When it is higher than IN−, the output goes high.'],
  ['v-', 'V−', 'V− (minus supply)', 'ground', 'The minus supply, or ground when there is only one supply.'],
  ['null2', 'NULL', 'NULL (offset null)', 'passive', 'The other pin for setting the output to exactly 0 V.'],
  ['out', 'OUT', 'OUT (output)', 'output', 'The output. It stays 1 to 2 V away from both supplies.'],
  ['v+', 'V+', 'V+ (plus supply)', 'power', 'The plus supply.'],
  ['nc', 'NC', 'NC (not connected)', 'none', 'Joined to nothing inside.'],
];

interface Amp {
  readonly type: string;
  readonly name: string;
  readonly about: string;
  readonly words: readonly string[];
  readonly pins: readonly ChipPin[];
  readonly from: string;
  readonly title: string;
  readonly url: string;
  readonly facts: readonly Fact[];
}
const amp = ({ type, name, about, words, pins, from, title, url, facts }: Amp): PartDef => ({
  type,
  name,
  category: 'chip',
  about,
  words: ['amplifier', 'chip', 'ic', ...words],
  prefix: 'U',
  ...chipBox(pins, type.toUpperCase(), 3),
  props: [],
  trust: 'checked',
  sources: [{ for: from, title, url }],
  body: dip(pins.map(([id]) => id), type.toUpperCase()),
  facts,
  page: url,
});

interface RegulatorPin extends Omit<PinDef, 'x' | 'y'> {
  readonly short: string;
}
/** Drawn with the way of the current from left to right, whatever the order of its legs. */
function regulator(label: string, [input, ground, output]: readonly [RegulatorPin, RegulatorPin, RegulatorPin]): Pick<PartDef, 'pins' | 'symbol'> {
  const at = ({ short: _, ...pin }: RegulatorPin, x: number, y: number): PinDef => ({ ...pin, x, y });
  return {
    pins: [at(input, -3, 0), at(ground, 0, 2), at(output, 3, 0)],
    symbol: [
      { line: [-3, 0, -2, 0] },
      { line: [-2, -1.4, 2, -1.4, 2, 1.2, -2, 1.2], closed: true },
      { line: [2, 0, 3, 0] },
      { line: [0, 1.2, 0, 2] },
      { text: label, at: [0, -0.9], size: TEXT },
      { text: input.short, at: [-1.45, 0], size: TEXT },
      { text: output.short, at: [1.25, 0], size: TEXT },
      { text: ground.short, at: [0, 0.75], size: TEXT },
    ],
  };
}

const LM555 = 'https://www.ti.com/lit/ds/symlink/lm555.pdf';
const L78 = 'https://www.st.com/resource/en/datasheet/l78.pdf';
const LD1117 = 'https://www.st.com/resource/en/datasheet/ld1117.pdf';

export const chips: readonly PartDef[] = [
  {
    type: '555',
    name: '555 timer',
    category: 'chip',
    about: 'Makes pulses, blinks and tones. Two resistors and a capacitor set how fast.',
    words: ['ne555', 'lm555', 'timer', 'astable', 'monostable', 'oscillator', 'blink', 'chip', 'ic'],
    prefix: 'U',
    ...chipBox(TIMER_PINS, '555', 3),
    props: [],
    trust: 'checked',
    sources: [{ for: 'pins, thresholds at 1/3 and 2/3 of VCC, discharge pin voltage', title: 'Texas Instruments LM555 datasheet (SNAS548)', url: LM555 }],
    body: dip(TIMER_PINS.map(([id]) => id), 'NE555P'),
    facts: [
      ...facts(0, 'electrical', { 'Supply voltage': '4.5 to 16 V', 'Current for itself': '3 mA at 5 V, 10 mA at 15 V (typical)', 'Switching points': '1/3 and 2/3 of the supply' }),
      ...facts(0, 'limits', { 'Supply voltage': '18 V' }),
      ...facts(0, 'timing', { 'Time the output takes to go high': '100 ns' }),
      ...facts(0, 'package', DIP8),
    ],
    page: LM555,
  },
  amp({
    type: 'lm358',
    name: 'LM358 double op-amp',
    about: 'Two amplifiers that work from one supply. Two resistors set the gain.',
    words: ['op-amp', 'opamp', 'operational', 'comparator', 'gain', 'lm324'],
    pins: doubleAmp('V− (ground)', 'V+ (3 to 32 V)'),
    from: 'pins, 0.3 V/µs, output limits. Its bandwidth is simulated as 1 MHz; the datasheet has 0.7 to 1.2 MHz',
    title: 'Texas Instruments LM358 datasheet',
    url: 'https://www.ti.com/lit/ds/symlink/lm358.pdf',
    facts: [
      ...facts(0, 'electrical', { 'Supply voltage': '3 to 30 V', 'How high the output goes': '1.5 V below the supply (at 5 V)', 'How low the output goes': 'about 5 mV above ground', 'Current from the output': '30 mA (typical)' }),
      ...facts(0, 'limits', { 'Supply voltage': '32 V', 'Voltage at an input': '−0.3 to 32 V' }),
      ...facts(0, 'timing', { Bandwidth: '0.7 MHz', 'Fastest change of the output': '0.3 V/µs' }),
      ...facts(0, 'package', DIP8),
    ],
  }),
  amp({
    type: 'mcp6002',
    name: 'MCP6002 rail-to-rail op-amp',
    about: 'Two amplifiers for 3.3 V and 5 V circuits. Their outputs go all the way from ground to the supply.',
    words: ['op-amp', 'opamp', 'operational', 'gain', 'rail', '3v3'],
    pins: doubleAmp('VSS (ground)', 'VDD (1.8 to 6 V)'),
    from: 'pins, supply, bandwidth, speed and output limits',
    title: 'Microchip MCP6001/1R/1U/2/4 datasheet (DS20001733L)',
    url: 'https://ww1.microchip.com/downloads/en/DeviceDoc/MCP6001-1R-1U-2-4-1-MHz-Low-Power-Op-Amp-DS20001733L.pdf',
    facts: [
      ...facts(0, 'electrical', { 'Supply voltage': '1.8 to 6 V', 'How near the output gets to its supplies': '25 mV', 'Most current from the output': '23 mA at 5.5 V, 6 mA at 1.8 V', 'Current for each amplifier': '100 µA' }),
      ...facts(0, 'limits', { 'Supply voltage': '7 V' }),
      ...facts(0, 'timing', { Bandwidth: '1 MHz', 'Fastest change of the output': '0.6 V/µs' }),
      ...facts(0, 'package', DIP8),
    ],
  }),
  amp({
    type: 'tl072',
    name: 'TL072 low-noise op-amp',
    about: 'Two fast amplifiers for sound. They take almost no current at their inputs, and work best with a plus and a minus supply.',
    words: ['op-amp', 'opamp', 'operational', 'audio', 'jfet', 'gain', 'tl082'],
    pins: doubleAmp('V− (minus supply)', 'V+ (plus supply)'),
    from: 'pins, supply, input range and speed. Simulated with 3 MHz and 13 V/µs, a little slower than the newest ones',
    title: 'Texas Instruments TL072 datasheet (SLOS080W, sections 5.1 and 5.3, for the DIP-8 package)',
    url: 'https://www.ti.com/lit/ds/symlink/tl072.pdf',
    facts: [
      ...facts(0, 'electrical', { 'Supply voltage': '4.5 to 40 V between V+ and V−', 'Lowest input voltage': '4 V above V−', 'Current into an input': '65 pA (typical)' }),
      ...facts(0, 'limits', { 'Supply voltage': '42 V between V+ and V−' }),
      ...facts(0, 'timing', { 'Fastest change of the output': '20 V/µs (typical)' }),
      ...facts(0, 'package', DIP8),
    ],
  }),
  amp({
    type: 'lm741',
    name: 'LM741 op-amp',
    about: 'The classic single amplifier from the textbooks. It needs at least 10 V, best as a plus and a minus supply.',
    words: ['op-amp', 'opamp', 'operational', 'ua741', '741', 'gain'],
    pins: SINGLE_AMP,
    from: 'pins, supply, bandwidth, speed and output limits',
    title: 'Texas Instruments LM741 datasheet (SNOSC25)',
    url: 'https://www.ti.com/lit/ds/symlink/lm741.pdf',
    facts: [
      ...facts(0, 'electrical', { 'Supply voltage': '±10 to ±18 V (LM741C)', 'Most current from the output': '25 mA (typical)' }),
      ...facts(0, 'limits', { 'Supply voltage': '±18 V (LM741C)', 'Voltage at an input': '±15 V', Heat: '500 mW' }),
      ...facts(0, 'timing', { Bandwidth: '1.5 MHz', 'Fastest change of the output': '0.5 V/µs' }),
      ...facts(0, 'package', DIP8),
    ],
  }),
  amp({
    type: 'lm393',
    name: 'LM393 double comparator',
    about: 'Compares two voltages. Its outputs only pull low, so each needs a resistor of about 10 kΩ up to plus.',
    words: ['comparator', 'compare', 'open collector', 'threshold', 'lm339', 'sensor'],
    pins: doubleAmp('GND (ground)', 'VCC (2 to 30 V)', 'The output of the first comparator. It pulls low or lets go: add a resistor up to plus.'),
    from: 'pins, supply, input range, speed and output limits',
    title: 'Texas Instruments LM393 datasheet (SLCS005)',
    url: 'https://www.ti.com/lit/ds/symlink/lm393.pdf',
    facts: [
      ...facts(0, 'electrical', { 'Supply voltage': '2 to 30 V', 'Current an output can pull down': 'at least 6 mA', 'Voltage of a low output': '0.15 V at 4 mA (typical)', 'Highest useful input voltage': '1.5 V below the supply' }),
      ...facts(0, 'limits', { 'Supply voltage': '36 V', 'Current into an output': '20 mA' }),
      ...facts(0, 'timing', { 'Time to answer': '1.3 µs' }),
      ...facts(0, 'package', DIP8),
    ],
  }),
  {
    type: '7805',
    name: '7805 regulator (5 V)',
    category: 'chip',
    about: 'Turns 7 V or more into a steady 5 V, up to 1.5 A. The rest becomes heat.',
    words: ['regulator', 'l7805', 'lm7805', 'voltage', 'linear', '5v', 'power'],
    prefix: 'U',
    ...regulator('7805', [
      { id: 'in', short: 'IN', name: 'IN (7 V or more)', role: 'power', about: 'The higher voltage goes in here. Put 330 nF from it to ground.' },
      { id: 'gnd', short: 'GND', name: 'GND', role: 'ground', about: '0 V for both sides. The metal back is joined to it.' },
      { id: 'out', short: 'OUT', name: 'OUT (5 V)', role: 'output', about: 'The steady 5 V. Put 100 nF from it to ground.' },
    ]),
    props: [],
    trust: 'checked',
    sources: [{ for: 'pins, 2 V dropout, 50 °C/W without a heatsink', title: 'STMicroelectronics L78 datasheet', url: L78 }],
    body: to220(['in', 'gnd', 'out'], 'L7805CV'),
    facts: [
      ...facts(0, 'electrical', { 'Voltage at the output': '5 V', 'Current at the output': 'up to 1.5 A, with a heatsink', 'Voltage it needs on top': '2 V at 1 A', 'Current for itself': '4.3 mA' }),
      ...facts(0, 'limits', { 'Voltage at the input': '35 V', 'Heat without a heatsink': '50 °C hotter for each watt' }),
      ...facts(0, 'package', { Package: 'TO-220' }),
    ],
    page: L78,
  },
  {
    type: 'ld1117v33',
    name: 'LD1117V33 regulator (3.3 V)',
    category: 'chip',
    about: 'Turns 5 V into a steady 3.3 V, up to 800 mA, for sensors and wireless modules.',
    words: ['regulator', 'ld1117', 'ams1117', '3v3', 'voltage', 'linear', 'ldo', 'power'],
    prefix: 'U',
    ...regulator('LD1117', [
      { id: 'in', short: 'IN', name: 'IN (4.5 V or more)', role: 'power', about: 'The higher voltage goes in here: the right leg. Put 100 nF from it to ground.' },
      { id: 'gnd', short: 'GND', name: 'GND', role: 'ground', about: '0 V for both sides: the left leg. Not the same place as on a 7805.' },
      { id: 'out', short: 'OUT', name: 'OUT (3.3 V)', role: 'output', about: 'The steady 3.3 V: the middle leg and the metal back. Put 10 µF from it to ground.' },
    ]),
    props: [],
    trust: 'checked',
    sources: [{ for: 'pins, 3.3 V, 800 mA, dropout, 50 °C/W without a heatsink', title: 'STMicroelectronics LD1117 datasheet (DocID2572)', url: LD1117 }],
    body: to220(['gnd', 'out', 'in'], 'LD1117V33'),
    facts: [
      ...facts(0, 'electrical', { 'Voltage at the output': '3.3 V', 'Current at the output': '800 mA', 'Voltage it needs on top': '1.05 V at 500 mA (typical)' }),
      ...facts(0, 'limits', { 'Voltage at the input': '15 V', 'Heat without a heatsink': '50 °C hotter for each watt' }),
      ...facts(0, 'package', { Package: 'TO-220' }),
    ],
    page: LD1117,
  },
];
