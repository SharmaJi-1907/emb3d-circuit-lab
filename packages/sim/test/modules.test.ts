// Sensors, screens and motors with real programs: each .hex in test/programs/modules was compiled from the .ino beside it.
import type { Shown } from '@anu/contract';
import { defOf, PARTS } from '@anu/parts';
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Lab, near, type Row } from './helpers.ts';

vi.setConfig({ testTimeout: 60_000 });
beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

const hex = (name: string): string => readFileSync(new URL(`./programs/modules/${name}.hex`, import.meta.url), 'utf8');
/** A part with its pins on the nets named in `wires`, and nothing on the others. */
const wired = (id: string, type: string, wires: Record<string, string>, props: Row[3] = {}): Row => [id, type, defOf(type)!.pins.map((p) => wires[p.id] ?? '-').join(' '), props];
const ground: Row = ['G', 'ground', '0'];

/** An Uno, its 5 V on net 5, and these parts. */
const circuit = (wires: Record<string, string>, ...parts: Row[]): Row[] => [wired('U', 'arduino-uno', { gnd1: '0', '5v': '5', ...wires }), ground, ...parts];
function lab(program: string, wires: Record<string, string>, ...parts: Row[]): Lab {
  const made = new Lab(circuit(wires, ...parts));
  made.tell({ type: 'program', part: 'U', hex: hex(program) });
  return made;
}
/** Runs on until `there` holds, for so many seconds of circuit time at most. */
function until(made: Lab, there: () => boolean, most: number): void {
  for (let t = 0; t < most && !there(); t += 0.05) made.run(0.05);
  expect(there(), `after ${made.frame.time.toFixed(2)} s; the program said: ${made.said('U')}`).toBe(true);
}
const shown = (made: Lab, part: string): Shown => made.frame.shown.find((s) => s.part === part)!;
const turned = (made: Lab, part: string): number => made.frame.turned.find((t) => t.part === part)!.degrees;
/** The rows of a screen as text: a dark dot of an LCD, or a lit one of the others, is a #. */
const rows = ({ wide, dots }: Shown, from: number, count: number, columns = wide): string[] =>
  Array.from({ length: count }, (_, y) => Array.from({ length: columns }, (_, x) => (dots[(from + y) * wide + x]! > 100 ? '#' : '.')).join(''));

/** "Hel" and, on the line below, "Anu" in the letters of the HD44780: five dots wide, here without the gap between them. */
const HEL = ['#...#......##..', '#...#.......#..', '#...#.###...#..', '######...#..#..', '#...######..#..', '#...##......#..', '#...#.###..###.', '...............'];
const ANU = ['.###...........', '#...#..........', '#...##.##.#...#', '#...###..##...#', '######...##...#', '#...##...##..##', '#...##...#.##.#', '...............'];

