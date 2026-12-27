// The named commands. Each looks at the circuit or the code and answers with the changes to make; none changes anything itself.
// Undo needs no code here: a change holds what was there before and after.
import type { BenchPlace, Circuit, End, Junction, Part, Point, Probe, PropValue, Sketch, Turn, Wire } from '@anu/contract';
import { accepts, isPinEnd } from '@anu/contract';
import { benchPlaceOf } from './bench.ts';
import { elbow, wirePath, type DefOf } from './geometry.ts';
import { isId, type MakeId } from './ids.ts';
import { byName, isSketchName, isTakenName, MAIN_FILES, mainOf, sketchSizeProblem, utf8Bytes } from './sketch.ts';

export interface Tables {
  parts: Part;
  wires: Wire;
  junctions: Junction;
  probes: Probe;
  /** Where the user put a part on the breadboard. Its `id` in a change is the part's. */
  bench: BenchPlace;
}
export type Table = keyof Tables;
/** The tables whose items have an ID of their own. */
export const TABLES = ['parts', 'wires', 'junctions', 'probes'] as const satisfies readonly Table[];

export type CircuitChange = {
  [T in Table]: { readonly table: T; readonly id: string; readonly before: Tables[T] | undefined; readonly after: Tables[T] | undefined };
}[Table];
/** A code file that was added, changed or removed. `id` is its name. An empty text is a file too: only `undefined` means "not there". */
export interface FileChange {
  readonly table: 'sketch';
  readonly id: string;
  readonly before: string | undefined;
  readonly after: string | undefined;
}
export type Change = CircuitChange | FileChange;

/** Where the user lets go of a wire: on something, on the middle of a wire, or on empty paper. */
export type Target = End | { readonly wire: string; readonly at: Point } | { readonly at: Point };

export interface Clip {
  readonly parts: readonly Part[];
  readonly wires: readonly Wire[];
  readonly junctions: readonly Junction[];
}

export type CircuitCommand =
  | { readonly do: 'add-part'; readonly type: string; readonly at: Point; readonly turn?: Turn; readonly props?: Part['props']; readonly id?: string }
  | { readonly do: 'move'; readonly ids: readonly string[]; readonly by: Point }
  | { readonly do: 'turn'; readonly ids: readonly string[] }
  | { readonly do: 'mirror'; readonly ids: readonly string[] }
  | { readonly do: 'set-prop'; readonly part: string; readonly key: string; readonly value: PropValue }
  | { readonly do: 'set-label'; readonly part: string; readonly label: string }
  | { readonly do: 'add-wire'; readonly from: Target; readonly to: Target; readonly bends?: readonly Point[] }
  | { readonly do: 'set-bends'; readonly wire: string; readonly bends: readonly Point[] }
  | { readonly do: 'delete'; readonly ids: readonly string[] }
  | { readonly do: 'paste'; readonly clip: Clip; readonly by: Point }
  | { readonly do: 'set-probe'; readonly channel: 1 | 2; readonly at: End | null }
  /** Puts a part where the user wants it on the breadboard. `null`: back to where Anu would put it. It never changes what is joined to what. */
  | { readonly do: 'place-on-bench'; readonly part: string; readonly place: BenchPlace | null }
  /** Every part back to where Anu would put it. */
  | { readonly do: 'tidy-bench' };

/** The code. The main file (see `MAIN_FILES`) comes first and goes last, and keeps its name. */
export type FileCommand =
  | { readonly do: 'add-file'; readonly name: string; readonly text?: string }
  | { readonly do: 'set-file'; readonly name: string; readonly text: string }
  | { readonly do: 'rename-file'; readonly name: string; readonly to: string }
  | { readonly do: 'delete-file'; readonly name: string };

export type Command = CircuitCommand | FileCommand;

const FILE_COMMANDS: readonly string[] = ['add-file', 'set-file', 'rename-file', 'delete-file'] satisfies readonly FileCommand['do'][];
export const isFileCommand = (command: Command): command is FileCommand => FILE_COMMANDS.includes(command.do);

