// The virtual Pico with real programs: Python on the official MicroPython, and a compiled one. Time is fake, so it is exact.
import type { BoardProgram, PropValue } from '@anu/contract';
import { defOf } from '@anu/parts';
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Lab, near, readAsset, type Row } from './helpers.ts';

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());
vi.setConfig({ testTimeout: 60_000 });

/** A Pico with these of its pins joined to nets; its grounds are on 0. */
const pico = (wires: Record<string, string>, props: Record<string, PropValue> = {}): Row => [
  'U',
  'pico',
  defOf('pico')!
    .pins.map((p) => wires[p.id] ?? (p.role === 'ground' ? '0' : '-'))
    .join(' '),
  props,
];
const python = (text: string, more: Record<string, string> = {}): BoardProgram => ({ kind: 'python', files: Object.entries({ 'main.py': text, ...more }).map(([name, code]) => ({ name, text: code })) });

/** Puts a program on the Pico of a circuit and waits until it is ready. */
async function start(circuit: readonly Row[], program: BoardProgram): Promise<Lab> {
  const lab = new Lab(circuit, readAsset);
  lab.tell({ type: 'program', part: 'U', program });
  await ready(lab);
  return lab;
}
const ready = (lab: Lab): Promise<void> => vi.waitFor(() => expect(lab.heard.some((m) => m.type === 'program-failed' || (m.type === 'program-state' && m.state === 'running'))).toBe(true), { timeout: 50_000 });
const states = (lab: Lab): string[] => lab.heard.flatMap((m) => (m.type === 'program-state' ? [m.state] : []));
const errors = (lab: Lab): object[] => lab.heard.flatMap((m) => (m.type === 'program-error' ? [{ text: m.text, at: m.at }] : []));

describe('Python on a Pico', () => {
  it('blinks an LED at the pace of the program, with 3.3 V and the current its resistor lets through', async () => {
    const lab = await start(
      [pico({ gp15: 'out' }), ['R', 'resistor', 'out a', { ohms: 330 }], ['D', 'led', 'a 0']],
      python('from machine import Pin\nimport time\nled = Pin(15, Pin.OUT)\nwhile True:\n    led.toggle()\n    time.sleep_ms(100)\n'),
    );
    expect(states(lab)).toEqual(['loading', 'running']);
    lab.run(1);
    const flips = lab.frames.map((f) => f.volts[lab.net('out')]! > 1.6).filter((on, i, all) => i > 0 && on !== all[i - 1]).length;
    expect(flips).toBeGreaterThanOrEqual(8);
    expect(flips).toBeLessThanOrEqual(10);
    const lit = lab.frames.find((f) => f.volts[lab.net('out')]! > 2.5)!;
    expect(lit.volts[lab.net('out')]).toBeLessThan(3.3);
    expect(lab.warnings).toEqual([]);
  });

  it('prints, imports another file of the project, and reads what is typed', async () => {
    const lab = await start([pico({})], python('import tools\nprint("grüß", tools.twice(21))\nname = input("name? ")\nprint("hi", name)\n', { 'tools.py': 'def twice(x):\n    return 2 * x\n' }));
    lab.run(0.3);
    expect(lab.said('U')).toBe('grüß 42\r\nname? ');
    lab.tell({ type: 'serial-in', part: 'U', text: 'Ada\r' });
    lab.run(0.3);
    expect(lab.said('U')).toContain('hi Ada\r\n');
    expect(states(lab)).toEqual(['loading', 'running', 'ended']);
    expect(errors(lab)).toEqual([]);
  });

  it('measures a voltage at an analog input', async () => {
    const lab = await start(
      [pico({ '3v3': 'v3', gp26: 'mid' }), ['R1', 'resistor', 'v3 mid', { ohms: 10_000 }], ['R2', 'resistor', 'mid 0', { ohms: 10_000 }]],
      python('from machine import ADC\nprint(ADC(26).read_u16())\n'),
    );
    lab.run(0.3);
    near(Number(lab.said('U').split('\r')[0]), 32768, 0.01);
    near(lab.volts('v3'), 3.3, 0.01);
  });

  it('drives a pin with PWM', async () => {
    const lab = await start([pico({ gp2: 'out' }), ['R', 'resistor', 'out c', { ohms: 1000 }], ['C', 'capacitor', 'c 0', { farads: 10e-6 }]], python('from machine import Pin, PWM\np = PWM(Pin(2), freq=5000, duty_u16=16384)\nwhile True:\n    pass\n'));
    lab.run(0.4);
    near(lab.volts('c'), 3.3 / 4, 0.03);
  });

  it('reads a button through its own pull-up', async () => {
    const lab = await start([pico({ gp14: 'in' }), ['B', 'push-button', 'in 0']], python('from machine import Pin\nb = Pin(14, Pin.IN, Pin.PULL_UP)\nled = Pin("LED", Pin.OUT)\nwhile True:\n    led.value(not b.value())\n'));
    lab.run(0.2);
    near(lab.volts('in'), 3.3, 0.02);
    expect(lab.glow('U')).toBe(0);
    lab.tell({ type: 'press', part: 'B', down: true });
    lab.run(0.1);
    expect(lab.glow('U')).toBe(1);
  });

  it.each([
    ['a mistake in the writing', 'x = 1\nif x\n    print(x)\n', 'SyntaxError: invalid syntax', { file: 'main.py', line: 2 }],
    ['a name that is not there', 'x = 1\n\nprint(y)\n', "NameError: name 'y' isn't defined", { file: 'main.py', line: 3 }],
    ['a mistake in an imported file', 'import tools\ntools.go()\n', 'ZeroDivisionError: divide by zero', { file: 'tools.py', line: 2 }],
  ])('shows file and line of %s', async (_, text, error, at) => {
    const lab = await start([pico({})], python(text, { 'tools.py': 'def go():\n    return 1 / 0\n' }));
    lab.run(0.3);
    expect(errors(lab)).toEqual([{ text: error, at }]);
    expect(states(lab).at(-1)).toBe('ended');
  });

  it('starts from the beginning after a reset, and again when RUN was low', async () => {
    const lab = await start([pico({ run: 'run' }), ['B', 'push-button', 'run 0']], python('import time\nn = 0\nwhile True:\n    print(n)\n    n += 1\n    time.sleep_ms(50)\n'));
    lab.run(0.3);
    lab.tell({ type: 'pause' });
    lab.tell({ type: 'reset' });
    const before = lab.said('U').length;
    lab.run(0.3);
    expect(lab.said('U').slice(before)).toMatch(/^0\r\n1\r\n2\r\n/);
    lab.tell({ type: 'press', part: 'B', down: true });
    lab.run(0.1);
    const down = lab.said('U').length;
    lab.run(0.2);
    expect(lab.said('U').length).toBe(down);
    lab.tell({ type: 'press', part: 'B', down: false });
    lab.run(0.3);
    expect(lab.said('U').slice(down)).toMatch(/^0\r\n1\r\n/);
  });

  it('runs from a battery at VSYS without USB, and not at all without either', async () => {
    const print = python('print("on")\n');
    const battery: Row[] = [pico({ vsys: 'v', '3v3': 'v3' }, { usb: false }), ['V', 'battery', 'v 0', { volts: 3 }]];
    const lab = await start(battery, print);
    lab.run(0.3);
    expect(lab.said('U')).toContain('on');
    near(lab.volts('v3'), 3.3, 0.01);
    const dead = await start([pico({}, { usb: false })], print);
    dead.run(0.3);
    expect(dead.said('U')).toBe('');
  });

  it('warns about 5 V on a pin', async () => {
    const lab = await start([pico({ vbus: 'v5', gp3: 'in' }), ['R', 'resistor', 'v5 in', { ohms: 1000 }]], python('print("on")\n'));
    lab.run(0.3);
    expect(lab.warnings).toContain('pin-over-3v3 U');
  });
});

