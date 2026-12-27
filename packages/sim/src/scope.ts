// The oscilloscope: samples two nets as the circuit runs and cuts out the part to show.
import type { ScopeSetup, ScopeTrace } from '@anu/contract';

/** Samples across the screen. */
const WIDTH = 800;
/** Samples kept: about ten screens. */
const KEPT = 8192;
/** The most samples worth taking in one go, for each channel, when all of the time can't be covered. */
const PLENTY = 4000;
/** Looks at the signal for each sample at most, to find what is too quick to draw. */
const LOOKS = 8;
/** How much of a signal's height it has to go back by before it can trigger again. */
const HYSTERESIS = 0.02;
const LEAST_HYSTERESIS = 1e-3;
/** How long the last triggered picture stays when no new trigger comes, milliseconds. */
const HOLD_MS = 250;

export type Curve = (t: number) => number;

/** Samples of one net at whole multiples of `step`: sample k is what it was at time k × step. */
class Channel {
  private readonly data = new Float32Array(KEPT).fill(NaN);
  /** The next sample to come. */
  private next = 0;
  /** What was seen since the last finished pair of samples. */
  private low = Infinity;
  private high = -Infinity;
  private last = NaN;
  private way = 0;
  private turns = 0;

  at(k: number): number {
    return k < this.next && k >= this.next - KEPT && k >= 0 ? this.data[k % KEPT]! : NaN;
  }
  get end(): number {
    return this.next;
  }

  private look(v: number): void {
    if (Number.isNaN(v)) return;
    if (v < this.low) this.low = v;
    if (v > this.high) this.high = v;
    const way = Math.sign(v - this.last);
    if (way && way === -this.way) this.turns++;
    if (way) this.way = way;
    this.last = v;
  }

  private put(k: number, v: number): void {
    this.data[k % KEPT] = v;
    this.next = k + 1;
    if (k % 2 === 0) return;
    // It went up and down too often for this pair to show: they become its lowest and its highest.
    if (this.turns >= 2 && k > 0) {
      const rising = this.data[(k - 1) % KEPT]! <= v;
      this.data[(k - 1) % KEPT] = rising ? this.low : this.high;
      this.data[k % KEPT] = rising ? this.high : this.low;
    }
    [this.low, this.high, this.turns] = [this.last, this.last, 0];
    if (Number.isNaN(this.last)) [this.low, this.high] = [Infinity, -Infinity];
  }

  /** Leaves a gap up to sample `k`: nobody looked. */
  skip(k: number): void {
    if (k <= this.next) return;
    for (let i = Math.max(this.next, k - KEPT); i < k; i++) this.data[i % KEPT] = NaN;
    this.next = k;
    [this.low, this.high, this.last, this.way, this.turns] = [Infinity, -Infinity, NaN, 0, 0];
  }

  /** Nothing switches between `from` and `to`, and the net moves by `curve`. */
  take(from: number, to: number, step: number, looks: number, curve: Curve | null): void {
    const first = Math.max(this.next, Math.ceil(from / step));
    const end = Math.floor(to / step);
    if (!curve) {
      for (let k = first; k <= end; k++) this.put(k, NaN);
      this.last = NaN;
      return;
    }
    this.look(curve(from));
    let t = from;
    for (let k = first; k <= end; k++) {
      const sample = Math.min(to, k * step);
      for (let i = 1; i < looks; i++) this.look(curve(t + ((sample - t) * i) / looks));
      const v = curve(sample);
      this.look(v);
      this.put(k, v);
      t = sample;
    }
    if (t < to) this.look(curve(to));
  }

  /** The same signal on other sample times. What was not seen stays unknown. */
  resampled(from: number, to: number): Channel {
    const other = new Channel();
    const end = Math.floor(((this.next - 1) * from) / to) + 1;
    other.next = Math.max(0, end);
    for (let k = Math.max(0, end - KEPT); k < end; k++) {
      const exact = (k * to) / from;
      const i = Math.floor(exact);
      const [a, b] = [this.at(i), this.at(Math.min(i + 1, this.next - 1))];
      other.data[k % KEPT] = a + (b - a) * (exact - i);
    }
    return other;
  }
}

