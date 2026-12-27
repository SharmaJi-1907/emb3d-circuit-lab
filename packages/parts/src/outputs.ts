// Things that move or make a sound, and meters. The LED is in basic.ts.
import type { PartDef, Shape } from '@anu/contract';
import { inRow } from './body.ts';
import { facts } from './facts.ts';

const MOTOR = 'https://www.pololu.com/product/1117/specs';
const BUZZER = 'https://www.cuidevices.com/product/resource/cem-1205-ic.pdf';

const pins: PartDef['pins'] = [
  { id: 'plus', name: '+', x: -2, y: 0, role: 'passive', about: 'The plus side.' },
  { id: 'minus', name: '−', x: 2, y: 0, role: 'passive', about: 'The minus side.' },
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
    category: 'motor',
    about: 'A small toy motor for 3 to 9 V. It takes most current when it starts or is held still.',
    words: ['motor', 'fan', 'wheel', 'spin', 'dc', '130'],
    prefix: 'M',
    pins,
    props: [{ kind: 'number', key: 'load', label: 'Hold the shaft', unit: '%', default: 0, min: 0, max: 100, live: true }],
    symbol: round('M'),
    trust: 'model-only',
    sources: [
      { for: 'behaviour: 9 Ω winding, about 70 mA running and 550 mA held still at 5 V', title: 'A typical 130-size motor, from the simulator engine (Bredbord). The coil in it is not simulated' },
      { for: 'numbers of a real one', title: 'Brushed DC motor, 130 size, 6 V (Pololu 1117)', url: MOTOR },
    ],
    body: { shape: 'motor', mounts: 'beside', legs: inRow(['plus', 'minus']), size: [25, 20.1, 15.1] },
    facts: facts(1, 'electrical', { 'Current, running free': '70 mA at 6 V', 'Current, held still': '800 mA at 6 V', Speed: '11 500 turns a minute at 6 V' }),
    page: MOTOR,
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
    sources: [
      { for: 'behaviour: 28 mA at 5 V, starts at 1.6 V', title: 'A typical 5 V active buzzer, from the simulator engine (Bredbord)' },
      { for: 'numbers of a real one', title: 'CUI Devices CEM-1205-IC datasheet', url: BUZZER },
    ],
    body: { shape: 'buzzer', mounts: 'board', legs: inRow(['plus', 'minus'], 3), size: [12, 12, 9.5], marking: '+' },
    facts: [
      ...facts(1, 'limits', { 'Highest supply voltage': '6 V' }),
      ...facts(1, 'electrical', { 'Works from': '3 to 6 V', Current: '30 mA at most, at 5 V', Tone: '2400 Hz', Loudness: '87 dB or more at 10 cm' }),
      ...facts(1, 'package', { Size: '12 mm round, 9.5 mm high' }),
    ],
    page: BUZZER,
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
    body: { shape: 'meter', mounts: 'beside', legs: inRow(['plus', 'minus']), size: [70, 45, 22], marking: 'V' },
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
    body: { shape: 'meter', mounts: 'beside', legs: inRow(['plus', 'minus']), size: [70, 45, 22], marking: 'A' },
  },
];
