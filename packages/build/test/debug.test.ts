// What a debugger needs, read from a program file, and the build that makes one. samples/debug/debug.elf was built
// from the sketch beside it by the real arduino-cli (see build.ts there): the line numbers below are those of its files.
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { BuildResult, DebugInfo, DebugVariable } from '@anu/contract';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Bad } from '../src/debug-elf.ts';
import { canDebug, debugInfoOf } from '../src/index.ts';
import { bench, DEBUG_SAMPLE as SAMPLE, DEBUG_SOURCE as source, sketchOf, type Bench } from './helpers.ts';

const elf = new Uint8Array(await readFile(join(SAMPLE, 'debug.elf')));
const info = debugInfoOf(elf, source);

/** The lines of a file at which the program can stop, in the order of the program. */
const starts = (of: DebugInfo, file: string): number[] => of.lines.filter((l) => l.start && of.files[l.file] === file).map((l) => l.line);
const fn = (name: string): DebugInfo['functions'][number] => info.functions.find((f) => f.name === name)!;
/** A type as it would be written, with what is inside it. */
function typed(index: number, depth = 0): string {
  const type = info.types[index]!;
  if (depth > 3) return type.name;
  if (type.kind === 'struct') return `${type.name}{${type.members.map((m) => `${m.name}@${m.offset}:${typed(m.type, depth + 1)}`).join(' ')}}`;
  if (type.kind === 'array') return `${type.count}x(${typed(type.of, depth + 1)})`;
  if (type.kind === 'pointer') return `${type.reference ? 'reference' : 'pointer'} to ${type.to === null ? 'nothing' : typed(type.to, depth + 1)}`;
  if (type.kind === 'enum') return `${type.name}(${type.values.map((v) => `${v.name}=${v.value}`).join(' ')})`;
  return `${type.name}:${type.kind}${type.size}${'signed' in type ? (type.signed ? '-' : '+') : ''}`;
}
/** 'name: type @place', the place where the variable is first readable. */
function shown(v: DebugVariable): string {
  const place = v.places.find((p) => p.place)?.place;
  const at = !place ? 'nowhere' : place.at === 'memory' ? `memory ${place.address}` : place.at === 'pointer' ? `r${place.register}+${place.offset}` : place.at;
  return `${v.name}: ${typed(v.type)} @${at}`;
}

