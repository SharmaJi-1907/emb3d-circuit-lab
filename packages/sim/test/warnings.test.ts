import type { Warning } from '@anu/contract';
import { defOf } from '@anu/parts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Lab, type Row } from './helpers.ts';

// Four seconds of a circuit that is hard work take longer than usual on a busy computer.
vi.setConfig({ testTimeout: 30_000 });
beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

const supply = (volts: number, limit = 1): Row[] => [['V', 'battery', 'vcc 0', { volts, limit }], ['G', 'ground', '0']];
const square = (hz: number): Row => ['S', 'generator', 'g 0', { wave: 'square', hz, volts: 2.5, offset: 2.5 }];
const blinkingLed: Row[] = [square(2), ['G', 'ground', '0'], ['R', 'resistor', 'g a', { ohms: 10 }], ['D', 'led', 'a 0']];
const coil = (diode: boolean): Row[] => [
  ...supply(12),
  square(200),
  ['M', 'irlz44n', 'g d 0'],
  ['L', 'inductor', 'vcc d', { henries: 0.01, ohms: 24 }],
  ...(diode ? [['D', '1n4007', 'd vcc'] as Row] : []),
];

const second = (volts: number): Row => ['V2', 'battery', 'hi 0', { volts }];
/** One inverter of six at work, the inputs of the others on ground as they should be. */
const inverter = (pins: string, type = '74hc04'): Row => ['U', type, `${pins} 0 - 0 - 0 - 0 - 0 - 0 vcc`];
/** Half the supply on `in`. */
const half: Row[] = [['RA', 'resistor', 'vcc in', { ohms: 10_000 }], ['RB', 'resistor', 'in 0', { ohms: 10_000 }]];
/** One half of an LM358 that gives out what comes in. */
const follower = (from: string, type = 'lm358'): Row => ['U', type, `out out ${from} 0 - - - vcc`];
/** A part with its pins on the nets named in `wires`, and nothing on the others. */
const wired = (id: string, type: string, wires: Record<string, string>): Row => [id, type, defOf(type)!.pins.map((pin) => wires[pin.id] ?? '-').join(' ')];
/** The pins of an Uno, each on its net or on nothing. */
const uno = (nets: Record<string, string>): string => wired('U', 'arduino-uno', nets)[2];

/** An LCD on `vcc` with nothing to do. */
const lcd = (wires: Record<string, string>): Row => wired('L', 'lcd-1602', { vss: '0', vdd: 'vcc', rs: '0', rw: '0', e: '0', d4: '0', d5: '0', d6: '0', d7: '0', ...wires });
/** One that is on, with its contact on `no`. */
const relay = wired('K', 'relay-module', { in: 'vcc', vcc: 'vcc', gnd: '0', com: 'vcc', no: 'no' });

/** Six inverters with their outputs high, and a load on five of them. */
const ALL_HIGH: Row = ['U', '74hc04', '0 y1 0 y2 0 y3 0 y4 0 y5 0 - 0 vcc'];
const loads = (ohms: number): Row[] => [1, 2, 3, 4, 5].map((n) => [`R${n}`, 'resistor', `y${n} 0`, { ohms }]);
const G: Row = ['G', 'ground', '0'];

