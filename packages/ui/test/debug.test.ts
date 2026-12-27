// The debugger without a browser: what the window makes of a program that stopped (the line, the functions that run,
// the values of the variables), the words of its panel, a build for debugging, and what goes to the simulator.
// The real stops come from the simulator running debug.hex, which was built from debug.ino (packages/sim/test/programs).
import { readFileSync } from 'node:fs';
import type { BuildResult, DebugInfo, DebugPlace, DebugStop, DebugType, FromSim, SimLink, ToSim } from '@anu/contract';
import { defOf } from '@anu/parts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Lab, type Row } from '../../sim/test/helpers.ts';
import { Live } from '../src/app/live.ts';
import { browserCode } from '../src/browser-code.ts';
import { Builder } from '../src/code/builder.ts';
import { debugWords } from '../src/code/debug-panel.ts';
import { changed, NOT_SET, runningAt, stopFor, stopLines, valuesOf, variablesAt, type Running, type Shown } from '../src/logic/debug.ts';
import { add, newEditor } from './helpers.ts';

const stored = (name: string): string => readFileSync(new URL(`../../sim/test/programs/${name}`, import.meta.url), 'utf8');
const [hex, real] = [stored('debug.hex'), JSON.parse(stored('debug.json')) as DebugInfo];

// What the simulator says about a real program

const uno: Row = [
  'U',
  'arduino-uno',
  defOf('arduino-uno')!
    .pins.map((p) => ({ d13: 'p', gnd1: '0' })[p.id] ?? '-')
    .join(' '),
];
type Stopped = Extract<FromSim, { type: 'stopped' }>;

/** The program of debug.ino on an Uno, stopped at a line. */
class Program extends Lab {
  constructor(line: number) {
    super([uno, ['G', 'ground', '0'], ['R', 'resistor', 'p a', { ohms: 220 }], ['D', 'led', 'a 0']]);
    this.tell({ type: 'stops', part: 'U', lines: [{ file: 0, line }] });
    this.tell({ type: 'program', part: 'U', hex, debug: real });
    this.run(1);
  }
  act(act: Extract<ToSim, { type: 'debug' }>['act']): this {
    this.tell({ type: 'debug', part: 'U', act });
    vi.advanceTimersByTime(200);
    return this;
  }
  get stop(): DebugStop {
    return this.heard.findLast((m): m is Stopped => m.type === 'stopped')!.at!;
  }
}

/** Each variable as `name type = value`. */
const lines = (list: readonly Shown[]): string[] => list.map((v) => `${v.name} ${v.type} = ${v.value}`);
/** The functions that run, the innermost first: `sum:23 loop:51 main`. */
const where = (running: readonly Running[]): string => running.map((r) => (r.file ? `${r.name}:${r.line}` : r.name)).join(' ');

