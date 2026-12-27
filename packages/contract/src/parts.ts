// A part definition is data. Adding a part means adding data, not changing the window or the document.
import type { Point, PropValue } from './circuit.ts';

export interface PinDef extends Point {
  /** Saved in projects, so it never changes once released. */
  readonly id: string;
  readonly name: string;
}

interface PropBase {
  readonly key: string;
  readonly label: string;
  /** Can be changed while the power is on without restarting. */
  readonly live?: boolean;
}
export interface NumberProp extends PropBase {
  readonly kind: 'number';
  /** The basic unit: Ω, F, H, V, A, Hz, %. Prefixes (k, µ) are only for display. */
  readonly unit: string;
  readonly default: number;
  readonly min: number;
  readonly max: number;
}
export interface ChoiceProp extends PropBase {
  readonly kind: 'choice';
  readonly default: string;
  readonly options: readonly { readonly value: string; readonly label: string }[];
}
export interface FlagProp extends PropBase {
  readonly kind: 'flag';
  readonly default: boolean;
}
export type PropDef = NumberProp | ChoiceProp | FlagProp;

/** One stroke of a symbol, in grid squares, before turning. */
export type Shape =
  | { readonly line: readonly number[]; readonly closed?: boolean; readonly fill?: boolean }
  | { readonly circle: readonly [x: number, y: number, r: number]; readonly fill?: boolean }
  /** Angles in degrees, clockwise from the right. */
  | { readonly arc: readonly [x: number, y: number, r: number, from: number, to: number] }
  | { readonly text: string; readonly at: readonly [x: number, y: number]; readonly size?: number };

/** How far the part's simulated behaviour has been checked. Shown to the user. */
export type Trust = 'model-only' | 'checked' | 'compared-with-real-part';

export interface Source {
  /** What this source says, for example "beta, saturation current". */
  readonly for: string;
  readonly title: string;
  readonly url?: string;
}

export interface PartDef {
  readonly type: string;
  readonly name: string;
  readonly category: 'power' | 'basic' | 'diode' | 'transistor' | 'switch' | 'chip' | 'board' | 'output';
  /** One plain sentence: what it does. */
  readonly about: string;
  /** Other words people search for. */
  readonly words: readonly string[];
  /** Labels are this plus a number: R1. */
  readonly prefix: string;
  readonly pins: readonly PinDef[];
  readonly props: readonly PropDef[];
  /** The prop shown beside the symbol, for example the resistance. */
  readonly shows?: string;
  readonly symbol: readonly Shape[];
  /** Drawn instead of `symbol` while the flag prop named by `controls` is true, or while a push button is held. */
  readonly symbolOn?: readonly Shape[];
  /** For a board: its entry in packages/boards. */
  readonly board?: string;
  /** What a click does while the power is on. */
  readonly control?: 'push' | 'toggle' | 'slide';
  /** The prop that `toggle` and `slide` change. */
  readonly controls?: string;
  readonly trust: Trust;
  readonly sources: readonly Source[];
}

/** A part's value: the user's, or the definition's default. */
export function propOf(def: PartDef, props: Readonly<Record<string, PropValue>>, key: string): PropValue | undefined {
  return Object.hasOwn(props, key) ? props[key] : def.props.find((p) => p.key === key)?.default;
}

/** Whether a value may be given to this prop. Checked when editing and again when a file is opened. */
export function accepts(prop: PropDef, value: unknown): value is PropValue {
  switch (prop.kind) {
    case 'number':
      return typeof value === 'number' && Number.isFinite(value) && value >= prop.min && value <= prop.max;
    case 'choice':
      return prop.options.some((o) => o.value === value);
    case 'flag':
      return typeof value === 'boolean';
  }
}