/** Every kind of trouble: what must be listed after one second, and the same circuit put right, which must be calm. */
const cases: Record<string, { bad: Row[]; says: string[]; good: Row[] }> = {
  'a short circuit': {
    bad: [...supply(9), ['W', 'ammeter', 'vcc 0']],
    says: ['short-circuit V'],
    good: [...supply(9), ['R', 'resistor', 'vcc 0', { ohms: 1000 }]],
  },
  'plus and minus on one net': { bad: [['V', 'battery', '0 0'], ['G', 'ground', '0']], says: ['short-circuit V'], good: [...supply(9), ['R', 'resistor', 'vcc 0']] },
  'an LED without a resistor': {
    bad: [...supply(9, 10), ['D', 'led', 'vcc 0']],
    says: ['led-no-resistor D'],
    good: [...supply(9), ['R', 'resistor', 'vcc a', { ohms: 470 }], ['D', 'led', 'a 0']],
  },
  'two LEDs without resistors, listed once': { bad: [...supply(4, 10), ['D1', 'led', 'vcc 0'], ['D2', 'led', 'vcc 0']], says: ['led-no-resistor D1 D2'], good: [...supply(1.5), ['D1', 'led', 'vcc 0'], ['D2', 'led', 'vcc 0']] },
  'an LED the wrong way round': {
    bad: [...supply(9), ['R', 'resistor', 'vcc a', { ohms: 470 }], ['D', 'led', '0 a']],
    says: ['led-backwards D'],
    good: [...supply(9), ['R', 'resistor', 'vcc a', { ohms: 470 }], ['D', 'led', 'a 0']],
  },
  'a resistor that gets too hot': { bad: [...supply(9), ['R', 'resistor', 'vcc 0', { ohms: 100 }]], says: ['too-hot R'], good: [...supply(9), ['R', 'resistor', 'vcc 0', { ohms: 1000 }]] },
  'a 7805 that gets too hot': {
    bad: [...supply(20), ['U', '7805', 'vcc 0 o'], ['R1', 'resistor', 'o 0', { ohms: 25 }], ['R2', 'resistor', 'o 0', { ohms: 200 }]],
    says: ['too-hot U R1'],
    good: [...supply(9), ['U', '7805', 'vcc 0 o'], ['R1', 'resistor', 'o 0', { ohms: 200 }]],
  },
  'a supply at its limit': { bad: [...supply(9, 0.01), ['R', 'resistor', 'vcc 0', { ohms: 470 }]], says: ['supply-limit V'], good: [...supply(9, 0.1), ['R', 'resistor', 'vcc 0', { ohms: 470 }]] },
  'loose pins': { bad: [...supply(9), ['R1', 'resistor', 'vcc -'], ['R2', 'resistor', 'vcc 0']], says: ['not-connected R1'], good: [...supply(9), ['R1', 'resistor', 'vcc 0'], ['R2', 'resistor', 'vcc 0']] },
  'a coil without a diode': { bad: coil(false), says: ['voltage-spike M L'], good: coil(true) },
  'a coil cut off by a transistor': {
    bad: [...supply(12), square(200), ['RB', 'resistor', 'g b'], ['Q', '2n3904', 'b d 0'], ['L', 'inductor', 'vcc d', { henries: 0.01, ohms: 240 }]],
    says: ['voltage-spike L'],
    good: [...supply(12), square(200), ['RB', 'resistor', 'g b'], ['Q', '2n3904', 'b d 0'], ['L', 'inductor', 'vcc d', { henries: 0.01, ohms: 240 }], ['D', '1n4007', 'd vcc']],
  },
  'an electrolytic capacitor the wrong way round': {
    bad: [...supply(9), ['R', 'resistor', 'vcc a'], ['C', 'capacitor-polarised', '0 a']],
    says: ['capacitor-backwards C'],
    good: [...supply(9), ['R', 'resistor', 'vcc a'], ['C', 'capacitor-polarised', 'a 0']],
  },
  'a base with hardly any resistor': { bad: [...supply(5, 10), ['RB', 'resistor', 'vcc b', { ohms: 10 }], ['Q', '2n3904', 'b c 0'], ['R', 'resistor', 'vcc c']], says: ['too-hot RB', 'base-no-resistor Q'], good: [...supply(5), ['RB', 'resistor', 'vcc b'], ['Q', '2n3904', 'b c 0'], ['R', 'resistor', 'vcc c']] },
  'a chip on too many volts': { bad: [...supply(9), ['U', '74hc04', '0 - 0 - 0 - 0 - 0 - 0 - 0 vcc']], says: ['too-much-volts U'], good: [...supply(5), ['U', '74hc04', '0 - 0 - 0 - 0 - 0 - 0 - 0 vcc']] },
  'a chip the wrong way round': { bad: [...supply(5), ['U', '74hc04', '0 - 0 - 0 - vcc - 0 - 0 - 0 0']], says: ['supply-backwards U'], good: [...supply(5), ['U', '74hc04', '0 - 0 - 0 - 0 - 0 - 0 - 0 vcc']] },
  'a chip with an open input': { bad: [...supply(5), ['U', '74hc04', '- - 0 - 0 - 0 - 0 - 0 - 0 vcc']], says: ['input-open U'], good: [...supply(5), ['U', '74hc04', '0 - 0 - 0 - 0 - 0 - 0 - 0 vcc']] },
  'two outputs on one wire': { bad: [...supply(5), ['U', '74hc04', '0 y vcc y 0 - 0 - 0 - 0 - 0 vcc']], says: ['outputs-clash U'], good: [...supply(5), ['U', '74hc04', '0 y vcc z 0 - 0 - 0 - 0 - 0 vcc']] },
  'a MOSFET gate on too many volts': { bad: [...supply(24), ['M', 'irlz44n', 'vcc d 0'], ['R', 'resistor', 'vcc d', { ohms: 10_000 }]], says: ['too-much-volts M'], good: [...supply(10), ['M', 'irlz44n', 'vcc d 0'], ['R', 'resistor', 'vcc d', { ohms: 10_000 }]] },
  'a transistor on too many volts': { bad: [...supply(60), ['Q', '2n3904', '0 c 0'], ['R', 'resistor', 'vcc c', { ohms: 100_000 }]], says: ['too-much-volts Q'], good: [...supply(12), ['Q', '2n3904', '0 c 0'], ['R', 'resistor', 'vcc c', { ohms: 100_000 }]] },
  'a 7805 on too many volts': { bad: [...supply(38), ['U', '7805', 'vcc 0 o'], ['R', 'resistor', 'o 0', { ohms: 10_000 }]], says: ['too-much-volts U'], good: [...supply(9), ['U', '7805', 'vcc 0 o'], ['R', 'resistor', 'o 0', { ohms: 10_000 }]] },
  'a 7805 on too few volts': { bad: [...supply(5), ['U', '7805', 'vcc 0 o'], ['R', 'resistor', 'o 0']], says: ['low-supply U'], good: [...supply(9), ['U', '7805', 'vcc 0 o'], ['R', 'resistor', 'o 0']] },
  'a 555 on too many volts': { bad: [...supply(17), ['U', '555', '0 0 - vcc c 0 - vcc']], says: ['too-much-volts U'], good: [...supply(12), ['U', '555', '0 0 - vcc c 0 - vcc']] },
  'a motor on too many volts': { bad: [...supply(12), ['M', 'motor-dc', 'vcc 0']], says: ['too-much-volts M'], good: [...supply(6), ['M', 'motor-dc', 'vcc 0']] },
  // D66: the six that had no test.
  'a chip output with too heavy a load': { bad: [...supply(5), inverter('0 y'), ['R', 'resistor', 'y 0', { ohms: 47 }]], says: ['output-overload U'], good: [...supply(5), inverter('0 y'), ['R', 'resistor', 'y 0']] },
  'a transistor that carries too much': {
    bad: [...supply(3, 5), ['RB', 'resistor', 'vcc b', { ohms: 220 }], ['Q', '2n3904', 'b c 0'], ['RC', 'resistor', 'vcc c', { ohms: 4.7 }]],
    says: ['too-hot RC', 'transistor-overload Q'],
    good: [...supply(3, 5), ['RB', 'resistor', 'vcc b', { ohms: 220 }], ['Q', '2n3904', 'b c 0'], ['RC', 'resistor', 'vcc c', { ohms: 100 }]],
  },
  'an op-amp output at its limit': { bad: [...supply(12), ...half, follower('in'), ['RL', 'resistor', 'out 0', { ohms: 10 }]], says: ['output-limit U'], good: [...supply(12), ...half, follower('in'), ['RL', 'resistor', 'out 0', { ohms: 10_000 }]] },
  'both inputs of an op-amp too near its supply': {
    bad: [...supply(12), ['RA', 'resistor', 'vcc m'], ['RB', 'resistor', 'm 0', { ohms: 100_000 }], ['U', 'lm358', 'out m vcc 0 - - - vcc'], ['RL', 'resistor', 'out 0', { ohms: 10_000 }]],
    says: ['input-range U'],
    good: [...supply(12), ['RA', 'resistor', 'vcc m'], ['RB', 'resistor', 'm 0'], ['U', 'lm358', 'out m vcc 0 - - - vcc'], ['RL', 'resistor', 'out 0', { ohms: 10_000 }]],
  },
  'three inverters in a ring': { bad: [...supply(5), ['U', '74hc04', 'a b b c c a 0 - 0 - 0 - 0 vcc']], says: ['not-settling'], good: [...supply(5), ['U', '74hc04', '0 b b c c a 0 - 0 - 0 - 0 vcc']] },
  'a chip whose power is switched off': {
    bad: [...supply(5), ['S', 'switch', 'vcc p', { closed: false }], ['U', '74hc04', '0 y 0 - 0 - 0 - 0 - 0 - 0 p'], ['R', 'resistor', 'y 0']],
    says: ['no-power U'],
    good: [...supply(5), ['S', 'switch', 'vcc p', { closed: true }], ['U', '74hc04', '0 y 0 - 0 - 0 - 0 - 0 - 0 p'], ['R', 'resistor', 'y 0']],
  },
  // D74: mistakes that got no warning.
  'a voltmeter in series': {
    bad: [...supply(9), ['VM', 'voltmeter', 'vcc a'], ['R', 'resistor', 'a k', { ohms: 470 }], ['D', 'led', 'k 0']],
    says: ['meter-in-series VM'],
    good: [...supply(9), ['VM', 'voltmeter', 'vcc k'], ['R', 'resistor', 'vcc k', { ohms: 470 }], ['D', 'led', 'k 0']],
  },
  'a MOSFET gate with nothing to hold it': {
    bad: [...supply(9), ['B', 'push-button', 'vcc g'], ['M', 'irlz44n', 'g d 0'], ['R', 'resistor', 'vcc a', { ohms: 470 }], ['D', 'led', 'a d']],
    says: ['gate-open M'],
    good: [...supply(9), ['B', 'push-button', 'vcc g'], ['RG', 'resistor', 'g 0', { ohms: 10_000 }], ['M', 'irlz44n', 'g d 0'], ['R', 'resistor', 'vcc a', { ohms: 470 }], ['D', 'led', 'a d']],
  },
  'an op-amp with its output on its + input': { bad: [...supply(12), ...half, ['U', 'lm358', 'out in out 0 - - - vcc'], ['RL', 'resistor', 'out 0', { ohms: 10_000 }]], says: ['feedback-on-plus U'], good: [...supply(12), ...half, follower('in'), ['RL', 'resistor', 'out 0', { ohms: 10_000 }]] },
  'a 7805 with IN and OUT swapped': { bad: [...supply(9), ['U', '7805', 'o 0 vcc'], ['R', 'resistor', 'o 0']], says: ['regulator-backwards U'], good: [...supply(9), ['U', '7805', 'vcc 0 o'], ['R', 'resistor', 'o 0']] },
  'a 7805 with IN and GND swapped': { bad: [...supply(9), ['U', '7805', '0 vcc o'], ['R', 'resistor', 'o 0']], says: ['regulator-backwards U'], good: [...supply(9), ['U', '7805', 'vcc 0 o'], ['R', 'resistor', 'o 0']] },
  'a logic input above the supply of its chip': { bad: [...supply(5), second(9), inverter('hi y'), ['R', 'resistor', 'y 0']], says: ['input-over-supply U'], good: [...supply(5), second(5), inverter('hi y'), ['R', 'resistor', 'y 0']] },
  'a logic input below ground': { bad: [...supply(5), ['V2', 'battery', '0 hi', { volts: 3 }], inverter('hi y'), ['R', 'resistor', 'y 0']], says: ['input-over-supply U'], good: [...supply(5), second(3), inverter('hi y'), ['R', 'resistor', 'y 0']] },
  'an op-amp input above its supply': { bad: [...supply(5), second(9), follower('hi'), ['RL', 'resistor', 'out 0', { ohms: 10_000 }]], says: ['input-range U'], good: [...supply(5), second(2), follower('hi'), ['RL', 'resistor', 'out 0', { ohms: 10_000 }]] },
  'an op-amp input below ground': { bad: [...supply(5), ['V2', 'battery', '0 hi', { volts: 3 }], follower('hi'), ['RL', 'resistor', 'out 0', { ohms: 10_000 }]], says: ['input-over-supply U'], good: [...supply(5), second(2), follower('hi'), ['RL', 'resistor', 'out 0', { ohms: 10_000 }]] },
  'a board pin above the 5 V of the board': { bad: [second(9), ['G', 'ground', '0'], ['U', 'arduino-uno', uno({ d2: 'hi', gnd1: '0' })]], says: ['input-over-supply U'], good: [second(5), ['G', 'ground', '0'], ['U', 'arduino-uno', uno({ d2: 'hi', gnd1: '0' })]] },
  // The parts with something inside them.
  'a DS18B20 without its resistor': {
    bad: [...supply(5), ['U', 'arduino-uno', uno({ d2: 'dq', gnd1: '0' })], ['T', 'ds18b20', '0 dq vcc']],
    says: ['pull-up-missing T'],
    good: [...supply(5), ['U', 'arduino-uno', uno({ d2: 'dq', gnd1: '0' })], ['T', 'ds18b20', '0 dq vcc'], ['R', 'resistor', 'dq vcc', { ohms: 4700 }]],
  },
  'an LCD with too little contrast': { bad: [...supply(5), lcd({ v0: 'vcc' })], says: ['lcd-contrast L'], good: [...supply(5), lcd({ v0: '0' })] },
  'an LCD with an open wire': { bad: [...supply(5), lcd({ v0: '0', e: '-' })], says: ['not-connected L'], good: [...supply(5), lcd({ v0: '0' })] },
  'the contacts of a relay with too much current': {
    bad: [...supply(5, 10), relay, ['R', 'resistor', 'no 0', { ohms: 2 }]],
    says: ['too-hot R', 'relay-overload K'],
    good: [...supply(5, 10), relay, ['R', 'resistor', 'no 0', { ohms: 1000 }]],
  },
  'a colour LED without resistors': {
    bad: [...supply(5, 10), wired('D', 'led-rgb', { r: 'vcc', common: '0' })],
    says: ['led-no-resistor D'],
    good: [...supply(5), wired('D', 'led-rgb', { r: 'a', common: '0' }), ['R', 'resistor', 'vcc a', { ohms: 470 }]],
  },
  'a servo without its ground wire': { bad: [...supply(5), wired('S', 'servo', { vcc: 'vcc', signal: '0' })], says: ['no-power S'], good: [...supply(5), wired('S', 'servo', { vcc: 'vcc', gnd: '0', signal: '0' })] },
  'a servo on too many volts': { bad: [...supply(9), wired('S', 'servo', { vcc: 'vcc', gnd: '0', signal: '0' })], says: ['too-much-volts S'], good: [...supply(5), wired('S', 'servo', { vcc: 'vcc', gnd: '0', signal: '0' })] },
  'a screen the wrong way round': { bad: [...supply(5), wired('O', 'oled-ssd1306', { gnd: 'vcc', vcc: '0', scl: '0', sda: '0' })], says: ['supply-backwards O'], good: [...supply(5), wired('O', 'oled-ssd1306', { gnd: '0', vcc: 'vcc', scl: 'vcc', sda: 'vcc' })] },
  'the 3.3 V pin of a board joined to its ground': { bad: [G, ['U', 'arduino-uno', uno({ '3v3': '0', gnd1: '0' })]], says: ['short-circuit U', 'board-3v3 U', 'low-supply U'], good: [G, ['U', 'arduino-uno', uno({ '3v3': 'v3', gnd1: '0' })], ['R', 'resistor', 'v3 0', { ohms: 1000 }]] },
  'a battery the wrong way round on the 3.3 V pin of a board': { bad: [G, ['U', 'arduino-uno', uno({ '3v3': 'v3', gnd1: '0' })], ['V', 'battery', '0 v3', { volts: 9 }]], says: ['supply-backwards U'], good: [G, ['U', 'arduino-uno', uno({ '3v3': 'v3', gnd1: '0' })], ['R', 'resistor', 'v3 0', { ohms: 1000 }]] },
  'a relay on a transistor without a diode': {
    bad: [...supply(5), ['S', 'generator', 'g 0', { wave: 'square', hz: 5, volts: 2.5, offset: 2.5 }], ['RB', 'resistor', 'g b', { ohms: 1000 }], ['Q', '2n2222', 'b c 0'], wired('K', 'relay', { coil1: 'vcc', coil2: 'c' })],
    says: ['voltage-spike Q K'],
    good: [...supply(5), ['S', 'generator', 'g 0', { wave: 'square', hz: 5, volts: 2.5, offset: 2.5 }], ['RB', 'resistor', 'g b', { ohms: 1000 }], ['Q', '2n2222', 'b c 0'], wired('K', 'relay', { coil1: 'vcc', coil2: 'c' }), ['D', '1n4007', 'c vcc']],
  },
  'a motor on a MOSFET without a diode': { bad: [...supply(5), ['Q', 'irlz44n', 'vcc c 0'], ['M', 'motor-dc', 'vcc c']], says: ['voltage-spike Q M'], good: [...supply(5), ['Q', 'irlz44n', 'vcc c 0'], ['M', 'motor-dc', 'vcc c'], ['D', '1n4007', 'c vcc']] },
  'an LD1117V33 on too many volts': { bad: [...supply(18), ['U', 'ld1117v33', 'vcc 0 o'], ['R', 'resistor', 'o 0', { ohms: 10_000 }]], says: ['too-much-volts U'], good: [...supply(9), ['U', 'ld1117v33', 'vcc 0 o'], ['R', 'resistor', 'o 0', { ohms: 10_000 }]] },
  'a ULN2003A with too many volts at an output': { bad: [...supply(60), wired('U', 'uln2003a', { in1: '0', gnd: '0', out1: 'o' }), ['R', 'resistor', 'vcc o', { ohms: 100_000 }]], says: ['too-much-volts U'], good: [...supply(12), wired('U', 'uln2003a', { in1: '0', gnd: '0', out1: 'o' }), ['R', 'resistor', 'vcc o', { ohms: 100_000 }]] },
  'an L293D on too many volts': { bad: [...supply(5), second(40), wired('U', 'l293d', { en12: '0', '1a': '0', '2a': '0', gnd1: '0', vcc1: 'vcc', vcc2: 'hi' })], says: ['too-much-volts U'], good: [...supply(5), second(12), wired('U', 'l293d', { en12: '0', '1a': '0', '2a': '0', gnd1: '0', vcc1: 'vcc', vcc2: 'hi' })] },
  'a diode with too many volts the wrong way round': { bad: [...supply(60), ['D', '1n5819', '0 vcc']], says: ['too-much-volts D'], good: [...supply(12), ['D', '1n5819', '0 vcc']] },
  'a speaker straight on a supply': { bad: [...supply(3, 5), ['L', 'speaker', 'vcc 0']], says: ['too-hot L'], good: [...supply(5, 5), ['R', 'resistor', 'vcc a', { ohms: 220 }], ['L', 'speaker', 'a 0']] },
  'a small MOSFET that carries too much': { bad: [...supply(5), ['M', '2n7000', 'vcc d 0'], ['R', 'resistor', 'vcc d', { ohms: 15 }]], says: ['too-hot R', 'transistor-overload M'], good: [...supply(5), ['M', '2n7000', 'vcc d 0'], ['R', 'resistor', 'vcc d', { ohms: 220 }]] },
  // Each output stays under its own 25 mA, and all of them together do not stay under the 50 mA of the chip.
  'a 74HC chip whose outputs give too much together': { bad: [...supply(5), ALL_HIGH, ...loads(220)], says: ['output-overload U'], good: [...supply(5), ALL_HIGH, ...loads(1000)] },
  'a 74LS output that takes too much': { bad: [...supply(5), inverter('vcc y', '74ls04'), ['R', 'resistor', 'vcc y', { ohms: 220 }]], says: ['output-heavy U'], good: [...supply(5), inverter('vcc y', '74ls04'), ['R', 'resistor', 'vcc y', { ohms: 1000 }]] },
  'a relay on a ULN2003A with its COM open': { bad: [...supply(5), wired('U', 'uln2003a', { in1: 'vcc', gnd: '0', out1: 'c' }), wired('K', 'relay', { coil1: 'vcc', coil2: 'c' })], says: ['voltage-spike U K'], good: [...supply(5), wired('U', 'uln2003a', { in1: 'vcc', gnd: '0', out1: 'c', com: 'vcc' }), wired('K', 'relay', { coil1: 'vcc', coil2: 'c' })] },
  'a relay module with + and − swapped': { bad: [...supply(5), wired('K', 'relay-module', { in: '0', vcc: '0', gnd: 'vcc' })], says: ['supply-backwards K'], good: [...supply(5), wired('K', 'relay-module', { in: '0', vcc: 'vcc', gnd: '0' })] },
  'a relay module with 9 V on S': { bad: [...supply(5), second(9), wired('K', 'relay-module', { in: 'hi', vcc: 'vcc', gnd: '0' })], says: ['input-over-supply K'], good: [...supply(5), second(5), wired('K', 'relay-module', { in: 'hi', vcc: 'vcc', gnd: '0' })] },
  'a base far below its emitter': { bad: [...supply(5), ['V2', 'battery', '0 b', { volts: 9 }], ['Q', '2n3904', 'b c 0'], ['R', 'resistor', 'vcc c', { ohms: 1000 }]], says: ['too-much-volts Q'], good: [...supply(5), ['V2', 'battery', '0 b', { volts: 3 }], ['Q', '2n3904', 'b c 0'], ['R', 'resistor', 'vcc c', { ohms: 1000 }]] },
  'a PNP base far above its emitter': { bad: [...supply(5), second(12), ['Q', '2n3906', 'hi c vcc'], ['R', 'resistor', 'c 0', { ohms: 1000 }]], says: ['too-much-volts Q'], good: [...supply(5), second(9), ['Q', '2n3906', 'hi c vcc'], ['R', 'resistor', 'c 0', { ohms: 1000 }]] },
  'a TL072 on too few volts': { bad: [...supply(3), second(2), follower('hi', 'tl072'), ['RL', 'resistor', 'out 0', { ohms: 10_000 }]], says: ['low-supply U'], good: [...supply(5), second(3.3), follower('hi', 'tl072'), ['RL', 'resistor', 'out 0', { ohms: 10_000 }]] },
  'a battery without a ground': { bad: [['V', 'battery-aa', 'vcc 0'], ['R', 'resistor', 'vcc 0', { ohms: 1000 }]], says: ['no-ground V'], good: [['V', 'battery-aa', 'vcc 0'], ['G', 'ground', '0'], ['R', 'resistor', 'vcc 0', { ohms: 1000 }]] },
};

