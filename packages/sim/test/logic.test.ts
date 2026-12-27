// Logic that feeds back into itself (D61): two gates that hold each other come to rest, as real ones do.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Lab, near, type Row } from './helpers.ts';

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

const supply: Row[] = [['V', 'battery', 'vcc 0', { volts: 5 }], ['G', 'ground', '0']];
/** A latch of two NAND gates, with a button to ground on each input: SET makes Q high, RESET makes it low. Unused inputs go to ground, as they should. */
const latch: Row[] = [
  ...supply,
  ['U', '74hc00', 's qn q r q qn 0 - 0 0 - 0 0 vcc'],
  ['RS', 'resistor', 'vcc s', { ohms: 10_000 }],
  ['RR', 'resistor', 'vcc r', { ohms: 10_000 }],
  ['SET', 'push-button', 's 0'],
  ['RESET', 'push-button', 'r 0'],
];
const tap = (lab: Lab, part: string): void => {
  lab.tell({ type: 'press', part, down: true });
  lab.run(0.2);
  lab.tell({ type: 'press', part, down: false });
  lab.run(0.2);
};

describe('gates that hold each other', () => {
  it('a NAND latch comes to rest when the power comes on, with one output high and the other low, and no warning', () => {
    const lab = new Lab(latch).run(0.5);
    expect(lab.warnings).toEqual([]);
    const [q, qn] = [lab.volts('q'), lab.volts('qn')];
    near(Math.max(q, qn), 5, 0.01);
    expect(Math.min(q, qn)).toBeLessThan(0.05);
  });

  it('remembers which button was pressed last', () => {
    const lab = new Lab(latch).run(0.2);
    for (const [button, high, low] of [['SET', 'q', 'qn'], ['RESET', 'qn', 'q'], ['RESET', 'qn', 'q'], ['SET', 'q', 'qn']] as const) {
      tap(lab, button);
      near(lab.volts(high), 5, 0.01);
      expect(lab.volts(low)).toBeLessThan(0.05);
      expect(lab.warnings).toEqual([]);
    }
  });

  it('two inverters in a ring hold a value too', () => {
    const lab = new Lab([...supply, ['U', '74hc04', 'a b b a 0 - 0 - 0 - 0 - 0 vcc']]).run(0.5);
    expect(lab.warnings).toEqual([]);
    near(Math.max(lab.volts('a'), lab.volts('b')), 5, 0.01);
    expect(Math.min(lab.volts('a'), lab.volts('b'))).toBeLessThan(0.05);
  });

  it('an OR gate that feeds itself stays on once it was on', () => {
    const lab = new Lab([...supply, ['U', '74hc32', 'in q q 0 0 - 0 - 0 0 - 0 0 vcc'], ['R', 'resistor', 'in 0', { ohms: 10_000 }], ['B', 'push-button', 'vcc in']]).run(0.2);
    expect(lab.volts('q')).toBeLessThan(0.05);
    tap(lab, 'B');
    near(lab.volts('q'), 5, 0.01);
    expect(lab.warnings).toEqual([]);
  });
});

describe('gates that can never come to rest', () => {
  it('three inverters in a ring switch as fast as they can, and Anu says that it cannot show that', () => {
    const lab = new Lab([...supply, ['U', '74hc04', 'a b b c c a 0 - 0 - 0 - 0 vcc']]).run(0.5);
    expect(lab.warnings).toContain('not-settling');
  });
});
