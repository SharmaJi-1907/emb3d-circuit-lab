import type { Point, PropValue, Turn } from '@anu/contract';
import type { MainFile } from '@anu/document';

export type PinName = `${string}.${string}`;

/** The Learn screen shows the examples in these groups, in this order. */
export const GROUPS = [
  ['basics', 'Basics'],
  ['parts', 'Parts at work'],
  ['logic', 'Logic chips'],
  ['arduino', 'With an Arduino'],
  ['python', 'With a Pico, in Python'],
] as const;

export interface Example {
  readonly id: string;
  readonly group: (typeof GROUPS)[number][0];
  readonly name: string;
  readonly about: string;
  /** The program for the board in it: the text of its main file. */
  readonly code?: string;
  /** The name of that file, which says the language. `sketch.ino` if not given. */
  readonly file?: MainFile;
  /** By their ids, which a project file can only keep in small letters and digits. `mirror`: with its pins the other way round, left to right. */
  readonly parts: Readonly<Record<string, { type: string; at: Point; turn?: Turn; mirror?: true; props?: Readonly<Record<string, PropValue>> }>>;
  readonly wires: readonly (readonly [from: PinName, to: PinName, ...bends: Point[]])[];
  /** The pins that are joined to nothing on purpose, such as an output nobody needs. A board's own pins are not listed. */
  readonly open?: readonly PinName[];
  readonly probes?: Readonly<Partial<Record<1 | 2, PinName>>>;
  /** The oscilloscope: seconds and volts for each square, and the channel and voltage (0 if not given) that hold the wave still. */
  readonly scope?: { readonly time: number; readonly volts: number; readonly trigger?: 1 | 2; readonly level?: number };
}
