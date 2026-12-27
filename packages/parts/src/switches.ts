// Things a finger works.
import type { FlagProp, PartDef, PinDef, Shape } from '@anu/contract';
import { inRow, inTwoRows } from './body.ts';
import { facts } from './facts.ts';

const SLIDE = 'https://sten-eswitch-13110800-production.s3.amazonaws.com/system/asset/product_line/data_sheet/119/EG.pdf';
const PUSH = 'https://piekarz.pl/pdf/19196';

const pins: PartDef['pins'] = [
  { id: '1', name: '1', x: -2, y: 0, role: 'passive', about: 'One contact.' },
  { id: '2', name: '2', x: 2, y: 0, role: 'passive', about: 'The other contact. It does not matter which is which.' },
];
const contacts: readonly Shape[] = [{ line: [-2, 0, -0.95, 0] }, { circle: [-0.8, 0, 0.15] }, { circle: [0.8, 0, 0.15] }, { line: [0.95, 0, 2, 0] }];

/** A contact that goes from its common pin at the left to one of two others, `y` down. `lower`: to the lower one. */
const changeover = (y: number, lower: boolean): Shape[] => [
  { line: [-2, y, -0.95, y] },
  { circle: [-0.8, y, 0.15] },
  ...[-1, 1].flatMap((side): Shape[] => [{ circle: [0.8, y + side, 0.15] }, { line: [0.95, y + side, 2, y + side] }]),
  { line: [-0.68, y + (lower ? 0.09 : -0.09), 0.68, y + (lower ? 0.91 : -0.91)] },
];
/** The push switch: two of them, moved by one button. */
const pushed = (lower: boolean): Shape[] => {
  const middle = lower ? 0.5 : -0.5;
  return [...changeover(-2, lower), ...changeover(2, lower), ...[-1.9, -1.1, -0.3, 0.5, 1.3].map((y): Shape => ({ line: [0, y + middle, 0, y + middle + 0.4] }))];
};