/** A command that cannot be done. The text is for the user. */
export class Refused extends Error {}

/** Nothing is ever placed further out than this, so positions stay exact and a stray value cannot lose the view. */
export const PAPER = 10_000;
export const MAX_ITEMS = 20_000;
export const MAX_LABEL = 40;

/** Collects changes on top of a circuit. Reads see the changes made so far. */
class Draft {
  private readonly changes = new Map<string, { table: Table; id: string; before: unknown; after: unknown }>();
  readonly circuit: Circuit;
  readonly defOf: DefOf;
  private readonly makeId: MakeId;

  constructor(circuit: Circuit, defOf: DefOf, makeId: MakeId) {
    this.circuit = circuit;
    this.defOf = defOf;
    this.makeId = makeId;
  }

  get<T extends Table>(table: T, id: string): Tables[T] | undefined {
    const change = this.changes.get(`${table} ${id}`);
    return (change ? change.after : this.circuit[table].get(id)) as Tables[T] | undefined;
  }

  all<T extends Table>(table: T): Tables[T][] {
    const seen = new Map<string, unknown>(this.circuit[table]);
    for (const c of this.changes.values()) if (c.table === table) c.after ? seen.set(c.id, c.after) : seen.delete(c.id);
    return [...seen.values()] as Tables[T][];
  }

  put<T extends Table>(table: T, id: string, after: Tables[T] | undefined): void {
    const key = `${table} ${id}`;
    const old = this.changes.get(key);
    this.changes.set(key, { table, id, before: old ? old.before : this.circuit[table].get(id), after });
  }

  /** Unique in the whole project, so an ID alone says what is meant. */
  id(wanted?: string): string {
    const taken = (id: string): boolean => TABLES.some((t) => this.circuit[t].has(id) || this.get(t, id));
    // One that a saved file could not hold would be lost when the project is opened again.
    if (isId(wanted) && !taken(wanted)) return wanted;
    let id = this.makeId();
    while (taken(id)) id = this.makeId();
    return id;
  }

  /** The circuit with the changes so far, for looking up positions. */
  now(): Circuit {
    return applyChanges(this.circuit, this.done());
  }

  done(): CircuitChange[] {
    return [...this.changes.values()].filter((c) => c.before !== c.after) as CircuitChange[];
  }
}

/** Changes to the code are left out: they belong to `applySketch`. A circuit that nothing touched is given back as it is. */
export function applyChanges(circuit: Circuit, changes: readonly Change[], way: 'after' | 'before' = 'after'): Circuit {
  const next: Record<string, Map<string, unknown>> = {};
  for (const c of changes) {
    if (c.table === 'sketch') continue;
    const table = (next[c.table] ??= new Map<string, unknown>(circuit[c.table]));
    if (c[way]) table.set(c.id, c[way]);
    else table.delete(c.id);
  }
  return Object.keys(next).length ? { ...circuit, ...next } : circuit;
}

const add = (a: Point, b: Point): Point => ({ x: a.x + b.x, y: a.y + b.y });

function onPaper(p: Point): Point {
  if (!Number.isSafeInteger(p.x) || !Number.isSafeInteger(p.y)) throw new Refused('Positions must be whole grid squares.');
  if (Math.abs(p.x) > PAPER || Math.abs(p.y) > PAPER) throw new Refused('That is off the edge of the page.');
  return p;
}

const sameEnd = (a: End, b: End): boolean =>
  isPinEnd(a) ? isPinEnd(b) && a.part === b.part && a.pin === b.pin : !isPinEnd(b) && a.junction === b.junction;

export const endKey = (end: End): string => (isPinEnd(end) ? `${end.part}.${end.pin}` : `#${end.junction}`);

function checkEnd(d: Draft, end: End): End {
  if (!isPinEnd(end)) {
    if (!d.get('junctions', end.junction)) throw new Refused('That connection is no longer there.');
    return { junction: end.junction };
  }
  const part = d.get('parts', end.part);
  if (!part || !d.defOf(part.type)?.pins.some((p) => p.id === end.pin)) throw new Refused('That pin is no longer there.');
  return { part: end.part, pin: end.pin };
}

