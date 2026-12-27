// The parts besides the logic chips do what their data sheets say. Limits in the tests come from those sheets.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defOf } from '@anu/parts';
import { Lab, near, type Row } from './helpers.ts';

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

const supply = (volts: number): Row[] => [['V', 'battery', 'vcc 0', { volts }], ['G', 'ground', '0']];
const hold = (net: string, volts: number): Row => [`V-${net}`, 'battery', `${net} 0`, { volts }];
const ohms = (id: string, nets: string, value: number): Row => [id, 'resistor', nets, { ohms: value }];
/** A part with each of its pins on the net of this name, or on nothing. */
const wired = (id: string, type: string, nets: Record<string, string>, props?: Row[3]): Row => {
  const def = defOf(type);
  if (!def) throw new Error(`No part ${type}`);
  for (const pin of Object.keys(nets)) if (!def.pins.some((p) => p.id === pin)) throw new Error(`${type} has no pin ${pin}`);
  return [id, type, def.pins.map((p) => nets[p.id] ?? '-').join(' '), props];
};
const settled = (rows: readonly Row[]): Lab => new Lab(rows).run(0.1);
const dotsOf = (lab: Lab, id: string): number[] => [...(lab.frame.shown?.find((s) => s.part === id)?.dots ?? [])];
/** Which lights of a part are lit, by their number from 0. */
const lit = (lab: Lab, id: string): number[] => dotsOf(lab, id).flatMap((dot, i) => (dot > 0 ? [i] : []));

describe('Zener and Schottky diodes', () => {
  it.each([
    ['zener-3v3', 3.3, 0.076, 9],
    ['zener-5v1', 5.1, 0.049, 9],
    ['zener-12v', 12, 0.021, 18],
  ])('%s holds its voltage at the current of its data sheet', (type, volts, amps, from) => {
    const lab = settled([...supply(from), ohms('R', 'vcc k', (from - volts) / amps), ['D', type, '0 k']]);
    near(lab.volts('k'), volts, 0.01);
    near(-lab.amps('D', 1), amps, 0.03);
  });

  it('the 1N5819 needs at most 0.6 V at 1 A, and blocks the other way round', () => {
    const on = settled([['V', 'battery', 'vcc 0', { volts: 5, limit: 5 }], ['G', 'ground', '0'], ohms('R', 'vcc a', 4.4), ['D', '1n5819', 'a 0']]);
    near(on.amps('D'), 1, 0.02);
    expect(on.volts('a')).toBeLessThanOrEqual(0.605);
    expect(settled([...supply(5), ohms('R', 'vcc k', 1000), ['D', '1n5819', '0 k']]).volts('k')).toBeGreaterThan(4.99);
  });
});

describe('transistors', () => {
  it('the 2N2222 has a gain between 100 and 300 at 150 mA, and drops little when it is full on', () => {
    // 1 mA into the base.
    const gain = settled([...supply(10), hold('in', 10), ohms('RB', 'in b', 9250), ['Q', '2n2222', 'b c 0'], ohms('RC', 'vcc c', 10)]);
    const ratio = gain.amps('Q', 2) / gain.amps('Q', 1);
    expect(ratio).toBeGreaterThan(100);
    expect(ratio).toBeLessThan(300);
    // The data sheet: 0.3 V at most with 150 mA through it and 15 mA into the base.
    const on = settled([...supply(10), hold('in', 10), ohms('RB', 'in b', 610), ['Q', '2n2222', 'b c 0'], ohms('RC', 'vcc c', 65)]);
    near(on.amps('Q', 2), 0.15, 0.05);
    expect(on.volts('c')).toBeLessThan(0.3);
  });

  it.each([
    // Off below the lowest threshold of the data sheet. On with 10 V: no more than the resistance it gives.
    ['2n7000', 0.8, 0.2, 5],
    ['irf520', 2, 1, 0.27],
  ])('the %s is off below its threshold and on with 10 V at its gate', (type, below, amps, most) => {
    const circuit = (gate: number): Lab => settled([['V', 'battery', 'vcc 0', { volts: 10, limit: 5 }], ['G', 'ground', '0'], hold('g', gate), ohms('R', 'vcc d', 10 / amps), ['Q', type, 'g d 0']]);
    expect(circuit(below).amps('Q', 2)).toBeLessThan(1e-3);
    const on = circuit(10);
    expect(on.volts('d') / on.amps('Q', 2)).toBeLessThanOrEqual(most);
    expect(on.volts('d') / on.amps('Q', 2)).toBeGreaterThan(most / 20);
    expect(on.amps('Q', 1)).toBe(0);
  });

  it('the IRF520 opens only part of the way from a 3.3 V pin, and the IRLZ44N fully', () => {
    const drop = (type: string): number => settled([['V', 'battery', 'vcc 0', { volts: 10, limit: 5 }], ['G', 'ground', '0'], hold('g', 3.3), ohms('R', 'vcc d', 10), ['Q', type, 'g d 0']]).volts('d');
    expect(drop('irf520')).toBeGreaterThan(5);
    expect(drop('irlz44n')).toBeLessThan(0.2);
  });
});

