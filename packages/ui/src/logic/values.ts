// Values as people write them: 4k7, 4.7k, 100n, 10µ, 2M2, 1e3. And back again.
import type { NumberProp } from '@anu/contract';

export type Parsed = { readonly ok: true; readonly value: number } | { readonly ok: false; readonly text: string };

/** Micro has two look-alike letters (U+00B5 and U+03BC). Ohm too (U+03A9 and U+2126). */
const POWERS: Readonly<Record<string, number>> = { p: -12, n: -9, u: -6, '\u00b5': -6, '\u03bc': -6, m: -3, k: 3, K: 3, M: 6, G: 9 };
const PREFIXES: readonly (readonly [power: number, letter: string])[] = [
  [9, 'G'], [6, 'M'], [3, 'k'], [0, ''], [-3, 'm'], [-6, '\u00b5'], [-9, 'n'], [-12, 'p'],
];
const LETTERS = Object.keys(POWERS).join('');

const EXAMPLES: Readonly<Record<string, string>> = { Ω: '4.7k, 4k7 or 4700', F: '100n or 10u', H: '10m or 100u', A: '20m or 0.02', Hz: '1k or 1000' };

/** Reads a number with a prefix. `unit` may be written after it. */
export function parseValue(text: string, unit: string): Parsed {
  const example = EXAMPLES[unit] ?? '5 or 3.3';
  let s = text.trim().replace(/[\u2212\u2013]/g, '-').replace(/\s+/g, '');
  if (!s) return { ok: false, text: `Type a number, for example ${example}.` };
  const wrong: Parsed = { ok: false, text: `“${text.trim().slice(0, 20)}” is not a number. Try ${example}.` };
  // 1,000 and 1,00,000 are thousands. Any other comma could mean two things, so we do not guess.
  if (/^[-+]?\d{1,3}(,\d{2,3})*,\d{3}(?!\d)/.test(s)) s = s.replaceAll(',', '');
  s = s.replace(/meg/i, 'M');
  if (unit === 'Ω') s = s.replace(/(ohms?|[\u03a9\u2126]|R)$/i, '');
  else if (unit && s.toLowerCase().endsWith(unit.toLowerCase())) s = s.slice(0, -unit.length);
  const scaled = (number: string, power: number): Parsed => {
    const [digits, exponent = '0'] = number.toLowerCase().split('e');
    // Built as text so that 100n is exactly 1e-7 and not 1.0000000000000001e-7.
    const value = Number(`${digits}e${Number(exponent) + power}`);
    return Number.isFinite(value) ? { ok: true, value } : wrong;
  };
  const plain = new RegExp(`^([-+]?(?:\\d+\\.?\\d*|\\.\\d+)(?:[eE][-+]?\\d{1,3})?)([${LETTERS}]?)$`).exec(s);
  if (plain) return scaled(plain[1]!, POWERS[plain[2]!] ?? 0);
  // 4k7, 4R7, 3V3: the letter stands where the point would be.
  const middle = new RegExp(`^([-+]?\\d+)([${LETTERS}RV])(\\d+)$`).exec(s);
  const letter = middle?.[2];
  if (middle && letter && (letter in POWERS || (letter === 'R' && unit === 'Ω') || letter === unit)) return scaled(`${middle[1]}.${middle[3]}`, POWERS[letter] ?? 0);
  return wrong;
}

/** Reads a value for one field of a part and checks its limits. */
export function parseFor(prop: NumberProp, text: string): Parsed {
  const parsed = parseValue(text, prop.unit);
  if (!parsed.ok || (parsed.value >= prop.min && parsed.value <= prop.max)) return parsed;
  return { ok: false, text: `${prop.label} must be from ${formatValue(prop.min, prop.unit)} to ${formatValue(prop.max, prop.unit)}.` };
}

/** Units that nobody writes with k, m or µ in front, or that have none: 0.1 lux is not "100 mlux", 1013 hPa is not "1.01 khPa". */
const PLAIN_UNITS: ReadonlySet<string> = new Set(['', '%', '°C', '°', 'cm', 'm', 'hPa', 'lux']);
const takesPrefix = (unit: string): boolean => !PLAIN_UNITS.has(unit);