/** Cuts a wire at a point and puts a junction there. */
function split(d: Draft, wireId: string, at: Point): End {
  const wire = d.get('wires', wireId);
  if (!wire) throw new Refused('That wire is no longer there.');
  const path = wirePath(d.now(), d.defOf, wire);
  const cut = path.findIndex((p, i) => {
    const q = path[i + 1];
    if (!q) return false;
    return (
      (p.x === q.x && at.x === p.x && at.y >= Math.min(p.y, q.y) && at.y <= Math.max(p.y, q.y)) ||
      (p.y === q.y && at.y === p.y && at.x >= Math.min(p.x, q.x) && at.x <= Math.max(p.x, q.x))
    );
  });
  if (cut < 0) throw new Refused('That point is not on the wire.');
  const [first, last] = [path[0]!, path.at(-1)!];
  if (first.x === at.x && first.y === at.y) return wire.a;
  if (last.x === at.x && last.y === at.y) return wire.b;
  const junction = d.id();
  d.put('junctions', junction, { id: junction, x: at.x, y: at.y });
  // The old wire keeps its ID and its first half.
  const other = d.id();
  const trim = (points: Point[]): Point[] => points.filter((p) => p.x !== at.x || p.y !== at.y);
  d.put('wires', other, { id: other, a: { junction }, b: wire.b, bends: trim(path.slice(cut + 1, -1)) });
  d.put('wires', wire.id, { ...wire, b: { junction }, bends: trim(path.slice(1, cut + 1)) });
  return { junction };
}

function land(d: Draft, target: Target): End {
  if ('wire' in target) return split(d, target.wire, onPaper(target.at));
  if (!('at' in target)) return checkEnd(d, target);
  const at = onPaper(target.at);
  const id = d.id();
  d.put('junctions', id, { id, x: at.x, y: at.y });
  return { junction: id };
}

/** After wires went away: removes junctions nothing uses, and joins two wires that met at one for no reason. */
function tidy(d: Draft, near: ReadonlySet<string>): void {
  for (const id of near) {
    const junction = d.get('junctions', id);
    if (!junction) continue;
    const at: End = { junction: id };
    const wires = d.all('wires').filter((w) => sameEnd(w.a, at) || sameEnd(w.b, at));
    const probed = d.all('probes').some((p) => sameEnd(p.at, at));
    if (wires.length === 0) {
      for (const p of d.all('probes')) if (sameEnd(p.at, at)) d.put('probes', p.id, undefined);
      d.put('junctions', id, undefined);
    } else if (wires.length === 2 && !probed) {
      const [w1, w2] = wires as [Wire, Wire];
      const first = sameEnd(w1.b, at) ? w1 : { ...w1, a: w1.b, b: w1.a, bends: [...w1.bends].reverse() };
      const second = sameEnd(w2.a, at) ? w2 : { ...w2, a: w2.b, b: w2.a, bends: [...w2.bends].reverse() };
      // A loop back to the same place would join nothing.
      if (sameEnd(first.a, second.b) || sameEnd(first.a, at) || sameEnd(second.b, at)) continue;
      const now = d.now();
      const path = [...wirePath(now, d.defOf, first), ...wirePath(now, d.defOf, second)];
      d.put('wires', first.id, { ...first, b: second.b, bends: elbow(path).slice(1, -1) });
      d.put('wires', second.id, undefined);
      d.put('junctions', id, undefined);
    }
  }
}

