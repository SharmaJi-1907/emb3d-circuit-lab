// The code files of a project: the order of the tabs, and how a new file begins.
import type { Sketch } from '@anu/contract';
import { mainOf } from '@anu/document';

/** The main file first, the others by name. */
export function fileOrder(sketch: Sketch): string[] {
  const main = mainOf(sketch.keys());
  return [...sketch.keys()].sort((a, b) => (a === main ? -1 : b === main ? 1 : a.localeCompare(b, 'en', { numeric: true })));
}

/** The first lines of a new file. A header is only ever read once, however often it is included. */
export const starterFor = (name: string): string => (name.endsWith('.h') ? '#pragma once\n\n' : '');
