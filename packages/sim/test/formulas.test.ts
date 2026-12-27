// Circuits that a formula can answer. Each limit was set before the first run.
import { describe, expect, it, vi } from 'vitest';
import { near, Quick, type Row } from './helpers.ts';

// Some of these take longer than the usual 5 seconds on a busy computer.
vi.setConfig({ testTimeout: 30_000 });

const supply = (volts: number, limit = 10): Row[] => [
  ['V', 'battery', 'vcc 0', { volts, limit }],
  ['G', 'ground', '0'],
];

describe('resistors', () => {
  it("follows Ohm's law (0.01 %)", () => {
    for (const ohms of [1, 47, 1000, 1e6]) near(new Quick([...supply(5), ['R', 'resistor', 'vcc 0', { ohms }]]).amps('R'), 5 / ohms, 1e-4);
  });

  it('divides a voltage (0.01 %)', () => {
    const c = new Quick([...supply(9), ['R1', 'resistor', 'vcc mid', { ohms: 1000 }], ['R2', 'resistor', 'mid 0', { ohms: 2200 }]]);
    near(c.volts('mid'), (9 * 2200) / 3200, 1e-4);
  });

  it('a potentiometer divides by its position (0.5 % of the supply)', () => {
    for (const position of [0, 25, 50, 80, 100]) {
      const c = new Quick([...supply(10), ['P', 'potentiometer', '0 w vcc', { ohms: 10_000, position }]]);
      expect(Math.abs(c.volts('w') - position / 10)).toBeLessThan(0.05);
    }
  });

  it('meters change next to nothing (0.1 %) and read right', () => {
    const c = new Quick([...supply(9), ['A', 'ammeter', 'vcc in'], ['R1', 'resistor', 'in mid', { ohms: 1000 }], ['R2', 'resistor', 'mid 0', { ohms: 1000 }], ['M', 'voltmeter', 'mid 0']]);
    near(c.amps('A'), 9 / 2000, 1e-3);
    near(c.volts('mid'), 4.5, 1e-3);
  });
});

describe('supplies', () => {
  it('adds up in series, whichever point is ground (0.1 %)', () => {
    const rows: Row[] = [['V1', 'battery', 'a b', { volts: 9 }], ['V2', 'battery', 'b c', { volts: 5 }], ['R', 'resistor', 'a c', { ohms: 1000 }]];
    for (const [ground, a, c] of [['c', 14, 0], ['b', 9, -5], ['a', 0, -14]] as const) {
      const q = new Quick([...rows, ['G', 'ground', ground]]);
      near(q.volts('a'), a, 1e-3);
      near(q.volts('c'), c, 1e-3);
      near(q.amps('R'), 0.014, 1e-3);
    }
  });

  it('gives its limit and no more (0.1 %)', () => {
    const c = new Quick([...supply(9, 0.5), ['R', 'resistor', 'vcc 0', { ohms: 2 }]]);
    near(c.amps('R'), 0.5, 1e-3);
    near(c.volts('vcc'), 1, 1e-3);
  });

  it('charges a coil straight across it no further than its limit (1 %)', () => {
    const c = new Quick([...supply(9, 0.5), ['L', 'inductor', 'vcc 0', { henries: 0.01, ohms: 0.1 }]]);
    expect(c.run(0.2e-3).amps('L')).toBeGreaterThan(0.1);
    near(c.run(0.05).amps('L'), 0.5, 0.01);
    near(c.volts('vcc'), 0.05, 0.01);
  });
});

describe('capacitors and coils', () => {
  it('charges and discharges through a resistor along the exponential (0.5 %)', () => {
    for (const type of ['capacitor', 'capacitor-polarised']) {
      const c = new Quick([...supply(9), ['R', 'resistor', 'vcc c', { ohms: 10_000 }], ['C', type, 'c 0', { farads: 1e-6 }]]);
      const tau = 0.01;
      expect(Math.abs(c.volts('c'))).toBeLessThan(1e-4);
      for (let k = 1; k <= 20; k++) {
        c.run(tau / 4);
        near(c.volts('c'), 9 * (1 - Math.exp(-k / 4)), 0.005);
        near(c.amps('C'), (9 / 10_000) * Math.exp(-k / 4), 0.005);
      }
    }
  });

  it('a coil lets its current rise along the exponential (0.5 %)', () => {
    const c = new Quick([...supply(5), ['R', 'resistor', 'vcc x', { ohms: 99 }], ['L', 'inductor', 'x 0', { henries: 0.1, ohms: 1 }]]);
    for (let k = 1; k <= 12; k++) near(c.run(0.00025).amps('L'), 0.05 * (1 - Math.exp(-k / 4)), 0.005);
  });

  it('a coil and a capacitor swing at 1 / (2π √(LC)) (0.5 %)', () => {
    const c = new Quick([...supply(5), ['R', 'resistor', 'vcc a', { ohms: 1000 }], ['C', 'capacitor', 'a 0', { farads: 1e-6 }], ['L', 'inductor', 'a 0', { henries: 0.01, ohms: 0.1 }]]);
    // It swings about 0.5 mV: what the wire resistance leaves.
    const step = 1e-6;
    let [before, crossed] = [c.volts('a'), [] as number[]];
    for (let k = 1; crossed.length < 4 && k < 5000; k++) {
      const v = c.run(step).volts('a') - 0.0005;
      if (before < 0 && v >= 0) crossed.push((k - v / (v - before)) * step);
      before = v;
    }
    const damping = 1 / (2 * 1000 * 1e-6) + 0.1 / (2 * 0.01);
    near(1 / ((crossed[2]! - crossed[0]!) / 2), Math.sqrt(1e8 - damping ** 2) / (2 * Math.PI), 0.005);
  });
});

