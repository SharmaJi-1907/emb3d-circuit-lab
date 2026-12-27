// What a multimeter would show: the average and the RMS value of each part's voltage and current, and its average power, over whole cycles
// of what it measures where that goes round, or else over about a tenth of a second.
import { Meter, METER_VALUES } from '@anu/contract';

/** About how long a reading looks back, seconds of circuit time. A cycle longer than this is not averaged over. */
const WINDOW = 0.1;
/** A steady value is summed up in stretches of this length, so that a reading is never much older than `WINDOW`. */
const STEADY = WINDOW / 4;
/** Cycles shorter than this are kept together as one. */
const KEPT_APART = WINDOW / 16;
/** A value goes up and down when it moves by more than this share of its size, and by more than the least for its kind. */
const RIPPLE = 1e-3;
const LEAST = [1e-6, 1e-9];
/** It has to go this far below the middle, as a share of its height, before going up through the middle counts again. */
const BACK = 1 / 8;
/** The middle stays where it is while the new one is within this share of the height: only then are cycles whole. */
const SAME = 0.01;
/** After so many gaps with no cycle seen, the middle is looked for again. */
const LOST = 3;

/** Sums over a stretch of time: of the time itself, of volts, volts squared, amps, amps squared and watts. */
type Sums = [time: number, volts: number, square: number, amps: number, squareAmps: number, watts: number];
const none = (): Sums => [0, 0, 0, 0, 0, 0];
/** How fast volts, amps and watts move, per second. */
type Slope = readonly [volts: number, amps: number, watts: number];

/** What a part had from `from` to `to`, as seen at the moment `at`. `flat`: it did not move in that time. */
interface Sample {
  readonly from: number;
  readonly to: number;
  readonly at: number;
  readonly volts: number;
  readonly amps: number;
  readonly watts: number;
  readonly flat: boolean;
}

interface Stretch {
  readonly sums: Sums;
  end: number;
  /** From one upward crossing of the middle to the next one: whole cycles. */
  readonly whole: boolean;
}

/** One part's meter. */
class One {
  private sums = none();
  private low = [Infinity, Infinity];
  private high = [-Infinity, -Infinity];
  /** What cycles are told by: 0 the voltage, 1 the current. The middle it goes up through, or NaN when it is steady. */
  private by = 0;
  private middle = NaN;
  private back = 0;
  private armed = false;
  /** The middle that the stretch being summed began at by going up through it, or NaN when it began otherwise. */
  private began = NaN;
  private gaps = 0;
  private last: Sample | null = null;
  private readonly kept: Stretch[] = [];

  private see(volts: number, amps: number): void {
    const { low, high } = this;
    if (volts < low[0]!) low[0] = volts;
    if (volts > high[0]!) high[0] = volts;
    if (amps < low[1]!) low[1] = amps;
    if (amps > high[1]!) high[1] = amps;
  }

  /** Adds what a sample comes to between `from` and `to`, times `sign`. It moves in a straight line, by so much a second. */
  private put(s: Sample, from: number, to: number, slope: Slope, sign = 1): void {
    const w = sign * (to - from);
    const ahead = (from + to) / 2 - s.at;
    // The square of a line is more than the square of its middle.
    const bend = ((to - from) * (to - from)) / 12;
    const [volts, amps] = [s.volts + slope[0] * ahead, s.amps + slope[1] * ahead];
    const { sums } = this;
    sums[0] += w;
    sums[1] += w * volts;
    sums[2] += w * (volts * volts + slope[0] * slope[0] * bend);
    sums[3] += w * amps;
    sums[4] += w * (amps * amps + slope[1] * slope[1] * bend);
    sums[5] += w * (s.watts + slope[2] * ahead);
    this.see(volts, amps);
  }

  add(s: Sample): void {
    const value = this.by ? s.amps : s.volts;
    const { last, middle } = this;
    this.last = s;
    if (value < middle - this.back) this.armed = true;
    else if (this.armed && value >= middle && last && (this.by ? last.amps : last.volts) < middle) return this.cross(last, s);
    this.put(s, s.from, s.to, STILL);
    if (this.sums[0] >= (Number.isNaN(middle) ? STEADY : WINDOW)) {
      // Nothing goes round, or too slowly to wait for.
      this.close(s.to, false);
      this.learn();
      this.began = NaN;
      this.fresh();
    }
  }

