// The simulator as the window sees it. Time is fake, so it is exact, except where it says so.
import { MAX_WAITING, SIM_PROTOCOL, type Frame, type FromSim } from '@anu/contract';
import { PARTS } from '@anu/parts';
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { serve, supports } from '../src/index.ts';
import { Lab, near, netlist, type Row } from './helpers.ts';

// Some of these take longer than the usual 5 seconds on a busy computer.
vi.setConfig({ testTimeout: 30_000 });

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

const rc: Row[] = [
  ['V', 'battery', 'vcc 0', { volts: 9 }],
  ['G', 'ground', '0'],
  ['R', 'resistor', 'vcc c', { ohms: 100_000 }],
  ['C', 'capacitor', 'c 0', { farads: 10e-6 }],
];
const blinker: Row[] = [
  ['V', 'battery', 'vcc 0', { volts: 9 }],
  ['G', 'ground', '0'],
  ['U', '555', '0 c out vcc ctrl c dis vcc'],
  ['RA', 'resistor', 'vcc dis', { ohms: 10_000 }],
  ['RB', 'resistor', 'dis c', { ohms: 10_000 }],
  ['C', 'capacitor', 'c 0', { farads: 10e-6 }],
  ['RL', 'resistor', 'out led', { ohms: 470 }],
  ['LED', 'led', 'led 0'],
];

describe('too slow', () => {
  /** Looking at the clock takes a millisecond here, so that no circuit keeps up. When was it first called too slow, in seconds? */
  function firstSaid(make: () => Lab, seconds: number): number {
    const lab = make();
    const now = performance.now.bind(performance);
    let lost = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => now() + lost++);
    const start = performance.now();
    lab.tell({ type: 'run' });
    try {
      while (performance.now() - start < 1000 * seconds) {
        vi.advanceTimersByTime(20);
        if (lab.frame.warnings.some((w) => w.code === 'too-slow')) return (performance.now() - start) / 1000;
      }
      return Infinity;
    } finally {
      lab.tell({ type: 'pause' });
      vi.mocked(performance.now).mockRestore();
    }
  }
  const blink = readFileSync(new URL('./programs/blink.hex', import.meta.url), 'utf8');
  const board: Row = ['U', 'arduino-uno', PARTS.find((p) => p.type === 'arduino-uno')!.pins.map((p) => (p.id === 'gnd1' ? '0' : '-')).join(' ')];
  const slow: Row[] = [['S', 'generator', 's 0', { wave: 'square', hz: 50_000, volts: 5 }], ['G', 'ground', '0'], ['R', 'resistor', 's 0', { ohms: 1000 }], board];

  it('says so after a second, but gives a program five seconds to warm up first', () => {
    const plain = firstSaid(() => new Lab(slow), 10);
    expect(plain).toBeGreaterThan(1);
    expect(plain).toBeLessThan(3);
    const withProgram = firstSaid(() => {
      const lab = new Lab(slow);
      lab.tell({ type: 'program', part: 'U', hex: blink });
      return lab;
    }, 15);
    expect(withProgram).toBeGreaterThan(6);
    expect(withProgram).toBeLessThan(8);
  });
});