describe('op-amps, comparator and regulator', () => {
  /** The first amplifier of the chip. */
  const opAmpPins = (type: string): { out: string; minus: string; plus: string; up: string; down: string } =>
    type === 'lm741' ? { out: 'out', minus: 'in-', plus: 'in+', up: 'v+', down: 'v-' } : { out: 'out1', minus: 'in1-', plus: 'in1+', up: 'v+', down: 'v-' };

  it.each(['mcp6002', 'tl072', 'lm741', 'lm358'])('the %s follows its input and gains 11 with two resistors', (type) => {
    const volts = type === 'mcp6002' ? 5 : 12;
    const pins = opAmpPins(type);
    const power: Row[] = [...supply(volts), hold('neg', type === 'mcp6002' ? 0 : -12)];
    const follow = settled([...power, hold('in', 2), wired('U', type, { [pins.out]: 'out', [pins.minus]: 'out', [pins.plus]: 'in', [pins.up]: 'vcc', [pins.down]: 'neg' }), ohms('L', 'out 0', 10_000)]);
    near(follow.volts('out'), 2, 0.01);
    const gain = settled([...power, hold('in', 0.3), wired('U', type, { [pins.out]: 'out', [pins.minus]: 'fb', [pins.plus]: 'in', [pins.up]: 'vcc', [pins.down]: 'neg' }), ohms('RF', 'out fb', 10_000), ohms('R1', 'fb 0', 1000)]);
    near(gain.volts('out'), 3.3, 0.02);
  });

  it('the MCP6002 reaches both ends of its supply, and the LM741 does not', () => {
    const top = (type: string, volts: number): number => {
      const pins = opAmpPins(type);
      return settled([...supply(volts), hold('hi', volts / 2 + 0.5), hold('lo', volts / 2 - 0.5), wired('U', type, { [pins.out]: 'out', [pins.minus]: 'lo', [pins.plus]: 'hi', [pins.up]: 'vcc', [pins.down]: '0' }), ohms('L', 'out 0', 10_000)]).volts('out');
    };
    expect(top('mcp6002', 5)).toBeGreaterThan(4.9);
    expect(top('lm741', 12)).toBeLessThan(11.5);
    expect(top('lm741', 12)).toBeGreaterThan(9);
  });

  it('the LM393 pulls its output low when + is below −, and lets go when it is above', () => {
    const out = (plus: number): number => {
      const pins = opAmpPins('lm393');
      return settled([...supply(5), hold('a', plus), hold('b', 2), wired('U', 'lm393', { [pins.out]: 'out', [pins.plus]: 'a', [pins.minus]: 'b', [pins.up]: 'vcc', [pins.down]: '0' }), ohms('R', 'vcc out', 10_000)]).volts('out');
    };
    expect(out(1.9)).toBeLessThan(0.4);
    expect(out(2.1)).toBeGreaterThan(4.9);
  });

  it('the LD1117V33 makes 3.3 V from 5 V and from 9 V', () => {
    for (const volts of [5, 9]) {
      const lab = settled([...supply(volts), wired('U', 'ld1117v33', { in: 'vcc', out: 'out', gnd: '0' }), ohms('L', 'out 0', 100)]);
      near(lab.volts('out'), 3.3, 0.01);
      near(-lab.amps('U', defOf('ld1117v33')!.pins.findIndex((p) => p.id === 'out') + 1), 0.033, 0.02);
    }
  });
});

