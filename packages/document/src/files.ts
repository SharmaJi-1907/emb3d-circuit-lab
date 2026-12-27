// A project as text files. The promise: a project saved by any released version opens in every later one.
//
//   anu.json      what this folder is, and the project's name
//   circuit.json  parts, wires, junctions and probes, and where the user put parts on the breadboard
//   sketch/       the code, as the ordinary files it is: sketch.ino or another main file, and what belongs to it
//
// One item on each line, sorted by ID, so changing one part changes one line.
// Anything we do not know is kept and written back: a newer Anu may have put it there.
import type { BenchPlace, Circuit, End, Junction, Part, Point, Probe, Project, ProjectFiles, Sketch, Wire } from '@anu/contract';
import { accepts, isPinEnd } from '@anu/contract';
import { benchPlaceOf } from './bench.ts';
import { MAX_ITEMS, MAX_LABEL, PAPER, type Clip } from './edits.ts';
import type { DefOf } from './geometry.ts';
import { isId, makeId } from './ids.ts';
import { byName, mainOf, MAIN_SKETCH, needsVersion2, SKETCH_FOLDER, sketchNameOf, sketchPath, sketchSizeProblem, utf8Bytes } from './sketch.ts';

export const FORMAT = 'anu-project';
export const FORMAT_VERSION = 2;
/**
 * The version a project is written as. Most are still version 1, which every Anu reads. One with code that version 1
 * did not know is version 2, so that an older Anu shows it without saving over it.
 */
const versionFor = (sketch: Sketch): number => (needsVersion2(sketch.keys()) ? 2 : 1);
export const PROJECT_FILE = 'anu.json';
export const CIRCUIT_FILE = 'circuit.json';

type Json = Record<string, unknown>;

/**
 * Steps from one version to the next: `migrations[0]` turns version 1 into 2. Never remove one.
 * Version 2 only allows more kinds of code files, so nothing has to be changed.
 */
const migrations: readonly ((files: Record<string, Json>) => Record<string, Json>)[] = [(files) => files];

/** What was in the files that this version does not know. Give it back to `filesOf`. */
export interface Unknown {
  readonly files: Readonly<Record<string, Json>>;
}

export interface Opened {
  readonly project: Project;
  readonly unknown: Unknown;
  /** Made by a newer Anu that says we would damage it. Show it, but do not save over it. */
  readonly readOnly: boolean;
  /** What was wrong and left out, in plain words. */
  readonly problems: readonly string[];
}

/** The files cannot be opened at all. The text is for the user. */
export class BadProject extends Error {}

const isObject = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v);
const isVersion = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) >= 1;
const isPlace = (v: unknown): v is Point =>
  isObject(v) && [v.x, v.y].every((n) => Number.isSafeInteger(n) && Math.abs(n as number) <= PAPER);

/** Nothing Anu writes is nested more than a few levels. Far deeper data could be read but never written back. */
const MAX_DEPTH = 100;
const tooDeep = (v: unknown, left: number): boolean => typeof v === 'object' && v !== null && (left === 0 || Object.values(v).some((inner) => tooDeep(inner, left - 1)));

