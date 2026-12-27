// The virtual boards, with real programs: each .hex in test/programs was compiled from the .ino beside it
// by arduino-cli 1.5.1 with arduino:avr 1.8.8, for arduino:avr:uno (nano-a7: arduino:avr:nano).
import { Meter } from '@anu/contract';
import { defOf } from '@anu/parts';
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { programOf, type Loaded } from '../src/program.ts';
import { Lab, near, Quick, type Row } from './helpers.ts';

vi.setConfig({ testTimeout: 30_000 });
beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

const hex = (name: string): string => readFileSync(new URL(`./programs/${name}.hex`, import.meta.url), 'utf8');
const running = (name: string, part = 'U'): Map<string, Loaded> => new Map([[part, programOf(hex(name))]]);

/** A board with its pins on the nets named in `wires`, and nothing on the others. `usb: false` takes its cable out. */
const board = (type: string, wires: Record<string, string>, props: { usb?: boolean } = {}): Row => [
  'U',
  type,
  defOf(type)!
    .pins.map((p) => wires[p.id] ?? '-')
    .join(' '),
  props,
];
const uno = (wires: Record<string, string>, props?: { usb?: boolean }): Row => board('arduino-uno', wires, props);
const ground: Row = ['G', 'ground', '0'];
/** The Uno with a red LED and 220 Ω from pin 13 to ground. */
const led: Row[] = [uno({ d13: 'p', gnd1: '0' }), ground, ['R', 'resistor', 'p a', { ohms: 220 }], ['D', 'led', 'a 0']];

/** A lab with a program on its board. */
function lab(circuit: readonly Row[], program: string): Lab {
  const made = new Lab(circuit);
  made.tell({ type: 'program', part: 'U', hex: hex(program) });
  return made;
}

/** When a net went up (true) or down through 2.5 V, looked at every `step` seconds. */
function edges(q: Quick, net: string, seconds: number, step: number): { at: number; up: boolean }[] {
  const found: { at: number; up: boolean }[] = [];
  let was = q.volts(net) > 2.5;
  for (let t = step; t <= seconds; t += step) {
    q.run(step);
    const is = q.volts(net) > 2.5;
    if (is !== was) found.push({ at: q.bench.time, up: is });
    was = is;
  }
  return found;
}

/** The pin drives through this, and pulls up through this: the model's numbers (see the part's sources). */
const [PIN_OHMS, PULL_OHMS] = [25, 35_000];

describe('the parts', () => {
  it.each([
    ['arduino-uno', 'uno', 'd0 d1 d2 d3 d4 d5 d6 d7 d8 d9 d10 d11 d12 d13 a0 a1 a2 a3 a4 a5 5v 3v3 vin reset aref gnd1 gnd2 gnd3 ioref'],
    ['arduino-nano', 'nano', 'd0 d1 d2 d3 d4 d5 d6 d7 d8 d9 d10 d11 d12 d13 a0 a1 a2 a3 a4 a5 a6 a7 5v 3v3 vin reset aref gnd1 gnd2'],
  ])('%s is a board with these pins, on USB unless told otherwise', (type, name, pins) => {
    const def = defOf(type)!;
    expect([def.category, def.board]).toEqual(['board', name]);
    expect(def.pins.map((p) => p.id).join(' ')).toBe(pins);
    expect(def.props).toEqual([{ kind: 'flag', key: 'usb', label: 'Powered by USB', default: true }]);
    expect(def.sources.some((s) => s.url?.startsWith('https://docs.arduino.cc/resources/pinouts/'))).toBe(true);
  });
});