describe('the program file of a debug build', () => {
  it('names the files as the sketch does, and nothing in it is a real path', () => {
    expect(info.files).toEqual(['helper.cpp', 'sketch.ino', 'more.ino']);
    const text = JSON.stringify(info);
    expect(text).not.toMatch(/[/\\]|anu-debug-sample/);
    expect(text.length).toBeLessThan(40_000);
  });

  it('gives each line its place, counted as the user wrote the file', () => {
    // helper.cpp and sketch.ino were built with one line more at their top. A second .ino was not.
    expect(starts(info, 'helper.cpp')).toEqual([5, 4, 6, 7, 11, 9, 12, 13, 14]);
    expect(starts(info, 'more.ino')).toEqual([3, 2, 4, 5, 6]);
    // `for` (36) starts twice: where it begins, and where it counts on. Line 44 is one long sum: it starts once.
    expect(starts(info, 'sketch.ino')).toEqual([26, 25, 27, 30, 29, 31, 35, 33, 36, 37, 38, 36, 40, 41, 42, 43, 44, 45]);
    const unshifted = debugInfoOf(elf, { ...source, shifted: new Set() });
    expect(starts(unshifted, 'helper.cpp')).toEqual([6, 5, 7, 8, 12, 10, 13, 14, 15]);
    expect(starts(unshifted, 'more.ino')).toEqual([3, 2, 4, 5, 6]);

    // In the order of the program, at whole instructions, inside the functions of the user.
    const addresses = info.lines.map((l) => l.address);
    expect(addresses).toEqual([...addresses].sort((a, b) => a - b));
    for (const line of info.lines) {
      expect(line.address % 2).toBe(0);
      expect(info.functions.some((f) => f.file === line.file && f.from <= line.address && line.address < f.to)).toBe(true);
    }
    // A function starts after it has made room for its variables: its name's line and its first line share that place.
    const twice = fn('twice');
    const [first, name] = info.lines.filter((l) => l.start && l.file === 0 && (l.line === 5 || l.line === 4));
    expect(first!.address).toBe(name!.address);
    expect(first!.address).toBeGreaterThan(twice.from);
    expect(info.lines.find((l) => l.address === twice.from)).toMatchObject({ line: 4, start: false });
  });

  it('knows the functions of the user, and that the others are not theirs', () => {
    const users = info.functions.filter((f) => f.file >= 0).map((f) => `${f.name} ${info.files[f.file]}:${f.line}${f.interrupt ? ' interrupt' : ''}`);
    expect(users).toEqual(['twice helper.cpp:4', 'average helper.cpp:9', '__vector_11 sketch.ino:25 interrupt', 'setup sketch.ino:29', 'loop sketch.ino:33', 'blink more.ino:2']);
    const others = info.functions.filter((f) => f.file < 0);
    expect(others.map((f) => f.name)).toEqual(expect.arrayContaining(['main', 'delay', 'digitalWrite', 'String::String', '__vector_16']));
    expect(others.every((f) => f.variables.length === 0 && f.line === 0)).toBe(true);
    expect(others.filter((f) => f.interrupt).map((f) => f.name)).toEqual(['__vector_16']);
    for (const f of info.functions) expect(f.to).toBeGreaterThan(f.from);
  });

  it('knows the variables outside the functions: their kind, their size and where they lie', () => {
    expect(info.globals.map(shown)).toEqual([
      // The compiler never stores a number that cannot change.
      'LED: int:int2- @nowhere',
      'count: int:int2- @memory 262',
      'big: unsigned long:int4+ @memory 264',
      'huge: long long:int8- @memory 268',
      'ratio: float:float4 @memory 276',
      'on: bool:bool1 @memory 280',
      'letter: char:char1- @memory 281',
      'level: byte:int1+ @memory 282',
      'grid: 2x(3x(int:int2-)) @memory 283',
      'greeting: 6x(char:char1-) @memory 295',
      'mode: Mode(OFF=0 SLOW=1 FAST=7) @memory 301',
      'turns: Count:int2+ @memory 316',
      'last: Reading{raw@0:int:int2- volts@2:float:float4} @memory 303',
      'pointer: pointer to int:int2- @memory 309',
      'name: String{buffer@0:pointer to char:char1- capacity@2:unsigned int:int2+ len@4:unsigned int:int2+} @memory 318',
      'ticks: byte:int1+ @memory 324',
    ]);
    expect(info.globals.map((g) => `${info.files[g.file]}:${g.line}`).slice(0, 3)).toEqual(['sketch.ino:8', 'sketch.ino:9', 'sketch.ino:10']);
    // One stretch each: the whole program.
    expect(info.globals.every((g) => g.places.length === 1 && g.places[0]!.from === 0)).toBe(true);
    expect(info.types.find((t) => t.name === 'int[2][3]')).toMatchObject({ size: 12 });
  });

  it('knows what each function takes and keeps, and from where to where each can be read', () => {
    expect(fn('twice').variables.map(shown)).toEqual(['value: int:int2- @r28+3', 'result: int:int2- @r28+1']);
    // What a function takes is marked: it has its value before the first line, what the function keeps for itself has not.
    expect(fn('twice').variables.map((v) => v.parameter)).toEqual([true, undefined]);
    expect(fn('average').variables.map((v) => v.parameter ?? false)).toEqual([true, true, false]);
    expect(fn('average').variables.map(shown)).toEqual(['before: reference to Reading{raw@0:int:int2- volts@2:float:float4} @r28+13', 'now: int:int2- @r28+15', 'next: Reading{raw@0:int:int2- volts@2:float:float4} @r28+7']);
    expect(fn('blink').variables.map(shown)).toEqual(['times: int:int2- @r28+2', 'lit: bool:bool1 @r28+1']);
    // `static int kept` lies with the variables outside; `i` and `inner` only mean something inside the `for`.
    const loop = fn('loop');
    expect(loop.variables.map(shown)).toEqual(['kept: int:int2- @memory 325', 'doubled: int:int2- @r28+2', 'i: byte:int1+ @r28+1', 'inner: int:int2- @r28+4']);
    const [kept, doubled, i, inner] = loop.variables.map((v) => v.places);
    expect(kept).toEqual([{ from: loop.from, to: loop.to, place: { at: 'memory', address: 325 } }]);
    // Not while the function makes its room, nor while it gives it back.
    const begins = info.lines.find((l) => l.start && info.files[l.file] === 'sketch.ino' && l.line === 35)!.address;
    expect(doubled!.map((p) => [p.from, p.place === null])).toEqual([[loop.from, true], [begins, false], [expect.any(Number), true]]);
    expect(doubled![2]!.to).toBe(loop.to);
    expect(i!.length).toBe(1);
    expect(inner![0]!.from).toBeGreaterThan(i![0]!.from);
    expect(inner![0]!.to).toBeLessThan(i![0]!.to);
    expect(i![0]!.to).toBeLessThan(doubled![1]!.to);
    expect(fn('__vector_11').variables).toEqual([]);
  });

  it('knows how to find who called a function, also in an interrupt, where the compiler leaves one push out', () => {
    const rows = (name: string): DebugInfo['unwind'] => info.unwind.filter((u) => u.from >= fn(name).from && u.to <= fn(name).to);
    // twice(): the address to go back to, then r28 and r29 are pushed, then room for 4 bytes is made and r28 points at it.
    expect(rows('twice').map((u) => [u.from - fn('twice').from, u.register, u.offset])).toEqual([[0, 32, 2], [2, 32, 3], [4, 32, 4], [8, 32, 8], [12, 28, 8]]);
    expect(rows('twice')[4]!.to).toBe(fn('twice').to);
    expect(rows('twice')[4]!.saved).toEqual([[28, -2], [29, -3]]);
    // The interrupt: r1, r0, the status (which the program file does not count), then r24, r28, r29.
    const handler = rows('__vector_11');
    expect(handler.map((u) => [u.from - fn('__vector_11').from, u.register, u.offset])).toEqual([[0, 32, 2], [2, 32, 3], [4, 32, 4], [8, 32, 5], [12, 32, 6], [14, 32, 7], [16, 32, 8], [20, 28, 8]]);
    expect(handler.at(-1)!.saved).toEqual([[1, -2], [0, -3], [24, -5], [28, -6], [29, -7]]);
    // The board's own timer interrupt too.
    expect(rows('__vector_16').at(-1)).toMatchObject({ register: 32, offset: 11, saved: [[1, -2], [0, -3], [18, -5], [19, -6], [24, -7], [25, -8], [26, -9], [27, -10]] });
    for (const row of info.unwind) expect(row.to).toBeGreaterThan(row.from);
  });

  it('takes a file for the user’s only when the build says so', () => {
    const none = debugInfoOf(elf, { nameOf: () => null, shifted: new Set() });
    expect([none.files, none.lines, none.globals]).toEqual([[], [], []]);
    expect(none.functions.every((f) => f.file === -1 && f.variables.length === 0)).toBe(true);
    expect(none.functions.length).toBe(info.functions.length);
    const one = debugInfoOf(elf, { nameOf: (path) => (path.endsWith('/more.ino') ? 'more.ino' : null), shifted: new Set() });
    expect(one.files).toEqual(['more.ino']);
    expect(one.functions.filter((f) => f.file >= 0).map((f) => f.name)).toEqual(['blink']);
    expect(one.globals).toEqual([]);
  });
});

