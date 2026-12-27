import type { ScopeSetup, ScopeTrace } from '@anu/contract';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Lab, near, type Row } from './helpers.ts';

// Some of these take longer than the usual 5 seconds on a busy computer.
vi.setConfig({ testTimeout: 30_000 });

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

const signal = (wave: string, hz: number): Row[] => [['S', 'generator', 'o 0', { wave, hz, volts: 2, offset: 1 }], ['G', 'ground', '0'], ['R', 'resistor', 'o 0', { ohms: 1e6 }]];
const look = (lab: Lab, window: number, trigger: ScopeSetup['trigger'] = null, net = 'o'): Lab => {
  lab.tell({ type: 'scope', setup: { nets: [lab.net(net), null], window, trigger } });
  return lab;
};
const traceOf = (lab: Lab): ScopeTrace => lab.frame.scope!;

/** The biggest difference from the right wave, volts. */
function off(trace: ScopeTrace, right: (t: number) => number): number {
  return Math.max(...trace.channels[0].map((v, i) => Math.abs(v - right(trace.start + i * trace.step))));
}
const sine = (hz: number) => (t: number): number => 1 + 2 * Math.sin(2 * Math.PI * hz * t);

it('has nothing to show when both channels are off, and no samples for one that is off', () => {
  const lab = new Lab(signal('sine', 100)).run(0.1);
  expect(lab.frame.scope).toBeNull();
  look(lab, 0.01).run(0.05);
  expect(traceOf(lab).channels[1].length).toBe(0);
});

it('draws a 10 kHz sine at a window of 1 ms, up to now (1 % of its height)', () => {
  const lab = look(new Lab(signal('sine', 10_000)), 1e-3).run(0.2);
  const trace = traceOf(lab);
  expect(trace.channels[0].length).toBeGreaterThanOrEqual(500);
  expect(trace.channels[0].length).toBeLessThanOrEqual(1000);
  near(trace.step * trace.channels[0].length, 1e-3, 1e-6);
  expect(Math.abs(trace.start + 1e-3 - lab.frame.time)).toBeLessThan(2 * trace.step);
  expect(off(trace, sine(10_000))).toBeLessThan(0.04);
  expect(trace.triggered).toBe(false);
});

it('draws the curve of a capacitor and of a stepped circuit', () => {
  const lab = look(new Lab([['V', 'battery', 'vcc 0', { volts: 9 }], ['G', 'ground', '0'], ['R', 'resistor', 'vcc o', { ohms: 1000 }], ['C', 'capacitor', 'o 0', { farads: 100e-6 }]]), 0.5).run(0.4);
  const { channels, start, step } = traceOf(lab);
  channels[0].forEach((v, i) => {
    const t = start + i * step;
    if (t < 0) expect(v).toBeNaN();
    else expect(Math.abs(v - 9 * (1 - Math.exp(-t / 0.1)))).toBeLessThan(0.05);
  });
});

it.each(['rise', 'fall'] as const)('holds a wave still on a %s through the level, in the middle of the screen', (slope) => {
  const lab = look(new Lab(signal('sine', 1234)), 2e-3, { channel: 1, level: 1.5, slope }).run(0.5);
  for (const { scope } of lab.frames.slice(-20)) {
    expect(scope!.triggered).toBe(true);
    const data = scope!.channels[0];
    const middle = data.length / 2;
    expect(Math.abs(data[middle]! - 1.5)).toBeLessThan(0.02);
    expect(Math.sign(data[middle + 5]! - data[middle - 5]!)).toBe(slope === 'rise' ? 1 : -1);
    expect(off(scope!, sine(1234))).toBeLessThan(0.04);
  }
});

it('does not trigger on a level the signal never crosses, or on noise smaller than the hysteresis', () => {
  const lab = look(new Lab(signal('sine', 1000)), 2e-3, { channel: 1, level: 8, slope: 'rise' }).run(0.3);
  expect(traceOf(lab).triggered).toBe(false);
  const ripple: Row[] = [...signal('sine', 100), ['S2', 'generator', 'o x', { hz: 9000, volts: 0.02 }], ['Rx', 'resistor', 'x 0', { ohms: 1e5 }]];
  look(lab.load(ripple), 0.02, { channel: 1, level: 1, slope: 'rise' }).run(0.5);
  for (const { scope } of lab.frames.slice(-20)) {
    // The slow wave rises here. A trigger on the ripple of a falling side would show the opposite.
    const data = scope!.channels[0];
    expect(data[data.length / 2 + 40]!).toBeGreaterThan(data[data.length / 2 - 40]!);
  }
});

it('shows short pulses at a slow window: the highest and lowest of each moment', () => {
  const lab = look(new Lab(signal('square', 20_000)), 1).run(1.2);
  const seen = traceOf(lab).channels[0];
  near(Math.max(...seen), 3, 0.01);
  near(Math.min(...seen), -1, 0.01);
  // Everywhere, not only here and there.
  for (let i = 100; i < 700; i += 4) expect(Math.max(...seen.slice(i, i + 4)) - Math.min(...seen.slice(i, i + 4))).toBeGreaterThan(3.9);
});

it('never shows what was not there when the window changes, running or paused', () => {
  const lab = look(new Lab(signal('sine', 500)), 5e-3).run(0.3);
  const right = sine(500);
  for (const window of [0.02, 1e-3, 1e-4, 0.05, 0.01]) {
    look(lab, window);
    for (let i = 0; i < 4; i++) {
      vi.advanceTimersByTime(17);
      const trace = traceOf(lab);
      expect(Math.max(...trace.channels[0].map((v, k) => (Number.isNaN(v) ? 0 : Math.abs(v - right(trace.start + k * trace.step))))), `${window}`).toBeLessThan(0.05);
    }
    expect(traceOf(lab).channels[0].filter((v) => !Number.isNaN(v)).length).toBeGreaterThan(300);
  }
  lab.tell({ type: 'pause' });
  look(lab, 2e-3);
  const trace = traceOf(lab);
  expect(off({ ...trace, channels: [trace.channels[0].map((v, k) => (Number.isNaN(v) ? right(trace.start + k * trace.step) : v)), trace.channels[1]] }, right)).toBeLessThan(0.05);
  expect(trace.channels[0].filter((v) => !Number.isNaN(v)).length).toBeGreaterThan(700);
});

it('starts clean after a reset', () => {
  const lab = look(new Lab(signal('sine', 500)), 5e-3).run(0.3);
  lab.tell({ type: 'reset' });
  lab.run(0.02);
  const { channels, start, step } = traceOf(lab);
  expect(start + channels[0].length * step).toBeLessThan(0.03);
  expect(off(traceOf(lab), sine(500))).toBeLessThan(0.04);
});
