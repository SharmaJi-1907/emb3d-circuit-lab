// The examples. First the ten lab circuits of the plan, as the user gets them: built with the same commands, then simulated and compared with a
// formula or with ngspice (the decks are in packages/sim/test/ngspice). The limits come from the plan and were set before the first run:
// 1 % for resistors, 2 % for timing and gain, 3 % with diodes, transistors or coils.
//
// The examples with an Arduino run their real programs: each .hex in test/programs was built from the example's code with
// arduino-cli (see build.ts there). Those in Python run on the MicroPython of the simulated Pico.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { netsOf } from '@anu/document';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { programOf } from '../../sim/src/program.ts';
import type { PropValue, Shown } from '@anu/contract';
import { lost, Lab, near, Quick, readAsset, type NamedNetlist } from '../../sim/test/helpers.ts';
import { buildExample, EXAMPLES } from '../src/app/examples.ts';
import { defOf, newEditor } from './helpers.ts';
import builtFrom from './programs/built-from.json' with { type: 'json' };

// On a busy computer these long runs need more than the usual 5 s. How long they take says nothing about the circuits.
vi.setConfig({ testTimeout: 60_000 });

/** The netlist of an example. Its nets are named after their pins, such as `led.a`. */
function drawn(id: string): NamedNetlist {
  const editor = newEditor();
  editor.run('Example', buildExample(EXAMPLES.find((x) => x.id === id)!));
  const { netlist, of } = netsOf(editor.circuit, defOf, 1);
  const names = new Map(netlist.parts.flatMap((p) => defOf(p.type)!.pins.map((pin) => [`${p.id}.${pin.id}`, of({ part: p.id, pin: pin.id })!] as const)));
  return { ...netlist, names };
}
const lab = (id: string): Quick => new Quick(drawn(id));

/** The built program of an example with a board, as Intel HEX text. */
const hex = (id: string): string => readFileSync(new URL(`./programs/${id}.hex`, import.meta.url), 'utf8');
const withArduino = EXAMPLES.filter((x) => x.code !== undefined && x.file === undefined);
const inPython = EXAMPLES.filter((x) => x.file === 'main.py');
/** An example with a board, running its program. `props` changes a part first, as a user's hand would. */
function running(id: string, props: Record<string, Record<string, number>> = {}): Quick {
  const list = drawn(id);
  const parts = list.parts.map((p) => ({ ...p, props: { ...p.props, ...props[p.id] } }));
  return new Quick({ ...list, parts }, new Map([['uno', programOf(hex(id))]]));
}
/** What flows through the LED while a pin of the board is high: 5 V through the pin's 25 Ω, 220 Ω and the red LED (1.64 V plus 12 Ω). */
const LIT = (5 - 1.64) / (25 + 220 + 12);

