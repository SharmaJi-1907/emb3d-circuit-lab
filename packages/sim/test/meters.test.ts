// What a multimeter would show (`Frame.meters`), against the formula of each wave. All within 1 %.
import { Meter, METER_VALUES } from '@anu/contract';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Lab, near, type Row } from './helpers.ts';

vi.setConfig({ testTimeout: 30_000 });
beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

const ground: Row = ['G', 'ground', '0'];
/** The generator has 50 Ω inside, so a load of 950 Ω gets 95 % of its voltage. */
const [LOAD, SHARE] = [950, 0.95];
/** A wave of 2 V around 1 V on a resistor, with a voltmeter across the resistor and an ammeter in line with it. */
const wave = (kind: string, hz: number): Row[] => [['S', 'generator', 's 0', { wave: kind, hz, volts: 2, offset: 1 }], ground, ['A', 'ammeter', 's r'], ['R', 'resistor', 'r 0', { ohms: LOAD - 0.01 }], ['VM', 'voltmeter', 'r 0']];
/** The RMS value of each wave of amplitude `a` around `middle`. */
const rms: Record<string, (a: number, middle: number) => number> = {
  sine: (a, middle) => Math.hypot(middle, a / Math.SQRT2),
  square: (a, middle) => Math.hypot(middle, a),
  triangle: (a, middle) => Math.hypot(middle, a / Math.sqrt(3)),
};

/** Checks the volts and amps of a part against the voltage and current it should have. */
function reads(lab: Lab, id: string, volts: { mean: number; rms: number }, ohms: number): void {
  near(lab.meter(id, Meter.meanVolts), volts.mean, 0.01);
  near(lab.meter(id, Meter.rmsVolts), volts.rms, 0.01);
  near(lab.meter(id, Meter.meanAmps), volts.mean / ohms, 0.01);
  near(lab.meter(id, Meter.rmsAmps), volts.rms / ohms, 0.01);
}

describe('steady voltages', () => {
  const dc: Row[] = [['V', 'battery', 'v 0', { volts: 9 }], ground, ['A', 'ammeter', 'v r'], ['R', 'resistor', 'r 0', { ohms: 1000 }], ['VM', 'voltmeter', 'r 0'], ['X', 'made-up', 'v 0']];

  it('has its numbers for each part, at once and without running', () => {
    const lab = new Lab(dc);
    expect(lab.frame.meters.length).toBe(METER_VALUES * 6);
    reads(lab, 'R', { mean: 9, rms: 9 }, 1000);
  });

  it('shows the same for mean and RMS, with the sign of the mean', () => {
    const lab = new Lab(dc).run(0.5);
    reads(lab, 'R', { mean: 9, rms: 9 }, 1000);
    near(lab.meter('VM', Meter.meanVolts), 9, 0.01);
    near(lab.meter('A', Meter.meanAmps), 0.009, 0.01);
    near(lab.meter('A', Meter.rmsAmps), 0.009, 0.01);
    // The battery: 9 V from its plus to its minus, and the current comes out of its plus.
    near(lab.meter('V', Meter.meanVolts), 9, 0.01);
    near(lab.meter('V', Meter.meanAmps), -0.009, 0.01);
    near(lab.meter('V', Meter.rmsAmps), 0.009, 0.01);
  });

  it('knows nothing of a part the simulator does not know, and no voltage for a part with one pin', () => {
    const lab = new Lab(dc).run(0.2);
    for (let value = 0; value < METER_VALUES; value++) expect(lab.meter('X', value)).toBeNaN();
    expect(lab.meter('G', Meter.meanVolts)).toBeNaN();
    expect(lab.meter('G', Meter.rmsVolts)).toBeNaN();
    expect(Math.abs(lab.meter('G', Meter.meanAmps))).toBeLessThan(1e-9);
  });

  it('follows a change within a quarter of a second', () => {
    const lab = new Lab(dc).run(0.5);
    lab.load([['V', 'battery', 'v 0', { volts: 5 }], ...dc.slice(1)]).run(0.25);
    reads(lab, 'R', { mean: 5, rms: 5 }, 1000);
  });
});