function split(value: number, unit: string, digits: number): [number: string, letter: string] {
  if (value === 0 || !Number.isFinite(value)) return [String(value + 0), ''];
  if (!takesPrefix(unit)) return [short(value, digits), ''];
  const size = Math.abs(value);
  let at = PREFIXES.findIndex(([power]) => size >= 10 ** power);
  if (at < 0) at = PREFIXES.length - 1;
  let [power, letter] = PREFIXES[at]!;
  // 999.96 shown with three digits is 1000: then the next prefix up reads better.
  if (at > 0 && Math.abs(Number((value / 10 ** power).toPrecision(digits))) >= 1000) [power, letter] = PREFIXES[at - 1]!;
  return [short(value / 10 ** power, digits), letter];
}

const short = (value: number, digits: number): string => {
  const rounded = Number(value.toPrecision(digits));
  // Live readings keep their zeros (4.90) so the number does not jump about. Exact values do not.
  if (digits > 6) return String(rounded);
  const whole = Math.floor(Math.log10(Math.abs(rounded))) + 1;
  return rounded.toFixed(Math.max(0, digits - Math.max(1, whole)));
};

/** For a field: `4.7k`. Reading it again gives the same value. */
export const valueText = (value: number, unit: string): string => split(value, unit, 12).join('');

/** For reading: `4.7 kΩ`. */
export function formatValue(value: number, unit: string, digits = 12): string {
  const [number, letter] = split(value, unit, digits);
  return unit === '%' ? `${number}%` : `${number} ${letter}${unit}`.trim();
}

/** Below this a reading is noise of the calculation, not something a meter would show: a microvolt, a nanoamp. */
const NOTHING: Readonly<Record<string, number>> = { V: 1e-6 };

/** A measured value with three digits. Anything too small to matter is 0; NaN means nobody knows. */
export function reading(value: number, unit: string): string {
  if (Number.isNaN(value)) return '—';
  return formatValue(Math.abs(value) < (NOTHING[unit] ?? 1e-9) ? 0 : value, unit, 3).replace('-', '\u2212');
}

/** What a meter shows: the average, and the RMS value too when the two differ, as they do for a wave. */
export function meterReading(mean: number, rms: number, unit: string): string {
  // The average of a wave is what is left when its halves cancel. Under a thousandth of the wave, that is the sum's own error.
  const text = reading(Math.abs(mean) < rms / 1000 ? 0 : mean, unit);
  const steady = Number.isNaN(rms) || Number.isNaN(mean) || Math.abs(rms - Math.abs(mean)) <= Math.max(0.01 * rms, NOTHING[unit] ?? 1e-9);
  return steady ? text : `${text} · ${reading(rms, unit)} RMS`;
}

const E12 = [1, 1.2, 1.5, 1.8, 2.2, 2.7, 3.3, 3.9, 4.7, 5.6, 6.8, 8.2, 10, 12];

/** The next value up or down: shop values for resistors, capacitors and coils, else about a tenth more or less. */
export function nudge(prop: NumberProp, value: number, up: boolean): number {
  const clamp = (v: number): number => Math.min(prop.max, Math.max(prop.min, v));
  if (value === 0) return clamp(up ? 1 : -1);
  const power = Math.floor(Math.log10(Math.abs(value)) + 1e-9);
  const exact = (mantissa: number, p: number): number => Number(`${Number(mantissa.toPrecision(6))}e${p}`);
  if (!['Ω', 'F', 'H'].includes(prop.unit)) {
    const step = power > 0 ? power - 1 : -1;
    return clamp(exact(Math.round(value / 10 ** step) + (up ? 1 : -1), step));
  }
  const mantissa = value / 10 ** power;
  if (up) return clamp(exact(E12.find((e) => e > mantissa * 1.001)!, power));
  const lower = E12.findLast((e) => e < mantissa * 0.999);
  return clamp(lower === undefined ? exact(8.2, power - 1) : exact(lower, power));
}

/** Simulated time. `speed` decides how many digits are worth showing. */
export function showTime(seconds: number, speed = 1): string {
  if (seconds >= 60) return `${Math.floor(seconds / 60)} min ${(seconds % 60).toFixed(1)} s`;
  return `${seconds.toFixed(speed < 0.01 ? 6 : speed < 1 ? 4 : 2)} s`;
}

/** A size as people say it: 48 MB, 1.2 GB. */
export function sizeText(bytes: number): string {
  const mb = bytes / (1024 * 1024);
  if (mb >= 1024) return `${(mb / 1024).toFixed(1)} GB`;
  if (mb >= 1) return `${Math.round(mb)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} kB`;
}
