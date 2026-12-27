// The first parts. Symbols are IEC style, drawn in grid squares with the pins on whole squares.
import type { PartDef } from '@anu/contract';
import { inRow } from './body.ts';
import { facts } from './facts.ts';

const CFR = 'https://cdn.sparkfun.com/assets/a/9/3/0/e/yageo-cfr_datasheet.pdf';

export const basic: readonly PartDef[] = [
  {
    type: 'ground',
    name: 'Ground',
    category: 'power',
    about: 'The 0 V point. Every other voltage is measured from here.',
    words: ['gnd', 'earth', '0v', 'negative', 'common'],
    prefix: 'GND',
    pins: [{ id: 'gnd', name: 'GND', x: 0, y: 0, role: 'ground', about: 'Every ground sign in a drawing is the same point, also without a wire.' }],
    props: [],
    symbol: [{ line: [0, 0, 0, 1] }, { line: [-1, 1, 1, 1] }, { line: [-0.6, 1.4, 0.6, 1.4] }, { line: [-0.2, 1.8, 0.2, 1.8] }],
    trust: 'checked',
    sources: [{ for: 'definition', title: 'Reference node, 0 V by definition' }],
  },
  {
    type: 'battery',
    name: 'Battery / DC supply',
    category: 'power',
    about: 'Gives a steady voltage, up to its current limit.',
    words: ['dc', 'supply', 'source', 'cell', 'vcc', 'power', '9v', '5v'],
    prefix: 'V',
    pins: [
      { id: 'plus', name: '+', x: 0, y: -2, role: 'power', about: 'The current comes out here. The red lead.' },
      { id: 'minus', name: '−', x: 0, y: 2, role: 'ground', about: 'The current comes back here. The black lead: usually joined to ground.' },
    ],
    props: [
      { kind: 'number', key: 'volts', label: 'Voltage', unit: 'V', default: 9, min: 0, max: 60, live: true },
      { kind: 'number', key: 'limit', label: 'Current limit', unit: 'A', default: 1, min: 0.001, max: 10, live: true },
    ],
    shows: 'volts',
    symbol: [
      { line: [0, -2, 0, -0.3] },
      { line: [-1, -0.3, 1, -0.3] },
      { line: [-0.5, 0.3, 0.5, 0.3] },
      { line: [0, 0.3, 0, 2] },
      { line: [0.6, -1.2, 1.2, -1.2] },
      { line: [0.9, -1.5, 0.9, -0.9] },
    ],
    trust: 'checked',
    sources: [
      { for: 'behaviour', title: 'Ideal voltage source with a current limit' },
      { for: 'the 9 V block in the picture', title: 'Energizer 522 datasheet', url: 'https://data.energizer.com/pdfs/522.pdf' },
    ],
    body: { shape: 'battery-9v', mounts: 'beside', legs: inRow(['plus', 'minus']), size: [48.5, 26.5, 17.5], marking: '9 V' },
    facts: [
      ...facts(1, null, { 'A real 9 V block': '6LR61, 26.5 mm wide, 45 g' }),
      ...facts(1, 'electrical', { Voltage: '9 V when new' }),
    ],
    page: 'https://data.energizer.com/pdfs/522.pdf',
  },
  {
    type: 'resistor',
    name: 'Resistor',
    category: 'basic',
    about: 'Limits current. Voltage across it = current × resistance.',
    words: ['ohm', 'resistance', 'r', '220', '1k', '10k'],
    prefix: 'R',
    pins: [
      { id: '1', name: '1', x: -2, y: 0, role: 'passive', about: 'One end. A resistor works the same both ways round.' },
      { id: '2', name: '2', x: 2, y: 0, role: 'passive', about: 'The other end.' },
    ],
    props: [{ kind: 'number', key: 'ohms', label: 'Resistance', unit: 'Ω', default: 1000, min: 0.01, max: 1e9, live: true }],
    shows: 'ohms',
    symbol: [{ line: [-2, 0, -1.2, 0] }, { line: [-1.2, -0.45, 1.2, -0.45, 1.2, 0.45, -1.2, 0.45], closed: true }, { line: [1.2, 0, 2, 0] }],
    trust: 'checked',
    sources: [
      { for: 'behaviour', title: "Ohm's law" },
      { for: 'limits of a common 1/4 W one (CFR-25)', title: 'Yageo CFR carbon film resistors, product specification', url: CFR },
    ],
    body: { shape: 'axial', mounts: 'board', legs: inRow(['1', '2'], 4), size: [6.3, 2.4, 3.3] },
    facts: [...facts(1, 'limits', { Heat: '0.25 W, up to 70 °C', Voltage: '250 V' }), ...facts(1, 'electrical', { 'Resistances you can buy': '1 Ω to 10 MΩ' })],
    page: CFR,
  },
  {
    type: 'capacitor',
    name: 'Capacitor',
    category: 'basic',
    about: 'Stores charge. It resists quick changes of voltage.',
    words: ['farad', 'cap', 'c', 'uf', 'nf', 'filter', 'smoothing'],
    prefix: 'C',
    pins: [
      { id: '1', name: '1', x: -2, y: 0, role: 'passive', about: 'One side. A ceramic capacitor works the same both ways round.' },
      { id: '2', name: '2', x: 2, y: 0, role: 'passive', about: 'The other side.' },
    ],
    props: [{ kind: 'number', key: 'farads', label: 'Capacitance', unit: 'F', default: 1e-6, min: 1e-12, max: 1 }],
    shows: 'farads',
    symbol: [{ line: [-2, 0, -0.25, 0] }, { line: [-0.25, -0.9, -0.25, 0.9] }, { line: [0.25, -0.9, 0.25, 0.9] }, { line: [0.25, 0, 2, 0] }],
    trust: 'checked',
    sources: [
      { for: 'behaviour', title: 'Current = capacitance × rate of change of voltage' },
      { for: 'marking and voltage', title: 'Vishay K series ceramic capacitors datasheet (45171)', url: 'https://www.vishay.com/docs/45171/kseries.pdf' },
    ],
    body: { shape: 'radial-ceramic', mounts: 'board', legs: inRow(['1', '2'], 2), size: [5, 3.2, 8] },
    facts: [
      ...facts(1, null, { Marking: 'Three digits: 104 is 10 and four zeros, 100 000 pF = 100 nF' }),
      ...facts(1, 'limits', { Voltage: '50 to 500 V, by type' }),
    ],
    page: 'https://www.vishay.com/docs/45171/kseries.pdf',
  },
  {
    type: 'led',
    name: 'LED',
    category: 'output',
    about: 'Lights when current goes from its anode (A) to its cathode (K). Always needs a resistor.',
    words: ['light', 'lamp', 'diode', 'red', 'green', 'blue', 'indicator'],
    prefix: 'LED',
    pins: [
      { id: 'a', name: 'A (anode, +)', x: -2, y: 0, role: 'passive', about: 'The plus side: the longer leg. The current goes in here.' },
      { id: 'k', name: 'K (cathode, −)', x: 2, y: 0, role: 'passive', about: 'The minus side: the shorter leg, at the flat edge of the case.' },
    ],
    props: [
      {
        kind: 'choice',
        key: 'colour',
        label: 'Colour',
        default: 'red',
        options: ['red', 'yellow', 'green', 'blue', 'white'].map((value) => ({ value, label: value[0]!.toUpperCase() + value.slice(1) })),
      },
    ],
    shows: 'colour',
    symbol: [
      { line: [-2, 0, -0.6, 0] },
      { line: [-0.6, -0.7, -0.6, 0.7, 0.6, 0], closed: true },
      { line: [0.6, -0.7, 0.6, 0.7] },
      { line: [0.6, 0, 2, 0] },
      { line: [0, -0.9, 0.5, -1.5, 0.2, -1.4] },
      { line: [0.5, -0.8, 1, -1.4, 0.7, -1.3] },
    ],
    trust: 'model-only',
    sources: [
      { for: 'forward voltage', title: 'Typical value for the colour, from the simulator engine' },
      { for: 'voltage and limits of a red one', title: 'Kingbright WP7113ID datasheet', url: 'https://www.kingbrightusa.com/images/catalog/SPEC/WP7113ID.pdf' },
      { for: 'voltage of a blue one', title: 'Kingbright WP7113QBC/D datasheet', url: 'https://www.kingbrightusa.com/images/catalog/SPEC/WP7113QBC-D.pdf' },
    ],
    body: { shape: 'led', mounts: 'board', legs: inRow(['a', 'k']), size: [5.8, 5.8, 12] },
    facts: [
      ...facts(1, 'electrical', { 'Voltage of a red one': '1.9 V at 10 mA (typical)' }),
      ...facts(1, 'limits', { 'Current of a red one': '30 mA', 'Voltage the wrong way round': '5 V' }),
      ...facts(2, 'electrical', { 'Voltage of a blue one': '3.3 V at 20 mA (typical)' }),
      ...facts(1, 'package', { Case: '5 mm round. The longer leg is the anode' }),
    ],
    page: 'https://www.kingbrightusa.com/images/catalog/SPEC/WP7113ID.pdf',
  },
];
