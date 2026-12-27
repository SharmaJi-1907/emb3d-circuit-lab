// A board is data: its pins, facts and 3D shape, each with where it comes from. Lengths are millimetres.
// x goes to the right and y down, seen from above, from the board's top left corner; z goes up from the top of the board.
import type { BoardId } from './code.ts';
import type { Fact, Source } from './parts.ts';

export type PinKind = 'power' | 'ground' | 'digital' | 'analog' | 'control' | 'other';

export interface BoardPin {
  /** The same as the pin's `id` in the part definition, when the board is a part too. */
  readonly id: string;
  /** What is printed beside it. */
  readonly name: string;
  readonly kind: PinKind;
  /** Everything it can do: "PWM", "SDA", "interrupt". */
  readonly functions: readonly string[];
  /** The pin of the chip, for example "PB5". */
  readonly chip?: string;
  /** The most volts it can take, and amps it can give or take. Null: not known. */
  readonly volts: number | null;
  readonly amps: number | null;
  readonly x: number;
  readonly y: number;
  /** What a beginner has to know: "Input only", "Must be low when the board starts". */
  readonly warning?: string;
}

/** One piece of the 3D model. `at` is its middle, on the ground plane, and `z` its underside. */
export type Solid = {
  readonly at: readonly [x: number, y: number];
  readonly z?: number;
  readonly height: number;
  /** Turned about its middle, in degrees clockwise seen from above. */
  readonly angle?: number;
  readonly material: 'board' | 'metal' | 'gold' | 'plastic' | 'chip' | 'white' | 'copper';
  /** The name of what it is, shown when it is pointed at. */
  readonly name?: string;
  /** A light: the board pin that drives it, or `power`. */
  readonly light?: { readonly from: string; readonly colour: 'red' | 'green' | 'yellow' | 'blue' };
  /** Words printed on its top. */
  readonly text?: string;
  /**
   * The way those words run on the real board, seen from above: degrees clockwise from "left to right", not counted from `angle`.
   * Without it they run along the longer side, from left to right or downwards.
   */
  readonly textTurn?: number;
} & ({ readonly box: readonly [width: number, depth: number] } | { readonly round: number });

export interface BoardDef {
  readonly id: string;
  readonly name: string;
  readonly about: string;
  readonly build: BoardId;
  /** `program`: a compiled program really runs on it. `information`: it is only shown. */
  readonly virtual: 'program' | 'information';
  readonly size: readonly [width: number, depth: number, thickness: number];
  /** The outline when it is no plain rectangle. */
  readonly outline?: readonly (readonly [x: number, y: number])[];
  readonly holes: readonly { readonly x: number; readonly y: number; readonly d: number }[];
  readonly pins: readonly BoardPin[];
  readonly solids: readonly Solid[];
  readonly facts: readonly Fact[];
  readonly warnings: readonly string[];
  /** The maker's page. We do not ship datasheets. */
  readonly page: string;
  readonly sources: readonly Source[];
}
