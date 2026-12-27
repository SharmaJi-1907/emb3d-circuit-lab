import type { NumberProp } from '@anu/contract';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { formatValue, meterReading, nudge, parseFor, parseValue, reading, showTime, valueText } from '../src/logic/values.ts';

const ohms: NumberProp = { kind: 'number', key: 'ohms', label: 'Resistance', unit: 'Ω', default: 1000, min: 0.01, max: 1e9 };
const value = (text: string, unit = 'Ω'): number | null => {
  const p = parseValue(text, unit);
  return p.ok ? p.value : null;
};

describe('reading what people type', () => {
  it.each([
    ['4k7', 4700], ['4.7k', 4700], ['4.7 kΩ', 4700], ['4700', 4700], ['2M2', 2.2e6], ['1e3', 1000], ['1E3', 1000], ['220R', 220], ['4R7', 4.7],
    ['1K', 1000], ['10meg', 1e7], ['1,000', 1000], ['1,00,000', 100000], ['.5', 0.5], ['5.', 5], ['47 ohms', 47], ['  1k  ', 1000],
  ])('%s is %d Ω', (text, expected) => expect(value(text)).toBe(expected));

  it.each([
    ['100n', 'F', 1e-7], ['10u', 'F', 1e-5], ['10µ', 'F', 1e-5], ['10μ', 'F', 1e-5], ['10uF', 'F', 1e-5], ['22p', 'F', 2.2e-11],
    ['20mA', 'A', 0.02], ['3V3', 'V', 3.3], ['−5', 'V', -5], ['50%', '%', 50], ['1 kHz', 'Hz', 1000], ['2k2', 'Hz', 2200],
  ])('%s in %s', (text, unit, expected) => expect(value(text, unit)).toBe(expected));

  it.each(['', 'abc', '4k7k', '1..2', '4,7', '--5', '1e', '5 V', 'k', '1e9999', 'NaN', 'Infinity', '0x10'])('refuses “%s”', (text) => {
    const p = parseValue(text, 'Ω');
    expect(p.ok).toBe(false);
    if (!p.ok) expect(p.text).toMatch(/Try|example/);
  });

  it('says the limits in readable numbers', () => {
    expect(parseFor(ohms, '2G')).toEqual({ ok: false, text: 'Resistance must be from 10 mΩ to 1 GΩ.' });
    expect(parseFor(ohms, '0')).toMatchObject({ ok: false });
    expect(parseFor(ohms, '1G')).toEqual({ ok: true, value: 1e9 });
  });
});

describe('writing values', () => {
  it.each([[4700, 'Ω', '4.7 kΩ'], [1e-7, 'F', '100 nF'], [1e-6, 'F', '1 µF'], [0, 'V', '0 V'], [0.5, 'V', '500 mV'], [50, '%', '50%'], [2.2e6, 'Ω', '2.2 MΩ'], [-9, 'V', '-9 V']])('%d %s is %s', (v, unit, text) =>
    expect(formatValue(v, unit)).toBe(text),
  );

  it('writes the units of sensors as people do, without k or m in front', () => {
    expect(formatValue(0.1, 'lux')).toBe('0.1 lux');
    expect(formatValue(20000, 'lux')).toBe('20000 lux');
    expect(formatValue(1013, 'hPa')).toBe('1013 hPa');
    expect(formatValue(0.5, 'cm')).toBe('0.5 cm');
    expect(formatValue(2000, 'm')).toBe('2000 m');
  });

  it('gives back the same value when it is read again', async () => {
    await fc.assert(
      fc.property(fc.integer({ min: 1, max: 999_999 }), fc.integer({ min: -12, max: 5 }), (n, power) => {
        const v = Number(`${n}e${power}`);
        expect(value(valueText(v, 'Ω'))).toBeCloseTo(v, 15 - Math.ceil(Math.log10(v)) < 0 ? 0 : Math.min(20, 11 - Math.ceil(Math.log10(v))));
      }),
    );
  });

  it('shows three digits for live values and steps to the next prefix when rounding', () => {
    expect(reading(4.98123, 'V')).toBe('4.98 V');
    expect(reading(0.01234, 'A')).toBe('12.3 mA');
    expect(reading(0.9999, 'V')).toBe('1.00 V');
    expect(reading(-3.3, 'V')).toBe('−3.30 V');
    expect(reading(1e-13, 'A')).toBe('0 A');
    expect(reading(NaN, 'V')).toBe('—');
    expect(reading(NaN, 'V')).not.toContain('NaN');
  });

  it('shows the noise of the calculation as nothing, and a small real value as it is', () => {
    expect(reading(-52e-9, 'V')).toBe('0 V');
    expect(reading(52e-6, 'V')).toBe('52.0 µV');
    expect(reading(52e-9, 'A')).toBe('52.0 nA');
  });

  it('shows what a meter shows: the average, and the RMS value too when a wave makes them differ', () => {
    expect(meterReading(5, 5, 'V')).toBe('5.00 V');
    expect(meterReading(-5, 5, 'V')).toBe('−5.00 V');
    expect(meterReading(0, 3.5355, 'V')).toBe('0 V · 3.54 V RMS');
    expect(meterReading(0.002, 0.0031, 'A')).toBe('2.00 mA · 3.10 mA RMS');
    // An average that is a few ten-thousandths of the wave is what is left of the sum, and jumps about: a meter shows 0.
    expect(meterReading(-0.000163, 1.34, 'V')).toBe('0 V · 1.34 V RMS');
    expect(meterReading(4.5e-8, 0.000134, 'A')).toBe('0 A · 134 µA RMS');
    expect(meterReading(0.002, 1.34, 'V')).toBe('2.00 mV · 1.34 V RMS');
    // Not known, or the same within what three digits can show.
    expect(meterReading(5, NaN, 'V')).toBe('5.00 V');
    expect(meterReading(5, 5.004, 'V')).toBe('5.00 V');
    expect(meterReading(NaN, NaN, 'A')).toBe('—');
  });

  it('steps through shop values, and stays inside the limits', () => {
    expect(nudge(ohms, 1000, true)).toBe(1200);
    expect(nudge(ohms, 1000, false)).toBe(820);
    expect(nudge(ohms, 8200, true)).toBe(10000);
    expect(nudge(ohms, 1e9, true)).toBe(1e9);
    expect(nudge({ ...ohms, unit: 'V', min: 0, max: 60 }, 9, true)).toBe(9.1);
    expect(nudge({ ...ohms, unit: 'V', min: 0, max: 60 }, 12, false)).toBe(11);
  });

  it('shows simulated time', () => {
    expect(showTime(1.234)).toBe('1.23 s');
    expect(showTime(0.000123, 0.001)).toBe('0.000123 s');
    expect(showTime(75)).toBe('1 min 15.0 s');
  });
});