describe('the ten lab circuits', () => {
  it('1. voltage divider (1 %)', () => near(lab('divider').volts('bottom.1'), (9 * 2200) / 3200, 0.01));

  it('2. LED with a resistor (3 %)', () => {
    // 1.64 V plus 12 Ω: what the simulator's red LED was fitted to.
    near(lab('led').amps('led'), (9 - 1.64) / (470 + 12), 0.03);
  });

  it('3. RC charging (2 %)', () => {
    const c = lab('charging');
    for (let k = 1; k <= 5; k++) near(c.run(1).volts('capacitor.1'), 5 * (1 - Math.exp(-k)), 0.02);
  });

  it('4. RL current rise (3 %)', () => {
    const c = lab('coil');
    const [final, tau, half] = [5 / 160, 0.1 / 160, 1 / 400];
    // Once every turn is like the last, it starts each rise from what the fall has left.
    const left = final / (1 + Math.exp(half / tau));
    c.run(20 * 2 * half);
    for (let k = 1; k <= 4; k++) near(c.run(tau).amps('coil'), final - (final - left) * Math.exp(-k), 0.03);
  });

  it('5. half-wave rectifier (rectifier.cir): 3 % of the voltage and of the ripple', () => {
    const c = lab('rectifier').run(0.8);
    const { mean, top, bottom } = c.sample(0.2, 4000, () => c.volts('capacitor.plus'));
    near(mean, 6.892779, 0.03);
    near(top - bottom, 7.436762 - 6.362913, 0.03);
  });

  it('6. Zener regulator (3 %)', () => {
    // 5.1 V at 49 mA and 7 Ω, from the datasheet, with what the load takes off.
    near(lab('zener').volts('zener.k'), (5.1 + 7 * (9 / 100 - 0.049)) / (1 + 7 / 100 + 7 / 1000), 0.03);
  });

  it('7. transistor as a switch (switch.cir): 3 % when on, nothing when off', () => {
    const c = lab('transistor');
    expect(Math.abs(c.run(0.01).amps('led'))).toBeLessThan(1e-6);
    c.bench.press(new Set(['button']));
    near(c.run(0.01).amps('led'), 0.015086881, 0.03);
    expect(c.volts('transistor.c')).toBeLessThan(0.2);
  });

  it('8. op-amp amplifier, gain of 11 (2 %)', () => {
    const c = lab('amplifier').run(0.02);
    const wave = (net: string): { mean: number; height: number } => {
      const { mean, top, bottom } = c.sample(0.02, 2000, () => c.volts(net));
      return { mean, height: top - bottom };
    };
    const [before, after] = [wave('generator.out'), wave('amplifier.out1')];
    near(before.height, 0.5, 0.02);
    near(after.height / before.height, 11, 0.02);
    near(after.mean / before.mean, 11, 0.02);
  });

  it("9. 555 blinker (2 %), with the discharge pin's voltage in the formula", () => {
    const [ra, rb, farads] = [10_000, 47_000, 1e-5];
    const step = 1e-4;
    const c = lab('blinker').run(1);
    const { all } = c.sample(4, 4 / step, () => c.volts('timer.out'));
    const edge = (up: boolean): number[] => all.flatMap((v, k) => (k && v > 4.5 === up && all[k - 1]! > 4.5 !== up ? [k * step] : []));
    const rises = edge(true);
    const fall = edge(false).find((t) => t > rises[0]!)!;
    // 37 mV and 9.52 Ω at the current of the upper resistor and, on average, of the lower one.
    const pin = 0.037 + 9.52 * (9 / ra + 4.5 / rb);
    const [high, low] = [Math.LN2 * (ra + rb) * farads, rb * farads * Math.log((6 - pin) / (3 - pin))];
    near(fall - rises[0]!, high, 0.02);
    near((rises.at(-1)! - rises[0]!) / (rises.length - 1), high + low, 0.02);
  });

  it("10. MOSFET driving a motor's coil (motor.cir): current within 3 %, no spike", () => {
    const cycle = 1 / 490;
    const c = lab('motor').run(20 * cycle);
    let peak = 0;
    const { mean } = c.sample(20 * cycle, 4000, () => {
      peak = Math.max(peak, c.volts('mosfet.d'));
      return c.amps('coil');
    });
    near(mean, 0.2337197, 0.03);
    near(peak, 12.8882, 0.03);
  });
});

