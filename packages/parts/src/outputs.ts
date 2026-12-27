// Things that move or make a sound, and meters. The LED is in basic.ts.
import type { PartDef, Shape } from '@anu/contract';

const pins: PartDef['pins'] = [
  { id: 'plus', name: '+', x: -2, y: 0 },
  { id: 'minus', name: '−', x: 2, y: 0 },
];
const plusSign: readonly Shape[] = [{ line: [-1.7, -0.6, -1.3, -0.6] }, { line: [-1.5, -0.8, -1.5, -0.4] }];
const round = (letter: string): Shape[] => [
  { line: [-2, 0, -1.1, 0] },
  { circle: [0, 0, 1.1] },
  { text: letter, at: [0, 0], size: 1.1 },
  { line: [1.1, 0, 2, 0] },
  ...plusSign,
];

export const outputs: readonly PartDef[] = [
  {
    type: 'motor-dc',
    name: 'DC motor',
    category: 'output',
    about: 'A small toy motor for 3 to 9 V. It takes most current when it starts or is held still.',
    words: ['motor', 'fan', 'wheel', 'spin', 'dc', '130'],
    prefix: 'M',
    pins,
    props: [{ kind: 'number', key: 'load', label: 'Hold the shaft', unit: '%', default: 0, min: 0, max: 100, live: true }],
    symbol: round('M'),
    trust: 'model-only',
    sources: [{ for: 'behaviour: 9 Ω winding, about 70 mA running and 550 mA held still at 5 V', title: 'A typical 130-size motor, from the simulator engine (Bredbord). The coil in it is not simulated' }],
  },
  {
    type: 'buzzer',
    name: 'Active buzzer',
    category: 'output',
    about: 'Beeps by itself when it gets 3 to 5 V. Its + pin goes to the plus side.',
    words: ['beeper', 'sound', 'alarm', 'piezo', 'tone', 'noise'],
    prefix: 'BZ',
    pins,
    props: [],
    symbol: [
      { line: [-2, 0, -1, 0, -1, 0.3] },
      { line: [2, 0, 1, 0, 1, 0.3] },
      { line: [-1.3, 0.3, 1.3, 0.3] },
      { arc: [0, 0.3, 1.3, 180, 360] },
      ...plusSign,
    ],
    trust: 'model-only',
    sources: [{ for: 'behaviour: 28 mA at 5 V, starts at 1.6 V', title: 'A typical 5 V active buzzer, from the simulator engine (Bredbord)' }],
  },
  {
    type: 'voltmeter',
    name: 'Voltmeter',
    category: 'output',
    about: 'Shows the voltage between its two pins. Connect it across a part, not in line with it.',
    words: ['meter', 'measure', 'voltage', 'multimeter', 'volts'],
    prefix: 'VM',
    pins,
    props: [],
    symbol: round('V'),
    trust: 'checked',
    sources: [{ for: 'behaviour', title: 'A 10 MΩ resistor, as most digital multimeters are' }],
  },
  {
    type: 'ammeter',
    name: 'Ammeter',
    category: 'output',
    about: 'Shows the current that goes through it. Connect it in line with a part, never straight across a supply.',
    words: ['meter', 'measure', 'current', 'multimeter', 'amps'],
    prefix: 'AM',
    pins,
    props: [],
    symbol: round('A'),
    trust: 'checked',
    sources: [{ for: 'behaviour', title: 'A 10 mΩ resistor' }],
  },
];