function remove(d: Draft, ids: readonly string[]): void {
  const gone = new Set(ids);
  const near = new Set<string>();
  const lost = (end: End): boolean => gone.has(isPinEnd(end) ? end.part : end.junction);
  for (const w of d.all('wires')) {
    if (!gone.has(w.id) && !lost(w.a) && !lost(w.b)) continue;
    d.put('wires', w.id, undefined);
    for (const end of [w.a, w.b]) if (!isPinEnd(end)) near.add(end.junction);
  }
  for (const p of d.all('probes')) if (gone.has(p.id) || lost(p.at)) d.put('probes', p.id, undefined);
  for (const id of gone) {
    if (d.get('bench', id)) d.put('bench', id, undefined);
    if (d.get('parts', id)) d.put('parts', id, undefined);
    if (d.get('junctions', id)) d.put('junctions', id, undefined);
  }
  tidy(d, near);
}

/** Gives out names that nobody has. Looks through the circuit once, however many parts are added. */
function namer(d: Draft): (prefix: string, wanted?: string) => string {
  const taken = new Set(d.all('parts').map((p) => p.label));
  const highest = new Map<string, number>();
  const numberOf = (label: string, prefix: string): number => {
    const number = label.startsWith(prefix) ? label.slice(prefix.length) : '';
    return /^\d{1,6}$/.test(number) ? Number(number) : 0;
  };
  return (prefix, wanted) => {
    let label = wanted;
    if (label === undefined || taken.has(label)) {
      let top = highest.get(prefix) ?? 0;
      if (!highest.has(prefix)) for (const l of taken) top = Math.max(top, numberOf(l, prefix));
      highest.set(prefix, top);
      label = `${prefix}${top + 1}`;
    }
    taken.add(label);
    for (const [p, top] of highest) highest.set(p, Math.max(top, numberOf(label, p)));
    return label;
  };
}

/** The highest number a part has in the order they were added. */
const lastMade = (d: Draft): number => d.all('parts').reduce((most, p) => Math.max(most, p.made ?? 0), 0);

function checkProps(d: Draft, type: string, props: Part['props']): Part['props'] {
  const def = d.defOf(type);
  for (const [key, value] of Object.entries(props)) {
    const prop = def?.props.find((p) => p.key === key);
    if (!prop || !accepts(prop, value)) throw new Refused(prop ? refusal(prop.label, prop) : 'This part has no such value.');
  }
  return { ...props };
}

const refusal = (label: string, prop: { kind: string; min?: number; max?: number; unit?: string }): string =>
  prop.kind === 'number' ? `${label} must be from ${prop.min} to ${prop.max} ${prop.unit}.`.replace(' .', '.') : `${label} cannot be set to that.`;

/** Every part and junction that a selection moves, and the wires that move whole because both their ends do. */
function moving(d: Draft, ids: readonly string[]): { things: Set<string>; wires: Wire[] } {
  const things = new Set(ids.filter((id) => d.get('parts', id) || d.get('junctions', id)));
  // Picking up a wire takes its junctions along; a pin stays on its part.
  for (const id of ids) {
    const wire = d.get('wires', id);
    if (wire) for (const end of [wire.a, wire.b]) if (!isPinEnd(end)) things.add(end.junction);
  }
  const has = (end: End): boolean => things.has(isPinEnd(end) ? end.part : end.junction);
  return { things, wires: d.all('wires').filter((w) => (has(w.a) && has(w.b)) || (ids.includes(w.id) && w.bends.length > 0)) };
}