describe.each(Object.entries(cases))('%s', (_, { bad, says, good }) => {
  it('is listed, without flicker, and goes away when it is put right', () => {
    const lab = new Lab(bad).run(1);
    expect(lab.warnings).toEqual(says);
    const from = lab.frames.length;
    lab.run(1);
    expect(new Set(lab.frames.slice(from).map((f) => JSON.stringify(f.warnings))).size).toBe(1);
    lab.load(good).run(3);
    expect(lab.warnings).toEqual([]);
  });
});

it('still lists a voltage spike after a pause, until the circuit is put right', () => {
  const lab = new Lab(coil(false)).run(1);
  lab.tell({ type: 'pause' });
  expect(lab.warnings).toEqual(['voltage-spike M L']);
  lab.load(coil(true));
  expect(lab.warnings).toEqual([]);
});

it('does not flicker while an LED blinks twice a second', () => {
  const lab = new Lab(blinkingLed).run(1);
  const from = lab.frames.length;
  lab.run(3);
  for (const f of lab.frames.slice(from)) expect(f.warnings.map((w) => w.code)).toEqual(['led-no-resistor']);
});

it('says at once what is wrong while it is paused', () => {
  const lab = new Lab([['V', 'battery', 'vcc 0', { volts: 9 }], ['D', 'led', 'vcc 0'], ['R', 'resistor', 'vcc -']]);
  expect(lab.warnings).toEqual(['led-no-resistor D', 'no-ground V', 'not-connected R']);
});

