// What the window makes of a program that stopped: the line it stands at, and what its variables hold, in plain
// values. All of it is worked out from what the build told (`DebugInfo`) and from the chip's memory at the stop
// (`DebugStop`). Both come from outside the window, so nothing here trusts a number in them to be in range.
import type { DebugFrame, DebugFunction, DebugInfo, DebugPlace, DebugStop, DebugType, DebugVariable, SourceLine } from '@anu/contract';

/** One function that is running, as the user knows it. */
export interface Running {
  /** As written in the code. An interrupt handler has the name of its place in the chip: `__vector_11`. */
  readonly name: string;
  /** The user's file it is in and the line it stands at, or null for a function that is not the user's own. */
  readonly file: string | null;
  readonly line: number;
  readonly interrupt: boolean;
  readonly frame: DebugFrame;
  /** The address its variables are looked up at. */
  readonly address: number;
}

/** A variable and what it holds. `parts` are the things inside it: the members of a struct, the places of an array. */
export interface Shown {
  /** Tells it apart from every other one in the list, also inside others: `loop/where.x`. */
  readonly key: string;
  readonly name: string;
  readonly type: string;
  /** Null: it has no value that can be read where the program stands. */
  readonly value: string | null;
  readonly parts: readonly Shown[];
}

/** In the place of a value: the program has not yet run the line that gives the variable its first one. */
export const NOT_SET = 'not set yet';

const MOST_PARTS = 32;
const MOST_DEPTH = 4;
const MOST_TEXT = 64;
/** A value with things inside it is written out in one line up to this length. */
const ONE_LINE = 40;

const covers = (range: { readonly from: number; readonly to: number }, address: number): boolean => range.from <= address && address < range.to;
const functionAt = (info: DebugInfo, address: number): DebugFunction | undefined => info.functions.find((f) => covers(f, address));

/** The line of the user's code that the program is in at an address. Of two lines that begin there, the one with a stop. */
function lineAt(info: DebugInfo, address: number, stops: readonly SourceLine[]): SourceLine | undefined {
  const last = info.lines.findLast((line) => line.address <= address);
  if (!last) return undefined;
  const here = info.lines.filter((line) => line.address === last.address);
  return here.find((line) => stops.some((stop) => stop.file === line.file && stop.line === line.line)) ?? here[0];
}

/** The functions that are running, the innermost first. `stops` are the lines the user marked. */
export function runningAt(info: DebugInfo, stop: DebugStop, stops: readonly SourceLine[] = []): Running[] {
  const list: Running[] = [];
  for (const frame of stop.frames) {
    const inner = list.at(-1);
    // A function that called another stands just after the call. One that was interrupted stands where it was.
    const address = inner && !inner.interrupt ? frame.pc - 1 : frame.pc;
    const fn = functionAt(info, address);
    const line = fn && fn.file >= 0 ? lineAt(info, address, inner ? [] : stops) : undefined;
    const file = line ? info.files[line.file] : undefined;
    list.push({ name: fn?.name ?? '', file: file ?? null, line: file === undefined ? 0 : line!.line, interrupt: fn?.interrupt ?? false, frame, address });
  }
  return list;
}

/** The lines of a file at which a program can stop: those where code begins. */
export function stopLines(info: DebugInfo, file: string): number[] {
  const index = info.files.indexOf(file);
  return [...new Set(info.lines.filter((line) => line.start && line.file === index).map((line) => line.line))].sort((a, b) => a - b);
}

/** Where a stop on a line really is: on the line itself, or on the next one below it that has code. Null: there is none. */
export function stopFor(info: DebugInfo, file: string, line: number): number | null {
  return stopLines(info, file).find((candidate) => candidate >= line) ?? null;
}

class Memory {
  private readonly bytes: Uint8Array;
  private readonly registers: readonly number[];

  constructor(stop: DebugStop, frame: DebugFrame) {
    this.bytes = stop.memory;
    this.registers = frame.registers;
  }

  /** So many bytes from an address, or null when they are not all inside the chip's memory. */
  read(address: number, size: number): Uint8Array | null {
    if (!Number.isInteger(address) || !Number.isInteger(size) || address < 0 || size < 0 || address + size > this.bytes.length) return null;
    return this.bytes.subarray(address, address + size);
  }

  /** The bytes of a value at a place, or null when they cannot be read. */
  at(place: DebugPlace | null, size: number): Uint8Array | null {
    if (!place) return null;
    if (place.at === 'memory') return this.read(place.address, size);
    if (place.at === 'constant') return place.bytes.length >= size ? Uint8Array.from(place.bytes.slice(0, size)) : null;
    const known = (register: number): number | null => {
      const value = this.registers[register];
      return value === undefined || value < 0 || value > 255 ? null : value;
    };
    if (place.at === 'registers') {
      const bytes = place.registers.slice(0, size).map(known);
      return bytes.length === size && bytes.every((b) => b !== null) ? Uint8Array.from(bytes as number[]) : null;
    }
    const [low, high] = [known(place.register), known(place.register + 1)];
    return low === null || high === null ? null : this.read((low | (high << 8)) + place.offset, size);
  }