describe('screens', () => {
  it('shows the text of a program on an LCD with 16 pins', () => {
    const pins = { d12: 'rs', d11: 'e', d5: 'd4', d4: 'd5', d3: 'd6', d2: 'd7' };
    const made = lab(
      'lcd',
      pins,
      wired('L', 'lcd-1602', { vss: '0', vdd: '5', v0: 'v0', rs: 'rs', rw: '0', e: 'e', d4: 'd4', d5: 'd5', d6: 'd6', d7: 'd7', a: 'a', k: '0' }),
      ['P', 'potentiometer', '0 v0 5', { ohms: 10_000, position: 14 }],
      ['R', 'resistor', '5 a', { ohms: 220 }],
    );
    until(made, () => rows(shown(made, 'L'), 8, 8, 15).join() === ANU.join(), 1);
    expect(rows(shown(made, 'L'), 0, 8, 15)).toEqual(HEL);
    expect([shown(made, 'L').wide, shown(made, 'L').high]).toEqual([80, 16]);
    expect(made.glow('L')).toBeGreaterThan(0.3);
    expect(made.warnings).toEqual([]);
  });

  it('shows text on an LCD and dots on an OLED over I2C, with three sensors on the same two wires', () => {
    const bus = { sda: 'sda', scl: 'scl', gnd: '0', vcc: '5' };
    const made = lab(
      'i2c',
      { a4: 'sda', a5: 'scl' },
      wired('L', 'lcd-1602-i2c', bus),
      wired('O', 'oled-ssd1306', bus),
      wired('M', 'mpu6050', { ...bus, ad0: '5' }, { x: 30, y: 0 }),
      wired('B', 'bme280', { sda: 'sda', scl: 'scl', gnd: '0', vin: '5' }),
      wired('C', 'ds3231', bus, { cell: false }),
    );
    until(made, () => /rtc.*\r/.test(made.said('U')), 3);
    const said = made.said('U');
    expect([...said.matchAll(/^at (\w+)/gm)].map((m) => m[1])).toEqual(['27', '3C', '57', '68', '69', '76']);
    expect(said).toMatch(/^bme 60\r?$/m);
    // Without its cell it starts with the year 2000.
    expect(said).toMatch(/^rtc [0-9A-F]+ 0 0 1 1 1 0\r?$/m);
    const g = /^g (-?\d+),(-?\d+),(-?\d+)/m.exec(said)!.slice(1).map(Number);
    near(Math.hypot(...g), 16384, 0.05);
    near(Math.abs(g[1]!), 16384 / 2, 0.06);
    // "Two wires": the T of the first letter.
    expect(rows(shown(made, 'L'), 0, 3, 5)).toEqual(['#####', '..#..', '..#..']);
    const { wide, high, dots } = shown(made, 'O');
    expect([wide, high]).toEqual([128, 64]);
    const lit = [...dots].flatMap((dot, i) => (dot > 0 ? [[i % 128, i >> 7] as const] : []));
    expect(lit.length).toBe(80);
    expect([Math.min(...lit.map(([x]) => x)), Math.max(...lit.map(([x]) => x)), Math.min(...lit.map(([, y]) => y)), Math.max(...lit.map(([, y]) => y))]).toEqual([10, 19, 8, 15]);
  });

  it('lights colour LEDs, a matrix and a clock display', () => {
    const power = { gnd: '0', vcc: '5' };
    const made = lab(
      'lights',
      { d6: 'px', d11: 'din', d10: 'cs', d13: 'clk', d2: 'c', d3: 'd' },
      wired('P', 'pixel-strip', { ...power, din: 'px', dout: 'on' }),
      wired('Q', 'pixel-ring', { ...power, din: 'on' }),
      wired('M', 'led-matrix', { ...power, din: 'din', cs: 'cs', clk: 'clk' }),
      wired('T', 'four-digits', { ...power, clk: 'c', dio: 'd' }),
    );
    until(made, () => shown(made, 'T').dots.some((d) => d > 0), 1);
    const strip = shown(made, 'P');
    expect([strip.wide, strip.high, strip.colour, strip.dots.length]).toEqual([8, 1, true, 24]);
    const [r, g, b, , dim] = strip.dots;
    expect([r, g, b]).toEqual([255, 0, 0]);
    expect(dim).toBeGreaterThan(50);
    expect(dim).toBeLessThan(200);
    expect([...strip.dots.subarray(6, 12)]).toEqual([0, 0, 255, 0, 0, 0]);
    expect(shown(made, 'Q').dots.every((d) => d === 0)).toBe(true);
    // A line from the top left to the bottom right.
    expect(rows(shown(made, 'M'), 0, 8)).toEqual(Array.from({ length: 8 }, (_, y) => '.'.repeat(y) + '#' + '.'.repeat(7 - y)));
    // 12:34, with b and c lit for the 1, and the colon at the second digit.
    const digits = shown(made, 'T').dots;
    const bars = (n: number): string => [...'abcdefg.'].filter((_, i) => digits[8 * n + i]! > 0).join('');
    expect([0, 1, 2, 3].map(bars)).toEqual(['bc', 'abdeg.', 'abcdg', 'bcfg']);
  });
});

