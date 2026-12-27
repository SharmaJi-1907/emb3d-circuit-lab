// Diodes. The LED is in basic.ts.
import type { PartDef, Shape } from '@anu/contract';

const pins: PartDef['pins'] = [
  { id: 'a', name: 'A (anode, +)', x: -2, y: 0 },
  { id: 'k', name: 'K (cathode, −)', x: 2, y: 0 },
];
const body: readonly Shape[] = [{ line: [-2, 0, -0.6, 0] }, { line: [-0.6, -0.7, -0.6, 0.7, 0.6, 0], closed: true }, { line: [0.6, 0, 2, 0] }];
const symbol: readonly Shape[] = [...body, { line: [0.6, -0.7, 0.6, 0.7] }];

export const diodes: readonly PartDef[] = [
  {
    type: '1n4148',
    name: '1N4148 diode',
    category: 'diode',
    about: 'A small, fast diode for signals. Current goes only from A to K.',
    words: ['diode', 'signal', 'switching', 'small', '1n914'],
    prefix: 'D',
    pins,
    props: [],
    symbol,
    trust: 'checked',
    sources: [
      { for: 'curve: 2.52 nA, slope 45.3 mV, 0.568 Ω', title: 'SPICE model values used by the simulator engine (Bredbord)' },
      { for: '500 mW limit', title: 'Vishay 1N4148 datasheet (81857)', url: 'https://www.vishay.com/docs/81857/1n4148.pdf' },
    ],
  },
  {
    type: '1n4007',
    name: '1N4007 diode',
    category: 'diode',
    about: 'A strong diode for power supplies and for catching the spike of a motor or coil. Carries up to 1 A.',
    words: ['diode', 'rectifier', 'power', 'flyback', 'freewheel', '1n4001'],
    prefix: 'D',
    pins,
    props: [],
    symbol,
    trust: 'checked',
    sources: [
      { for: 'curve: 7.03 nA, slope 46.7 mV, 0.034 Ω', title: 'SPICE model values used by the simulator engine (Bredbord)' },
      { for: '1 A limit', title: 'Vishay 1N4001 to 1N4007 datasheet (88503)', url: 'https://www.vishay.com/docs/88503/1n4001.pdf' },
    ],
  },
  {
    type: 'zener-5v1',
    name: 'Zener diode 5.1 V (1N4733A)',
    category: 'diode',
    about: 'Used backwards, from K to A, it holds about 5.1 V. Always needs a resistor.',
    words: ['zener', 'diode', 'reference', 'clamp', '5v1', '1n4733'],
    prefix: 'D',
    pins,
    props: [],
    symbol: [...body, { line: [0.25, -0.9, 0.6, -0.7, 0.6, 0.7, 0.95, 0.9] }],
    trust: 'checked',
    sources: [{ for: '5.1 V at 49 mA, 7 Ω and the 1.3 W limit', title: 'Vishay 1N4728A to 1N4761A datasheet (85816)', url: 'https://www.vishay.com/docs/85816/1n4728a.pdf' }],
  },
];