describe('a compiled program on a Pico', () => {
  it('runs a UF2 file, and says what is wrong with one that is not for it', async () => {
    // Blink and Serial.println, built with the Arduino core for the RP2040.
    // The compiler had put the path of the build folder in it. In its place is "/arduino____…", as long as it was. For
    // a new build use the flag -ffile-prefix-map=<build folder>=/arduino, so that no path of a computer gets in here.
    const bytes = new Uint8Array(readFileSync(new URL('./programs/pico-blink-serial.uf2', import.meta.url)));
    const lab = await start([pico({})], { kind: 'uf2', bytes });
    lab.run(3);
    expect(lab.said('U').length).toBeGreaterThan(3);
    const glow = lab.frames.map((f) => f.glow[0]);
    expect(glow).toContain(0);
    expect(glow).toContain(1);
    for (const [broken, why] of [
      [new Uint8Array(1024), 'this is not a UF2 file'],
      [bytes.slice(0, 5120), 'a part of the UF2 file is missing'],
    ] as const) {
      const other = await start([pico({})], { kind: 'uf2', bytes: broken });
      expect(other.heard.find((m) => m.type === 'program-failed')?.text).toBe(`The program can't be started: ${why}`);
    }
  });

  it('says why a program crashed', async () => {
    const lab = await start([pico({})], python('import machine\nprint("on")\nmachine.mem32[0x50000000 - 4]\n'));
    lab.run(0.5);
    expect(errors(lab)).toEqual([{ text: expect.stringMatching(/^The program crashed: it read an address with nothing there/), at: null }]);
  });
});

it('says plainly when the files for a board are not there, and that another board cannot run Python', async () => {
  const page = new Lab([pico({})]);
  page.tell({ type: 'program', part: 'U', program: python('print(1)\n') });
  await ready(page);
  expect(page.heard.find((m) => m.type === 'program-failed')?.text).toBe("The program can't be started: this board needs the Anu desktop app");
  const uno = await start([['U', 'arduino-uno', defOf('arduino-uno')!.pins.map((p) => (p.role === 'ground' ? '0' : '-')).join(' ')]], python('print(1)\n'));
  expect(uno.heard.find((m) => m.type === 'program-failed')?.text).toBe("The program can't be started: it cannot run Python");
});