describe('a program on the Uno', () => {
  it('blinks an LED: 250 ms on, 250 ms off, within 2 %, and the current is that of 5 V behind 25 Ω', () => {
    const q = new Quick(led, running('blink'));
    const found = edges(q, 'p', 2.2, 0.5e-3);
    expect(found.length).toBeGreaterThanOrEqual(8);
    expect(found[0]!.up).toBe(true);
    // The program starts at once, and sets its pin within 10 ms.
    expect(found[0]!.at).toBeLessThan(0.01);
    for (let i = 1; i < found.length; i++) near(found[i]!.at - found[i - 1]!.at, 0.25, 0.02);
    near(found[8]!.at - found[0]!.at, 2, 0.02);

    // On: the same current as from a 5 V battery through 25 Ω, 220 Ω and the LED.
    const on = new Quick(led, running('blink')).run(0.1);
    const same = new Quick([['V', 'battery', 'v 0', { volts: 5 }], ground, ['RP', 'resistor', 'v p', { ohms: PIN_OHMS }], ['R', 'resistor', 'p a', { ohms: 220 }], ['D', 'led', 'a 0']]).run(0.1);
    expect(same.amps('D')).toBeGreaterThan(0.005);
    near(on.amps('D'), same.amps('D'), 0.01);
    near(on.volts('p'), same.volts('p'), 0.01);
    // What goes through the LED comes out of pin 13.
    near(on.amps('U', 14), -on.amps('D'), 0.01);
    // Off: nothing.
    expect(Math.abs(on.run(0.25).amps('D'))).toBeLessThan(1e-6);
  });

  it('shows its own light (L) in the frames, on as long as pin 13 is high', () => {
    const made = lab(led, 'blink').run(0.1);
    expect(made.glow('U')).toBe(1);
    expect(made.glow('D')).toBeGreaterThan(0.1);
    made.run(0.25);
    expect(made.glow('U')).toBe(0);
    expect(made.glow('D')).toBe(0);
    const before = made.frames.length;
    made.run(2);
    const lit = made.frames.slice(before).map((f) => f.glow[0]!);
    near(lit.reduce((a, b) => a + b, 0) / lit.length, 0.5, 0.03);
    expect(made.lost).toBeLessThan(1e-6);
    expect(made.warnings).toEqual([]);
  });

  it('has no light and no current without a program, and a program can be taken off again', () => {
    const made = new Lab(led).run(0.3);
    expect(made.glow('U')).toBe(0);
    expect(Math.abs(made.amps('D'))).toBeLessThan(1e-6);
    made.tell({ type: 'program', part: 'U', hex: hex('blink') });
    made.run(0.1);
    expect(made.glow('U')).toBe(1);
    made.tell({ type: 'program', part: 'U', hex: null });
    made.run(0.5);
    expect(made.frames.slice(-20).every((f) => f.glow[0] === 0)).toBe(true);
    expect(Math.abs(made.amps('D'))).toBeLessThan(1e-6);
  });

  it('reads a voltage with analogRead: 1023 for 5 V, within one step', () => {
    // 5 V over 10 kΩ and 4.7 kΩ: 1.5986 V, which is 327.4 steps. And the 3.3 V pin: 675.8 steps.
    const divider: Row[] = [uno({ a0: 'x', '5v': 'v', gnd1: '0' }), ground, ['R1', 'resistor', 'v x', { ohms: 10_000 }], ['R2', 'resistor', 'x 0', { ohms: 4700 }]];
    const made = lab(divider, 'analog').run(0.3);
    near(made.volts('x'), (5 * 4700) / 14_700, 0.001);
    const read = made.said('U').trim().split(/\s+/).map(Number);
    expect(read.length).toBeGreaterThanOrEqual(10);
    for (const value of read) expect(Math.abs(value - 327.4)).toBeLessThanOrEqual(1);

    const from3v3 = lab([uno({ a0: 'x', '3v3': 'x', gnd1: '0' }), ground], 'analog').run(0.3);
    near(from3v3.volts('x'), 3.3, 0.01);
    for (const value of from3v3.said('U').trim().split(/\s+/).map(Number)) expect(Math.abs(value - 675.8)).toBeLessThanOrEqual(1.5);
  });

  it('makes PWM with all three timers: the right share of the time on, and the right frequency', () => {
    const meters: Row[] = [uno({ d5: 'five', d9: 'nine', d3: 'three', gnd1: '0' }), ground, ['V5', 'voltmeter', 'five 0'], ['V9', 'voltmeter', 'nine 0'], ['V3', 'voltmeter', 'three 0']];
    // analogWrite(5, 128) is on for 129 of 256 counts of timer 0; pins 9 and 3 count up and down: 64 and 191 of 255.
    const duty = { V5: 129 / 256, V9: 64 / 255, V3: 191 / 255 };
    const made = lab(meters, 'pwm').run(0.5);
    for (const [id, share] of Object.entries(duty)) {
      near(made.meter(id, Meter.meanVolts), 5 * share, 0.01);
      near(made.meter(id, Meter.rmsVolts), 5 * Math.sqrt(share), 0.01);
    }
    // 16 MHz / 64 / 256 = 976.6 Hz, and 16 MHz / 64 / 510 = 490.2 Hz.
    const q = new Quick(meters, running('pwm')).run(0.05);
    for (const [net, hz] of [['five', 976.5625], ['nine', 490.196], ['three', 490.196]] as const) {
      const ups = edges(q, net, 0.1, 10e-6).filter((e) => e.up);
      near((ups.length - 1) / (ups.at(-1)!.at - ups[0]!.at), hz, 0.01);
    }
  });

  it('reads a button with INPUT_PULLUP: the pin is held high through its pull-up until the button joins it to ground', () => {
    const button: Row[] = [uno({ d2: 'b', d12: 'out', gnd1: '0' }), ground, ['S', 'push-button', 'b 0'], ['R', 'resistor', 'out 0', { ohms: 10_000 }]];
    const made = lab(button, 'pullup').run(0.1);
    near(made.volts('b'), 5, 0.001);
    expect(made.volts('out')).toBeLessThan(0.1);
    made.tell({ type: 'press', part: 'S', down: true });
    made.run(0.1);
    expect(made.volts('b')).toBeLessThan(0.01);
    near(made.volts('out'), (5 * 10_000) / (10_000 + PIN_OHMS), 0.001);
    // The pull-up's current comes out of pin 2: between 5 V / 50 kΩ and 5 V / 20 kΩ in the datasheet, 5 V / 35 kΩ here.
    near(made.amps('U', 3), -5 / PULL_OHMS, 0.01);
    expect(-made.amps('U', 3)).toBeGreaterThan(5 / 50_000);
    expect(-made.amps('U', 3)).toBeLessThan(5 / 20_000);
    made.tell({ type: 'press', part: 'S', down: false });
    made.run(0.1);
    expect(made.volts('out')).toBeLessThan(0.1);
    expect(made.warnings).toEqual([]);
  });

  it('counts edges with an interrupt', () => {
    // 20 Hz from 0 to 5 V on pin 2: a falling edge every 50 ms, the first at 25 ms.
    const wave: Row[] = [uno({ d2: 's', d12: 'out', gnd1: '0' }), ground, ['S', 'generator', 's 0', { wave: 'square', hz: 20, volts: 2.5, offset: 2.5 }], ['R', 'resistor', 'out 0', { ohms: 10_000 }]];
    const made = lab(wave, 'interrupt').run(1.01);
    expect(made.said('U').trim().split(/\s+/).map(Number)).toEqual(Array.from({ length: 20 }, (_, i) => i + 1));
    // Pin 12 flips on every one of them: 10 Hz.
    const ups = edges(new Quick(wave, running('interrupt')), 'out', 1.01, 1e-3).filter((e) => e.up);
    expect(ups.length).toBe(10);
    near(ups[9]!.at - ups[0]!.at, 0.9, 0.01);
  });

  it('keeps time with millis(): pin 8 flips every 10 ms within 2 %, and the time it prints is the simulated time', () => {
    const q = new Quick([uno({ d8: 'out', gnd1: '0' }), ground, ['R', 'resistor', 'out 0', { ohms: 10_000 }]], running('millis'));
    const found = edges(q, 'out', 1, 0.1e-3);
    expect(found.length).toBeGreaterThanOrEqual(98);
    near(found[90]!.at - found[10]!.at, 0.8, 0.02);
    // No flip is more than a millisecond or so late, as millis() counts in steps of 1.024 ms.
    for (let i = 1; i < found.length; i++) expect(Math.abs(found[i]!.at - found[i - 1]!.at - 0.01)).toBeLessThan(0.0025);

    const made = lab([uno({ gnd1: '0' }), ground], 'millis').run(1.05);
    const printed = made.said('U').trim().split(/\s+/).map(Number);
    expect(printed.length).toBe(10);
    printed.forEach((ms, i) => {
      expect(ms).toBeGreaterThanOrEqual(100 * (i + 1));
      expect(ms).toBeLessThanOrEqual(100 * (i + 1) + 2);
    });
  });

  it('prints to the serial monitor and reads what is typed into it', () => {
    const made = lab([uno({ gnd1: '0' }), ground], 'echo').run(0.1);
    expect(made.said('U')).toBe('ready\r\n');
    made.tell({ type: 'serial-in', part: 'U', text: 'hello, Anu\n' });
    made.run(0.1);
    expect(made.said('U')).toBe('ready\r\nHELLO, ANU\n');
    // Typed while paused, it is read when the circuit runs on.
    made.tell({ type: 'pause' });
    made.tell({ type: 'serial-in', part: 'U', text: 'x' });
    expect(made.said('U')).toBe('ready\r\nHELLO, ANU\n');
    made.run(0.1);
    expect(made.said('U')).toBe('ready\r\nHELLO, ANU\nX');
  });
});