export class Scope {
  private setup: ScopeSetup = { nets: [null, null], window: 0.01, trigger: null };
  private step = this.setup.window / WIDTH;
  private channels: [Channel, Channel] = [new Channel(), new Channel()];
  private held: { trace: ScopeTrace; at: number } | null = null;

  get nets(): ScopeSetup['nets'] {
    return this.setup.nets;
  }
  get on(): boolean {
    return this.nets.some((n) => n !== null);
  }

  set(setup: ScopeSetup): void {
    if (!(setup.window > 0 && Number.isFinite(setup.window))) return;
    const step = setup.window / WIDTH;
    this.channels = [0, 1].map((i) => {
      if (setup.nets[i] !== this.nets[i]) return new Channel();
      return step === this.step ? this.channels[i]! : this.channels[i]!.resampled(this.step, step);
    }) as [Channel, Channel];
    this.step = step;
    this.setup = setup;
    this.held = null;
  }

  clear(): void {
    this.channels = [new Channel(), new Channel()];
    this.held = null;
  }

  /** How much of the next `seconds` to look at, up to their end. All of it, when that is not too much work. */
  wanted(seconds: number): number {
    if (!this.on) return 0;
    return seconds / this.step <= PLENTY ? seconds : Math.min(seconds, 2.2 * this.setup.window);
  }

  /** `seconds` is about how long this look will go on for, so that it can take as many samples as there is time for. */
  take(from: number, to: number, seconds: number, curves: readonly (Curve | null)[]): void {
    const looks = Math.max(1, Math.min(LOOKS, Math.floor((PLENTY * this.step) / seconds)));
    this.channels.forEach((channel, i) => {
      if (this.nets[i] === null) return;
      channel.skip(Math.floor(from / this.step));
      channel.take(from, to, this.step, looks, curves[i] ?? null);
    });
  }

  /** Where the screen starts, in samples, for the newest trigger that fits. Null: no trigger. */
  private triggered(end: number): number | null {
    const { trigger, nets } = this.setup;
    if (!trigger || nets[trigger.channel - 1] === null) return null;
    const channel = this.channels[trigger.channel - 1]!;
    const way = trigger.slope === 'rise' ? 1 : -1;
    const begin = Math.max(0, end - KEPT);
    let [low, high] = [Infinity, -Infinity];
    for (let k = begin; k < end; k++) {
      const v = channel.at(k);
      if (v < low) low = v;
      if (v > high) high = v;
    }
    const back = Math.max(LEAST_HYSTERESIS, HYSTERESIS * (high - low));
    let armed = false;
    let found: number | null = null;
    let before = NaN;
    for (let k = begin; k < end - WIDTH / 2; k++) {
      const v = way * (channel.at(k) - trigger.level);
      if (Number.isNaN(v)) armed = false;
      else if (v < -back) armed = true;
      else if (armed && v >= 0) {
        armed = false;
        found = k - v / (v - before) - WIDTH / 2;
      }
      before = v;
    }
    return found;
  }

  /** What to show at the moment `time`. `now` is `performance.now()`. */
  trace(time: number, now: number): ScopeTrace | null {
    if (!this.on) return null;
    const end = Math.max(...this.channels.map((c) => c.end), Math.floor(time / this.step));
    const at = this.triggered(end);
    if (at === null && this.held && now - this.held.at < HOLD_MS) return copy(this.held.trace);
    const start = at ?? end - WIDTH;
    const first = Math.floor(start);
    const between = start - first;
    const cut = (i: 0 | 1): Float32Array => {
      if (this.nets[i] === null) return new Float32Array(0);
      const channel = this.channels[i];
      return Float32Array.from({ length: WIDTH }, (_, k) => {
        const a = channel.at(first + k);
        return between ? a + (channel.at(first + k + 1) - a) * between : a;
      });
    };
    const trace: ScopeTrace = { start: start * this.step, step: this.step, channels: [cut(0), cut(1)], triggered: at !== null };
    if (at === null) return trace;
    this.held = { trace, at: now };
    return copy(trace);
  }
}

/** Frames give their arrays away, so what is kept is copied. */
const copy = (t: ScopeTrace): ScopeTrace => ({ ...t, channels: [t.channels[0].slice(), t.channels[1].slice()] });