describe('messages', () => {
  it('says it is ready before anything else', () => {
    const heard: FromSim[] = [];
    serve((m) => heard.push(m));
    expect(heard).toEqual([{ type: 'ready', protocol: SIM_PROTOCOL }]);
  });

  it('sends one frame after a load, a press, a pause and a reset while it is paused, and none by itself', () => {
    const lab = new Lab(rc);
    expect(lab.frames.length).toBe(1);
    for (const m of [{ type: 'press', part: 'C', down: true }, { type: 'pause' }, { type: 'reset' }] as const) {
      const before = lab.frames.length;
      lab.tell(m);
      expect(lab.frames.length, m.type).toBe(before + 1);
    }
    const before = lab.frames.length;
    vi.advanceTimersByTime(1000);
    expect(lab.frames.length).toBe(before);
    expect(lab.frame).toMatchObject({ running: false, time: 0, rate: 0 });
  });

  it('sends about 60 frames a second in real time while it runs, each for the circuit it was given', () => {
    const lab = new Lab(rc);
    const before = lab.frames.length;
    lab.run(1);
    expect(lab.frames.length - before).toBeGreaterThan(55);
    expect(lab.frames.length - before).toBeLessThan(65);
    near(lab.frame.time, 1, 0.02);
    expect(lab.frame).toMatchObject({ running: true, rev: 1 });
    near(lab.frame.rate, 1, 0.01);
    expect(lab.frames.map((f) => f.seq)).toEqual(lab.frames.map((_, i) => i + 1));
  });

  it('runs as fast as it is told', () => {
    const lab = new Lab(rc);
    lab.tell({ type: 'speed', value: 0.1 });
    lab.run(1);
    near(lab.frame.time, 0.1, 0.03);
    lab.tell({ type: 'speed', value: 10 });
    lab.run(1);
    near(lab.frame.time, 10.1, 0.03);
    near(lab.frame.rate, 10, 0.01);
  });

  it(`never lets more than ${MAX_WAITING} frames wait, and sends the newest when the window is back`, () => {
    const lab = new Lab(rc);
    lab.acks = false;
    lab.run(1);
    const sent = lab.frames.length;
    expect(sent).toBe(1 + MAX_WAITING);
    lab.tell({ type: 'pause' });
    lab.tell({ type: 'press', part: 'C', down: true });
    expect(lab.frames.length).toBe(sent);
    lab.tell({ type: 'ack', seq: lab.frame.seq });
    expect(lab.frames.length).toBe(sent + 1);
    near(lab.frame.time, 1, 0.02);
    lab.tell({ type: 'ack', seq: lab.frame.seq });
    expect(lab.frames.length).toBe(sent + 1);
  });

  it('gives each frame its own arrays, which may be moved to the window', () => {
    const buffers: ArrayBufferLike[][] = [];
    const tell = serve((_, transfer) => void buffers.push(transfer));
    tell({ type: 'load', netlist: netlist(rc) });
    tell({ type: 'press', part: 'x', down: true });
    expect(buffers[1]!.length).toBe(4);
    expect(new Set([...buffers[1]!, ...buffers[2]!]).size).toBe(8);
    expect(() => structuredClone(buffers[1], { transfer: buffers[1] as ArrayBuffer[] })).not.toThrow();
  });
});

