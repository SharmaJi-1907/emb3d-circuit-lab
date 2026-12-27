// Transistors: bipolar ones for small currents, MOSFETs for big ones.
import type { PartDef, Shape } from '@anu/contract';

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

export const transistors: readonly PartDef[] = [
  {
    type: '2n3904',
    name: '2N3904 NPN transistor',
    category: 'transistor',
    about: 'A small current into its base (B) lets a bigger one go from collector (C) to emitter (E), up to 200 mA.',
    words: ['npn', 'transistor', 'bjt', 'bipolar', 'switch', 'amplifier', 'bc547', '2n2222'],
    prefix: 'Q',
    pins: [
      { id: 'b', name: 'B (base)', x: -2, y: 0 },
      { id: 'c', name: 'C (collector)', x: 1, y: -2 },
      { id: 'e', name: 'E (emitter)', x: 1, y: 2 },
    ],
    props: [],
    symbol: [...bipolar, { line: [0.85, 1.12, 0.32, 1.06, 0.5, 0.71], closed: true, fill: true }],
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
      { id: 'b', name: 'B (base)', x: -2, y: 0 },
      { id: 'c', name: 'C (collector)', x: 1, y: 2 },
      { id: 'e', name: 'E (emitter)', x: 1, y: -2 },
    ],
    props: [],
    symbol: [...bipolar, { line: [-0.2, -0.56, 0.33, -0.62, 0.15, -0.97], closed: true, fill: true }],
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
      { id: 'g', name: 'G (gate)', x: -2, y: 0 },
      { id: 'd', name: 'D (drain)', x: 1, y: -2 },
      { id: 's', name: 'S (source)', x: 1, y: 2 },
    ],
    props: [],
    symbol: [...mosfet, { line: [-0.4, 0, 1, 0, 1, 0.78] }, { line: [-0.35, 0, 0.15, -0.22, 0.15, 0.22], closed: true, fill: true }],
    trust: 'checked',
    sources: [{ for: '25 mΩ with 5 V on the gate, 55 V limit', title: 'Infineon IRLZ44N datasheet. The charge its gate needs is not simulated' }],
  },
  {
    type: 'irf9540',
    name: 'IRF9540 P-channel MOSFET',
    category: 'transistor',
    about: 'A strong switch for the plus side: pull its gate (G) about 10 V below its source (S) and current goes from S to D.',
    words: ['mosfet', 'pmos', 'p-channel', 'fet', 'high side', 'power', 'irf9540n'],
    prefix: 'Q',
    pins: [
      { id: 'g', name: 'G (gate)', x: -2, y: 0 },
      { id: 'd', name: 'D (drain)', x: 1, y: 2 },
      { id: 's', name: 'S (source)', x: 1, y: -2 },
    ],
    props: [],
    symbol: [...mosfet, { line: [-0.4, 0, 1, 0, 1, -0.78] }, { line: [0.6, 0, 0.1, -0.22, 0.1, 0.22], closed: true, fill: true }],
    trust: 'checked',
    sources: [
      { for: '0.2 Ω with 10 V on the gate, threshold 2 to 4 V, 100 V limit', title: 'Vishay IRF9540 datasheet (91078). The charge its gate needs is not simulated', url: 'https://www.vishay.com/docs/91078/91078.pdf' },
    ],
  },
];
