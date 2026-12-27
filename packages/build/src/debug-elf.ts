// Reads a built program (an ELF file with DWARF 2 to 4) as far as a debugger needs: its entries, lines and frames.
// The file comes from a compiler that built somebody's code, so nothing in it is trusted: every read is checked against
// the end of its piece, every count has a limit, and whatever does not fit ends the reading with a `Bad`.

/** The file is not what we can read. The text is for a developer, not for the user. */
export class Bad extends Error {}

const MAX_ENTRIES = 400_000;
const MAX_ROWS = 400_000;
const MAX_TEXT = 4096;

/** A piece of the file, read from its start to its end and never past it. */
export class Bytes {
  at = 0;
  readonly bytes: Uint8Array;
  private readonly view: DataView;
  readonly size: number;

  constructor(bytes: Uint8Array) {
    this.bytes = bytes;
    this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    this.size = bytes.byteLength;
  }

  get left(): number {
    return this.size - this.at;
  }
  private take(count: number): number {
    if (!(count >= 0) || count > this.left) throw new Bad('the file ends too early');
    const from = this.at;
    this.at += count;
    return from;
  }
  u8(): number {
    return this.view.getUint8(this.take(1));
  }
  i8(): number {
    return this.view.getInt8(this.take(1));
  }
  u16(): number {
    return this.view.getUint16(this.take(2), true);
  }
  u32(): number {
    return this.view.getUint32(this.take(4), true);
  }
  /** A number of 1, 2, 4 or 8 bytes. Of 8 bytes only what a JavaScript number holds exactly is right, which is all we use. */
  uint(size: number): number {
    if (size === 1) return this.u8();
    if (size === 2) return this.u16();
    if (size === 4) return this.u32();
    if (size !== 8) throw new Bad('a number of a size we do not read');
    const low = this.u32();
    return low + this.u32() * 2 ** 32;
  }
  uleb(): number {
    let value = 0;
    for (let shift = 0; shift < 70; shift += 7) {
      const byte = this.u8();
      value += (byte & 0x7f) * 2 ** shift;
      if (!(byte & 0x80)) return value;
    }
    throw new Bad('a number without an end');
  }
  sleb(): number {
    let value = 0;
    for (let shift = 0; shift < 70; shift += 7) {
      const byte = this.u8();
      value += (byte & 0x7f) * 2 ** shift;
      if (!(byte & 0x80)) return byte & 0x40 ? value - 2 ** (shift + 7) : value;
    }
    throw new Bad('a number without an end');
  }
  /** Text up to a zero byte. */
  text(): string {
    const end = this.bytes.indexOf(0, this.at);
    if (end < 0 || end - this.at > MAX_TEXT) throw new Bad('a text without an end');
    const text = Buffer.from(this.bytes.subarray(this.at, end)).toString('latin1');
    this.at = end + 1;
    return text;
  }
  piece(count: number): Bytes {
    const from = this.take(count);
    return new Bytes(this.bytes.subarray(from, from + count));
  }
  from(offset: number): Bytes {
    if (!(offset >= 0) || offset > this.size) throw new Bad('a place outside the file');
    return new Bytes(this.bytes.subarray(offset));
  }
}

const EMPTY = new Uint8Array(0);
const AVR = 83;

/** The sections of a 32-bit little-endian ELF file for an AVR chip, by name. A section that is not there is empty. */
export function sectionsOf(file: Uint8Array): (name: string) => Bytes {
  const all = new Bytes(file);
  if (all.size < 52 || all.u32() !== 0x464c457f || all.u8() !== 1 || all.u8() !== 1) throw new Bad('not a 32-bit ELF file');
  all.at = 18;
  if (all.u16() !== AVR) throw new Bad('not a program for an AVR chip');
  all.at = 32;
  const tableAt = all.u32();
  all.at = 46;
  const [entrySize, count, namesIndex] = [all.u16(), all.u16(), all.u16()];
  if (entrySize < 40 || count > 4096 || namesIndex >= count) throw new Bad('a section table we do not read');
  const header = (i: number): { name: number; offset: number; size: number; kind: number } => {
    const entry = all.from(tableAt + i * entrySize);
    const name = entry.u32();
    const kind = entry.u32();
    entry.at = 16;
    return { name, kind, offset: entry.u32(), size: entry.u32() };
  };
  const body = ({ offset, size, kind }: ReturnType<typeof header>): Uint8Array => {
    // Kind 8 has no bytes in the file (.bss).
    if (kind === 8) return EMPTY;
    if (offset + size > file.length) throw new Bad('a section outside the file');
    return file.subarray(offset, offset + size);
  };
  const names = new Bytes(body(header(namesIndex)));
  const found = new Map<string, Uint8Array>();
  for (let i = 0; i < count; i++) {
    const section = header(i);
    found.set(names.from(section.name).text(), body(section));
  }
  return (name) => new Bytes(found.get(name) ?? EMPTY);
}

