// The breadboard as numbers: where its holes are and which of them are joined inside. No drawing here.
//
// An 830-point board: 63 columns, rows a to e and f to j with a gap between them, and two rails along each long side.
// The five holes of a column on one side of the gap are one strip of metal; a rail is one strip from end to end.
// World: millimetres, x to the right, y up, z towards the viewer. The top of a board is y = 0, the middle of board 0 is x = z = 0.
// Row a is nearest the viewer, so a chip over the gap has pin 1 in row e and its far legs in row f.

/** From one hole to the next. */
export const PITCH = 2.54;
export const COLS = 63;
export const ROWS = 'abcdefghij';
/** Along, across, high. */
export const BOARD_SIZE = [(COLS + 2) * PITCH, 54.5, 8.5] as const;
/** From the middle of one breadboard to the middle of the next, which lies behind it. */
export const BOARD_STEP = BOARD_SIZE[1] + 4;

/** The rails: on the near or the far side, minus (blue line) or plus (red line). */
export const RAILS = ['n-', 'n+', 'f-', 'f+'] as const;
export type Rail = (typeof RAILS)[number];

export interface Hole {
  /** Which breadboard, from 0. */
  readonly board: number;
  /** From 1. */
  readonly col: number;
  /** `a` to `j`, or a rail. */
  readonly row: string;
}

/** Rows counted in holes from row a, away from the viewer. The gap is as wide as three steps, so f is 7. */
const STEPS = [0, 1, 2, 3, 4, 7, 8, 9, 10, 11] as const;
export const LAST_STEP = 11;
const RAIL_Z: Readonly<Record<Rail, number>> = { 'n-': 22.6, 'n+': 20.06, 'f-': -20.06, 'f+': -22.6 };

export const isRail = (row: string): row is Rail => (RAILS as readonly string[]).includes(row);
/** A rail has its holes in ten groups of five. */
export const RAIL_COLS: readonly number[] = Array.from({ length: COLS }, (_, i) => i + 1).filter((col) => col >= 3 && col <= 61 && (col - 3) % 6 < 5);

/** The row's place across the board in steps, or -1 for a rail or a row that is none. */
export const stepOf = (row: string): number => (row.length === 1 ? (STEPS[ROWS.indexOf(row)] ?? -1) : -1);
/** The row at a step, or undefined in the gap and off the board. */
export const rowAt = (step: number): string | undefined => {
  const i = (STEPS as readonly number[]).indexOf(step);
  return i < 0 ? undefined : ROWS[i];
};

export const isHole = (hole: Hole): boolean =>
  Number.isInteger(hole.board) && hole.board >= 0 && (isRail(hole.row) ? RAIL_COLS.includes(hole.col) : stepOf(hole.row) >= 0 && Number.isInteger(hole.col) && hole.col >= 1 && hole.col <= COLS);

export const holeKey = (hole: Hole): string => `${hole.board}:${hole.col}:${hole.row}`;

/** The piece of metal a hole belongs to: holes with the same strip are joined inside the board. */
export const stripOf = (hole: Hole): string => (isRail(hole.row) ? `${hole.board}:${hole.row}` : `${hole.board}:${hole.col}:${stepOf(hole.row) < 5 ? 'n' : 'f'}`);

export const colX = (col: number): number => (col - (COLS + 1) / 2) * PITCH;
export const boardZ = (board: number): number => -board * BOARD_STEP;
const stepZ = (step: number): number => (5.5 - step) * PITCH;

/** Where a hole is on the table. */
export function holeAt(hole: Hole): { readonly x: number; readonly z: number } {
  return { x: colX(hole.col), z: boardZ(hole.board) + (isRail(hole.row) ? RAIL_Z[hole.row] : stepZ(stepOf(hole.row))) };
}

/** The hole in rows a to j that is nearest to a place on the table, if the place is over one of the breadboards. */
export function holeNear(x: number, z: number, boards: number): Hole | null {
  const board = Math.round(-z / BOARD_STEP);
  const col = Math.round(x / PITCH + (COLS + 1) / 2);
  if (board < 0 || board >= boards || col < 1 || col > COLS) return null;
  const across = 5.5 - (z - boardZ(board)) / PITCH;
  let best = 0;
  for (const step of STEPS) if (Math.abs(step - across) < Math.abs(best - across)) best = step;
  return Math.abs(best - across) > 1.5 ? null : { board, col, row: rowAt(best) ?? 'a' };
}