/** Turns or mirrors a selection as one piece, round its middle. */
function transform(d: Draft, ids: readonly string[], how: 'turn' | 'mirror'): void {
  const { things, wires } = moving(d, ids);
  const items = [...things].map((id) => (d.get('parts', id) ?? d.get('junctions', id))!);
  if (!items.length) return;
  // Twice the middle, so that a middle between two squares is still a whole number.
  const sum = (axis: 'x' | 'y'): number => {
    const all = items.map((i) => i[axis]);
    return Math.min(...all) + Math.max(...all);
  };
  let [sx, sy] = [sum('x'), sum('y')];
  // A turn round a point that is half a square off in one direction only would miss the grid. These two nudges undo
  // each other, so turning a selection again and again does not make it wander.
  if (how === 'turn' && (sx - sy) % 2) sx += sx % 2 ? -1 : 1;
  const spin = (p: Point): Point => onPaper(how === 'turn' ? { x: (sx + sy) / 2 - p.y, y: (sy - sx) / 2 + p.x } : { x: sx - p.x, y: p.y });
  for (const id of things) {
    const part = d.get('parts', id);
    // Mirroring on the page turns a quarter-turned part the other way.
    if (part && how === 'turn') d.put('parts', id, { ...part, ...spin(part), turn: ((part.turn + 1) % 4) as Turn });
    else if (part) d.put('parts', id, { ...part, ...spin(part), mirror: !part.mirror, turn: ((4 - part.turn) % 4) as Turn });
    const junction = d.get('junctions', id);
    if (junction) d.put('junctions', id, { ...junction, ...spin(junction) });
  }
  for (const w of wires) if (w.bends.length) d.put('wires', w.id, { ...w, bends: w.bends.map(spin) });
}