describe('switches', () => {
  /** Which of these nets are joined to `from`: it is on 5 V, and the others go to ground through a resistor. */
  const joined = (part: (nets: Record<string, string>) => Row, from: string, others: readonly string[]): string[] => {
    const lab = settled([hold(from, 5), ['G', 'ground', '0'], part(Object.fromEntries([from, ...others].map((id) => [id, id]))), ...others.map((id) => ohms(`R${id}`, `${id} 0`, 1000))]);
    return others.filter((id) => lab.volts(id) > 4.9);
  };

  it('the slide switch joins C to one end or the other', () => {
    const at = (right: boolean): string[] => joined((nets) => wired('S', 'slide-switch', nets, { right }), 'c', ['1', '2']);
    expect([at(false), at(true)]).toEqual([['1'], ['2']]);
  });

  it('the push switch moves both contacts at once', () => {
    const at = (from: string, others: string[], pressed: boolean): string[] => joined((nets) => wired('S', 'push-switch', nets, { pressed }), from, others);
    for (const [from, out, pushed] of [['2', '1', '3'], ['5', '6', '4']] as const) {
      const others = ['1', '2', '3', '4', '5', '6'].filter((p) => p !== from);
      expect([at(from, others, false), at(from, others, true)]).toEqual([[out], [pushed]]);
    }
  });

  it.each([4, 8])('each switch of the DIP switch with %i joins only the two pins across from each other', (count) => {
    for (let n = 1; n <= count; n++) {
      const others = Array.from({ length: 2 * count }, (_, i) => `${i + 1}`).filter((id) => id !== `${n}`);
      expect(joined((nets) => wired('S', `dip-switch-${count}`, nets, { [`s${n}`]: true }), `${n}`, others)).toEqual([`${2 * count + 1 - n}`]);
      expect(joined((nets) => wired('S', `dip-switch-${count}`, nets), `${n}`, others)).toEqual([]);
    }
  });
});

describe('lights', () => {
  const SEGMENTS = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'dp'];

  it.each(['cathode', 'anode'])('each segment of a display with a common %s lights by itself', (common) => {
    const anode = common === 'anode';
    SEGMENTS.forEach((id, i) => {
      const lab = settled([...supply(5), wired('D', 'seven-segment', { [id]: 'x', [i % 2 ? 'com1' : 'com2']: anode ? 'vcc' : '0' }, { common }), ohms('R', anode ? 'x 0' : 'vcc x', 330)]);
      expect(lit(lab, 'D'), id).toEqual([i]);
    });
    // The wrong way round it stays dark.
    const back = settled([...supply(5), wired('D', 'seven-segment', { a: 'x', com1: anode ? '0' : 'vcc' }, { common }), ohms('R', anode ? 'vcc x' : 'x 0', 330)]);
    expect(lit(back, 'D')).toEqual([]);
  });

  it('a blue display needs more voltage than a red one', () => {
    const volts = (colour: string): number => settled([...supply(5), wired('D', 'seven-segment', { a: 'x', com1: '0' }, { colour }), ohms('R', 'vcc x', 330)]).volts('x');
    expect(volts('red')).toBeGreaterThan(1.6);
    expect(volts('red')).toBeLessThan(2.3);
    expect(volts('blue')).toBeGreaterThan(2.6);
    expect(volts('blue')).toBeLessThan(4);
  });

  it('each bar of the bar graph has its two pins across from each other', () => {
    for (let n = 1; n <= 10; n++) {
      const lab = settled([...supply(5), wired('D', 'bargraph', { [`a${n}`]: 'x', [`k${n}`]: '0' }), ohms('R', 'vcc x', 330)]);
      expect(lit(lab, 'D')).toEqual([n - 1]);
    }
  });

  it.each(['cathode', 'anode'])('the RGB LED with a common %s makes red, green and blue', (common) => {
    const anode = common === 'anode';
    ['r', 'g', 'b'].forEach((id, i) => {
      const lab = settled([...supply(5), wired('D', 'led-rgb', { [id]: 'x', common: anode ? 'vcc' : '0' }, { common }), ohms('R', anode ? 'x 0' : 'vcc x', 330)]);
      expect(lit(lab, 'D'), id).toEqual([i]);
    });
  });
});

describe('the rest', () => {
  it('the resistor network has eight equal resistors that meet at COM', () => {
    const ends = Array.from({ length: 8 }, (_, i) => `r${i + 1}`);
    const one = settled([...supply(5), wired('N', 'resistor-network', { com: 'vcc', r3: '0' }, { ohms: 470 })]);
    near(one.amps('N', 1), 5 / 470, 1e-3);
    const all = settled([...supply(5), wired('N', 'resistor-network', { com: 'vcc', ...Object.fromEntries(ends.map((id) => [id, '0'])) }, { ohms: 470 })]);
    near(all.amps('N', 1), (8 * 5) / 470, 1e-3);
  });

  it.each(['1', '2', '3', '4'])('%s AA cells give 1.5 V each', (cells) => {
    const lab = settled([['B', 'battery-aa', 'vcc 0', { cells }], ['G', 'ground', '0'], ohms('R', 'vcc 0', 1000)]);
    near(lab.volts('vcc'), 1.5 * Number(cells), 1e-6);
    near(-lab.amps('B'), (1.5 * Number(cells)) / 1000, 1e-6);
    expect(lab.warnings).toEqual([]);
  });
});