describe('circuits', () => {
  it('takes an empty circuit, one with only a ground and one with parts it does not know', () => {
    const lab = new Lab([]);
    expect(lab.run(0.1).frame).toMatchObject({ warnings: [], scope: null });
    lab.load([['G', 'ground', '0']]).run(0.1);
    expect(lab.volts('0')).toBe(0);
    lab.load([...rc, ['X', 'flux-capacitor', 'vcc c 0']]).run(0.5);
    near(lab.volts('c'), 9 * (1 - Math.exp(-0.5)), 0.05);
    expect(lab.amps('X')).toBeNaN();
    expect(lab.amps('R')).toBeGreaterThan(0);
    expect(lab.heard.some((m) => m.type === 'failed')).toBe(false);
  });

  it.each(PARTS.map((def) => [def.type, def] as const))('knows a %s, alone and with a supply across it', (type, def) => {
    expect(supports(type)).toBe(true);
    const pins = def.pins.map((_, i) => ['vcc', '0'][i] ?? '-').join(' ');
    for (const rows of [[['X', type, def.pins.map(() => '-').join(' ')]], [['V', 'battery', 'vcc 0'], ['G', 'ground', '0'], ['X', type, pins]]] as Row[][]) {
      const lab = new Lab(rows).run(0.1);
      expect(lab.heard.filter((m) => m.type === 'failed')).toEqual([]);
      expect(lab.frame.amps.every(Number.isFinite)).toBe(true);
      expect(lab.lost).toBeLessThan(1e-4);
    }
  });

  it('keeps charge and time when the circuit is edited while it runs', () => {
    const lab = new Lab(rc).run(1);
    const [volts, time] = [lab.volts('c'), lab.frame.time];
    expect(volts).toBeGreaterThan(5);
    lab.load([...rc, ['LED', 'led', 'vcc x'], ['R2', 'resistor', 'x 0', { ohms: 1000 }]]).run(0.05);
    expect(lab.frame.time).toBeGreaterThan(time);
    near(lab.volts('c'), volts, 0.06);
    expect(lab.glow('LED')).toBeGreaterThan(0.3);
    expect(lab.frame.running).toBe(true);
  });

  it('goes back to time zero with every capacitor empty', () => {
    const lab = new Lab(rc).run(1);
    lab.tell({ type: 'pause' });
    lab.tell({ type: 'reset' });
    expect(lab.frame.time).toBe(0);
    expect(Math.abs(lab.volts('c'))).toBeLessThan(1e-3);
  });

  it('counts a press, however short', () => {
    const latch: Row[] = [['V', 'battery', 'vcc 0', { volts: 9 }], ['G', 'ground', '0'], ['S', 'push-button', 'vcc c'], ['C', 'capacitor', 'c 0'], ['R', 'resistor', 'c 0', { ohms: 1e6 }]];
    const lab = new Lab(latch).run(0.1);
    expect(lab.volts('c')).toBeLessThan(0.01);
    lab.tell({ type: 'press', part: 'S', down: true });
    lab.tell({ type: 'press', part: 'S', down: false });
    lab.run(0.02);
    expect(lab.volts('c')).toBeGreaterThan(8);
    lab.run(1);
    expect(lab.volts('c')).toBeLessThan(5);
  });

  it('shows a press while it is paused', () => {
    const lab = new Lab([['V', 'battery', 'vcc 0', { volts: 9 }], ['G', 'ground', '0'], ['S', 'push-button', 'vcc a'], ['R', 'resistor', 'a 0']]);
    expect(lab.volts('a')).toBeCloseTo(0, 6);
    lab.tell({ type: 'press', part: 'S', down: true });
    near(lab.volts('a'), 9, 1e-3);
    lab.tell({ type: 'press', part: 'S', down: false });
    expect(lab.volts('a')).toBeCloseTo(0, 6);
  });

  it('turns a switch without starting over', () => {
    const rows = (closed: boolean): Row[] => [...rc, ['S', 'switch', 'c x', { closed }], ['R2', 'resistor', 'x 0', { ohms: 10 }]];
    const lab = new Lab(rows(false)).run(1);
    expect(lab.volts('c')).toBeGreaterThan(5);
    lab.load(rows(true)).run(0.1);
    expect(lab.volts('c')).toBeLessThan(0.01);
  });

  it('has an LED glow by its average current, not by what it is at that moment', () => {
    const pwm = (hz: number, offset: number): Row[] => [['S', 'generator', 'o 0', { wave: 'square', hz, volts: 2.5, offset }], ['G', 'ground', '0'], ['R', 'resistor', 'o a', { ohms: 220 }], ['D', 'led', 'a 0']];
    const lab = new Lab(pwm(1000, 2.5)).run(0.5);
    const half = lab.frames.slice(-20).map((_, i, list) => list[i]!.glow[3]!);
    expect(Math.max(...half) - Math.min(...half)).toBeLessThan(0.05);
    lab.load([['S', 'battery', 'o 0', { volts: 5 }], ['G', 'ground', '0'], ['R50', 'resistor', 'o p', { ohms: 50 }], ['R', 'resistor', 'p a', { ohms: 220 }], ['D', 'led', 'a 0']]).run(0.1);
    expect(half[0]!).toBeLessThan(lab.glow('D') * 0.8);
    expect(half[0]!).toBeGreaterThan(lab.glow('D') * 0.5);
  });
});

describe('ground', () => {
  it('makes one net of every ground, at 0 V', () => {
    const lab = new Lab([['V', 'battery', 'vcc a', { volts: 9 }], ['G1', 'ground', 'a'], ['G2', 'ground', 'b'], ['R', 'resistor', 'vcc b', { ohms: 1000 }]]);
    expect([lab.volts('a'), lab.volts('b')]).toEqual([0, 0]);
    near(lab.amps('R'), 0.009, 1e-3);
    near(lab.amps('G2'), 0.009, 1e-3);
    near(lab.amps('G1'), -0.009, 1e-3);
    expect(lab.lost).toBeLessThan(1e-6);
  });

  it('works without a ground, counts from the minus of the supply, and says so', () => {
    const lab = new Lab(blinker.filter(([id]) => id !== 'G')).run(1);
    expect(lab.volts('vcc')).toBe(9);
    expect(lab.volts('0')).toBe(0);
    expect(lab.warnings).toEqual(['no-ground V']);
  });

  it('gives NaN for a net that nothing holds', () => {
    const lab = new Lab([...rc, ['R9', 'resistor', 'x y']]).run(0.1);
    expect([lab.volts('x'), lab.volts('y')]).toEqual([NaN, NaN]);
    expect(lab.amps('R9')).toBeCloseTo(0, 9);
  });
});

