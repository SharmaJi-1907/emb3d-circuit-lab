// Things a finger works.
import type { PartDef, Shape } from '@anu/contract';

const pins: PartDef['pins'] = [
  { id: '1', name: '1', x: -2, y: 0 },
  { id: '2', name: '2', x: 2, y: 0 },
];
const contacts: readonly Shape[] = [{ line: [-2, 0, -0.95, 0] }, { circle: [-0.8, 0, 0.15] }, { circle: [0.8, 0, 0.15] }, { line: [0.95, 0, 2, 0] }];

export const switches: readonly PartDef[] = [
  {
    type: 'push-button',
    name: 'Push button',
    category: 'switch',
    about: 'Joins its two pins only while you hold it down.',
    words: ['button', 'push', 'tactile', 'key', 'momentary', 'switch'],
    prefix: 'S',
    pins,
    props: [],
    symbol: [...contacts, { line: [-1, -0.5, 1, -0.5] }, { line: [0, -0.5, 0, -1.1] }, { line: [-0.4, -1.1, 0.4, -1.1] }],
    // Held down: the bar lies on both contacts.
    symbolOn: [...contacts, { line: [-1, -0.15, 1, -0.15] }, { line: [0, -0.15, 0, -0.75] }, { line: [-0.4, -0.75, 0.4, -0.75] }],
    control: 'push',
    trust: 'checked',
    sources: [{ for: 'behaviour', title: 'An ideal contact of 10 mΩ. It does not bounce as a real one does' }],
  },
  {
    type: 'switch',
    name: 'Switch',
    category: 'switch',
    about: 'Joins its two pins when it is on, and keeps its position.',
    words: ['toggle', 'on', 'off', 'spst', 'slide', 'power'],
    prefix: 'S',
    pins,
    props: [{ kind: 'flag', key: 'closed', label: 'On', default: false, live: true }],
    symbol: [...contacts, { line: [-0.67, -0.08, 0.75, -0.75] }],
    // On: the arm lies on the second contact.
    symbolOn: [...contacts, { line: [-0.65, 0, 0.65, 0] }],
    control: 'toggle',
    controls: 'closed',
    trust: 'checked',
    sources: [{ for: 'behaviour', title: 'An ideal contact of 10 mΩ' }],
  },
];