  /** The text that starts at an address and ends at a zero byte, or after `most` letters. */
  text(address: number, most: number): string | null {
    let text = '';
    for (let i = 0; i < Math.min(most, MOST_TEXT); i++) {
      const byte = this.read(address + i, 1)?.[0];
      if (byte === undefined) return i ? `${text}…` : null;
      if (byte === 0) return text;
      text += letter(byte);
    }
    return most > MOST_TEXT ? `${text}…` : text;
  }
}

const ESCAPES: Readonly<Record<number, string>> = { 0: '\\0', 9: '\\t', 10: '\\n', 13: '\\r' };
const letter = (byte: number): string => (byte >= 32 && byte < 127 ? String.fromCharCode(byte) : (ESCAPES[byte] ?? '?'));

/** A whole number from its bytes, the lowest first. */
function whole(bytes: Uint8Array, signed: boolean): string {
  let value = 0n;
  for (let i = bytes.length - 1; i >= 0; i--) value = (value << 8n) | BigInt(bytes[i]!);
  const bits = BigInt(8 * bytes.length);
  if (signed && bytes.length && value >> (bits - 1n)) value -= 1n << bits;
  return value.toString();
}

function fraction(bytes: Uint8Array): string {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const value = bytes.length === 8 ? view.getFloat64(0, true) : view.getFloat32(0, true);
  if (Number.isNaN(value)) return 'not a number';
  if (!Number.isFinite(value)) return value > 0 ? 'infinity' : '-infinity';
  // A float keeps about seven digits. More would be the noise of its last bit.
  const short = Number(value.toPrecision(bytes.length === 8 ? 15 : 7));
  return Number.isInteger(short) && Math.abs(short) < 1e15 ? `${short}.0` : String(short);
}

const address = (bytes: Uint8Array): number => bytes[0]! | ((bytes[1] ?? 0) << 8);
const hex = (value: number): string => `0x${value.toString(16).padStart(4, '0')}`;
const isChar = (type: DebugType | undefined): boolean => type?.kind === 'char';

interface Value {
  readonly value: string | null;
  readonly parts: readonly Shown[];
}
const NONE: Value = { value: null, parts: [] };
const plain = (value: string): Value => ({ value, parts: [] });

/** Several values in one line, `[1, 2, 3]`, or `open…close` when that would be long. */
function together(parts: readonly Shown[], open: string, close: string, named: boolean, more: boolean): string {
  const all = parts.map((part) => (named ? `${part.name}: ${part.value ?? '?'}` : (part.value ?? '?'))).join(', ');
  return all.length <= ONE_LINE && !more ? `${open}${all}${close}` : `${open}${all.slice(0, ONE_LINE)}…${close}`;
}

/** What the bytes of a value say, by its type. */
function valueOf(info: DebugInfo, index: number, bytes: Uint8Array | null, memory: Memory, key: string, depth: number): Value {
  const type = info.types[index];
  if (!type || !bytes || bytes.length < type.size || depth > MOST_DEPTH) return NONE;
  const inside = (name: string, of: number, at: number, joint: string): Shown => {
    const part = info.types[of];
    const own = part ? bytes.subarray(at, at + part.size) : null;
    return { key: `${key}${joint}${name}`, name, type: part?.name ?? '', ...valueOf(info, of, own && part && own.length === part.size ? own : null, memory, `${key}${joint}${name}`, depth + 1) };
  };
  switch (type.kind) {
    case 'int':
      return type.size ? plain(whole(bytes.subarray(0, type.size), type.signed)) : NONE;
    case 'bool':
      return plain(bytes[0] === 0 ? 'false' : bytes[0] === 1 ? 'true' : `true (${bytes[0]})`);
    case 'char':
      return plain(bytes[0]! >= 32 && bytes[0]! < 127 ? `'${letter(bytes[0]!)}'` : `${whole(bytes.subarray(0, 1), type.signed)}${bytes[0]! in ESCAPES ? ` '${ESCAPES[bytes[0]!]}'` : ''}`);
    case 'float':
      return type.size === 4 || type.size === 8 ? plain(fraction(bytes.subarray(0, type.size))) : NONE;
    case 'enum': {
      const number = whole(bytes.subarray(0, type.size), type.signed);
      const name = type.values.find((v) => String(v.value) === number)?.name;
      return plain(name === undefined ? number : `${name} (${number})`);
    }
    case 'pointer': {
      const to = address(bytes);
      const target = type.to === null ? undefined : info.types[type.to];
      // A reference is another name for a variable: what counts is that variable.
      if (type.reference) return target && type.to !== null ? valueOf(info, type.to, memory.read(to, target.size), memory, key, depth + 1) : NONE;
      if (to === 0) return plain('nothing (null)');
      if (isChar(target)) {
        const text = memory.text(to, MOST_TEXT + 1);
        return plain(text === null ? `points to ${hex(to)}` : `"${text}"`);
      }
      const held = target && type.to !== null && target.kind !== 'struct' && target.kind !== 'array' ? valueOf(info, type.to, memory.read(to, target.size), memory, key, MOST_DEPTH).value : null;
      return plain(held === null ? `points to ${hex(to)}` : `points to ${hex(to)}, which holds ${held}`);
    }
    case 'array': {
      const of = info.types[type.of];
      if (!of || !(type.count >= 0)) return NONE;
      // An array of letters is a text, up to its zero.
      if (isChar(of)) {
        let text = '';
        for (let i = 0; i < Math.min(type.count, MOST_TEXT) && bytes[i] !== 0; i++) text += letter(bytes[i]!);
        return plain(`"${text}"`);
      }
      const shown = Math.min(type.count, MOST_PARTS);
      const parts = Array.from({ length: shown }, (_, i) => inside(`[${i}]`, type.of, i * of.size, ''));
      return { value: together(parts, '[', ']', false, shown < type.count), parts };
    }
    case 'struct': {
      // Arduino's String keeps its letters somewhere else: `buffer` says where, `len` how many.
      const [buffer, length] = [type.members.find((m) => m.name === 'buffer'), type.members.find((m) => m.name === 'len')];
      if (type.name === 'String' && buffer && length && buffer.offset + 2 <= bytes.length && length.offset + 2 <= bytes.length) {
        const [from, count] = [address(bytes.subarray(buffer.offset)), address(bytes.subarray(length.offset))];
        const text = from === 0 || count === 0 ? '' : memory.text(from, count);
        return text === null ? NONE : plain(`"${text}"`);
      }
      const parts = type.members.slice(0, MOST_PARTS).map((m) => inside(m.name, m.type, m.offset, '.'));
      return { value: together(parts, '{', '}', true, parts.length < type.members.length), parts };
    }
    case 'other':
      return NONE;
  }
}

