// Where power comes from, besides the battery in basic.ts.
import type { PartDef } from '@anu/contract';

export const sources: readonly PartDef[] = [
  {
    type: 'generator',
    name: 'Signal generator',
    category: 'power',
    about: 'Gives a voltage that goes up and down in a sine, square or triangle wave. It has 50 Ω inside, like a real one.',
    words: ['ac', 'sine', 'square', 'triangle', 'wave', 'oscillator', 'function', 'frequency', 'pwm', 'clock', 'pulse'],
    prefix: 'G',
    pins: [
      { id: 'out', name: 'OUT', x: 0, y: -2 },
      { id: 'gnd', name: 'GND', x: 0, y: 2 },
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
  },
];
