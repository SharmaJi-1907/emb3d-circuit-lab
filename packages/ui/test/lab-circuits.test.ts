// The ten lab circuits of the plan, as the user gets them: built with the same commands, then simulated and compared with a
// formula or with ngspice (the decks are in packages/sim/test/ngspice). The limits come from the plan and were set before the first run:
// 1 % for resistors, 2 % for timing and gain, 3 % with diodes, transistors or coils.
//
// The examples with a board run their real programs: each .hex in test/programs was built from the example's code with
// arduino-cli (see build.ts there).
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { netsOf } from '@anu/document';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { programOf } from '../../sim/src/program.ts';
import { lost, Lab, near, Quick, type NamedNetlist } from '../../sim/test/helpers.ts';
import { buildExample, EXAMPLES } from '../src/app/examples.ts';
import { defOf, newEditor } from './helpers.ts';
import builtFrom from './programs/built-from.json' with { type: 'json' };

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
const withBoard = EXAMPLES.filter((x) => x.code !== undefined);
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
    expect(withBoard.map((x) => x.id).sort()).toEqual(Object.keys(builtFrom).sort());
    for (const x of withBoard) {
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

describe('every example', () => {
  afterEach(() => void vi.useRealTimers());

  it.each(EXAMPLES.map((x) => x.id))('%s gives no warning and loses no current', { timeout: 30_000 }, (id) => {
    vi.useFakeTimers();
    const list = drawn(id);
    const made = new Lab(list);
    // A board runs the program that its example comes with.
    if (withBoard.some((x) => x.id === id)) made.tell({ type: 'program', part: 'uno', hex: hex(id) });
    const { frame } = made.run(1.5);
    expect(made.heard.filter((m) => m.type === 'program-failed' || m.type === 'failed')).toEqual([]);
    expect(frame.warnings).toEqual([]);
    // The limit of currents.test.ts in packages/sim, for circuits that the engine goes through in steps.
    expect(lost(list, frame.amps)).toBeLessThan(0.02 * Math.max(...frame.amps.map(Math.abs)) + 1e-5);
  });
});