describe('a real program that stopped', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it('is at its line, with every variable as the code would print it', () => {
    const { stop } = new Program(47);
    const running = runningAt(real, stop, [{ file: 0, line: 47 }]);
    expect(where(running)).toBe('loop:47 main');
    expect(running[0]).toMatchObject({ file: 'sketch.ino', interrupt: false });
    const { own, outside } = variablesAt(real, stop, running[0]!);
    expect(lines(own)).toEqual(['doubled int = 2']);
    expect(lines(outside)).toEqual([
      'count int = 1',
      'big long = -70000',
      'ratio float = 1.5',
      'on bool = false',
      "letter char = 'a'",
      'levels byte[3] = [1, 2, 3]',
      'where Point = {x: 3, y: -4}',
      'name String = "Anu"',
      'ticks unsigned int = 0',
    ]);
    // What is inside the others, each with a key of its own.
    const [levels, point] = [outside[5]!, outside[6]!];
    expect(levels.parts.map((p) => `${p.key} ${p.type} = ${p.value}`)).toEqual(['/levels[0] byte = 1', '/levels[1] byte = 2', '/levels[2] byte = 3']);
    expect(point.parts.map((p) => `${p.key} ${p.type} = ${p.value}`)).toEqual(['/where.x int = 3', '/where.y int = -4']);
    expect(own[0]!.key).toBe('loop/doubled');
  });

  it('shows the function it went into, the one that called it with its own variables, and what one round changed', () => {
    const program = new Program(51);
    const first = variablesAt(real, program.stop, runningAt(real, program.stop)[0]!);
    const inside = program.act('into').stop;
    const running = runningAt(real, inside);
    expect(where(running)).toBe('sum:23 loop:51 main');
    expect(lines(variablesAt(real, inside, running[0]!).own)).toContain('upTo int = 3');
    // `i` belongs to the `for`, which has not begun.
    expect(variablesAt(real, inside, running[0]!).own.map((v) => v.name)).toEqual(['upTo', 'total']);
    expect(lines(variablesAt(real, inside, running[1]!).own)).toEqual(['doubled int = 2']);

    program.act('go');
    const second = variablesAt(real, program.stop, runningAt(real, program.stop)[0]!);
    const before = valuesOf([...first.own, ...first.outside]);
    const now = [...second.own, ...second.outside];
    expect(lines(now)).toEqual(expect.arrayContaining(['count int = 2', 'doubled int = 4', 'big long = -69992', 'ratio float = 3.0', "letter char = 'b'", 'levels byte[3] = [1, 1, 3]', 'where Point = {x: 1, y: -4}']));
    expect(now.filter((v) => changed(v, before)).map((v) => v.name)).toEqual(['doubled', 'count', 'big', 'ratio', 'letter', 'levels', 'where', 'ticks']);
    const point = now.find((v) => v.name === 'where')!;
    expect(point.parts.filter((p) => changed(p, before)).map((p) => p.name)).toEqual(['x']);
  });

  it('says that a variable is not set before its line has run, where its memory holds anything', () => {
    const program = new Program(45);
    const own = (frame = 0): string[] => lines(variablesAt(real, program.stop, runningAt(real, program.stop)[frame]!).own);
    // `int doubled = twice(count);` has not run: not at its line, and not while the function it calls runs.
    expect(own()).toEqual(['doubled int = not set yet']);
    const before = valuesOf(variablesAt(real, program.stop, runningAt(real, program.stop)[0]!).own);
    program.act('into');
    // What a function takes has its value from the first line on; what it keeps for itself has not.
    expect(own()).toEqual(['value int = 1', 'result int = not set yet']);
    expect(own(1)).toEqual(['doubled int = not set yet']);
    program.act('out');
    expect(own()).toEqual(['doubled int = 2']);
    expect(changed(variablesAt(real, program.stop, runningAt(real, program.stop)[0]!).own[0]!, before)).toBe(true);

    // The `i` of a `for`: not set at the line the first time, set when the program comes back to that line.
    const loop = new Program(24);
    const inside = (): string[] => lines(variablesAt(real, loop.stop, runningAt(real, loop.stop)[0]!).own);
    expect(inside()).toEqual(['upTo int = 3', 'total int = 0', 'i int = not set yet']);
    expect(loop.act('next').act('next')).toBe(loop);
    expect(where(runningAt(real, loop.stop))).toBe('sum:24 loop:51 main');
    expect(inside()).toEqual(['upTo int = 3', 'total int = 1', 'i int = 1']);
  });

  it('inside an interrupt routine says which line was interrupted', () => {
    const { stop } = new Program(32);
    const running = runningAt(real, stop, [{ file: 0, line: 32 }]);
    expect(running[0]).toMatchObject({ name: '__vector_11', file: 'sketch.ino', line: 32, interrupt: true });
    // The line that was interrupted is looked up where it stood, not one instruction before.
    expect(running[1]!.address).toBe(running[1]!.frame.pc);
    expect(running.at(-1)!.name).toBe('main');
    const [, head, more] = debugWords({ stop, running, circuitPaused: false, stops: [] });
    expect(head).toBe('Stopped at line 32');
    expect(more).toMatch(/^of sketch\.ino, in an interrupt routine\./);
  });
});

// Values, from bytes made by hand

const TYPES: Record<string, DebugType> = {
  int: { name: 'int', size: 2, kind: 'int', signed: true },
  word: { name: 'unsigned int', size: 2, kind: 'int', signed: false },
  long: { name: 'long', size: 4, kind: 'int', signed: true },
  ulong: { name: 'unsigned long', size: 4, kind: 'int', signed: false },
  huge: { name: 'long long', size: 8, kind: 'int', signed: true },
  byte: { name: 'byte', size: 1, kind: 'int', signed: false },
  float: { name: 'float', size: 4, kind: 'float' },
  double: { name: 'double', size: 8, kind: 'float' },
  bool: { name: 'bool', size: 1, kind: 'bool' },
  char: { name: 'char', size: 1, kind: 'char', signed: true },
  ints: { name: 'int[3]', size: 6, kind: 'array', of: 0, count: 3 },
  grid: { name: 'int[2][3]', size: 12, kind: 'array', of: 10, count: 2 },
  text: { name: 'char[6]', size: 6, kind: 'array', of: 9, count: 6 },
  Point: { name: 'Point', size: 4, kind: 'struct', members: [{ name: 'x', type: 0, offset: 0 }, { name: 'y', type: 0, offset: 2 }] },
  String: { name: 'String', size: 6, kind: 'struct', members: [{ name: 'buffer', type: 15, offset: 0 }, { name: 'capacity', type: 1, offset: 2 }, { name: 'len', type: 1, offset: 4 }] },
  letters: { name: 'char*', size: 2, kind: 'pointer', to: 9, reference: false },
  pointer: { name: 'int*', size: 2, kind: 'pointer', to: 0, reference: false },
  reference: { name: 'int&', size: 2, kind: 'pointer', to: 0, reference: true },
  Mode: { name: 'Mode', size: 2, kind: 'enum', signed: true, values: [{ name: 'SLOW', value: 0 }, { name: 'FAST', value: 7 }, { name: 'BACK', value: -1 }] },
  toPoint: { name: 'Point*', size: 2, kind: 'pointer', to: 13, reference: false },
  anything: { name: 'void*', size: 2, kind: 'pointer', to: null, reference: false },
  other: { name: 'void (*)()', size: 2, kind: 'other' },
  Line: { name: 'Line', size: 8, kind: 'struct', members: [{ name: 'from', type: 13, offset: 0 }, { name: 'to', type: 13, offset: 4 }] },
  many: { name: 'byte[100]', size: 100, kind: 'array', of: 5, count: 100 },
  longs: { name: 'long[5]', size: 20, kind: 'array', of: 2, count: 5 },
};
const NAMES = Object.keys(TYPES);
const AT = 0x200;
const WHOLE = { from: 0, to: 0x8000 };