describe('the examples with a board, running their real programs', () => {
  afterEach(() => void vi.useRealTimers());

  it('have a program that was built from the code they show', () => {
    expect(withArduino.map((x) => x.id).sort()).toEqual(Object.keys(builtFrom).sort());
    for (const x of withArduino) {
      const now = createHash('sha256').update(x.code!).digest('hex');
      expect(now, `the code of ${x.id} changed: run node packages/ui/test/programs/build.ts`).toBe(builtFrom[x.id as keyof typeof builtFrom]);
    }
  });

  it('blink: the LED on pin 13 is lit for half a second and dark for half a second (3 %, 2 % for the time)', () => {
    const c = running('uno-blink');
    const step = 0.005;
    const { all } = c.sample(3, 3 / step, () => c.amps('led'));
    const lit = all.filter((amps) => amps > LIT / 2);
    near(lit.reduce((a, b) => a + b, 0) / lit.length, LIT, 0.03);
    expect(Math.max(...all.filter((amps) => amps <= LIT / 2).map(Math.abs))).toBeLessThan(1e-6);
    const rises = all.flatMap((amps, k) => (k && amps > LIT / 2 && all[k - 1]! <= LIT / 2 ? [k * step] : []));
    expect(rises.length).toBeGreaterThanOrEqual(2);
    near(rises[1]! - rises[0]!, 1, 0.02);
    near(lit.length / all.length, 0.5, 0.02);
  });

  for (const position of [30, 80]) {
    it(`knob: turned to ${position} percent, the LED is lit for that share of the time (3 %)`, () => {
      const c = running('uno-knob', { knob: { position } });
      c.run(0.2);
      // The reading is a tenth of a percent short at most: the knob keeps 0.2 % of its track at each end.
      near(c.volts('knob.w'), (5 * position) / 100, 0.01);
      const duty = Math.floor(Math.floor((1023 * position) / 100) / 4) / 255;
      // Many whole turns of the 490 Hz that pin 9 switches at.
      const { mean } = c.sample(100 / 490, 20_000, () => c.amps('led'));
      near(mean, duty * LIT, 0.03);
    });
  }

  it('knob: the serial monitor gets the reading, 20 times a second', () => {
    vi.useFakeTimers();
    const made = new Lab(drawn('uno-knob'));
    made.tell({ type: 'program', part: 'uno', hex: hex('uno-knob') });
    made.run(1);
    const lines = made.said('uno').trim().split('\r\n').map(Number);
    expect(lines.length).toBeGreaterThanOrEqual(18);
    expect(lines.length).toBeLessThanOrEqual(21);
    for (const line of lines) near(line, 0.3 * 1023, 0.01);
  });

  it('button: the LED is lit while the button is held, and only then (3 %)', () => {
    const c = running('uno-button');
    expect(Math.abs(c.run(0.05).amps('led'))).toBeLessThan(1e-6);
    // The pin's own pull-up holds it high.
    expect(c.volts('uno.d2')).toBeGreaterThan(4.5);
    c.bench.press(new Set(['button']));
    near(c.run(0.05).amps('led'), LIT, 0.03);
    expect(c.volts('uno.d2')).toBeLessThan(0.1);
    c.bench.press(new Set());
    expect(Math.abs(c.run(0.05).amps('led'))).toBeLessThan(1e-6);
  });
});

/** The netlist of an example with some values of its parts changed, as a user's hand would. */
function changed(id: string, props: Record<string, Record<string, PropValue>>): NamedNetlist {
  const list = drawn(id);
  return { ...list, parts: list.parts.map((p) => ({ ...p, props: { ...p.props, ...props[p.id] } })) };
}
const shown = (made: Lab, part: string): Shown => made.frame.shown.find((s) => s.part === part)!;
const lit = (made: Lab, part: string): number[] => [...shown(made, part).dots].flatMap((dot, i) => (dot > 40 ? [i] : []));