// DWARF: the numbers of the tags, attributes and forms we use (DWARF 4, section 7).
export const Tag = {
  array: 0x01, klass: 0x02, enumeration: 0x04, parameter: 0x05, block: 0x0b, member: 0x0d, pointer: 0x0f, reference: 0x10, unit: 0x11,
  struct: 0x13, typedef: 0x16, union: 0x17, inheritance: 0x1c, subrange: 0x21, base: 0x24, constant: 0x26, enumerator: 0x28,
  subprogram: 0x2e, variable: 0x34, volatile: 0x35, rvalue: 0x42,
} as const;
export const At = {
  sibling: 0x01, location: 0x02, name: 0x03, byteSize: 0x0b, bitSize: 0x0d, stmtList: 0x10, lowPc: 0x11, highPc: 0x12, compDir: 0x1b, constValue: 0x1c,
  upperBound: 0x2f, origin: 0x31, count: 0x37, memberLocation: 0x38, declFile: 0x3a, declLine: 0x3b, declaration: 0x3c, encoding: 0x3e,
  specification: 0x47, type: 0x49, ranges: 0x55,
} as const;

export interface Attr {
  readonly form: number;
  readonly value: number | string | Uint8Array;
}

export interface Entry {
  readonly offset: number;
  readonly tag: number;
  readonly attrs: ReadonlyMap<number, Attr>;
  readonly children: Entry[];
  readonly parent: Entry | null;
  /** The unit it is in. */
  readonly unit: Entry;
}

/** A number-like value of an attribute, whatever form it has. */
export const numberOf = (entry: Entry, attr: number): number | undefined => {
  const value = entry.attrs.get(attr)?.value;
  return typeof value === 'number' ? value : undefined;
};
export const textOf = (entry: Entry, attr: number): string | undefined => {
  const value = entry.attrs.get(attr)?.value;
  return typeof value === 'string' ? value : undefined;
};
export const blockOf = (entry: Entry, attr: number): Uint8Array | undefined => {
  const value = entry.attrs.get(attr)?.value;
  return value instanceof Uint8Array ? value : undefined;
};

/** Forms whose value says how far something is from somewhere, not where it is. */
export const isOffset = (form: number): boolean => [0x05, 0x06, 0x07, 0x0b, 0x0d, 0x0f].includes(form);

interface Abbrev {
  readonly tag: number;
  readonly children: boolean;
  readonly attrs: readonly (readonly [attr: number, form: number])[];
}

function abbrevsAt(section: Bytes, offset: number): Map<number, Abbrev> {
  const at = section.from(offset);
  const table = new Map<number, Abbrev>();
  for (let code = at.uleb(); code !== 0; code = at.uleb()) {
    const tag = at.uleb();
    const children = at.u8() !== 0;
    const attrs: [number, number][] = [];
    for (;;) {
      const [attr, form] = [at.uleb(), at.uleb()];
      if (attr === 0 && form === 0) break;
      if (attrs.push([attr, form]) > 512) throw new Bad('too many attributes');
    }
    table.set(code, { tag, children, attrs });
    if (table.size > 100_000) throw new Bad('too many kinds of entries');
  }
  return table;
}