/** Works out what a command changes in the circuit. Throws `Refused` when it cannot be done. */
export function plan(circuit: Circuit, command: Command, defOf: DefOf, makeId: MakeId): CircuitChange[] {
  // A command for the code changes nothing here: see `planFile`.
  if (isFileCommand(command)) return [];
  const d = new Draft(circuit, defOf, makeId);
  switch (command.do) {
    case 'add-part': {
      const def = defOf(command.type);
      if (!def) throw new Refused(`There is no part called "${command.type}".`);
      const { x, y } = onPaper(command.at);
      const id = d.id(command.id);
      const props = checkProps(d, command.type, command.props ?? {});
      d.put('parts', id, { id, type: def.type, x, y, turn: command.turn ?? 0, mirror: false, label: namer(d)(def.prefix), props, made: lastMade(d) + 1 });
      break;
    }
    case 'move': {
      if (!command.by.x && !command.by.y) break;
      const { things, wires } = moving(d, command.ids);
      for (const id of things) {
        const part = d.get('parts', id);
        if (part) d.put('parts', id, { ...part, ...onPaper(add(part, command.by)) });
        const junction = d.get('junctions', id);
        if (junction) d.put('junctions', id, { ...junction, ...onPaper(add(junction, command.by)) });
      }
      for (const w of wires) if (w.bends.length) d.put('wires', w.id, { ...w, bends: w.bends.map((p) => onPaper(add(p, command.by))) });
      break;
    }
    case 'turn':
    case 'mirror':
      transform(d, command.ids, command.do);
      break;
    case 'set-prop': {
      const part = d.get('parts', command.part);
      if (!part) throw new Refused('That part is no longer there.');
      if (Object.hasOwn(part.props, command.key) && part.props[command.key] === command.value) break;
      checkProps(d, part.type, { [command.key]: command.value });
      d.put('parts', part.id, { ...part, props: { ...part.props, [command.key]: command.value } });
      break;
    }
    case 'set-label': {
      const part = d.get('parts', command.part);
      if (!part) throw new Refused('That part is no longer there.');
      const label = command.label.trim();
      if (!label || label.length > MAX_LABEL) throw new Refused(`A name needs 1 to ${MAX_LABEL} characters.`);
      if (d.all('parts').some((p) => p.id !== part.id && p.label === label)) throw new Refused(`Another part is already called ${label}.`);
      if (label !== part.label) d.put('parts', part.id, { ...part, label });
      break;
    }
    case 'add-wire': {
      const { from, to } = command;
      // Checked first: cutting the wire at one place would move the other place to a new wire.
      if ('wire' in from && 'wire' in to && from.wire === to.wire) throw new Refused('Both ends are on the same wire.');
      const a = land(d, from);
      const b = land(d, to);
      if (sameEnd(a, b)) throw new Refused('A wire has to go somewhere else.');
      const same = d.all('wires').some((w) => (sameEnd(w.a, a) && sameEnd(w.b, b)) || (sameEnd(w.a, b) && sameEnd(w.b, a)));
      if (same) throw new Refused('These are already joined by a wire.');
      const id = d.id();
      d.put('wires', id, { id, a, b, bends: (command.bends ?? []).map(({ x, y }) => onPaper({ x, y })) });
      break;
    }
    case 'set-bends': {
      const wire = d.get('wires', command.wire);
      if (!wire) throw new Refused('That wire is no longer there.');
      d.put('wires', wire.id, { ...wire, bends: command.bends.map(({ x, y }) => onPaper({ x, y })) });
      break;
    }
    case 'delete':
      remove(d, command.ids);
      break;
    case 'paste': {
      const ids = new Map<string, string>();
      const fresh = (old: string): string => {
        const id = d.id();
        ids.set(old, id);
        return id;
      };
      const name = namer(d);
      let made = lastMade(d);
      for (const part of command.clip.parts) {
        const def = defOf(part.type);
        if (!def) throw new Refused(`There is no part called "${part.type}".`);
        const id = fresh(part.id);
        const label = name(def.prefix, part.label);
        // Values this version does not know come along untouched; the ones it knows must be right.
        checkProps(d, part.type, Object.fromEntries(Object.entries(part.props).filter(([key]) => def.props.some((p) => p.key === key))));
        d.put('parts', id, { ...part, ...onPaper(add(part, command.by)), id, label, made: ++made });
      }
      for (const j of command.clip.junctions) {
        const id = fresh(j.id);
        d.put('junctions', id, { ...j, ...onPaper(add(j, command.by)), id });
      }
      for (const w of command.clip.wires) {
        const [a, b] = [w.a, w.b].map((end): End => {
          const id = ids.get(isPinEnd(end) ? end.part : end.junction) ?? '';
          return checkEnd(d, isPinEnd(end) ? { part: id, pin: end.pin } : { junction: id });
        }) as [End, End];
        const id = d.id();
        d.put('wires', id, { ...w, id, a, b, bends: w.bends.map((p) => onPaper(add(p, command.by))) });
      }
      break;
    }
    case 'set-probe': {
      const old = d.all('probes').find((p) => p.channel === command.channel);
      const at = command.at && checkEnd(d, command.at);
      if (old && at && sameEnd(old.at, at)) break;
      if (old) d.put('probes', old.id, at ? { ...old, at } : undefined);
      else if (at) {
        const id = d.id();
        d.put('probes', id, { id, channel: command.channel, at });
      }
      break;
    }
    case 'place-on-bench': {
      if (!d.get('parts', command.part)) throw new Refused('That part is no longer there.');
      const place = command.place === null ? undefined : benchPlaceOf(command.place);
      if (command.place !== null && !place) throw new Refused('That is not a place on the breadboard.');
      const old = d.get('bench', command.part);
      if (JSON.stringify(old) !== JSON.stringify(place)) d.put('bench', command.part, place);
      break;
    }
    case 'tidy-bench':
      for (const id of circuit.bench.keys()) d.put('bench', id, undefined);
      break;
  }
  const changes = d.done();
  const grown = changes.filter((c) => !c.before).length - changes.filter((c) => !c.after).length;
  if (grown > 0 && TABLES.reduce((n, t) => n + circuit[t].size, grown) > MAX_ITEMS) throw new Refused('This circuit is as big as Anu allows.');
  return changes;
}

const NAME_RULE = 'A file name needs letters, digits, “_”, “-” or “.”, must end in .ino, .h, .c, .cpp, .S, .py or .rs, and can be 63 characters long at most.';

