// Parts that need no power of their own: besides the ones in basic.ts.
import type { PartDef } from '@anu/contract';

export const passive: readonly PartDef[] = [
  {
    type: 'potentiometer',
    name: 'Potentiometer',
    category: 'basic',
    about: 'A resistor with a sliding middle pin (W). Turn it to pick any voltage between its two ends.',
    words: ['pot', 'variable', 'knob', 'trimmer', 'volume', 'dimmer', '10k'],
    prefix: 'RV',
    pins: [
      { id: '1', name: '1 (end)', x: -2, y: 0 },
      { id: 'w', name: 'W (wiper)', x: 0, y: -2 },
      { id: '2', name: '2 (end)', x: 2, y: 0 },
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
    sources: [{ for: 'behaviour', title: "Ohm's law: two resistors that share the total. At 0 % the wiper is at pin 1, with 0.2 % of the total left" }],
  },
  {
    type: 'capacitor-polarised',
    name: 'Electrolytic capacitor',
    category: 'basic',
    about: 'A big capacitor with a plus side. Its + pin must always be on the higher voltage.',
    words: ['polarised', 'polarized', 'electrolytic', 'cap', 'farad', 'uf', 'smoothing', '100uf'],
    prefix: 'C',
    pins: [
      { id: 'plus', name: '+', x: -2, y: 0 },
      { id: 'minus', name: '−', x: 2, y: 0 },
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
    sources: [{ for: 'behaviour', title: 'Current = capacitance × rate of change of voltage. Its leakage and series resistance are not simulated' }],
  },
  {
    type: 'inductor',
    name: 'Inductor',
    category: 'basic',
    about: 'A coil of wire. It resists quick changes of current, and makes a voltage spike when the current is cut.',
    words: ['coil', 'henry', 'choke', 'l', 'mh', 'uh', 'relay', 'solenoid'],
    prefix: 'L',
    pins: [
      { id: '1', name: '1', x: -2, y: 0 },
      { id: '2', name: '2', x: 2, y: 0 },
    ],
    props: [
      { kind: 'number', key: 'henries', label: 'Inductance', unit: 'H', default: 0.01, min: 1e-6, max: 10 },
      { kind: 'number', key: 'ohms', label: 'Wire resistance', unit: 'Ω', default: 1, min: 0.001, max: 10_000 },
    ],
    shows: 'henries',
    symbol: [{ line: [-2, 0, -1.2, 0] }, { arc: [-0.9, 0, 0.3, 180, 360] }, { arc: [-0.3, 0, 0.3, 180, 360] }, { arc: [0.3, 0, 0.3, 180, 360] }, { arc: [0.9, 0, 0.3, 180, 360] }, { line: [1.2, 0, 2, 0] }],
    trust: 'checked',
    sources: [{ for: 'behaviour', title: 'Voltage = inductance × rate of change of current, with the wire resistance in series and 1 MΩ of losses across it' }],
  },
];