/** Every entry of `.debug_info`, by where it starts, and the units (one for each compiled file). */
export function entriesOf(section: (name: string) => Bytes): { readonly units: Entry[]; readonly at: ReadonlyMap<number, Entry> } {
  const info = section('.debug_info');
  const strings = section('.debug_str');
  const abbrevs = new Map<number, Map<number, Abbrev>>();
  const at = new Map<number, Entry>();
  const units: Entry[] = [];
  while (info.left > 0) {
    const start = info.at;
    const length = info.u32();
    if (length >= 0xfffffff0) throw new Bad('64-bit DWARF');
    const unit = info.piece(length);
    const version = unit.u16();
    if (version < 2 || version > 4) throw new Bad(`DWARF version ${version}`);
    const abbrevAt = unit.u32();
    const addressSize = unit.u8();
    if (addressSize !== 2 && addressSize !== 4) throw new Bad('addresses of a size we do not read');
    let table = abbrevs.get(abbrevAt);
    if (!table) abbrevs.set(abbrevAt, (table = abbrevsAt(section('.debug_abbrev'), abbrevAt)));

    const value = (form: number): Attr['value'] => {
      switch (form) {
        case 0x01: return unit.uint(addressSize);
        case 0x03: return unit.piece(unit.u16()).bytes;
        case 0x04: return unit.piece(unit.u32()).bytes;
        case 0x09: case 0x18: return unit.piece(unit.uleb()).bytes;
        case 0x0a: return unit.piece(unit.u8()).bytes;
        case 0x05: return unit.u16();
        case 0x06: case 0x17: return unit.u32();
        case 0x07: case 0x20: return unit.uint(8);
        case 0x0b: case 0x0c: return unit.u8();
        case 0x08: return unit.text();
        case 0x0e: return strings.from(unit.u32()).text();
        case 0x0d: return unit.sleb();
        case 0x0f: return unit.uleb();
        // A place in this unit, kept as a place in the whole section. Four bytes for the length come before the unit.
        case 0x11: return start + unit.u8();
        case 0x12: return start + unit.u16();
        case 0x13: return start + unit.u32();
        case 0x14: return start + unit.uint(8);
        case 0x15: return start + unit.uleb();
        case 0x10: return unit.uint(version === 2 ? addressSize : 4);
        case 0x16: return value(unit.uleb());
        case 0x19: return 1;
        default: throw new Bad(`form ${form}`);
      }
    };

    const open: Entry[] = [];
    let root: Entry | undefined;
    while (unit.left > 0) {
      const offset = start + 4 + unit.at;
      const code = unit.uleb();
      if (code === 0) {
        // The end of a list of children. Padding after the unit's own entry is the same byte.
        open.pop();
        continue;
      }
      const parent = open.at(-1) ?? null;
      const abbrev = table.get(code);
      if (!abbrev) throw new Bad('an entry of an unknown kind');
      const attrs = new Map<number, Attr>();
      for (const [attr, form] of abbrev.attrs) {
        const got = value(form);
        attrs.set(attr, { form: form === 0x16 ? 0 : form, value: got });
      }
      if (!root && abbrev.tag !== Tag.unit) throw new Bad('a unit that does not start with its own entry');
      const unitEntry = (): Entry => root!;
      const entry: Entry = { offset, tag: abbrev.tag, attrs, children: [], parent, get unit() { return unitEntry(); } };
      root ??= entry;
      parent?.children.push(entry);
      at.set(offset, entry);
      if (at.size > MAX_ENTRIES) throw new Bad('too many entries');
      if (abbrev.children && open.push(entry) > 256) throw new Bad('entries nested too deep');
    }
    if (root) units.push(root);
  }
  return { units, at };
}

export interface Row {
  readonly address: number;
  /** The file's full name, or '' when the table does not have it. */
  readonly file: string;
  readonly line: number;
  readonly statement: boolean;
  /** No row: only where the stretch before it ends. */
  readonly end: boolean;
}

const fullName = (folder: string, name: string): string => (name.startsWith('/') || /^[A-Za-z]:[\\/]/.test(name) || !folder ? name : `${folder}/${name}`);

