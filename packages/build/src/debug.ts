// What a debugger needs to know about a built program, as the contract's `DebugInfo`: which address belongs to which
// line of the user's code, the functions, the variables with their types and where they are kept, and how to find the
// caller of a function. It is read from the program file the compiler wrote, which is not trusted: see debug-elf.ts.
import type { DebugFunction, DebugInfo, DebugLine, DebugPlace, DebugType, DebugVariable } from '@anu/contract';
import { MAIN_SKETCH } from '@anu/document';
import { At, Bad, blockOf, Bytes, entriesOf, framesOf, isOffset, lineTableAt, numberOf, rangesAt, sectionsOf, Tag, textOf, type Entry, type FrameRow, type Row } from './debug-elf.ts';

/**
 * A build for debugging differs from a normal one in two ways, and in nothing else.
 *
 * The program is not optimised as a whole (`-fno-lto`), so every function stays where the user wrote it. And the
 * user's own files are not optimised at all (the line below, put first in each of them), so every line has code of its
 * own, in the order it was written, and every variable has a place in memory for as long as its function runs
 * (`-fno-var-tracking` makes the compiler say that place, and not guess at registers). The board's own code and the
 * libraries stay as fast as they are on a real board. In C the line below also takes back the word `__OPTIMIZE__`, in C++
 * it does not (avr-gcc 7.3.0): <util/delay.h> would then count on a compiler that optimises, and could not be built.
 * These settings are added to the pack's own, whatever they are.
 */
export const DEBUG_PROPERTIES: readonly string[] = [
  'compiler.c.extra_flags=-fno-lto -fno-var-tracking',
  'compiler.cpp.extra_flags=-fno-lto -fno-var-tracking -U__OPTIMIZE__',
  'compiler.S.extra_flags=-fno-lto',
  'compiler.c.elf.extra_flags=-fno-lto',
];
export const UNOPTIMISED = '#pragma GCC optimize ("O0")';
/** The files that get the line: each one the compiler is started for. The other .ino files are joined to the main one, and a header belongs to whoever includes it. */
export const getsLine = (name: string): boolean => name === MAIN_SKETCH || /\.(cpp|c)$/i.test(name);
/** The boards whose virtual chip can be stopped line by line. Others are built as always. */
export const canDebug = (board: string): boolean => /^arduino:avr:(uno|nano)(:|$)/.test(board);

const MAX_FILE = 16 * 1024 * 1024;
const LIMITS = { files: 64, lines: 50_000, functions: 5000, variables: 200, globals: 1000, types: 4000, members: 200, unwind: 50_000, name: 80, depth: 48 };
/** Data memory starts here in the addresses the compiler writes, and the chip's own addresses are 16 bits. */
const [DATA, DATA_END] = [0x800000, 0x810000];
const WHOLE_PROGRAM = 2 ** 32;

export interface DebugSource {
  /** The name in the sketch of a file the compiler names, or null when it is not one of the user's files. */
  nameOf(path: string): string | null;
  /** The files that were given one line more at their top for this build. */
  readonly shifted: ReadonlySet<string>;
}

const isClass = (entry: Entry): boolean => entry.tag === Tag.struct || entry.tag === Tag.klass || entry.tag === Tag.union;
const clean = (name: string): string => name.replace(/[^\x20-\x7e]/g, '?').slice(0, LIMITS.name);

const SHORT_NAMES: Readonly<Record<string, string>> = {
  'long int': 'long',
  'long unsigned int': 'unsigned long',
  'short int': 'short',
  'short unsigned int': 'unsigned short',
  'long long int': 'long long',
  'long long unsigned int': 'unsigned long long',
};