it('forgets what was wrong with a part that has been taken away', () => {
  const lab = new Lab([...supply(9, 10), ['D', 'led', 'vcc 0'], ['R', 'resistor', 'vcc 0']]).run(1);
  expect(lab.warnings).toEqual(['led-no-resistor D']);
  lab.load([...supply(9, 10), ['R', 'resistor', 'vcc 0']]);
  lab.run(0.02);
  expect(lab.warnings).toEqual([]);
});

it('does not take a surge for trouble: a capacitor that fills and a motor that starts', () => {
  const lab = new Lab([...supply(9), ['R', 'resistor', 'vcc a', { ohms: 100 }], ['C', 'capacitor-polarised', 'a 0', { farads: 470e-6 }], ['RL', 'resistor', 'a 0', { ohms: 10_000 }], ['M', 'motor-dc', 'vcc 0']]).run(2);
  expect(new Set(lab.frames.flatMap((f) => f.warnings.map((w) => w.code)))).toEqual(new Set());
});

it('does not call an LED on alternating voltage backwards', () => {
  const lab = new Lab([['S', 'generator', 'g 0', { hz: 50, volts: 5 }], ['G', 'ground', '0'], ['R', 'resistor', 'g a', { ohms: 470 }], ['D', 'led', 'a 0']]).run(2);
  expect(lab.warnings).toEqual([]);
});