describe('sensors', () => {
  const pins = { d2: 'trig', d3: 'echo', d4: 'dht', d5: 'dq', d6: 'pir', d7: 'sw', d8: 'r1', d9: 'r2', d10: 'c1', d11: 'c2', a0: 'ldr', a1: 'tmp', a2: 'ntc', a3: 'x' };
  const parts = (distance: number, extra: { held?: string } = {}): Row[] => [
    wired('US', 'hc-sr04', { vcc: '5', trig: 'trig', echo: 'echo', gnd: '0' }, { distance }),
    wired('TH', 'dht22', { vcc: '5', data: 'dht', gnd: '0' }, { temperature: 21.5, humidity: 60 }),
    wired('W', 'ds18b20', { gnd: '0', dq: 'dq', vdd: '5' }, { temperature: 37.5 }),
    ['RW', 'resistor', 'dq 5', { ohms: 4700 }],
    wired('LDR', 'photoresistor', { 1: '5', 2: 'ldr' }, { light: 10 }),
    ['R1', 'resistor', 'ldr 0', { ohms: 10_000 }],
    wired('T', 'tmp36', { vcc: '5', out: 'tmp', gnd: '0' }, { temperature: 25 }),
    wired('N', 'thermistor', { 1: '5', 2: 'ntc' }, { temperature: 50 }),
    ['R2', 'resistor', 'ntc 0', { ohms: 10_000 }],
    wired('J', 'joystick', { gnd: '0', vcc: '5', vrx: 'x', sw: 'sw' }, { x: 100 }),
    wired('K', 'keypad', { r1: 'r1', r2: 'r2', c1: 'c1', c2: 'c2' }, extra),
    wired('PIR', 'pir', { vcc: '5', out: 'pir', gnd: '0' }),
  ];
  const senses = (distance: number, extra: { held?: string } = {}): Lab => lab('senses', pins, ...parts(distance, extra));
  const all = (made: Lab, name: string): number[] => [...made.said('U').matchAll(new RegExp(`^${name} (-?\\d+)`, 'gm'))].map((m) => Number(m[1]));

  it('are read right by a program', () => {
    const made = senses(50);
    until(made, () => all(made, 'stick').length >= 2, 6);
    // 58 µs a centimetre, give or take the millimetres that a real one scatters too.
    near(all(made, 'echo').at(-1)!, 50 * 58, 0.02);
    near(all(made, 'warm').at(-1)!, 215, 0.02);
    near(all(made, 'damp').at(-1)!, 600, 0.05);
    near(all(made, 'wire').at(-1)!, 375, 0.02);
    // 10 kΩ at 10 lux over 10 kΩ: the middle. 0.75 V at 25 °C. 3.59 kΩ at 50 °C.
    near(all(made, 'a0').at(-1)!, 512, 0.02);
    near(all(made, 'a1').at(-1)!, (0.75 / 5) * 1024, 0.02);
    near(all(made, 'a2').at(-1)!, (10 / 13.59) * 1024, 0.02);
    expect(all(made, 'a3').at(-1)).toBeGreaterThan(1000);
    expect(all(made, 'stick').at(-1)).toBe(1);
    expect(all(made, 'key')).toEqual([]);
  });

  it('notice what changes while they run, and buttons that are pressed', () => {
    const made = senses(20, { held: '5' });
    until(made, () => all(made, 'key').length >= 1, 6);
    // Row 2, column 2.
    expect(all(made, 'key')[0]).toBe(22);
    near(all(made, 'echo').at(-1)!, 20 * 58, 0.03);
    made.tell({ type: 'press', part: 'K', key: '1', down: true });
    made.tell({ type: 'press', part: 'J', key: 'stick', down: true });
    until(made, () => all(made, 'key').includes(11) && all(made, 'stick').at(-1) === 0, 4);
    made.tell({ type: 'press', part: 'J', key: 'stick', down: false });
    until(made, () => all(made, 'stick').at(-1) === 1, 4);
    // A slider is moved: the program does not start again.
    const before = made.said('U').length;
    made.load(circuit(pins, ...parts(80)));
    until(made, () => all(made, 'echo').at(-1)! > 50 * 58, 2);
    near(all(made, 'echo').at(-1)!, 80 * 58, 0.02);
    expect(made.said('U').length).toBeGreaterThan(before);
  });

  it('hear a remote, and tell warmth and motion', () => {
    const made = lab(
      'remote',
      { d2: 'ir', d4: 'dht', d6: 'pir' },
      wired('IR', 'ir-remote', { out: 'ir', gnd: '0', vcc: '5' }),
      wired('TH', 'dht11', { vcc: '5', data: 'dht', gnd: '0' }, { temperature: 30, humidity: 45 }),
      wired('PIR', 'pir', { vcc: '5', out: 'pir', gnd: '0' }, { motion: 2 }),
    ).run(1.5);
    for (const [key, code] of [['5', 0x40], ['OK', 0x1c]] as const) {
      made.tell({ type: 'press', part: 'IR', key, down: true });
      until(made, () => all(made, 'key').at(-1) === code, 1);
      made.tell({ type: 'press', part: 'IR', key, down: false });
      made.run(0.3);
    }
    expect(all(made, 'key')).toEqual([0x40, 0x1c]);
    // A DHT11 tells whole degrees and may be 2 °C and 5 % off.
    expect(Math.abs(all(made, 'warm')[0]! - 30)).toBeLessThanOrEqual(2);
    expect(Math.abs(all(made, 'damp')[0]! - 45)).toBeLessThanOrEqual(5);
    expect(made.warnings).toEqual([]);
  });
});

