// Stopping and stepping a real program: debug.hex and debug.json were built from debug.ino, for debugging
// (see build-debug.ts). The line numbers below are those of debug.ino.
import { Meter, type DebugFrame, type DebugInfo, type DebugStop, type DebugVariable, type FromSim } from '@anu/contract';
import { defOf } from '@anu/parts';
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Bench } from '../src/bench.ts';
import { Debugger } from '../src/debug.ts';
import { programOf } from '../src/program.ts';
import { Lab, near, netlist, type Row } from './helpers.ts';

vi.setConfig({ testTimeout: 30_000 });
beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

const text = (name: string): string => readFileSync(new URL(`./programs/${name}`, import.meta.url), 'utf8');
const [hex, info] = [text('debug.hex'), JSON.parse(text('debug.json')) as DebugInfo];

const uno = (props: { usb?: boolean } = {}): Row => [
  'U',
  'arduino-uno',
  defOf('arduino-uno')!
    .pins.map((p) => ({ d13: 'p', gnd1: '0' })[p.id] ?? '-')
    .join(' '),
  props,
];
/** The Uno with a red LED and so many ohms from pin 13 to ground. */
const led = (ohms = 220, board = uno()): Row[] => [board, ['G', 'ground', '0'], ['R', 'resistor', 'p a', { ohms }], ['D', 'led', 'a 0']];

type Stopped = Extract<FromSim, { type: 'stopped' }>;
type Act = 'go' | 'next' | 'into' | 'out' | 'pause';

/** The function of the user's that an address lies in, and its line: 'loop:45'. The name alone for a library's. */
function whereOf(address: number): string {
  const fn = info.functions.find((f) => f.from <= address && address < f.to);
  // Where a function begins, two lines start: its first line and, after it, the one with its name.
  const line = info.lines.find((l) => l.address === info.lines.findLast((last) => last.address <= address)?.address);
  return fn && fn.file >= 0 && line ? `${fn.name}:${line.line}` : (fn?.name ?? '?');
}
const isInterrupt = (frame: DebugFrame | undefined): boolean => info.functions.some((f) => f.interrupt && frame !== undefined && f.from <= frame.pc && frame.pc < f.to);

/** A lab whose board runs the program, with stops at these lines. */
class Debugged extends Lab {
  constructor(lines: readonly number[] = [], circuit: readonly Row[] = led()) {
    super(circuit);
    this.stopsAt(...lines);
    this.tell({ type: 'program', part: 'U', hex, debug: info });
  }
  stopsAt(...lines: number[]): this {
    this.tell({ type: 'stops', part: 'U', lines: lines.map((line) => ({ file: 0, line })) });
    return this;
  }
  /** Lets so many seconds pass, without telling the simulator anything. */
  wait(seconds: number): this {
    vi.advanceTimersByTime(1000 * seconds);
    return this;
  }
  act(act: Act, seconds = 0.2): this {
    this.tell({ type: 'debug', part: 'U', act });
    return this.wait(seconds);
  }
  /** What the simulator has said about stopping: 'stop', 'step', 'pause', or 'on' for a program that is let go. */
  get told(): string[] {
    return this.heard.filter((m): m is Stopped => m.type === 'stopped').map((m) => m.at?.why ?? 'on');
  }
  /** Where the program stands. It throws when the program runs. */
  get at(): DebugStop {
    const last = this.heard.findLast((m): m is Stopped => m.type === 'stopped');
    if (!last?.at) throw new Error('The program is not stopped.');
    return last.at;
  }
  /** Each function that is running, the innermost first: 'twice:18 loop:45 main'. */
  get where(): string {
    const { frames } = this.at;
    // A function that called another stands one instruction after the call. One that was interrupted stands where it is.
    return frames.map((frame, i) => whereOf(i > 0 && !isInterrupt(frames[i - 1]) ? frame.pc - 1 : frame.pc)).join(' ');
  }
  /** The bytes of a variable of a running function (the innermost, unless told) or of one outside every function. */
  bytes(name: string, frame = this.at.frames[0]!): number[] {
    const fn = info.functions.find((f) => f.from <= frame.pc && frame.pc < f.to);
    const found: DebugVariable = fn?.variables.find((v) => v.name === name) ?? info.globals.find((v) => v.name === name)!;
    const place = found.places.find((p) => p.from <= frame.pc && frame.pc < p.to)?.place;
    if (!place || (place.at !== 'memory' && place.at !== 'pointer')) throw new Error(`${name} cannot be read here.`);
    const address = place.at === 'memory' ? place.address : (frame.registers[place.register]! | (frame.registers[place.register + 1]! << 8)) + place.offset;
    return [...this.at.memory.subarray(address, address + info.types[found.type]!.size)];
  }
  /** The same as a whole number with a sign. */
  value(name: string, frame?: DebugFrame): number {
    const bytes = this.bytes(name, frame);
    const value = bytes.reduceRight((sum, byte) => sum * 256 + byte, 0);
    return value >= 2 ** (8 * bytes.length - 1) ? value - 2 ** (8 * bytes.length) : value;
  }
  get time(): number {
    return this.frame.time;
  }
}