/** The line table of one unit, from `offset` in `.debug_line`: which address belongs to which line, and the unit's files by number. */
export function lineTableAt(section: Bytes, offset: number, folder: string): { readonly rows: Row[]; readonly files: readonly string[] } {
  const all = section.from(offset);
  const length = all.u32();
  if (length >= 0xfffffff0) throw new Bad('64-bit DWARF');
  const unit = all.piece(length);
  const version = unit.u16();
  if (version < 2 || version > 4) throw new Bad(`line table version ${version}`);
  const program = unit.from(unit.at + 4 + unit.u32());
  const step = unit.u8();
  if (version >= 4) unit.u8();
  const statementFirst = unit.u8() !== 0;
  const lineBase = unit.i8();
  const lineRange = unit.u8();
  const firstSpecial = unit.u8();
  if (lineRange === 0 || firstSpecial === 0) throw new Bad('a line table we do not read');
  const lengths = Array.from({ length: firstSpecial - 1 }, () => unit.u8());
  const folders = [folder];
  for (let name = unit.text(); name; name = unit.text()) if (folders.push(fullName(folder, name)) > 10_000) throw new Bad('too many folders');
  const files = [''];
  const addFile = (from: Bytes): boolean => {
    const name = from.text();
    if (!name) return false;
    const inFolder = from.uleb();
    from.uleb();
    from.uleb();
    if (files.push(fullName(folders[inFolder] ?? folder, name)) > 100_000) throw new Bad('too many files');
    return true;
  };
  while (addFile(unit));

  const rows: Row[] = [];
  let [address, file, line, statement] = [0, 1, 1, statementFirst];
  const emit = (end = false): void => {
    if (rows.push({ address, file: files[file] ?? '', line, statement, end }) > MAX_ROWS) throw new Bad('too many lines');
  };
  while (program.left > 0) {
    const op = program.u8();
    if (op >= firstSpecial) {
      const moved = op - firstSpecial;
      address += Math.floor(moved / lineRange) * step;
      line += lineBase + (moved % lineRange);
      emit();
    } else if (op === 0) {
      const size = program.uleb();
      const body = program.piece(size);
      const what = size ? body.u8() : -1;
      if (what === 1) {
        emit(true);
        [address, file, line, statement] = [0, 1, 1, statementFirst];
      } else if (what === 2) address = body.uint(body.left);
      else if (what === 3) addFile(body);
    } else if (op === 1) emit();
    else if (op === 2) address += program.uleb() * step;
    else if (op === 3) line += program.sleb();
    else if (op === 4) file = program.uleb();
    else if (op === 6) statement = !statement;
    else if (op === 8) address += Math.floor((255 - firstSpecial) / lineRange) * step;
    else if (op === 9) address += program.u16();
    else for (let i = 0; i < (lengths[op - 1] ?? 0); i++) program.uleb();
  }
  return { rows, files };
}

/** One stretch of the program in which the way back to the caller is found the same way. See `DebugUnwind` in the contract. */
export interface FrameRow {
  readonly from: number;
  readonly to: number;
  readonly register: number;
  readonly offset: number;
  readonly saved: readonly (readonly [number, number])[];
}

interface FrameState {
  register: number;
  offset: number;
  /** Where each register lies, counted from the frame's base. */
  saved: Map<number, number>;
}

/** The AVR's stack pointer and its program counter, as DWARF numbers them. */
const [STACK, COUNTER] = [32, 36];