describe('signal generator', () => {
  const G = (wave: string, more = {}): Row[] => [['S', 'generator', 'o 0', { wave, hz: 100, volts: 2, offset: 1, ...more }], ['G', 'ground', '0'], ['R', 'resistor', 'o 0', { ohms: 1e6 }]];

  it('gives each wave (0.1 % of its height)', () => {
    const waves: Record<string, (turn: number) => number> = {
      sine: (x) => Math.sin(2 * Math.PI * x),
      square: (x) => (x % 1 < 0.5 ? 1 : -1),
      triangle: (x) => (x % 1 < 0.5 ? 4 * (x % 1) - 1 : 3 - 4 * (x % 1)),
    };
    for (const [wave, at] of Object.entries(waves)) {
      const c = new Quick(G(wave));
      for (let k = 1; k < 40; k++) {
        const t = k * 0.00083;
        c.run(t - c.bench.time);
        expect(Math.abs(c.volts('o') - (1 + 2 * at(100 * t))), `${wave} at ${t}`).toBeLessThan(0.004);
      }
    }
  });

  it('has 50 Ω inside (0.1 %)', () => {
    const c = new Quick([['S', 'generator', 'o 0', { wave: 'square', hz: 1, volts: 5 }], ['G', 'ground', '0'], ['R', 'resistor', 'o 0', { ohms: 50 }]]).run(0.1);
    near(c.volts('o'), 2.5, 1e-3);
    near(c.amps('S'), -0.05, 1e-3);
  });

  it('works with its GND on something that moves (1 %)', () => {
    const c = new Quick([['S', 'generator', 'a b', { wave: 'square', hz: 1, volts: 5 }], ['R1', 'resistor', 'a 0', { ohms: 25 }], ['R2', 'resistor', '0 b', { ohms: 25 }], ['G', 'ground', '0']]).run(0.1);
    near(c.volts('a'), 1.25, 0.01);
    near(c.volts('b'), -1.25, 0.01);
  });
});

describe('diodes', () => {
  it('a red LED takes what is left for its resistor (3 %)', () => {
    // 1.64 V plus 12 Ω: the simulator's own LED, which was fitted to 1.82 V at 14.5 mA.
    const c = new Quick([...supply(5), ['R', 'resistor', 'vcc a', { ohms: 220 }], ['D', 'led', 'a 0']]);
    near(c.amps('D'), 0.0145, 0.03);
    near(c.volts('a'), 1.82, 0.03);
  });

  it('a Zener diode holds 5.1 V at the 49 mA of its datasheet, 7 Ω around that, and conducts forwards (2 %)', () => {
    const at = (ohms: number): Quick => new Quick([...supply(12), ['R', 'resistor', 'vcc k', { ohms }], ['Z', 'zener-5v1', '0 k']]);
    near(at((12 - 5.1) / 0.049).volts('k'), 5.1, 0.02);
    near(at(330).volts('k'), 5.1 + 7 * (0.0215 - 0.049), 0.02);
    const forward = new Quick([...supply(12), ['R', 'resistor', 'vcc a', { ohms: 220 }], ['Z', 'zener-5v1', 'a 0']]);
    expect(forward.volts('a')).toBeGreaterThan(0.6);
    expect(forward.volts('a')).toBeLessThan(0.9);
  });
});

