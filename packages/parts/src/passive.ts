// Parts that need no power of their own: besides the ones in basic.ts.
import type { PartDef, Shape } from '@anu/contract';
import { inRow } from './body.ts';
import { facts } from './facts.ts';

const EIGHT = [1, 2, 3, 4, 5, 6, 7, 8];

export const passive: readonly PartDef[] = [
  {
    type: 'potentiometer',
    name: 'Potentiometer',
    category: 'basic',
    about: 'A resistor with a sliding middle pin (W). Turn it to pick any voltage between its two ends.',
    words: ['pot', 'variable', 'knob', 'trimmer', 'volume', 'dimmer', '10k'],
    prefix: 'RV',
    pins: [
      { id: '1', name: '1 (end)', x: -2, y: 0, role: 'passive', about: 'One end of the track. Often on ground.' },
      { id: 'w', name: 'W (wiper)', x: 0, y: -2, role: 'passive', about: 'The sliding contact: the middle leg. It goes from one end to the other as you turn the knob.' },
      { id: '2', name: '2 (end)', x: 2, y: 0, role: 'passive', about: 'The other end of the track. Often on plus.' },
    ],
    props: [
      { kind: 'number', key: 'ohms', label: 'Total resistance', unit: 'Ω', default: 10_000, min: 10, max: 10e6, live: true },
      { kind: 'number', key: 'position', label: 'Position', unit: '%', default: 50, min: 0, max: 100, live: true },
    ],
    shows: 'ohms',
    symbol: [
      { line: [-2, 0, -1.2, 0] },
      { line: [-1.2, -0.45, 1.2, -0.45, 1.2, 0.45, -1.2, 0.45], closed: true },
      { line: [1.2, 0, 2, 0] },
      { line: [0, -2, 0, -1] },
      { line: [0, -0.5, -0.25, -1, 0.25, -1], closed: true, fill: true },
    ],
    control: 'slide',
    controls: 'position',
    trust: 'checked',
    sources: [
      { for: 'behaviour', title: "Ohm's law: two resistors that share the total. At 0 % the wiper is at pin 1, with 0.2 % of the total left" },
      { for: 'limits of a small one with a knob', title: 'Bourns PTV09 datasheet', url: 'https://www.bourns.com/docs/Product-Datasheets/PTV09.pdf' },
    ],
    body: { shape: 'potentiometer', mounts: 'board', legs: inRow(['1', 'w', '2']), size: [9.5, 9.5, 12] },
    facts: [
      ...facts(1, 'limits', { Heat: '0.05 W', Voltage: '20 V' }),
      ...facts(1, 'electrical', { 'Resistances you can buy': '1 kΩ to 1 MΩ' }),
      ...facts(1, 'timing', { Life: '10 000 turns' }),
    ],
    page: 'https://www.bourns.com/docs/Product-Datasheets/PTV09.pdf',
  },
  {
    type: 'capacitor-polarised',
    name: 'Electrolytic capacitor',
    category: 'basic',
    about: 'A big capacitor with a plus side. Its + pin must always be on the higher voltage.',
    words: ['polarised', 'polarized', 'electrolytic', 'cap', 'farad', 'uf', 'smoothing', '100uf'],
    prefix: 'C',
    pins: [
      { id: 'plus', name: '+', x: -2, y: 0, role: 'passive', about: 'The longer leg. It must always be on the higher voltage.' },
      { id: 'minus', name: '−', x: 2, y: 0, role: 'passive', about: 'The shorter leg, at the side with the stripe.' },
    ],
    props: [{ kind: 'number', key: 'farads', label: 'Capacitance', unit: 'F', default: 100e-6, min: 1e-9, max: 1 }],
    shows: 'farads',
    symbol: [
      { line: [-2, 0, -0.45, 0] },
      { line: [-0.45, -0.9, -0.1, -0.9, -0.1, 0.9, -0.45, 0.9], closed: true },
      { line: [0.15, -0.9, 0.45, -0.9, 0.45, 0.9, 0.15, 0.9], closed: true, fill: true },
      { line: [0.45, 0, 2, 0] },
      { line: [-1.2, -0.7, -0.8, -0.7] },
      { line: [-1, -0.9, -1, -0.5] },
    ],
    trust: 'checked',
    sources: [
      { for: 'behaviour', title: 'Current = capacitance × rate of change of voltage. Its leakage and series resistance are not simulated' },
      { for: 'voltage and life', title: 'Vishay 021 ASM datasheet (28325)', url: 'https://www.vishay.com/docs/28325/021asm.pdf' },
    ],
    body: { shape: 'radial-electrolytic', mounts: 'board', legs: inRow(['plus', 'minus']), size: [6.3, 6.3, 12] },
    facts: [
      ...facts(1, 'limits', { Voltage: '6.3 to 100 V, printed on the case' }),
      ...facts(1, 'timing', { Life: '2500 to 8000 hours at 85 °C, much longer when cool' }),
    ],
    page: 'https://www.vishay.com/docs/28325/021asm.pdf',
  },
  {
    type: 'inductor',
    name: 'Inductor',
    category: 'basic',
    about: 'A coil of wire. It resists quick changes of current, and makes a voltage spike when the current is cut.',
    words: ['coil', 'henry', 'choke', 'l', 'mh', 'uh', 'relay', 'solenoid'],
    prefix: 'L',
    pins: [
      { id: '1', name: '1', x: -2, y: 0, role: 'passive', about: 'One end of the coil. It works the same both ways round.' },
      { id: '2', name: '2', x: 2, y: 0, role: 'passive', about: 'The other end of the coil.' },
    ],
    props: [
      { kind: 'number', key: 'henries', label: 'Inductance', unit: 'H', default: 0.01, min: 1e-6, max: 10 },
      { kind: 'number', key: 'ohms', label: 'Wire resistance', unit: 'Ω', default: 1, min: 0.001, max: 10_000 },
    ],
    shows: 'henries',
    symbol: [{ line: [-2, 0, -1.2, 0] }, { arc: [-0.9, 0, 0.3, 180, 360] }, { arc: [-0.3, 0, 0.3, 180, 360] }, { arc: [0.3, 0, 0.3, 180, 360] }, { arc: [0.9, 0, 0.3, 180, 360] }, { line: [1.2, 0, 2, 0] }],
    trust: 'checked',
    sources: [
      { for: 'behaviour', title: 'Voltage = inductance × rate of change of current, with the wire resistance in series and 1 MΩ of losses across it' },
      { for: 'the values of a real one', title: 'Bourns RLB series datasheet', url: 'https://www.bourns.com/docs/Product-Datasheets/RLB.pdf' },
    ],
    body: { shape: 'inductor', mounts: 'board', legs: inRow(['1', '2'], 2), size: [8.7, 8.7, 12] },
    facts: [
      ...facts(1, 'electrical', { 'A small one in numbers': 'RLB0914, 1 mH: 2.1 Ω, 0.42 A' }),
    ],
    page: 'https://www.bourns.com/docs/Product-Datasheets/RLB.pdf',
  },
  {
    type: 'resistor-network',
    name: 'Resistor network, 8 resistors',
    category: 'basic',
    about: 'Eight equal resistors in one case, all joined at pin 1. Handy for eight LEDs or eight pull-ups.',
    words: ['array', 'sip', 'resistor', 'pull-up', 'pullup', 'pack', 'bussed', 'network'],
    prefix: 'RN',
    pins: [
      { id: 'com', name: '1: COM (common)', x: -4, y: -2, role: 'passive', about: 'The leg with the dot. All eight resistors are joined here.' },
      ...EIGHT.map((n) => ({ id: `r${n}`, name: `${n + 1}: R${n}`, x: n - 4, y: 2, role: 'passive' as const, about: `The free end of resistor ${n}.` })),
    ],
    props: [{ kind: 'number', key: 'ohms', label: 'Resistance of each', unit: 'Ω', default: 1000, min: 1, max: 10e6 }],
    shows: 'ohms',
    symbol: [
      { line: [-4, -2, -4, -1.2, 4, -1.2] },
      { line: [-4.5, -1.6, 4.5, -1.6, 4.5, 1.4, -4.5, 1.4], closed: true },
      ...EIGHT.flatMap((n): Shape[] => {
        const x = n - 4;
        return [{ line: [x, -1.2, x, -0.8] }, { line: [x - 0.22, -0.8, x + 0.22, -0.8, x + 0.22, 0.8, x - 0.22, 0.8], closed: true }, { line: [x, 0.8, x, 2] }];
      }),
      ...EIGHT.slice(0, -1).map((n): Shape => ({ circle: [n - 4, -1.2, 0.1], fill: true })),
    ],
    trust: 'checked',
    sources: [
      { for: 'behaviour', title: "Ohm's law" },
      { for: 'pins and limits', title: 'Bourns 4600X series datasheet (4609X, circuit 1)', url: 'https://www.bourns.com/docs/Product-Datasheets/4600x.pdf' },
    ],
    body: { shape: 'resistor-network', mounts: 'board', legs: inRow(['com', ...EIGHT.map((n) => `r${n}`)]), size: [22.8, 2.5, 5] },
    facts: [
      ...facts(1, 'electrical', { 'Resistances you can buy': '50 Ω to 5 MΩ', 'How exact': '±2 %' }),
      ...facts(1, 'limits', { 'Heat of all eight together': '1.13 W at 70 °C', Voltage: '100 V' }),
    ],
    page: 'https://www.bourns.com/docs/Product-Datasheets/4600x.pdf',
  },
];