/** A program with one variable outside every function, and the chip's memory with these bytes at these addresses. */
function made(type: number, place: DebugPlace | null, memory: Readonly<Record<number, readonly number[]>> = {}, types: readonly DebugType[] = Object.values(TYPES), registers: readonly number[] = []): Shown {
  const info: DebugInfo = { files: ['sketch.ino'], lines: [], functions: [], globals: [{ name: 'it', type, file: 0, line: 1, places: [{ ...WHOLE, place }] }], types, unwind: [] };
  const bytes = new Uint8Array(0x900);
  for (const [address, values] of Object.entries(memory)) bytes.set(values, Number(address));
  const frame = { pc: 0, base: 0x8ff, registers };
  return variablesAt(info, { why: 'stop', frames: [frame], memory: bytes }, { name: '', file: null, line: 0, interrupt: false, frame, address: 0 }).outside[0]!;
}
/** The value of a variable of a type that has these bytes. `more` is what else the memory holds. */
const value = (type: string, bytes: readonly number[], more: Readonly<Record<number, readonly number[]>> = {}): string | null => made(NAMES.indexOf(type), { at: 'memory', address: AT }, { ...more, [AT]: bytes }).value;
const float = (number: number): number[] => [...new Uint8Array(new Float32Array([number]).buffer)];
const double = (number: number): number[] => [...new Uint8Array(new Float64Array([number]).buffer)];
const letters = (text: string): number[] => [...text].map((c) => c.charCodeAt(0));