describe('programs and the circuit', () => {
  it('keeps the program running when the circuit changes, starts it again on reset, and with the same program sent again', () => {
    const made = lab([uno({ gnd1: '0' }), ground], 'echo').run(0.2);
    made.load([uno({ gnd1: '0', d7: 'x' }), ground, ['R', 'resistor', 'x 0']]);
    made.run(0.2);
    expect(made.said('U')).toBe('ready\r\n');
    near(made.frame.time, 0.4, 0.02);
    made.tell({ type: 'reset' });
    made.run(0.2);
    expect(made.said('U')).toBe('ready\r\nready\r\n');
    near(made.frame.time, 0.2, 0.05);
    made.tell({ type: 'program', part: 'U', hex: hex('echo') });
    made.run(0.2);
    expect(made.said('U')).toBe('ready\r\nready\r\nready\r\n');
    expect(made.heard.some((m) => m.type === 'program-failed' || m.type === 'failed')).toBe(false);
  });

  it('takes a program before the circuit is there', () => {
    const made = new Lab();
    made.tell({ type: 'program', part: 'U', hex: hex('echo') });
    made.load([uno({ gnd1: '0' }), ground]).run(0.2);
    expect(made.said('U')).toBe('ready\r\n');
  });

  it('prints without a pause at 115200 baud, every letter, without working through each bit on a pin that nobody looks at', () => {
    const line = 'the quick brown fox jumps over the lazy dog 0123456789\r\n';
    /** What it printed in 20 ms, and how many times the circuit had something to do. */
    const work = (wires: Record<string, string>, more: Row[]): { said: string; steps: number } => {
      const q = new Quick([uno({ gnd1: '0', ...wires }), ground, ...more], running('flood'));
      q.run(0.01);
      q.bench.said();
      const step = vi.spyOn(Reflect.get(q.bench, 'engine') as { step(): void }, 'step');
      q.run(0.02);
      return { said: q.bench.said().map((s) => s.text).join(''), steps: step.mock.calls.length };
    };
    const bare = work({}, []);
    const seen = work({ d1: 'tx' }, [['R', 'resistor', 'tx 0', { ohms: 10_000 }]]);
    // The nearest that 16 MHz can come to 115200 baud is 117647, with 10 bits for a letter: 235. avr8js takes half a bit more.
    expect(bare.said.length).toBeGreaterThan(0.94 * 235);
    expect(bare.said.length).toBeLessThanOrEqual(236);
    expect(line.repeat(6)).toContain(bare.said);
    expect(Math.abs(seen.said.length - bare.said.length)).toBeLessThan(3);
    expect(bare.steps).toBeLessThan(seen.steps / 2);
  });

  it('takes a very long text for its serial port at once', () => {
    const q = new Quick([uno({ gnd1: '0' }), ground], running('blink'));
    expect(() => q.bench.type('U', 'x'.repeat(1_000_000))).not.toThrow();
    q.run(0.01);
  });

  it('runs the same where a page forbids code made from text, only slower', () => {
    const pwm = [uno({ d3: '3', d5: '5', d9: '9', gnd1: '0' }), ground];
    const record = (): number[] => {
      const q = new Quick(pwm, running('pwm'));
      return ['3', '5', '9'].flatMap((net) => edges(q, net, 0.01, 1e-5).map((e) => e.at));
    };
    const usual = record();
    let refused = 0;
    vi.stubGlobal('Function', function () {
      refused++;
      throw new EvalError('forbidden by the page');
    });
    try {
      expect(record()).toEqual(usual);
    } finally {
      vi.unstubAllGlobals();
    }
    expect(usual.length).toBeGreaterThan(10);
    expect(refused).toBeGreaterThan(0);
  });

  it('says so when a program cannot be started, and goes on with the one it had', () => {
    const made = lab([uno({ gnd1: '0' }), ground, ['R', 'resistor', '0 x']], 'echo').run(0.1);
    const failed = (): string[] => made.heard.flatMap((m) => (m.type === 'program-failed' ? [`${m.part}: ${m.text}`] : []));
    // A wrong checksum in the second line, text that is no HEX at all, a file with no end, and one too big for the chip.
    const lines = hex('echo').split('\n');
    const bad = [
      [lines[0], lines[1]!.slice(0, -2) + (lines[1]!.endsWith('00') ? '01' : '00'), ...lines.slice(2)].join('\n'),
      'void setup() {}',
      lines.slice(0, 3).join('\n'),
      ':020000021000EC\n:10F00000000000000000000000000000000000000000\n:00000001FF\n',
    ];
    bad.forEach((text, i) => {
      made.tell({ type: 'program', part: 'U', hex: text });
      expect(failed().length).toBe(i + 1);
      expect(failed()[i]).toMatch(/^U: The program can't be started: \S/);
    });
    made.tell({ type: 'program', part: 'R', hex: hex('echo') });
    expect(failed()[4]).toMatch(/^R: The program can't be started: this part is not a board/);
    made.tell({ type: 'serial-in', part: 'U', text: 'still here' });
    made.run(0.1);
    expect(made.said('U')).toBe('ready\r\nSTILL HERE');
    expect(made.heard.some((m) => m.type === 'failed')).toBe(false);
  });

  it('starts the program again when the reset pin is pulled low and let go', () => {
    const made = lab([uno({ reset: 'r', gnd1: '0' }), ground, ['S', 'push-button', 'r 0']], 'echo').run(0.1);
    near(made.volts('r'), 5, 0.01);
    made.tell({ type: 'press', part: 'S', down: true });
    made.run(0.1);
    made.tell({ type: 'serial-in', part: 'U', text: 'lost' });
    made.run(0.1);
    expect(made.said('U')).toBe('ready\r\n');
    made.tell({ type: 'press', part: 'S', down: false });
    made.run(0.1);
    expect(made.said('U')).toBe('ready\r\nready\r\n');
  });
});

describe('power', () => {
  const blinking = (wires: Record<string, string>, usb: boolean, more: Row[]): Row[] => [uno({ d13: 'p', gnd1: '0', ...wires }, { usb }), ground, ['R', 'resistor', 'p a', { ohms: 220 }], ['D', 'led', 'a 0'], ...more];

  it('gives 5 V and 3.3 V on USB, with a ground symbol or without', () => {
    for (const rows of [[uno({ '5v': 'v', '3v3': 'w', gnd1: '0', ioref: 'i' }), ground], [uno({ '5v': 'v', '3v3': 'w', gnd1: '0', ioref: 'i' })]] as Row[][]) {
      const made = new Lab([...rows, ['R1', 'resistor', 'v 0', { ohms: 1000 }], ['R2', 'resistor', 'w 0', { ohms: 1000 }]]).run(0.2);
      near(made.volts('v'), 5, 0.001);
      near(made.volts('i'), 5, 0.001);
      near(made.volts('w'), 3.3, 0.01);
      near(made.amps('R1'), 0.005, 0.001);
      near(made.amps('R2'), 0.0033, 0.01);
      // What the resistors take comes out of the 5V pin (21) and the 3.3V pin (22).
      near(made.amps('U', 21), -0.005, 0.01);
      near(made.amps('U', 22), -0.0033, 0.01);
      expect(made.lost).toBeLessThan(1e-6);
      expect(made.warnings).toEqual([]);
    }
  });

  it('does nothing without USB and without power, and runs from 9 V on VIN or from 5 V on its 5V pin', () => {
    const off = lab(blinking({}, false, []), 'blink').run(0.2);
    expect(off.glow('U')).toBe(0);
    expect(Math.abs(off.amps('D'))).toBeLessThan(1e-6);

    const vin = lab(blinking({ vin: 'in', '5v': 'v' }, false, [['V', 'battery', 'in 0', { volts: 9 }]]), 'blink').run(0.1);
    near(vin.volts('v'), 5, 0.02);
    expect(vin.glow('U')).toBe(1);
    expect(vin.amps('D')).toBeGreaterThan(0.005);
    // What the board and the LED take goes in at VIN (pin 23).
    expect(vin.amps('U', 23)).toBeGreaterThan(vin.amps('D'));
    expect(vin.lost).toBeLessThan(1e-6);

    const direct = lab(blinking({ '5v': 'v' }, false, [['V', 'battery', 'v 0', { volts: 5 }]]), 'blink').run(0.1);
    expect(direct.glow('U')).toBe(1);
    expect(direct.amps('U', 21)).toBeGreaterThan(direct.amps('D'));
    expect(direct.warnings).toEqual([]);
  });

  it.each([
    ['arduino-uno', 100, []],
    ['arduino-uno', 47, ['board-3v3 U']],
    ['arduino-nano', 100, []],
    ['arduino-nano', 47, ['board-3v3 U']],
  ])('%s with %d Ω on its 3.3 V pin, which is made for 50 mA: %j', (type, ohms, says) => {
    const nets = defOf(type)!.pins.map((p) => ({ '3v3': 'w', gnd1: '0' })[p.id] ?? '-').join(' ');
    const made = new Lab([['U', type, nets], ground, ['R', 'resistor', 'w a', { ohms: ohms / 2 }], ['R2', 'resistor', 'a 0', { ohms: ohms / 2 }]]).run(0.2);
    expect(made.warnings).toEqual(says);
  });

  it('warns when the 5V pin is asked for more than USB gives', () => {
    const made = new Lab([uno({ '5v': 'v', gnd1: '0' }), ground, ['R', 'resistor', 'v 0', { ohms: 5 }]]).run(1);
    expect(made.warnings).toContain('supply-limit U');
    expect(made.volts('v')).toBeLessThan(3);
    near(-made.amps('U', 21), 0.5, 0.05);
  });

  it('shares the current between its ground pins by where it comes back', () => {
    // The LED goes back to the second ground pin, and only the first is joined to the ground symbol.
    const made = lab([uno({ d7: 'p', gnd1: '0', gnd2: 'back' }), ground, ['R', 'resistor', 'p a', { ohms: 220 }], ['D', 'led', 'a back']], 'output').run(0.2);
    expect(made.amps('D')).toBeGreaterThan(0.005);
    near(made.amps('U', 27), made.amps('D'), 0.001);
    expect(Math.abs(made.amps('U', 26))).toBeLessThan(1e-9);
    expect(Math.abs(made.volts('back'))).toBeLessThan(1e-9);
    // The engine lets 1.7 nA leak out of the open 3.3 V pin, which no part takes.
    expect(made.lost).toBeLessThan(1e-6);
  });
});

describe('what a pin can give', () => {
  const load = (ohms: number): Row[] => [uno({ d7: 'hi', d6: 'lo', '5v': 'v', gnd1: '0' }), ground, ['R1', 'resistor', 'hi 0', { ohms }], ['R2', 'resistor', 'v lo', { ohms }]];

  it.each([
    [330, []],
    [150, ['pin-current U']],
    [47, ['output-overload U']],
  ])('with %d Ω from a high pin to ground and from 5 V to a low pin: %j', (ohms, says) => {
    const made = lab(load(ohms), 'output').run(1);
    // 5 V over the resistor and the 25 Ω of the pin, out of pin 7 and into pin 6.
    near(made.amps('U', 8), -5 / (ohms + PIN_OHMS), 0.01);
    near(made.amps('U', 7), 5 / (ohms + PIN_OHMS), 0.01);
    expect(made.warnings).toEqual(says);
    expect(made.lost).toBeLessThan(1e-6);
  });

  it('stays inside the datasheet at 20 mA: at least 4.2 V high and at most 0.9 V low', () => {
    const made = lab(load(225), 'output').run(0.2);
    near(-made.amps('U', 8), 0.02, 0.01);
    expect(made.volts('hi')).toBeGreaterThanOrEqual(4.2);
    expect(made.volts('lo')).toBeLessThanOrEqual(0.9);
  });
});

describe('the Nano', () => {
  it('runs a program too, and reads A7, which the Uno does not have', () => {
    const made = new Lab([board('arduino-nano', { a7: 'x', '5v': 'v', gnd2: '0' }), ground, ['R1', 'resistor', 'v x', { ohms: 10_000 }], ['R2', 'resistor', 'x 0', { ohms: 4700 }]]);
    made.tell({ type: 'program', part: 'U', hex: hex('nano-a7') });
    made.run(0.3);
    const read = made.said('U').trim().split(/\s+/).map(Number);
    expect(read.length).toBeGreaterThanOrEqual(10);
    for (const value of read) expect(Math.abs(value - 327.4)).toBeLessThanOrEqual(1);
    expect(made.warnings).toEqual([]);
  });
});
