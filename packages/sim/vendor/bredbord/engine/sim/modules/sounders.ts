// What plays the voltage it is given: a passive buzzer, which is only a piezo disc, and a small loudspeaker, a coil of
// 8 ohms on a cone. Anu: Bredbord's (its buzzer.ts and speaker.ts) make samples for the computer's loudspeaker. These
// only say which tone they are driven with, which costs next to nothing.

import type { ChipIO, ChipModel } from '../chips';
import type { ModuleState } from './index';

/** The tone something makes: hertz, and how loud, 0–1. */
export interface Tone {
  readonly hz: number;
  readonly loud: number;
}

/** It counts as up above the first of these, and as down below the second, volts from its slow average. */
const [UP, DOWN] = [0.1, -0.1];
/** How quickly the average that it moves round follows, seconds. */
const MIDDLE = 0.02;
/** Without a rise for this long it is quiet, seconds. */
const QUIET = 0.1;
/** How many rises are looked at. */
const RISES = 12;

export class Sounder implements ModuleState {
  private volts = 0;
  private at = 0;
  private middle = NaN;
  private up = false;
  private readonly rises: number[] = [];
  /** Highest and lowest volts since the last rise, and in the whole wave before it. */
  private top = 0;
  private bottom = 0;
  private swing = 0;

  /** `full`: the swing, volts from bottom to top, at which it is as loud as it gets. */
  constructor(private readonly full: number) {}

  /** The voltage across it is `volts` from `now` on. */
  moves(volts: number, now: number): void {
    const gone = now - this.at;
    this.at = now;
    if (Number.isNaN(this.middle)) this.middle = volts;
    this.middle += (this.volts - this.middle) * (1 - Math.exp(-gone / MIDDLE));
    this.volts = volts;
    this.top = Math.max(this.top, volts);
    this.bottom = Math.min(this.bottom, volts);
    const from = volts - this.middle;
    if (this.up ? from > DOWN : from < UP) return;
    this.up = !this.up;
    if (!this.up) return;
    this.swing = this.top - this.bottom;
    this.top = this.bottom = volts;
    this.rises.push(now);
    if (this.rises.length > RISES) this.rises.shift();
  }

  /** What it plays at circuit time `now`, or null. */
  tone(now: number): Tone | null {
    const recent = this.rises.filter((t) => now - t < QUIET);
    if (recent.length < 3) return null;
    const hz = (recent.length - 1) / (recent[recent.length - 1] - recent[0]);
    // The wave has stopped: its next rise is long overdue.
    if (now - recent[recent.length - 1] > 3 / hz) return null;
    return { hz, loud: Math.min(1, this.swing / this.full) };
  }

  says(): string {
    const tone = this.tone(this.at);
    if (!tone) return 'Quiet';
    return tone.hz > 16_000 ? 'Driven too fast to hear' : `Playing ${Math.round(tone.hz)} Hz`;
  }
}

const across = (io: ChipIO): number => {
  const v = io.volts(1) - io.volts(2);
  return Number.isFinite(v) ? v : 0;
};

const sounder = (ohms: number, full: number): ChipModel => ({
  family: 'HC',
  vcc: 0,
  gnd: 0,
  passive: true,
  inputs: [1, 2],
  outputs: [],
  joins: [[1, 2]],
  init: () => ({ module: new Sounder(full) }),
  // Through a capacitor its voltage slides and does not jump: it is looked at again a few times on the way.
  thresholds: () => [-2.5, -1, -0.3, -0.12, 0.12, 0.3, 1, 2.5],
  eval(io, s) {
    io.join!(0, 1 / ohms);
    (s.module as Sounder).moves(across(io), io.now);
  },
});

/** Next to nothing goes through the disc: a pin drives one straight. */
export const PASSIVE_BUZZER_MODEL = sounder(2700, 5);
/** 8 ohms (https://www.adafruit.com/product/1890). `packages/sim/src/warnings.ts` says when it gets too hot. */
export const SPEAKER_MODEL = sounder(8, 4);
