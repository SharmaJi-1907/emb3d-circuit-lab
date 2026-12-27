// Where power comes from, besides the battery in basic.ts.
import type { PartDef } from '@anu/contract';
import { inRow } from './body.ts';
import { facts } from './facts.ts';

export const sources: readonly PartDef[] = [
  {
    type: 'generator',
    name: 'Signal generator',
    category: 'power',
    about: 'Gives a voltage that goes up and down in a sine, square or triangle wave. It has 50 Ω inside, like a real one.',
    words: ['ac', 'sine', 'square', 'triangle', 'wave', 'oscillator', 'function', 'frequency', 'pwm', 'clock', 'pulse'],
    prefix: 'G',
    pins: [
      { id: 'out', name: 'OUT', x: 0, y: -2, role: 'output', about: 'The wave comes out here. The red lead.' },
      { id: 'gnd', name: 'GND', x: 0, y: 2, role: 'ground', about: 'The wave is measured from here. Join it to the ground of the circuit.' },
    ],
    props: [
      {
        kind: 'choice',
        key: 'wave',
        label: 'Wave',
        default: 'sine',
        options: [
          { value: 'sine', label: 'Sine' },
          { value: 'square', label: 'Square' },
          { value: 'triangle', label: 'Triangle' },
        ],
        live: true,
      },
      { kind: 'number', key: 'hz', label: 'Frequency', unit: 'Hz', default: 1000, min: 0.01, max: 100_000, live: true },
      { kind: 'number', key: 'volts', label: 'Amplitude (middle to top)', unit: 'V', default: 2.5, min: 0, max: 30, live: true },
      { kind: 'number', key: 'offset', label: 'Offset (the middle)', unit: 'V', default: 0, min: -30, max: 30, live: true },
    ],
    shows: 'hz',
    symbol: [
      { line: [0, -2, 0, -1.2] },
      { circle: [0, 0, 1.2] },
      { arc: [-0.35, 0, 0.35, 180, 360] },
      { arc: [0.35, 0, 0.35, 0, 180] },
      { line: [0, 1.2, 0, 2] },
    ],
    trust: 'checked',
    sources: [{ for: 'behaviour', title: 'The formula of each wave, with 50 Ω in series' }],
    body: { shape: 'generator', mounts: 'beside', legs: inRow(['out', 'gnd']), size: [110, 80, 45] },
  },
  {
    type: 'battery-aa',
    name: 'AA battery (1 to 4 cells)',
    category: 'power',
    about: 'One to four AA cells in a row, of 1.5 V each: 3 V with two, 4.5 V with three, 6 V with four.',
    words: ['aa', 'cell', 'cells', 'battery', 'batteries', '1.5v', '3v', '4.5v', '6v', 'power', 'alkaline', 'penlight'],
    prefix: 'BT',
    pins: [
      { id: 'plus', name: '+', x: 0, y: -2, role: 'power', about: 'The plus end: the side with the small knob. The red lead of the holder.' },
      { id: 'minus', name: '−', x: 0, y: 2, role: 'ground', about: 'The flat end. The black lead of the holder.' },
    ],
    props: [
      {
        kind: 'choice',
        key: 'cells',
        label: 'Cells',
        default: '2',
        options: [
          { value: '1', label: '1 (1.5 V)' },
          { value: '2', label: '2 (3 V)' },
          { value: '3', label: '3 (4.5 V)' },
          { value: '4', label: '4 (6 V)' },
        ],
      },
    ],
    shows: 'cells',
    symbol: [
      { line: [0, -2, 0, -0.8] },
      { line: [-0.9, -0.8, 0.9, -0.8] },
      { line: [-0.45, -0.3, 0.45, -0.3] },
      { line: [-0.9, 0.3, 0.9, 0.3] },
      { line: [-0.45, 0.8, 0.45, 0.8] },
      { line: [0, 0.8, 0, 2] },
      { line: [0.7, -1.45, 1.2, -1.45] },
      { line: [0.95, -1.7, 0.95, -1.2] },
    ],
    trust: 'checked',
    sources: [
      { for: 'the voltage', title: 'Energizer alkaline handbook', url: 'https://data.energizer.com/pdfs/alkaline_appman.pdf' },
      { for: 'behaviour', title: 'An ideal source that gives at most 5 A, which is an estimate. Real cells drop below 1.5 V as they run down' },
    ],
    body: { shape: 'battery-aa', mounts: 'beside', legs: inRow(['plus', 'minus']), size: [58, 31, 15] },
    facts: facts(0, 'electrical', { 'Voltage of a cell': '1.5 V when new' }),
    page: 'https://data.energizer.com/pdfs/alkaline_appman.pdf',
  },
];
