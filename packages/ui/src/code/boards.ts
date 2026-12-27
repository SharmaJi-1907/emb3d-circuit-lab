// Which boards a program can be written for, and which of them can run inside the circuit.
import type { BoardId, Circuit, Pack, Part, PartDef } from '@anu/contract';
import type { LanguageId } from '@anu/document';

/** The parts that hold a virtual chip, what arduino-cli calls each of them, and what can run on it inside Anu. */
export const VIRTUAL: Readonly<Record<string, { readonly board: BoardId; readonly runs: 'hex' | 'uf2' | 'python-only' }>> = {
  'arduino-uno': { board: 'arduino:avr:uno', runs: 'hex' },
  'arduino-nano': { board: 'arduino:avr:nano', runs: 'hex' },
  'arduino-mega': { board: 'arduino:avr:mega', runs: 'hex' },
  pico: { board: 'arduino:mbed_rp2040:pico', runs: 'uf2' },
  'esp32-devkit-v1': { board: 'esp32:esp32:esp32', runs: 'python-only' },
};

export interface BoardChoice {
  readonly id: BoardId;
  readonly name: string;
  /** The type of the part that stands for it in a circuit. Without one, it only runs as a real board. */
  readonly part?: string;
}

/** Boards with a virtual chip first, then every other board that is known, also when its pack still has to be downloaded. */
export function boardChoices(parts: readonly PartDef[], packs: readonly Pack[]): BoardChoice[] {
  const virtual = Object.entries(VIRTUAL).flatMap(([type, { board }]): BoardChoice[] => {
    const def = parts.find((p) => p.type === type);
    return def ? [{ id: board, name: def.name, part: type }] : [];
  });
  const known = new Set(virtual.map((b) => b.id));
  return [...virtual, ...packs.flatMap((p) => p.boards.filter((b) => !known.has(b.id)))];
}

/** The boards in a circuit that can run a program, in the order they were put down. */
export const boardParts = (circuit: Circuit): Part[] => [...circuit.parts.values()].filter((p) => p.type in VIRTUAL);

export const buildIdOf = (part: Part): BoardId | undefined => VIRTUAL[part.type]?.board;

/** Whether a program in this language can run on the part inside the circuit. */
export function runsInside(type: string | undefined, language: LanguageId): boolean {
  const runs = type === undefined ? undefined : VIRTUAL[type]?.runs;
  if (runs === undefined) return false;
  return language === 'python' ? runs !== 'hex' : runs !== 'python-only';
}
