// A part definition is data. Adding a part means adding data, not changing the window or the document.
import type { Point, PropValue } from './circuit.ts';

export interface PinDef extends Point {
  /** Saved in projects, so it never changes once released. */
  readonly id: string;
  readonly name: string;
  /** What it is for. `both`: an input or an output. `none`: joined to nothing inside. */
  readonly role?: 'power' | 'ground' | 'input' | 'output' | 'both' | 'passive' | 'none';
  /** One plain sentence for the pin table: what it does, and what a beginner has to know. */
  readonly about?: string;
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

/** One line of a part's or a board's data sheet, in our own words. We show the facts and link to the maker; we do not copy the document. */
export interface Fact {
  readonly name: string;
  readonly value: string;
  /** Its place in `sources`. */
  readonly source: number;
  /** Under which heading. Without one: what it is. `limits` must never be passed. */
  readonly group?: 'electrical' | 'limits' | 'timing' | 'package';
}

/** What a digital chip does, as its data sheet tells it. */
export interface LogicTable {
  /** The data sheet's own names: "A", "B". */
  readonly inputs: readonly string[];
  readonly outputs: readonly string[];
  /** The inputs, then the outputs: `L`, `H`, `X` for any, `↑` for a rising edge, `Z` for off, `Q0` for "as before", `/Q0` for its opposite, `↓` for a falling edge. */
  readonly rows: readonly (readonly string[])[];
  /** Its place in `sources`. */
  readonly source: number;
}

/** A leg that goes into a breadboard, counted in holes (2.54 mm) from the first leg. A pin can have more than one. */
export interface Leg {
  readonly pin: string;
  /** Along the breadboard, to the right. */
  readonly col: number;
  /** Across it, away from the viewer. A chip that stands over the middle gap has its far legs at 3: the gap is as wide as three holes. */
  readonly row: number;
}

/** What the real part looks like and how it stands on a breadboard. The 3D model, the breadboard and the pictures all use it. */
export interface Body {
  /** Which kind of 3D model: see packages/ui/src/models. */
  readonly shape: string;
  /** `board`: its legs go into a breadboard. `gap`: the same, over the middle gap. `beside`: it lies next to it and is joined with wires. */
  readonly mounts: 'board' | 'gap' | 'beside';
  readonly legs: readonly Leg[];
  /** Millimetres: along, across, high. */
  readonly size: readonly [length: number, width: number, height: number];
  /** What is printed on it. */
  readonly marking?: string;
}

export interface PartDef {
  readonly type: string;
  readonly name: string;
  readonly category: 'power' | 'basic' | 'switch' | 'output' | 'display' | 'sensor' | 'motor' | 'diode' | 'transistor' | 'logic' | 'chip' | 'board';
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
  /** The real part. Without one (a ground sign, a meter) it exists in the drawing only. */
  readonly body?: Body;
  /** Its data sheet: supply, limits, package. */
  readonly facts?: readonly Fact[];
  /** Only where the data sheet has one and it was checked. */
  readonly logic?: LogicTable;
  /** The maker's page or official data sheet. We link to it and never ship it. */
  readonly page?: string;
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