/**
 * Where the code of the line that a variable is written on ends, for one that its function keeps for itself. Until
 * there, its memory holds whatever was left in it. Null: no such place is known, as for `int x;`, a line without code.
 */
function setFrom(info: DebugInfo, fn: DebugFunction, variable: DebugVariable): number | null {
  if (variable.parameter) return null;
  const scope = variable.places.reduce((least, p) => Math.min(least, p.from), Infinity);
  const rows = info.lines.filter((line) => covers(fn, line.address) && line.address >= scope);
  const first = rows.findIndex((line) => line.file === variable.file && line.line === variable.line);
  if (first < 0) return null;
  // Two lines can begin at one address (a function's first line and the line with its name): that is one place, not the end.
  return rows.slice(first).find((line) => line.address > rows[first]!.address && (line.file !== variable.file || line.line !== variable.line))?.address ?? fn.to;
}

function shown(info: DebugInfo, variable: DebugVariable, fn: DebugFunction | null, at: number, memory: Memory): Shown {
  const type = info.types[variable.type];
  const place = variable.places.find((p) => covers(p, at))?.place ?? null;
  const key = `${fn?.name ?? ''}/${variable.name}`;
  const from = fn && place?.at === 'pointer' ? setFrom(info, fn, variable) : null;
  if (from !== null && at < from) return { key, name: variable.name, type: type?.name ?? '', value: NOT_SET, parts: [] };
  return { key, name: variable.name, type: type?.name ?? '', ...valueOf(info, variable.type, type ? memory.at(place, type.size) : null, memory, key, 0) };
}

/**
 * The variables of one running function, and those outside every function. A name of the function's own that is
 * not in use where it stands (inside a `for` that has not begun) is left out; one that hides an outer one comes last.
 * One whose line has not run yet says so (`NOT_SET`) in the place of the value that its memory happens to hold.
 */
export function variablesAt(info: DebugInfo, stop: DebugStop, running: Running): { readonly own: Shown[]; readonly outside: Shown[] } {
  const memory = new Memory(stop, running.frame);
  const fn = functionAt(info, running.address);
  const own = (fn?.variables ?? []).filter((v) => v.places.some((p) => covers(p, running.address))).map((v) => shown(info, v, fn!, running.address, memory));
  const outside = info.globals.map((v) => shown(info, v, null, running.address, memory));
  return { own, outside };
}

/** Every value by its key, also the ones inside others. For telling what changed since the last stop. */
export function valuesOf(list: readonly Shown[], into = new Map<string, string | null>()): Map<string, string | null> {
  for (const item of list) {
    into.set(item.key, item.value);
    valuesOf(item.parts, into);
  }
  return into;
}

/** Whether a value is another one than at the last stop. Something that was not there then has not changed. */
export const changed = (item: Shown, before: ReadonlyMap<string, string | null> | null): boolean => before !== null && before.has(item.key) && before.get(item.key) !== item.value;