describe('a stop at a line', () => {
  it('stops the program exactly there, before the line has run, and says so once', () => {
    // Line 47 is `on = true;`, after `digitalWrite(13, HIGH);`.
    const lab = new Debugged([47]).run(1);
    expect(lab.told).toEqual(['stop']);
    expect(lab.where).toBe('loop:47 main');
    expect(lab.value('on')).toBe(0);
    expect(lab.value('count')).toBe(1);
    expect(lab.at.memory.length).toBe(0x900);
    // It is at the address where the line begins.
    expect(lab.at.frames[0]!.pc).toBe(info.lines.find((l) => l.line === 47 && l.start)!.address);
  });

  it('stops the circuit at that very moment: its time stands still and the LED stays lit', () => {
    const lab = new Debugged([47]).run(1);
    const stoodAt = lab.time;
    expect(lab.frame.running).toBe(false);
    expect(lab.glow('U')).toBe(1);
    expect(lab.glow('D')).toBeGreaterThan(0.1);
    expect(lab.amps('D')).toBeGreaterThan(0.005);
    // However long the user thinks, nothing moves, and no frame is sent.
    const frames = lab.frames.length;
    lab.wait(5);
    expect(lab.frames.length).toBe(frames);
    lab.tell({ type: 'pause' });
    expect(lab.frames.length).toBe(frames + 1);
    expect(lab.time).toBe(stoodAt);
    expect(lab.glow('D')).toBeGreaterThan(0.1);

    // The moment is that of the line, to the microsecond: the next line comes three instructions later, and the one after delay(20) 20 ms later.
    const [next, afterDelay] = [new Debugged([48]).run(1), new Debugged([49]).run(1)];
    expect(next.time - stoodAt).toBeGreaterThan(0);
    expect(next.time - stoodAt).toBeLessThan(2e-6);
    near(afterDelay.time - next.time, 0.02, 0.01);
    // By then the program has switched the LED off... no: line 49 does that, and it has not run.
    expect(afterDelay.glow('D')).toBeGreaterThan(0.1);
  });

  it('has the meters show that moment too, not the average with the dark time before it', () => {
    const lab = new Debugged([47, 50]).run(1);
    // Pin 13 has only just gone high: on average until now there was hardly any current.
    near(lab.meter('D', Meter.meanAmps), lab.amps('D'), 0.001);
    near(lab.meter('D', Meter.rmsAmps), lab.amps('D'), 0.001);
    near(lab.meter('D', Meter.meanWatts), lab.meter('D', Meter.meanVolts) * lab.amps('D'), 0.001);
    // Line 50 comes just after it went low again: now the light time before it does not count.
    lab.act('go');
    expect(lab.where).toBe('loop:50 main');
    expect(lab.glow('D')).toBe(0);
    expect(Math.abs(lab.meter('D', Meter.meanAmps))).toBeLessThan(1e-6);
  });

  it('goes on to the next stop, and the circuit with it', () => {
    const lab = new Debugged([47]).run(1);
    const before = lab.time;
    lab.act('go', 1);
    expect(lab.told).toEqual(['stop', 'on', 'stop']);
    expect(lab.where).toBe('loop:47 main');
    expect(lab.value('count')).toBe(2);
    // One turn of loop(): the 20 ms of its delay and a little more.
    expect(lab.time - before).toBeGreaterThan(0.02);
    expect(lab.time - before).toBeLessThan(0.021);
    // Run, for the circuit, goes on too.
    lab.run(1);
    expect(lab.told).toEqual(['stop', 'on', 'stop', 'on', 'stop']);
    expect(lab.value('count')).toBe(3);
  });

  it('stops at a line of a function, and at the line with its name', () => {
    const lab = new Debugged([18]).run(1);
    expect(lab.where).toBe('twice:18 loop:45 main');
    expect(lab.value('value')).toBe(1);
    // Line 22 is `int sum(int upTo) {`: the program stops when the function has begun, with what it was given.
    lab.stopsAt(22).act('go');
    expect(lab.where).toBe('sum:23 loop:51 main');
    expect(lab.value('upTo')).toBe(3);
  });

  it('takes stops while the program runs, and forgets the ones that are cleared', () => {
    const lab = new Debugged().run(0.017);
    expect(lab.told).toEqual([]);
    expect(lab.time).toBeGreaterThan(0.01);
    lab.stopsAt(52).run(0.1);
    expect(lab.where).toBe('loop:52 main');
    expect(lab.value('count')).toBe(1);
    lab.stopsAt().act('go', 0.017);
    expect(lab.told).toEqual(['stop', 'on']);
    // A line without code of its own (an empty one, a comment) stops nothing.
    lab.stopsAt(29, 30, 42, 99).run(0.017);
    expect(lab.told).toEqual(['stop', 'on']);
    lab.stopsAt(52).run(0.1);
    expect(lab.value('count')).toBe(3);
  });
});

