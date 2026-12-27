// Transistors: bipolar ones for small currents, MOSFETs for big ones.
import type { PartDef, PinDef, Shape } from '@anu/contract';
import { to220, to92 } from './body.ts';
import { facts } from './facts.ts';

const bipolar: readonly Shape[] = [
  { circle: [0.2, 0, 1.45] },
  { line: [-2, 0, -0.5, 0] },
  { line: [-0.5, -0.9, -0.5, 0.9] },
  { line: [-0.5, -0.4, 1, -1.2, 1, -2] },
  { line: [-0.5, 0.4, 1, 1.2, 1, 2] },
];
const mosfet: readonly Shape[] = [
  { line: [-2, 0, -0.75, 0] },
  { line: [-0.75, -0.85, -0.75, 0.85] },
  { line: [-0.4, -1.05, -0.4, -0.5] },
  { line: [-0.4, -0.25, -0.4, 0.25] },
  { line: [-0.4, 0.5, -0.4, 1.05] },
  { line: [-0.4, -0.78, 1, -0.78, 1, -2] },
  { line: [-0.4, 0.78, 1, 0.78, 1, 2] },
];

/** The arrow of an NPN transistor, and of an N-channel MOSFET with its line. */
const npn: Shape = { line: [0.85, 1.12, 0.32, 1.06, 0.5, 0.71], closed: true, fill: true };
const nChannel: readonly Shape[] = [{ line: [-0.4, 0, 1, 0, 1, 0.78] }, { line: [-0.35, 0, 0.15, -0.22, 0.15, 0.22], closed: true, fill: true }];

const BASE: PinDef = { id: 'b', name: 'B (base)', x: -2, y: 0, role: 'input', about: 'A small current here works the transistor. It always needs a resistor: 1 kΩ is a good start.' };
const GATE: PinDef = { id: 'g', name: 'G (gate)', x: -2, y: 0, role: 'input', about: 'Its voltage works the transistor. No current goes in, so it needs about 10 kΩ that holds it off when nothing drives it.' };

