// The same circuits in ngspice 42, a simulator that engineers trust. The decks are in ngspice/ with how to run them;
// these are the numbers they print. Each limit was set before the first run.
import { describe, expect, it, vi } from 'vitest';
import { near, Quick, type Row } from './helpers.ts';

// Some of these take longer than the usual 5 seconds on a busy computer.
vi.setConfig({ testTimeout: 30_000 });

const power: Row[] = [['V5', 'battery', 'p5 0', { volts: 5, limit: 10 }], ['V12', 'battery', 'p12 0', { volts: 12, limit: 10 }], ['G', 'ground', '0']];

describe('at rest (dc.cir)', () => {
  it('diodes are within 10 mV', () => {
    const c = new Quick([...power, ['R1', 'resistor', 'p5 a', { ohms: 1000 }], ['D1', '1n4148', 'a 0'], ['R2', 'resistor', 'p5 b', { ohms: 10 }], ['D2', '1n4007', 'b 0']]);
    expect(Math.abs(c.volts('a') - 0.6530047)).toBeLessThan(0.01);
    expect(Math.abs(c.volts('b') - 0.8497422)).toBeLessThan(0.01);
  });

  it('transistor amplifiers are within 3 % of the supply', () => {
    const c = new Quick([
      ...power,
      ['R3', 'resistor', 'p12 n1', { ohms: 47_000 }],
      ['R4', 'resistor', 'n1 0', { ohms: 10_000 }],
      ['R5', 'resistor', 'p12 n2', { ohms: 2200 }],
      ['R6', 'resistor', 'n3 0', { ohms: 470 }],
      ['Q1', '2n3904', 'n1 n2 n3'],
      ['R7', 'resistor', '0 pb', { ohms: 47_000 }],
      ['R8', 'resistor', 'pb p12', { ohms: 10_000 }],
      ['R9', 'resistor', '0 pc', { ohms: 2200 }],
      ['R10', 'resistor', 'pe p12', { ohms: 470 }],
      ['Q2', '2n3906', 'pb pc pe'],
    ]);
    const should = { n1: 1.957563, n2: 6.088844, n3: 1.271257, pb: 10.06951, pc: 5.595757, pe: 10.79458 };
    for (const [net, volts] of Object.entries(should)) expect(Math.abs(c.volts(net) - volts), `${net}: ${c.volts(net)}`).toBeLessThan(0.36);
  });

  it('a transistor used as a switch leaves less than 0.2 V, as in ngspice, and passes the same current (2 %)', () => {
    const c = new Quick([...power, ['R11', 'resistor', 'p5 sb', { ohms: 10_000 }], ['R12', 'resistor', 'p5 sc', { ohms: 1000 }], ['Q3', '2n3904', 'sb sc 0']]);
    expect(c.volts('sc')).toBeLessThan(0.2);
    near(c.amps('R12'), (5 - 0.07617886) / 1000, 0.02);
  });

  it('MOSFETs pass the same current (3 %), and none when off', () => {
    const n = new Quick([...power, ['R', 'resistor', 'p12 d', { ohms: 24 }], ['M', 'irlz44n', 'p5 d 0']]);
    near(n.amps('R'), (12 - 0.01263557) / 24, 0.03);
    const p = (gate: string): Quick => new Quick([...power, ['V7', 'battery', 'p7 0', { volts: 7 }], ['R', 'resistor', 'd 0', { ohms: 24 }], ['M', 'irf9540', `${gate} d p12`]]);
    near(p('0').volts('d'), 11.92242, 0.03);
    near(p('p7').volts('d'), 11.62726, 0.03);
    expect(Math.abs(p('p12').volts('d'))).toBeLessThan(1e-3);
  });
});

it("a motor's coil on a MOSFET, 490 times a second (motor.cir): current within 3 %, no spike", () => {
  const c = new Quick([
    ...power,
    ['S', 'generator', 'g0 0', { wave: 'square', hz: 490, volts: 2.5, offset: 2.5 }],
    ['RP', 'resistor', 'g0 0', { ohms: 100_000 }],
    ['L', 'inductor', 'p12 d', { henries: 0.01, ohms: 24 }],
    ['M', 'irlz44n', 'g0 d 0'],
    ['D', '1n4007', 'd p12'],
  ]);
  const cycle = 1 / 490;
  c.run(20 * cycle);
  let peak = 0;
  const { mean } = c.sample(20 * cycle, 4000, () => {
    peak = Math.max(peak, c.volts('d'));
    return c.amps('L');
  });
  near(mean, 0.2337197, 0.03);
  near(peak, 12.8882, 0.03);
});

it('a bridge rectifier on a generator that floats (bridge.cir): 2 % of the voltage, 5 % of the ripple', () => {
  const c = new Quick([
    ['S', 'generator', 'a b', { wave: 'sine', hz: 50, volts: 12 }],
    ['D1', '1n4007', 'a p'],
    ['D2', '1n4007', 'b p'],
    ['D3', '1n4007', '0 a'],
    ['D4', '1n4007', '0 b'],
    ['R', 'resistor', 'p 0', { ohms: 1000 }],
    ['C', 'capacitor-polarised', 'p 0', { farads: 100e-6 }],
    ['G', 'ground', '0'],
  ]).run(0.8);
  const { mean, top, bottom } = c.sample(0.2, 4000, () => c.volts('p'));
  near(mean, 8.749226, 0.02);
  near(top - bottom, 9.031231 - 8.465566, 0.05);
});