describe('waves', () => {
  const kinds = ['sine', 'square', 'triangle'];
  const all = [20, 50, 440, 1000, 20_000, 100_000].flatMap((hz) => kinds.map((kind) => [kind, hz] as const));

  it.each(all)('a %s wave of %d Hz', (kind, hz) => {
    const lab = new Lab(wave(kind, hz)).run(0.5);
    const should = { mean: SHARE * 1, rms: SHARE * rms[kind]!(2, 1) };
    reads(lab, 'R', should, LOAD - 0.01);
    near(lab.meter('VM', Meter.meanVolts), should.mean, 0.01);
    near(lab.meter('VM', Meter.rmsVolts), should.rms, 0.01);
    near(lab.meter('A', Meter.meanAmps), should.mean / LOAD, 0.01);
    near(lab.meter('A', Meter.rmsAmps), should.rms / LOAD, 0.01);
  });

  it.each(kinds)('a %s wave holds still: the reading moves by less than 1 % from frame to frame', (kind) => {
    const lab = new Lab(wave(kind, 50)).run(0.5);
    const before = lab.frames.length;
    lab.run(0.5);
    const seen = lab.frames.slice(before).map((f) => f.meters[METER_VALUES * 3 + Meter.rmsVolts]!);
    expect(seen.length).toBeGreaterThan(20);
    expect(Math.max(...seen) - Math.min(...seen)).toBeLessThan(0.01 * SHARE * rms[kind]!(2, 1));
  });

  it('PWM: 5 V for a quarter of the time is 1.25 V on average and 2.5 V RMS', () => {
    // A 555 would do, but its timing is not exact: two square waves, one twice as fast, through diodes make 25 %.
    const lab = new Lab([['S', 'generator', 's 0', { wave: 'square', hz: 500, volts: 2.5, offset: 2.5 }], ground, ['U', '74hc08', 's f y - - - 0 - - - - - - vcc'], ['F', 'generator', 'f 0', { wave: 'square', hz: 1000, volts: 2.5, offset: 2.5 }], ['V', 'battery', 'vcc 0', { volts: 5 }], ['VM', 'voltmeter', 'y 0']]).run(0.5);
    near(lab.meter('VM', Meter.meanVolts), 1.25, 0.01);
    near(lab.meter('VM', Meter.rmsVolts), 2.5, 0.01);
  });

  it('a slow blink is not averaged away: the meter shows on, then off', () => {
    const lab = new Lab(wave('square', 1)).run(0.4);
    near(lab.meter('R', Meter.meanVolts), SHARE * 3, 0.01);
    lab.run(0.5);
    near(lab.meter('R', Meter.meanVolts), SHARE * -1, 0.01);
  });
});