describe('the logic chips and the light sensor', () => {
  /** What an LED takes that is plainly on, and one that is off. */
  const isOn = (amps: number): boolean => {
    expect(amps > 0.003 ? amps : Math.abs(amps), 'neither on nor off').not.toBeCloseTo(0.0015, 3);
    return amps > 0.003;
  };

  it('memory: a short press sets the LED, another button clears it, and in between it stays as it was', () => {
    const c = lab('memory');
    const press = (id: string | null): boolean => {
      c.bench.press(new Set(id ? [id] : []));
      return isOn(c.run(0.05).amps('led'));
    };
    for (let round = 0; round < 2; round++) {
      expect(press('off')).toBe(false);
      expect(press(null)).toBe(false);
      expect(press('on')).toBe(true);
      expect(press(null)).toBe(true);
      expect(press('on')).toBe(true);
      expect(press(null)).toBe(true);
    }
    // The 74HC00 gives about 5 V less what its own output keeps, the green LED takes about 2 V.
    expect(c.amps('led')).toBeGreaterThan(0.005);
    expect(c.amps('led')).toBeLessThan(0.0075);
  });

  it('counter: the four LEDs count up by one at every beat, 0 follows 15, and the beat is that of the 555 (4 %)', () => {
    const c = lab('counter').run(1);
    const step = 0.005;
    const seen: { at: number; count: number }[] = [];
    for (let k = 0; k < 11 / step; k++) {
      c.run(step);
      const count = ['one', 'two', 'four', 'eight'].reduce((sum, id, bit) => sum + (c.amps(id) > 0.003 ? 1 << bit : 0), 0);
      if (seen.at(-1)?.count !== count) seen.push({ at: k * step, count });
    }
    expect(seen.length).toBeGreaterThan(17);
    seen.slice(1).forEach(({ count }, i) => expect(count).toBe((seen[i]!.count + 1) % 16));
    expect(new Set(seen.map((x) => x.count)).size).toBe(16);
    // The datasheet's formula for a 555: ln 2 × (R1 + 2 R2) × C.
    near((seen.at(-1)!.at - seen[1]!.at) / (seen.length - 2), Math.LN2 * (10_000 + 2 * 33_000) * 1e-5, 0.04);
  });

  it('night: the LED is dark in a lit room and shines in the dark', () => {
    const at = (light: number): number => new Quick(changed('night', { light: { light } })).run(0.05).amps('led');
    expect(Math.abs(at(200))).toBeLessThan(1e-5);
    expect(at(2)).toBeGreaterThan(0.005);
    // In full darkness the transistor is on, and the resistor alone sets the current: 9 V less a yellow LED and the transistor.
    near(at(0.1), (9 - 2) / 470, 0.08);
  });
});

