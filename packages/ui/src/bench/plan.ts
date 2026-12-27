// What a laid-out bench is: where every part stands and which jumper wires join what. Worked out in layout.ts, drawn by the view.
import type { Body, PartId, Turn } from '@anu/contract';
import { COLS, rowAt, stepOf, type Hole } from './board.ts';

export interface LegHole {
  readonly pin: string;
  readonly hole: Hole;
}

/** A part with its legs in a breadboard. `at` is the hole of its first leg. */
export interface OnBoard {
  readonly id: PartId;
  readonly on: 'board';
  readonly at: Hole;
  readonly turn: Turn;
  readonly legs: readonly LegHole[];
  /** The user put it here; otherwise Anu did. */
  readonly fixed: boolean;
}

/** A part that lies on the table beside the breadboard: its middle, in millimetres (z towards the viewer). */
export interface Beside {
  readonly id: PartId;
  readonly on: 'beside';
  readonly x: number;
  readonly z: number;
  readonly turn: Turn;
  readonly fixed: boolean;
}

export type Stand = OnBoard | Beside;

/** Where a jumper wire ends: in a hole, or on a pin of a part that lies beside the breadboard. */
export type WireEnd = Hole | { readonly part: PartId; readonly pin: string };
export const isHoleEnd = (end: WireEnd): end is Hole => 'row' in end;

/** Ground is black, the supply red; every other net has one of the rest. */
export const WIRE_COLOURS = ['black', 'red', 'yellow', 'green', 'blue', 'purple', 'orange', 'white', 'teal', 'pink'] as const;
export type WireColour = (typeof WIRE_COLOURS)[number];

export interface Jumper {
  /** The same for the same two ends, so a wire that stays is not drawn anew. */
  readonly id: string;
  /** The net of the schematic it belongs to (the numbers of `netsOf`). */
  readonly net: number;
  readonly a: WireEnd;
  readonly b: WireEnd;
  readonly colour: WireColour;
}

export interface BenchPlan {
  /** How many breadboards lie behind one another. At least one. */
  readonly boards: number;
  readonly stands: ReadonlyMap<PartId, Stand>;
  readonly jumpers: readonly Jumper[];
  /** Parts whose place from the user could not be kept (it would join what is not joined, or the holes are taken). They stand where Anu put them. */
  readonly refused: readonly PartId[];
  /** Parts for which there was no room at all. */
  readonly homeless: readonly PartId[];
  /** Nets of the schematic that could not be joined completely, because a wire found no free hole. Never joined wrongly. */
  readonly open: readonly number[];
  /** Parts with a jumper wire ending in a hole under them, because the strip had no other free hole. Joined rightly, but the wire must go in before the part. */
  readonly under: readonly PartId[];
  /** How many parts the circuit has when that is too many to lay out, else 0. Then nothing stands on the breadboard. */
  readonly tooBig: number;
}

/**
 * The holes a part's legs go into when its first leg is at `at`. A quarter turn is clockwise seen from above.
 * Null when a leg would be in the gap, on a rail or off the board.
 */
export function legHoles(body: Body, at: Hole, turn: Turn): LegHole[] | null {
  const first = body.legs[0];
  const step = stepOf(at.row);
  if (!first || step < 0) return null;
  const legs: LegHole[] = [];
  for (const leg of body.legs) {
    const [along, away] = [leg.col - first.col, leg.row - first.row];
    const [dc, ds] = turn === 0 ? [along, away] : turn === 1 ? [away, -along] : turn === 2 ? [-along, -away] : [-away, along];
    const [col, row] = [at.col + dc, rowAt(step + ds)];
    if (row === undefined || col < 1 || col > COLS) return null;
    legs.push({ pin: leg.pin, hole: { board: at.board, col, row } });
  }
  return legs;
}

/** What is not as it should be on the bench, in words for the user. Empty when all is well. */
export function problemOf(plan: BenchPlan, labelOf: (part: PartId) => string): string {
  const names = (ids: readonly PartId[]): string => ids.map(labelOf).join(', ');
  if (plan.tooBig) return `This circuit is too big for breadboards (${plan.tooBig} parts). The schematic shows all of it.`;
  return [
    plan.homeless.length ? `There is no room on the breadboards for ${names(plan.homeless)}. They are in the drawing only.` : '',
    plan.open.length ? 'Some jumper wires found no free hole, so not everything is joined on the breadboard yet. The drawing is right.' : '',
    plan.under.length ? `Plug in the wires under ${names(plan.under)} first, then the ${plan.under.length === 1 ? 'part' : 'parts'}.` : '',
    plan.refused.length ? `${names(plan.refused)} could not stay where it was put (the holes are taken, another part is in the way, or it would join what is not joined), so Anu found another place.` : '',
  ]
    .filter(Boolean)
    .join(' ');
}