/** A row of small switches in a chip's case. Pin 1 is at the top left, and the other side of each switch is straight across. */
function dipSwitch(count: number): PartDef {
  const top = -count / 2;
  const places = Array.from({ length: count }, (_, i) => i + 1);
  const pin = (id: number, place: number, x: number): PinDef => ({ id: `${id}`, name: `${id}`, x, y: top + place, role: 'passive', about: `Switch ${place} joins this pin to pin ${2 * count + 1 - id}, straight across.` });
  const all = [...places.map((n) => pin(n, n, -3)), ...[...places].reverse().map((n) => pin(2 * count + 1 - n, n, 3))];
  return {
    type: `dip-switch-${count}`,
    name: `DIP switch, ${count} positions`,
    category: 'switch',
    about: `${count === 4 ? 'Four' : 'Eight'} small switches in one case, for settings that you change now and then. Each joins the two pins across from each other.`,
    words: ['dip', 'switch', 'settings', 'address', 'jumper', `${count}`],
    prefix: 'S',
    pins: all,
    props: places.map((n): FlagProp => ({ kind: 'flag', key: `s${n}`, label: `Switch ${n} on`, default: false, live: true })),
    symbol: [
      { line: [-2, top + 0.2, 2, top + 0.2, 2, top + count + 0.8, -2, top + count + 0.8], closed: true },
      ...places.flatMap((n): Shape[] => {
        const y = top + n;
        return [
          { line: [-3, y, -1.05, y] },
          { circle: [-0.9, y, 0.15] },
          { line: [-0.78, y - 0.09, 0.7, y - 0.5] },
          { circle: [0.9, y, 0.15] },
          { line: [1.05, y, 3, y] },
          { text: `${n}`, at: [-1.75, y - 0.4], size: 0.6 },
        ];
      }),
    ],
    trust: 'checked',
    sources: [
      { for: 'behaviour', title: 'Ideal contacts of 10 mΩ' },
      { for: 'current, resistance and life of a real one', title: 'CTS 206 series datasheet', url: 'https://www.ctscorp.com/Files/DataSheets/Switches/DIP-Switches/CTS-Switches-DIP-206-Series-Datasheet.pdf' },
    ],
    body: { shape: 'dip-switch', mounts: 'gap', legs: inTwoRows(all.map((p) => p.id)), size: [2.54 * count + 2, 9.9, 6] },
    facts: [
      ...facts(1, 'electrical', { 'Resistance of a contact': '50 mΩ when new' }),
      ...facts(1, 'limits', { 'Current while it stays put': '100 mA', 'Current while you move it': '50 mA at 24 V' }),
      ...facts(1, 'timing', { Life: '10 000 times' }),
    ],
    page: 'https://www.ctscorp.com/Files/DataSheets/Switches/DIP-Switches/CTS-Switches-DIP-206-Series-Datasheet.pdf',
  };
}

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
    sources: [
      { for: 'behaviour', title: 'An ideal contact of 10 mΩ. It does not bounce as a real one does' },
      { for: 'current, bounce and size of a real one', title: 'Omron B3F datasheet', url: 'https://omronfs.omron.com/en_US/ecb/products/pdf/en-b3f.pdf' },
    ],
    // Legs that face each other over the gap are one piece of metal inside.
    body: { shape: 'button', mounts: 'gap', legs: [{ pin: '1', col: 0, row: 0 }, { pin: '1', col: 0, row: 3 }, { pin: '2', col: 2, row: 0 }, { pin: '2', col: 2, row: 3 }], size: [6, 6, 5] },
    facts: [
      ...facts(1, 'electrical', { 'Resistance of the contact': '100 mΩ at most', Current: '1 to 50 mA at 3 to 24 V' }),
      ...facts(1, 'timing', { Bounce: '5 ms at most' }),
      ...facts(1, 'package', { Size: '6 × 6 mm' }),
    ],
    page: 'https://omronfs.omron.com/en_US/ecb/products/pdf/en-b3f.pdf',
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
    body: { shape: 'slide-switch', mounts: 'board', legs: inRow(['1', '2'], 2), size: [8.5, 4, 9] },
  },
  {
    type: 'slide-switch',
    name: 'Slide switch',
    category: 'switch',
    about: 'Joins its middle pin (C) to one of its two ends: pin 1, or pin 2 when it is moved over.',
    words: ['slide', 'changeover', 'spdt', 'toggle', 'select', 'two way'],
    prefix: 'S',
    pins: [
      { id: '1', name: '1', x: 2, y: -1, role: 'passive', about: 'Joined to C while the switch is at this end.' },
      { id: 'c', name: 'C (common)', x: -2, y: 0, role: 'passive', about: 'The middle leg. It is always joined to one of the two others.' },
      { id: '2', name: '2', x: 2, y: 1, role: 'passive', about: 'Joined to C while the switch is moved over to this end.' },
    ],
    props: [{ kind: 'flag', key: 'right', label: 'Moved to pin 2', default: false, live: true }],
    symbol: changeover(0, false),
    symbolOn: changeover(0, true),
    control: 'toggle',
    controls: 'right',
    trust: 'checked',
    sources: [
      { for: 'behaviour', title: 'An ideal contact of 10 mΩ' },
      { for: 'pins, size and contact of a common one (EG1218)', title: 'E-Switch EG series slide switches datasheet', url: SLIDE },
      { for: 'current and life of the EG1218', title: 'E-Switch EG series, product page', url: 'https://www.e-switch.com/product/eg-series-subminiature-slide-switch/' },
    ],
    body: { shape: 'slide-switch', mounts: 'board', legs: inRow(['1', 'c', '2']), size: [11.6, 4, 9] },
    facts: [
      ...facts(1, 'electrical', { 'Resistance of a contact': 'less than 20 mΩ' }),
      ...facts(2, 'limits', { Current: '200 mA at 30 V DC' }),
      ...facts(2, 'timing', { Life: '10 000 times or more' }),
      ...facts(1, 'package', { Size: '11.6 × 4 mm, legs 2.5 mm apart' }),
    ],
    page: SLIDE,
  },
  {
    type: 'push-switch',
    name: 'Push switch (stays in)',
    category: 'switch',
    about: 'Push it and it stays in, push again and it comes out. It moves two contacts at the same time.',
    words: ['latching', 'push', 'button', 'dpdt', 'changeover', 'power', 'self locking'],
    prefix: 'S',
    pins: [
      { id: '1', name: '1 (joined to 2 when out)', x: 2, y: -3, role: 'passive', about: 'Joined to pin 2 while the button is out.' },
      { id: '2', name: '2 (common)', x: -2, y: -2, role: 'passive', about: 'The middle of the first contact: joined to 1 or to 3.' },
      { id: '3', name: '3 (joined to 2 when in)', x: 2, y: -1, role: 'passive', about: 'Joined to pin 2 while the button is in.' },
      { id: '4', name: '4 (joined to 5 when in)', x: 2, y: 3, role: 'passive', about: 'Joined to pin 5 while the button is in.' },
      { id: '5', name: '5 (common)', x: -2, y: 2, role: 'passive', about: 'The middle of the second contact: joined to 6 or to 4.' },
      { id: '6', name: '6 (joined to 5 when out)', x: 2, y: 1, role: 'passive', about: 'Joined to pin 5 while the button is out.' },
    ],
    props: [{ kind: 'flag', key: 'pressed', label: 'Pushed in', default: false, live: true }],
    symbol: pushed(false),
    symbolOn: pushed(true),
    control: 'toggle',
    controls: 'pressed',
    trust: 'checked',
    sources: [
      { for: 'behaviour', title: 'Two ideal contacts of 10 mΩ' },
      { for: 'contacts, size and limits of a common one. It numbers the second row the other way round: check yours with a meter', title: 'KLS7-P8.5X8.5B push switch datasheet (KLS electronic)', url: PUSH },
    ],
    body: { shape: 'push-switch', mounts: 'gap', legs: inTwoRows(['1', '2', '3', '4', '5', '6']), size: [8.5, 8.5, 14] },
    facts: [
      ...facts(1, 'electrical', { 'Resistance of a contact': 'less than 50 mΩ' }),
      ...facts(1, 'limits', { Current: '0.3 A at 30 V DC' }),
      ...facts(1, 'timing', { Life: '10 000 times under load' }),
      ...facts(1, 'package', { Size: '8.5 × 8.5 mm' }),
    ],
    page: PUSH,
  },
  dipSwitch(4),
  dipSwitch(8),
];