it('does not take a coil and a capacitor in resonance for a spike: nothing is cut off', () => {
  const lab = new Lab([['S', 'generator', 'g 0', { hz: 1592, volts: 5 }], ['G', 'ground', '0'], ['L', 'inductor', 'g a', { henries: 0.1, ohms: 10 }], ['C', 'capacitor', 'a 0', { farads: 100e-9 }]]).run(1);
  expect(Math.max(...lab.frames.map((f) => Math.abs(f.volts[lab.net('a')]!)))).toBeGreaterThan(60);
  expect(lab.warnings).toEqual([]);
});

it('does not call one of two LEDs in opposite directions backwards: one of them has to be dark', () => {
  const lab = new Lab([...supply(9), ['R', 'resistor', 'vcc a', { ohms: 470 }], ['D1', 'led', 'a 0'], ['D2', 'led', '0 a']]).run(1);
  expect(lab.warnings).toEqual([]);
});

it('gives advice for an LED that works at every supply voltage', () => {
  // 100 Ω for each volt.
  for (const volts of [5, 9, 12, 24]) {
    const lab = new Lab([...supply(volts), ['R', 'resistor', 'vcc a', { ohms: 100 * volts }], ['D', 'led', 'a 0']]).run(1);
    expect(lab.warnings).toEqual([]);
    expect(lab.glow('D')).toBeGreaterThan(0.4);
  }
});

