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
}

/** The user's code: file name to text. `sketch.ino` is the main file; others are `.ino`, `.h`, `.c` or `.cpp`. In the project they lie in the folder `sketch`. */
export type Sketch = ReadonlyMap<string, string>;

export interface Project {
  readonly id: string;
  readonly name: string;
  readonly circuit: Circuit;
  /** Empty when the project has no code. */
  readonly sketch: Sketch;
}

export const isPinEnd = (end: End): end is { readonly part: PartId; readonly pin: string } => 'part' in end;