  /** It went up through the middle between two samples: there a cycle ends and the next begins. */
  private cross(last: Sample, s: Sample): void {
    const whole = this.began === this.middle;
    const full = !Number.isNaN(this.began);
    if (last.flat || s.flat) {
      // It jumped, where the two meet.
      this.close(s.from, whole);
      if (full) this.learn();
      this.fresh();
      this.put(s, s.from, s.to, STILL);
    } else {
      const [was, is] = this.by ? [last.amps, s.amps] : [last.volts, s.volts];
      const at = Math.max(last.from, Math.min(s.to, last.at + ((this.middle - was) / (is - was)) * (s.at - last.at)));
      const apart = s.at - last.at;
      const slope: Slope = [(s.volts - last.volts) / apart, (s.amps - last.amps) / apart, (s.watts - last.watts) / apart];
      if (at >= s.from) {
        this.put(s, s.from, at, slope);
        this.close(at, whole);
        if (full) this.learn();
        this.fresh();
        // What is left of it, so that nothing is counted twice or lost.
        this.put(s, s.from, s.to, STILL);
        this.put(s, s.from, at, slope, -1);
      } else {
        this.put(last, last.from, last.to, STILL, -1);
        this.put(last, last.from, at, slope);
        this.close(at, whole);
        if (full) this.learn();
        this.fresh();
        this.put(last, last.from, last.to, STILL);
        this.put(last, last.from, at, slope, -1);
        this.put(s, s.from, s.to, STILL);
      }
    }
    this.began = this.middle;
    this.gaps = 0;
  }

  /** Keeps the stretch that was being summed. */
  private close(end: number, whole: boolean): void {
    const { sums, kept } = this;
    if (!(sums[0] > 0)) return;
    const before = kept.at(-1);
    if (whole && before?.whole && before.sums[0] < KEPT_APART) {
      for (let i = 0; i < sums.length; i++) before.sums[i]! += sums[i]!;
      before.end = end;
    } else kept.push({ sums, end, whole });
    while (kept.length > 1 && kept[0]!.end < end - 2 * WINDOW) kept.shift();
  }

  /** Finds the middle to tell cycles by, from how far the stretch that was being summed went up and down. */
  private learn(): void {
    const { low, high } = this;
    const moves = (i: number): boolean => high[i]! - low[i]! > RIPPLE * Math.max(Math.abs(high[i]!), Math.abs(low[i]!)) + LEAST[i]!;
    const by = moves(0) ? 0 : moves(1) ? 1 : -1;
    if (by < 0) {
      this.middle = NaN;
      return;
    }
    const [middle, height] = [(high[by]! + low[by]!) / 2, high[by]! - low[by]!];
    if (by === this.by && Math.abs(middle - this.middle) <= SAME * height && Math.abs(BACK * height - this.back) <= BACK * this.back) return;
    this.by = by;
    this.middle = middle;
    this.back = BACK * height;
    this.armed = false;
  }

  private fresh(): void {
    this.sums = none();
    this.low = [Infinity, Infinity];
    this.high = [-Infinity, -Infinity];
  }

  /** Some time went by that nobody looked at: what is summed so far is no whole cycle. */
  gap(now: number): void {
    this.close(now, false);
    if (Number.isNaN(this.middle) || ++this.gaps >= LOST) {
      this.learn();
      this.gaps = 0;
    }
    this.fresh();
    this.began = NaN;
    this.armed = false;
    this.last = null;
  }

  /** Writes the reading at time `now` to `out`. False when it has seen nothing yet. */
  read(now: number, out: Float32Array, at: number): boolean {
    const fresh = this.kept.filter((s) => s.end > now - WINDOW);
    const whole = fresh.filter((s) => s.whole);
    const all = none();
    const take = (sums: Sums): void => sums.forEach((v, i) => (all[i]! += v));
    if (whole.length) whole.forEach((s) => take(s.sums));
    else {
      fresh.forEach((s) => take(s.sums));
      take(this.sums);
    }
    const time = all[0];
    if (!(time > 0)) return false;
    out[at + Meter.meanVolts] = all[1] / time;
    out[at + Meter.rmsVolts] = Math.sqrt(Math.max(0, all[2] / time));
    out[at + Meter.meanAmps] = all[3] / time;
    out[at + Meter.rmsAmps] = Math.sqrt(Math.max(0, all[4] / time));
    out[at + Meter.meanWatts] = all[5] / time;
    return true;
  }
}

const STILL: Slope = [0, 0, 0];

/** The meters of all parts of a circuit. */
export class Meters {
  private readonly all: One[];

  constructor(parts: number) {
    this.all = Array.from({ length: parts }, () => new One());
  }

  /** Part `i` had these volts across it, amps going into it and watts at the moment `at`, which stands for the time from `from` to `to`. */
  add(i: number, from: number, to: number, at: number, volts: number, amps: number, watts: number, flat: boolean): void {
    this.all[i]!.add({ from, to, at, volts, amps, watts, flat });
  }

  gap(now: number): void {
    for (const one of this.all) one.gap(now);
  }

  /** The readings at time `now`. For a part that was never looked at, what it has at this moment: `volts`, `amps` and `watts` say that. */
  read(now: number, volts: (i: number) => number, amps: (i: number) => number, watts: (i: number) => number): Float32Array {
    const out = new Float32Array(METER_VALUES * this.all.length);
    this.all.forEach((one, i) => {
      const at = METER_VALUES * i;
      if (one.read(now, out, at)) return;
      const [v, a] = [volts(i), amps(i)];
      out[at + Meter.meanVolts] = v;
      out[at + Meter.rmsVolts] = Math.abs(v);
      out[at + Meter.meanAmps] = a;
      out[at + Meter.rmsAmps] = Math.abs(a);
      out[at + Meter.meanWatts] = watts(i);
    });
    return out;
  }
}