/** Works out what a command changes in the code. Throws `Refused` when it cannot be done. */
export function planFile(sketch: Sketch, command: FileCommand): FileChange[] {
  const changes: FileChange[] = [];
  const put = (id: string, after: string | undefined): void => void changes.push({ table: 'sketch', id, before: sketch.get(id), after });
  const textOf = (name: unknown): string => {
    const text = typeof name === 'string' ? sketch.get(name) : undefined;
    if (text === undefined) throw new Refused('That file is no longer there.');
    return text;
  };
  /** A new name that is allowed and free. Windows and macOS take “Blink.h” and “blink.h” for the same file, so we do too. */
  const free = (name: unknown, except?: string): string => {
    if (!isSketchName(name)) throw new Refused(typeof name === 'string' && isTakenName(name) ? `The name ${name} is kept for Windows or for the build itself. Choose another one.` : NAME_RULE);
    const twin = [...sketch.keys()].find((other) => other !== except && other.toLowerCase() === name.toLowerCase());
    if (twin !== undefined) throw new Refused(`There is already a file called ${twin}.`);
    return name;
  };
  const main = mainOf(sketch.keys());
  const text = (value: unknown): string => {
    if (typeof value !== 'string') throw new Refused('Code has to be text.');
    return value;
  };
  switch (command.do) {
    case 'add-file': {
      const name = free(command.name);
      if (!mainOf([...sketch.keys(), name])) throw new Refused(`The first code file has to be the main file: ${MAIN_FILES.join(', ')}.`);
      if (main !== undefined && mainOf([...sketch.keys(), name]) !== main) throw new Refused(`This program begins with ${main}. ${name} would take its place, so choose another name.`);
      put(name, text(command.text ?? ''));
      break;
    }
    case 'set-file':
      if (textOf(command.name) !== command.text) put(command.name, text(command.text));
      break;
    case 'rename-file': {
      const old = textOf(command.name);
      if (command.to === command.name) break;
      if (command.name === main) throw new Refused(`${main} is the main file and keeps its name.`);
      const to = free(command.to, command.name);
      if (main !== undefined && mainOf([...sketch.keys(), to]) !== main) throw new Refused(`This program begins with ${main}. ${to} would take its place, so choose another name.`);
      put(command.name, undefined);
      put(to, old);
      break;
    }
    case 'delete-file':
      textOf(command.name);
      if (command.name === main && sketch.size > 1) throw new Refused(`${main} is the main file. Delete the other files first.`);
      put(command.name, undefined);
      break;
  }
  // Taking a file away can break no limit, so it is always possible.
  if (changes.some((c) => c.after !== undefined)) {
    const problem = sketchSizeProblem([...applySketch(sketch, changes)].map(([name, code]) => [name, utf8Bytes(code)]));
    if (problem) throw new Refused(problem);
  }
  return changes;
}

/** The code after some changes, sorted by name. Changes to the circuit are left out, and code that nothing touched is given back as it is. */
export function applySketch(sketch: Sketch, changes: readonly Change[]): Sketch {
  let next: Map<string, string> | undefined;
  for (const c of changes) {
    if (c.table !== 'sketch') continue;
    next ??= new Map(sketch);
    if (c.after === undefined) next.delete(c.id);
    else next.set(c.id, c.after);
  }
  return next ? new Map([...next].sort(byName)) : sketch;
}

/** What `copy` takes: the picked parts, and the wires that lie fully between them. */
export function clipOf(circuit: Circuit, ids: ReadonlySet<string>): Clip {
  const parts = [...circuit.parts.values()].filter((p) => ids.has(p.id));
  const wires = [...circuit.wires.values()];
  const junctionsOf = new Map<string, Wire[]>();
  for (const w of wires) for (const e of [w.a, w.b]) if (!isPinEnd(e)) (junctionsOf.get(e.junction) ?? junctionsOf.set(e.junction, []).get(e.junction)!).push(w);
  const inside = (id: string): boolean => ids.has(id) || (junctionsOf.get(id) ?? []).some((w) => ids.has(w.id));
  const has = (e: End): boolean => (isPinEnd(e) ? ids.has(e.part) : inside(e.junction));
  const taken = wires.filter((w) => has(w.a) && has(w.b));
  const used = new Set(taken.flatMap((w) => [w.a, w.b]).flatMap((e) => (isPinEnd(e) ? [] : [e.junction])));
  return { parts, wires: taken, junctions: [...circuit.junctions.values()].filter((j) => used.has(j.id)) };
}