it('says how bright an LED is also while a slow wave holds it backwards', () => {
  const lab = new Lab([['S', 'generator', 'g 0', { hz: 1, volts: 5 }], ['G', 'ground', '0'], ['R', 'resistor', 'g a', { ohms: 470 }], ['D', 'led', 'a 0']]).run(2);
  for (const f of lab.frames) expect(f.glow.every((v) => v >= 0 && v <= 1)).toBe(true);
});

it('writes each one as two plain sentences: what is wrong and what to do', () => {
  const seen = new Map<string, Warning>();
  for (const { bad } of Object.values(cases)) {
    const lab = new Lab(bad).run(1);
    lab.tell({ type: 'pause' });
    for (const w of lab.frame.warnings) seen.set(w.code, w);
  }
  expect(seen.size).toBeGreaterThan(12);
  for (const { code, text } of seen.values()) {
    expect(text.split(/[.] (?=[A-Z])/).length, code).toBe(2);
    expect(text, code).toMatch(/^[A-Z].*\.$/);
    expect(text.length, code).toBeLessThan(190);
  }
});

it('says that a MOSFET gate floats once its button is let go', () => {
  const lab = new Lab([...supply(9), ['B', 'push-button', 'vcc g'], ['RG', 'resistor', 'g 0', { ohms: 10_000 }], ['M', 'irlz44n', 'g d 0'], ['R', 'resistor', 'vcc a', { ohms: 470 }], ['D', 'led', 'a d']]).run(0.5);
  lab.tell({ type: 'press', part: 'B', down: true });
  lab.run(0.5);
  lab.tell({ type: 'press', part: 'B', down: false });
  lab.run(0.5);
  expect(lab.warnings).toEqual([]);
  expect(lab.glow('D')).toBeLessThan(0.01);
  lab.load([...supply(9), ['B', 'push-button', 'vcc g'], ['M', 'irlz44n', 'g d 0'], ['R', 'resistor', 'vcc a', { ohms: 470 }], ['D', 'led', 'a d']]);
  lab.tell({ type: 'press', part: 'B', down: true });
  lab.run(0.5);
  expect(lab.warnings).toEqual([]);
  lab.tell({ type: 'press', part: 'B', down: false });
  lab.run(0.5);
  expect(lab.warnings).toEqual(['gate-open M']);
  // The charge stays on the gate, as it would.
  expect(lab.glow('D')).toBeGreaterThan(0.4);
});