describe('trouble', () => {
  it('says so when a circuit fails, and works for the next one', () => {
    const lab = new Lab(rc);
    const broken = netlist([['R', 'resistor', 'a b']], 7);
    lab.tell({ type: 'load', netlist: { ...broken, netCount: 1 } });
    expect(lab.heard.at(-1)).toMatchObject({ type: 'failed', rev: 7 });
    lab.tell({ type: 'load', netlist: { rev: 8, netCount: 1, parts: [{ id: 'R', type: 'resistor', props: {}, nets: [0] }] } });
    expect(lab.heard.at(-1)).toMatchObject({ type: 'failed', rev: 8 });
    lab.run(0.1);
    lab.load(rc).run(0.5);
    expect(lab.volts('c')).toBeGreaterThan(3);
    expect(lab.heard.at(-1)!.type).toBe('frame');
  });

  it('survives broken values', () => {
    const lab = new Lab([['V', 'battery', 'vcc 0', { volts: NaN, limit: -1 }], ['G', 'ground', '0'], ['R', 'resistor', 'vcc a', { ohms: 0 }], ['C', 'capacitor', 'a 0', { farads: 'x' }]]).run(0.1);
    expect(lab.heard.some((m) => m.type === 'failed')).toBe(false);
    lab.tell({ type: 'speed', value: NaN });
    lab.tell({ type: 'speed', value: -1 });
    lab.tell({ type: 'scope', setup: { nets: [99, null], window: -1, trigger: null } });
    lab.tell({ type: 'scope', setup: { nets: [99, null], window: 0.01, trigger: null } });
    expect(lab.run(0.1).frame.scope!.channels[0].every(Number.isNaN)).toBe(true);
  });
});

describe('in real time', () => {
  /** Runs for `ms` real milliseconds. `deaf` is the share of them in waits of more than a tenth of a second. */
  async function listen(rows: readonly Row[], ms: number): Promise<{ frames: Frame[]; deaf: number }> {
    vi.useRealTimers();
    const frames: Frame[] = [];
    const tell = serve((m) => {
      if (m.type !== 'frame') return;
      frames.push(m);
      queueMicrotask(() => tell({ type: 'ack', seq: m.seq }));
    });
    tell({ type: 'load', netlist: netlist(rows) });
    tell({ type: 'run' });
    const start = performance.now();
    let [last, deaf] = [start, 0];
    while (last - start < ms) {
      await new Promise((done) => setTimeout(done, 1));
      const now = performance.now();
      if (now - last > 100) deaf += (now - last) / ms;
      last = now;
    }
    tell({ type: 'pause' });
    return { frames, deaf };
  }

  it('goes on listening when a circuit is far too much work, and says that it is slow', async () => {
    const { frames, deaf } = await listen(
      [
        ['V', 'battery', 'vcc 0', { volts: 12 }],
        ['G', 'ground', '0'],
        ...Array.from({ length: 6 }, (_, i): Row[] => [
          [`S${i}`, 'generator', `g${i} 0`, { wave: 'square', hz: 60_000 + 777 * i, volts: 2.5, offset: 2.5 }],
          [`M${i}`, 'irlz44n', `g${i} d${i} 0`],
          [`L${i}`, 'inductor', `vcc d${i}`, { henries: 1e-3, ohms: 24 }],
          [`D${i}`, '1n4007', `d${i} vcc`],
          [`C${i}`, 'capacitor', `d${i} 0`, { farads: 1e-9 }],
        ]).flat(),
      ],
      3500,
    );
    const last = frames.at(-2)!;
    expect(last.rate).toBeLessThan(0.5);
    expect(last.time).toBeGreaterThan(0);
    expect(last.warnings.map((w) => w.code)).toContain('too-slow');
    expect(frames.length).toBeGreaterThan(50);
    // One long wait may be the computer's fault, when it is busy with other things. Most of them cannot be.
    expect(deaf).toBeLessThan(0.3);
  }, 10_000);

  it('keeps up with an ordinary circuit', async () => {
    const { frames } = await listen(blinker, 1000);
    expect(frames.at(-2)!.rate).toBeGreaterThan(0.9);
    expect(frames.at(-1)!.warnings).toEqual([]);
  }, 10_000);
});