describe('a value from its bytes', () => {
  it('is a whole number with its sign, whatever its size', () => {
    expect(value('int', [0xfe, 0xff])).toBe('-2');
    expect(value('int', [0x00, 0x80])).toBe('-32768');
    expect(value('int', [0xff, 0x7f])).toBe('32767');
    expect(value('word', [0xfe, 0xff])).toBe('65534');
    expect(value('long', [0x90, 0xee, 0xfe, 0xff])).toBe('-70000');
    expect(value('ulong', [0xff, 0xff, 0xff, 0xff])).toBe('4294967295');
    // Past what a JavaScript number holds exactly.
    expect(value('huge', [0, 0, 0, 0, 0, 0, 0, 0x80])).toBe('-9223372036854775808');
    expect(value('huge', [0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0x7f])).toBe('9223372036854775807');
    expect(value('byte', [200])).toBe('200');
  });

  it('is a number with a fraction, as short as it was written', () => {
    expect(value('float', float(1.5))).toBe('1.5');
    expect(value('float', float(0.1))).toBe('0.1');
    expect(value('float', float(3))).toBe('3.0');
    expect(value('float', float(-2.5e-7))).toBe('-2.5e-7');
    expect(value('float', float(1e10))).toBe('10000000000.0');
    expect(value('float', float(3.4e38))).toBe('3.4e+38');
    expect(value('float', float(Number.NaN))).toBe('not a number');
    expect(value('float', float(-Infinity))).toBe('-infinity');
    expect(value('double', double(0.1))).toBe('0.1');
    expect(value('double', double(-12345.678901))).toBe('-12345.678901');
  });

  it('is true or false, or a letter', () => {
    expect(value('bool', [0])).toBe('false');
    expect(value('bool', [1])).toBe('true');
    expect(value('bool', [7])).toBe('true (7)');
    expect(value('char', letters('a'))).toBe("'a'");
    expect(value('char', [10])).toBe("10 '\\n'");
    expect(value('char', [0])).toBe("0 '\\0'");
    expect(value('char', [200])).toBe('-56');
  });

  it('is a list for an array, also one of arrays, and a text for letters', () => {
    const ints = made(NAMES.indexOf('ints'), { at: 'memory', address: AT }, { [AT]: [1, 0, 0xff, 0xff, 3, 0] });
    expect(ints.value).toBe('[1, -1, 3]');
    expect(ints.parts.map((p) => [p.name, p.type, p.value])).toEqual([['[0]', 'int', '1'], ['[1]', 'int', '-1'], ['[2]', 'int', '3']]);
    const grid = made(NAMES.indexOf('grid'), { at: 'memory', address: AT }, { [AT]: [1, 0, 2, 0, 3, 0, 4, 0, 5, 0, 6, 0] });
    expect(grid.value).toBe('[[1, 2, 3], [4, 5, 6]]');
    expect(grid.parts[1]!.parts.map((p) => p.key)).toEqual(['/it[1][0]', '/it[1][1]', '/it[1][2]']);
    expect(value('text', letters('hello\0'))).toBe('"hello"');
    expect(value('text', [...letters('hi'), 0, ...letters('xyz')])).toBe('"hi"');
    // A long one is cut in the line, and opens to its first 32 places.
    const many = made(NAMES.indexOf('many'), { at: 'memory', address: AT }, { [AT]: Array.from({ length: 100 }, (_, i) => i) });
    expect(many.value).toBe('[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12…]');
    expect(many.parts).toHaveLength(32);
    expect(value('longs', [0x90, 0xee, 0xfe, 0xff, 0x90, 0xee, 0xfe, 0xff, 0x90, 0xee, 0xfe, 0xff, 0x90, 0xee, 0xfe, 0xff, 0x90, 0xee, 0xfe, 0xff])).toBe('[-70000, -70000, -70000, -70000, -70000]');
  });

  it('is its members for a struct, and the text for a String', () => {
    expect(value('Point', [3, 0, 0xfc, 0xff])).toBe('{x: 3, y: -4}');
    const line = made(NAMES.indexOf('Line'), { at: 'memory', address: AT }, { [AT]: [1, 0, 2, 0, 3, 0, 4, 0] });
    expect(line.value).toBe('{from: {x: 1, y: 2}, to: {x: 3, y: 4}}');
    expect(line.parts[1]!.parts[0]).toMatchObject({ key: '/it.to.x', name: 'x', value: '3' });
    // The letters lie where `buffer` points, and `len` says how many: no zero is needed after them.
    expect(value('String', [0x00, 0x03, 8, 0, 3, 0], { 0x300: letters('Anu and more') })).toBe('"Anu"');
    expect(value('String', [0, 0, 0, 0, 0, 0])).toBe('""');
    expect(value('String', [0x00, 0x03, 200, 0, 200, 0], { 0x300: Array<number>(200).fill(65) })).toBe(`"${'A'.repeat(64)}…"`);
    // A buffer outside the chip's memory: no value, and no error.
    expect(value('String', [0x00, 0x40, 8, 0, 3, 0])).toBeNull();
  });

  it('is the name for an enum, and what a pointer points to', () => {
    expect(value('Mode', [7, 0])).toBe('FAST (7)');
    expect(value('Mode', [0xff, 0xff])).toBe('BACK (-1)');
    expect(value('Mode', [9, 0])).toBe('9');
    expect(value('pointer', [0, 0])).toBe('nothing (null)');
    expect(value('pointer', [0x06, 0x01], { 0x106: [5, 0] })).toBe('points to 0x0106, which holds 5');
    expect(value('pointer', [0x00, 0x20])).toBe('points to 0x2000');
    expect(value('letters', [0x00, 0x03], { 0x300: letters('hello\0') })).toBe('"hello"');
    expect(value('letters', [0x00, 0x20])).toBe('points to 0x2000');
    expect(value('toPoint', [0x06, 0x01], { 0x106: [1, 0, 2, 0] })).toBe('points to 0x0106');
    expect(value('anything', [0x06, 0x01])).toBe('points to 0x0106');
    // A reference is the variable itself.
    expect(value('reference', [0x06, 0x01], { 0x106: [0xfe, 0xff] })).toBe('-2');
    expect(value('reference', [0x00, 0x20])).toBeNull();
    expect(value('other', [1, 2])).toBeNull();
  });

  it('is read from wherever the program keeps it', () => {
    const int = NAMES.indexOf('int');
    const registers = Array.from({ length: 32 }, (_, i) => (i === 24 ? 0xfe : i === 25 ? 0xff : i === 28 ? 0xf0 : i === 29 ? 0x08 : -1));
    expect(made(int, { at: 'constant', bytes: [13, 0] }).value).toBe('13');
    expect(made(int, { at: 'registers', registers: [24, 25] }, {}, undefined, registers).value).toBe('-2');
    expect(made(int, { at: 'pointer', register: 28, offset: 1 }, { 0x8f1: [42, 0] }, undefined, registers).value).toBe('42');
    // No place, a register that is not known, too few bytes: no value.
    expect(made(int, null).value).toBeNull();
    expect(made(int, { at: 'registers', registers: [24, 26] }, {}, undefined, registers).value).toBeNull();
    expect(made(int, { at: 'registers', registers: [24] }, {}, undefined, registers).value).toBeNull();
    expect(made(int, { at: 'pointer', register: 26, offset: 1 }, {}, undefined, registers).value).toBeNull();
    expect(made(int, { at: 'pointer', register: 31, offset: 0 }, {}, undefined, registers).value).toBeNull();
    expect(made(int, { at: 'constant', bytes: [13] }).value).toBeNull();
  });

  it('is never read from outside the memory, and never without end, whatever the build claims', () => {
    const int = NAMES.indexOf('int');
    for (const address of [-1, 0x8ff, 0x900, 1e12, 0.5, Number.NaN]) expect(made(int, { at: 'memory', address }).value).toBeNull();
    expect(made(99, { at: 'memory', address: AT })).toMatchObject({ type: '', value: null });
    expect(made(-1, { at: 'memory', address: AT }).value).toBeNull();
    // A struct that holds itself, an array of a type that is not there, sizes and counts that are not numbers of things.
    const self: DebugType = { name: 'Self', size: 2, kind: 'struct', members: [{ name: 'me', type: 0, offset: 0 }] };
    const deep = made(0, { at: 'memory', address: AT }, {}, [self]);
    expect(deep.value).toMatch(/^\{me: \{me: /);
    let depth = 0;
    for (let at: Shown | undefined = deep; at; at = at.parts[0]) depth++;
    expect(depth).toBeLessThan(8);
    expect(made(0, { at: 'memory', address: AT }, {}, [{ name: 'x[]', size: 4, kind: 'array', of: 7, count: 2 }]).value).toBeNull();
    expect(made(0, { at: 'memory', address: AT }, {}, [{ name: 'x[]', size: 4, kind: 'array', of: 1, count: -3 }, TYPES.int!]).value).toBeNull();
    const wide = made(0, { at: 'memory', address: AT }, {}, [{ name: 'x[]', size: 4, kind: 'array', of: 1, count: 1e9 }, TYPES.int!]);
    expect(wide.parts).toHaveLength(32);
    expect(wide.parts.map((p) => p.value)).toEqual(['0', '0', ...Array<null>(30).fill(null)]);
    expect(made(0, { at: 'memory', address: AT }, {}, [{ name: 'S', size: 2, kind: 'struct', members: [{ name: 'far', type: 1, offset: 1e6 }] }, TYPES.int!]).value).toBe('{far: ?}');
    expect(made(0, { at: 'memory', address: AT }, {}, [{ name: 'int', size: -2, kind: 'int', signed: true }]).value).toBeNull();
    expect(made(0, { at: 'memory', address: AT }, {}, [{ name: 'float', size: 3, kind: 'float' }]).value).toBeNull();
    // Letters that cannot be shown are question marks: nothing of the chip's memory can change the page.
    expect(value('text', [60, 1, 200, 62, 0, 0])).toBe('"<??>"');
  });

  it('is not shown before the line of its variable has run, for one the function keeps for itself', () => {
    // A function from 100 to 200, written on line 10. Line 13 (`int c;`) has no code.
    const pointer = (offset: number): DebugPlace => ({ at: 'pointer', register: 28, offset });
    const variable = (name: string, line: number, place: DebugPlace, more: { parameter?: true } = {}) => ({ name, type: 0, file: 0, line, ...more, places: [{ from: 100, to: 200, place }] });
    const variables = [variable('taken', 10, pointer(1), { parameter: true }), variable('first', 11, pointer(3)), variable('bare', 13, pointer(5)), variable('kept', 12, { at: 'memory', address: 0x300 }), variable('last', 14, pointer(7))];
    const rows = [[100, 10, false], [110, 11, true], [110, 10, true], [120, 12, true], [130, 14, true]] as const;
    const info: DebugInfo = {
      files: ['sketch.ino'],
      lines: rows.map(([address, line, start]) => ({ address, file: 0, line, start })),
      functions: [{ name: 'f', from: 100, to: 200, file: 0, line: 10, interrupt: false, variables }],
      globals: [],
      types: [TYPES.int!],
      unwind: [],
    };
    const memory = new Uint8Array(0x900);
    memory.set([1, 0, 2, 0, 3, 0, 4, 0], 0x8f1);
    memory.set([5, 0], 0x300);
    const frame = { pc: 0, base: 0x8ff, registers: Array.from({ length: 32 }, (_, i) => (i === 28 ? 0xf0 : i === 29 ? 0x08 : -1)) };
    const at = (address: number): string => variablesAt(info, { why: 'stop', frames: [frame], memory }, { name: 'f', file: 'sketch.ino', line: 0, interrupt: false, frame, address }).own.map((v) => `${v.name}=${v.value}`).join(' ');
    // What it takes is set from the start. `static` keeps its value from call to call. A line without code tells nothing.
    expect(at(110)).toBe(`taken=1 first=${NOT_SET} bare=3 kept=5 last=${NOT_SET}`);
    expect(at(119)).toBe(`taken=1 first=${NOT_SET} bare=3 kept=5 last=${NOT_SET}`);
    expect(at(120)).toBe(`taken=1 first=2 bare=3 kept=5 last=${NOT_SET}`);
    // No line comes after the last one: its variable is never said to be set, which is the careful side.
    expect(at(199)).toBe(`taken=1 first=2 bare=3 kept=5 last=${NOT_SET}`);
    expect(variablesAt(info, { why: 'stop', frames: [frame], memory }, { name: 'f', file: 'sketch.ino', line: 0, interrupt: false, frame, address: 110 }).own[1]).toEqual({ key: 'f/first', name: 'first', type: 'int', value: NOT_SET, parts: [] });
  });

  it('counts as changed when it is another value than at the last stop, and not when it is new', () => {
    const [was, is] = [made(NAMES.indexOf('Point'), { at: 'memory', address: AT }, { [AT]: [3, 0, 4, 0] }), made(NAMES.indexOf('Point'), { at: 'memory', address: AT }, { [AT]: [3, 0, 5, 0] })];
    const before = valuesOf([was]);
    expect([...before]).toEqual([['/it', '{x: 3, y: 4}'], ['/it.x', '3'], ['/it.y', '4']]);
    expect([changed(is, before), changed(is.parts[0]!, before), changed(is.parts[1]!, before)]).toEqual([true, false, true]);
    expect(changed(was, before)).toBe(false);
    expect(changed(is, null)).toBe(false);
    expect(changed({ ...is, key: 'loop/it' }, before)).toBe(false);
    // From no value to one is a change too.
    expect(changed(is, new Map([['/it', null]]))).toBe(true);
  });
});

describe('the line a program stands at', () => {
  it('is the line whose code holds the address; where two lines begin together, the one that was marked', () => {
    const at = (address: number, stops: number[] = []): string => where(runningAt(real, { why: 'stop', frames: [{ pc: address, base: 0, registers: [] }], memory: new Uint8Array(0) }, stops.map((line) => ({ file: 0, line }))));
    // loop() begins at 538; its first line (44) and the line with its name (43) both start at 548.
    expect(at(548)).toBe('loop:44');
    expect(at(548, [43])).toBe('loop:43');
    expect(at(548, [44, 47])).toBe('loop:44');
    expect(at(594)).toBe('loop:47');
    // Code of the board itself, and an address with no code at all.
    expect(at(1360)).toBe('delay');
    expect(at(60000)).toBe('');
    expect(runningAt(real, { why: 'pause', frames: [], memory: new Uint8Array(0) })).toEqual([]);
  });

  it('a stop goes to the next line that has code, in its own file only', () => {
    expect(stopLines(real, 'sketch.ino').slice(0, 6)).toEqual([17, 18, 19, 20, 22, 23]);
    expect(stopFor(real, 'sketch.ino', 47)).toBe(47);
    expect(stopFor(real, 'sketch.ino', 29)).toBe(31);
    expect(stopFor(real, 'sketch.ino', 1)).toBe(17);
    expect(stopFor(real, 'sketch.ino', 57)).toBe(58);
    expect(stopFor(real, 'sketch.ino', 59)).toBeNull();
    expect(stopFor(real, 'other.ino', 3)).toBeNull();
    expect(stopLines(real, 'other.ino')).toEqual([]);
  });
});

describe('the words of the panel', () => {
  const frame = { pc: 0, base: 0, registers: [] };
  const run = (name: string, file: string | null, line: number, interrupt = false): Running => ({ name, file, line, interrupt, frame, address: 0 });
  const stop = (why: DebugStop['why']): DebugStop => ({ why, frames: [], memory: new Uint8Array(0) });
  const words = (at: DebugStop | null, running: Running[] = [], more: { circuitPaused?: boolean; stops?: { file: string; line: number }[] } = {}): string => debugWords({ stop: at, running, circuitPaused: false, stops: [], ...more }).join(' | ');

  it('say where it stopped, why, and how it came there', () => {
    expect(words(stop('stop'), [run('loop', 'sketch.ino', 47), run('main', null, 0)])).toBe('stop | Stopped at line 47 | of sketch.ino, in loop().');
    expect(words(stop('step'), [run('sum', 'maths.cpp', 5), run('loop', 'sketch.ino', 51), run('main', null, 0)])).toBe('stop | Stopped at line 5 | of maths.cpp, in sum(). Called from line 51 of sketch.ino.');
    expect(words(stop('pause'), [run('micros', null, 0), run('delay', null, 0), run('loop', 'sketch.ino', 48)])).toBe('stop | Paused at line 48 | of sketch.ino, in loop(). The program is inside delay() there.');
    expect(words(stop('stop'), [run('__vector_11', 'sketch.ino', 32, true), run('loop', 'sketch.ino', 51)])).toBe('stop | Stopped at line 32 | of sketch.ino, in an interrupt routine. It interrupted line 51 of sketch.ino.');
    expect(words(stop('pause'), [run('', null, 0)])).toBe('stop | Paused in the board’s own code | Next line goes on to the next line of your code.');
    expect(words(stop('pause'))).toContain('Paused in the board’s own code');
  });

  it('say what to do while it runs', () => {
    expect(words(null)).toBe('run | Running | Mark a line to stop at: click beside its number, or press F9 on it.');
    expect(words(null, [], { stops: [{ file: 'sketch.ino', line: 3 }] })).toBe('run | Running | It stops when it comes to a line you marked.');
    expect(words(null, [], { circuitPaused: true })).toMatch(/^stop \| The circuit is paused \| Run on the Circuit screen starts it again\./);
  });
});

describe('a build for debugging', () => {
  const debug: DebugInfo = { files: ['sketch.ino'], lines: [], functions: [], globals: [], types: [], unwind: [] };
  const plain: BuildResult = { ok: true, program: 'plain', hex: ':00', issues: [], flash: { used: 1, of: 2 }, memory: { used: 1, of: 2 } };
  const forDebug: BuildResult = { ...plain, program: 'debug', debug };
  let calls: string[];
  let builder: Builder;

  beforeEach(() => {
    calls = [];
    const code = {
      ...browserCode(),
      build: async (_sketch: Readonly<Record<string, string>>, _board: string, options?: { readonly debug?: boolean }) => {
        calls.push(options?.debug ? 'build for debug' : `build${options ? ' with options' : ''}`);
        return options?.debug ? forDebug : plain;
      },
      upload: async (program: string) => (calls.push(`upload ${program}`), { ok: true as const }),
    };
    builder = new Builder(code, () => ({ sketch: { 'sketch.ino': 'a' }, board: 'arduino:avr:uno' }));
  });

  it('is asked for only by Debug, hands over what the debugger needs, and keeps the rest', async () => {
    expect(await builder.build()).toBe(plain);
    expect(builder.forDebug).toBe(false);
    const result = await builder.build(true);
    expect(result.ok && result.debug).toBe(debug);
    expect(calls).toEqual(['build', 'build for debug']);
    expect(builder.forDebug).toBe(true);
    expect(builder.result).toEqual(plain.ok && { ...plain, program: 'debug' });
    expect(builder.result).not.toHaveProperty('debug');
  });

  it('is never what Upload sends: the code is built again for the real board', async () => {
    await builder.build(true);
    expect(builder.fresh).toBe(true);
    expect(await builder.upload('COM3')).toBe(true);
    expect(calls).toEqual(['build for debug', 'build', 'upload plain']);
    expect(builder.forDebug).toBe(false);
  });

  it('waits for a build of the other kind, and shares one of its own kind', async () => {
    const [first, second, third] = [builder.build(), builder.build(true), builder.build()];
    expect(third).toBe(first);
    expect(await first).toBe(plain);
    expect(await second).toBe(forDebug);
    expect(calls).toEqual(['build', 'build for debug']);
  });

  it('the stand-in tools of the browser build for debugging only a sketch they know', async () => {
    const [KNOWN, OTHER] = ['void setup() {}\nvoid loop() {}\n', 'void setup() {}\nvoid loop() { delay(1); }\n'];
    const known = browserCode((sketch, _board, wanted) => (sketch['sketch.ino'] === KNOWN ? (wanted ? { hex: ':01', debug } : ':02') : null));
    expect(await known.build({ 'sketch.ino': KNOWN }, 'arduino:avr:uno', { debug: true })).toMatchObject({ ok: true, hex: ':01', debug });
    const usual = await known.build({ 'sketch.ino': KNOWN }, 'arduino:avr:uno');
    expect(usual).toMatchObject({ ok: true, hex: ':02' });
    expect(usual).not.toHaveProperty('debug');
    const other = await known.build({ 'sketch.ino': OTHER }, 'arduino:avr:uno', { debug: true });
    expect(other.ok).toBe(true);
    expect(other).not.toHaveProperty('debug');
  });
});

describe('what goes to the simulator', () => {
  class Link implements SimLink {
    sent: ToSim[] = [];
    on!: Parameters<SimLink['listen']>[0];
    send(message: ToSim): void {
      this.sent.push(message);
    }
    listen(on: Parameters<SimLink['listen']>[0]): void {
      this.on = on;
    }
    take(): ToSim[] {
      return this.sent.splice(0);
    }
  }
  const info: DebugInfo = { files: ['sketch.ino'], lines: [], functions: [], globals: [], types: [], unwind: [] };
  const at: DebugStop = { why: 'stop', frames: [], memory: new Uint8Array(4) };
  let link: Link;
  let live: Live;
  let board: string;
  let events: string[];

  beforeEach(() => {
    vi.stubGlobal('requestAnimationFrame', () => 0);
    const editor = newEditor();
    board = add(editor, 'arduino-uno', 0, 0);
    link = new Link();
    live = new Live(link, editor);
    link.on.up();
    events = [];
    live.debugChanged.on(() => events.push(live.halted ? 'stopped' : 'goes'));
    live.notPaused.on(() => events.push('not paused'));
  });
  afterEach(() => void vi.unstubAllGlobals());

  it('gets the stops before the program, again with every power on, and at once when they change', () => {
    live.setStops(board, [{ file: 0, line: 47 }]);
    live.setProgram(board, ':00', 'Blink', info);
    expect(link.sent).toEqual([]);
    expect(live.debugOn(board)).toBe(info);
    live.setPower(true);
    const sent = link.take();
    expect(sent.map((m) => m.type)).toEqual(['load', 'scope', 'stops', 'program', 'speed', 'reset', 'run']);
    expect(sent[2]).toEqual({ type: 'stops', part: board, lines: [{ file: 0, line: 47 }] });
    expect(sent[3]).toEqual({ type: 'program', part: board, hex: ':00', debug: info });
    live.setStops(board, []);
    expect(link.take()).toEqual([{ type: 'stops', part: board, lines: [] }]);
    // A program that was not built for debugging goes without the data, and is never stepped.
    live.setProgram(board, ':01', 'Blink');
    expect(link.take()).toEqual([{ type: 'program', part: board, hex: ':01' }]);
    expect(live.debugOn(board)).toBeUndefined();
    live.debug(board, 'next');
    expect(link.sent).toEqual([]);
  });

  it('a stop pauses the circuit with the program, and a step or Run lets both go', () => {
    live.setProgram(board, ':00', 'Blink', info);
    live.setPower(true);
    link.take();
    link.on.message({ type: 'stopped', part: board, at });
    expect(live.halted).toEqual({ part: board, at });
    expect(live.paused).toBe(true);
    live.debug(board, 'next');
    expect(link.take()).toEqual([{ type: 'debug', part: board, act: 'next' }]);
    expect([live.halted, live.paused]).toEqual([null, false]);
    link.on.message({ type: 'stopped', part: board, at });
    // Run on the Circuit screen: the simulator goes on with the program.
    live.setPaused(false);
    expect(link.take()).toEqual([{ type: 'run' }]);
    expect([live.halted, live.paused]).toEqual([null, false]);
    link.on.message({ type: 'stopped', part: board, at });
    live.setPower(false);
    expect(live.halted).toBeNull();
    expect(events).toEqual(['stopped', 'goes', 'stopped', 'goes', 'stopped', 'goes']);
    // A stop that comes after the power went off, or for a board without such a program, is nobody's.
    link.on.message({ type: 'stopped', part: board, at });
    live.setPower(true);
    link.on.message({ type: 'stopped', part: 'another', at });
    expect(live.halted).toBeNull();
  });

  it('a pause that finds no running program is said, a pause that stops it is not', () => {
    live.setProgram(board, ':00', 'Blink', info);
    live.setPower(true);
    live.debug(board, 'pause');
    expect(link.sent.at(-1)).toEqual({ type: 'debug', part: board, act: 'pause' });
    link.on.message({ type: 'stopped', part: board, at: null });
    expect(events).toEqual(['not paused', 'goes']);
    events.length = 0;
    live.debug(board, 'pause');
    link.on.message({ type: 'stopped', part: board, at: { ...at, why: 'pause' } });
    expect(events).toEqual(['stopped']);
    // Let go by a step: that is no failed pause.
    live.debug(board, 'go');
    link.on.message({ type: 'stopped', part: board, at: null });
    expect(events).not.toContain('not paused');
  });
});