function read(files: ProjectFiles, name: string): Json {
  const text = files[name];
  if (text === undefined) throw new BadProject(`This folder has no ${name}.`);
  let json: unknown;
  try {
    // Some editors put an invisible mark at the start of a file.
    json = JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch {
    throw new BadProject(`${name} is damaged: it is not valid JSON.`);
  }
  if (!isObject(json) || tooDeep(json, MAX_DEPTH)) throw new BadProject(`${name} is damaged.`);
  if (!isVersion(json.formatVersion) || !isVersion(json.minReaderVersion)) throw new BadProject(`${name} does not say which version it is.`);
  return json;
}

export function openFiles(files: ProjectFiles, defOf: DefOf): Opened {
  let raw: Record<string, Json> = { [PROJECT_FILE]: read(files, PROJECT_FILE), [CIRCUIT_FILE]: read(files, CIRCUIT_FILE) };
  if (raw[PROJECT_FILE]!.format !== FORMAT) throw new BadProject(`${PROJECT_FILE} is not an Anu project.`);
  const version = Math.min(...Object.values(raw).map((f) => f.formatVersion as number));
  for (const step of migrations.slice(version - 1)) raw = step(raw);
  const [head, body] = [raw[PROJECT_FILE]!, raw[CIRCUIT_FILE]!];
  const problems: string[] = [];
  const { circuit } = readItems(body, defOf, problems);
  const sketch = readSketch(files, problems);
  const { format: _f, formatVersion: v1, minReaderVersion: m1, id, name, ...restHead } = head;
  const { formatVersion: v2, minReaderVersion: m2, parts: _p, wires: _w, junctions: _j, probes: _q, bench: _b, ...restBody } = body;
  // A newer file keeps its own version numbers when it is written back, since what makes it newer is kept too.
  const versions = (v: unknown, m: unknown): Json => ((v as number) > FORMAT_VERSION ? { formatVersion: v, minReaderVersion: m } : {});
  return {
    project: {
      id: isId(id) ? id : makeId(),
      name: typeof name === 'string' && name.trim() ? name.trim().slice(0, 200) : 'Untitled',
      circuit,
      sketch,
    },
    unknown: { files: { [PROJECT_FILE]: { ...restHead, ...versions(v1, m1) }, [CIRCUIT_FILE]: { ...restBody, ...versions(v2, m2) } } },
    readOnly: Math.max(m1 as number, m2 as number) > FORMAT_VERSION,
    problems,
  };
}

/**
 * The code files. One that cannot be right stops the whole project from opening: left out, it would be deleted from the
 * disk by the next save.
 */
function readSketch(files: ProjectFiles, problems: string[]): Sketch {
  const found: [string, string][] = [];
  for (const [path, text] of Object.entries(files)) {
    if (!path.startsWith(`${SKETCH_FOLDER}/`)) continue;
    const name = sketchNameOf(path);
    if (name === undefined || typeof text !== 'string') throw new BadProject(`${path.slice(0, 80)} is not a code file Anu can open.`);
    found.push([name, text]);
  }
  const problem = sketchSizeProblem(found.map(([name, text]) => [name, utf8Bytes(text)]));
  if (problem) throw new BadProject(problem);
  if (found.length && !mainOf(found.map(([name]) => name))) problems.push(`The code has no main file, such as ${MAIN_SKETCH}. Add one before you build.`);
  return new Map(found.sort(byName));
}

/** Reads the lists, leaving out what cannot be right and saying so. */
function readItems(body: Json, defOf: DefOf, problems: string[]): { circuit: Circuit } {
  const parts = new Map<string, Part>();
  const wires = new Map<string, Wire>();
  const junctions = new Map<string, Junction>();
  const probes = new Map<string, Probe>();
  const taken = new Set<string>();
  const list = (name: string): (Json & { id: string })[] => {
    const items = body[name] ?? [];
    if (!Array.isArray(items)) {
      problems.push(`The list of ${name} is damaged and was left out.`);
      return [];
    }
    return items.filter((item): item is Json & { id: string } => {
      const fine = isObject(item) && isId(item.id) && !taken.has(item.id) && taken.size < MAX_ITEMS;
      if (fine) taken.add(item.id as string);
      else problems.push(`One of the ${name} is damaged and was left out.`);
      return fine;
    });
  };
  const labels = new Set<string>();
  /** The last number given out for each prefix, so that thousands of parts without a name do not all count from 1. */
  const numbers = new Map<string, number>();
  for (const item of list('parts')) {
    const { id, type, x, y, turn, mirror, label, props, made, ...rest } = item;
    if (typeof type !== 'string' || !type || !isPlace({ x, y })) {
      problems.push(`Part ${typeof label === 'string' ? label.slice(0, MAX_LABEL) : id} is damaged and was left out.`);
      continue;
    }
    const def = defOf(type);
    let name = typeof label === 'string' ? label.trim().slice(0, MAX_LABEL) : '';
    if (!name || labels.has(name)) {
      const prefix = def?.prefix ?? 'X';
      let n = (numbers.get(prefix) ?? 0) + 1;
      while (labels.has(`${prefix}${n}`)) n++;
      numbers.set(prefix, n);
      name = `${prefix}${n}`;
    }
    labels.add(name);
    if (!def) problems.push(`${name} is a kind of part this version of Anu does not know (${type.slice(0, 60)}). It is kept, but it does nothing.`);
    const values: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(isObject(props) ? props : {})) {
      const prop = def?.props.find((p) => p.key === key);
      if (prop && !accepts(prop, value)) problems.push(`${name}: ${prop.label} was not usable, so the usual value is used.`);
      else if (key !== '__proto__') values[key] = value;
    }
    parts.set(id, {
      ...rest,
      // Without a usable number it is placed on the breadboard before the parts that have one.
      ...(Number.isSafeInteger(made) && (made as number) >= 1 ? { made: made as number } : {}),
      id,
      type,
      x: x as number,
      y: y as number,
      turn: turn === 1 || turn === 2 || turn === 3 ? turn : 0,
      mirror: mirror === true,
      label: name,
      props: values as Part['props'],
    });
  }
  for (const item of list('junctions')) {
    if (isPlace(item)) junctions.set(item.id, item as unknown as Junction);
    else problems.push('One of the junctions is damaged and was left out.');
  }
  const end = (v: unknown): End | undefined => {
    if (!isObject(v)) return undefined;
    if (typeof v.junction === 'string') {
      // An end is on a junction or on a pin, never on both.
      const { part: _part, pin: _pin, ...junction } = v;
      return junctions.has(v.junction) ? (junction as unknown as End) : undefined;
    }
    if (typeof v.part !== 'string' || typeof v.pin !== 'string') return undefined;
    const part = parts.get(v.part);
    const def = part && defOf(part.type);
    // A part we do not know may have any pin.
    return part && (!def || def.pins.some((p) => p.id === v.pin)) ? (v as unknown as End) : undefined;
  };
  for (const item of list('wires')) {
    const [a, b] = [end(item.a), end(item.b)];
    if (!a || !b) {
      problems.push('A wire that led nowhere was left out.');
      continue;
    }
    const bends = Array.isArray(item.bends) && item.bends.length <= 1000 && item.bends.every(isPlace) ? (item.bends as Point[]) : [];
    wires.set(item.id, { ...item, id: item.id, a, b, bends });
  }
  const channels = new Set<unknown>();
  for (const item of list('probes')) {
    const at = end(item.at);
    if (!at || (item.channel !== 1 && item.channel !== 2) || channels.has(item.channel)) {
      problems.push('A probe that was on nothing was left out.');
      continue;
    }
    channels.add(item.channel);
    probes.set(item.id, { ...item, id: item.id, channel: item.channel, at });
  }
  return { circuit: { parts, wires, junctions, probes, bench: readBench(body.bench, parts, problems) } };
}