/** `.debug_frame`: for every function with code, how to find its caller at each of its instructions. */
export function framesOf(section: Bytes): FrameRow[] {
  const rows: FrameRow[] = [];
  const commons = new Map<number, { codeStep: number; dataStep: number; start: Bytes } | null>();
  const common = (offset: number): { codeStep: number; dataStep: number; start: Bytes } | null => {
    if (commons.has(offset)) return commons.get(offset)!;
    const all = section.from(offset);
    const body = all.piece(all.u32());
    let found: { codeStep: number; dataStep: number; start: Bytes } | null = null;
    if (body.u32() === 0xffffffff) {
      const version = body.u8();
      // With extra data of some kind we cannot tell what follows.
      if (body.text() === '' && (version === 1 || version === 3 || version === 4)) {
        if (version === 4) body.at += 2;
        const codeStep = body.uleb();
        const dataStep = body.sleb();
        if (version === 1) body.u8();
        else body.uleb();
        found = { codeStep, dataStep, start: body.from(body.at) };
      }
    }
    commons.set(offset, found);
    return found;
  };

  /** Runs the instructions that say how the frame changes. False: something in them we do not know. */
  const run = (code: Bytes, state: FrameState, first: FrameState | null, steps: { codeStep: number; dataStep: number }, moved: (by: number) => void): boolean => {
    const kept: FrameState[] = [];
    while (code.left > 0) {
      const op = code.u8();
      const low = op & 0x3f;
      const restore = (register: number): void => {
        const was = first?.saved.get(register);
        if (was === undefined) state.saved.delete(register);
        else state.saved.set(register, was);
      };
      if (op >> 6 === 1) moved(low * steps.codeStep);
      else if (op >> 6 === 2) state.saved.set(low, code.uleb() * steps.dataStep);
      else if (op >> 6 === 3) restore(low);
      else if (op === 0x00) continue;
      else if (op === 0x02) moved(code.u8() * steps.codeStep);
      else if (op === 0x03) moved(code.u16() * steps.codeStep);
      else if (op === 0x04) moved(code.u32() * steps.codeStep);
      else if (op === 0x05) state.saved.set(code.uleb(), code.uleb() * steps.dataStep);
      else if (op === 0x06) restore(code.uleb());
      else if (op === 0x07 || op === 0x08) state.saved.delete(code.uleb());
      else if (op === 0x0a) kept.push({ ...state, saved: new Map(state.saved) });
      else if (op === 0x0b) {
        const was = kept.pop();
        if (!was) return false;
        Object.assign(state, was);
      } else if (op === 0x0c) [state.register, state.offset] = [code.uleb(), code.uleb()];
      else if (op === 0x0d) state.register = code.uleb();
      else if (op === 0x0e) state.offset = code.uleb();
      else if (op === 0x11) state.saved.set(code.uleb(), code.sleb() * steps.dataStep);
      else if (op === 0x12) [state.register, state.offset] = [code.uleb(), code.sleb() * steps.dataStep];
      else if (op === 0x13) state.offset = code.sleb() * steps.dataStep;
      else if (op === 0x2e) code.uleb();
      else return false;
      if (kept.length > 64 || state.saved.size > 64) return false;
    }
    return true;
  };

  while (section.left >= 8) {
    const length = section.u32();
    if (length < 12) {
      section.piece(length);
      continue;
    }
    const body = section.piece(length);
    const id = body.u32();
    if (id === 0xffffffff) continue;
    const shared = common(id);
    const from = body.u32();
    const size = body.u32();
    // A function the linker left out has no place: it is said to be at 0 and to be empty.
    if (!shared || size === 0) continue;
    const state: FrameState = { register: -1, offset: 0, saved: new Map() };
    if (!run(shared.start.from(0), state, null, shared, () => {})) continue;
    const first: FrameState = { ...state, saved: new Map(state.saved) };
    const mine: FrameRow[] = [];
    let at = from;
    const emit = (to: number): void => {
      // Only where the address to go back to lies just below the base, which is how avr-gcc does it.
      const usable = (state.register === STACK || state.register === 28) && state.saved.get(COUNTER) === -1 && to > at;
      if (usable) mine.push({ from: at, to, register: state.register, offset: state.offset, saved: [...state.saved].filter(([register]) => register < 32) });
      at = to;
    };
    const fine = run(body, state, first, shared, (by) => emit(Math.min(from + size, at + by)));
    if (!fine) continue;
    emit(from + size);
    rows.push(...mine);
    if (rows.length > MAX_ROWS) throw new Bad('too many frames');
  }
  return rows.sort((a, b) => a.from - b.from);
}

/** `.debug_ranges` from `offset`: the stretches of a block that is in several pieces. */
export function rangesAt(section: Bytes, offset: number, base: number): [number, number][] {
  const at = section.from(offset);
  const ranges: [number, number][] = [];
  for (;;) {
    const [from, to] = [at.u32(), at.u32()];
    if (from === 0 && to === 0) return ranges;
    if (from === 0xffffffff) base = to;
    else if (to > from && ranges.push([base + from, base + to]) > 4096) throw new Bad('too many stretches');
  }
}