describe('a step', () => {
  it('to the next line goes over a call, and the call has run', () => {
    const lab = new Debugged([45]).run(1).act('next');
    expect(lab.told).toEqual(['stop', 'on', 'step']);
    expect(lab.where).toBe('loop:46 main');
    expect(lab.value('doubled')).toBe(2);
  });

  it('into a function stops at its first line, and out of it at the line after the call', () => {
    const lab = new Debugged([51]).run(1).act('into');
    expect(lab.where).toBe('sum:23 loop:51 main');
    expect(lab.value('upTo')).toBe(3);
    // What the function that called it keeps is still there to read.
    expect(lab.value('doubled', lab.at.frames[1])).toBe(2);
    expect(lab.value('big')).toBe(-70000);
    for (const line of [24, 25, 24, 25, 24, 25, 24, 27]) expect(lab.act('next').where).toBe(`sum:${line} loop:51 main`);
    expect(lab.value('total')).toBe(6);
    expect(lab.act('out').where).toBe('loop:52 main');
    expect(lab.value('big')).toBe(-70000 + 6 + 2);
    // Out of a function from its middle, and the next line at the end of one: both back to who called.
    lab.stopsAt(18).act('go');
    expect(lab.where).toBe('twice:18 loop:45 main');
    expect(lab.stopsAt().act('next').act('next').where).toBe('twice:20 loop:45 main');
    expect(lab.act('next').where).toBe('loop:46 main');
    expect(lab.stopsAt(25).act('go').stopsAt().act('out').where).toBe('loop:52 main');
  });

  it('into a line that calls nothing of the user\'s, or over delay(), goes to the next line; interrupts on the way do not catch it', () => {
    const lab = new Debugged([48]).run(1);
    const [time, ticks] = [lab.time, lab.value('ticks')];
    lab.act('next');
    expect(lab.where).toBe('loop:49 main');
    near(lab.time - time, 0.02, 0.01);
    // The interrupt came every 2 ms meanwhile.
    expect(lab.value('ticks') - ticks).toBe(10);
    lab.stopsAt(48).act('go').stopsAt();
    expect(lab.act('into').where).toBe('loop:49 main');
    expect(lab.act('into').where).toBe('loop:50 main');
  });

  it('at the end of loop() goes to its beginning again', () => {
    const lab = new Debugged([55]).run(1).stopsAt();
    expect(lab.act('next').act('next').where).toBe('loop:58 main');
    expect(lab.act('next').where).toBe('loop:44 main');
    expect(lab.value('count')).toBe(1);
    expect(lab.act('out').where).toBe('loop:44 main');
    expect(lab.value('count')).toBe(2);
  });
});