describe('rectified waves', () => {
  /** The engine's diodes where a wave drives them: I = Is × (e^(V / slope) − 1), with a little resistance in line. */
  const DIODES = { '1n4148': { amps: 2.52e-9, slope: 0.0453, ohms: 0.568 }, '1n4007': { amps: 7.03e-9, slope: 0.0467, ohms: 0.034 } };

  /**
   * The mean and RMS voltage on `load` ohms behind `count` such diodes in line, from a sine of amplitude `a` with 50 Ω
   * inside, over a whole cycle: worked out here from the diode's law, a hundred thousand times in a cycle.
   */
  function rectified(a: number, type: keyof typeof DIODES, count: number, load: number, halves: 1 | 2): { mean: number; rms: number } {
    const { amps, slope, ohms } = DIODES[type];
    const all = load + 50 + count * ohms;
    let [sum, squares] = [0, 0];
    const steps = 100_000;
    for (let k = 0; k < steps; k++) {
      const source = a * Math.sin((Math.PI * (k + 0.5)) / steps);
      // Newton's way to the current at which the voltages add up to the source's.
      let i = Math.max(0, source - 0.6 * count) / all;
      for (let n = 0; n < 50; n++) i = Math.max(0, i - (i * all + count * slope * Math.log1p(i / amps) - source) / (all + (count * slope) / (i + amps)));
      sum += i * load;
      squares += i * load * i * load;
    }
    return { mean: (halves * sum) / (2 * steps), rms: Math.sqrt((halves * squares) / (2 * steps)) };
  }

  it.each([50, 1000])('half a sine of %d Hz through a diode', (hz) => {
    const lab = new Lab([['S', 'generator', 's 0', { wave: 'sine', hz, volts: 10 }], ground, ['D', '1n4148', 's r'], ['R', 'resistor', 'r 0', { ohms: 950 }], ['VM', 'voltmeter', 'r 0']]).run(0.5);
    const should = rectified(10, '1n4148', 1, 950, 1);
    reads(lab, 'R', should, 950);
    near(lab.meter('VM', Meter.meanVolts), should.mean, 0.01);
    // Without the diode's voltage it would be 95 % of 10 V / π: the meter is right about what the diode takes away.
    expect(should.mean).toBeLessThan(0.95 * 0.95 * (10 / Math.PI));
  });

  it('both halves of a sine through a bridge of four diodes', () => {
    const lab = new Lab([
      ['S', 'generator', 'x y', { wave: 'sine', hz: 50, volts: 12 }],
      ['D1', '1n4007', 'x p'],
      ['D2', '1n4007', 'y p'],
      ['D3', '1n4007', '0 x'],
      ['D4', '1n4007', '0 y'],
      ground,
      ['R', 'resistor', 'p 0', { ohms: 950 }],
    ]).run(0.5);
    reads(lab, 'R', rectified(12, '1n4007', 2, 950, 2), 950);
  });
});

describe('average power', () => {
  it('a steady resistor takes V²/R, and the battery gives as much', () => {
    const lab = new Lab([['V', 'battery', 'v 0', { volts: 9 }], ground, ['R', 'resistor', 'v 0', { ohms: 1000 }]]);
    for (const made of [lab, lab.run(0.5)]) {
      near(made.meter('R', Meter.meanWatts), 0.081, 0.01);
      near(made.meter('V', Meter.meanWatts), -0.081, 0.01);
    }
  });

  it.each(['sine', 'square', 'triangle'])('a %s wave in a resistor: the RMS value squared over the ohms, not the average squared', (kind) => {
    const lab = new Lab(wave(kind, 1000)).run(0.5);
    near(lab.meter('R', Meter.meanWatts), (SHARE * rms[kind]!(2, 1)) ** 2 / LOAD, 0.01);
  });

  it('a capacitor on a wave takes nothing on average', () => {
    const lab = new Lab([['S', 'generator', 's 0', { wave: 'sine', hz: 1000, volts: 5 }], ground, ['C', 'capacitor', 's 0', { farads: 1e-6 }]]).run(0.5);
    const most = lab.meter('C', Meter.rmsVolts) * lab.meter('C', Meter.rmsAmps);
    expect(most).toBeGreaterThan(0.01);
    expect(Math.abs(lab.meter('C', Meter.meanWatts))).toBeLessThan(0.02 * most);
  });

  it('a part with three pins: a transistor that switches a load takes what comes in through all of its pins', () => {
    const lab = new Lab([['V', 'battery', 'v 0', { volts: 9 }], ground, ['RL', 'resistor', 'v c', { ohms: 100 }], ['RB', 'resistor', 'v b', { ohms: 1000 }], ['Q', '2n3904', 'b c 0']]).run(0.2);
    const [load, base] = [lab.meter('RL', Meter.meanAmps), lab.meter('RB', Meter.meanAmps)];
    near(lab.meter('Q', Meter.meanWatts), lab.volts('c') * load + lab.volts('b') * base, 0.01);
    near(-lab.meter('V', Meter.meanWatts), lab.meter('RL', Meter.meanWatts) + lab.meter('RB', Meter.meanWatts) + lab.meter('Q', Meter.meanWatts), 0.01);
  });
});