describe('the examples with chips and modules, running their real programs', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  function started(id: string, props: Record<string, Record<string, PropValue>> = {}): Lab {
    const made = new Lab(changed(id, props));
    made.tell({ type: 'program', part: 'uno', hex: hex(id) });
    return made;
  }
  /** Runs on until `there` holds, for so many seconds of circuit time at most. */
  function until(made: Lab, there: () => boolean, most: number): void {
    for (let t = 0; t < most && !there(); t += 0.02) made.run(0.02);
    expect(there(), `after ${made.frame.time.toFixed(2)} s; the program said: ${made.said('uno')}`).toBe(true);
  }

  it('traffic light: red 3 s, green 3 s, yellow 1 s, never two at once', { timeout: 60_000 }, () => {
    const c = running('uno-traffic');
    const step = 0.02;
    const seen: { at: number; on: string }[] = [];
    for (let k = 0; k < 8 / step; k++) {
      c.run(step);
      const on = ['red', 'yellow', 'green'].filter((id) => c.amps(id) > 0.005).join();
      if (seen.at(-1)?.on !== on) seen.push({ at: k * step, on });
    }
    expect(seen.map((x) => x.on)).toEqual(['red', 'green', 'yellow', 'red']);
    [3, 3, 1].forEach((seconds, i) => expect(Math.abs(seen[i + 1]!.at - seen[i]!.at - seconds)).toBeLessThan(0.05));
  });

  it('digit: shows 0 to 9 one after the other, each with its own segments', { timeout: 60_000 }, () => {
    const made = started('uno-digit');
    // a to g of every digit, as printed in any book about these displays.
    const DIGITS = ['abcdef', 'bc', 'abdeg', 'abcdg', 'bcfg', 'acdfg', 'acdefg', 'abc', 'abcdefg', 'abcdfg'];
    const now = (): string => lit(made, 'digit').map((i) => 'abcdefg.'[i]).join('');
    const seen: string[] = [];
    for (let t = 0; t < 7.8; t += 0.05) {
      made.run(0.05);
      if (seen.at(-1) !== now()) seen.push(now());
    }
    expect(seen.slice(seen.indexOf('abcdef')).slice(0, 11)).toEqual([...DIGITS, 'abcdef']);
  });

  it('running light: one light at a time, up and down again', { timeout: 60_000 }, () => {
    const made = started('uno-chaser');
    const seen: string[] = [];
    // A frame shows the average of its time, so one in which the light moves on shows both places. Each place stays for five looks.
    let before = '';
    for (let t = 0; t < 1.8; t += 0.02) {
      made.run(0.02);
      const now = lit(made, 'bar').join();
      if (now && now === before && seen.at(-1) !== now) seen.push(now);
      before = now;
    }
    expect(seen.slice(0, 15)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 6, 5, 4, 3, 2, 1, 0].map(String));
  });

  it('distance: the serial monitor says how far it is, also after it moved', { timeout: 60_000 }, () => {
    for (const distance of [30, 120]) {
      const made = started('uno-distance', { sensor: { distance } });
      until(made, () => /^\d+ cm\r\n/m.test(made.said('uno')), 2);
      const [, cm] = /^(\d+) cm\r/m.exec(made.said('uno'))!;
      expect(Math.abs(Number(cm) - distance)).toBeLessThanOrEqual(distance * 0.02 + 1);
    }
  });

  it('thermometer: the display says Hello! and the temperature of the sensor', { timeout: 60_000 }, () => {
    // Each letter is 5 dots wide and 8 high. The same picture for the same letter, and the digits as the HD44780 has them.
    const letter = (made: Lab, line: number, column: number): string => {
      const { wide, dots } = shown(made, 'display');
      return Array.from({ length: 7 }, (_, y) => Array.from({ length: 5 }, (_, x) => (dots[(8 * line + y) * wide + 5 * column + x]! > 100 ? '#' : '.')).join('')).join('/');
    };
    const TWO = '.###./#...#/....#/...#./..#../.#.../#####';
    const L = '.##../..#../..#../..#../..#../..#../.###.';
    const read = (temperature: number): Lab => {
      const made = started('uno-lcd', { sensor: { temperature } });
      made.run(1.2);
      expect(made.warnings).toEqual([]);
      return made;
    };
    const made = read(22);
    expect([letter(made, 0, 2), letter(made, 0, 3)]).toEqual([L, L]);
    // "%5.1f": a space, 22, a point, a digit, the degree sign and C. A step of the Uno's converter is 0.5 degrees.
    expect(letter(made, 1, 0)).toBe(Array(7).fill('.....').join('/'));
    expect(['21', '22'].some(() => letter(made, 1, 1) === TWO)).toBe(true);
    expect(letter(made, 1, 6)).toBe('.###./#...#/#..../#..../#..../#...#/.###.');
    // Colder than nothing has a minus sign.
    expect(letter(read(-15), 1, 0)).toBe('...../...../...../#####/...../...../.....');
  });

  it('servo: its arm stands where the knob points, and the board stays on (2 degrees)', { timeout: 60_000 }, () => {
    for (const position of [10, 50, 90]) {
      const made = started('uno-servo', { knob: { position } }).run(1);
      expect(Math.abs(made.frame.turned.find((t) => t.part === 'servo')!.degrees - 1.8 * position)).toBeLessThan(2);
      expect(made.warnings).toEqual([]);
    }
  });

  it('strip: eight different colours that wander', { timeout: 60_000 }, () => {
    const made = started('uno-strip').run(0.3);
    const colours = (): string[] => Array.from({ length: 8 }, (_, i) => [...shown(made, 'strip').dots.subarray(3 * i, 3 * i + 3)].join());
    const before = colours();
    expect(new Set(before).size).toBe(8);
    for (const colour of before) {
      const parts = colour.split(',').map(Number);
      // Two of red, green and blue share the light, and the third is off.
      expect(Math.min(...parts)).toBe(0);
      expect(Math.max(...parts)).toBeGreaterThan(80);
    }
    made.run(0.5);
    expect(colours()).not.toEqual(before);
  });

  it('screen: counts the seconds in big digits', { timeout: 60_000 }, () => {
    const made = started('uno-oled');
    /** The squares of a digit, 8 dots each, looked at in the middle. */
    const digit = (column: number): string => {
      const { dots } = shown(made, 'screen');
      return Array.from({ length: 5 }, (_, y) => Array.from({ length: 3 }, (_, x) => (dots[(8 * (y + 1) + 4) * 128 + column + 8 * x + 4]! > 0 ? '#' : '.')).join('')).join('/');
    };
    made.run(0.9);
    expect([digit(32), digit(72)]).toEqual(['###/#.#/#.#/#.#/###', '###/#.#/#.#/#.#/###']);
    made.run(1);
    expect(digit(72)).toBe('.#./##./.#./.#./###');
    made.run(1);
    expect([digit(32), digit(72)]).toEqual(['###/#.#/#.#/#.#/###', '###/..#/###/#../###']);
  });
});