describe('an interrupt', () => {
  it('can be stopped in, shows what it interrupted, and is left with a step', () => {
    const lab = new Debugged([32]).run(1);
    expect(lab.told).toEqual(['stop']);
    // 2 ms after the timer was set, the program is in its first delay().
    expect(lab.where).toMatch(/^__vector_11:32 (micros |__empty )?delay loop:48 main$/);
    expect(lab.value('ticks')).toBe(0);
    near(lab.time, 0.002, 0.05);
    expect(lab.act('next').where).toMatch(/^__vector_11:33 .*loop:48 main$/);
    expect(lab.value('ticks')).toBe(1);
    // After its last line comes the line of loop() that was waiting.
    lab.stopsAt();
    expect(lab.act('next').where).toBe('loop:49 main');
    lab.stopsAt(32).act('go').stopsAt();
    expect(lab.act('out').where).toMatch(/^loop:\d+ main$/);
  });
});

describe('a pause', () => {
  it('inside delay() shows the line that waits, and a step from there goes on to the next line', () => {
    // The simulator works in pieces of 16 ms: after 17 ms the program is 16 ms old, in its first delay(20).
    const lab = new Debugged().run(0.017).act('pause');
    expect(lab.told).toEqual(['pause']);
    expect(lab.where).toMatch(/^(micros |__empty )?delay loop:48 main$/);
    expect(lab.time).toBeGreaterThan(0.01);
    expect(lab.time).toBeLessThan(0.02);
    expect(lab.frame.running).toBe(false);
    expect(lab.act('next').where).toBe('loop:49 main');
    near(lab.time, 0.02, 0.01);
  });

  it('in a loop that never ends stops at its line', () => {
    // The third turn of loop() ends in `while (count == 3) {}`.
    const lab = new Debugged().run(1).act('pause');
    expect(lab.where).toMatch(/^(__vector_11:32 )?loop:56 main$/);
    expect(lab.value('count')).toBe(3);
    const time = lab.time;
    expect(lab.wait(2).told).toEqual(['pause']);
    expect(lab.act('next').where).toMatch(/loop:56 main$/);
    expect(lab.time - time).toBeLessThan(0.003);
  });

  it('finds the program when the circuit stands, and moves the circuit less than 2 ms for it', () => {
    const lab = new Debugged().run(0.017);
    lab.tell({ type: 'pause' });
    const time = lab.time;
    lab.act('pause', 0);
    expect(lab.told).toEqual(['pause']);
    expect(lab.where).toMatch(/delay loop:48 main$/);
    expect(lab.time - time).toBeLessThan(0.002);
  });

  it('says that there is nothing to pause when the board has no power', () => {
    const lab = new Debugged([], led(220, uno({ usb: false }))).run(0.1).act('pause', 0.3);
    expect(lab.told).toEqual([]);
    expect(lab.wait(0.3).told).toEqual(['on']);
    // The stops come back to life with the power.
    lab.stopsAt(47).load(led()).run(0.2);
    expect(lab.told).toEqual(['on', 'stop']);
  });
});

