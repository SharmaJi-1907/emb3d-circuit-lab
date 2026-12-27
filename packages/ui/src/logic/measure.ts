// What the oscilloscope reads from the samples of one channel.

export interface Reading {
  readonly min: number;
  readonly max: number;
  readonly peak: number;
  /** Null when the samples do not show enough of the wave to tell. */
  readonly average: number | null;
  /** Null when nothing repeats on the screen. */
  readonly hertz: number | null;
  /** The wave goes up and down faster than the screen can show. A shorter time for each square helps. */
  readonly tooFast: boolean;
}

/** A period needs this many samples, or what looks like a wave may be a trace of a much faster one. */
const LEAST_SAMPLES = 8;
/** A jump is this share of the whole height. When more than half of all steps are jumps, every sample is somewhere else. */
const JUMP = 0.3;

export function measure(samples: Float32Array, step: number): Reading | null {
  let min = Infinity;
  let max = -Infinity;
  for (const v of samples) {
    if (Number.isNaN(v)) continue;
    if (v < min) min = v;
    if (v > max) max = v;
  }
  if (min > max) return null;
  const peak = max - min;
  const moves = peak > Math.max(1e-6, Math.abs(max) * 1e-4);
  const rises = moves ? risesOf(samples, (min + max) / 2, peak * 0.1) : [];
  const [first, last] = [rises[0], rises.at(-1)];
  const repeats = rises.length >= 2 && first !== undefined && last !== undefined;
  if (repeats && ((last - first) / (rises.length - 1) < LEAST_SAMPLES || jumps(samples, peak * JUMP) > 0.5)) return { min, max, peak, average: null, hertz: null, tooFast: true };
  // Averaged over whole periods, or the average of a wave would depend on where the screen cuts it off.
  const [from, to] = repeats ? [Math.round(first), Math.round(last)] : [0, samples.length];
  let sum = 0;
  let count = 0;
  for (let i = from; i < to; i++) {
    const v = samples[i]!;
    if (Number.isNaN(v)) continue;
    sum += v;
    count++;
  }
  return { min, max, peak, average: count ? sum / count : min, hertz: repeats && step > 0 ? (rises.length - 1) / ((last - first) * step) : null, tooFast: false };
}

/** The share of steps from one sample to the next that are bigger than `size`. */
function jumps(samples: Float32Array, size: number): number {
  let big = 0;
  for (let i = 1; i < samples.length; i++) if (Math.abs(samples[i]! - samples[i - 1]!) > size) big++;
  return big / Math.max(1, samples.length - 1);
}

/** Where the wave goes up through the middle, in samples. `margin` keeps noise from counting twice. */
function risesOf(samples: Float32Array, middle: number, margin: number): number[] {
  const rises: number[] = [];
  let low = false;
  let crossed = -1;
  for (let i = 0; i < samples.length; i++) {
    const v = samples[i]!;
    if (v < middle - margin) low = true;
    const before = samples[i - 1];
    if (low && before !== undefined && before < middle && v >= middle) crossed = i - 1 + (middle - before) / (v - before);
    if (low && v > middle + margin) {
      if (crossed >= 0) rises.push(crossed);
      low = false;
      crossed = -1;
    }
  }
  return rises;
}

/** 1, 2, 5, 10, 20, 50, … between two powers of ten. */
export const steps125 = (from: number, to: number): number[] =>
  Array.from({ length: to - from + 1 }, (_, i) => from + i).flatMap((power) => [1, 2, 5].map((n) => Number(`${n}e${power}`)));

/** The smallest step that is at least `least`. */
export const stepFor = (steps: readonly number[], least: number): number => steps.find((s) => s >= least * 0.9999) ?? steps.at(-1)!;

export interface ChannelSetup {
  readonly voltsPerDivision: number;
  /** Divisions up from the middle where 0 V is drawn. */
  readonly position: number;
}

export const ROWS = 8;
export const COLUMNS = 10;

/** Settings that show the whole wave, a little smaller than the screen. */
export function autoChannel(r: Reading, volts: readonly number[]): ChannelSetup {
  // Zero volts stays on the screen for a steady voltage: its height above zero is what matters then.
  const steady = r.peak < Math.max(0.01, Math.abs(r.average ?? 0) * 0.02);
  const [low, high] = steady ? [Math.min(0, r.min), Math.max(0, r.max)] : [r.min, r.max];
  const voltsPerDivision = stepFor(volts, Math.max(high - low, 1e-3) / (ROWS - 2));
  const position = Math.round(((-(high + low) / 2) / voltsPerDivision) * 2) / 2;
  return { voltsPerDivision, position };
}

/** About three periods across the screen. */
export const autoTime = (hertz: number, times: readonly number[]): number => stepFor(times, 2.5 / hertz / COLUMNS);
