// An active buzzer, on two legs, + and −: it has its own oscillator in the can and beeps whenever it has a few volts
// across it.

import type { ChipIO, ChipModel } from '../chips';
import { Voice, VOICE_HZ } from '../sound';
import type { ModuleState } from './index';

const [PLUS, MINUS] = [1, 2];
/** How loud they get, against an amplifier's full 1. */
const LOUD = 0.2;
/** How often one that's sounding brings its sound up to date by itself, seconds of circuit time. */
const TICK = 5e-3;

const across = (io: ChipIO): number => {
  const v = io.volts(PLUS) - io.volts(MINUS);
  return Number.isFinite(v) ? v : 0;
};

/** What its oscillator needs before it starts, volts, and what it's made for. */
const STARTS = 1.6;
const RATED = 5;
const MOST = 8;
const BEEP_HZ = 2300;

export class ActiveBuzzer implements ModuleState {
  readonly sound = new Voice();
  volts = 0;
  /** How hard it's beeping, 0–1: it takes a moment to get going and to stop. */
  private level = 0;
  private phase = 0;
  private samples = NaN;

  /** Carries the sound on to `now`, with the voltage it has had since last time. */
  run(now: number): void {
    const { sound, volts } = this;
    const to = Math.floor(now * VOICE_HZ);
    // After a silence it picks up from here.
    if (!(to - this.samples < VOICE_HZ / 4)) this.samples = to;
    const wants = volts < STARTS ? 0 : Math.min(1, 0.4 + (0.6 * (volts - STARTS)) / (RATED - STARTS));
    for (; this.samples < to; this.samples++) {
      this.level += (wants - this.level) * 0.03;
      this.phase = (this.phase + BEEP_HZ / VOICE_HZ) % 1;
      const w = this.phase * Math.PI * 2;
      sound.put(LOUD * this.level * (0.8 * Math.sin(w) + 0.2 * Math.sin(3 * w)));
    }
  }

  get beeping(): boolean {
    return this.volts >= STARTS;
  }
  get silent(): boolean {
    return !this.beeping && this.level < 1e-3;
  }

  says(): string {
    return this.beeping ? 'Beeping' : 'Quiet';
  }
  trouble(): { message: string; keep?: number } | null {
    if (this.volts > MOST)
      return { message: `Too much voltage: ${this.volts.toFixed(1)} V, limit ${MOST} V.`, keep: this.volts };
    if (this.volts < -STARTS) return { message: 'Backwards: its + leg goes to the higher voltage.' };
    return null;
  }
}

export const ACTIVE_BUZZER_MODEL: ChipModel = {
  family: 'HC',
  vcc: 0,
  gnd: 0,
  passive: true,
  inputs: [PLUS, MINUS],
  outputs: [],
  // Its transistor and coil: 28 mA at 5 V, and nothing backwards.
  diodes: [{ anode: PLUS, cathode: MINUS, vf: 0.8, ohms: 150 }],
  clocked: true,
  init: () => ({ module: new ActiveBuzzer() }),
  eval(io, s) {
    const b = s.module as ActiveBuzzer;
    b.run(io.now);
    b.volts = across(io);
    s.wake = b.silent ? Infinity : io.now + TICK;
  },
};
