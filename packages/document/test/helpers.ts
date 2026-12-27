import type { End, Point } from '@anu/contract';
import { defOf } from '@anu/parts';
import { Doc, newProject, type Command } from '../src/index.ts';

/** IDs that are the same in every run: p1, p2, … */
export function counter(prefix = 'p'): () => string {
  let n = 0;
  return () => `${prefix}${++n}`;
}

export const makeDoc = (): Doc => new Doc(newProject('Test', 'project1'), defOf, counter());

export function addPart(doc: Doc, type: string, x: number, y: number, more: Partial<Extract<Command, { do: 'add-part' }>> = {}): string {
  const changes = doc.run('Add', { do: 'add-part', type, at: { x, y }, ...more });
  return changes.find((c) => c.table === 'parts')!.id;
}

export function addWire(doc: Doc, from: End | { at: Point }, to: End | { at: Point }, bends: Point[] = []): string {
  const changes = doc.run('Wire', { do: 'add-wire', from, to, bends });
  return changes.find((c) => c.table === 'wires')!.id;
}

export const pin = (part: string, name: string): End => ({ part, pin: name });

/** A circuit as plain data, for comparing. A place on the breadboard has no ID of its own, so it is listed with its part's. */
export const plain = (doc: Doc): unknown =>
  Object.fromEntries(
    Object.entries(doc.circuit).map(([name, table]) => [name, [...(table as Map<string, object>)].sort(([a], [b]) => (a < b ? -1 : 1)).map(([id, item]) => (name === 'bench' ? { part: id, ...item } : item))]),
  );