describe('the examples in Python, on the MicroPython of the simulated Pico', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  async function started(id: string, props: Record<string, Record<string, PropValue>> = {}): Promise<Lab> {
    const made = new Lab(changed(id, props), readAsset);
    const { code, file } = inPython.find((x) => x.id === id)!;
    made.tell({ type: 'program', part: 'pico', program: { kind: 'python', files: [{ name: file!, text: code! }] } });
    await vi.waitFor(() => expect(made.heard.some((m) => m.type === 'program-failed' || (m.type === 'program-state' && m.state === 'running'))).toBe(true), { timeout: 100_000 });
    return made;
  }
  const fine = (made: Lab): void => {
    expect(made.heard.filter((m) => m.type === 'program-failed' || m.type === 'program-error' || m.type === 'failed')).toEqual([]);
    expect(made.warnings).toEqual([]);
  };

  it('blink: half a second on, half a second off', { timeout: 120_000 }, async () => {
    const made = await started('pico-blink');
    made.run(3.2);
    fine(made);
    const flips = made.frames.flatMap((f, i, all) => (i && f.glow.some((g) => g > 0.05) !== all[i - 1]!.glow.some((g) => g > 0.05) ? [f.time] : []));
    expect(flips.length).toBeGreaterThanOrEqual(5);
    near((flips.at(-1)! - flips[0]!) / (flips.length - 1), 0.5, 0.05);
  });

  it('knob: prints the voltage of the knob, and the LED is brighter when it is turned up', { timeout: 240_000 }, async () => {
    const glow: number[] = [];
    for (const position of [30, 80]) {
      const made = await started('pico-knob', { knob: { position } });
      made.run(1);
      fine(made);
      const volts = [...made.said('pico').matchAll(/^([\d.]+) V\r$/gm)].map((m) => Number(m[1]));
      expect(volts.length).toBeGreaterThanOrEqual(8);
      near(volts.at(-1)!, (3.3 * position) / 100, 0.02);
      glow.push(made.glow('led'));
    }
    expect(glow[1]).toBeGreaterThan(glow[0]! * 1.2);
  });
});

describe('every example', () => {
  afterEach(() => void vi.useRealTimers());

  // Those in Python have to load a whole MicroPython first: their own tests above look at the warnings.
  it.each(EXAMPLES.filter((x) => !inPython.includes(x)).map((x) => x.id))('%s gives no warning and loses no current', { timeout: 60_000 }, (id) => {
    vi.useFakeTimers();
    const list = drawn(id);
    const made = new Lab(list);
    // A board runs the program that its example comes with.
    if (withArduino.some((x) => x.id === id)) made.tell({ type: 'program', part: 'uno', hex: hex(id) });
    const { frame } = made.run(1.5);
    expect(made.heard.filter((m) => m.type === 'program-failed' || m.type === 'failed')).toEqual([]);
    expect(frame.warnings).toEqual([]);
    // The limit of currents.test.ts in packages/sim, for circuits that the engine goes through in steps.
    expect(lost(list, frame.amps)).toBeLessThan(0.02 * Math.max(...frame.amps.map(Math.abs)) + 1e-5);
  });
});