/**
 * Where the user put parts on the breadboard: `{ part, board, col, row, turn }` or, beside it, `{ part, x, y, turn }`.
 * The list came after version 1 was released and is left out when it is empty, so an older Anu keeps it as it is.
 */
function readBench(list: unknown, parts: ReadonlyMap<string, Part>, problems: string[]): Map<string, BenchPlace> {
  const bench = new Map<string, BenchPlace>();
  if (list === undefined) return bench;
  if (!Array.isArray(list)) {
    problems.push('The list of places on the breadboard is damaged and was left out. The parts are put there again by Anu.');
    return bench;
  }
  for (const item of list) {
    const { part, ...rest } = isObject(item) ? item : {};
    const place = typeof part === 'string' && !bench.has(part) ? benchPlaceOf(rest) : undefined;
    // An older Anu deletes a part and keeps this list as it found it: a place without its part is not damage.
    if (place && parts.has(part as string)) bench.set(part as string, place);
    else if (!place) problems.push(`The place of ${parts.get(part as string)?.label ?? 'a part'} on the breadboard is damaged and was left out. Anu puts it there again.`);
  }
  return bench;
}

/** Known keys first and in this order, then the rest by name, so the same project always gives the same text. */
const ORDER = [
  'format', 'formatVersion', 'minReaderVersion', 'id', 'name', 'type', 'label', 'channel', 'part', 'pin', 'junction',
  'board', 'col', 'row', 'x', 'y', 'turn', 'mirror', 'made', 'a', 'b', 'at', 'bends', 'props', 'parts', 'wires', 'junctions', 'probes', 'bench',
];
const rank = (key: string): number => (ORDER.includes(key) ? ORDER.indexOf(key) : ORDER.length);