/** Where the sections of the sample lie in the file. */
function sections(): Map<string, { header: number; offset: number; size: number }> {
  const view = new DataView(elf.buffer, elf.byteOffset, elf.byteLength);
  const [table, entry, count, names] = [view.getUint32(32, true), view.getUint16(46, true), view.getUint16(48, true), view.getUint16(50, true)];
  const at = (i: number): { header: number; name: number; offset: number; size: number } => ({ header: table + i * entry, name: view.getUint32(table + i * entry, true), offset: view.getUint32(table + i * entry + 16, true), size: view.getUint32(table + i * entry + 20, true) });
  const text = at(names).offset;
  const found = new Map<string, { header: number; offset: number; size: number }>();
  for (let i = 0; i < count; i++) {
    const section = at(i);
    let name = '';
    for (let c = text + section.name; elf[c]; c++) name += String.fromCharCode(elf[c]!);
    found.set(name, section);
  }
  return found;
}

/** Numbers that look random and are the same on every run. */
function dice(seed: number): () => number {
  let state = seed;
  return () => (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 2 ** 32;
}

describe('a program file that is not what it should be', () => {
  /** Reads it. Only two things may happen: it is read, or it is refused as unreadable. */
  const read = (file: Uint8Array): DebugInfo | 'refused' => {
    try {
      return debugInfoOf(file, source);
    } catch (error) {
      if (!(error instanceof Bad)) throw error;
      return 'refused';
    }
  };
  /** What was read stays within bounds, whatever the file said. */
  const sane = (read: DebugInfo | 'refused'): void => {
    if (read === 'refused') return;
    expect(read.files.length).toBeLessThanOrEqual(64);
    expect(read.lines.length).toBeLessThanOrEqual(50_000);
    expect(read.functions.length).toBeLessThanOrEqual(5000);
    expect(read.unwind.length).toBeLessThanOrEqual(50_000);
    const numbers: number[] = [];
    JSON.stringify(read, (_key, value: unknown) => {
      if (typeof value === 'number') numbers.push(value);
      if (typeof value === 'string') expect(value.length).toBeLessThanOrEqual(120);
      return value;
    });
    expect(numbers.every((n) => Number.isFinite(n))).toBe(true);
    for (const f of read.functions) expect(f.variables.length).toBeLessThanOrEqual(200);
  };

  it('refuses what is no program for an AVR chip', () => {
    const other = (change: (copy: Uint8Array) => void): Uint8Array => {
      const copy = elf.slice();
      change(copy);
      return copy;
    };
    const not = [new Uint8Array(0), new Uint8Array(51), new TextEncoder().encode(':100000000C9434000C9446000C9446000C944600\n'.repeat(40)), other((c) => (c[0] = 0)), other((c) => (c[4] = 2)), other((c) => (c[5] = 2)), other((c) => (c[18] = 0x3e))];
    for (const file of not) expect(read(file)).toBe('refused');
    // More than 16 MB is not read at all.
    expect(() => debugInfoOf(new Uint8Array(16 * 1024 * 1024 + 1), source)).toThrow('too big');
  });

  it('refuses a file that was cut off, wherever', () => {
    for (let length = 0; length < elf.length; length += 997) expect(read(elf.subarray(0, length))).toBe('refused');
  });

  it('reads or refuses a file whose sections are cut, empty, or point outside it, and never hangs or breaks', () => {
    const all = sections();
    const view = (copy: Uint8Array): DataView => new DataView(copy.buffer);
    let refused = 0;
    for (const name of ['.debug_info', '.debug_abbrev', '.debug_line', '.debug_frame', '.debug_str', '.debug_ranges', '.text', '.shstrtab']) {
      const section = all.get(name)!;
      expect(section.size, name).toBeGreaterThan(0);
      const changes: ((copy: Uint8Array) => void)[] = [
        (copy) => view(copy).setUint32(section.header + 20, section.size >> 1, true),
        (copy) => view(copy).setUint32(section.header + 20, 7, true),
        (copy) => view(copy).setUint32(section.header + 20, 0, true),
        (copy) => view(copy).setUint32(section.header + 20, 0xffffffff, true),
        (copy) => view(copy).setUint32(section.header + 16, elf.length - 3, true),
        (copy) => view(copy).setUint32(section.header + 16, 0xfffffff0, true),
        (copy) => copy.fill(0, section.offset, section.offset + section.size),
        (copy) => copy.fill(0xff, section.offset, section.offset + section.size),
        (copy) => copy.fill(0x80, section.offset, section.offset + section.size),
      ];
      for (const change of changes) {
        const copy = elf.slice();
        change(copy);
        const result = read(copy);
        sane(result);
        if (result === 'refused') refused++;
      }
    }
    // Most of these cannot be read. None may be read as if nothing were wrong with a section the reader needs.
    expect(refused).toBeGreaterThan(30);
  });

  it('reads or refuses 400 files with a few wrong bytes in what the reader reads', { timeout: 60_000 }, () => {
    const all = sections();
    const roll = dice(20261227);
    const began = process.cpuUsage();
    let [refused, read_] = [0, 0];
    for (let i = 0; i < 400; i++) {
      const copy = elf.slice();
      const section = all.get(['.debug_info', '.debug_abbrev', '.debug_line', '.debug_frame', '.debug_ranges', '.debug_str'][i % 6]!)!;
      for (let n = 1 + Math.floor(roll() * 4); n > 0; n--) copy[section.offset + Math.floor(roll() * section.size)] = Math.floor(roll() * 256);
      const result = read(copy);
      sane(result);
      if (result === 'refused') refused++;
      else read_++;
    }
    expect(refused).toBeGreaterThan(20);
    expect(read_).toBeGreaterThan(20);
    // The whole sample is read in a few hundredths of a second. A wrong byte must not make that minutes. Time of the
    // processor, in microseconds: what else the computer does is not counted.
    expect(process.cpuUsage(began).user).toBeLessThan(30_000_000);
  });
});

describe('a build for debugging', () => {
  let b: Bench;
  beforeEach(async () => void (b = await bench()));
  afterEach(() => b.close());
  const ok = (result: BuildResult): Extract<BuildResult, { ok: true }> => {
    if (!result.ok) throw new Error(`The build failed: ${result.text}`);
    return result;
  };
  const okJson = (): Promise<string> => readFile(join(import.meta.dirname, 'samples', 'ok.json'), 'utf8');
  const compiles = async (): Promise<readonly string[][]> => (await b.calls()).filter((call) => call.args.includes('compile')).map((call) => [...call.args]);

  it('is built apart from the program for the board, with the user’s code not optimised, and cannot be uploaded', async () => {
    await b.plan({ compile: { out: await okJson(), hex: ':00000001FF\n', elf: join(SAMPLE, 'debug.elf') } });
    const sketch = sketchOf({ 'sketch.ino': 'void setup() {}\nvoid loop() {}\n', 'more.ino': 'int more;\n', 'helper.cpp': 'int helper;\n', 'part.c': 'int part;\n', 'helper.h': '// nothing\n' });
    const normal = ok(await b.tools.build(sketch, 'arduino:avr:uno'));
    expect(normal.debug).toBeUndefined();
    expect(b.tools.programFolder(normal.program, 'arduino:avr:uno')).toBe(join(b.home, 'build', 'out'));

    const debug = ok(await b.tools.build(sketch, 'arduino:avr:uno', { debug: true }));
    const [first, second] = await compiles();
    expect(first).toEqual(['--config-dir', join(b.home, 'config'), 'compile', '--json', '--no-color', '--fqbn', 'arduino:avr:uno', '--warnings', 'more', '--build-path', join(b.home, 'build', 'out'), '--', join(b.home, 'build', 'sketch')]);
    expect(second).toEqual([
      ...first!.slice(0, 10),
      join(b.home, 'build', 'debug'),
      ...['compiler.c.extra_flags=-fno-lto -fno-var-tracking', 'compiler.cpp.extra_flags=-fno-lto -fno-var-tracking -U__OPTIMIZE__', 'compiler.S.extra_flags=-fno-lto', 'compiler.c.elf.extra_flags=-fno-lto'].flatMap((p) => ['--build-property', p]),
      '--',
      join(b.home, 'build', 'sketch'),
    ]);
    // One line more at the top of each file the compiler is started for, and of no other.
    const built = async (name: string): Promise<string> => readFile(join(b.home, 'build', 'sketch', name), 'utf8');
    for (const name of ['sketch.ino', 'helper.cpp', 'part.c']) expect(await built(name)).toBe(`#pragma GCC optimize ("O0")\n${sketch.get(name)}`);
    for (const name of ['more.ino', 'helper.h']) expect(await built(name)).toBe(sketch.get(name));

    expect(debug.hex).toBe(':00000001FF\n');
    expect(debug.debug!.functions.map((f) => f.name)).toContain('main');
    // The sample was built in another folder: none of its files is one of this sketch.
    expect(debug.debug!.files).toEqual([]);
    // Neither build can be uploaded now: the debug build never, and the other one is no longer the last build.
    expect(b.tools.programFolder(debug.program, 'arduino:avr:uno')).toBeUndefined();
    expect(b.tools.programFolder(normal.program, 'arduino:avr:uno')).toBeUndefined();
    // The next plain build is as it always was.
    await b.tools.build(sketch, 'arduino:avr:uno');
    expect((await compiles())[2]).toEqual(first);
    expect(await built('sketch.ino')).toBe(sketch.get('sketch.ino'));
  });

  it('says a mistake is on the line where the user wrote it', async () => {
    await b.plan({ compile: { out: await readFile(join(import.meta.dirname, 'samples', 'fail.json'), 'utf8'), code: 1 } });
    // The compiler saw every line of sketch.ino one further down.
    const sketch = sketchOf({ 'sketch.ino': '#include "pins.h"\nvoid setup() {\n  pinMode(LED, OUTPUT)\n  Serial.begin(9600);\n}\nvoid loop() {\n  digitalwrite(LED, HIGH);\n  int unused;\n  delay(x);\n}\n', 'pins.h': '' });
    const plain = await b.tools.build(sketch, 'arduino:avr:uno');
    const debug = await b.tools.build(sketch, 'arduino:avr:uno', { debug: true });
    expect(plain.issues.map((i) => i.line)).toEqual([4, 7, 9, 8]);
    expect(debug.issues.map((i) => i.line)).toEqual([3, 6, 8, 7]);
    expect(debug).toMatchObject({ ok: false, reason: 'errors' });
  });

  it('fails in plain words when the program file cannot be read', async () => {
    const broken = join(b.home, 'broken.elf');
    await writeFile(broken, elf.subarray(0, 5000));
    for (const step of [{ elf: broken }, {}]) {
      await b.plan({ compile: { out: await okJson(), hex: ':00000001FF\n', ...step } });
      expect(await b.tools.build(sketchOf({ 'sketch.ino': 'void setup() {}\nvoid loop() {}\n' }), 'arduino:avr:uno', { debug: true })).toMatchObject({ ok: false, reason: 'failed', text: 'The program was built, but Anu could not read what it needs to debug it.' });
    }
  });

  it('is a plain build for a board that cannot be debugged', async () => {
    expect(['arduino:avr:uno', 'arduino:avr:nano', 'arduino:avr:nano:cpu=atmega328old'].map(canDebug)).toEqual([true, true, true]);
    expect(['arduino:avr:mega', 'arduino:avr:unowifi', 'esp32:esp32:esp32', 'rp2040:rp2040:rpipico', 'arduino:samd:mkr1000'].map(canDebug)).toEqual([false, false, false, false, false]);
    await b.plan({ compile: { out: await okJson(), hex: ':00000001FF\n' } });
    const result = ok(await b.tools.build(sketchOf({ 'sketch.ino': 'void setup() {}\nvoid loop() {}\n' }), 'esp32:esp32:esp32', { debug: true }));
    expect(result.debug).toBeUndefined();
    expect((await compiles())[0]).not.toContain('--build-property');
    expect(await readFile(join(b.home, 'build', 'sketch', 'sketch.ino'), 'utf8')).toBe('void setup() {}\nvoid loop() {}\n');
    expect(b.tools.programFolder(result.program, 'esp32:esp32:esp32')).toBe(join(b.home, 'build', 'out'));
  });
});