export const transistors: readonly PartDef[] = [
  {
    type: '2n3904',
    name: '2N3904 NPN transistor',
    category: 'transistor',
    about: 'A small current into its base (B) lets a bigger one go from collector (C) to emitter (E), up to 200 mA.',
    words: ['npn', 'transistor', 'bjt', 'bipolar', 'switch', 'amplifier', 'bc547'],
    prefix: 'Q',
    pins: [
      BASE,
      { id: 'c', name: 'C (collector)', x: 1, y: -2, role: 'passive', about: 'The load goes between the supply and this pin.' },
      { id: 'e', name: 'E (emitter)', x: 1, y: 2, role: 'passive', about: 'Usually on ground.' },
    ],
    props: [],
    symbol: [...bipolar, npn],
    body: to92(['e', 'b', 'c'], '2N3904'),
    facts: [
      ...facts(1, 'electrical', { Gain: '100 to 300 at 10 mA', 'Voltage left when it is on': '0.2 V at 10 mA' }),
      ...facts(1, 'limits', { 'Current through C': '200 mA', 'Voltage from C to E': '40 V', 'Voltage from E to B': '6 V', Heat: '625 mW' }),
      ...facts(1, 'package', { Package: 'TO-92. Flat side to you: E, B, C' }),
    ],
    page: 'https://www.onsemi.com/pdf/datasheet/2n3903-d.pdf',
    trust: 'checked',
    sources: [
      { for: 'saturation current 6.734 fA, gain 150', title: 'SPICE model values used by the simulator engine (Bredbord)' },
      { for: '200 mA and 625 mW limits', title: 'onsemi 2N3903, 2N3904 datasheet', url: 'https://www.onsemi.com/pdf/datasheet/2n3903-d.pdf' },
    ],
  },
  {
    type: '2n3906',
    name: '2N3906 PNP transistor',
    category: 'transistor',
    about: 'Works like an NPN turned over: pull its base (B) low and current goes from emitter (E) to collector (C), up to 200 mA.',
    words: ['pnp', 'transistor', 'bjt', 'bipolar', 'high side', 'bc557'],
    prefix: 'Q',
    pins: [
      BASE,
      { id: 'c', name: 'C (collector)', x: 1, y: 2, role: 'passive', about: 'The load goes between this pin and ground.' },
      { id: 'e', name: 'E (emitter)', x: 1, y: -2, role: 'passive', about: 'Usually on plus.' },
    ],
    props: [],
    symbol: [...bipolar, { line: [-0.2, -0.56, 0.33, -0.62, 0.15, -0.97], closed: true, fill: true }],
    body: to92(['e', 'b', 'c'], '2N3906'),
    facts: [
      ...facts(1, 'electrical', { Gain: '100 to 300 at 10 mA', 'Voltage left when it is on': '0.25 V at 10 mA' }),
      ...facts(1, 'limits', { 'Current through C': '200 mA', 'Voltage from E to C': '40 V', 'Voltage from B to E': '5 V', Heat: '625 mW' }),
      ...facts(1, 'package', { Package: 'TO-92. Flat side to you: E, B, C' }),
    ],
    page: 'https://www.onsemi.com/pdf/datasheet/2n3906-d.pdf',
    trust: 'checked',
    sources: [
      { for: 'saturation current 1.41 fA, gain 120', title: 'SPICE model values used by the simulator engine (Bredbord)' },
      { for: '200 mA and 625 mW limits', title: 'onsemi 2N3906 datasheet', url: 'https://www.onsemi.com/pdf/datasheet/2n3906-d.pdf' },
    ],
  },
  {
    type: 'irlz44n',
    name: 'IRLZ44N N-channel MOSFET',
    category: 'transistor',
    about: 'A strong switch: about 5 V on its gate (G) lets current go from drain (D) to source (S). Put it between the load and ground.',
    words: ['mosfet', 'nmos', 'n-channel', 'fet', 'logic level', 'power', 'motor'],
    prefix: 'Q',
    pins: [
      GATE,
      { id: 'd', name: 'D (drain)', x: 1, y: -2, role: 'passive', about: 'The load goes between the supply and this pin. The metal back is joined to it.' },
      { id: 's', name: 'S (source)', x: 1, y: 2, role: 'passive', about: 'Usually on ground.' },
    ],
    props: [],
    symbol: [...mosfet, ...nChannel],
    body: to220(['g', 'd', 's'], 'IRLZ44N'),
    facts: [
      ...facts(0, 'electrical', { 'Resistance when it is on': '25 mΩ at most with 5 V on the gate', 'Starts to conduct at': '1 to 2 V on the gate' }),
      ...facts(0, 'limits', { 'Voltage from D to S': '55 V', 'Voltage on the gate': '±16 V', Current: '47 A with a big heatsink' }),
      ...facts(0, 'package', { Package: 'TO-220. Print to you: G, D, S' }),
    ],
    page: 'https://www.infineon.com/dgdl/irlz44npbf.pdf?fileId=5546d462533600a40153567217c32725',
    trust: 'checked',
    sources: [{ for: '25 mΩ with 5 V on the gate, 55 V limit', title: 'Infineon IRLZ44N datasheet. The charge its gate needs is not simulated', url: 'https://www.infineon.com/dgdl/irlz44npbf.pdf?fileId=5546d462533600a40153567217c32725' }],
  },
  {
    type: 'irf9540',
    name: 'IRF9540 P-channel MOSFET',
    category: 'transistor',
    about: 'A strong switch for the plus side: pull its gate (G) about 10 V below its source (S) and current goes from S to D.',
    words: ['mosfet', 'pmos', 'p-channel', 'fet', 'high side', 'power', 'irf9540n'],
    prefix: 'Q',
    pins: [
      GATE,
      { id: 'd', name: 'D (drain)', x: 1, y: 2, role: 'passive', about: 'The load goes between this pin and ground. The metal back is joined to it.' },
      { id: 's', name: 'S (source)', x: 1, y: -2, role: 'passive', about: 'Usually on plus.' },
    ],
    props: [],
    symbol: [...mosfet, { line: [-0.4, 0, 1, 0, 1, -0.78] }, { line: [0.6, 0, 0.1, -0.22, 0.1, 0.22], closed: true, fill: true }],
    body: to220(['g', 'd', 's'], 'IRF9540'),
    facts: [
      ...facts(0, 'electrical', { 'Resistance when it is on': '0.2 Ω at most with 10 V on the gate', 'Starts to conduct at': '2 to 4 V between S and G' }),
      ...facts(0, 'limits', { 'Voltage from S to D': '100 V', 'Voltage on the gate': '±20 V', Current: '19 A with a big heatsink' }),
      ...facts(0, 'package', { Package: 'TO-220. Print to you: G, D, S' }),
    ],
    page: 'https://www.vishay.com/docs/91078/91078.pdf',
    trust: 'checked',
    sources: [
      { for: '0.2 Ω with 10 V on the gate, threshold 2 to 4 V, 100 V limit', title: 'Vishay IRF9540 datasheet (91078). The charge its gate needs is not simulated', url: 'https://www.vishay.com/docs/91078/91078.pdf' },
    ],
  },
  {
    type: '2n2222',
    name: '2N2222 NPN transistor (PN2222A)',
    category: 'transistor',
    about: 'Like the 2N3904 but stronger: a small current into its base (B) switches a load of up to 500 mA, such as a small motor.',
    words: ['npn', 'transistor', 'bjt', 'bipolar', 'switch', 'amplifier', 'pn2222', 'pn2222a', '2n2222a', 'relay'],
    prefix: 'Q',
    pins: [
      BASE,
      { id: 'c', name: 'C (collector)', x: 1, y: -2, role: 'passive', about: 'The load goes between the supply and this pin.' },
      { id: 'e', name: 'E (emitter)', x: 1, y: 2, role: 'passive', about: 'Usually on ground.' },
    ],
    props: [],
    symbol: [...bipolar, npn],
    trust: 'checked',
    sources: [
      { for: 'gain 150 and the shape of its curve', title: 'SPICE model values used by the simulator engine (Bredbord)' },
      { for: 'limits and legs', title: 'onsemi PN2222A datasheet. The P2N2222A has C and E the other way round, so look at the letters on yours', url: 'https://www.onsemi.com/download/data-sheet/pdf/pn2222a-d.pdf' },
    ],
    body: to92(['e', 'b', 'c'], 'PN2222A'),
    facts: [
      ...facts(1, 'electrical', { Gain: '100 to 300 at 150 mA', 'Voltage left when it is on': '0.3 V at 150 mA' }),
      ...facts(1, 'limits', { 'Current through C': '1 A for the PN2222A. Stay below 500 mA', 'Voltage from C to E': '40 V', 'Voltage from E to B': '6 V', Heat: '625 mW' }),
      ...facts(1, 'package', { Package: 'TO-92. Flat side to you: E, B, C' }),
    ],
    page: 'https://www.onsemi.com/download/data-sheet/pdf/pn2222a-d.pdf',
  },
  {
    type: '2n7000',
    name: '2N7000 N-channel MOSFET',
    category: 'transistor',
    about: 'A small switch worked by a voltage: about 5 V on its gate (G) lets up to 200 mA go from drain (D) to source (S).',
    words: ['mosfet', 'nmos', 'n-channel', 'fet', 'small', 'level shifter', 'bs170'],
    prefix: 'Q',
    pins: [
      GATE,
      { id: 'd', name: 'D (drain)', x: 1, y: -2, role: 'passive', about: 'The load goes between the supply and this pin.' },
      { id: 's', name: 'S (source)', x: 1, y: 2, role: 'passive', about: 'Usually on ground.' },
    ],
    props: [],
    symbol: [...mosfet, ...nChannel],
    trust: 'checked',
    sources: [{ for: 'threshold 2.1 V, 1.2 Ω with 10 V on the gate, and the limits', title: 'onsemi 2N7000 datasheet. The charge its gate needs is not simulated', url: 'https://www.onsemi.com/pdf/datasheet/nds7002a-d.pdf' }],
    body: to92(['s', 'g', 'd'], '2N7000'),
    facts: [
      ...facts(0, 'electrical', { 'Resistance when it is on': '1.2 Ω with 10 V on the gate (5 Ω at most)', 'Starts to conduct at': '0.8 to 3 V on the gate' }),
      ...facts(0, 'limits', { 'Voltage from D to S': '60 V', 'Voltage on the gate': '±20 V', Current: '200 mA', Heat: '400 mW' }),
      ...facts(0, 'package', { Package: 'TO-92. Flat side to you: S, G, D' }),
    ],
    page: 'https://www.onsemi.com/pdf/datasheet/nds7002a-d.pdf',
  },
  {
    type: 'irf520',
    name: 'IRF520 N-channel MOSFET',
    category: 'transistor',
    about: 'A strong switch that wants about 10 V on its gate (G). From a 5 V pin it opens only part of the way: use the IRLZ44N there.',
    words: ['mosfet', 'nmos', 'n-channel', 'fet', 'power', 'motor', 'irf520n'],
    prefix: 'Q',
    pins: [
      GATE,
      { id: 'd', name: 'D (drain)', x: 1, y: -2, role: 'passive', about: 'The load goes between the supply and this pin. The metal back is joined to it.' },
      { id: 's', name: 'S (source)', x: 1, y: 2, role: 'passive', about: 'Usually on ground.' },
    ],
    props: [],
    symbol: [...mosfet, ...nChannel],
    trust: 'checked',
    sources: [{ for: '0.27 Ω with 10 V on the gate, threshold 2 to 4 V, 100 V limit', title: 'Vishay IRF520 datasheet (91017). The charge its gate needs is not simulated', url: 'https://www.vishay.com/docs/91017/irf520.pdf' }],
    body: to220(['g', 'd', 's'], 'IRF520'),
    facts: [
      ...facts(0, 'electrical', { 'Resistance when it is on': '0.27 Ω at most with 10 V on the gate', 'Starts to conduct at': '2 to 4 V on the gate' }),
      ...facts(0, 'limits', { 'Voltage from D to S': '100 V', 'Voltage on the gate': '±20 V', Current: '9.2 A with a big heatsink' }),
      ...facts(0, 'package', { Package: 'TO-220. Print to you: G, D, S' }),
    ],
    page: 'https://www.vishay.com/docs/91017/irf520.pdf',
  },
];