function tidy(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(tidy);
  if (!isObject(value)) return value;
  const keys = Object.keys(value).sort((p, q) => rank(p) - rank(q) || (p < q ? -1 : p > q ? 1 : 0));
  return Object.fromEntries(keys.map((key) => [key, tidy(value[key])]));
}

function write(json: Json): string {
  const lines = Object.entries(tidy(json) as Json).map(([key, value]) => {
    const list = Array.isArray(value) && value.length > 0 && value.every(isObject);
    return `  ${JSON.stringify(key)}: ${list ? `[\n${value.map((v) => `    ${JSON.stringify(v)}`).join(',\n')}\n  ]` : JSON.stringify(value)}`;
  });
  return `{\n${lines.join(',\n')}\n}\n`;
}

const byId = <T extends { id: string }>(items: ReadonlyMap<string, T>): T[] =>
  [...items.values()].sort((p, q) => (p.id < q.id ? -1 : p.id > q.id ? 1 : 0));

export function filesOf(project: Project, unknown?: Unknown): Record<string, string> {
  const version = versionFor(project.sketch);
  const versions = { formatVersion: version, minReaderVersion: version };
  const { parts, wires, junctions, probes } = project.circuit;
  const bench = [...project.circuit.bench].map(([part, place]) => ({ part, ...place })).sort((p, q) => (p.part < q.part ? -1 : 1));
  return {
    [PROJECT_FILE]: write({ format: FORMAT, ...versions, ...unknown?.files[PROJECT_FILE], id: project.id, name: project.name }),
    [CIRCUIT_FILE]: write({
      ...versions,
      ...unknown?.files[CIRCUIT_FILE],
      parts: byId(parts),
      wires: byId(wires),
      junctions: byId(junctions),
      probes: byId(probes),
      ...(bench.length ? { bench } : {}),
    }),
    ...Object.fromEntries([...project.sketch].sort(byName).map(([name, text]) => [sketchPath(name), text])),
  };
}

/** For the clipboard: text that other programs can carry and that is checked when it comes back. */
export const clipToText = (clip: Clip): string => write({ format: 'anu-clip', formatVersion: 1, minReaderVersion: 1, ...clip });

export function clipFromText(text: string, defOf: DefOf): Clip | null {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isObject(json) || tooDeep(json, MAX_DEPTH) || json.format !== 'anu-clip' || !isVersion(json.minReaderVersion) || json.minReaderVersion > FORMAT_VERSION) return null;
  const { circuit } = readItems({ ...json, probes: [] }, defOf, []);
  const known = [...circuit.parts.values()].filter((p) => defOf(p.type));
  const here = new Set(known.map((p) => p.id));
  const fine = (e: End): boolean => !isPinEnd(e) || here.has(e.part);
  return { parts: known, wires: [...circuit.wires.values()].filter((w) => fine(w.a) && fine(w.b)), junctions: [...circuit.junctions.values()] };
}

