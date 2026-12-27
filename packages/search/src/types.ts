// What Anu knows at the moment of a question, and what an answer looks like.
import type { BoardDef, BuildIssue, Circuit, Frame, Netlist, PartDef, PartId, Source } from '@anu/contract';

/** A command of the window, as the user knows it. */
export interface KnownCommand {
  readonly id: string;
  readonly name: string;
  readonly group: string;
  /** The screen it belongs to, when it works only there. */
  readonly screen?: string;
  readonly keys?: readonly string[];
  readonly words?: readonly string[];
}

/** An example circuit that can be opened. `types` are the parts in it. */
export interface KnownExample {
  readonly id: string;
  readonly name: string;
  readonly about: string;
  readonly types: readonly string[];
}

/** The newest values of the simulator. They must belong to `Known.netlist`. */
export type LiveValues = Pick<Frame, 'time' | 'volts' | 'amps' | 'meters' | 'warnings'>;

export interface Known {
  readonly parts: readonly PartDef[];
  readonly boards: readonly BoardDef[];
  /** The open circuit, and who is joined to whom in it. */
  readonly circuit?: Circuit | null;
  readonly netlist?: Netlist | null;
  /** Null or missing while the power is off. */
  readonly live?: LiveValues | null;
  /** What the last build found. Null or missing: nothing was built yet. */
  readonly issues?: readonly BuildIssue[] | null;
  readonly commands?: readonly KnownCommand[];
  readonly examples?: readonly KnownExample[];
}

/** Something the user can do next. The window does it; an answer never changes anything by itself. */
export type Action =
  | { readonly do: 'show'; readonly parts: readonly PartId[]; readonly label: string }
  | { readonly do: 'place'; readonly type: string; readonly label: string }
  | { readonly do: 'example'; readonly id: string; readonly label: string }
  | { readonly do: 'go'; readonly screen: 'circuit' | 'boards' | 'code' | 'learn'; readonly label: string };

export interface Value {
  /** Fixed, for tests and for the model that explains answers later. */
  readonly id: string;
  readonly name: string;
  /** As it is shown: `4.7 kΩ`. */
  readonly text: string;
  /** The exact number in the basic unit, when it is one. */
  readonly number?: number;
  readonly unit?: string;
}

export type Topic = 'sum' | 'part' | 'board' | 'circuit' | 'fault' | 'code' | 'how' | 'anu' | 'none';

export interface Answer {
  /** `cannot`: understood, but values are missing or impossible. `unknown`: Anu has no data on this. */
  readonly status: 'answer' | 'cannot' | 'unknown';
  readonly topic: Topic;
  readonly title: string;
  /** A few short sentences in simple English. */
  readonly text: string;
  readonly values: readonly Value[];
  /** The formula and the way to the result, or the steps of a how-to. */
  readonly steps: readonly string[];
  /** Where every value comes from. Never empty for an `answer`. */
  readonly sources: readonly Source[];
  readonly actions: readonly Action[];
  /** Other questions that can be answered. */
  readonly related: readonly string[];
}