describe('what the stop hands over', () => {
  it('has the registers, the stack and the memory of that moment', () => {
    // Line 19 is `return result;` in twice(1).
    const lab = new Debugged([19]).run(1);
    const { frames, memory } = lab.at;
    expect(lab.where).toBe('twice:19 loop:45 main');
    const [inner, caller] = [frames[0]!, frames[1]!];
    // The registers are the first 32 bytes of the memory, and the innermost function has them all.
    expect(inner.registers).toEqual([...memory.subarray(0, 32)]);
    const sp = memory[0x5d]! | (memory[0x5e]! << 8);
    const y = inner.registers[28]! | (inner.registers[29]! << 8);
    // Its own variables lie on the stack, above the stack pointer: result (2 bytes), then value.
    expect(y).toBe(sp);
    expect([...memory.subarray(y + 1, y + 5)]).toEqual([2, 0, 1, 0]);
    expect(lab.value('result')).toBe(2);
    // Below its base lie r29 and r28 of loop(), and the place in loop() it goes back to, the high byte first.
    expect(inner.base).toBe(sp + 4 + 2 + 2);
    expect((memory[inner.base - 1]! << 8) | memory[inner.base]!).toBe(caller.pc / 2);
    expect(whereOf(caller.pc - 1)).toBe('loop:45');
    // loop() has its own r28 and r29 again; what a call may change is not known for it.
    expect(caller.registers[28]! | (caller.registers[29]! << 8)).toBe(memory[inner.base - 2]! | (memory[inner.base - 3]! << 8));
    expect(caller.registers[24]).toBe(-1);
    expect(caller.base).toBeGreaterThan(inner.base);
    expect(frames.at(-1)!.base).toBeLessThanOrEqual(0x8ff);

    // What stands outside every function, as the program has it by now.
    expect(lab.value('count')).toBe(1);
    expect(lab.value('big')).toBe(-70000);
    expect(new DataView(Uint8Array.from(lab.bytes('ratio')).buffer).getFloat32(0, true)).toBe(1.5);
    expect(String.fromCharCode(...lab.bytes('letter'))).toBe('a');
    expect(lab.bytes('levels')).toEqual([1, 2, 3]);
    expect(lab.bytes('where')).toEqual([3, 0, 0xfc, 0xff]);
    // A String: where its letters lie, the room it has, and its length.
    const [low, high, , , length] = lab.bytes('name');
    expect(length).toBe(3);
    expect(String.fromCharCode(...memory.subarray(low! | (high! << 8), (low! | (high! << 8)) + 3))).toBe('Anu');
  });

  it('is a copy: the program going on does not change what was handed over', () => {
    const lab = new Debugged([44]).run(1);
    const first = lab.at;
    const count = info.globals.find((g) => g.name === 'count')!.places[0]!.place as { address: number };
    lab.act('go');
    expect(lab.at).not.toBe(first);
    expect([first.memory[count.address], lab.at.memory[count.address]]).toEqual([0, 1]);
  });
});

