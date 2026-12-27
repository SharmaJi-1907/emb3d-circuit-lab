// A place on the bench (the 3D breadboard) is checked here: when a command gives one and when a file is read.
import type { BenchPlace, Turn } from '@anu/contract';

/** An 830-point breadboard: 63 columns of two strips, rows a to e and f to j. */
export const BENCH_COLS = 63;
export const BENCH_ROWS = 'abcdefghij';
/** More breadboards than anyone lays side by side. */
export const MAX_BENCH_BOARDS = 8;
/** Millimetres from the middle of the first breadboard: two metres of table each way. */
export const BENCH_TABLE = 2000;

const isTurn = (v: unknown): v is Turn => v === 0 || v === 1 || v === 2 || v === 3;
const isWhole = (v: unknown, from: number, to: number): v is number => Number.isSafeInteger(v) && (v as number) >= from && (v as number) <= to;
const isLength = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= BENCH_TABLE;

/**
 * The place when it can be right, with anything else it carries kept (a newer Anu may have put it there).
 * A place is in holes or beside the breadboard, never both: one with a `board` loses its millimetres.
 */
export function benchPlaceOf(value: unknown): BenchPlace | undefined {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return undefined;
  const { board, col, row, x, y, turn, ...rest } = value as Record<string, unknown>;
  delete rest.__proto__;
  if (!isTurn(turn)) return undefined;
  if (board !== undefined || col !== undefined || row !== undefined) {
    const fine = isWhole(board, 0, MAX_BENCH_BOARDS - 1) && isWhole(col, 1, BENCH_COLS) && typeof row === 'string' && row.length === 1 && BENCH_ROWS.includes(row);
    return fine ? { ...rest, board, col, row, turn } : undefined;
  }
  return isLength(x) && isLength(y) ? { ...rest, x, y, turn } : undefined;
}