it('does not take a voltmeter for one in series when it is across what it measures', () => {
  const circuits: Row[][] = [
    // A battery with nothing on it.
    [...supply(9), ['VM', 'voltmeter', 'vcc 0']],
    // A capacitor that keeps its charge.
    [...supply(9), ['B', 'push-button', 'vcc a'], ['C', 'capacitor', 'a 0'], ['VM', 'voltmeter', 'a 0']],
    // The middle pin of a potentiometer, and the output of a chip.
    [...supply(9), ['P', 'potentiometer', 'vcc w 0'], ['VM', 'voltmeter', 'w 0']],
    [...supply(5), inverter('0 y'), ['VM', 'voltmeter', 'y 0']],
    // A resistor on its own, to see that it has no voltage.
    [...supply(9), ['R1', 'resistor', 'vcc 0'], ['R2', 'resistor', 'a b'], ['VM', 'voltmeter', 'a b']],
  ];
  for (const rows of circuits) expect(new Lab(rows).run(1).warnings.filter((w) => w.startsWith('meter-in-series'))).toEqual([]);
});

it('takes an op-amp with a resistor from its output to its + input for what it is: a Schmitt trigger', () => {
  const lab = new Lab([...supply(12), ...half, ['S', 'generator', 's 0', { hz: 100, volts: 5, offset: 6 }], ['RI', 'resistor', 's x', { ohms: 10_000 }], ['RF', 'resistor', 'x out', { ohms: 100_000 }], ['U', 'lm358', 'out in x 0 - - - vcc'], ['RL', 'resistor', 'out 0', { ohms: 10_000 }]]).run(1);
  expect(lab.warnings).toEqual([]);
});