/** Reads the program file. Throws `Bad` when it is not one we can read. */
export function debugInfoOf(file: Uint8Array, source: DebugSource): DebugInfo {
  if (file.length > MAX_FILE) throw new Bad('the program file is too big');
  const section = sectionsOf(file);
  const { units, at } = entriesOf(section);

  // Files

  const files: string[] = [];
  const fileIndex = (path: string | undefined): number => {
    const name = path ? source.nameOf(path) : null;
    if (name === null) return -1;
    const known = files.indexOf(name);
    if (known >= 0) return known;
    if (files.length >= LIMITS.files) throw new Bad('too many files');
    return files.push(name) - 1;
  };
  const lineIn = (file: number, line: number): number => (file >= 0 && source.shifted.has(files[file]!) ? line - 1 : line);
  const tables = new Map<Entry, ReturnType<typeof lineTableAt> | null>();
  const tableOf = (unit: Entry): ReturnType<typeof lineTableAt> | null => {
    if (!tables.has(unit)) {
      const offset = numberOf(unit, At.stmtList);
      tables.set(unit, offset === undefined ? null : lineTableAt(section('.debug_line'), offset, textOf(unit, At.compDir) ?? ''));
    }
    return tables.get(unit)!;
  };
  /** The entry that says what this one leaves out: a function's or a variable's first mention. */
  const origin = (entry: Entry): Entry | undefined => at.get(numberOf(entry, At.specification) ?? numberOf(entry, At.origin) ?? -1);
  const through = <T>(entry: Entry, read: (entry: Entry) => T | undefined): T | undefined => {
    let from: Entry | undefined = entry;
    for (let i = 0; from && i < 8; i++, from = origin(from)) {
      const got = read(from);
      if (got !== undefined) return got;
    }
    return undefined;
  };
  /** Where an entry was written: the file's place in `files` (-1: not the user's) and the line. */
  const written = (entry: Entry): { file: number; line: number } => {
    const from = through(entry, (e) => (numberOf(e, At.declFile) === undefined ? undefined : e));
    const file = from ? fileIndex(tableOf(from.unit)?.files[numberOf(from, At.declFile)!]) : -1;
    return { file, line: Math.max(0, lineIn(file, (from && numberOf(from, At.declLine)) ?? 0)) };
  };

  // Types

  const types: DebugType[] = [];
  const typeAt = new Map<number, number>();
  const push = (type: DebugType): number => {
    if (types.length >= LIMITS.types) throw new Bad('too many types');
    return types.push(type) - 1;
  };
  const NOTHING = push({ name: 'void', size: 0, kind: 'other' });
  const target = (entry: Entry): Entry | undefined => at.get(numberOf(entry, At.type) ?? -1);
  const typeName = (entry: Entry | undefined, depth = 0): string => {
    if (!entry || depth > LIMITS.depth) return 'void';
    const own = textOf(entry, At.name);
    if (own !== undefined) return clean(SHORT_NAMES[own] ?? own);
    if (entry.tag === Tag.pointer) return `${typeName(target(entry), depth + 1)}*`;
    if (entry.tag === Tag.reference || entry.tag === Tag.rvalue) return `${typeName(target(entry), depth + 1)}&`;
    if (entry.tag === Tag.constant || entry.tag === Tag.volatile) return typeName(target(entry), depth + 1);
    if (entry.tag === Tag.array) return `${typeName(target(entry), depth + 1)}[]`;
    return entry.tag === Tag.enumeration ? 'enum' : entry.tag === Tag.union ? 'union' : entry.tag === Tag.struct || entry.tag === Tag.klass ? 'struct' : 'other';
  };
  const typeOf = (entry: Entry | undefined, depth = 0): number => {
    if (!entry || depth > LIMITS.depth) return NOTHING;
    const known = typeAt.get(entry.offset);
    if (known !== undefined) return known;
    const name = typeName(entry);
    const size = numberOf(entry, At.byteSize) ?? 0;
    // Its place is kept first, because a type can point at itself.
    const index = push({ name, size, kind: 'other' });
    typeAt.set(entry.offset, index);
    types[index] = make(entry, name, size, depth + 1);
    return index;
  };
  const make = (entry: Entry, name: string, size: number, depth: number): DebugType => {
    switch (entry.tag) {
      case Tag.base: {
        const encoding = numberOf(entry, At.encoding);
        if (encoding === 2) return { name, size, kind: 'bool' };
        if (encoding === 4) return { name, size, kind: 'float' };
        // `char` holds a letter. `unsigned char` and `signed char` are what byte, uint8_t and int8_t are made of: numbers.
        if (encoding === 6 || encoding === 8) return { name, size, kind: name === 'char' ? 'char' : 'int', signed: encoding === 6 };
        return encoding === 5 || encoding === 7 ? { name, size, kind: 'int', signed: encoding === 5 } : { name, size, kind: 'other' };
      }
      case Tag.typedef:
      case Tag.constant:
      case Tag.volatile: {
        const of = types[typeOf(target(entry), depth)]!;
        return { ...of, name: textOf(entry, At.name) === undefined ? of.name : name };
      }
      case Tag.pointer:
      case Tag.reference:
      case Tag.rvalue: {
        const to = target(entry);
        return { name, size: size || 2, kind: 'pointer', to: to ? typeOf(to, depth) : null, reference: entry.tag !== Tag.pointer };
      }
      case Tag.array: {
        const counts = entry.children.filter((c) => c.tag === Tag.subrange).map((c) => numberOf(c, At.count) ?? (numberOf(c, At.upperBound) ?? -1) + 1);
        let of = typeOf(target(entry), depth);
        const element = types[of]!.name;
        const brackets = (from: number): string => counts.slice(from).map((n) => `[${n}]`).join('');
        // Rows of rows: the last count is the innermost.
        for (let i = counts.length - 1; i > 0; i--) of = push({ name: `${element}${brackets(i)}`, size: counts[i]! * types[of]!.size, kind: 'array', of, count: counts[i]! });
        const count = Math.max(0, counts[0] ?? 0);
        return { name: `${element}${brackets(0)}`, size: count * types[of]!.size, kind: 'array', of, count };
      }
      case Tag.struct:
      case Tag.klass:
      case Tag.union: {
        const members: { name: string; type: number; offset: number }[] = [];
        for (const child of entry.children) {
          if (members.length >= LIMITS.members) break;
          const block = blockOf(child, At.memberLocation);
          // A block here is "add this many bytes": the one thing the compiler writes for a plain member.
          const offset = numberOf(child, At.memberLocation) ?? (block && block[0] === 0x23 ? new Bytes(block.subarray(1)).uleb() : entry.tag === Tag.union ? 0 : undefined);
          if (offset === undefined || numberOf(child, At.bitSize) !== undefined) continue;
          if (child.tag === Tag.member && textOf(child, At.name) !== undefined) members.push({ name: clean(textOf(child, At.name)!), type: typeOf(target(child), depth), offset });
          else if (child.tag === Tag.inheritance) {
            // What a class has from the class it is made from lies inside it, like its own.
            const base = types[typeOf(target(child), depth)]!;
            if (base.kind === 'struct') members.push(...base.members.slice(0, LIMITS.members - members.length).map((m) => ({ ...m, offset: m.offset + offset })));
          }
        }
        return { name, size, kind: 'struct', members };
      }
      case Tag.enumeration: {
        const values = entry.children.flatMap((c) => (c.tag === Tag.enumerator && textOf(c, At.name) !== undefined ? [{ name: clean(textOf(c, At.name)!), value: numberOf(c, At.constValue) ?? 0 }] : [])).slice(0, 256);
        return { name, size, kind: 'enum', signed: values.some((v) => v.value < 0), values };
      }
      default:
        return { name, size, kind: 'other' };
    }
  };

  // Where a value is kept

  const placeOf = (block: Uint8Array, size: number): DebugPlace | null => {
    // Empty: the compiler has thrown the variable away.
    if (block.length === 0) return null;
    const code = new Bytes(block);
    const op = code.u8();
    if (op === 0x03) {
      const address = code.uint(code.left);
      return address >= DATA && address < DATA_END ? { at: 'memory', address: address - DATA } : null;
    }
    if ((op >= 0x70 && op <= 0x8f) || op === 0x92) {
      const register = op === 0x92 ? code.uleb() : op - 0x70;
      const offset = code.sleb();
      return code.left === 0 && [26, 28, 30, 32].includes(register) ? { at: 'pointer', register, offset } : null;
    }
    const registers: number[] = [];
    for (let next = op; ; next = code.u8()) {
      if (!((next >= 0x50 && next <= 0x6f) || next === 0x90)) return null;
      const first = next === 0x90 ? code.uleb() : next - 0x50;
      // Without a size it is the whole value, in this register and the ones after it.
      const count = code.left === 0 ? size - registers.length : code.u8() === 0x93 ? code.uleb() : NaN;
      if (!(count >= 1) || first + count > 32 || registers.length + count > 8) return null;
      for (let i = 0; i < count; i++) registers.push(first + i);
      if (code.left === 0) return registers.length === size ? { at: 'registers', registers } : null;
    }
  };
  /** A value the compiler knows and never stores, such as `const int led = 13;`. */
  const constantOf = (entry: Entry, size: number): DebugPlace | null => {
    const value = entry.attrs.get(At.constValue)?.value;
    if (value instanceof Uint8Array) return value.length === size && size <= 8 ? { at: 'constant', bytes: [...value] } : null;
    if (typeof value !== 'number' || !Number.isSafeInteger(value) || size < 1 || size > 4) return null;
    return { at: 'constant', bytes: Array.from({ length: size }, (_, i) => Math.floor(value / 2 ** (8 * i)) & 0xff) };
  };

  // Functions and their variables

  /** The stretch of a function or a block. */
  const stretchOf = (entry: Entry): [number, number][] => {
    const low = numberOf(entry, At.lowPc);
    const high = entry.attrs.get(At.highPc);
    if (low !== undefined && typeof high?.value === 'number') {
      const to = isOffset(high.form) ? low + high.value : high.value;
      // What the linker left out is said to be at 0.
      return low > 0 && to > low ? [[low, to]] : [];
    }
    const ranges = numberOf(entry, At.ranges);
    return ranges === undefined ? [] : rangesAt(section('.debug_ranges'), ranges, numberOf(entry.unit, At.lowPc) ?? 0).filter(([from]) => from > 0);
  };

  interface Found {
    readonly entry: Entry;
    readonly from: number;
    readonly to: number;
    readonly name: string;
    readonly file: number;
    readonly line: number;
    /** A whole file in assembly: the compiler tells of no functions in it, and nothing in it makes room for values. */
    readonly assembly?: true;
  }
  const found: Found[] = [];
  const globals: DebugVariable[] = [];
  const variableOf = (entry: Entry, stretches: readonly [number, number][], valid: readonly [number, number] | null): DebugVariable | undefined => {
    const name = through(entry, (e) => textOf(e, At.name));
    if (name === undefined || numberOf(entry, At.declaration) || numberOf(entry, 0x34)) return undefined;
    const { file, line } = written(entry);
    const type = typeOf(through(entry, target));
    const block = blockOf(entry, At.location);
    const place = block ? placeOf(block, types[type]!.size) : constantOf(entry, types[type]!.size);
    const fixed = place === null || place.at === 'memory' || place.at === 'constant' || valid === null;
    const places = stretches.flatMap(([from, to]): DebugVariable['places'][number][] => {
      if (fixed) return [{ from, to, place }];
      // In a function's own place for its values, a value is only there once the function has made that place, and until it gives it up.
      const [good, end] = [Math.min(to, Math.max(from, valid[0])), Math.max(from, Math.min(to, valid[1]))];
      return [{ from, to: good, place: null }, { from: good, to: end, place }, { from: end, to, place: null }].filter((p) => p.to > p.from);
    });
    return places.length ? { name: clean(name), type, file, line, ...(entry.tag === Tag.parameter ? { parameter: true as const } : {}), places } : undefined;
  };

  const walk = (entry: Entry, depth: number): void => {
    if (depth > LIMITS.depth) return;
    for (const child of entry.children) {
      if (child.tag === Tag.subprogram) {
        const [stretch] = stretchOf(child);
        const name = through(child, (e) => textOf(e, At.name));
        if (stretch && name !== undefined) {
          const first = through(child, (e) => (textOf(e, At.name) === undefined ? undefined : e));
          const owner = first?.parent && isClass(first.parent) ? textOf(first.parent, At.name) : undefined;
          found.push({ entry: child, from: stretch[0], to: stretch[1], name: clean(owner === undefined ? name : `${owner}::${name}`), ...written(child) });
        }
      } else if (child.tag === Tag.variable && !isClass(entry)) {
        const variable = written(child).file >= 0 ? variableOf(child, [[0, WHOLE_PROGRAM]], null) : undefined;
        if (variable && globals.length < LIMITS.globals && !globals.some((g) => g.name === variable.name && g.file === variable.file && g.line === variable.line)) globals.push(variable);
      }
      // A namespace or a class can hold functions; a function cannot hold another.
      if (child.tag !== Tag.subprogram && child.children.length) walk(child, depth + 1);
    }
  };
  for (const unit of units) {
    walk(unit, 0);
    const [stretch] = unit.children.length ? [] : stretchOf(unit);
    const file = stretch ? fileIndex(tableOf(unit)?.rows[0]?.file ?? '') : -1;
    if (stretch && /\.S$/.test(files[file] ?? '')) found.push({ entry: unit, from: stretch[0], to: stretch[1], name: files[file]!, file, line: 1, assembly: true });
  }
  if (found.length > LIMITS.functions) throw new Bad('too many functions');
  found.sort((a, b) => a.from - b.from);

  // Lines: only of the user's files, and only inside the user's functions

  const mine = found.filter((f) => f.file >= 0);
  const inside = (address: number): Found | undefined => mine.find((f) => address >= f.from && address < f.to);
  const lines: DebugLine[] = [];
  const seen = new Set<string>();
  const addLine = (line: DebugLine): void => {
    const key = `${line.address} ${line.file} ${line.line} ${line.start}`;
    if (seen.has(key)) return;
    seen.add(key);
    if (lines.push(line) > LIMITS.lines) throw new Bad('too many lines');
  };
  for (const unit of units) {
    let before: Row | undefined;
    for (const row of tableOf(unit)?.rows ?? []) {
      const starts = row.statement && (before === undefined || before.file !== row.file || before.line !== row.line);
      before = row.end ? undefined : row;
      const file = row.end ? -1 : fileIndex(row.file);
      const line = lineIn(file, row.line);
      if (file >= 0 && line >= 1 && inside(row.address)) addLine({ address: row.address, file, line, start: starts });
    }
  }
  /**
   * A function first makes room for its values. A stop at its first line stops after that, where the next line
   * begins: only from there on are its variables where the compiler says they are.
   */
  const entryOf = new Map<Found, number>();
  const lastOf = new Map<Found, number>();
  for (const f of mine) {
    const own = lines.filter((l) => l.address >= f.from && l.address < f.to);
    const entry = Math.min(...own.filter((l) => l.address > f.from).map((l) => l.address));
    entryOf.set(f, Number.isFinite(entry) ? entry : f.from);
    lastOf.set(f, Math.max(f.from, ...own.map((l) => l.address)));
    if (f.assembly || !Number.isFinite(entry)) continue;
    for (const line of own.filter((l) => l.address === f.from && l.start)) {
      lines[lines.indexOf(line)] = { ...line, start: false };
      addLine({ ...line, address: entry });
    }
  }
  lines.sort((a, b) => a.address - b.address);

  const functions: DebugFunction[] = found.map((f): DebugFunction => {
    const variables: DebugVariable[] = [];
    if (f.file >= 0) {
      // Until the first instruction of its last line. What comes after gives the room back, and we cannot tell where.
      const valid = [entryOf.get(f)!, lastOf.get(f)! + 2] as const;
      const collect = (entry: Entry, stretches: readonly [number, number][], depth: number): void => {
        for (const child of entry.children) {
          if (variables.length >= LIMITS.variables || depth > LIMITS.depth) return;
          if (child.tag === Tag.parameter || child.tag === Tag.variable) {
            const variable = variableOf(child, stretches, valid);
            if (variable) variables.push(variable);
          } else if (child.tag === Tag.block) {
            const own = stretchOf(child).map(([from, to]): [number, number] => [Math.max(from, f.from), Math.min(to, f.to)]).filter(([from, to]) => to > from);
            collect(child, own.length ? own : stretches, depth + 1);
          }
        }
      };
      collect(f.entry, [[f.from, f.to]], 0);
    }
    return { name: f.name, from: f.from, to: f.to, file: f.file, line: f.file < 0 ? 0 : f.line, interrupt: /^__vector_\d+$/.test(f.name), variables };
  });

  const unwind = withStatusPush(framesOf(section('.debug_frame')), functions.filter((f) => f.interrupt), section('.text'));
  if (unwind.length > LIMITS.unwind) throw new Bad('too many frames');
  return { files, lines, functions, globals, types, unwind };
}

