// Every board Anu knows. A new board is one more folder of data and one more entry in `FILES`.
import type { BoardDef } from '@anu/contract';
import * as esp32DevkitV1 from './esp32-devkit-v1/index.ts';
import * as nano from './nano/index.ts';
import type { BoardNotes } from './notes.ts';
import * as uno from './uno/index.ts';

export type { BoardNotes };

const FILES: readonly { readonly board: BoardDef; readonly notes: BoardNotes }[] = [uno, nano, esp32DevkitV1];

export const BOARDS: readonly BoardDef[] = FILES.map((f) => f.board);

export const boardOf = (id: string): BoardDef | undefined => BOARDS.find((b) => b.id === id);

/** What is estimated on this board. It is shown wherever the board is. */
export const notesOf = (id: string): BoardNotes => FILES.find((f) => f.board.id === id)?.notes ?? { estimated: [] };
