// What a circuit does may not depend on how busy the computer is, nor on what else runs beside it: the time budget only
// says how far it gets before the next frame.
import { defOf } from '@anu/parts';
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { programOf } from '../src/program.ts';
import { Quick, type Row } from './helpers.ts';

vi.setConfig({ testTimeout: 120_000 });

const hex = (name: string): string => readFileSync(new URL(`./programs/${name}.hex`, import.meta.url), 'utf8');
/** A part with its pins on the nets named in `wires`, and nothing on the others. */
const wired = (id: string, type: string, wires: Record<string, string>): Row => [id, type, defOf(type)!.pins.map((p) => wires[p.id] ?? '-').join(' ')];
const G: Row = ['G', 'ground', '0'];
const five: Row = ['V', 'battery', '5 0', { volts: 5, limit: 2 }];
const uno = (wires: Record<string, string>): Row => wired('U', 'arduino-uno', { gnd1: '0', '5v': '5', ...wires });
const bus = { sda: 'sda', scl: 'scl', gnd: '0', vcc: '5' };

const circuits: Record<string, { rows: Row[]; seconds: number; program?: string }> = {
  'a rectifier with a capacitor': { rows: [G, ['S', 'generator', 's 0', { hz: 50, volts: 9 }], ['D', '1n4007', 's c'], ['C', 'capacitor-polarised', 'c 0', { farads: 1e-4 }], ['R', 'resistor', 'c 0', { ohms: 470 }]], seconds: 0.1 },
  'a 555 with an LED': {
    rows: [G, five, ['U', '555', '0 c out 5 ctrl c dis 5'], ['RA', 'resistor', '5 dis', { ohms: 1000 }], ['RB', 'resistor', 'dis c', { ohms: 4700 }], ['C', 'capacitor', 'c 0', { farads: 1e-7 }], ['CC', 'capacitor', 'ctrl 0', { farads: 1e-8 }], ['R', 'resistor', 'out a', { ohms: 330 }], ['D', 'led', 'a 0']],
    seconds: 0.03,
  },
  'a transistor with a coil': {
    rows: [G, five, ['S', 'generator', 'g 0', { wave: 'square', hz: 490, volts: 2.5, offset: 2.5 }], ['RB', 'resistor', 'g b', { ohms: 1000 }], ['Q', '2n3904', 'b c 0'], ['L', 'inductor', '5 c', { henries: 0.01, ohms: 100 }], ['D', '1n4007', 'c 5']],
    seconds: 0.03,
  },
  'a shorted regulator on USB': { rows: [G, uno({ '3v3': '0' })], seconds: 0.05 },
  'a servo, a stepper, a relay and a buzzer with a program': {
    rows: [G, uno({ d2: 'i1', d3: 'i2', d4: 'i3', d5: 'i4', d6: 'rel', d8: 'bz', d9: 'sig' }), wired('S', 'servo', { gnd: '0', vcc: '5', signal: 'sig' }), wired('ST', 'stepper', { in1: 'i1', in2: 'i2', in3: 'i3', in4: 'i4', minus: '0', plus: '6' }), ['B', 'battery', '6 0', { volts: 5, limit: 2 }], wired('K', 'relay-module', { in: 'rel', vcc: '6', gnd: '0', com: '6', no: 'no' }), ['R', 'resistor', 'no 0'], wired('BZ', 'buzzer-passive', { plus: 'bz', minus: '0' })],
    seconds: 0.06,
    program: 'modules/moves',
  },
  'two screens and three sensors on I2C with a program': {
    rows: [G, uno({ a4: 'sda', a5: 'scl' }), wired('L', 'lcd-1602-i2c', bus), wired('O', 'oled-ssd1306', bus), wired('M', 'mpu6050', bus), wired('B', 'bme280', { sda: 'sda', scl: 'scl', gnd: '0', vin: '5' })],
    seconds: 0.1,
    program: 'modules/i2c',
  },
};

/** What each run has come to: the voltage of every net, the current of every pin, and what the program printed. */
const state = (c: Quick): unknown => {
  c.bench.read();
  c.bench.readJoined();
  return { time: c.bench.time, volts: [...c.list.names.keys()].map((net) => c.volts(net)), amps: [...c.bench.amps] };
};
const start = (name: string): Quick => {
  const { rows, program } = circuits[name]!;
  return new Quick(rows, new Map(program ? [['U', programOf(hex(program))]] : []));
};
/** Runs on to `until` with no time at all in its budget, so that it stops wherever it can. */
const starved = (c: Quick, until: number): number => {
  let stops = 0;
  for (; c.bench.time < until; stops++) c.bench.advance(until - c.bench.time, -Infinity);
  return stops;
};

describe.each(Object.keys(circuits))('%s', (name) => {
  const { seconds } = circuits[name]!;

  it('comes to the same with all the time it wants and with none', () => {
    const [free, busy] = [start(name).run(seconds), start(name)];
    // It did stop on the way.
    expect(starved(busy, seconds)).toBeGreaterThan(1);
    expect(state(busy)).toEqual(state(free));
  });

  it('comes to the same beside the other circuits', () => {
    const [alone, beside] = [start(name), start(name)];
    const others = Object.keys(circuits).map(start);
    for (let k = 1; k <= 10; k++) {
      const until = (k * seconds) / 10;
      alone.bench.advance(until - alone.bench.time, Infinity);
      beside.bench.advance(until - beside.bench.time, Infinity);
      others[k % others.length]!.run(seconds / 10);
    }
    expect(state(beside)).toEqual(state(alone));
  });
});
