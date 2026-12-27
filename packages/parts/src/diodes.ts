// Diodes. The LED is in basic.ts.
import type { Body, PartDef, Shape } from '@anu/contract';
import { inRow } from './body.ts';
import { facts } from './facts.ts';

const pins: PartDef['pins'] = [
  { id: 'a', name: 'A (anode, +)', x: -2, y: 0, role: 'passive', about: 'The end without the band. The current goes in here.' },
  { id: 'k', name: 'K (cathode, −)', x: 2, y: 0, role: 'passive', about: 'The end with the band. The current comes out here.' },
];
const stroke: readonly Shape[] = [{ line: [-2, 0, -0.6, 0] }, { line: [-0.6, -0.7, -0.6, 0.7, 0.6, 0], closed: true }, { line: [0.6, 0, 2, 0] }];
const symbol: readonly Shape[] = [...stroke, { line: [0.6, -0.7, 0.6, 0.7] }];

/** A small glass case (DO-35), and the bigger DO-41 in black plastic or in glass. */
const small = (marking: string): Body => ({ shape: 'diode-glass', mounts: 'board', legs: inRow(['a', 'k'], 3), size: [3.9, 1.7, 2.6], marking });
const big = (marking: string, shape = 'diode-do41'): Body => ({ shape, mounts: 'board', legs: inRow(['a', 'k'], 4), size: [5.2, 2.7, 3.6], marking });

const zener: readonly Shape[] = [...stroke, { line: [0.25, -0.9, 0.6, -0.7, 0.6, 0.7, 0.95, 0.9] }];

const VISHAY_ZENERS = 'https://www.vishay.com/docs/85816/1n4728a.pdf';
/** A Zener diode of the 1N4728A family, which only differ in these numbers. */
const zenerOf = (type: string, marking: string, volts: number, milliamps: number, ohms: number, most: number, words: readonly string[]): PartDef => ({
  type,
  name: `Zener diode ${volts} V (${marking})`,
  category: 'diode',
  about: `Used backwards, from K to A, it holds about ${volts} V. Always needs a resistor.`,
  words: ['zener', 'diode', 'reference', 'clamp', ...words],
  prefix: 'D',
  pins,
  props: [],
  symbol: zener,
  trust: 'checked',
  sources: [{ for: `${volts} V at ${milliamps} mA, ${ohms} Ω and the 1.3 W limit`, title: 'Vishay 1N4728A to 1N4761A datasheet (85816)', url: VISHAY_ZENERS }],
  body: big(marking, 'diode-glass'),
  facts: [
    ...facts(0, 'electrical', { 'Voltage it holds': `${volts} V at ${milliamps} mA` }),
    ...facts(0, 'limits', { Heat: '1.3 W', 'Current backwards': `${most} mA` }),
    ...facts(0, 'package', { Package: 'DO-41, glass. The band marks K' }),
  ],
  page: VISHAY_ZENERS,
});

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
    body: small('4148'),
    facts: [
      ...facts(1, 'electrical', { 'Voltage it needs': '1 V at most, at 10 mA' }),
      ...facts(1, 'limits', { Current: '300 mA without a break', 'Voltage the wrong way round': '75 V', Heat: '500 mW' }),
      ...facts(1, 'timing', { 'Time to stop conducting': '4 ns' }),
      ...facts(1, 'package', { Package: 'DO-35, glass. The band marks K' }),
    ],
    page: 'https://www.vishay.com/docs/81857/1n4148.pdf',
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
    body: big('1N4007'),
    facts: [
      ...facts(1, 'electrical', { 'Voltage it needs': '1.1 V at most, at 1 A' }),
      ...facts(1, 'limits', { Current: '1 A', 'Voltage the wrong way round': '1000 V' }),
      ...facts(1, 'package', { Package: 'DO-41. The band marks K' }),
    ],
    page: 'https://www.vishay.com/docs/88503/1n4001.pdf',
  },
  {
    type: '1n5819',
    name: '1N5819 Schottky diode',
    category: 'diode',
    about: 'Loses only about half as much voltage as a normal diode. Good against a battery put in the wrong way round. Up to 1 A.',
    words: ['schottky', 'diode', 'low drop', 'rectifier', 'fast', '1n5817', '1n5818', 'reverse polarity'],
    prefix: 'D',
    pins,
    props: [],
    symbol: [...stroke, { line: [0.25, -0.45, 0.25, -0.7, 0.6, -0.7, 0.6, 0.7, 0.95, 0.7, 0.95, 0.45] }],
    trust: 'checked',
    sources: [
      { for: 'behaviour: 0.3 V and 0.3 Ω, so 0.6 V at 1 A', title: 'A straight line through the values of the datasheet, in the simulator engine' },
      { for: 'limits', title: 'Vishay 1N5817 to 1N5819 datasheet (88525)', url: 'https://www.vishay.com/docs/88525/1n5817.pdf' },
    ],
    body: big('1N5819'),
    facts: [
      ...facts(1, 'electrical', { 'Voltage it needs': '0.6 V at most, at 1 A' }),
      ...facts(1, 'limits', { Current: '1 A', 'Voltage the wrong way round': '40 V' }),
      ...facts(1, 'package', { Package: 'DO-41. The band marks K' }),
    ],
    page: 'https://www.vishay.com/docs/88525/1n5817.pdf',
  },
  zenerOf('zener-3v3', '1N4728A', 3.3, 76, 10, 276, ['3v3', '1n4728']),
  zenerOf('zener-5v1', '1N4733A', 5.1, 49, 7, 178, ['5v1', '1n4733']),
  zenerOf('zener-12v', '1N4742A', 12, 21, 9, 76, ['12v', '1n4742']),
];
