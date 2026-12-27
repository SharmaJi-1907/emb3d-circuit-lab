// What a circuit is made of. Positions are whole grid squares, so nothing is ever "almost" connected.

export type PartId = string;
export type WireId = string;
export type JunctionId = string;
export type ProbeId = string;

export interface Point {
  readonly x: number;
  readonly y: number;
}

/** Quarter turns clockwise. */
export type Turn = 0 | 1 | 2 | 3;
export type PropValue = number | string | boolean;

export interface Part extends Point {
  readonly id: PartId;
  /** The part definition's `type`, for example `resistor`. */
  readonly type: string;
  readonly turn: Turn;
  /** Mirrored left to right, before it is turned. */
  readonly mirror: boolean;
  /** What the user sees beside it: R1, LED2. */
  readonly label: string;
  /** Only the values the user changed. The rest come from the part definition. */
  readonly props: Readonly<Record<string, PropValue>>;
  /** Its number in the order the parts were added, from 1. The breadboard places parts in this order, so it is the same after saving and opening. Without one (an older project): before all that have one. */
  readonly made?: number;
}

/** Where a wire ends: on a pin of a part, or on a junction. Connections are stored, never guessed from positions. */
export type End = { readonly part: PartId; readonly pin: string } | { readonly junction: JunctionId };

export interface Wire {
  readonly id: WireId;
  readonly a: End;
  readonly b: End;
  /** Corners the user placed, from a to b. */
  readonly bends: readonly Point[];
}

/** A dot where wires meet, or the loose end of a wire. */
export interface Junction extends Point {
  readonly id: JunctionId;
}

/** An oscilloscope channel clipped onto the circuit. */
export interface Probe {
  readonly id: ProbeId;
  readonly channel: 1 | 2;
  readonly at: End;
}

export interface Circuit {
  readonly parts: ReadonlyMap<PartId, Part>;
  readonly wires: ReadonlyMap<WireId, Wire>;
  readonly junctions: ReadonlyMap<JunctionId, Junction>;
  readonly probes: ReadonlyMap<ProbeId, Probe>;
  /** Only the parts that the user moved on the bench. It never changes what is joined to what. */
  readonly bench: ReadonlyMap<PartId, BenchPlace>;
}

/** Where the user put a part on the bench (the 3D breadboard). A part without a place is put somewhere sensible by Anu. */
export type BenchPlace =
  /** Its first leg, on breadboard number `board` from 0: column from 1, row `a` to `j`. */
  | { readonly board: number; readonly col: number; readonly row: string; readonly turn: Turn }
  /** Beside the breadboard: its middle, in millimetres from the middle of breadboard 0. */
  | { readonly x: number; readonly y: number; readonly turn: Turn };

/** The user's code: file name to text. The main file is `sketch.ino`, or `main.c`, `main.cpp`, `main.S`, `main.py` or `main.rs`; others are `.ino`, `.h`, `.c`, `.cpp`, `.S`, `.py` or `.rs`. In the project they lie in the folder `sketch`. */
export type Sketch = ReadonlyMap<string, string>;

export interface Project {
  readonly id: string;
  readonly name: string;
  readonly circuit: Circuit;
  /** Empty when the project has no code. */
  readonly sketch: Sketch;
}

export const isPinEnd = (end: End): end is { readonly part: PartId; readonly pin: string } => 'part' in end;
