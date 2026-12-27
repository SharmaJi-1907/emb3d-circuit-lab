import { describe, expect, it } from 'vitest';
import { autoChannel, autoTime, measure, steps125 } from '../src/logic/measure.ts';

const wave = (n: number, f: (i: number) => number): Float32Array => Float32Array.from({ length: n }, (_, i) => f(i));

describe('oscilloscope readings', () => {
  it('reads a sine: 50 Hz, 2 V to 8 V', () => {
    const step = 1e-4;
    const r = measure(wave(1000, (i) => 5 + 3 * Math.sin(2 * Math.PI * 50 * i * step)), step)!;
    expect(r.hertz).toBeCloseTo(50, 1);
    expect(r.min).toBeCloseTo(2, 2);
    expect(r.max).toBeCloseTo(8, 2);
    expect(r.peak).toBeCloseTo(6, 2);
    expect(r.average).toBeCloseTo(5, 1);
  });

  it('averages a square wave over whole periods, whatever part of it is on the screen', () => {
    // High for a quarter of the time: the average is 1.25 V.
    const r = measure(wave(1000, (i) => ((i + 90) % 300 < 75 ? 5 : 0)), 1e-3)!;
    expect(r.average).toBeCloseTo(1.25, 2);
    expect(r.hertz).toBeCloseTo(1 / 0.3, 2);
  });

  it('says nothing rather than something wrong when the wave is too fast for the screen', () => {
    // As the simulator sends it: each pair of samples is the lowest and the highest of a wave that is faster than that.
    for (const perPeriod of [0.4, 1.3, 2, 2.3, 3.1, 4.7])
      for (const shape of [(p: number) => Math.sin(2 * Math.PI * p), (p: number) => (p % 1 < 0.5 ? 1 : -1)]) {
        const pairs = wave(1000, (i) => {
          const looks = Array.from({ length: 20 }, (_, k) => shape(((i & ~1) + k / 10 + 0.013) / perPeriod));
          const rising = shape(((i & ~1) + 0.013) / perPeriod) <= shape(((i | 1) + 0.013) / perPeriod);
          return (i % 2 === 1) === rising ? Math.max(...looks) : Math.min(...looks);
        });
        expect(measure(pairs, 1e-3), `${perPeriod} samples for each period`).toMatchObject({ hertz: null, average: null, tooFast: true });
      }
  });

  it('is not fooled by noise on the edges', () => {
    const noisy = wave(1000, (i) => (i % 200 < 100 ? 5 : 0) + (i % 2 ? 0.2 : -0.2));
    expect(measure(noisy, 1e-3)!.hertz).toBeCloseTo(5, 1);
  });

  it('gives no frequency for a steady voltage, and nothing at all for no voltage', () => {
    expect(measure(wave(100, () => 9), 1e-3)).toMatchObject({ min: 9, max: 9, peak: 0, average: 9, hertz: null });
    expect(measure(new Float32Array(0), 1e-3)).toBeNull();
    expect(measure(wave(10, () => NaN), 1e-3)).toBeNull();
  });

  it('auto shows the whole wave and about three periods', () => {
    const volts = steps125(-2, 1);
    const setup = autoChannel({ min: 2, max: 8, peak: 6, average: 5, hertz: 50, tooFast: false }, volts);
    expect(setup.voltsPerDivision).toBe(1);
    expect(2 / setup.voltsPerDivision + setup.position).toBeGreaterThanOrEqual(-4);
    expect(8 / setup.voltsPerDivision + setup.position).toBeLessThanOrEqual(4);
    expect(autoTime(50, steps125(-6, 0))).toBe(0.005);
    // A steady 9 V is shown together with 0 V.
    const steady = autoChannel({ min: 9, max: 9, peak: 0, average: 9, hertz: null, tooFast: false }, volts);
    expect(steady.position).toBeGreaterThan(-4);
    expect(9 / steady.voltsPerDivision + steady.position).toBeLessThanOrEqual(4);
  });
});