describe('motors', () => {
  const pins = { d2: 'i1', d3: 'i2', d4: 'i3', d5: 'i4', d6: 'rel', d8: 'bz', d9: 'sig', d10: 'en', d11: '1a', d12: '2a' };
  const moves = (): Lab =>
    lab(
      'moves',
      pins,
      wired('S', 'servo', { gnd: '0', vcc: '6', signal: 'sig' }),
      wired('ST', 'stepper', { in1: 'i1', in2: 'i2', in3: 'i3', in4: 'i4', minus: '0', plus: '6' }),
      ['B', 'battery', '6 0', { volts: 5, limit: 2 }],
      wired('K', 'relay-module', { in: 'rel', vcc: '6', gnd: '0', com: '6', no: 'no', nc: 'nc' }),
      ['R1', 'resistor', 'no 0', { ohms: 1000 }],
      ['R2', 'resistor', 'nc 0', { ohms: 1000 }],
      wired('BZ', 'buzzer-passive', { plus: 'bz', minus: '0' }),
      wired('D', 'l293d', { en12: 'en', '1a': '1a', '2a': '2a', '1y': 'm+', '2y': 'm-', gnd1: '0', vcc1: '5', vcc2: '6' }),
      ['M', 'motor-dc', 'm+ m-'],
    );

  it('go where a program sends them', () => {
    const made = moves();
    until(made, () => Math.abs(turned(made, 'S') - 30) < 1, 1);
    expect(made.volts('nc')).toBeGreaterThan(4.9);
    expect(made.volts('no')).toBeLessThan(0.01);
    until(made, () => Math.abs(turned(made, 'S') - 90) < 1, 2);
    until(made, () => made.frame.sounds!.length > 0, 2);
    const sound = made.frame.sounds!.find((s) => s.part === 'BZ')!;
    near(sound.hz, 440, 0.01);
    expect(sound.loud).toBeGreaterThan(0.9);
    expect(made.volts('no')).toBeGreaterThan(4.9);
    expect(made.volts('nc')).toBeLessThan(0.01);
    // 256 full steps of 2048 a turn, whichever way.
    until(made, () => made.frame.sounds!.length === 0, 3);
    near(Math.abs(turned(made, 'ST')), 45, 0.03);
    expect(turned(made, 'M')).toBeLessThan(-360);
    expect(made.warnings).toEqual([]);
  });

  /** So many servos on the 5 V pin of a board on USB, and what tells that the program has moved them: its relay pin. */
  const servos = (count: number): Lab => lab('moves', { d9: 'sig', d6: 'rel' }, ...Array.from({ length: count }, (_, i) => wired(`S${i + 1}`, 'servo', { gnd: '0', vcc: '5', signal: 'sig' })), ['R', 'resistor', 'rel 0', { ohms: 1000 }]);

  it('one servo with nothing to push runs from the 5 V pin of a board on USB', () => {
    const made = servos(1);
    until(made, () => made.volts('rel') > 4.5, 2);
    // The clock of the Uno may interrupt the end of a pulse, which makes it up to 10 µs longer: 1°. The servo itself lets
    // half a degree be.
    near(turned(made, 'S1'), 90, 0.017);
    expect(made.frames.flatMap((f) => f.warnings)).toEqual([]);
  });

  it('three at once make the board start again, and it says why', () => {
    const made = servos(3);
    until(made, () => made.warnings.includes('board-restarted U'), 2);
    made.run(0.6);
    // It never gets as far as the relay.
    expect(made.frames.every((f) => f.volts[made.net('rel')]! < 1)).toBe(true);
  });

  it('do not turn, and say why, when two wires of a stepper are swapped', () => {
    const made = lab(
      'moves',
      { ...pins, d3: 'i3', d4: 'i2' },
      wired('ST', 'stepper', { in1: 'i1', in2: 'i2', in3: 'i3', in4: 'i4', minus: '0', plus: '6' }),
      ['B', 'battery', '6 0', { volts: 5, limit: 2 }],
    );
    until(made, () => made.warnings.includes('stepper-order ST'), 3);
    expect(Math.abs(turned(made, 'ST'))).toBeLessThan(5);
  });

  it('stay where they are without power', () => {
    const made = moves();
    until(made, () => Math.abs(turned(made, 'S') - 30) < 1, 1);
    const [id, type, nets] = wired('S', 'servo', { gnd: '0', signal: 'sig' });
    made.load([ground, [id, type, nets]]).run(0.1);
    expect(Math.abs(turned(made, 'S') - 30)).toBeLessThan(1);
  });
});