describe('chips', () => {
  it('a 555 blinks at the rate its datasheet says (1 %)', () => {
    const [ra, rb, farads] = [10_000, 47_000, 1e-6];
    const c = new Quick([
      ...supply(5),
      ['U', '555', '0 c out vcc ctrl c dis vcc'],
      ['RA', 'resistor', 'vcc dis', { ohms: ra }],
      ['RB', 'resistor', 'dis c', { ohms: rb }],
      ['C', 'capacitor', 'c 0', { farads }],
      ['CC', 'capacitor', 'ctrl 0', { farads: 1e-8 }],
      ['RL', 'resistor', 'out 0', { ohms: 10_000 }],
    ]).run(0.2);
    const step = 20e-6;
    const { all } = c.sample(1, 1 / step, () => c.volts('out'));
    const rises = all.flatMap((v, k) => (k && v > 2.5 && all[k - 1]! <= 2.5 ? [k] : []));
    const cycles = rises.length - 1;
    const [first, last] = [rises[0]!, rises.at(-1)!];
    const high = all.slice(first, last).filter((v) => v > 2.5).length;
    near((high * step) / cycles, Math.LN2 * (ra + rb) * farads, 0.01);
    near(((last - first) * step) / cycles, Math.LN2 * (ra + 2 * rb) * farads, 0.01);
  });

  const amplifier = (volts: number): Quick =>
    new Quick([
      ...supply(12),
      ['S', 'battery', 'in 0', { volts }],
      ['U', 'lm358', 'out inv in 0 0 o2 o2 vcc'],
      ['RF', 'resistor', 'out inv', { ohms: 100_000 }],
      ['RG', 'resistor', 'inv 0', { ohms: 10_000 }],
      ['RL', 'resistor', 'out 0', { ohms: 10_000 }],
    ]);

  it('an LM358 amplifies by 1 + RF / RG (0.5 %)', () => {
    for (const volts of [0.1, 0.5, 0.9]) near(amplifier(volts).volts('out'), 11 * volts, 0.005);
  });

  it('an LM358 stops about 1.5 V below its supply (0.3 V)', () => {
    expect(Math.abs(amplifier(2).volts('out') - 10.5)).toBeLessThan(0.3);
  });

  it('a 7805 holds 5 V from 7.5 V up (1 %) and takes in what it gives, plus a few mA', () => {
    for (const volts of [7.5, 9, 20]) {
      const c = new Quick([...supply(volts), ['U', '7805', 'vcc 0 out'], ['CI', 'capacitor', 'vcc 0', { farads: 330e-9 }], ['CO', 'capacitor', 'out 0', { farads: 100e-9 }], ['R', 'resistor', 'out 0', { ohms: 100 }]]).run(0.05);
      near(c.volts('out'), 5, 0.01);
      expect(c.amps('U', 1) - 0.05).toBeGreaterThan(0);
      expect(c.amps('U', 1) - 0.05).toBeLessThan(0.012);
    }
  });

  it('a 7805 takes about 4.2 mA for itself at any input, and never over 8 mA (TI µA7805, bias current)', () => {
    const idle = (volts: number, ohms = 0): number => new Quick([...supply(volts), ['U', '7805', 'vcc 0 out'], ...(ohms ? [['R', 'resistor', 'out 0', { ohms }] as Row] : [])]).run(0.05).amps('U', 2);
    for (const volts of [7, 9, 12, 25, 30]) {
      expect(-idle(volts)).toBeGreaterThan(0.003);
      expect(-idle(volts)).toBeLessThan(0.008);
    }
    // It changes by at most 1.3 mA from 7 V to 25 V, and by at most 0.5 mA with its load.
    expect(Math.abs(idle(25) - idle(7))).toBeLessThan(0.0013);
    expect(Math.abs(idle(9, 10) - idle(9, 1000))).toBeLessThan(0.0005);
  });

  it.each([
    ['74hc00', (a: number, b: number) => 1 - (a & b)],
    ['74hc08', (a: number, b: number) => a & b],
    ['74hc32', (a: number, b: number) => a | b],
    ['74hc86', (a: number, b: number) => a ^ b],
  ] as const)('%s does its logic on all four gates (within 0.1 V of the supply)', (type, logic) => {
    for (const [a, b] of [[0, 0], [0, 1], [1, 0], [1, 1]] as const) {
      const [A, B] = [a ? 'vcc' : '0', b ? 'vcc' : '0'];
      const c = new Quick([...supply(5), ['U', type, `${A} ${B} y1 ${A} ${B} y2 0 y3 ${A} ${B} y4 ${A} ${B} vcc`], ...['y1', 'y2', 'y3', 'y4'].map((y): Row => [`R${y}`, 'resistor', `${y} 0`, { ohms: 1e6 }])]);
      for (const y of ['y1', 'y2', 'y3', 'y4']) expect(Math.abs(c.volts(y) - 5 * logic(a, b)), `${type} ${a} ${b} ${y}`).toBeLessThan(0.1);
    }
  });

  it('a 74HC04 turns each input over', () => {
    for (const a of ['0', 'vcc']) {
      const c = new Quick([...supply(5), ['U', '74hc04', `${a} y1 ${a} y2 ${a} y3 0 y4 ${a} y5 ${a} y6 ${a} vcc`]]);
      for (const y of ['y1', 'y2', 'y3', 'y4', 'y5', 'y6']) expect(Math.abs(c.volts(y) - (a === '0' ? 5 : 0))).toBeLessThan(0.1);
    }
  });
});
