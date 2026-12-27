// Which boards the code can be built for, and which of them can run inside the circuit.
import type { BoardId, Circuit, Pack, Part, PartDef } from '@anu/contract';

/** The parts that hold a virtual chip, and what arduino-cli calls each of them. */
const BUILD: Readonly<Record<string, BoardId>> = {
  'arduino-uno': 'arduino:avr:uno',
  'arduino-nano': 'arduino:avr:nano',
};

export interface BoardChoice {
  readonly id: BoardId;
  readonly name: string;
  /** The type of the part that stands for it in a circuit. Without one, it only runs as a real board. */
  readonly part?: string;
}

/** Boards with a virtual chip first, then every board of the installed packs. */
export function boardChoices(parts: readonly PartDef[], packs: readonly Pack[]): BoardChoice[] {
  const virtual = parts.flatMap((def): BoardChoice[] => {
    const id = BUILD[def.type];
    return id ? [{ id, name: def.name, part: def.type }] : [];
  });
  const known = new Set(virtual.map((b) => b.id));
  const others = packs.filter((p) => p.installed !== null).flatMap((p) => p.boards.filter((b) => !known.has(b.id)));
  return [...virtual, ...others];
}

/** The boards in a circuit that can run a program, in the order they were put down. */
export const boardParts = (circuit: Circuit): Part[] => [...circuit.parts.values()].filter((p) => p.type in BUILD);

export const buildIdOf = (part: Part): BoardId | undefined => BUILD[part.type];
