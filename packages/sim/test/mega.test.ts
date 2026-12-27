// The virtual Arduino Mega with a real program (mega.ino, built for arduino:avr:mega, and mega-far.c). Time is fake, so it is exact.
import { defOf } from '@anu/parts';
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Lab, near, type Row } from './helpers.ts';

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());
vi.setConfig({ testTimeout: 60_000 });

const [hex, far] = ['mega', 'mega-far'].map((name) => readFileSync(new URL(`./programs/${name}.hex`, import.meta.url), 'utf8')) as [string, string];

/** A Mega with these of its pins joined to nets; its grounds are on 0. */
const mega = (wires: Record<string, string>): Row => [
  'U',
  'arduino-mega',
  defOf('arduino-mega')!
    .pins.map((p) => wires[p.id] ?? (p.role === 'ground' ? '0' : '-'))
    .join(' '),
];
const start = (circuit: readonly Row[], program = hex): Lab => {
  const lab = new Lab(circuit);
  lab.tell({ type: 'program', part: 'U', program: { kind: 'hex', hex: program } });
  return lab;
};

describe('a compiled program on an Arduino Mega', () => {
  it('works its ports, its serial ports, its analog inputs, its EEPROM and its interrupts', () => {
    const lab = start([
      mega({ d18: 'one', d17: 'one', d14: 'two', d19: 'two', '3v3': 'v3', a0: 'v3', '5v': 'v5', a15: 'half', d8: 'pwm', d2: 'pwm', d22: 'a', d49: 'l' }),
      ['R1', 'resistor', 'v5 half', { ohms: 10_000 }],
      ['R2', 'resistor', 'half 0', { ohms: 10_000 }],
    ]);
    lab.run(0.8);
    const said = lab.said('U');
    expect(said).toContain('eeprom 77\r\n');
    near(Number(/a0 (\d+)/.exec(said)![1]), (1024 * 3.3) / 5, 0.01);
    near(Number(/a15 (\d+)/.exec(said)![1]), 512, 0.01);
    expect(said).toContain('spi 0\r\n');
    expect(said).toContain('d30 1\r\n');
    expect(said).toContain('round y\r\n');
    // D8 rises a thousand times a second, from a moment after the start to 0.5 s; each time timer 4 interrupts as well.
    const [changes, thirds] = [/changes (\d+)/, /thirds (\d+)/].map((what) => Number(what.exec(said)![1])) as [number, number];
    near(changes, 500, 0.03);
    expect(Math.abs(changes - thirds)).toBeLessThanOrEqual(1);
    const highs = (net: string): number => lab.frames.filter((f) => f.volts[lab.net(net)]! > 2.5).length / lab.frames.length;
    for (const net of ['a', 'l']) near(highs(net), 0.5, 0.15);
    expect(lab.warnings).toEqual([]);
  });

  it.each([
    ['d4', 0.25],
    ['d10', 0.25],
    ['d11', 0.25],
    ['d44', 0.25],
    ['d5', 0.25],
    ['d3', 0.75],
    ['d8', 0.2],
  ])('gives %s its share of the time: a different timer or output of a timer for each', (pin, share) => {
    // The capacitor makes the mean of it.
    const lab = start([mega({ [pin]: 'out' }), ['R', 'resistor', 'out mean', { ohms: 1000 }], ['C', 'capacitor', 'mean 0', { farads: 20e-6 }]]);
    lab.run(0.3);
    near(lab.volts('mean'), 5 * share, 0.04);
  });

  it('starts with a program that was sent before its board was in the circuit, and says when one is too large', () => {
    const lab = start([]);
    expect(lab.heard.some((m) => m.type === 'program-state')).toBe(false);
    lab.load([mega({ d13: 'out' })]).run(0.3);
    expect(lab.said('U')).toContain('eeprom');

    // One byte after the end of its 256 KB.
    lab.tell({ type: 'program', part: 'U', program: { kind: 'hex', hex: ':020000040004F6\n:0100000000FF\n:00000001FF\n' } });
    expect(lab.heard.at(-1)).toEqual({ type: 'program-failed', part: 'U', text: "The program can't be started: Firmware exceeds ATmega2560 flash at line 2" });
  });
});

describe('a program of more than 128 KB on an Arduino Mega', () => {
  it('calls, returns and reads tables in the upper half of its memory, each in the cycles that the chip takes', () => {
    const lab = start([mega({})], far);
    lab.run(0.2);
    // What the program works out itself is checked against the same sum here. See mega-far.c for the cycles.
    let sum = 1;
    for (let i = 0; i < 300; i++) sum = (sum * 31 + i) % 65_536;
    expect(lab.said('U')).toBe(`cycles 2518\nstores 518\nsum ${sum}\npointer ${(sum * 31 + 7) % 65_536}\ntable upper half\n`);
  });
});