describe('a missing ground between two circuits', () => {
  const nine = (minus: string): Row => ['V2', 'battery', `v2 ${minus}`, { volts: 9 }];
  const one: Row[] = [['G', 'ground', '0'], ['A', 'arduino-uno', uno({ d8: 'sig', gnd1: '0' })]];
  const other = (gnd: string): Row[] => [...one, ['B', 'arduino-uno', uno({ d2: 'sig', gnd1: gnd, vin: 'v2' }), { usb: false }], nine(gnd)];
  /** A chip on a battery of its own, its input on the plus of another one. */
  const chip = (gnd: string): Row[] => [...supply(5), ['V2', 'battery', `v2 ${gnd}`, { volts: 5 }], ['U', '74hc04', `vcc y ${gnd} - ${gnd} - ${gnd} - ${gnd} - ${gnd} - ${gnd} v2`]];
  const base = (gnd: string): Row[] => [...one, ['RB', 'resistor', 'sig b', { ohms: 1000 }], ['Q', '2n3904', `b c ${gnd}`], ['RC', 'resistor', 'v2 c', { ohms: 1000 }], nine(gnd)];

  it.each([
    ['a board on USB and one on a battery', other, 'no-common-ground A B'],
    ['a chip on another battery', chip, 'no-common-ground U'],
    ['a transistor that a board switches', base, 'no-common-ground A Q'],
  ])('names %s, and is quiet once the grounds are joined', (_what, circuit, says) => {
    expect(new Lab(circuit('g2')).run(1).warnings).toContain(says);
    expect(new Lab(circuit('0')).run(1).warnings).toEqual([]);
    // Joined by a wire that has a ground symbol at each end.
    expect(new Lab([...circuit('g2'), ['G2', 'ground', 'g2']]).run(1).warnings).toEqual([]);
  });

  it('is quiet about two boards on USB, which share the ground of the computer, and about circuits with no signal between them', () => {
    expect(new Lab([...one, ['B', 'arduino-uno', uno({ d2: 'sig' })]]).run(1).warnings).toEqual([]);
    expect(new Lab([...one, nine('g2'), ['R', 'resistor', 'v2 g2', { ohms: 1000 }]]).run(1).warnings.filter((w) => w.startsWith('no-common'))).toEqual([]);
  });
});

it('the current of a motor that starts is no warning any more once it runs', () => {
  const on: Row[] = [...supply(5, 3), ['RB', 'resistor', 'vcc b', { ohms: 1000 }], ['Q', '2n3904', 'b m 0'], ['M', 'motor-dc', 'vcc m'], ['D', '1n4007', 'm vcc']];
  const lab = new Lab(on).run(0.3);
  expect(lab.warnings).toContain('transistor-overload Q');
  lab.run(6);
  expect(lab.amps('Q', 2)).toBeLessThan(0.2);
  expect(lab.warnings).toEqual([]);
});