describe('without a program', () => {
  const five: Row[] = [['B', 'battery', '5 0', { volts: 5, limit: 2 }], ground];

  it('a relay joins its contacts when its coil has 5 V', () => {
    const at = (coil: string): Lab => new Lab([...five, wired('K', 'relay', { coil1: coil, coil2: '0', com1: '5', no1: 'no', nc1: 'nc' }), ['R1', 'resistor', 'no 0'], ['R2', 'resistor', 'nc 0']]).run(0.2);
    expect([at('5').volts('no') > 4.9, at('5').volts('nc') < 0.01]).toEqual([true, true]);
    expect([at('0').volts('no') < 0.01, at('0').volts('nc') > 4.9]).toEqual([true, true]);
  });

  it('a ULN2003A pulls an output to ground when its input is high', () => {
    const made = new Lab([...five, wired('D', 'uln2003a', { in1: '5', in2: '0', gnd: '0', com: '5', out1: 'a', out2: 'b' }), ['R1', 'resistor', '5 a', { ohms: 100 }], ['R2', 'resistor', '5 b', { ohms: 100 }]]).run(0.2);
    // A Darlington pair: about 0.9 V at a small current (its datasheet, at 100 mA).
    expect(made.volts('a')).toBeGreaterThan(0.5);
    expect(made.volts('a')).toBeLessThan(1.1);
    expect(made.volts('b')).toBeGreaterThan(4.9);
  });

  it('a speaker plays what a generator gives', () => {
    const made = new Lab([['S', 'generator', 's 0', { hz: 880, volts: 1 }], ground, wired('L', 'speaker', { plus: 's', minus: '0' })]).run(0.5);
    const [sound] = made.frame.sounds!;
    expect(sound!.part).toBe('L');
    near(sound!.hz, 880, 0.01);
  });

  it('digits, bars and a colour LED show which of their lights are on', () => {
    const through = (id: string, net: string): Row => [id, 'resistor', `5 ${net}`, { ohms: 330 }];
    const made = new Lab([
      ...five,
      wired('D', 'seven-segment', { b: 'b', c: 'c', com1: '0' }),
      through('R1', 'b'),
      through('R2', 'c'),
      wired('C', 'led-rgb', { g: 'g', common: '0' }),
      through('R3', 'g'),
      wired('H', 'bargraph', { [defOf('bargraph')!.pins[0]!.id]: 'h', [defOf('bargraph')!.pins.at(-1)!.id]: '0' }),
      through('R4', 'h'),
    ]).run(0.2);
    const lit = (part: string): number[] => [...shown(made, part).dots].flatMap((dot, i) => (dot > 50 ? [i] : []));
    expect(lit('D')).toEqual([1, 2]);
    expect(lit('C')).toEqual([1]);
    expect(lit('H')).toEqual([0]);
    expect(made.warnings).toEqual([]);
  });
});

it('has something in every frame for each part that shows, turns or sounds, also without power', () => {
  const made = new Lab([ground, ...PARTS.map((def): Row => [def.type, def.type, def.pins.map(() => '-').join(' ')]).filter(([, type]) => type !== 'ground')]).run(0.05);
  const showing = new Set(made.frame.shown.map((s) => s.part));
  for (const type of ['lcd-1602', 'lcd-1602-i2c', 'oled-ssd1306', 'pixel-strip', 'pixel-ring', 'led-matrix', 'four-digits']) expect(showing.has(type), type).toBe(true);
  for (const { wide, high, dots, colour } of made.frame.shown) expect(dots.length).toBe(wide * high * (colour ? 3 : 1));
  for (const { dots } of made.frame.shown) expect(dots.every((d) => d === 0)).toBe(true);
});