describe('the circuit and a stopped program', () => {
  it('a change of the circuit shows, and the program stays where it stopped', () => {
    const lab = new Debugged([47]).run(1);
    const [time, amps] = [lab.time, lab.amps('D')];
    lab.load(led(1000));
    expect(lab.told).toEqual(['stop']);
    expect(lab.time).toBe(time);
    expect(lab.amps('D')).toBeGreaterThan(0.001);
    expect(lab.amps('D')).toBeLessThan(amps / 2);
    lab.act('go');
    expect(lab.told).toEqual(['stop', 'on', 'stop']);
    expect(lab.value('count')).toBe(2);
  });

  it('a board that is taken out lets go, and put back it starts its program again', () => {
    const lab = new Debugged([47]).run(1);
    lab.load([['G', 'ground', '0']]);
    expect(lab.told).toEqual(['stop', 'on']);
    lab.load(led()).run(1);
    expect(lab.told).toEqual(['stop', 'on', 'stop']);
    expect(lab.value('count')).toBe(1);
  });

  it('a reset starts the program from its beginning, and its stops still hold', () => {
    const lab = new Debugged([47]).run(1).act('go');
    expect(lab.value('count')).toBe(2);
    lab.tell({ type: 'reset' });
    expect(lab.told).toEqual(['stop', 'on', 'stop', 'on']);
    expect(lab.time).toBe(0);
    expect(lab.glow('D')).toBe(0);
    lab.run(1);
    expect(lab.where).toBe('loop:47 main');
    expect(lab.value('count')).toBe(1);
    // A step that was on its way is forgotten by a reset.
    lab.act('next', 0).tell({ type: 'reset' });
    lab.stopsAt().run(1);
    expect(lab.told.slice(4)).toEqual(['stop', 'on']);
  });

  it('a new program lets go of the old one; one that was not built for debugging is not stopped', () => {
    const lab = new Debugged([47]).run(1);
    lab.tell({ type: 'program', part: 'U', hex, debug: info });
    expect(lab.told).toEqual(['stop', 'on']);
    lab.run(1);
    expect(lab.told).toEqual(['stop', 'on', 'stop']);
    expect(lab.value('count')).toBe(1);
    lab.tell({ type: 'program', part: 'U', hex });
    lab.run(1).act('pause').act('next');
    expect(lab.told).toEqual(['stop', 'on', 'stop', 'on']);
    expect(lab.frame.running).toBe(true);
  });

  it('refuses what is not the data of a build, and keeps the program it had', () => {
    const lab = new Debugged([47]);
    const bad: unknown[] = [null, {}, { ...info, lines: 'all' }, { ...info, lines: [{ file: 0, line: 1, address: 1e99, start: true }] }, { ...info, functions: [null] }, { ...info, unwind: [{ from: 0, to: 9, register: 32, offset: 2, saved: [[1]] }] }, { ...info, unwind: Array.from({ length: 50_001 }, () => info.unwind[0]) }];
    for (const debug of bad) lab.tell({ type: 'program', part: 'U', hex, debug: debug as DebugInfo });
    const failed = lab.heard.filter((m) => m.type === 'program-failed');
    // Null is no debug data at all: the program is taken, without a debugger.
    expect(failed.length).toBe(bad.length - 1);
    expect(failed[0]!.text).toBe("The program can't be started: what was built for debugging cannot be read");
    expect(lab.heard.some((m) => m.type === 'failed')).toBe(false);
    lab.tell({ type: 'program', part: 'U', hex, debug: info });
    expect(lab.run(1).where).toBe('loop:47 main');
  });
});

describe('a program that is not stopped', () => {
  /** When pin 13 changed, in a bench of its own with this watcher. */
  const edges = (watch?: Debugger): number[] => {
    const list = netlist(led());
    const bench = new Bench(list, new Set(), null, new Map([['U', programOf(hex)]]), new Map(watch ? [['U', watch.watch]] : []));
    const found: number[] = [];
    let was = false;
    for (let i = 0; i < 3000; i++) {
      bench.advance(20e-6, Infinity);
      const is = bench.volts(list.names.get('p')!) > 2.5;
      if (is !== was) found.push(bench.time);
      was = is;
    }
    return found;
  };

  it('runs exactly as without a debugger, and the engine is given nothing to look for', () => {
    const [plain, watched] = [edges(), new Debugger(info)];
    expect(plain.length).toBe(5);
    expect(watched.watch.marks).toBeNull();
    expect(edges(watched)).toEqual(plain);
    // With a stop, only the stops are looked for; and one that is cleared leaves nothing again.
    watched.setStops([{ file: 0, line: 47 }]);
    expect(watched.watch.marks!.reduce((sum, mark) => sum + (mark ? 1 : 0), 0)).toBe(1);
    watched.setStops([]);
    expect(watched.watch.marks).toBeNull();
  });
});