/** `in r0, SREG` and `push r0`: how every interrupt handler of avr-gcc puts the chip's status away. */
const [READ_STATUS, PUSH_R0] = [0xb60f, 0x920f];
/** It is among the first few instructions of a handler. */
const STATUS_WITHIN = 16;

/**
 * avr-gcc leaves one push out of what it says about an interrupt handler: the one that puts the status away. After it
 * the caller's stack pointer, and all that was put away later, lie one byte further than the program file says.
 */
function withStatusPush(rows: readonly FrameRow[], handlers: readonly DebugFunction[], code: Bytes): FrameRow[] {
  const fixed: FrameRow[] = [];
  const pushed = handlers.flatMap((handler): { after: number; from: number; to: number }[] => {
    for (let at = handler.from; at + 4 <= Math.min(handler.to, handler.from + STATUS_WITHIN, code.size); at += 2) {
      const here = code.from(at);
      if (here.u16() === READ_STATUS && here.u16() === PUSH_R0) return [{ after: at + 4, from: handler.from, to: handler.to }];
    }
    return [];
  });
  for (const row of rows) {
    const handler = pushed.find((p) => row.to > p.after && row.from < p.to);
    if (!handler) {
      fixed.push(row);
      continue;
    }
    const { after } = handler;
    if (row.from < after) fixed.push({ ...row, to: after });
    // What was put away before the status stays where it was said to be: the status went below it.
    const before = rows.find((r) => r.from >= handler.from && r.from < after && r.to >= after)?.offset ?? 0;
    fixed.push({ ...row, from: Math.max(row.from, after), offset: row.offset + 1, saved: row.saved.map(([register, offset]): [number, number] => [register, offset > -before ? offset : offset - 1]) });
  }
  return fixed;
}
